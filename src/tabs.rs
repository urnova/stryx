use crate::adblock;
use crate::browser_import::{self, DetectedBrowser, DetectedExtension, ImportReport};
use crate::media_hub::{self, ExternalMediaSource};
use crate::perf::{PerfMonitor, PerfSnapshot};
use crate::protocol::{self, INTERNAL_ORIGIN};
use crate::state::{
    self, AppStore, DownloadEntry, ExtensionMeta, ReadingItem, SavedSession, SitePermissions,
    TabGroup, UserSound, UserThemePack, APP_VERSION,
};
use crate::updater::UpdaterState;
use crate::webapps::{self, WebAppEntry};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};
use tao::dpi::{LogicalPosition, LogicalSize, PhysicalPosition};
use tao::event_loop::EventLoopProxy;
use tao::window::Window;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Environment, ICoreWebView2Profile2, ICoreWebView2Profile3, ICoreWebView2Profile6,
    ICoreWebView2Profile7, ICoreWebView2Settings2, ICoreWebView2Settings5, ICoreWebView2Settings6,
    ICoreWebView2_11, ICoreWebView2_13, ICoreWebView2_3, ICoreWebView2_8,
    COREWEBVIEW2_BROWSING_DATA_KINDS, COREWEBVIEW2_BROWSING_DATA_KINDS_BROWSING_HISTORY,
    COREWEBVIEW2_BROWSING_DATA_KINDS_CACHE_STORAGE, COREWEBVIEW2_BROWSING_DATA_KINDS_COOKIES,
    COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE, COREWEBVIEW2_BROWSING_DATA_KINDS_GENERAL_AUTOFILL,
    COREWEBVIEW2_BROWSING_DATA_KINDS_PASSWORD_AUTOSAVE,
    COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG, COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
    COREWEBVIEW2_PERMISSION_KIND_CAMERA,
    COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ, COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION,
    COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS,
    COREWEBVIEW2_PERMISSION_STATE_ALLOW, COREWEBVIEW2_PERMISSION_STATE_DEFAULT,
    COREWEBVIEW2_PERMISSION_STATE_DENY,
    COREWEBVIEW2_PREFERRED_COLOR_SCHEME_DARK, COREWEBVIEW2_PREFERRED_COLOR_SCHEME_LIGHT,
    COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BALANCED,
    COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BASIC, COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE,
    COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_STRICT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
};
use webview2_com::{
    BrowserExtensionEnableCompletedHandler, BrowserExtensionRemoveCompletedHandler,
    CapturePreviewCompletedHandler, ClearBrowsingDataCompletedHandler,
    ContextMenuRequestedEventHandler, PermissionRequestedEventHandler,
    ProfileAddBrowserExtensionCompletedHandler, ProfileGetBrowserExtensionsCompletedHandler,
    TrySuspendCompletedHandler, WebResourceRequestedEventHandler,
};
use windows::core::{Interface, HSTRING};
use windows::Win32::Graphics::Gdi::{CreateRoundRectRgn, SetWindowRgn};
use windows::Win32::System::Com::{STGM_CREATE, STGM_WRITE};
use windows::Win32::UI::Shell::SHCreateStreamOnFileEx;
use windows::Win32::UI::WindowsAndMessaging::{
    IsWindowVisible, SetWindowPos, ShowWindow, SystemParametersInfoW, HWND_BOTTOM, HWND_TOP,
    SPI_GETWORKAREA, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_HIDE, SW_SHOWNOACTIVATE,
};
use wry::dpi::{Position, Size};
use wry::{
    MemoryUsageLevel, NewWindowResponse, PageLoadEvent, Rect, Theme, WebContext, WebView,
    WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows,
};

/// Shared Chromium args applied identically to EVERY WebView sharing a WebContext.
pub const STRYX_WEBVIEW_ARGS: &str = "--enable-features=QuickIntensiveWakeUpThrottlingAfterLoading";

fn encode_base64(input: &[u8]) -> String {
    const TBL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        out.push(TBL[b0 >> 2] as char);
        out.push(TBL[((b0 & 0x03) << 4) | (b1 >> 4)] as char);
        out.push(if chunk.len() > 1 { TBL[((b1 & 0x0f) << 2) | (b2 >> 6)] as char } else { '=' });
        out.push(if chunk.len() > 2 { TBL[b2 & 0x3f] as char } else { '=' });
    }
    out
}

pub fn set_wv_memory_low(wv: &WebView, low: bool) {
    let lv = if low {
        MemoryUsageLevel::Low
    } else {
        MemoryUsageLevel::Normal
    };
    let _ = wv.set_memory_usage_level(lv);
}

fn suspend_wv(wv: &WebView) {
    unsafe {
        if let Ok(wv3) = wv.webview().cast::<ICoreWebView2_3>() {
            let handler = TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(())));
            let _ = wv3.TrySuspend(&handler);
        }
    }
}

fn resume_wv(wv: &WebView) {
    unsafe {
        if let Ok(wv3) = wv.webview().cast::<ICoreWebView2_3>() {
            let _ = wv3.Resume();
        }
    }
}

pub const CHROME_HEIGHT: f64 = 86.0;
pub const VERTICAL_TOP_HEIGHT: f64 = 46.0;
pub const BOOKMARKS_BAR_HEIGHT: f64 = 28.0;
pub const VERTICAL_RAIL_WIDTH: f64 = 224.0;
pub const VERTICAL_RAIL_COLLAPSED_WIDTH: f64 = 56.0;
pub const SIDEBAR_DOCK_WIDTH: f64 = 42.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MediaSession {
    #[serde(rename = "tabId")]
    pub tab_id: u64,
    pub active: bool,
    pub playing: bool,
    pub title: String,
    pub artist: String,
    pub artwork: String,
    #[serde(rename = "siteName")]
    pub site_name: String,
    #[serde(rename = "siteIcon")]
    pub site_icon: String,
    pub volume: f64,
    pub muted: bool,
}

#[derive(Debug, Clone)]
pub enum UserEvent {
    Ipc { raw: String },
    TitleChanged { tab_id: u64, title: String },
    Navigated { tab_id: u64, url: String },
    PageLoaded { tab_id: u64 },
    RevealTab { tab_id: u64 },
    #[allow(dead_code)]
    HidePanel { seq: u64 },
    OpenExternalArgs(Vec<String>),
    TranslationReady {
        tab_id: u64,
        batch_id: u64,
        ok: bool,
        translated: Vec<String>,
        error: Option<String>,
    },
    ScreenshotSaved(Result<String, String>),
    OpenContextMenu {
        x: f64,
        y: f64,
        link_url: Option<String>,
        image_url: Option<String>,
        selected_text: Option<String>,
        is_editable: bool,
        is_tab: bool,
        tab_id: Option<u64>,
        is_newtab: bool,
    },
    ExtensionAddResult {
        ok: bool,
        real_id: Option<String>,
        name: String,
        version: String,
        path: String,
        icon_data: Option<String>,
        popup_path: Option<String>,
        options_path: Option<String>,
        error: Option<String>,
    },
    ExtensionsSynced(Vec<(String, String, bool)>),
    OpenUrlInNewTab { url: String, incognito: bool },
    DownloadStarted { url: String, path: String },
    DownloadCompleted { url: String, path: String, success: bool },
    BlockedIncrement,
    UpdaterEvent(UpdaterState),
    ScanCacheReady { browsers: Vec<DetectedBrowser>, extensions: Vec<DetectedExtension> },
    PerfReady(PerfSnapshot),
    TrayShow,
    AttachTab {
        url: String,
        title: String,
        incognito: bool,
        pinned: bool,
    },
    TrayNewTab,
    TrayNewIncognito,
    TrayMediaToggle,
    TrayQuit,
    ExternalMediaUpdate(ExternalMediaSource),
    ExternalMediaRemove(String),
    AudioSpectrum(crate::audio_viz::AudioSpectrumFrame),
    SuggestionsReady {
        source: String,
        query: String,
        seq: u64,
        remote: Vec<String>,
    },
    BubbleAnimStep { seq: u64, w: i32, h: i32 },
    GoogleAvatarCached { email: String, local_url: String },
    TabPreviewCaptured { tab_id: u64, data_url: String },
    SearchResults { req_id: u64, data: serde_json::Value },
    SupportResponse(serde_json::Value),
    PruneMedia,
    Tick,
}

#[derive(Clone)]
pub struct AdblockConfig {
    pub level: &'static str,
    pub whitelist: Vec<String>,
}

pub struct AdblockShared {
    pub enabled: AtomicBool,
    pub config: RwLock<Arc<AdblockConfig>>,
    pub total_blocked: AtomicU64,
}

impl AdblockShared {
    pub fn new(level: String, whitelist: Vec<String>) -> Self {
        let norm = adblock::normalize_level(&level);
        Self {
            enabled: AtomicBool::new(norm != "off"),
            config: RwLock::new(Arc::new(AdblockConfig { level: norm, whitelist })),
            total_blocked: AtomicU64::new(0),
        }
    }

    pub fn update(&self, level: &str, whitelist: Vec<String>) {
        let norm = adblock::normalize_level(level);
        self.enabled.store(norm != "off", Ordering::Relaxed);
        if let Ok(mut cfg) = self.config.write() {
            *cfg = Arc::new(AdblockConfig { level: norm, whitelist });
        }
    }
}

pub struct Tab {
    pub id: u64,
    pub title: String,
    pub url: String,
    pub incognito: bool,
    pub sleeping: bool,
    pub unloaded: bool,
    pub pinned: bool,
    pub muted: bool,
    pub zoom_factor: f64,
    pub ready_to_show: bool,
    pub group_id: Option<String>,
    pub last_active: Instant,
    pub last_audio_at: Option<Instant>,
    pub is_playing_audio: bool,
    pub blocked_count: Arc<AtomicU64>,
    pub page_domain: Arc<RwLock<String>>,
    pub last_bounds: Option<(i32, i32, i32, i32, i32)>,
    pub last_visible: bool,
    pub preview_data_url: Option<String>,
    pub webview: Option<WebView>,
}

#[derive(Serialize)]
struct TabSummary {
    id: u64,
    title: String,
    url: String,
    #[serde(rename = "displayUrl")]
    display_url: String,
    incognito: bool,
    sleeping: bool,
    unloaded: bool,
    pinned: bool,
    muted: bool,
    #[serde(rename = "isPlayingAudio")]
    is_playing_audio: bool,
    #[serde(rename = "zoomFactor")]
    zoom_factor: f64,
    #[serde(rename = "groupId")]
    group_id: Option<String>,
    #[serde(rename = "blockedCount")]
    blocked_count: u64,
}

#[derive(Clone, Serialize, Default)]
pub struct ContextMenuPayload {
    pub x: f64,
    pub y: f64,
    #[serde(rename = "linkUrl")]
    pub link_url: Option<String>,
    #[serde(rename = "imageUrl")]
    pub image_url: Option<String>,
    #[serde(rename = "selectedText")]
    pub selected_text: Option<String>,
    #[serde(rename = "isEditable")]
    pub is_editable: bool,
    #[serde(rename = "isTab")]
    pub is_tab: bool,
    #[serde(rename = "tabId")]
    pub tab_id: Option<u64>,
    #[serde(rename = "isNewtab")]
    pub is_newtab: bool,
    #[serde(rename = "hasClipboard")]
    pub has_clipboard: bool,
}

pub struct BrowserApp {
    pub window: Window,
    pub side_panel_win: Window,
    pub ext_popup_win: Window,
    pub proxy: EventLoopProxy<UserEvent>,
    pub store: AppStore,
    pub adblock: Arc<AdblockShared>,
    pub permissions_shared: Arc<RwLock<HashMap<String, SitePermissions>>>,
    pub perf: Arc<PerfMonitor>,
    pub web_context: WebContext,
    pub incognito_context: Option<WebContext>,
    pub incognito_dir: PathBuf,
    pub chrome: WebView,
    pub side_panel: Option<WebView>,
    pub ext_popup_wv: Option<WebView>,
    pub ext_popup_visible: bool,
    pub ext_popup_current_id: Option<String>,
    pub ext_popup_opened_at: Option<Instant>,
    pub ext_popup_closed_at: Option<Instant>,
    pub panel_mode: Option<String>,
    pub panel_folder: Option<String>,
    pub panel_anchor_x: Option<f64>,
    pub panel_height: Option<f64>,
    pub panel_visible: bool,
    pub panel_pending_show: bool,
    pub panel_opened_at: Option<Instant>,
    pub panel_closed_at: Option<(String, Instant)>,
    pub panel_seq: u64,
    pub preview_tab_id: Option<u64>,
    pub omnibox_rect: Option<(f64, f64, f64)>,
    pub suggest_items: Vec<crate::suggest::SuggestItem>,
    pub suggest_query: String,
    pub suggest_seq: u64,
    pub newtab_suggest_seq: u64,
    pub context_data: Option<ContextMenuPayload>,
    pub last_import_report: Option<ImportReport>,
    pub last_status_msg: Option<String>,
    pub draft_template_open: Option<String>,
    pub draft_template_closed: Option<String>,
    pub draft_template_sound: Option<String>,
    pub splash_active: bool,
    pub show_profile_picker: bool,
    pub vertical_rail_hovered: bool,
    pub last_bm_visible: bool,
    pub tabs: Vec<Tab>,
    pub active_tab_id: u64,
    pub split_tab_id: Option<u64>,
    pub next_tab_id: u64,
    pub closed_tabs: Vec<String>,
    pub updater_state: UpdaterState,
    pub last_win_size: (f64, f64),
    pub chrome_last_bounds: Option<(i32, i32)>,
    pub panel_last_bounds: Option<(i32, i32, i32, i32)>,
    pub last_z_key: (u64, Option<u64>, bool),
    pub media_sessions: HashMap<u64, MediaSession>,
    pub external_media: HashMap<String, ExternalMediaSource>,
    pub selected_media_key: Option<String>,
    pub media_bubble_win: Window,
    pub media_bubble_wv: Option<WebView>,
    pub media_bubble_visible: bool,
    pub media_bubble_dismissed: bool,
    pub media_bubble_eq_open: bool,
    pub media_bubble_compact: bool,
    pub media_bubble_anim_seq: u64,
    pub media_bubble_size: (i32, i32),
    pub web_apps: Vec<WebAppEntry>,
    pub cached_browsers: Vec<DetectedBrowser>,
    pub cached_extensions: Vec<DetectedExtension>,
    pub cached_perf: Option<PerfSnapshot>,
    pub cached_user_themes: Vec<UserThemePack>,
    pub cached_user_sounds: Vec<UserSound>,
    pub scan_in_flight: bool,
    pub perf_in_flight: bool,
    pub session_dirty: bool,
    pub history_dirty: bool,
    pub last_flush: Instant,
}

impl BrowserApp {
    pub fn new(
        window: Window,
        side_panel_win: Window,
        ext_popup_win: Window,
        media_bubble_win: Window,
        proxy: EventLoopProxy<UserEvent>,
        store: AppStore,
        startup_urls: Vec<String>,
    ) -> Self {
        let size = window.inner_size().to_logical::<f64>(window.scale_factor());
        let win_w = size.width.max(400.0);
        let win_h = size.height.max(300.0);

        let adblock = Arc::new(AdblockShared::new(
            store.settings.tracker_level.clone(),
            store.settings.adblock_whitelist.clone(),
        ));
        let permissions_shared = Arc::new(RwLock::new(store.settings.site_permissions.clone()));
        let perf = Arc::new(PerfMonitor::new(Instant::now()));
        let web_apps = webapps::load_web_apps(&store.data_dir);
        let cached_user_themes = store.list_user_themes();
        let cached_user_sounds = store.list_user_sounds();
        let incognito_dir = std::env::temp_dir().join(format!("stryx-incog-{}", std::process::id()));

        let mut web_context = WebContext::new(Some(store.profile_dir.clone()));
        let chrome_proxy = proxy.clone();
        let chrome_dir = store.data_dir.clone();
        let drop_proxy = proxy.clone();

        let splash_active = store.settings.show_intro;
        let resolved_boot_theme = state::resolve_ui_theme(&store.settings.ui_theme);
        let (boot_rgb, _, _) = state::ui_theme_palette_rgb(resolved_boot_theme);
        let chrome_boot_js = format!(
            "window.__STRYX_BOOT_INTRO = {}; window.__STRYX_BOOT_THEME = {};",
            if splash_active { "true" } else { "false" },
            serde_json::to_string(resolved_boot_theme).unwrap_or_else(|_| "\"dark\"".into()),
        );

        let chrome = WebViewBuilder::new_with_web_context(&mut web_context)
            .with_bounds(make_rect(0.0, 0.0, win_w, win_h))
            .with_additional_browser_args(STRYX_WEBVIEW_ARGS)
            .with_browser_extensions_enabled(true)
            .with_custom_protocol("stryx".into(), move |_id, req| {
                protocol::serve(chrome_dir.clone(), req)
            })
            .with_background_color((boot_rgb.0, boot_rgb.1, boot_rgb.2, 255))
            .with_initialization_script(&chrome_boot_js)
            .with_url(&format!("{INTERNAL_ORIGIN}/chrome"))
            .with_drag_drop_handler(move |ev| {
                if let wry::DragDropEvent::Drop { paths, .. } = ev {
                    let list: Vec<String> = paths
                        .into_iter()
                        .map(|p| p.to_string_lossy().to_string())
                        .collect();
                    if !list.is_empty() {
                        let _ = drop_proxy.send_event(UserEvent::OpenExternalArgs(list));
                    }
                    return true;
                }
                false
            })
            .with_ipc_handler(move |req| {
                let _ = chrome_proxy.send_event(UserEvent::Ipc {
                    raw: req.body().to_string(),
                });
            })
            .build_as_child(&window)
            .expect("Failed to create STRYX chrome WebView");

        // Keep media bubble WebView LAZY (saves ~29 Mo RAM & 1 renderer process until audio plays while hidden!)
        let mut app = Self {
            window,
            side_panel_win,
            ext_popup_win,
            proxy,
            store,
            adblock,
            permissions_shared,
            perf,
            web_context,
            incognito_context: None,
            incognito_dir,
            chrome,
            side_panel: None,
            ext_popup_wv: None,
            ext_popup_visible: false,
            ext_popup_current_id: None,
            ext_popup_opened_at: None,
            ext_popup_closed_at: None,
            panel_mode: None,
            panel_folder: None,
            panel_anchor_x: None,
            panel_height: None,
            panel_visible: false,
            panel_pending_show: false,
            panel_opened_at: None,
            panel_closed_at: None,
            panel_seq: 0,
            preview_tab_id: None,
            omnibox_rect: None,
            suggest_items: Vec::new(),
            suggest_query: String::new(),
            suggest_seq: 0,
            newtab_suggest_seq: 0,
            context_data: None,
            last_import_report: None,
            last_status_msg: None,
            draft_template_open: None,
            draft_template_closed: None,
            draft_template_sound: None,
            splash_active,
            show_profile_picker: false,
            vertical_rail_hovered: false,
            last_bm_visible: false,
            tabs: Vec::new(),
            active_tab_id: 0,
            split_tab_id: None,
            next_tab_id: 1,
            closed_tabs: Vec::new(),
            updater_state: UpdaterState::Idle,
            last_win_size: (win_w, win_h),
            chrome_last_bounds: None,
            panel_last_bounds: None,
            last_z_key: (0, None, false),
            media_sessions: HashMap::new(),
            external_media: HashMap::new(),
            selected_media_key: None,
            media_bubble_win,
            media_bubble_wv: None,
            media_bubble_visible: false,
            media_bubble_dismissed: false,
            media_bubble_eq_open: false,
            media_bubble_compact: false,
            media_bubble_anim_seq: 0,
            media_bubble_size: (448, 104),
            web_apps,
            cached_browsers: Vec::new(),
            cached_extensions: Vec::new(),
            cached_perf: None,
            cached_user_themes,
            cached_user_sounds,
            scan_in_flight: false,
            perf_in_flight: false,
            session_dirty: false,
            history_dirty: false,
            last_flush: Instant::now(),
        };

        app.apply_preferred_color_scheme_to(&app.chrome);
        app.apply_webview2_engine_settings(&app.chrome, false);
        set_wv_memory_low(&app.chrome, true);
        unsafe {
            if let Ok(s) = app.chrome.webview().Settings() {
                let _ = s.SetAreDefaultContextMenusEnabled(false);
            }
        }
        app.refresh_extensions_list();
        app.trigger_background_scan();
        // Cache existing remote Google avatar locally on startup so it never breaks on Referer/CORS
        if let Some(av) = app.store.settings.account_avatar_url.clone() {
            if av.starts_with("https://") && state::is_valid_google_avatar_url(&av) {
                let em = app.store.settings.account_email.clone().unwrap_or_default();
                app.cache_google_avatar_async(em, av);
            }
        }

        let initial_urls: Vec<String> = if !startup_urls.is_empty() {
            startup_urls
                .into_iter()
                .map(|u| protocol::resolve_omnibox_input(&u, &app.store.settings))
                .collect()
        } else if app.store.settings.startup_mode == "custom" && !app.store.settings.startup_urls.is_empty() {
            app.store
                .settings
                .startup_urls
                .iter()
                .map(|u| protocol::resolve_omnibox_input(u, &app.store.settings))
                .collect()
        } else if app.store.settings.startup_mode == "newtab" || !app.store.settings.restore_tabs {
            vec![format!("{INTERNAL_ORIGIN}/newtab")]
        } else {
            let sess = app.store.load_session();
            if sess.tabs.is_empty() {
                vec![format!("{INTERNAL_ORIGIN}/newtab")]
            } else {
                sess.tabs
            }
        };

        for (idx, u) in initial_urls.iter().enumerate() {
            let make_active = idx == initial_urls.len() - 1;
            app.create_tab(u.clone(), false, make_active);
        }

        app.last_bm_visible = app.is_bookmarks_bar_visible();
        if app.splash_active {
            app.layout();
        }
        app.perf.mark_started();
        app
    }

    pub fn is_bookmarks_bar_visible(&self) -> bool {
        match self.store.settings.bookmarks_bar_mode.as_str() {
            "always" => true,
            "newtab" => {
                let url = self
                    .tabs
                    .iter()
                    .find(|t| t.id == self.active_tab_id)
                    .map(|t| t.url.as_str())
                    .unwrap_or("");
                url.is_empty()
                    || url == INTERNAL_ORIGIN
                    || url == format!("{INTERNAL_ORIGIN}/")
                    || url.starts_with(&format!("{INTERNAL_ORIGIN}/newtab"))
            }
            _ => false,
        }
    }

    /// Returns `(left, top, right, bottom)` chrome insets matching `ui/chrome.css`.
    pub fn content_insets(&self) -> (f64, f64, f64, f64) {
        let s = &self.store.settings;
        let top = (if s.vertical_tabs { VERTICAL_TOP_HEIGHT } else { CHROME_HEIGHT })
            + (if self.is_bookmarks_bar_visible() { BOOKMARKS_BAR_HEIGHT } else { 0.0 });
        let is_collapsed = if s.vertical_tabs_auto_retract {
            !self.vertical_rail_hovered
        } else {
            s.vertical_tabs_collapsed
        };
        let rail_w = if s.vertical_tabs {
            if is_collapsed {
                VERTICAL_RAIL_COLLAPSED_WIDTH
            } else {
                VERTICAL_RAIL_WIDTH
            }
        } else {
            0.0
        };
        let effective_left_dock = s.sidebar_dock_enabled && s.sidebar_dock_side == "left";
        let effective_right_dock = s.sidebar_dock_enabled && !effective_left_dock;
        let dock_left = if effective_left_dock { SIDEBAR_DOCK_WIDTH } else { 0.0 };
        let dock_right = if effective_right_dock { SIDEBAR_DOCK_WIDTH } else { 0.0 };
        (rail_w + dock_left, top, dock_right, 0.0)
    }

    pub fn is_vertical_rail_visually_collapsed(&self) -> bool {
        let s = &self.store.settings;
        if s.vertical_tabs_auto_retract {
            !self.vertical_rail_hovered
        } else {
            s.vertical_tabs_collapsed
        }
    }

    pub fn set_vertical_rail_hovered(&mut self, hovered: bool) {
        if !self.store.settings.vertical_tabs || !self.store.settings.vertical_tabs_auto_retract {
            return;
        }
        if self.vertical_rail_hovered == hovered {
            return;
        }
        self.vertical_rail_hovered = hovered;
        self.layout();
        self.push_chrome_state();
    }

    pub fn trigger_background_scan(&mut self) {
        if self.scan_in_flight {
            return;
        }
        self.scan_in_flight = true;
        let proxy = self.proxy.clone();
        std::thread::spawn(move || {
            let browsers = browser_import::detect_browsers();
            let extensions = browser_import::scan_all_extensions();
            let _ = proxy.send_event(UserEvent::ScanCacheReady { browsers, extensions });
        });
    }

    pub fn trigger_background_perf(&mut self) {
        if self.perf_in_flight {
            return;
        }
        self.perf_in_flight = true;
        let perf = self.perf.clone();
        let web_tabs_loaded = self
            .tabs
            .iter()
            .filter(|t| t.webview.is_some() && !t.url.starts_with(INTERNAL_ORIGIN))
            .count();
        let proxy = self.proxy.clone();
        std::thread::spawn(move || {
            let snap = perf.snapshot(web_tabs_loaded);
            let _ = proxy.send_event(UserEvent::PerfReady(snap));
        });
    }

    pub fn refresh_user_assets_cache(&mut self) {
        self.cached_user_themes = self.store.list_user_themes();
        self.cached_user_sounds = self.store.list_user_sounds();
    }

    pub fn flush_dirty_state(&mut self, force: bool) {
        if !force && self.last_flush.elapsed() < Duration::from_millis(1200) {
            return;
        }
        self.last_flush = Instant::now();
        if self.session_dirty && self.store.settings.restore_tabs {
            self.session_dirty = false;
            let urls: Vec<String> = self
                .tabs
                .iter()
                .filter(|t| !t.incognito)
                .map(|t| t.url.clone())
                .collect();
            let active_index = self
                .tabs
                .iter()
                .position(|t| t.id == self.active_tab_id)
                .unwrap_or(0);
            let path = self.store.data_dir.join("session.json");
            let sess = SavedSession { tabs: urls, active_index };
            if force {
                self.store.save_session(&sess);
            } else {
                std::thread::spawn(move || {
                    if let Ok(text) = serde_json::to_string_pretty(&sess) {
                        let _ = fs::write(path, text);
                    }
                });
            }
        }
        if self.history_dirty {
            self.history_dirty = false;
            let path = self.store.data_dir.join("history.json");
            let hist = self.store.history.clone();
            if force {
                self.store.save_history();
            } else {
                std::thread::spawn(move || {
                    if let Ok(text) = serde_json::to_string_pretty(&hist) {
                        let _ = fs::write(path, text);
                    }
                });
            }
        }
    }

    pub fn cleanup_incognito(&mut self) {
        for tab in &mut self.tabs {
            if tab.incognito {
                tab.webview = None;
            }
        }
        self.incognito_context = None;
        let _ = fs::remove_dir_all(&self.incognito_dir);
    }

    pub fn chrome_height(&self) -> f64 {
        self.content_insets().1
    }

    fn build_tab_cfg_json(&self) -> serde_json::Value {
        let resolved_ui = state::resolve_ui_theme(&self.store.settings.ui_theme);
        json!({
            "stryxGoogleStyle": self.store.settings.stryx_google_style,
            "universalDarkMode": self.store.settings.universal_dark_mode,
            "darkModeWhitelist": self.store.settings.dark_mode_whitelist,
            "accent": self.store.settings.accent_color,
            "uiTheme": self.store.settings.ui_theme,
            "resolvedUiTheme": resolved_ui,
            "audioEq": self.store.settings.audio_eq,
        })
    }

    pub fn apply_audio_eq_to_all_tabs(&self) {
        let eq_json = serde_json::to_string(&self.store.settings.audio_eq).unwrap_or_else(|_| "{}".into());
        let js = format!("window.__stryxApplyAudioEq && window.__stryxApplyAudioEq({eq_json});");
        for tab in &self.tabs {
            if !tab.url.starts_with(INTERNAL_ORIGIN) {
                if let Some(wv) = &tab.webview {
                    let _ = wv.evaluate_script(&js);
                }
            }
        }
    }

    pub fn probe_google_accounts_in_tabs(&self) -> bool {
        let js = "window.__stryxProbeGoogleAccounts && window.__stryxProbeGoogleAccounts();";
        let mut probed = false;
        for tab in &self.tabs {
            let dom = protocol::extract_domain(&tab.url).to_ascii_lowercase();
            if dom.contains("google.") || dom.contains("youtube.com") {
                if let Some(wv) = &tab.webview {
                    let _ = wv.evaluate_script(js);
                    probed = true;
                }
            }
        }
        probed
    }

    pub fn build_tab_webview(
        &mut self,
        tab_id: u64,
        url: &str,
        incognito: bool,
        blocked_count: Arc<AtomicU64>,
        page_domain: Arc<RwLock<String>>,
    ) -> WebView {
        let data_dir = self.store.data_dir.clone();
        let cfg_json = self.build_tab_cfg_json();
        let init_js = format!(
            "window.__STRYX_TAB_ID = {tab_id};\nwindow.__STRYX_CFG = {cfg_json};\n{}\n{}\n{}",
            protocol::SEARCH_THEME_JS,
            protocol::MEDIA_BRIDGE_JS,
            protocol::PAGE_TOOLS_JS,
        );
        let (in_l, in_t, in_r, _) = self.content_insets();
        let is_internal = url.starts_with(INTERNAL_ORIGIN);

        let proxy_ipc = self.proxy.clone();
        let proxy_title = self.proxy.clone();
        let proxy_nav = self.proxy.clone();
        let proxy_newwin = self.proxy.clone();
        let proxy_dl_start = self.proxy.clone();
        let proxy_dl_done = self.proxy.clone();
        let proxy_load = self.proxy.clone();
        let domain_for_nav = page_domain.clone();

        let builder = if incognito {
            if self.incognito_context.is_none() {
                let _ = fs::create_dir_all(&self.incognito_dir);
                self.incognito_context = Some(WebContext::new(Some(self.incognito_dir.clone())));
            }
            WebViewBuilder::new_with_web_context(self.incognito_context.as_mut().unwrap())
                .with_incognito(true)
        } else {
            WebViewBuilder::new_with_web_context(&mut self.web_context)
        };

        let resolved_ui = state::resolve_ui_theme(&self.store.settings.ui_theme);
        let ((br, bg, bb), _, _) = state::ui_theme_palette_rgb(resolved_ui);
        let initial_theme = if resolved_ui == "light" {
            Theme::Light
        } else {
            Theme::Dark
        };
        let bg_rgba = if is_internal && !url.contains("/newtab") {
            (br, bg, bb, 255)
        } else {
            (7, 8, 10, 255)
        };
        let wv = builder
            .with_bounds(make_rect(
                in_l,
                in_t,
                (self.last_win_size.0 - in_l - in_r).max(100.0),
                (self.last_win_size.1 - in_t).max(100.0),
            ))
            .with_visible(is_internal)
            .with_additional_browser_args(STRYX_WEBVIEW_ARGS)
            .with_browser_extensions_enabled(true)
            .with_custom_protocol("stryx".into(), move |_id, req| {
                protocol::serve(data_dir.clone(), req)
            })
            .with_theme(initial_theme)
            .with_background_color(bg_rgba)
            .with_initialization_script(&init_js)
            .with_url(url)
            .with_ipc_handler(move |req| {
                let _ = proxy_ipc.send_event(UserEvent::Ipc {
                    raw: req.body().to_string(),
                });
            })
            .with_document_title_changed_handler(move |title| {
                let _ = proxy_title.send_event(UserEvent::TitleChanged { tab_id, title });
            })
            .with_navigation_handler(move |next_url| {
                let dom = protocol::extract_domain(&next_url);
                if let Ok(mut d) = domain_for_nav.write() {
                    *d = dom;
                }
                let _ = proxy_nav.send_event(UserEvent::Navigated {
                    tab_id,
                    url: next_url,
                });
                true
            })
            .with_new_window_req_handler(move |target_url, features| {
                // CRITICAL FOR OAUTH (Google Sign-In on TikTok, Discord, Twitch, GitHub, Microsoft, etc.):
                // Popups with explicit window size OR matching auth providers MUST stay connected via
                // window.opener so postMessage() + window.close() complete the login redirect!
                if is_oauth_or_popup(&target_url, features.size.is_some()) {
                    return NewWindowResponse::Allow;
                }
                let _ = proxy_newwin.send_event(UserEvent::OpenUrlInNewTab {
                    url: target_url,
                    incognito,
                });
                NewWindowResponse::Deny
            })
            .with_download_started_handler(move |dl_url, dest| {
                let path_str = dest.to_string_lossy().to_string();
                let _ = proxy_dl_start.send_event(UserEvent::DownloadStarted {
                    url: dl_url,
                    path: path_str,
                });
                true
            })
            .with_download_completed_handler(move |dl_url, dest, success| {
                let path_str = dest
                    .map(|p| p.to_string_lossy().to_string())
                    .unwrap_or_default();
                let _ = proxy_dl_done.send_event(UserEvent::DownloadCompleted {
                    url: dl_url,
                    path: path_str,
                    success,
                });
            })
            .with_on_page_load_handler(move |ev, _url| {
                if matches!(ev, PageLoadEvent::Finished) {
                    let _ = proxy_load.send_event(UserEvent::PageLoaded { tab_id });
                }
            })
            .build_as_child(&self.window)
            .expect("Failed to create tab WebView");

        self.apply_preferred_color_scheme_to(&wv);
        self.apply_webview2_engine_settings(&wv, true);
        let _ = wv.zoom(self.store.settings.default_zoom.clamp(0.5, 2.0));
        self.attach_adblock(&wv, blocked_count, page_domain.clone());
        self.attach_permissions(&wv);
        self.attach_context_menu(&wv, tab_id, page_domain);

        // Fallback timer so slow external sites still display smoothly after 110ms on dark obsidian bg
        let rev_proxy = self.proxy.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(110));
            let _ = rev_proxy.send_event(UserEvent::RevealTab { tab_id });
        });

        wv
    }

    pub fn apply_preferred_color_scheme_to(&self, wv: &WebView) {
        let resolved_ui = state::resolve_ui_theme(&self.store.settings.ui_theme);
        let scheme = if resolved_ui == "light" {
            COREWEBVIEW2_PREFERRED_COLOR_SCHEME_LIGHT
        } else {
            COREWEBVIEW2_PREFERRED_COLOR_SCHEME_DARK
        };
        unsafe {
            if let Ok(wv13) = wv.webview().cast::<ICoreWebView2_13>() {
                if let Ok(profile) = wv13.Profile() {
                    let _ = profile.SetPreferredColorScheme(scheme);
                }
            }
        }
    }

    pub fn apply_preferred_color_scheme_all(&self) {
        self.apply_preferred_color_scheme_to(&self.chrome);
        if let Some(sp) = &self.side_panel {
            self.apply_preferred_color_scheme_to(sp);
        }
        for tab in &self.tabs {
            if let Some(wv) = &tab.webview {
                self.apply_preferred_color_scheme_to(wv);
            }
        }
    }

    pub fn apply_webview2_engine_settings(&self, wv: &WebView, is_content_tab: bool) {
        let s = &self.store.settings;
        let core = wv.webview();
        unsafe {
            if let Ok(wv13) = core.cast::<ICoreWebView2_13>() {
                if let Ok(profile) = wv13.Profile() {
                    if let Some(dl_dir) = &s.download_dir {
                        if Path::new(dl_dir).is_dir() {
                            let _ = profile.SetDefaultDownloadFolderPath(&HSTRING::from(dl_dir.as_str()));
                        }
                    }
                    if let Ok(p3) = profile.cast::<ICoreWebView2Profile3>() {
                        let lv = match s.tracker_level.as_str() {
                            "off" => COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE,
                            "basic" => COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BASIC,
                            "strict" => COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_STRICT,
                            _ => COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BALANCED,
                        };
                        let _ = p3.SetPreferredTrackingPreventionLevel(lv);
                    }
                    if let Ok(p6) = profile.cast::<ICoreWebView2Profile6>() {
                        let _ = p6.SetIsPasswordAutosaveEnabled(s.offer_save_passwords);
                        let _ = p6.SetIsGeneralAutofillEnabled(s.general_autofill);
                    }
                }
            }
            if let Ok(settings) = core.Settings() {
                if is_content_tab {
                    let _ = settings.SetIsStatusBarEnabled(s.status_bar_enabled);
                    let _ = settings.SetIsZoomControlEnabled(true);
                } else {
                    let _ = settings.SetIsStatusBarEnabled(false);
                    let _ = settings.SetAreDefaultContextMenusEnabled(false);
                }
                let _ = settings.SetAreDevToolsEnabled(s.devtools_enabled);
                if let Ok(s5) = settings.cast::<ICoreWebView2Settings5>() {
                    let _ = s5.SetIsPinchZoomEnabled(is_content_tab && s.pinch_zoom);
                }
                if let Ok(s6) = settings.cast::<ICoreWebView2Settings6>() {
                    let _ = s6.SetIsSwipeNavigationEnabled(is_content_tab && s.swipe_navigation);
                }
                if is_content_tab && !s.custom_user_agent.trim().is_empty() {
                    if let Ok(s2) = settings.cast::<ICoreWebView2Settings2>() {
                        let _ = s2.SetUserAgent(&HSTRING::from(s.custom_user_agent.trim()));
                    }
                }
            }
        }
    }

    pub fn apply_engine_settings_all(&self) {
        self.apply_webview2_engine_settings(&self.chrome, false);
        if let Some(sp) = &self.side_panel {
            self.apply_webview2_engine_settings(sp, false);
        }
        for tab in &self.tabs {
            if let Some(wv) = &tab.webview {
                self.apply_webview2_engine_settings(wv, true);
            }
        }
    }

    pub fn adjust_active_zoom(&mut self, delta: Option<f64>) {
        let default_z = self.store.settings.default_zoom.clamp(0.5, 2.0);
        if let Some(tab) = self.tabs.iter_mut().find(|t| t.id == self.active_tab_id) {
            tab.zoom_factor = match delta {
                Some(d) => (tab.zoom_factor + d).clamp(0.5, 2.0),
                None => default_z,
            };
            if let Some(wv) = &tab.webview {
                let _ = wv.zoom(tab.zoom_factor);
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
    }

    pub fn toggle_mute_tab(&mut self, tab_id: u64) {
        if let Some(tab) = self.tabs.iter_mut().find(|t| t.id == tab_id) {
            tab.muted = !tab.muted;
            if let Some(wv) = &tab.webview {
                unsafe {
                    if let Ok(wv8) = wv.webview().cast::<ICoreWebView2_8>() {
                        let _ = wv8.SetIsMuted(tab.muted);
                    }
                }
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
    }

    pub fn pick_download_folder(&mut self) {
        if let Some(dir) = rfd::FileDialog::new()
            .set_title("Choisir le dossier de téléchargement STRYX")
            .pick_folder()
        {
            self.store.settings.download_dir = Some(dir.to_string_lossy().to_string());
            self.store.save_settings();
            self.apply_engine_settings_all();
            self.last_status_msg = Some("Dossier de téléchargement mis à jour.".into());
            self.broadcast_internal_state(false);
        }
    }

    fn attach_permissions(&self, wv: &WebView) {
        let core = wv.webview();
        let perms = self.permissions_shared.clone();
        unsafe {
            let mut token = 0i64;
            let handler = PermissionRequestedEventHandler::create(Box::new(move |_sender, args| {
                let Some(args) = args else { return Ok(()) };
                let mut uri_ptr = windows::core::PWSTR::null();
                if args.Uri(&mut uri_ptr).is_err() || uri_ptr.is_null() {
                    return Ok(());
                }
                let uri = uri_ptr.to_string().unwrap_or_default();
                windows::Win32::System::Com::CoTaskMemFree(Some(uri_ptr.0 as *const _));
                let dom = protocol::extract_domain(&uri);

                let mut kind = COREWEBVIEW2_PERMISSION_KIND_CAMERA;
                if args.PermissionKind(&mut kind).is_err() {
                    return Ok(());
                }
                // Auto-allow microphone for STRYX internal voice search bar
                if dom == "stryx.localhost" && kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE {
                    let _ = args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
                    return Ok(());
                }
                let setting = perms.read().ok().and_then(|map| {
                    let sp = map.get(&dom)?;
                    let val = if kind == COREWEBVIEW2_PERMISSION_KIND_CAMERA {
                        &sp.camera
                    } else if kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE {
                        &sp.mic
                    } else if kind == COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION {
                        &sp.location
                    } else if kind == COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS {
                        &sp.notifications
                    } else if kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ {
                        &sp.clipboard
                    } else {
                        return None;
                    };
                    Some(val.clone())
                });
                let state = match setting.as_deref() {
                    Some("allow") => COREWEBVIEW2_PERMISSION_STATE_ALLOW,
                    Some("deny") => COREWEBVIEW2_PERMISSION_STATE_DENY,
                    _ => COREWEBVIEW2_PERMISSION_STATE_DEFAULT,
                };
                let _ = args.SetState(state);
                Ok(())
            }));
            let _ = core.add_PermissionRequested(&handler, &mut token);
        }
    }

    fn attach_context_menu(&self, wv: &WebView, tab_id: u64, page_domain: Arc<RwLock<String>>) {
        let proxy = self.proxy.clone();
        let scale = self.window.scale_factor();
        unsafe {
            if let Ok(wv11) = wv.webview().cast::<ICoreWebView2_11>() {
                let mut token = 0i64;
                let handler =
                    ContextMenuRequestedEventHandler::create(Box::new(move |_sender, args| {
                        let Some(args) = args else { return Ok(()) };
                        let _ = args.SetHandled(true);

                        let mut pt = windows::Win32::Foundation::POINT::default();
                        let _ = args.Location(&mut pt);
                        let lx = (pt.x as f64) / scale.max(1.0);
                        let ly = (pt.y as f64) / scale.max(1.0);

                        let mut link_url = None;
                        let mut image_url = None;
                        let mut selected_text = None;
                        let mut is_editable = false;
                        if let Ok(target) = args.ContextMenuTarget() {
                            let mut flag = windows_core::BOOL(0);
                            if target.IsEditable(&mut flag).is_ok() {
                                is_editable = flag.as_bool();
                            }
                            flag = windows_core::BOOL(0);
                            if target.HasLinkUri(&mut flag).is_ok() && flag.as_bool() {
                                let mut ptr = windows::core::PWSTR::null();
                                if target.LinkUri(&mut ptr).is_ok() && !ptr.is_null() {
                                    let s = ptr.to_string().unwrap_or_default();
                                    windows::Win32::System::Com::CoTaskMemFree(Some(ptr.0 as *const _));
                                    if !s.is_empty() {
                                        link_url = Some(s);
                                    }
                                }
                            }
                            flag = windows_core::BOOL(0);
                            if target.HasSourceUri(&mut flag).is_ok() && flag.as_bool() {
                                let mut ptr = windows::core::PWSTR::null();
                                if target.SourceUri(&mut ptr).is_ok() && !ptr.is_null() {
                                    let s = ptr.to_string().unwrap_or_default();
                                    windows::Win32::System::Com::CoTaskMemFree(Some(ptr.0 as *const _));
                                    if !s.is_empty() {
                                        image_url = Some(s);
                                    }
                                }
                            }
                            flag = windows_core::BOOL(0);
                            if target.HasSelection(&mut flag).is_ok() && flag.as_bool() {
                                let mut ptr = windows::core::PWSTR::null();
                                if target.SelectionText(&mut ptr).is_ok() && !ptr.is_null() {
                                    let s = ptr.to_string().unwrap_or_default().trim().to_string();
                                    windows::Win32::System::Com::CoTaskMemFree(Some(ptr.0 as *const _));
                                    if !s.is_empty() {
                                        selected_text = Some(s);
                                    }
                                }
                            }
                        }
                        let dom = page_domain.read().map(|d| d.clone()).unwrap_or_default();
                        let is_newtab = dom == "stryx.localhost";
                        let _ = proxy.send_event(UserEvent::OpenContextMenu {
                            x: lx,
                            y: ly,
                            link_url,
                            image_url,
                            selected_text,
                            is_editable,
                            is_tab: false,
                            tab_id: Some(tab_id),
                            is_newtab,
                        });
                        Ok(())
                    }));
                let _ = wv11.add_ContextMenuRequested(&handler, &mut token);
            }
        }
    }

    fn attach_adblock(
        &self,
        wv: &WebView,
        blocked_count: Arc<AtomicU64>,
        page_domain: Arc<RwLock<String>>,
    ) {
        let core = wv.webview();
        let env: ICoreWebView2Environment = wv.environment();
        let shared = self.adblock.clone();
        let proxy = self.proxy.clone();

        unsafe {
            let filter = HSTRING::from("http*://*");
            let _ = core.AddWebResourceRequestedFilter(&filter, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
            let mut token = 0i64;
            let handler = WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
                if !shared.enabled.load(Ordering::Relaxed) {
                    return Ok(());
                }
                let Some(args) = args else { return Ok(()) };
                let Ok(req) = args.Request() else { return Ok(()) };
                let mut uri_ptr = windows::core::PWSTR::null();
                if req.Uri(&mut uri_ptr).is_err() || uri_ptr.is_null() {
                    return Ok(());
                }
                let uri = uri_ptr.to_string().unwrap_or_default();
                windows::Win32::System::Com::CoTaskMemFree(Some(uri_ptr.0 as *const _));
                if uri.starts_with(INTERNAL_ORIGIN) || uri.starts_with("file://") {
                    return Ok(());
                }
                let cfg = match shared.config.read() {
                    Ok(guard) => Arc::clone(&*guard),
                    Err(_) => return Ok(()),
                };
                if cfg.level == "off" {
                    return Ok(());
                }
                let should = page_domain
                    .read()
                    .map(|dom| adblock::should_block_with_level(&uri, dom.as_str(), cfg.level, &cfg.whitelist))
                    .unwrap_or(false);
                if should {
                    if let Ok(resp) = env.CreateWebResourceResponse(
                        None,
                        204,
                        &HSTRING::from("Blocked by STRYX Shield"),
                        &HSTRING::from("Content-Type: text/plain"),
                    ) {
                        let _ = args.SetResponse(&resp);
                        blocked_count.fetch_add(1, Ordering::Relaxed);
                        shared.total_blocked.fetch_add(1, Ordering::Relaxed);
                        let _ = proxy.send_event(UserEvent::BlockedIncrement);
                    }
                }
                Ok(())
            }));
            let _ = core.add_WebResourceRequested(&handler, &mut token);
        }
    }

    pub fn reveal_tab(&mut self, tab_id: u64) {
        if let Some(tab) = self.tabs.iter_mut().find(|t| t.id == tab_id) {
            if !tab.ready_to_show {
                tab.ready_to_show = true;
                self.layout();
            }
        }
    }

    pub fn create_tab(&mut self, url: String, incognito: bool, make_active: bool) -> u64 {
        let id = self.next_tab_id;
        self.next_tab_id += 1;

        let resolved = if url.starts_with("stryx://") {
            protocol::display_to_internal_url(&url).unwrap_or_else(|| format!("{INTERNAL_ORIGIN}/newtab"))
        } else {
            url
        };
        let blocked_count = Arc::new(AtomicU64::new(0));
        let page_domain = Arc::new(RwLock::new(protocol::extract_domain(&resolved)));

        let is_internal = resolved.starts_with(INTERNAL_ORIGIN);
        let wv = if make_active {
            Some(self.build_tab_webview(
                id,
                &resolved,
                incognito,
                blocked_count.clone(),
                page_domain.clone(),
            ))
        } else {
            None
        };

        let title = if let Some(fname) = protocol::local_file_display_title(&resolved) {
            fname
        } else if resolved.contains("/settings") {
            "Paramètres".into()
        } else if resolved.contains("/updates") {
            "Mises à jour".into()
        } else if incognito {
            "Onglet privé".into()
        } else {
            "Nouvel onglet".into()
        };

        let unloaded = wv.is_none();
        let default_zoom = self.store.settings.default_zoom.clamp(0.5, 2.0);
        self.tabs.push(Tab {
            id,
            title,
            url: resolved,
            incognito,
            sleeping: false,
            unloaded,
            pinned: false,
            muted: false,
            zoom_factor: default_zoom,
            ready_to_show: is_internal,
            group_id: None,
            last_active: Instant::now(),
            last_audio_at: None,
            is_playing_audio: false,
            blocked_count,
            page_domain,
            last_bounds: None,
            last_visible: is_internal,
            preview_data_url: None,
            webview: wv,
        });

        if make_active {
            self.active_tab_id = id;
        }
        let next_bm_vis = self.is_bookmarks_bar_visible();
        self.last_bm_visible = next_bm_vis;
        self.layout();
        self.push_chrome_state();
        self.session_dirty = true;
        id
    }

    pub fn switch_tab(&mut self, tab_id: u64) {
        if !self.tabs.iter().any(|t| t.id == tab_id) {
            return;
        }
        if self.active_tab_id == tab_id {
            self.set_vertical_rail_hovered(false);
            return;
        }
        let prev_active_id = self.active_tab_id;
        if let Some(prev) = self.tabs.iter_mut().find(|t| t.id == prev_active_id) {
            prev.last_active = Instant::now();
        }
        self.capture_tab_preview(prev_active_id);
        self.active_tab_id = tab_id;
        if self.store.settings.vertical_tabs && self.store.settings.vertical_tabs_auto_retract {
            self.vertical_rail_hovered = false;
        }
        self.ensure_tab_loaded(tab_id);
        self.last_bm_visible = self.is_bookmarks_bar_visible();
        self.layout();
        self.push_chrome_state();
        if self.panel_visible {
            if self.panel_mode.as_deref() == Some("omnibox_suggest") {
                self.close_panel();
            } else {
                self.push_panel_state();
            }
        }
        self.session_dirty = true;
    }

    pub fn duplicate_tab(&mut self, tab_id: u64) {
        self.close_panel();
        if let Some(t) = self.tabs.iter().find(|t| t.id == tab_id) {
            let url = t.url.clone();
            let incog = t.incognito;
            self.create_tab(url, incog, true);
        }
    }

    pub fn close_other_tabs(&mut self, keep_id: u64) {
        self.close_panel();
        self.tabs.retain(|t| t.id == keep_id || t.pinned);
        let alive: std::collections::HashSet<u64> = self.tabs.iter().map(|t| t.id).collect();
        let before = self.media_sessions.len();
        self.media_sessions.retain(|id, _| alive.contains(id));
        if self.media_sessions.len() != before {
            self.broadcast_media_state();
            self.sync_media_bubble_visibility();
        }
        self.active_tab_id = keep_id;
        self.ensure_tab_loaded(keep_id);
        self.layout();
        self.push_chrome_state();
        self.session_dirty = true;
    }

    pub fn close_tabs_right(&mut self, pivot_id: u64) {
        self.close_panel();
        if let Some(pos) = self.tabs.iter().position(|t| t.id == pivot_id) {
            let mut i = self.tabs.len();
            while i > pos + 1 {
                i -= 1;
                if !self.tabs[i].pinned {
                    self.tabs.remove(i);
                }
            }
            let alive: std::collections::HashSet<u64> = self.tabs.iter().map(|t| t.id).collect();
            let before = self.media_sessions.len();
            self.media_sessions.retain(|id, _| alive.contains(id));
            if self.media_sessions.len() != before {
                self.broadcast_media_state();
                self.sync_media_bubble_visibility();
            }
            if !self.tabs.iter().any(|t| t.id == self.active_tab_id) {
                self.active_tab_id = pivot_id;
                self.ensure_tab_loaded(pivot_id);
            }
            self.layout();
            self.push_chrome_state();
            self.session_dirty = true;
        }
    }

    pub fn ensure_tab_loaded(&mut self, tab_id: u64) {
        let Some(idx) = self.tabs.iter().position(|t| t.id == tab_id) else {
            return;
        };
        if self.tabs[idx].webview.is_some() {
            if self.tabs[idx].sleeping {
                if let Some(wv) = &self.tabs[idx].webview {
                    unsafe {
                        if let Ok(wv3) = wv.webview().cast::<ICoreWebView2_3>() {
                            let _ = wv3.Resume();
                        }
                    }
                }
                self.tabs[idx].sleeping = false;
            }
            self.tabs[idx].ready_to_show = true;
            self.tabs[idx].last_active = Instant::now();
            return;
        }
        let url = self.tabs[idx].url.clone();
        let incognito = self.tabs[idx].incognito;
        let blocked = self.tabs[idx].blocked_count.clone();
        let domain = self.tabs[idx].page_domain.clone();
        let wv = self.build_tab_webview(tab_id, &url, incognito, blocked, domain);
        let is_internal = url.starts_with(INTERNAL_ORIGIN);
        self.tabs[idx].webview = Some(wv);
        self.tabs[idx].unloaded = false;
        self.tabs[idx].sleeping = false;
        self.tabs[idx].ready_to_show = is_internal;
        self.tabs[idx].last_bounds = None;
        self.tabs[idx].last_visible = is_internal;
        self.tabs[idx].last_active = Instant::now();
    }

    pub fn close_tab(&mut self, tab_id: u64) {
        let Some(idx) = self.tabs.iter().position(|t| t.id == tab_id) else {
            return;
        };
        let removed = self.tabs.remove(idx);
        if self.media_sessions.remove(&tab_id).is_some() {
            self.broadcast_media_state();
            self.sync_media_bubble_visibility();
        }
        if !removed.incognito && !removed.url.is_empty() {
            self.store.push_closed_history(removed.title.clone(), removed.url.clone());
            crate::jumplist::update_jump_list(&self.store.closed_history);
            self.closed_tabs.push(removed.url);
            if self.closed_tabs.len() > 25 {
                self.closed_tabs.remove(0);
            }
        }
        if self.split_tab_id == Some(tab_id) {
            self.split_tab_id = None;
        }
        if self.tabs.is_empty() {
            self.create_tab(format!("{INTERNAL_ORIGIN}/newtab"), false, true);
            return;
        }
        if self.active_tab_id == tab_id {
            let new_idx = idx.min(self.tabs.len() - 1);
            let next_id = self.tabs[new_idx].id;
            self.active_tab_id = next_id;
            self.ensure_tab_loaded(next_id);
        }
        self.layout();
        self.push_chrome_state();
        self.session_dirty = true;
    }

    pub fn reopen_closed_tab(&mut self) {
        if let Some(url) = self.closed_tabs.pop() {
            self.create_tab(url, false, true);
        }
    }

    pub fn cycle_tab(&mut self, reverse: bool) {
        if self.tabs.len() < 2 {
            return;
        }
        let cur = self
            .tabs
            .iter()
            .position(|t| t.id == self.active_tab_id)
            .unwrap_or(0);
        let next = if reverse {
            if cur == 0 { self.tabs.len() - 1 } else { cur - 1 }
        } else {
            (cur + 1) % self.tabs.len()
        };
        let id = self.tabs[next].id;
        self.switch_tab(id);
    }

    pub fn navigate_active(&mut self, input: &str) {
        let target = protocol::resolve_omnibox_input(input, &self.store.settings);
        let id = self.active_tab_id;
        self.ensure_tab_loaded(id);
        if let Some(tab) = self.tabs.iter_mut().find(|t| t.id == id) {
            tab.url = target.clone();
            tab.blocked_count.store(0, Ordering::Relaxed);
            if let Ok(mut d) = tab.page_domain.write() {
                *d = protocol::extract_domain(&target);
            }
            if let Some(wv) = &tab.webview {
                let _ = wv.load_url(&target);
            }
        }
        let next_bm_vis = self.is_bookmarks_bar_visible();
        if self.last_bm_visible != next_bm_vis {
            self.last_bm_visible = next_bm_vis;
            self.layout();
        }
        self.push_chrome_state();
        self.session_dirty = true;
    }

    pub fn new_or_focus_internal(&mut self, stryx_url: &str) {
        let target = protocol::display_to_internal_url(stryx_url)
            .unwrap_or_else(|| format!("{INTERNAL_ORIGIN}/newtab"));
        let (target_base, target_hash) = match target.split_once('#') {
            Some((b, h)) => (b, Some(h)),
            None => (target.as_str(), None),
        };
        // Avoid duplicate Settings / Updates tabs even when #hash or trailing slash differs!
        let norm_target = target_base.trim_end_matches('/');
        let existing_id = self
            .tabs
            .iter()
            .find(|t| t.url.split('#').next().unwrap_or(&t.url).trim_end_matches('/') == norm_target)
            .map(|t| t.id);
        if let Some(id) = existing_id {
            self.switch_tab(id);
            if let Some(h) = target_hash {
                if let Some(tab) = self.tabs.iter_mut().find(|t| t.id == id) {
                    tab.url = target.clone();
                    if let Some(wv) = &tab.webview {
                        let js = format!("location.hash = '{h}'; window.__stryxSelectSection && window.__stryxSelectSection('{h}');");
                        let _ = wv.evaluate_script(&js);
                    }
                }
            }
            self.push_chrome_state();
            return;
        }
        self.create_tab(target, false, true);
    }

    pub fn toggle_split_view(&mut self) {
        if self.split_tab_id.is_some() {
            self.split_tab_id = None;
        } else if let Some(other) = self.tabs.iter().find(|t| t.id != self.active_tab_id) {
            let other_id = other.id;
            self.ensure_tab_loaded(other_id);
            self.split_tab_id = Some(other_id);
        } else {
            let new_id = self.create_tab(format!("{INTERNAL_ORIGIN}/newtab"), false, false);
            self.ensure_tab_loaded(new_id);
            self.split_tab_id = Some(new_id);
        }
        self.layout();
        self.push_chrome_state();
    }

    fn ensure_media_bubble_webview(&mut self) {
        if self.media_bubble_wv.is_some() {
            return;
        }
        let bubble_proxy = self.proxy.clone();
        let bubble_dir = self.store.data_dir.clone();
        let resolved_ui = state::resolve_ui_theme(&self.store.settings.ui_theme);
        let ((br, bg, bb), _, _) = state::ui_theme_palette_rgb(resolved_ui);
        let wv = WebViewBuilder::new_with_web_context(&mut self.web_context)
            .with_bounds(make_rect(0.0, 0.0, 448.0, 104.0))
            .with_additional_browser_args(STRYX_WEBVIEW_ARGS)
            .with_browser_extensions_enabled(true)
            .with_custom_protocol("stryx".into(), move |_id, req| {
                protocol::serve(bubble_dir.clone(), req)
            })
            .with_background_color((br, bg, bb, 255))
            .with_url(&format!("{INTERNAL_ORIGIN}/media-bubble"))
            .with_ipc_handler(move |req| {
                let _ = bubble_proxy.send_event(UserEvent::Ipc {
                    raw: req.body().to_string(),
                });
            })
            .build_as_child(&self.media_bubble_win)
            .expect("Failed to create media bubble WebView");
        self.apply_preferred_color_scheme_to(&wv);
        self.apply_webview2_engine_settings(&wv, false);
        set_wv_memory_low(&wv, true);
        unsafe {
            if let Ok(s) = wv.webview().Settings() {
                let _ = s.SetAreDefaultContextMenusEnabled(false);
            }
        }
        self.media_bubble_wv = Some(wv);
    }

    fn ensure_popover_webview(&mut self) {
        if self.side_panel.is_some() {
            return;
        }
        let data_dir = self.store.data_dir.clone();
        let proxy = self.proxy.clone();
        let sp = WebViewBuilder::new_with_web_context(&mut self.web_context)
            .with_bounds(make_rect(0.0, 0.0, 348.0, 420.0))
            .with_additional_browser_args(STRYX_WEBVIEW_ARGS)
            .with_browser_extensions_enabled(true)
            .with_custom_protocol("stryx".into(), move |_id, req| protocol::serve(data_dir.clone(), req))
            .with_background_color((24, 25, 29, 255))
            .with_url(&format!("{INTERNAL_ORIGIN}/sidepanel"))
            .with_ipc_handler(move |req| {
                let _ = proxy.send_event(UserEvent::Ipc {
                    raw: req.body().to_string(),
                });
            })
            .build_as_child(&self.side_panel_win)
            .expect("Failed to create popover WebView");
        self.apply_preferred_color_scheme_to(&sp);
        self.apply_webview2_engine_settings(&sp, false);
        set_wv_memory_low(&sp, true);
        unsafe {
            if let Ok(s) = sp.webview().Settings() {
                let _ = s.SetAreDefaultContextMenusEnabled(false);
            }
        }
        self.side_panel = Some(sp);
    }

    pub fn open_extension_popup_win(&mut self, ext_id: &str, page: &str, anchor_x: Option<f64>) {
        // Toggle closed ONLY if clicking the exact same extension that is already open!
        if self.ext_popup_visible && self.ext_popup_current_id.as_deref() == Some(ext_id) {
            self.close_ext_popup();
            return;
        }
        if let Some(t) = self.ext_popup_closed_at {
            if t.elapsed() < Duration::from_millis(160) && self.ext_popup_current_id.as_deref() == Some(ext_id) {
                self.ext_popup_closed_at = None;
                return;
            }
        }
        self.close_panel();

        // Normalize leading "./" and "/" from manifest paths (e.g. CocoCut's "./popup.html")
        let mut resolved_page = page
            .trim()
            .trim_start_matches("./")
            .trim_start_matches('/')
            .to_string();
        let mut fallback_web_url: Option<String> = None;

        if let Some(meta) = self
            .store
            .settings
            .installed_extensions
            .iter()
            .find(|e| e.id == ext_id)
        {
            if resolved_page.is_empty() {
                if let Some(p) = &meta.popup_path {
                    resolved_page = p.trim_start_matches("./").trim_start_matches('/').to_string();
                } else if let Some(o) = &meta.options_path {
                    resolved_page = o.trim_start_matches("./").trim_start_matches('/').to_string();
                }
            }
            if resolved_page.is_empty() && !meta.path.is_empty() {
                let mf = PathBuf::from(&meta.path).join("manifest.json");
                if let Ok(raw) = std::fs::read_to_string(&mf) {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                        if let Some(p) = val
                            .get("action")
                            .and_then(|a| a.get("default_popup"))
                            .or_else(|| val.get("browser_action").and_then(|a| a.get("default_popup")))
                            .or_else(|| val.get("page_action").and_then(|a| a.get("default_popup")))
                            .or_else(|| val.get("side_panel").and_then(|a| a.get("default_path")))
                            .or_else(|| val.get("options_page"))
                            .or_else(|| val.get("options_ui").and_then(|a| a.get("page")))
                            .and_then(|v| v.as_str())
                        {
                            resolved_page = p.trim_start_matches("./").trim_start_matches('/').to_string();
                        }
                        if resolved_page.is_empty() {
                            if let Some(hp) = val.get("homepage_url").and_then(|v| v.as_str()) {
                                if hp.starts_with("http://") || hp.starts_with("https://") {
                                    fallback_web_url = Some(hp.to_string());
                                }
                            }
                        }
                    }
                }
            }
            if resolved_page.is_empty() && fallback_web_url.is_none() {
                let nm_lc = meta.name.to_lowercase();
                if nm_lc.contains("bing") && nm_lc.contains("rewards") {
                    fallback_web_url = Some("https://rewards.bing.com".to_string());
                } else if nm_lc.contains("instant gaming") {
                    fallback_web_url = Some("https://www.instant-gaming.com".to_string());
                }
            }
        }

        if ext_id.is_empty() || resolved_page.is_empty() {
            if let Some(u) = fallback_web_url {
                self.close_ext_popup();
                self.create_tab(u, false, true);
                return;
            }
            self.new_or_focus_internal("stryx://settings#extensions");
            return;
        }

        let url = format!("chrome-extension://{ext_id}/{resolved_page}");
        let switching_ext = self.ext_popup_current_id.as_deref() != Some(ext_id);
        if self.ext_popup_wv.is_none() || switching_ext {
            // Recreate WebView when switching extension origins so stale workers/state never bleed across!
            self.ext_popup_wv = None;
            let proxy = self.proxy.clone();
            let nw_proxy = self.proxy.clone();
            let wv = WebViewBuilder::new_with_web_context(&mut self.web_context)
                .with_bounds(make_rect(0.0, 0.0, 412.0, 560.0))
                .with_additional_browser_args(STRYX_WEBVIEW_ARGS)
                .with_browser_extensions_enabled(true)
                .with_background_color((24, 25, 29, 255))
                .with_url(&url)
                .with_new_window_req_handler(move |target_url, _features| {
                    if target_url.starts_with("http://") || target_url.starts_with("https://") {
                        let _ = nw_proxy.send_event(UserEvent::OpenUrlInNewTab {
                            url: target_url,
                            incognito: false,
                        });
                        NewWindowResponse::Deny
                    } else {
                        NewWindowResponse::Allow
                    }
                })
                .with_ipc_handler(move |req| {
                    let _ = proxy.send_event(UserEvent::Ipc {
                        raw: req.body().to_string(),
                    });
                })
                .build_as_child(&self.ext_popup_win)
                .expect("Failed to create extension popup WebView");
            self.apply_preferred_color_scheme_to(&wv);
            set_wv_memory_low(&wv, true);
            self.ext_popup_wv = Some(wv);
            self.ext_popup_current_id = Some(ext_id.to_string());
        } else if let Some(wv) = &self.ext_popup_wv {
            let _ = wv.load_url(&url);
        }

        let (w, h) = self.last_win_size;
        let (_, in_t, _, _) = self.content_insets();
        let pw = 412.0f64.min((w - 20.0).max(300.0));
        let ph = 560.0f64.min((h - in_t - 18.0).max(280.0));
        let lx = anchor_x
            .map(|ax| (ax - pw + 28.0).clamp(10.0, (w - pw - 10.0).max(10.0)))
            .unwrap_or_else(|| (w - pw - 16.0).max(10.0));
        let ly = in_t + 4.0;
        let scale = self.window.scale_factor().max(1.0);
        let origin = self.window.inner_position().unwrap_or(PhysicalPosition::new(0, 0));
        let phys_x = origin.x + (lx * scale).round() as i32;
        let phys_y = origin.y + (ly * scale).round() as i32;

        let _ = self.ext_popup_win.set_inner_size(LogicalSize::new(pw, ph));
        if let Some(wv) = &self.ext_popup_wv {
            let _ = wv.set_bounds(make_rect(0.0, 0.0, pw, ph));
            let _ = wv.set_visible(true);
        }
        self.ext_popup_win.set_outer_position(PhysicalPosition::new(phys_x, phys_y));
        self.ext_popup_opened_at = Some(Instant::now());
        self.ext_popup_win.set_visible(true);
        bring_window_top(&self.ext_popup_win);
        self.ext_popup_win.set_focus();
        self.ext_popup_visible = true;
    }

    pub fn close_ext_popup(&mut self) {
        if !self.ext_popup_visible {
            return;
        }
        self.ext_popup_visible = false;
        self.ext_popup_opened_at = None;
        self.ext_popup_closed_at = Some(Instant::now());
        self.ext_popup_win.set_visible(false);
        // Drop closed extension popup WebView immediately so it consumes 0 MB RAM in background.
        self.ext_popup_wv = None;
        self.ext_popup_current_id = None;
    }

    pub fn toggle_panel_at(&mut self, mode: &str, anchor_x: Option<f64>) {
        self.toggle_panel_at_folder(mode, anchor_x, None);
    }

    pub fn toggle_panel_at_folder(&mut self, mode: &str, anchor_x: Option<f64>, folder: Option<String>) {
        self.close_ext_popup();
        if !self.panel_visible {
            self.panel_mode = None;
        }
        if self.panel_visible
            && self.panel_mode.as_deref() == Some(mode)
            && self.panel_folder == folder
            && !self.panel_pending_show
            && is_window_visible_raw(&self.side_panel_win)
        {
            self.close_panel();
            return;
        }
        if let Some((ref prev_mode, at)) = self.panel_closed_at {
            if prev_mode == mode && at.elapsed() < Duration::from_millis(190) {
                self.panel_closed_at = None;
                return;
            }
        }
        // Always hide old popup & wait for sidepanel.js measure+reveal so popovers NEVER flash black!
        hide_window_raw(&self.side_panel_win);
        self.panel_last_bounds = None;
        self.panel_pending_show = true;
        self.panel_seq += 1;
        self.context_data = None;
        self.panel_mode = Some(mode.to_string());
        self.panel_folder = folder;
        self.panel_anchor_x = anchor_x;
        self.panel_height = None;
        self.panel_visible = true;
        self.ensure_popover_webview();
        if let Some(sp) = &self.side_panel {
            set_wv_memory_low(sp, false);
        }
        self.position_and_show_popover();
        self.push_panel_state();
        self.push_chrome_state();
    }

    pub fn open_custom_context_menu(&mut self, mode: &str, payload: ContextMenuPayload) {
        self.close_ext_popup();
        let x = payload.x;
        hide_window_raw(&self.side_panel_win);
        self.panel_last_bounds = None;
        self.panel_pending_show = true;
        self.panel_seq += 1;
        self.context_data = Some(payload);
        self.panel_mode = Some(mode.to_string());
        self.panel_folder = None;
        self.panel_anchor_x = Some(x);
        self.panel_height = None;
        self.panel_visible = true;
        self.ensure_popover_webview();
        if let Some(sp) = &self.side_panel {
            set_wv_memory_low(sp, false);
        }
        self.position_and_show_popover();
        self.push_panel_state();
    }

    pub fn open_context_menu(
        &mut self,
        x: f64,
        y: f64,
        link_url: Option<String>,
        is_tab: bool,
        tab_id: Option<u64>,
        is_newtab: bool,
    ) {
        let mode = if is_tab { "tab_context" } else { "context" };
        self.open_custom_context_menu(
            mode,
            ContextMenuPayload {
                x,
                y,
                link_url,
                is_tab,
                tab_id,
                is_newtab,
                ..Default::default()
            },
        );
    }

    pub fn handle_query_suggestions(
        &mut self,
        source: &str,
        query: &str,
        seq: u64,
        rect: Option<(f64, f64, f64)>,
    ) {
        let engine = self.store.settings.search_engine.clone();
        let local = crate::suggest::local_suggestions(
            query,
            &self.store.history,
            &self.store.bookmarks,
            &engine,
            6,
        );

        if source == "omnibox" {
            self.omnibox_rect = rect.or(self.omnibox_rect);
            self.suggest_seq = seq;
            self.suggest_query = query.to_string();
            self.suggest_items = local.clone();
            if local.is_empty() && query.trim().is_empty() {
                if self.panel_mode.as_deref() == Some("omnibox_suggest") {
                    self.close_panel();
                }
                return;
            }
            let switching_mode = self.panel_visible && self.panel_mode.as_deref() != Some("omnibox_suggest");
            if switching_mode {
                hide_window_raw(&self.side_panel_win);
                self.panel_last_bounds = None;
                self.panel_pending_show = true;
            } else if !self.panel_visible {
                self.panel_pending_show = false;
            }
            self.close_ext_popup();
            self.panel_seq += 1;
            self.context_data = None;
            self.panel_mode = Some("omnibox_suggest".into());
            self.panel_folder = None;
            self.panel_height = Some((local.len() as f64 * 48.0 + 18.0).clamp(62.0, 328.0));
            self.panel_visible = true;
            self.ensure_popover_webview();
            if let Some(sp) = &self.side_panel {
                set_wv_memory_low(sp, false);
            }
            self.position_and_show_popover();
            self.push_panel_state();
            self.push_suggestions_to_chrome(query, seq, &local);
        } else {
            if self.panel_mode.as_deref() == Some("omnibox_suggest") {
                self.close_panel();
            }
            self.newtab_suggest_seq = seq;
            self.push_suggestions_to_newtab(query, seq, &local);
        }

        let trimmed = query.trim().to_string();
        if trimmed.len() >= 2 {
            let proxy = self.proxy.clone();
            let src = source.to_string();
            std::thread::spawn(move || {
                let remote = crate::suggest::fetch_remote_suggestions(&trimmed, &engine);
                if !remote.is_empty() {
                    let _ = proxy.send_event(UserEvent::SuggestionsReady {
                        source: src,
                        query: trimmed,
                        seq,
                        remote,
                    });
                }
            });
        }
    }

    pub fn apply_remote_suggestions(&mut self, source: &str, query: &str, seq: u64, remote: Vec<String>) {
        let engine = self.store.settings.search_engine.clone();
        if source == "omnibox" {
            if seq != self.suggest_seq || self.panel_mode.as_deref() != Some("omnibox_suggest") {
                return;
            }
            let local = crate::suggest::local_suggestions(
                query,
                &self.store.history,
                &self.store.bookmarks,
                &engine,
                6,
            );
            let merged = crate::suggest::merge_remote(&local, &remote, &engine, 6);
            self.suggest_items = merged.clone();
            self.panel_height = Some((merged.len() as f64 * 48.0 + 18.0).clamp(62.0, 328.0));
            self.position_and_show_popover();
            self.push_panel_state();
            self.push_suggestions_to_chrome(query, seq, &merged);
        } else if source == "newtab" {
            if seq != self.newtab_suggest_seq {
                return;
            }
            let local = crate::suggest::local_suggestions(
                query,
                &self.store.history,
                &self.store.bookmarks,
                &engine,
                6,
            );
            let merged = crate::suggest::merge_remote(&local, &remote, &engine, 6);
            self.push_suggestions_to_newtab(query, seq, &merged);
        }
    }

    pub fn set_omnibox_suggest_selected(&self, index: Option<usize>) {
        if self.panel_mode.as_deref() != Some("omnibox_suggest") {
            return;
        }
        if let Some(sp) = &self.side_panel {
            let idx_val = index.map(|i| json!(i)).unwrap_or(json!(null));
            let js = format!("window.__stryxSuggestSelect && window.__stryxSuggestSelect({idx_val});");
            let _ = sp.evaluate_script(&js);
        }
    }

    fn push_suggestions_to_chrome(&self, query: &str, seq: u64, items: &[crate::suggest::SuggestItem]) {
        let payload = json!({ "query": query, "seq": seq, "items": items });
        let js = format!("window.__stryxOmniboxSuggestions && window.__stryxOmniboxSuggestions({payload});");
        let _ = self.chrome.evaluate_script(&js);
    }

    fn push_suggestions_to_newtab(&self, query: &str, seq: u64, items: &[crate::suggest::SuggestItem]) {
        let payload = json!({ "query": query, "seq": seq, "items": items });
        let js = format!("window.__stryxNewtabSuggestions && window.__stryxNewtabSuggestions({payload});");
        for tab in &self.tabs {
            if tab.id == self.active_tab_id && tab.url.starts_with(INTERNAL_ORIGIN) && !tab.url.contains("/settings") {
                if let Some(wv) = &tab.webview {
                    let _ = wv.evaluate_script(&js);
                }
            }
        }
    }

    pub fn cache_google_avatar_async(&self, email: String, url: String) {
        if !url.starts_with("https://") || !state::is_valid_google_avatar_url(&url) {
            return;
        }
        let proxy = self.proxy.clone();
        let data_dir = self.store.data_dir.clone();
        std::thread::spawn(move || {
            let tls = ureq::tls::TlsConfig::builder()
                .provider(ureq::tls::TlsProvider::NativeTls)
                .build();
            let agent = ureq::Agent::config_builder()
                .tls_config(tls)
                .timeout_global(Some(Duration::from_secs(7)))
                .build()
                .new_agent();
            let resp = agent
                .get(&url)
                .header(
                    "User-Agent",
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                )
                .call();
            let Ok(mut resp) = resp else { return };
            if resp.status().as_u16() != 200 {
                return;
            }
            let ct = resp
                .headers()
                .get("content-type")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
                .to_ascii_lowercase();
            if !ct.starts_with("image/") || ct.contains("svg") {
                return;
            }
            let Ok(bytes) = resp.body_mut().read_to_vec() else { return };
            if bytes.len() < 400 || bytes.len() > 524_288 {
                return;
            }
            let ext = if ct.contains("png") || bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
                "png"
            } else if ct.contains("webp") {
                "webp"
            } else {
                "jpg"
            };
            let mut hash: u64 = 14695981039346656037;
            for b in format!("{email}|{url}").bytes() {
                hash ^= b as u64;
                hash = hash.wrapping_mul(1099511628211);
            }
            let fname = format!("g_{hash:016x}.{ext}");
            let av_dir = data_dir.join("avatars");
            if fs::create_dir_all(&av_dir).is_err() {
                return;
            }
            let target = av_dir.join(&fname);
            if fs::write(&target, &bytes).is_ok() {
                let local_url = format!("{INTERNAL_ORIGIN}/user-avatar/{fname}");
                let _ = proxy.send_event(UserEvent::GoogleAvatarCached { email, local_url });
            }
        });
    }

    pub fn resize_popover(&mut self, height: f64, reveal: bool, seq: Option<u64>) {
        if !self.panel_visible || self.panel_mode.is_none() {
            return;
        }
        if let Some(s) = seq {
            if s != self.panel_seq {
                return;
            }
        }
        let is_ctx = matches!(
            self.panel_mode.as_deref(),
            Some("context" | "tab_context" | "edit_context" | "chrome_context")
        );
        let max_h = if is_ctx {
            (self.last_win_size.1 - 44.0).max(160.0)
        } else {
            (self.last_win_size.1 - self.chrome_height() - 14.0).max(120.0)
        };
        let next_h = height.clamp(64.0, max_h);
        let size_changed = self
            .panel_height
            .map(|prev| (prev - next_h).abs() >= 2.0)
            .unwrap_or(true);
        if size_changed {
            self.panel_height = Some(next_h);
        }
        if reveal {
            self.panel_pending_show = false;
        }
        if size_changed || reveal {
            self.position_and_show_popover();
        }
    }

    pub fn capture_tab_preview(&self, tab_id: u64) {
        let Some(tab) = self.tabs.iter().find(|t| t.id == tab_id) else { return };
        if tab.incognito || !tab.last_visible {
            return;
        }
        let Some(wv) = &tab.webview else { return };
        let tmp_path = std::env::temp_dir().join(format!("stryx_prev_{}_{}.jpg", std::process::id(), tab_id));
        let path_str = tmp_path.to_string_lossy().to_string();
        let proxy = self.proxy.clone();
        unsafe {
            let hpath = HSTRING::from(path_str.as_str());
            if let Ok(stream) = SHCreateStreamOnFileEx(&hpath, (STGM_CREATE | STGM_WRITE).0, 0, true, None) {
                let p_cb = tmp_path.clone();
                let handler = CapturePreviewCompletedHandler::create(Box::new(move |hr| {
                    if hr.is_ok() {
                        if let Ok(bytes) = std::fs::read(&p_cb) {
                            if bytes.len() > 256 && bytes.len() < 1_800_000 {
                                let b64 = encode_base64(&bytes);
                                let data_url = format!("data:image/jpeg;base64,{b64}");
                                let _ = proxy.send_event(UserEvent::TabPreviewCaptured { tab_id, data_url });
                            }
                        }
                    }
                    let _ = std::fs::remove_file(&p_cb);
                    Ok(())
                }));
                let _ = wv.webview().CapturePreview(
                    COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_JPEG,
                    &stream,
                    &handler,
                );
            }
        }
    }

    pub fn show_tab_preview(&mut self, tab_id: u64, anchor_x: f64) {
        if self.store.settings.vertical_tabs {
            return;
        }
        if self.panel_visible && self.panel_mode.as_deref() != Some("tab_preview") {
            return;
        }
        if !self.tabs.iter().any(|t| t.id == tab_id) {
            return;
        }
        if tab_id == self.active_tab_id {
            let missing = self.tabs.iter().find(|t| t.id == tab_id).map(|t| t.preview_data_url.is_none()).unwrap_or(false);
            if missing {
                self.capture_tab_preview(tab_id);
            }
        }
        let switching = self.panel_mode.as_deref() != Some("tab_preview") || self.preview_tab_id != Some(tab_id);
        if switching {
            self.panel_last_bounds = None;
            self.panel_height = None;
            self.panel_pending_show = true;
            self.panel_seq += 1;
        }
        self.preview_tab_id = Some(tab_id);
        self.panel_mode = Some("tab_preview".into());
        self.panel_folder = None;
        self.panel_anchor_x = Some(anchor_x);
        self.panel_visible = true;
        self.ensure_popover_webview();
        if let Some(sp) = &self.side_panel {
            set_wv_memory_low(sp, false);
        }
        self.position_and_show_popover();
        self.push_panel_state();
    }

    pub fn hide_tab_preview(&mut self) {
        if self.panel_mode.as_deref() == Some("tab_preview") {
            self.preview_tab_id = None;
            self.close_panel();
        }
    }

    pub fn close_panel(&mut self) {
        if !self.panel_visible && self.panel_mode.is_none() {
            return;
        }
        let closing_mode = self.panel_mode.clone().unwrap_or_default();
        self.panel_seq += 1;
        self.panel_closed_at = Some((closing_mode, Instant::now()));
        self.panel_mode = None;
        self.panel_folder = None;
        self.panel_visible = false;
        self.panel_pending_show = false;
        self.panel_last_bounds = None;
        hide_window_raw(&self.side_panel_win);
        if let Some(sp) = &self.side_panel {
            let _ = sp.evaluate_script("window.__stryxPanelClosing && window.__stryxPanelClosing();");
            set_wv_memory_low(sp, true);
        }
        self.push_chrome_state();
    }

    pub fn finish_hide_panel(&mut self, seq: u64) {
        if seq != self.panel_seq || self.panel_mode.is_some() {
            return;
        }
        self.panel_visible = false;
        hide_window_raw(&self.side_panel_win);
    }

    fn compute_popover_bounds(&self) -> (f64, f64, f64, f64) {
        let (w, h) = self.last_win_size;
        let (in_l, in_t, in_r, _) = self.content_insets();
        let mode = self.panel_mode.as_deref().unwrap_or("menu");

        if mode == "tab_preview" {
            let pw = 264.0f64.min((w - 20.0).max(200.0));
            let ph = self.panel_height.unwrap_or(204.0).clamp(68.0, 250.0);
            let ax = self.panel_anchor_x.unwrap_or(in_l + 140.0);
            let x = (ax - pw / 2.0).clamp(10.0, (w - pw - 10.0).max(10.0));
            let y = 38.0 + 2.0;
            return (x, y, pw, ph);
        }

        if mode == "omnibox_suggest" {
            let (ox, oy, ow) = self.omnibox_rect.unwrap_or((180.0, in_t - 4.0, (w - 420.0).max(320.0)));
            let pw = ow.clamp(280.0, (w - 20.0).max(280.0));
            let ph = self.panel_height.unwrap_or(200.0).clamp(56.0, (h - oy - 16.0).max(120.0));
            let x = ox.clamp(8.0, (w - pw - 8.0).max(8.0));
            let y = (oy + 5.0).clamp(32.0, (h - ph - 8.0).max(32.0));
            return (x, y, pw, ph);
        }

        if mode == "context" || mode == "tab_context" || mode == "edit_context" || mode == "chrome_context" {
            let pw = if mode == "edit_context" { 224.0 } else { 252.0 };
            let default_h = match mode {
                "edit_context" => 160.0,
                "chrome_context" => 246.0,
                "tab_context" => 344.0,
                _ => {
                    if self.context_data.as_ref().map(|c| c.is_newtab).unwrap_or(false) {
                        296.0
                    } else {
                        396.0
                    }
                }
            };
            let ph = self.panel_height.unwrap_or(default_h).min((h - 46.0).max(120.0));
            let (cx, cy) = self
                .context_data
                .as_ref()
                .map(|c| (c.x, c.y))
                .unwrap_or((in_l + 160.0, in_t));
            let x = cx.clamp(8.0, (w - pw - 8.0).max(8.0));
            let min_y = if mode == "edit_context" || mode == "chrome_context" { 28.0 } else { 40.0 };
            let y = cy.clamp(min_y, (h - ph - 8.0).max(min_y));
            return (x, y, pw, ph);
        }

        let (pw, default_h): (f64, f64) = match mode {
            "menu" => (296.0, 790.0),
            "audio_mixer" => (340.0, 514.0),
            "siteinfo" => (336.0, 410.0),
            "shield" => (328.0, 340.0),
            "account" => (364.0, 580.0),
            "extensions" => (348.0, 380.0),
            "bookmarks" | "bookmarks_overflow" | "bookmark_folder" => (348.0, 420.0),
            "history" => (368.0, 470.0),
            "downloads" => (344.0, 340.0),
            "commands" => (460.0, 410.0),
            "tabs" => (364.0, 430.0),
            "notes" => (348.0, 420.0),
            "reading" => (348.0, 390.0),
            "qrcode" => (296.0, 344.0),
            _ => (340.0, 380.0),
        };
        let toolbar_bottom = if self.store.settings.vertical_tabs {
            44.0
        } else {
            38.0 + 44.0
        };
        let ph = self.panel_height.unwrap_or(default_h).min((h - toolbar_bottom - 14.0).max(160.0));
        let pw = pw.min((w - 20.0).max(220.0));

        let x = if mode == "commands" || mode == "qrcode" {
            ((w - pw) / 2.0).max(10.0)
        } else if mode == "siteinfo" || mode == "bookmark_folder" {
            self.panel_anchor_x
                .unwrap_or(in_l + 140.0)
                .clamp(10.0, (w - pw - 10.0).max(10.0))
        } else if let Some(ax) = self.panel_anchor_x {
            // Exact right-edge alignment directly beneath the clicked toolbar button!
            (ax - pw).clamp(10.0, (w - pw - 10.0).max(10.0))
        } else {
            (w - in_r - pw - 10.0).max(10.0)
        };
        let y = if mode == "commands" || mode == "qrcode" {
            toolbar_bottom + 24.0
        } else if mode == "bookmarks_overflow" || mode == "bookmark_folder" {
            in_t + 2.0
        } else {
            toolbar_bottom + 3.0
        };
        (x, y, pw, ph)
    }

    pub fn position_and_show_popover(&mut self) {
        if !self.panel_visible || self.panel_mode.is_none() {
            return;
        }
        let (px, py, pw, ph) = self.compute_popover_bounds();
        let scale = self.window.scale_factor().max(1.0);
        let origin = self.window.inner_position().unwrap_or(PhysicalPosition::new(0, 0));
        let phys_x = origin.x + (px * scale).round() as i32;
        let phys_y = origin.y + (py * scale).round() as i32;
        let key = (phys_x, phys_y, pw.round() as i32, ph.round() as i32);

        if self.panel_last_bounds != Some(key) {
            let _ = self.side_panel_win.set_inner_size(LogicalSize::new(pw, ph));
            if let Some(sp) = &self.side_panel {
                let _ = sp.set_bounds(make_rect(0.0, 0.0, pw, ph));
            }
            self.side_panel_win.set_outer_position(PhysicalPosition::new(phys_x, phys_y));
            self.panel_last_bounds = Some(key);
        }
        if !self.panel_pending_show && !is_window_visible_raw(&self.side_panel_win) {
            if let Some(sp) = &self.side_panel {
                let _ = sp.set_visible(true);
            }
            self.panel_opened_at = Some(Instant::now());
            if matches!(self.panel_mode.as_deref(), Some("omnibox_suggest" | "tab_preview")) {
                show_window_top_noactivate(&self.side_panel_win);
            } else {
                self.side_panel_win.set_visible(true);
                bring_window_top(&self.side_panel_win);
                self.side_panel_win.set_focus();
            }
        }
    }

    pub fn layout(&mut self) {
        let (w, h) = self.last_win_size;
        let scale = self.window.scale_factor();
        let wi = w.round() as i32;
        let hi = h.round() as i32;

        if self.chrome_last_bounds != Some((wi, hi)) {
            let _ = self.chrome.set_bounds(make_rect(0.0, 0.0, w, h));
            let _ = self.chrome.set_visible(true);
            self.chrome_last_bounds = Some((wi, hi));
        }

        let z_key = (
            self.active_tab_id,
            self.split_tab_id,
            self.splash_active || self.show_profile_picker,
        );
        let z_changed = self.last_z_key != z_key;

        if self.splash_active || self.show_profile_picker {
            if z_changed {
                bring_to_front(&self.chrome);
                self.last_z_key = z_key;
            }
            for tab in &mut self.tabs {
                if tab.last_visible {
                    if let Some(wv) = &tab.webview {
                        let _ = wv.set_visible(false);
                    }
                    tab.last_visible = false;
                }
            }
            hide_window_raw(&self.side_panel_win);
            self.ext_popup_win.set_visible(false);
            return;
        }

        if z_changed {
            send_to_bottom(&self.chrome);
        }

        let (in_l, in_t, in_r, _) = self.content_insets();
        let is_max = self.window.is_maximized();
        let frame_pad = if !self.store.settings.edge_window_frame {
            0.0
        } else if is_max {
            4.0
        } else {
            6.0
        };
        let slot_border = if frame_pad > 0.0 { 1.0 } else { 0.0 };
        let slot_area_x = in_l + frame_pad;
        let slot_area_y = in_t + if frame_pad > 0.0 { 1.0 } else { 0.0 };
        let slot_area_w = (w - slot_area_x - (in_r + frame_pad)).max(100.0);
        let slot_area_h = (h - slot_area_y - frame_pad).max(50.0);
        let top_y = slot_area_y + slot_border;
        let inner_h = (slot_area_h - 2.0 * slot_border).max(50.0);
        let corner_r: f64 = if frame_pad > 0.0 { 9.0 } else { 0.0 };
        let cr_i = corner_r.round() as i32;

        let active_id = self.active_tab_id;
        let split_id = self.split_tab_id.filter(|id| *id != active_id);

        // 2-Pass Tab Visibility: show INCOMING active/split WebView(s) BEFORE hiding OUTGOING ones
        // so switching tabs NEVER flashes the bare black window frame between frames!
        for tab in &mut self.tabs {
            let Some(wv) = &tab.webview else { continue };
            if !tab.ready_to_show {
                continue;
            }
            let target_rect = if tab.id == active_id {
                if split_id.is_some() {
                    let slot_w = ((slot_area_w - 6.0) / 2.0).floor().max(50.0);
                    Some((
                        slot_area_x + slot_border,
                        top_y,
                        (slot_w - 2.0 * slot_border).max(50.0),
                        inner_h,
                    ))
                } else {
                    Some((
                        slot_area_x + slot_border,
                        top_y,
                        (slot_area_w - 2.0 * slot_border).max(50.0),
                        inner_h,
                    ))
                }
            } else if split_id == Some(tab.id) {
                let slot_w = ((slot_area_w - 6.0) / 2.0).floor().max(50.0);
                let right_slot_x = slot_area_x + slot_w + 6.0;
                let right_slot_w = (slot_area_w - slot_w - 6.0).max(50.0);
                Some((
                    right_slot_x + slot_border,
                    top_y,
                    (right_slot_w - 2.0 * slot_border).max(50.0),
                    inner_h,
                ))
            } else {
                None
            };

            if let Some((tx, ty, tw, th)) = target_rect {
                let key = (tx.round() as i32, ty.round() as i32, tw.round() as i32, th.round() as i32, cr_i);
                if tab.last_bounds != Some(key) {
                    let _ = wv.set_bounds(make_rect(tx, ty, tw, th));
                    if corner_r > 0.0 {
                        apply_rounded_region(wv, tw, th, corner_r, scale);
                    } else {
                        clear_window_region(wv);
                    }
                    tab.last_bounds = Some(key);
                }
                if !tab.last_visible {
                    set_wv_memory_low(wv, false);
                    if tab.sleeping {
                        resume_wv(wv);
                        tab.sleeping = false;
                    }
                    let _ = wv.set_visible(true);
                    tab.last_visible = true;
                    if tab.url.starts_with(INTERNAL_ORIGIN) {
                        let _ = wv.evaluate_script("window.__stryxSetTabVisible && window.__stryxSetTabVisible(true);");
                    }
                }
                if z_changed {
                    bring_to_front(wv);
                }
            }
        }

        // Pass 2: hide outgoing inactive tabs AFTER incoming tab is already positioned & painted
        for tab in &mut self.tabs {
            let Some(wv) = &tab.webview else { continue };
            let keep_visible = tab.ready_to_show && (tab.id == active_id || split_id == Some(tab.id));
            if !keep_visible && tab.last_visible {
                let _ = wv.set_visible(false);
                tab.last_visible = false;
                set_wv_memory_low(wv, true);
                if tab.url.starts_with(INTERNAL_ORIGIN) {
                    let _ = wv.evaluate_script("window.__stryxSetTabVisible && window.__stryxSetTabVisible(false);");
                }
            }
        }

        if self.panel_visible && self.panel_mode.is_some() {
            self.position_and_show_popover();
        }
        self.last_z_key = z_key;
        self.sync_audio_viz_active();
    }

    pub fn sync_audio_viz_active(&self) {
        let win_shown = self.window.is_visible() && !self.window.is_minimized();
        let has_visible_newtab = win_shown
            && self.tabs.iter().any(|t| {
                let shown = t.id == self.active_tab_id || self.split_tab_id == Some(t.id);
                shown
                    && t.url.starts_with(INTERNAL_ORIGIN)
                    && t.url.contains("/newtab")
                    && t.webview.is_some()
            });
        crate::audio_viz::set_active(has_visible_newtab);
    }

    pub fn push_audio_spectrum(&self, frame: &crate::audio_viz::AudioSpectrumFrame) {
        if !self.window.is_visible() || self.window.is_minimized() {
            return;
        }
        let mut js = String::with_capacity(240);
        js.push_str("window.__stryxRealSpectrum && window.__stryxRealSpectrum([");
        for (i, v) in frame.bands.iter().enumerate() {
            if i > 0 {
                js.push(',');
            }
            let _ = std::fmt::Write::write_fmt(&mut js, format_args!("{:.3}", v));
        }
        let _ = std::fmt::Write::write_fmt(
            &mut js,
            format_args!("],{:.3},{:.3},{:.3});", frame.bass, frame.mid, frame.high),
        );
        for tab in &self.tabs {
            let shown = tab.id == self.active_tab_id || self.split_tab_id == Some(tab.id);
            if shown && tab.url.starts_with(INTERNAL_ORIGIN) && tab.url.contains("/newtab") {
                if let Some(wv) = &tab.webview {
                    let _ = wv.evaluate_script(&js);
                }
            }
        }
    }

    pub fn push_chrome_state(&self) {
        let active = self.tabs.iter().find(|t| t.id == self.active_tab_id);
        let active_url = active.map(|t| t.url.clone()).unwrap_or_default();
        let display_url = protocol::internal_to_display_url(&active_url);
        let blocked_count = active
            .map(|t| t.blocked_count.load(Ordering::Relaxed))
            .unwrap_or(0);
        let is_bookmarked = self.store.is_bookmarked(&active_url);

        let (update_available, latest_version, update_status, update_progress) = match &self.updater_state {
            UpdaterState::Checking => (false, None, "checking", 0u8),
            UpdaterState::Available { version, .. } => (true, Some(version.clone()), "available", 0u8),
            UpdaterState::Downloading { version, progress } => (true, Some(version.clone()), "downloading", *progress),
            UpdaterState::Ready { version, .. } => (true, Some(version.clone()), "ready", 100u8),
            _ => (false, None, "idle", 0u8),
        };

        let tabs: Vec<TabSummary> = self
            .tabs
            .iter()
            .map(|t| TabSummary {
                id: t.id,
                title: t.title.clone(),
                url: t.url.clone(),
                display_url: protocol::internal_to_display_url(&t.url),
                incognito: t.incognito,
                sleeping: t.sleeping,
                unloaded: t.unloaded,
                pinned: t.pinned,
                muted: t.muted,
                is_playing_audio: t.is_playing_audio || self.media_sessions.get(&t.id).map(|m| m.playing).unwrap_or(false),
                zoom_factor: t.zoom_factor,
                group_id: t.group_id.clone(),
                blocked_count: t.blocked_count.load(Ordering::Relaxed),
            })
            .collect();

        let active_zoom = active.map(|t| t.zoom_factor).unwrap_or(1.0);
        let active_extensions: Vec<serde_json::Value> = self
            .store
            .settings
            .installed_extensions
            .iter()
            .filter(|e| e.enabled && e.pinned && !state::is_system_extension(&e.id, &e.name))
            .map(|e| {
                json!({
                    "id": e.id,
                    "name": e.name,
                    "version": e.version,
                    "icon_data": e.icon_data,
                    "popup_path": e.popup_path,
                    "options_path": e.options_path,
                })
            })
            .collect();

        let bookmarks_bar: Vec<serde_json::Value> = self
            .store
            .bookmarks
            .iter()
            .take(120)
            .map(|b| json!({ "title": b.title, "url": b.url, "folder": b.folder }))
            .collect();
        let active_media = self.selected_media_payload();
        let active_profile = self.store.active_profile();
        let resolved_ui_theme = state::resolve_ui_theme(&self.store.settings.ui_theme);

        let payload = json!({
            "tabs": tabs,
            "groups": self.store.tab_groups,
            "activeTabId": self.active_tab_id,
            "splitTabId": self.split_tab_id,
            "activeUrl": active_url,
            "displayUrl": display_url,
            "activeZoom": active_zoom,
            "isBookmarked": is_bookmarked,
            "blockedCount": blocked_count,
            "adblockEnabled": self.store.settings.adblock_enabled,
            "trackerLevel": self.store.settings.tracker_level,
            "version": APP_VERSION,
            "updateAvailable": update_available,
            "updateStatus": update_status,
            "updateProgress": update_progress,
            "latestVersion": latest_version,
            "panelMode": self.panel_mode,
            "accountProvider": self.store.settings.account_provider,
            "accountEmail": self.store.settings.account_email,
            "accountName": self.store.settings.account_name,
            "accountAvatarUrl": self.store.settings.account_avatar_url,
            "audioEq": self.store.settings.audio_eq,
            "audioEqModified": self.store.settings.audio_eq.is_modified(),
            "hasActiveMedia": active_media.get("active").and_then(|v| v.as_bool()).unwrap_or(false),
            "activeProfile": active_profile,
            "profiles": state::enriched_profiles(&self.store.root_dir, &self.store.profiles),
            "showProfilePicker": self.show_profile_picker,
            "showPickerOnStartup": self.store.profiles.show_picker_on_startup,
            "installedExtensions": active_extensions,
            "edgeFrame": self.store.settings.edge_window_frame,
            "maximized": self.window.is_maximized(),
            "accent": self.store.settings.accent_color,
            "uiTheme": self.store.settings.ui_theme,
            "resolvedUiTheme": resolved_ui_theme,
            "lang": self.store.settings.language,
            "bookmarks": bookmarks_bar,
            "bookmarksBarVisible": self.is_bookmarks_bar_visible(),
            "bookmarksBarMode": self.store.settings.bookmarks_bar_mode,
            "bookmarksBarIconsOnly": self.store.settings.bookmarks_bar_icons_only,
            "verticalTabs": self.store.settings.vertical_tabs,
            "verticalTabsCollapsed": self.is_vertical_rail_visually_collapsed(),
            "verticalTabsAutoRetract": self.store.settings.vertical_tabs_auto_retract,
            "sidebarDockEnabled": self.store.settings.sidebar_dock_enabled,
            "sidebarDockSide": self.store.settings.sidebar_dock_side.as_str(),
            "webApps": self.web_apps,
            "activeMedia": active_media,
            "uiSfxEnabled": self.store.settings.ui_sfx_enabled,
            "uiSfxPack": self.store.settings.ui_sfx_pack,
            "canGoBack": true,
            "canGoForward": true
        });
        let js = format!("window.__stryxUpdateChrome && window.__stryxUpdateChrome({payload});");
        let _ = self.chrome.evaluate_script(&js);
    }

    pub fn push_panel_state(&self) {
        if !self.panel_visible {
            return;
        }
        let Some(sp) = &self.side_panel else { return };
        let active = self.tabs.iter().find(|t| t.id == self.active_tab_id);
        let active_url = active.map(|t| t.url.clone()).unwrap_or_default();
        let active_domain = active
            .and_then(|t| t.page_domain.read().ok().map(|d| d.clone()))
            .unwrap_or_default();
        let active_blocked = active
            .map(|t| t.blocked_count.load(Ordering::Relaxed))
            .unwrap_or(0);
        let total_blocked = self.adblock.total_blocked.load(Ordering::Relaxed);

        let tabs_summary: Vec<TabSummary> = self
            .tabs
            .iter()
            .map(|t| TabSummary {
                id: t.id,
                title: t.title.clone(),
                url: t.url.clone(),
                display_url: protocol::internal_to_display_url(&t.url),
                incognito: t.incognito,
                sleeping: t.sleeping,
                unloaded: t.unloaded,
                pinned: t.pinned,
                muted: t.muted,
                is_playing_audio: t.is_playing_audio || self.media_sessions.get(&t.id).map(|m| m.playing).unwrap_or(false),
                zoom_factor: t.zoom_factor,
                group_id: t.group_id.clone(),
                blocked_count: t.blocked_count.load(Ordering::Relaxed),
            })
            .collect();

        let preview_tab_payload = self.preview_tab_id.and_then(|pid| {
            self.tabs.iter().find(|t| t.id == pid).map(|t| {
                json!({
                    "id": t.id,
                    "title": t.title,
                    "displayUrl": protocol::internal_to_display_url(&t.url),
                    "domain": protocol::extract_domain(&t.url),
                    "incognito": t.incognito,
                    "sleeping": t.sleeping,
                    "unloaded": t.unloaded,
                    "pinned": t.pinned,
                    "active": t.id == self.active_tab_id,
                    "isPlayingAudio": t.is_playing_audio || self.media_sessions.get(&t.id).map(|m| m.playing).unwrap_or(false),
                    "preview": t.preview_data_url,
                })
            })
        });

        let payload = json!({
            "mode": self.panel_mode.clone().unwrap_or_else(|| "menu".into()),
            "panelSeq": self.panel_seq,
            "previewTab": preview_tab_payload,
            "folder": self.panel_folder,
            "settings": self.store.settings,
            "bookmarks": self.store.bookmarks,
            "history": self.store.history.iter().take(120).collect::<Vec<_>>(),
            "closedHistory": self.store.closed_history.iter().take(50).collect::<Vec<_>>(),
            "downloads": self.store.downloads.iter().take(40).collect::<Vec<_>>(),
            "readingList": self.store.reading_list,
            "tabs": tabs_summary,
            "groups": self.store.tab_groups,
            "activeTabId": self.active_tab_id,
            "activeUrl": active_url,
            "activeDomain": active_domain,
            "activeBlocked": active_blocked,
            "activeZoom": active.map(|t| t.zoom_factor).unwrap_or(1.0),
            "totalBlocked": total_blocked,
            "contextData": self.context_data,
            "webApps": self.web_apps,
            "profiles": self.store.profiles.profiles,
            "activeProfileId": self.store.profile_id,
            "resolvedUiTheme": state::resolve_ui_theme(&self.store.settings.ui_theme),
            "activeMedia": self.selected_media_payload(),
            "suggestQuery": self.suggest_query,
            "suggestions": self.suggest_items,
            "version": APP_VERSION,
        });
        let js = format!("window.__stryxPanelState && window.__stryxPanelState({payload});");
        let _ = sp.evaluate_script(&js);
    }

    pub fn broadcast_internal_state(&self, trigger_preview: bool) {
        let has_settings = self.tabs.iter().any(|t| t.url.contains("/settings") && t.webview.is_some());
        let has_newtab = self
            .tabs
            .iter()
            .any(|t| (t.url.contains("/newtab") || t.url == INTERNAL_ORIGIN || t.url == format!("{INTERNAL_ORIGIN}/")) && t.webview.is_some());
        if !has_settings && !has_newtab {
            return;
        }

        if has_newtab {
            let nt_payload = json!({
                "settings": self.store.settings,
                "resolvedUiTheme": state::resolve_ui_theme(&self.store.settings.ui_theme),
                "userThemes": self.cached_user_themes,
                "userSounds": self.cached_user_sounds,
                "activeMedia": self.selected_media_payload(),
                "triggerPreview": trigger_preview,
            });
            let nt_js = format!("window.__stryxApplyState && window.__stryxApplyState({nt_payload});");
            for tab in &self.tabs {
                if tab.url.starts_with(INTERNAL_ORIGIN) && !tab.url.contains("/settings") {
                    if let Some(wv) = &tab.webview {
                        let _ = wv.evaluate_script(&nt_js);
                    }
                }
            }
        }

        if !has_settings {
            return;
        }

        let tabs: Vec<TabSummary> = self
            .tabs
            .iter()
            .map(|t| TabSummary {
                id: t.id,
                title: t.title.clone(),
                url: t.url.clone(),
                display_url: protocol::internal_to_display_url(&t.url),
                incognito: t.incognito,
                sleeping: t.sleeping,
                unloaded: t.unloaded,
                pinned: t.pinned,
                muted: t.muted,
                is_playing_audio: t.is_playing_audio || self.media_sessions.get(&t.id).map(|m| m.playing).unwrap_or(false),
                zoom_factor: t.zoom_factor,
                group_id: t.group_id.clone(),
                blocked_count: t.blocked_count.load(Ordering::Relaxed),
            })
            .collect();
        let total_blocked = self.adblock.total_blocked.load(Ordering::Relaxed);
        let payload = json!({
            "settings": self.store.settings,
            "version": APP_VERSION,
            "updater": self.updater_state,
            "tabs": tabs,
            "bookmarks": self.store.bookmarks,
            "history": self.store.history,
            "closedHistory": self.store.closed_history,
            "downloads": self.store.downloads,
            "groups": self.store.tab_groups,
            "perf": self.cached_perf,
            "totalBlocked": total_blocked,
            "userThemes": self.cached_user_themes,
            "userSounds": self.cached_user_sounds,
            "detectedBrowsers": self.cached_browsers,
            "detectedExtensions": self.cached_extensions,
            "lastImportReport": self.last_import_report,
            "lastStatusMsg": self.last_status_msg,
            "webApps": self.web_apps,
            "profiles": state::enriched_profiles(&self.store.root_dir, &self.store.profiles),
            "activeProfileId": self.store.profile_id,
            "showPickerOnStartup": self.store.profiles.show_picker_on_startup,
            "resolvedUiTheme": state::resolve_ui_theme(&self.store.settings.ui_theme),
            "activeMedia": self.selected_media_payload(),
            "draftTemplate": {
                "open": self.draft_template_open,
                "closed": self.draft_template_closed,
                "sound": self.draft_template_sound,
            },
            "triggerPreview": trigger_preview,
        });
        let js = format!("window.__stryxApplyState && window.__stryxApplyState({payload});");
        for tab in &self.tabs {
            if tab.url.starts_with(INTERNAL_ORIGIN) && tab.url.contains("/settings") {
                if let Some(wv) = &tab.webview {
                    let _ = wv.evaluate_script(&js);
                }
            }
        }
    }

    pub fn broadcast_updater_state(&self) {
        let payload = serde_json::to_string(&self.updater_state).unwrap_or_else(|_| "{}".into());
        let js = format!("window.__stryxUpdaterEvent && window.__stryxUpdaterEvent({payload});");
        for tab in &self.tabs {
            if tab.url.starts_with(&format!("{INTERNAL_ORIGIN}/updates"))
                || tab.url.starts_with(&format!("{INTERNAL_ORIGIN}/settings"))
            {
                if let Some(wv) = &tab.webview {
                    let _ = wv.evaluate_script(&js);
                }
            }
        }
        self.push_chrome_state();
    }

    pub fn sync_web_tab_config(&self, target_tab_id: Option<u64>) {
        let cfg_json = self.build_tab_cfg_json();
        let js = format!("window.__stryxApplyConfig && window.__stryxApplyConfig({cfg_json});");
        for tab in &self.tabs {
            if tab.url.starts_with(INTERNAL_ORIGIN) {
                continue;
            }
            if target_tab_id.is_some() && target_tab_id != Some(tab.id) {
                continue;
            }
            if let Some(wv) = &tab.webview {
                let _ = wv.evaluate_script(&js);
            }
        }
    }

    pub fn sync_permissions_shared(&self) {
        if let Ok(mut map) = self.permissions_shared.write() {
            *map = self.store.settings.site_permissions.clone();
        }
    }

    pub fn detect_account_from_active(&mut self) {
        // Lightweight passive detection when user visits Google/Microsoft account dashboard
        let Some(tab) = self.tabs.iter().find(|t| t.id == self.active_tab_id) else {
            return;
        };
        let url_lc = tab.url.to_lowercase();
        if url_lc.contains("myaccount.google.com") && self.store.settings.account_provider.is_none() {
            self.store.settings.account_provider = Some("google".into());
            self.store.save_settings();
            self.push_chrome_state();
        } else if (url_lc.contains("account.microsoft.com") || url_lc.contains("outlook.live.com"))
            && self.store.settings.account_provider.is_none()
        {
            self.store.settings.account_provider = Some("outlook".into());
            self.store.save_settings();
            self.push_chrome_state();
        }
    }

    pub fn run_browser_import(&mut self, browser_id: &str, want_bm: bool, want_hist: bool) {
        match browser_import::import_from_browser(
            browser_id,
            want_bm,
            want_hist,
            &mut self.store.bookmarks,
            &mut self.store.history,
        ) {
            Ok(report) => {
                self.store.save_bookmarks();
                self.store.save_history();
                self.last_status_msg = Some(format!(
                    "Import {} terminé : {} favoris, {} entrées d'historique, {} extensions détectées.",
                    report.browser,
                    report.bookmarks_added,
                    report.history_added,
                    report.extensions_found.len()
                ));
                self.last_import_report = Some(report);
            }
            Err(e) => {
                self.last_status_msg = Some(e);
            }
        }
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn export_sync_bundle_dialog(&mut self) {
        let default_name = format!("stryx-sync-{}.json", chrono::Local::now().format("%Y%m%d"));
        if let Some(path) = rfd::FileDialog::new()
            .set_title("Exporter la sauvegarde STRYX")
            .set_file_name(&default_name)
            .add_filter("JSON", &["json"])
            .save_file()
        {
            match self.store.export_sync_bundle(&path) {
                Ok(n) => {
                    self.store.settings.last_sync_at = Some(chrono::Local::now().to_rfc3339());
                    self.store.save_settings();
                    self.last_status_msg = Some(format!("Sauvegarde exportée ({n} éléments)."));
                }
                Err(e) => self.last_status_msg = Some(e),
            }
            self.broadcast_internal_state(false);
        }
    }

    pub fn import_sync_bundle_dialog(&mut self) {
        if let Some(path) = rfd::FileDialog::new()
            .set_title("Importer une sauvegarde STRYX")
            .add_filter("JSON", &["json"])
            .pick_file()
        {
            match self.store.import_sync_bundle(&path) {
                Ok((bm, hist)) => {
                    self.last_status_msg = Some(format!(
                        "Sauvegarde restaurée : +{bm} favoris, +{hist} entrées d'historique."
                    ));
                    self.apply_preferred_color_scheme_all();
                    self.sync_web_tab_config(None);
                }
                Err(e) => self.last_status_msg = Some(e),
            }
            self.push_chrome_state();
            self.push_panel_state();
            self.broadcast_internal_state(false);
        }
    }

    pub fn pick_sync_folder(&mut self) {
        if let Some(dir) = rfd::FileDialog::new()
            .set_title("Choisir un dossier de synchronisation (OneDrive, Google Drive ou local)")
            .pick_folder()
        {
            self.store.settings.sync_folder = Some(dir.to_string_lossy().to_string());
            self.store.save_settings();
            self.sync_with_folder();
        }
    }

    pub fn sync_with_folder(&mut self) {
        let Some(folder) = self.store.settings.sync_folder.clone() else {
            self.pick_sync_folder();
            return;
        };
        let file = PathBuf::from(folder).join("stryx-sync.json");
        if file.is_file() {
            let _ = self.store.import_sync_bundle(&file);
        }
        match self.store.export_sync_bundle(&file) {
            Ok(n) => {
                self.store.settings.last_sync_at = Some(chrono::Local::now().to_rfc3339());
                self.store.save_settings();
                self.last_status_msg = Some(format!("Synchronisé avec le dossier ({n} éléments)."));
            }
            Err(e) => self.last_status_msg = Some(e),
        }
        self.push_chrome_state();
        self.broadcast_internal_state(false);
    }

    pub fn install_extension_folder(&mut self) {
        let Some(dir) = rfd::FileDialog::new()
            .set_title("Sélectionner un dossier d'extension (contenant manifest.json)")
            .pick_folder()
        else {
            return;
        };
        self.add_browser_extension_from_path(&dir);
    }

    pub fn add_browser_extension_from_path(&mut self, dir: &Path) {
        let manifest_path = dir.join("manifest.json");
        if !manifest_path.is_file() {
            self.last_status_msg = Some("Ce dossier ne contient pas de manifest.json.".into());
            self.broadcast_internal_state(false);
            return;
        }
        let raw = fs::read_to_string(&manifest_path).unwrap_or_default();
        let val: serde_json::Value = serde_json::from_str(&raw).unwrap_or_default();
        let raw_name = val
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or_else(|| dir.file_name().and_then(|n| n.to_str()).unwrap_or("Extension"));
        let name = if raw_name.starts_with("__MSG_") {
            browser_import::resolve_i18n_name(dir, raw_name).unwrap_or_else(|| {
                val.get("short_name")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.starts_with("__MSG_"))
                    .unwrap_or(raw_name)
                    .to_string()
            })
        } else {
            raw_name.to_string()
        };
        let version = val
            .get("version")
            .and_then(|v| v.as_str())
            .unwrap_or("1.0")
            .to_string();
        let icon_data = browser_import::load_extension_icon_data_uri(dir, &val);
        let popup_path = val
            .get("action")
            .and_then(|a| a.get("default_popup"))
            .or_else(|| val.get("browser_action").and_then(|a| a.get("default_popup")))
            .and_then(|v| v.as_str())
            .map(|s| s.trim_start_matches('/').to_string())
            .filter(|s| !s.is_empty());
        let options_path = val
            .get("options_page")
            .or_else(|| val.get("options_ui").and_then(|o| o.get("page")))
            .and_then(|v| v.as_str())
            .map(|s| s.trim_start_matches('/').to_string())
            .filter(|s| !s.is_empty());

        // Copy unpacked extension into STRYX data dir (skipping _metadata which can break Edge/WebView2 loading)
        let slug = name
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .to_string();
        let safe_slug = if slug.is_empty() {
            format!("ext-{}", chrono::Utc::now().timestamp_millis())
        } else {
            slug.chars().take(40).collect()
        };
        let dest_dir = self.store.data_dir.join("extensions").join(&safe_slug);
        let load_dir = if dir.starts_with(self.store.data_dir.join("extensions")) {
            dir.to_path_buf()
        } else if copy_dir_skip_metadata(dir, &dest_dir).is_ok() {
            dest_dir
        } else {
            dir.to_path_buf()
        };
        let path_str = load_dir.to_string_lossy().to_string();

        let proxy = self.proxy.clone();
        let name_cb = name.clone();
        let version_cb = version.clone();
        let path_cb = path_str.clone();
        unsafe {
            let Ok(wv13) = self.chrome.webview().cast::<ICoreWebView2_13>() else {
                self.last_status_msg = Some("WebView2 ne supporte pas l'API extensions ici.".into());
                self.broadcast_internal_state(false);
                return;
            };
            let Ok(profile) = wv13.Profile() else { return };
            let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() else {
                self.last_status_msg = Some("Mettez à jour Microsoft Edge WebView2 Runtime pour charger des extensions.".into());
                self.broadcast_internal_state(false);
                return;
            };
            let hpath = HSTRING::from(path_str);
            let handler =
                ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |hr, ext| {
                    if hr.is_ok() {
                        let mut real_id = None;
                        let mut real_name = name_cb.clone();
                        if let Some(e) = ext {
                            let mut id_ptr = windows::core::PWSTR::null();
                            if e.Id(&mut id_ptr).is_ok() && !id_ptr.is_null() {
                                real_id = Some(id_ptr.to_string().unwrap_or_default());
                                windows::Win32::System::Com::CoTaskMemFree(Some(id_ptr.0 as *const _));
                            }
                            let mut nm_ptr = windows::core::PWSTR::null();
                            if e.Name(&mut nm_ptr).is_ok() && !nm_ptr.is_null() {
                                let nm = nm_ptr.to_string().unwrap_or_default();
                                windows::Win32::System::Com::CoTaskMemFree(Some(nm_ptr.0 as *const _));
                                if !nm.trim().is_empty() {
                                    real_name = nm;
                                }
                            }
                        }
                        let _ = proxy.send_event(UserEvent::ExtensionAddResult {
                            ok: true,
                            real_id,
                            name: real_name,
                            version: version_cb.clone(),
                            path: path_cb.clone(),
                            icon_data: icon_data.clone(),
                            popup_path: popup_path.clone(),
                            options_path: options_path.clone(),
                            error: None,
                        });
                    } else {
                        let _ = proxy.send_event(UserEvent::ExtensionAddResult {
                            ok: false,
                            real_id: None,
                            name: name_cb.clone(),
                            version: version_cb.clone(),
                            path: path_cb.clone(),
                            icon_data: None,
                            popup_path: None,
                            options_path: None,
                            error: Some(
                                hr.err()
                                    .map(|e| e.to_string())
                                    .unwrap_or_else(|| "erreur WebView2".into()),
                            ),
                        });
                    }
                    Ok(())
                }));
            if let Err(e) = profile7.AddBrowserExtension(&hpath, &handler) {
                self.last_status_msg = Some(format!("Échec chargement « {name} » : {e}"));
                self.broadcast_internal_state(false);
            } else {
                self.last_status_msg = Some(format!("Validation WebView2 en cours pour « {name} »…"));
                self.broadcast_internal_state(false);
            }
        }
    }

    pub fn handle_extension_add_result(
        &mut self,
        ok: bool,
        real_id: Option<String>,
        name: String,
        version: String,
        path: String,
        icon_data: Option<String>,
        popup_path: Option<String>,
        options_path: Option<String>,
        error: Option<String>,
    ) {
        if ok {
            let id = real_id.unwrap_or_else(|| format!("ext-{}", chrono::Utc::now().timestamp_millis()));
            if let Some(existing) = self
                .store
                .settings
                .installed_extensions
                .iter_mut()
                .find(|e| e.id == id || e.path == path)
            {
                existing.id = id;
                existing.name = name.clone();
                existing.version = version;
                existing.path = path;
                existing.enabled = true;
                existing.icon_data = icon_data;
                existing.popup_path = popup_path;
                existing.options_path = options_path;
            } else {
                self.store.settings.installed_extensions.push(ExtensionMeta {
                    id,
                    name: name.clone(),
                    version,
                    path,
                    enabled: true,
                    pinned: false,
                    icon_data,
                    popup_path,
                    options_path,
                });
            }
            self.store.save_settings();
            self.last_status_msg = Some(format!("✓ Extension « {name} » activée (retrouvez-la dans le menu Extensions)."));
        } else {
            self.last_status_msg = Some(format!(
                "WebView2 a refusé « {name} » ({}). Les extensions Store chiffrées ou MV2 ne peuvent pas être chargées hors Store.",
                error.unwrap_or_else(|| "erreur inconnue".into())
            ));
        }
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn handle_extensions_synced(&mut self, live: Vec<(String, String, bool)>) {
        // Reconcile stored metadata against actual WebView2 runtime extensions (filter built-in system ones!)
        for (id, name, enabled) in live {
            if state::is_system_extension(&id, &name) {
                continue;
            }
            if let Some(existing) = self
                .store
                .settings
                .installed_extensions
                .iter_mut()
                .find(|e| e.id == id || e.name.eq_ignore_ascii_case(&name))
            {
                existing.id = id;
                existing.enabled = enabled;
                if !name.trim().is_empty() {
                    existing.name = name;
                }
            } else {
                self.store.settings.installed_extensions.push(ExtensionMeta {
                    id,
                    name,
                    version: String::new(),
                    path: String::new(),
                    enabled,
                    pinned: false,
                    icon_data: None,
                    popup_path: None,
                    options_path: None,
                });
            }
        }
        self.store
            .settings
            .installed_extensions
            .retain(|e| !state::is_system_extension(&e.id, &e.name));
        self.store.save_settings();
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn toggle_pin_extension(&mut self, id: &str) {
        if let Some(ext) = self
            .store
            .settings
            .installed_extensions
            .iter_mut()
            .find(|e| e.id == id)
        {
            ext.pinned = !ext.pinned;
            self.store.save_settings();
        }
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn refresh_extensions_list(&mut self) {
        let proxy = self.proxy.clone();
        unsafe {
            if let Ok(wv13) = self.chrome.webview().cast::<ICoreWebView2_13>() {
                if let Ok(profile) = wv13.Profile() {
                    if let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() {
                        let handler = ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(
                            move |hr, list| {
                                if hr.is_err() {
                                    return Ok(());
                                }
                                let Some(list) = list else { return Ok(()) };
                                let mut count = 0u32;
                                let _ = list.Count(&mut count);
                                let mut items = Vec::with_capacity(count as usize);
                                for i in 0..count {
                                    if let Ok(item) = list.GetValueAtIndex(i) {
                                        let mut id_ptr = windows::core::PWSTR::null();
                                        let id = if item.Id(&mut id_ptr).is_ok() && !id_ptr.is_null() {
                                            let s = id_ptr.to_string().unwrap_or_default();
                                            windows::Win32::System::Com::CoTaskMemFree(Some(id_ptr.0 as *const _));
                                            s
                                        } else {
                                            continue;
                                        };
                                        let mut nm_ptr = windows::core::PWSTR::null();
                                        let nm = if item.Name(&mut nm_ptr).is_ok() && !nm_ptr.is_null() {
                                            let s = nm_ptr.to_string().unwrap_or_default();
                                            windows::Win32::System::Com::CoTaskMemFree(Some(nm_ptr.0 as *const _));
                                            s
                                        } else {
                                            id.clone()
                                        };
                                        let mut en = windows_core::BOOL(1);
                                        let _ = item.IsEnabled(&mut en);
                                        items.push((id, nm, en.as_bool()));
                                    }
                                }
                                let _ = proxy.send_event(UserEvent::ExtensionsSynced(items));
                                Ok(())
                            },
                        ));
                        let _ = profile7.GetBrowserExtensions(&handler);
                    }
                }
            }
        }
    }

    pub fn toggle_extension(&mut self, id: &str, enabled: bool) {
        if let Some(ext) = self
            .store
            .settings
            .installed_extensions
            .iter_mut()
            .find(|e| e.id == id)
        {
            ext.enabled = enabled;
            let target_id = ext.id.clone();
            let target_name = ext.name.clone();
            self.store.save_settings();
            unsafe {
                if let Ok(wv13) = self.chrome.webview().cast::<ICoreWebView2_13>() {
                    if let Ok(profile) = wv13.Profile() {
                        if let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() {
                            let handler = ProfileGetBrowserExtensionsCompletedHandler::create(
                                Box::new(move |_hr, list| {
                                    let Some(list) = list else { return Ok(()) };
                                    let mut count = 0u32;
                                    let _ = list.Count(&mut count);
                                    for i in 0..count {
                                        if let Ok(item) = list.GetValueAtIndex(i) {
                                            let mut id_ptr = windows::core::PWSTR::null();
                                            let cur_id = if item.Id(&mut id_ptr).is_ok() && !id_ptr.is_null() {
                                                let s = id_ptr.to_string().unwrap_or_default();
                                                windows::Win32::System::Com::CoTaskMemFree(Some(id_ptr.0 as *const _));
                                                s
                                            } else {
                                                String::new()
                                            };
                                            let mut ptr = windows::core::PWSTR::null();
                                            let cur_nm = if item.Name(&mut ptr).is_ok() && !ptr.is_null() {
                                                let s = ptr.to_string().unwrap_or_default();
                                                windows::Win32::System::Com::CoTaskMemFree(Some(ptr.0 as *const _));
                                                s
                                            } else {
                                                String::new()
                                            };
                                            if (!cur_id.is_empty() && cur_id == target_id)
                                                || cur_nm.eq_ignore_ascii_case(&target_name)
                                            {
                                                let cb = BrowserExtensionEnableCompletedHandler::create(
                                                    Box::new(|_| Ok(())),
                                                );
                                                let _ = item.Enable(enabled, &cb);
                                            }
                                        }
                                    }
                                    Ok(())
                                }),
                            );
                            let _ = profile7.GetBrowserExtensions(&handler);
                        }
                    }
                }
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn remove_extension(&mut self, id: &str) {
        let mut target = None;
        if let Some(pos) = self
            .store
            .settings
            .installed_extensions
            .iter()
            .position(|e| e.id == id)
        {
            let rm = self.store.settings.installed_extensions.remove(pos);
            target = Some((rm.id, rm.name));
            self.store.save_settings();
        }
        if let Some((target_id, target_name)) = target {
            unsafe {
                if let Ok(wv13) = self.chrome.webview().cast::<ICoreWebView2_13>() {
                    if let Ok(profile) = wv13.Profile() {
                        if let Ok(profile7) = profile.cast::<ICoreWebView2Profile7>() {
                            let handler = ProfileGetBrowserExtensionsCompletedHandler::create(
                                Box::new(move |_hr, list| {
                                    let Some(list) = list else { return Ok(()) };
                                    let mut count = 0u32;
                                    let _ = list.Count(&mut count);
                                    for i in 0..count {
                                        if let Ok(item) = list.GetValueAtIndex(i) {
                                            let mut id_ptr = windows::core::PWSTR::null();
                                            let cur_id = if item.Id(&mut id_ptr).is_ok() && !id_ptr.is_null() {
                                                let s = id_ptr.to_string().unwrap_or_default();
                                                windows::Win32::System::Com::CoTaskMemFree(Some(id_ptr.0 as *const _));
                                                s
                                            } else {
                                                String::new()
                                            };
                                            let mut ptr = windows::core::PWSTR::null();
                                            let cur_nm = if item.Name(&mut ptr).is_ok() && !ptr.is_null() {
                                                let s = ptr.to_string().unwrap_or_default();
                                                windows::Win32::System::Com::CoTaskMemFree(Some(ptr.0 as *const _));
                                                s
                                            } else {
                                                String::new()
                                            };
                                            if (!cur_id.is_empty() && cur_id == target_id)
                                                || cur_nm.eq_ignore_ascii_case(&target_name)
                                            {
                                                let cb = BrowserExtensionRemoveCompletedHandler::create(
                                                    Box::new(|_| Ok(())),
                                                );
                                                let _ = item.Remove(&cb);
                                            }
                                        }
                                    }
                                    Ok(())
                                }),
                            );
                            let _ = profile7.GetBrowserExtensions(&handler);
                        }
                    }
                }
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn is_webview_playing_audio(wv: &WebView) -> bool {
        unsafe {
            if let Ok(wv8) = wv.webview().cast::<ICoreWebView2_8>() {
                let mut playing = windows::core::BOOL::default();
                if wv8.IsDocumentPlayingAudio(&mut playing).is_ok() {
                    return playing.as_bool();
                }
            }
        }
        false
    }

    pub fn refresh_tab_audio_states(&mut self) {
        let mut changed = false;
        let now = Instant::now();
        for tab in &mut self.tabs {
            let native_playing = tab
                .webview
                .as_ref()
                .map(Self::is_webview_playing_audio)
                .unwrap_or(false);
            let bridge_playing = self
                .media_sessions
                .get(&tab.id)
                .map(|m| m.playing)
                .unwrap_or(false);
            let playing = native_playing || bridge_playing;
            if playing {
                tab.last_audio_at = Some(now);
            }
            if tab.is_playing_audio != playing {
                tab.is_playing_audio = playing;
                changed = true;
            }
        }
        if changed {
            self.push_chrome_state();
        }
    }

    fn is_tab_protected_from_sleep(tab: &Tab, media_sessions: &HashMap<u64, MediaSession>, for_unload: bool) -> bool {
        if tab.pinned || tab.is_playing_audio {
            return true;
        }
        if let Some(wv) = &tab.webview {
            if Self::is_webview_playing_audio(wv) {
                return true;
            }
        }
        if let Some(ms) = media_sessions.get(&tab.id) {
            if ms.playing || (ms.active && (media_hub::is_music_host(&tab.url) || !for_unload)) {
                return true;
            }
        }
        // Keep a 15-minute grace period after audio pauses so switching away to reply never kills a playlist/queue.
        if let Some(last_audio) = tab.last_audio_at {
            if last_audio.elapsed() < Duration::from_secs(15 * 60) {
                return true;
            }
        }
        // Never kill active voice/video call tabs (Meet, Teams, Zoom, Discord, Slack, WhatsApp).
        if media_hub::is_call_host(&tab.url) {
            return true;
        }
        // Dedicated music hosts stay alive during sleep cycles when they have an active media session.
        if !for_unload && media_hub::is_music_host(&tab.url) && media_sessions.contains_key(&tab.id) {
            return true;
        }
        false
    }

    pub fn sleep_inactive_tabs(&mut self, force: bool) {
        let sleep_mins = self.store.settings.sleep_after_minutes;
        let unload_mins = self.store.settings.unload_after_minutes;
        let active_id = self.active_tab_id;
        let split_id = self.split_tab_id;
        let mut changed = false;
        let mut slept = 0usize;
        let mut unloaded_ids: Vec<u64> = Vec::new();
        let mut protected = 0usize;

        let now = Instant::now();
        for tab in &mut self.tabs {
            if tab.id == active_id || Some(tab.id) == split_id {
                continue;
            }
            if tab.webview.is_none() {
                continue;
            }
            let elapsed_secs = tab.last_active.elapsed().as_secs();
            let elapsed_mins = elapsed_secs / 60;
            // Reclaim WebGL2 / settings memory aggressively from hidden internal tabs!
            if tab.url.starts_with(INTERNAL_ORIGIN) {
                if tab.pinned {
                    continue;
                }
                let is_newtab = tab.url.contains("/newtab") || tab.url == INTERNAL_ORIGIN || tab.url == format!("{INTERNAL_ORIGIN}/");
                if is_newtab && !force && elapsed_secs >= 180 {
                    tab.webview = None;
                    tab.unloaded = true;
                    tab.sleeping = false;
                    changed = true;
                } else if (force || (is_newtab && elapsed_secs >= 60) || (!is_newtab && elapsed_secs >= 120)) && !tab.sleeping {
                    if let Some(wv) = &tab.webview {
                        let _ = wv.evaluate_script("window.__stryxSetTabVisible && window.__stryxSetTabVisible(false);");
                        set_wv_memory_low(wv, true);
                        suspend_wv(wv);
                    }
                    tab.sleeping = true;
                    slept += 1;
                    changed = true;
                }
                continue;
            }
            let native_audio = tab
                .webview
                .as_ref()
                .map(Self::is_webview_playing_audio)
                .unwrap_or(false);
            if native_audio {
                tab.is_playing_audio = true;
                tab.last_audio_at = Some(now);
            }
            let want_unload = !force && unload_mins > 0 && elapsed_mins >= unload_mins as u64 && tab.webview.is_some();
            let want_sleep = (force || (sleep_mins > 0 && elapsed_mins >= sleep_mins as u64))
                && !tab.sleeping
                && tab.webview.is_some();

            if !want_unload && !want_sleep {
                continue;
            }
            if Self::is_tab_protected_from_sleep(tab, &self.media_sessions, want_unload) {
                protected += 1;
                continue;
            }
            if want_unload {
                tab.webview = None;
                tab.unloaded = true;
                tab.sleeping = false;
                unloaded_ids.push(tab.id);
                changed = true;
            } else if want_sleep {
                if let Some(wv) = &tab.webview {
                    set_wv_memory_low(wv, true);
                    suspend_wv(wv);
                }
                tab.sleeping = true;
                slept += 1;
                changed = true;
            }
        }
        let mut media_changed = false;
        for id in unloaded_ids {
            if self.media_sessions.remove(&id).is_some() {
                media_changed = true;
            }
        }
        if force {
            self.last_status_msg = Some(if protected > 0 {
                format!("{slept} onglet(s) mis en veille — {protected} préservé(s) (audio, appel ou épinglé).")
            } else {
                format!("{slept} onglet(s) mis en veille.")
            });
            changed = true;
        }
        if media_changed {
            self.broadcast_media_state();
            self.sync_media_bubble_visibility();
        }
        if changed {
            self.push_chrome_state();
            self.broadcast_internal_state(false);
        }
    }

    pub fn persist_session(&self) {
        if !self.store.settings.restore_tabs {
            return;
        }
        let urls: Vec<String> = self
            .tabs
            .iter()
            .filter(|t| !t.incognito)
            .map(|t| t.url.clone())
            .collect();
        let active_index = self
            .tabs
            .iter()
            .position(|t| t.id == self.active_tab_id)
            .unwrap_or(0);
        self.store.save_session(&SavedSession {
            tabs: urls,
            active_index,
        });
        self.store.save_history();
    }

    pub fn handle_download_started(&mut self, url: String, path: String) {
        let filename = PathBuf::from(&path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("download")
            .to_string();
        self.store.downloads.insert(
            0,
            DownloadEntry {
                filename,
                url,
                path,
                status: "En cours".into(),
                started_at: chrono::Local::now().to_rfc3339(),
            },
        );
        if self.store.downloads.len() > 100 {
            self.store.downloads.truncate(100);
        }
        self.store.save_downloads();
        self.push_panel_state();
    }

    pub fn handle_download_completed(&mut self, url: String, _path: String, success: bool) {
        if let Some(entry) = self.store.downloads.iter_mut().find(|d| d.url == url) {
            entry.status = if success { "Terminé".into() } else { "Échec".into() };
            self.store.save_downloads();
        }
        self.push_panel_state();
    }

    pub fn pick_custom_wallpaper(&mut self) {
        let file = rfd::FileDialog::new()
            .set_title("Choisir un fond d'écran ou vidéo STRYX")
            .add_filter("Images & Vidéos", &["png", "jpg", "jpeg", "webp", "gif", "mp4", "webm"])
            .pick_file();
        let Some(src) = file else { return };
        let dest = self.store.custom_wallpaper_file();
        if fs::copy(&src, &dest).is_ok() {
            self.store.settings.custom_wallpaper_path = Some(src.to_string_lossy().to_string());
            self.store.settings.theme = "custom".into();
            self.store.save_settings();
            self.broadcast_internal_state(false);
            self.push_panel_state();
        }
    }

    pub fn pick_custom_closed_wallpaper(&mut self) {
        let file = rfd::FileDialog::new()
            .set_title("Choisir l'image yeux fermés (clignement)")
            .add_filter("Images", &["png", "jpg", "jpeg", "webp"])
            .pick_file();
        let Some(src) = file else { return };
        let dest = self.store.custom_wallpaper_closed_file();
        if fs::copy(&src, &dest).is_ok() {
            self.store.settings.custom_wallpaper_closed_path = Some(src.to_string_lossy().to_string());
            self.store.settings.custom_animated = true;
            self.store.settings.theme = "custom".into();
            self.store.save_settings();
            self.broadcast_internal_state(false);
            self.push_panel_state();
        }
    }

    pub fn clear_custom_wallpaper(&mut self) {
        let _ = fs::remove_file(self.store.custom_wallpaper_file());
        let _ = fs::remove_file(self.store.custom_wallpaper_closed_file());
        self.store.settings.custom_wallpaper_path = None;
        self.store.settings.custom_wallpaper_closed_path = None;
        self.store.settings.custom_animated = false;
        if self.store.settings.theme == "custom" {
            self.store.settings.theme = "anime-selene".into();
        }
        self.store.save_settings();
        self.broadcast_internal_state(false);
        self.push_panel_state();
    }

    pub fn import_theme_folder(&mut self) {
        let folder = rfd::FileDialog::new()
            .set_title("Importer un dossier de thème animé STRYX")
            .pick_folder();
        let Some(dir) = folder else { return };
        if let Ok(pack) = self.store.import_user_theme_folder(&dir) {
            self.store.settings.theme = pack.id;
            self.store.save_settings();
            self.refresh_user_assets_cache();
            self.broadcast_internal_state(false);
            self.push_panel_state();
        }
    }

    pub fn delete_user_theme(&mut self, id: &str) {
        if self.store.delete_user_theme(id) {
            if self.store.settings.theme == id {
                self.store.settings.theme = "anime-selene".into();
                self.store.save_settings();
            }
            self.refresh_user_assets_cache();
            self.broadcast_internal_state(false);
            self.push_panel_state();
        }
    }

    pub fn pick_custom_sound(&mut self) {
        let file = rfd::FileDialog::new()
            .set_title("Ajouter un son d'arrière-plan STRYX")
            .add_filter("Audio", &["mp3", "wav", "ogg", "m4a", "flac", "webm"])
            .pick_file();
        let Some(src) = file else { return };
        if let Ok(sound) = self.store.import_user_sound(&src) {
            self.store.settings.ambient_sound_id = sound.id;
            self.store.settings.ambient_sound_enabled = true;
            self.store.save_settings();
            self.refresh_user_assets_cache();
            self.broadcast_internal_state(false);
            self.push_panel_state();
        }
    }

    pub fn delete_user_sound(&mut self, filename: &str) {
        let target_id = format!("user-sound:{filename}");
        if self.store.delete_user_sound(filename) {
            if self.store.settings.ambient_sound_id == target_id {
                self.store.settings.ambient_sound_id = "cosmos-drift".into();
                self.store.save_settings();
            }
            self.refresh_user_assets_cache();
            self.broadcast_internal_state(false);
            self.push_panel_state();
        }
    }

    pub fn active_webview(&self) -> Option<&WebView> {
        self.tabs
            .iter()
            .find(|t| t.id == self.active_tab_id)
            .and_then(|t| t.webview.as_ref())
    }

    pub fn on_window_hidden_or_minimized(&mut self) {
        set_wv_memory_low(&self.chrome, true);
        if let Some(sp) = &self.side_panel {
            set_wv_memory_low(sp, true);
        }
        for tab in &mut self.tabs {
            let Some(wv) = &tab.webview else { continue };
            if tab.url.starts_with(INTERNAL_ORIGIN) {
                let _ = wv.evaluate_script("window.__stryxSetTabVisible && window.__stryxSetTabVisible(false);");
                set_wv_memory_low(wv, true);
                if !tab.sleeping {
                    suspend_wv(wv);
                    tab.sleeping = true;
                }
            } else if !Self::is_tab_protected_from_sleep(tab, &self.media_sessions, false) {
                set_wv_memory_low(wv, true);
            }
        }
    }

    pub fn on_window_restored(&mut self) {
        let active_id = self.active_tab_id;
        let split_id = self.split_tab_id;
        for tab in &mut self.tabs {
            if tab.id != active_id && Some(tab.id) != split_id {
                continue;
            }
            let Some(wv) = &tab.webview else { continue };
            set_wv_memory_low(wv, false);
            if tab.sleeping {
                resume_wv(wv);
                tab.sleeping = false;
            }
            if tab.url.starts_with(INTERNAL_ORIGIN) {
                let _ = wv.evaluate_script("window.__stryxSetTabVisible && window.__stryxSetTabVisible(true);");
            }
        }
    }

    pub fn unload_inactive_tabs(&mut self) {
        let active_id = self.active_tab_id;
        let split_id = self.split_tab_id;
        let mut unloaded_ids: Vec<u64> = Vec::new();
        let mut protected = 0usize;
        let now = Instant::now();
        for tab in &mut self.tabs {
            if tab.id == active_id || Some(tab.id) == split_id {
                continue;
            }
            if tab.url.starts_with(INTERNAL_ORIGIN) || tab.webview.is_none() {
                continue;
            }
            let native_audio = tab
                .webview
                .as_ref()
                .map(Self::is_webview_playing_audio)
                .unwrap_or(false);
            if native_audio {
                tab.is_playing_audio = true;
                tab.last_audio_at = Some(now);
            }
            if Self::is_tab_protected_from_sleep(tab, &self.media_sessions, true) {
                protected += 1;
                continue;
            }
            tab.webview = None;
            tab.unloaded = true;
            tab.sleeping = false;
            unloaded_ids.push(tab.id);
        }
        let unloaded = unloaded_ids.len();
        let mut media_changed = false;
        for id in unloaded_ids {
            if self.media_sessions.remove(&id).is_some() {
                media_changed = true;
            }
        }
        self.last_status_msg = Some(if protected > 0 {
            format!("{unloaded} onglet(s) déchargé(s) — {protected} préservé(s) (audio, appel ou épinglé).")
        } else {
            format!("{unloaded} onglet(s) déchargé(s).")
        });
        if media_changed {
            self.broadcast_media_state();
            self.sync_media_bubble_visibility();
        }
        self.push_chrome_state();
        self.broadcast_internal_state(false);
    }

    pub fn clear_browsing_data(
        &mut self,
        history: bool,
        cookies: bool,
        cache: bool,
        autofill: bool,
        passwords: bool,
    ) {
        if history {
            self.store.history.clear();
            self.store.closed_history.clear();
            self.store.save_history();
            self.store.save_closed_history();
            crate::jumplist::update_jump_list(&self.store.closed_history);
        }
        let mut kinds = COREWEBVIEW2_BROWSING_DATA_KINDS(0);
        if history {
            kinds = kinds | COREWEBVIEW2_BROWSING_DATA_KINDS_BROWSING_HISTORY;
        }
        if cookies {
            kinds = kinds | COREWEBVIEW2_BROWSING_DATA_KINDS_COOKIES;
        }
        if cache {
            kinds = kinds
                | COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE
                | COREWEBVIEW2_BROWSING_DATA_KINDS_CACHE_STORAGE;
        }
        if autofill {
            kinds = kinds | COREWEBVIEW2_BROWSING_DATA_KINDS_GENERAL_AUTOFILL;
        }
        if passwords {
            kinds = kinds | COREWEBVIEW2_BROWSING_DATA_KINDS_PASSWORD_AUTOSAVE;
        }
        if kinds.0 != 0 {
            unsafe {
                if let Ok(wv13) = self.chrome.webview().cast::<ICoreWebView2_13>() {
                    if let Ok(profile) = wv13.Profile() {
                        if let Ok(p2) = profile.cast::<ICoreWebView2Profile2>() {
                            let cb = ClearBrowsingDataCompletedHandler::create(Box::new(|_| Ok(())));
                            let _ = p2.ClearBrowsingData(kinds, &cb);
                        }
                    }
                }
            }
        }
        self.last_status_msg = Some("Données sélectionnées effacées via WebView2.".into());
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn add_active_to_reading_list(&mut self) {
        let Some(t) = self.tabs.iter().find(|t| t.id == self.active_tab_id) else {
            return;
        };
        if t.url.starts_with(INTERNAL_ORIGIN) {
            return;
        }
        if let Some(pos) = self.store.reading_list.iter().position(|r| r.url == t.url) {
            self.store.reading_list.remove(pos);
        } else {
            self.store.reading_list.insert(
                0,
                ReadingItem {
                    title: if t.title.is_empty() { t.url.clone() } else { t.title.clone() },
                    url: t.url.clone(),
                    saved_at: chrono::Local::now().to_rfc3339(),
                    read: false,
                },
            );
        }
        self.store.save_reading_list();
        self.push_panel_state();
    }

    pub fn toggle_pin_tab(&mut self, tab_id: u64) {
        if let Some(t) = self.tabs.iter_mut().find(|t| t.id == tab_id) {
            t.pinned = !t.pinned;
        }
        self.tabs.sort_by_key(|t| !t.pinned);
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn create_tab_group(&mut self, name: &str, color: &str, tab_id: Option<u64>) {
        let id = format!("grp-{}", chrono::Utc::now().timestamp_millis());
        self.store.tab_groups.push(TabGroup {
            id: id.clone(),
            name: name.trim().to_string(),
            color: color.to_string(),
        });
        self.store.save_tab_groups();
        if let Some(tid) = tab_id {
            if let Some(t) = self.tabs.iter_mut().find(|t| t.id == tid) {
                t.group_id = Some(id);
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
    }

    pub fn assign_tab_group(&mut self, tab_id: u64, group_id: Option<&str>) {
        if let Some(t) = self.tabs.iter_mut().find(|t| t.id == tab_id) {
            t.group_id = group_id.filter(|s| !s.is_empty()).map(|s| s.to_string());
        }
        self.push_chrome_state();
        self.push_panel_state();
    }

    pub fn open_command_palette(&mut self) {
        self.toggle_panel_at("commands", None);
    }

    pub fn pick_template_file(&mut self, slot: &str) {
        let picked = match slot {
            "open" => rfd::FileDialog::new()
                .set_title("Image ou vidéo principale du template")
                .add_filter("Images & Vidéos", &["png", "jpg", "jpeg", "webp", "gif", "mp4", "webm"])
                .pick_file(),
            "closed" => rfd::FileDialog::new()
                .set_title("Image yeux fermés (clignement)")
                .add_filter("Images", &["png", "jpg", "jpeg", "webp"])
                .pick_file(),
            "sound" => rfd::FileDialog::new()
                .set_title("Son d'ambiance du template")
                .add_filter("Audio", &["mp3", "wav", "ogg", "m4a", "flac", "webm"])
                .pick_file(),
            _ => None,
        };
        if let Some(p) = picked {
            let s = p.to_string_lossy().to_string();
            match slot {
                "open" => self.draft_template_open = Some(s),
                "closed" => self.draft_template_closed = Some(s),
                "sound" => self.draft_template_sound = Some(s),
                _ => {}
            }
            self.broadcast_internal_state(false);
        }
    }

    pub fn create_template_pack_from_payload(&mut self, val: &serde_json::Value) {
        let Some(open_str) = self
            .draft_template_open
            .clone()
            .or_else(|| val.get("openPath").and_then(|v| v.as_str()).map(|s| s.to_string()))
        else {
            self.last_status_msg = Some("Sélectionnez d'abord une image ou vidéo principale.".into());
            self.broadcast_internal_state(false);
            return;
        };
        let name = val.get("name").and_then(|v| v.as_str()).unwrap_or("Mon Thème");
        let desc = val.get("desc").and_then(|v| v.as_str()).unwrap_or("Template STRYX personnalisé");
        let mode = val.get("mode").and_then(|v| v.as_str()).unwrap_or("character");
        let hair_sway = val.get("hairSway").and_then(|v| v.as_bool()).unwrap_or(mode == "character");
        let sway_amp = val.get("swayAmp").and_then(|v| v.as_f64()).unwrap_or(0.0048) as f32;
        let sway_speed = val.get("swaySpeed").and_then(|v| v.as_f64()).unwrap_or(1.0) as f32;
        let stars_behind = val.get("starsBehind").and_then(|v| v.as_bool()).unwrap_or(true);
        let halo_enabled = val.get("haloEnabled").and_then(|v| v.as_bool()).unwrap_or(true);
        let right_fade = val.get("rightFade").and_then(|v| v.as_f64()).unwrap_or(0.85) as f32;
        let anchor_y = val.get("anchorY").and_then(|v| v.as_f64()).unwrap_or(0.34) as f32;
        let fx = val.get("faceX").and_then(|v| v.as_f64()).unwrap_or(0.27) as f32;
        let fy = val.get("faceY").and_then(|v| v.as_f64()).unwrap_or(0.35) as f32;
        let accent = val.get("accent").and_then(|v| v.as_str()).map(|s| s.to_string());
        let closed_pb = self.draft_template_closed.as_deref().map(PathBuf::from);
        let sound_pb = self.draft_template_sound.as_deref().map(PathBuf::from);
        match self.store.create_custom_theme_pack(
            name,
            desc,
            mode,
            Path::new(&open_str),
            closed_pb.as_deref(),
            sound_pb.as_deref(),
            [fx, fy],
            hair_sway,
            sway_amp,
            sway_speed,
            stars_behind,
            halo_enabled,
            right_fade,
            anchor_y,
            accent,
        ) {
            Ok(pack) => {
                self.store.settings.theme = pack.id;
                self.store.save_settings();
                self.draft_template_open = None;
                self.draft_template_closed = None;
                self.draft_template_sound = None;
                self.last_status_msg = Some(format!("Template « {} » créé et activé !", pack.name));
            }
            Err(e) => {
                self.last_status_msg = Some(e);
            }
        }
        self.broadcast_internal_state(false);
        self.push_panel_state();
    }

    pub fn bulk_import_detected_extensions(&mut self, paths: &[String]) {
        let mut requested = 0usize;
        for p in paths {
            let pb = PathBuf::from(p);
            if pb.join("manifest.json").is_file() {
                self.add_browser_extension_from_path(&pb);
                requested += 1;
            }
        }
        self.last_status_msg = Some(format!(
            "{requested} extension(s) soumise(s) à WebView2 (certaines extensions Store chiffrées peuvent nécessiter un téléchargement officiel)."
        ));
        self.broadcast_internal_state(false);
    }

    pub fn export_bookmarks_html_dialog(&mut self) {
        if let Some(path) = rfd::FileDialog::new()
            .set_title("Exporter les favoris (HTML Chrome/Edge/Firefox)")
            .set_file_name("stryx-favoris.html")
            .add_filter("HTML", &["html"])
            .save_file()
        {
            match browser_import::export_bookmarks_netscape_html(&self.store.bookmarks, &path) {
                Ok(n) => self.last_status_msg = Some(format!("{n} favoris exportés en HTML compatible.")),
                Err(e) => self.last_status_msg = Some(e),
            }
            self.broadcast_internal_state(false);
        }
    }

    pub fn export_history_json_dialog(&mut self) {
        if let Some(path) = rfd::FileDialog::new()
            .set_title("Exporter l'historique (JSON)")
            .set_file_name("stryx-historique.json")
            .add_filter("JSON", &["json"])
            .save_file()
        {
            match browser_import::export_history_json(&self.store.history, &path) {
                Ok(n) => self.last_status_msg = Some(format!("{n} entrées d'historique exportées.")),
                Err(e) => self.last_status_msg = Some(e),
            }
            self.broadcast_internal_state(false);
        }
    }

    pub fn reorder_tab_at(&mut self, from_id: u64, target_id: u64, after: bool) {
        if from_id == target_id {
            return;
        }
        let Some(from_idx) = self.tabs.iter().position(|t| t.id == from_id) else {
            return;
        };
        let Some(target_idx) = self.tabs.iter().position(|t| t.id == target_id) else {
            return;
        };
        if self.tabs[from_idx].pinned != self.tabs[target_idx].pinned {
            return;
        }
        let moved = self.tabs.remove(from_idx);
        let mut insert_idx = target_idx;
        if from_idx < target_idx {
            insert_idx = insert_idx.saturating_sub(1);
        }
        if after {
            insert_idx += 1;
        }
        insert_idx = insert_idx.min(self.tabs.len());
        self.tabs.insert(insert_idx, moved);
        self.push_chrome_state();
        self.session_dirty = true;
    }

    /// Removes a tab transferred to another STRYX window without polluting closed history.
    /// Returns `true` if that was the final tab in this window.
    pub fn remove_transferred_tab(&mut self, tab_id: u64) -> bool {
        let Some(idx) = self.tabs.iter().position(|t| t.id == tab_id) else {
            return false;
        };
        self.tabs.remove(idx);
        if self.media_sessions.remove(&tab_id).is_some() {
            self.broadcast_media_state();
            self.sync_media_bubble_visibility();
        }
        if self.split_tab_id == Some(tab_id) {
            self.split_tab_id = None;
        }
        if self.tabs.is_empty() {
            return true;
        }
        if self.active_tab_id == tab_id {
            let new_idx = idx.min(self.tabs.len() - 1);
            let next_id = self.tabs[new_idx].id;
            self.active_tab_id = next_id;
            self.ensure_tab_loaded(next_id);
        }
        self.layout();
        self.push_chrome_state();
        self.session_dirty = true;
        false
    }

    pub fn reorder_tab(&mut self, from_id: u64, to_id: u64) {
        if from_id == to_id {
            return;
        }
        let Some(from_idx) = self.tabs.iter().position(|t| t.id == from_id) else {
            return;
        };
        let Some(to_idx) = self.tabs.iter().position(|t| t.id == to_id) else {
            return;
        };
        if self.tabs[from_idx].pinned != self.tabs[to_idx].pinned {
            return;
        }
        let moved = self.tabs.remove(from_idx);
        let insert_idx = to_idx.min(self.tabs.len());
        self.tabs.insert(insert_idx, moved);
        self.push_chrome_state();
        self.session_dirty = true;
    }

    pub fn all_media_entries(&self) -> Vec<(String, serde_json::Value, bool, bool)> {
        let main_hidden = self.window.is_minimized() || !self.window.is_visible();
        let mut raw: Vec<((u8, u8, u8, String), String, serde_json::Value, bool, bool)> = Vec::new();
        for m in self.media_sessions.values() {
            if !m.active {
                continue;
            }
            let key = format!("tab:{}", m.tab_id);
            let sort = (
                if m.playing { 0 } else { 1 },
                if m.tab_id == self.active_tab_id { 0 } else { 1 },
                0u8,
                key.clone(),
            );
            let val = json!({
                "sourceKey": key,
                "kind": "tab",
                "tabId": m.tab_id,
                "active": true,
                "playing": m.playing,
                "title": m.title,
                "artist": m.artist,
                "artwork": m.artwork,
                "siteName": m.site_name,
                "siteIcon": m.site_icon,
                "volume": m.volume,
                "muted": m.muted,
            });
            raw.push((sort, key, val, m.playing, main_hidden));
        }
        for ext in self.external_media.values() {
            if !ext.active {
                continue;
            }
            let key = ext.source_id.clone();
            let sort = (
                if ext.playing { 0 } else { 1 },
                0u8,
                1u8,
                key.clone(),
            );
            let val = json!({
                "sourceKey": key,
                "kind": "app",
                "tabId": 0,
                "active": true,
                "playing": ext.playing,
                "title": ext.title,
                "artist": ext.artist,
                "artwork": ext.artwork,
                "siteName": ext.site_name,
                "siteIcon": ext.site_icon,
                "volume": ext.volume,
                "muted": ext.muted,
                "windowHidden": ext.window_hidden,
            });
            raw.push((sort, key, val, ext.playing, ext.window_hidden));
        }
        raw.sort_by(|a, b| a.0.cmp(&b.0));
        raw.into_iter().map(|(_, k, v, p, h)| (k, v, p, h)).collect()
    }

    pub fn selected_media_payload(&self) -> serde_json::Value {
        let entries = self.all_media_entries();
        if entries.is_empty() {
            return json!(null);
        }
        let idx = self
            .selected_media_key
            .as_deref()
            .and_then(|sel| entries.iter().position(|(k, _, _, _)| k == sel))
            .unwrap_or(0);
        let (_, mut payload, _, _) = entries[idx].clone();
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("accent".into(), json!(self.store.settings.accent_color));
            obj.insert("resolvedUiTheme".into(), json!(state::resolve_ui_theme(&self.store.settings.ui_theme)));
            obj.insert("audioEq".into(), json!(self.store.settings.audio_eq));
            obj.insert("sourcesCount".into(), json!(entries.len()));
            obj.insert("sourceIndex".into(), json!(idx));
        }
        payload
    }

    pub fn update_media_state(&mut self, session: MediaSession) {
        let tid = session.tab_id;
        let now = Instant::now();
        if let Some(tab) = self.tabs.iter_mut().find(|t| t.id == tid) {
            if session.playing {
                tab.last_audio_at = Some(now);
            }
            tab.is_playing_audio = session.playing;
        }
        let had_playing = self.all_media_entries().iter().any(|(_, _, p, _)| *p);
        if !session.active {
            self.media_sessions.remove(&tid);
            if self.selected_media_key.as_deref() == Some(&format!("tab:{tid}")) {
                self.selected_media_key = None;
            }
        } else {
            if session.playing && !had_playing {
                self.media_bubble_dismissed = false;
            }
            self.media_sessions.insert(tid, session);
        }
        self.broadcast_media_state();
        self.sync_media_bubble_visibility();
        self.push_chrome_state();
    }

    pub fn update_external_media(&mut self, mut src: ExternalMediaSource) {
        src.updated_epoch_ms = media_hub::now_epoch_ms();
        let key = src.source_id.clone();
        let had_playing = self.all_media_entries().iter().any(|(_, _, p, _)| *p);
        if !src.active {
            self.external_media.remove(&key);
            if self.selected_media_key.as_deref() == Some(key.as_str()) {
                self.selected_media_key = None;
            }
        } else {
            if src.playing && !had_playing {
                self.media_bubble_dismissed = false;
            }
            self.external_media.insert(key, src);
        }
        self.broadcast_media_state();
        self.sync_media_bubble_visibility();
    }

    pub fn remove_external_media(&mut self, source_id: &str) {
        if self.external_media.remove(source_id).is_some() {
            if self.selected_media_key.as_deref() == Some(source_id) {
                self.selected_media_key = None;
            }
            self.broadcast_media_state();
            self.sync_media_bubble_visibility();
        }
    }

    pub fn prune_external_media(&mut self) {
        if media_hub::prune_stale_sources(&mut self.external_media, 4_500) {
            if let Some(sel) = &self.selected_media_key {
                let alive = if sel.starts_with("tab:") {
                    sel.strip_prefix("tab:")
                        .and_then(|s| s.parse::<u64>().ok())
                        .map(|id| self.media_sessions.contains_key(&id))
                        .unwrap_or(false)
                } else {
                    self.external_media.contains_key(sel)
                };
                if !alive {
                    self.selected_media_key = None;
                }
            }
            self.broadcast_media_state();
            self.sync_media_bubble_visibility();
        }
    }

    pub fn cycle_media_source(&mut self, delta: i32) {
        let entries = self.all_media_entries();
        if entries.len() < 2 {
            return;
        }
        let cur = self
            .selected_media_key
            .as_deref()
            .and_then(|sel| entries.iter().position(|(k, _, _, _)| k == sel))
            .unwrap_or(0) as i32;
        let len = entries.len() as i32;
        let next = ((cur + delta) % len + len) % len;
        self.selected_media_key = Some(entries[next as usize].0.clone());
        self.broadcast_media_state();
    }

    pub fn broadcast_media_state(&self) {
        let resolved = state::resolve_ui_theme(&self.store.settings.ui_theme);
        let payload = self.selected_media_payload();
        let js_nt = format!("window.__stryxMediaState && window.__stryxMediaState({payload});");
        for tab in &self.tabs {
            if tab.url.starts_with(&format!("{INTERNAL_ORIGIN}/newtab"))
                || tab.url == INTERNAL_ORIGIN
                || tab.url == format!("{INTERNAL_ORIGIN}/")
            {
                if let Some(wv) = &tab.webview {
                    let _ = wv.evaluate_script(&js_nt);
                }
            }
        }
        if let Some(mb) = &self.media_bubble_wv {
            let js_mb = format!(
                "window.STRYX_BRAND && window.STRYX_BRAND.applyUiTheme(null, '{resolved}'); window.__stryxMediaUpdate && window.__stryxMediaUpdate({payload});"
            );
            let _ = mb.evaluate_script(&js_mb);
        }
    }

    fn bubble_target_size(&self) -> (i32, i32) {
        if self.media_bubble_compact {
            (68, 68)
        } else if self.media_bubble_eq_open {
            (448, 178)
        } else {
            (448, 104)
        }
    }

    pub fn set_media_bubble_size(&mut self, bw: i32, bh: i32) {
        self.media_bubble_size = (bw, bh);
        let scale = self.media_bubble_win.scale_factor().max(1.0);
        let pw = (bw as f64 * scale).round() as i32;
        let ph = (bh as f64 * scale).round() as i32;
        let mut rect = windows::Win32::Foundation::RECT::default();
        let ok = unsafe {
            SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                Some(&mut rect as *mut _ as *mut _),
                windows::Win32::UI::WindowsAndMessaging::SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            )
            .is_ok()
        };
        let (x, y) = if ok && rect.right > rect.left && rect.bottom > rect.top {
            (rect.right - pw - 16, rect.bottom - ph - 14)
        } else {
            (1000, 700)
        };
        let _ = self.media_bubble_win.set_inner_size(LogicalSize::new(bw as f64, bh as f64));
        if let Some(mb) = &self.media_bubble_wv {
            let _ = mb.set_bounds(make_rect(0.0, 0.0, bw as f64, bh as f64));
        }
        self.media_bubble_win
            .set_outer_position(tao::dpi::PhysicalPosition::new(x, y));
    }

    pub fn position_media_bubble(&mut self) {
        let (bw, bh) = self.bubble_target_size();
        self.set_media_bubble_size(bw, bh);
    }

    pub fn animate_media_bubble(&mut self) {
        let (tw, th) = self.bubble_target_size();
        if !self.media_bubble_visible {
            self.set_media_bubble_size(tw, th);
            return;
        }
        let (sw, sh) = self.media_bubble_size;
        if (sw - tw).abs() < 2 && (sh - th).abs() < 2 {
            self.set_media_bubble_size(tw, th);
            return;
        }
        self.media_bubble_anim_seq = self.media_bubble_anim_seq.wrapping_add(1);
        let seq = self.media_bubble_anim_seq;
        let proxy = self.proxy.clone();
        std::thread::spawn(move || {
            let steps = 10;
            for i in 1..=steps {
                std::thread::sleep(Duration::from_millis(16));
                let t = i as f32 / steps as f32;
                let e = 1.0 - (1.0 - t).powi(3);
                let w = (sw as f32 + (tw - sw) as f32 * e).round() as i32;
                let h = (sh as f32 + (th - sh) as f32 * e).round() as i32;
                if proxy.send_event(UserEvent::BubbleAnimStep { seq, w, h }).is_err() {
                    break;
                }
            }
        });
    }

    pub fn sync_media_bubble_visibility(&mut self) {
        let entries = self.all_media_entries();
        // Show floating bubble ONLY for hidden windows that are ACTIVELY playing (zero stuck paused/zombie bubbles!)
        let has_hidden_playing = entries.iter().any(|(_, _, playing, hidden)| *hidden && *playing);
        let should_show = self.store.settings.media_floating_bubble
            && has_hidden_playing
            && !self.media_bubble_dismissed;
        if should_show && !self.media_bubble_visible {
            self.ensure_media_bubble_webview();
            self.position_media_bubble();
            self.broadcast_media_state();
            self.media_bubble_win.set_visible(true);
            self.media_bubble_visible = true;
        } else if !should_show && self.media_bubble_visible {
            self.media_bubble_win.set_visible(false);
            self.media_bubble_visible = false;
        }
    }

    pub fn restore_media_owner(&mut self, source_key: Option<&str>) {
        let target_key = source_key
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .or_else(|| self.selected_media_key.clone())
            .or_else(|| self.all_media_entries().into_iter().next().map(|(k, _, _, _)| k));
        if let Some(key) = target_key {
            if let Some(ext) = self.external_media.get(&key) {
                let port = ext.cb_port;
                let token = ext.cb_token.clone();
                std::thread::spawn(move || {
                    media_hub::send_external_command(port, &token, "focus", None);
                });
                return;
            }
            if let Some(tid) = key.strip_prefix("tab:").and_then(|s| s.parse::<u64>().ok()) {
                self.switch_tab(tid);
            }
        }
        self.window.set_visible(true);
        self.window.set_minimized(false);
        self.window.set_focus();
        self.sync_media_bubble_visibility();
    }

    pub fn control_media(
        &mut self,
        action: &str,
        volume: Option<f64>,
        explicit_tab_id: Option<u64>,
        source_key: Option<&str>,
    ) {
        let target_key = source_key
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .or_else(|| explicit_tab_id.filter(|id| *id > 0).map(|id| format!("tab:{id}")))
            .or_else(|| self.selected_media_key.clone())
            .or_else(|| self.all_media_entries().into_iter().next().map(|(k, _, _, _)| k));
        let Some(key) = target_key else { return };
        if let Some(ext) = self.external_media.get(&key) {
            let port = ext.cb_port;
            let token = ext.cb_token.clone();
            let act = action.to_string();
            std::thread::spawn(move || {
                media_hub::send_external_command(port, &token, &act, volume);
            });
            return;
        }
        let Some(tid) = key.strip_prefix("tab:").and_then(|s| s.parse::<u64>().ok()) else {
            return;
        };
        if let Some(tab) = self.tabs.iter().find(|t| t.id == tid) {
            if let Some(wv) = &tab.webview {
                let act_js = serde_json::to_string(action).unwrap_or_else(|_| "\"play_pause\"".into());
                let val_js = volume.map(|v| format!("{v:.3}")).unwrap_or_else(|| "null".into());
                let _ = wv.evaluate_script(&format!(
                    "window.__stryxMediaCmd && window.__stryxMediaCmd({act_js}, {val_js});"
                ));
            }
        }
    }

    pub fn install_current_site_as_app(&mut self) {
        let Some(tab) = self.tabs.iter().find(|t| t.id == self.active_tab_id) else {
            return;
        };
        let Ok(root_url) = webapps::normalize_webapp_root_url(&tab.url) else {
            self.last_status_msg = Some("Ouvrez d'abord un site web (http/https) pour l'installer comme application.".into());
            self.broadcast_internal_state(false);
            return;
        };
        let name = webapps::default_webapp_name(&root_url);
        self.install_web_app_url(&name, &root_url);
    }

    pub fn install_web_app_url(&mut self, name: &str, url: &str) {
        match webapps::install_web_app(&self.store.data_dir, name, url) {
            Ok(entry) => {
                self.web_apps.retain(|a| a.id != entry.id);
                self.web_apps.insert(0, entry.clone());
                webapps::save_web_apps(&self.store.data_dir, &self.web_apps);
                self.last_status_msg = Some(format!("Application « {} » installée (raccourci Bureau & Menu Démarrer).", entry.name));
            }
            Err(e) => {
                self.last_status_msg = Some(e);
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn launch_web_app_by_id(&mut self, id: &str) {
        if let Some(app) = self.web_apps.iter().find(|a| a.id == id).cloned() {
            if let Err(e) = webapps::launch_web_app(&app) {
                self.last_status_msg = Some(e);
                self.broadcast_internal_state(false);
            }
        }
    }

    pub fn uninstall_web_app_by_id(&mut self, id: &str) {
        let needle = id.trim();
        let pos = self.web_apps.iter().position(|a| {
            a.id.eq_ignore_ascii_case(needle)
                || a.name.eq_ignore_ascii_case(needle)
                || a.url.eq_ignore_ascii_case(needle)
        });
        if let Some(idx) = pos {
            let removed = self.web_apps.remove(idx);
            webapps::remove_windows_shortcuts(&removed.name);
            let _ = fs::remove_dir_all(self.store.data_dir.join("apps").join(&removed.id));
            webapps::save_web_apps(&self.store.data_dir, &self.web_apps);
            self.last_status_msg = Some(format!("Application « {} » désinstallée.", removed.name));
            self.push_chrome_state();
            self.push_panel_state();
            self.broadcast_internal_state(false);
        } else {
            self.last_status_msg = Some("Application introuvable (essayez d'actualiser).".into());
            self.broadcast_internal_state(false);
        }
    }

    pub fn reload_web_apps(&mut self) {
        self.web_apps = webapps::load_web_apps(&self.store.data_dir);
    }

    pub fn create_user_profile(&mut self, name: &str, color: &str, icon: &str, open_now: bool) {
        match state::create_profile(&self.store.root_dir, name, color, icon) {
            Ok((reg, entry)) => {
                self.store.profiles = reg;
                self.last_status_msg = Some(format!("Profil « {} » créé.", entry.name));
                if open_now {
                    self.open_profile_window(&entry.id);
                }
            }
            Err(e) => {
                self.last_status_msg = Some(e);
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn rename_user_profile(&mut self, id: &str, name: &str, color: Option<&str>) {
        match state::rename_profile(&self.store.root_dir, id, name, color) {
            Ok(reg) => {
                self.store.profiles = reg;
                self.last_status_msg = Some("Profil mis à jour.".into());
            }
            Err(e) => {
                self.last_status_msg = Some(e);
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn delete_user_profile(&mut self, id: &str) {
        match state::delete_profile(&self.store.root_dir, id) {
            Ok(reg) => {
                self.store.profiles = reg;
                self.last_status_msg = Some("Profil supprimé.".into());
            }
            Err(e) => {
                self.last_status_msg = Some(e);
            }
        }
        self.push_chrome_state();
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn open_profile_window(&mut self, profile_id: &str) {
        if let Ok(exe) = std::env::current_exe() {
            let _ = std::process::Command::new(exe)
                .arg(format!("--profile={profile_id}"))
                .spawn();
        }
    }

    pub fn capture_active_screenshot(&mut self) {
        let Some(wv) = self.active_webview() else { return };
        let base = std::env::var("USERPROFILE")
            .map(PathBuf::from)
            .unwrap_or_else(|_| self.store.data_dir.clone())
            .join("Pictures")
            .join("STRYX");
        let _ = fs::create_dir_all(&base);
        let filename = format!("STRYX-{}.png", chrono::Local::now().format("%Y%m%d-%H%M%S"));
        let out_path = base.join(filename);
        let path_str = out_path.to_string_lossy().to_string();
        let proxy = self.proxy.clone();
        unsafe {
            let hpath = HSTRING::from(path_str.as_str());
            match SHCreateStreamOnFileEx(&hpath, (STGM_CREATE | STGM_WRITE).0, 0, true, None) {
                Ok(stream) => {
                    let p_cb = path_str.clone();
                    let handler = CapturePreviewCompletedHandler::create(Box::new(move |hr| {
                        if hr.is_ok() {
                            let _ = proxy.send_event(UserEvent::ScreenshotSaved(Ok(p_cb.clone())));
                        } else {
                            let _ = proxy.send_event(UserEvent::ScreenshotSaved(Err(
                                "Échec de capture d'écran WebView2.".into(),
                            )));
                        }
                        Ok(())
                    }));
                    let _ = wv.webview().CapturePreview(
                        COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
                        &stream,
                        &handler,
                    );
                }
                Err(e) => {
                    let _ = proxy.send_event(UserEvent::ScreenshotSaved(Err(format!(
                        "Création image impossible : {e}"
                    ))));
                }
            }
        }
    }

    pub fn reset_settings(&mut self) {
        let kept_ext = self.store.settings.installed_extensions.clone();
        let kept_prov = self.store.settings.account_provider.clone();
        let kept_email = self.store.settings.account_email.clone();
        let kept_name = self.store.settings.account_name.clone();
        let mut next = state::Settings::default();
        next.onboarding_completed = true;
        next.installed_extensions = kept_ext;
        next.account_provider = kept_prov;
        next.account_email = kept_email;
        next.account_name = kept_name;
        self.store.settings = next;
        self.store.save_settings();
        self.adblock
            .update(&self.store.settings.tracker_level, self.store.settings.adblock_whitelist.clone());
        self.apply_preferred_color_scheme_all();
        self.apply_engine_settings_all();
        self.layout();
        self.push_chrome_state();
        self.push_panel_state();
        self.sync_web_tab_config(None);
        self.last_status_msg = Some("Paramètres réinitialisés aux valeurs par défaut.".into());
        self.broadcast_internal_state(false);
    }
}

fn is_oauth_or_popup(url: &str, has_explicit_size: bool) -> bool {
    if has_explicit_size {
        return true;
    }
    let u = url.to_lowercase();
    [
        "accounts.google.com",
        "accounts.youtube.com",
        "oauth",
        "login.live.com",
        "login.microsoftonline.com",
        "appleid.apple.com",
        "tiktok.com/login",
        "discord.com/api/oauth2",
        "discord.com/oauth2",
        "github.com/login/oauth",
        "facebook.com/dialog",
        "facebook.com/v",
        "api.twitter.com/oauth",
        "id.twitch.tv/oauth2",
        "auth0.com",
        "accounts.spotify.com",
        "signin",
        "sso.",
    ]
    .iter()
    .any(|needle| u.contains(needle))
}

fn copy_dir_skip_metadata(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let name = entry.file_name();
        if name.eq_ignore_ascii_case("_metadata") {
            continue;
        }
        let target = dst.join(&name);
        let ty = entry.file_type()?;
        if ty.is_dir() {
            copy_dir_skip_metadata(&entry.path(), &target)?;
        } else if ty.is_file() {
            let _ = fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

fn bring_window_top(win: &Window) {
    use tao::platform::windows::WindowExtWindows;
    let hwnd = windows::Win32::Foundation::HWND(win.hwnd() as *mut std::ffi::c_void);
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOP),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE,
        );
    }
}

fn is_window_visible_raw(win: &Window) -> bool {
    use tao::platform::windows::WindowExtWindows;
    let hwnd = windows::Win32::Foundation::HWND(win.hwnd() as *mut std::ffi::c_void);
    unsafe { IsWindowVisible(hwnd).as_bool() }
}

fn hide_window_raw(win: &Window) {
    // Always invoke Win32 SW_HIDE directly so tao's cached WindowFlags::VISIBLE can NEVER swallow a hide
    // after `show_window_top_noactivate` showed the popup with SW_SHOWNOACTIVATE!
    use tao::platform::windows::WindowExtWindows;
    let hwnd = windows::Win32::Foundation::HWND(win.hwnd() as *mut std::ffi::c_void);
    unsafe {
        let _ = ShowWindow(hwnd, SW_HIDE);
    }
    win.set_visible(false);
}

fn show_window_top_noactivate(win: &Window) {
    use tao::platform::windows::WindowExtWindows;
    let hwnd = windows::Win32::Foundation::HWND(win.hwnd() as *mut std::ffi::c_void);
    unsafe {
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOP),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        );
    }
}

fn bring_to_front(wv: &WebView) {
    let hwnd = wv.hwnd();
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOP),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        );
    }
}

fn send_to_bottom(wv: &WebView) {
    let hwnd = wv.hwnd();
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_BOTTOM),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        );
    }
}

fn clear_window_region(wv: &WebView) {
    let hwnd = wv.hwnd();
    unsafe {
        let _ = SetWindowRgn(hwnd, None, true);
    }
}

fn apply_rounded_region(wv: &WebView, logical_w: f64, logical_h: f64, logical_r: f64, scale: f64) {
    let s = scale.max(1.0);
    let pw = (logical_w * s).round() as i32;
    let ph = (logical_h * s).round() as i32;
    let pr = (logical_r * s).round() as i32 * 2;
    let hwnd = wv.hwnd();
    unsafe {
        let rgn = CreateRoundRectRgn(0, 0, pw, ph, pr, pr);
        if !rgn.is_invalid() {
            let _ = SetWindowRgn(hwnd, Some(rgn), true);
        }
    }
}

pub fn make_rect(x: f64, y: f64, w: f64, h: f64) -> Rect {
    Rect {
        position: Position::Logical(LogicalPosition::new(x, y)),
        size: Size::Logical(LogicalSize::new(w.max(1.0), h.max(1.0))),
    }
}

pub fn run_updater_check(proxy: EventLoopProxy<UserEvent>, channel: String) {
    let _ = proxy.send_event(UserEvent::UpdaterEvent(UpdaterState::Checking));
    std::thread::spawn(move || {
        let res = crate::updater::check_latest_release(APP_VERSION, &channel);
        let _ = proxy.send_event(UserEvent::UpdaterEvent(res));
    });
}

pub fn run_updater_download(
    proxy: EventLoopProxy<UserEvent>,
    url: String,
    asset: String,
    version: String,
) {
    let updates_dir = state::app_data_dir().join("updates");
    let p_clone = proxy.clone();
    let v_clone = version.clone();
    std::thread::spawn(move || {
        let res = crate::updater::download_asset(&url, &asset, &updates_dir, move |pct| {
            let _ = p_clone.send_event(UserEvent::UpdaterEvent(UpdaterState::Downloading {
                version: v_clone.clone(),
                progress: pct,
            }));
        });
        match res {
            Ok(path) => {
                let _ = proxy.send_event(UserEvent::UpdaterEvent(UpdaterState::Ready {
                    version,
                    installer_path: path.to_string_lossy().to_string(),
                }));
            }
            Err(message) => {
                let _ = proxy.send_event(UserEvent::UpdaterEvent(UpdaterState::Error { message }));
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_oauth_popups_and_normal_links() {
        assert!(is_oauth_or_popup("https://accounts.google.com/o/oauth2/v2/auth?client_id=1", false));
        assert!(is_oauth_or_popup("https://www.tiktok.com/login/phone-or-email", false));
        assert!(is_oauth_or_popup("https://discord.com/oauth2/authorize", false));
        assert!(is_oauth_or_popup("https://example.com/popup", true));
        assert!(!is_oauth_or_popup("https://github.com/urnova/stryx", false));
    }
}
