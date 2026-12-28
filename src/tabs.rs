use crate::adblock;
use crate::perf::PerfMonitor;
use crate::protocol::{self, INTERNAL_ORIGIN};
use crate::state::{self, AppStore, DownloadEntry, ReadingItem, SavedSession, TabGroup, APP_VERSION};
use crate::updater::UpdaterState;
use serde::Serialize;
use serde_json::json;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Instant;
use tao::dpi::{LogicalPosition, LogicalSize};
use tao::event_loop::EventLoopProxy;
use tao::window::Window;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Environment, ICoreWebView2_3, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
};
use webview2_com::{TrySuspendCompletedHandler, WebResourceRequestedEventHandler};
use windows::core::{Interface, HSTRING};
use wry::dpi::Position;
use wry::dpi::Size;
use wry::{NewWindowResponse, PageLoadEvent, Rect, WebContext, WebView, WebViewBuilder, WebViewExtWindows};

pub const CHROME_HEIGHT: f64 = 86.0;
pub const PANEL_WIDTH: f64 = 360.0;

#[derive(Debug, Clone)]
pub enum UserEvent {
    Ipc { raw: String },
    TitleChanged { tab_id: u64, title: String },
    Navigated { tab_id: u64, url: String },
    PageLoaded { tab_id: u64 },
    OpenUrlInNewTab { url: String, incognito: bool },
    DownloadStarted { url: String, path: String },
    DownloadCompleted { url: String, path: String, success: bool },
    BlockedIncrement,
    UpdaterEvent(UpdaterState),
    Tick,
}

pub struct AdblockShared {
    pub level: RwLock<String>,
    pub whitelist: RwLock<Vec<String>>,
    pub total_blocked: AtomicU64,
}

impl AdblockShared {
    pub fn new(level: String, whitelist: Vec<String>) -> Self {
        Self {
            level: RwLock::new(adblock::normalize_level(&level).to_string()),
            whitelist: RwLock::new(whitelist),
            total_blocked: AtomicU64::new(0),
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
    pub group_id: Option<String>,
    pub last_active: Instant,
    pub blocked_count: Arc<AtomicU64>,
    pub page_domain: Arc<RwLock<String>>,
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
    #[serde(rename = "groupId")]
    group_id: Option<String>,
    #[serde(rename = "blockedCount")]
    blocked_count: u64,
}

pub struct BrowserApp {
    pub window: Window,
    pub proxy: EventLoopProxy<UserEvent>,
    pub store: AppStore,
    pub adblock: Arc<AdblockShared>,
    pub perf: PerfMonitor,
    pub web_context: WebContext,
    pub chrome: WebView,
    pub side_panel: Option<WebView>,
    pub panel_mode: Option<String>,
    pub splash_active: bool,
    pub tabs: Vec<Tab>,
    pub active_tab_id: u64,
    pub split_tab_id: Option<u64>,
    pub next_tab_id: u64,
    pub closed_tabs: Vec<String>,
    pub updater_state: UpdaterState,
    pub last_win_size: (f64, f64),
}

impl BrowserApp {
    pub fn new(
        window: Window,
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
        let perf = PerfMonitor::new(Instant::now());

        let mut web_context = WebContext::new(Some(store.profile_dir.clone()));
        let data_dir = store.data_dir.clone();
        let chrome_proxy = proxy.clone();
        let chrome_dir = data_dir.clone();

        let splash_active = store.settings.show_intro;
        let chrome_h = if splash_active { win_h } else { CHROME_HEIGHT };

        let chrome = WebViewBuilder::new_with_web_context(&mut web_context)
            .with_bounds(make_rect(0.0, 0.0, win_w, chrome_h))
            .with_custom_protocol("stryx".into(), move |_id, req| {
                protocol::serve(chrome_dir.clone(), req)
            })
            .with_background_color((10, 13, 20, 255))
            .with_url(&format!("{INTERNAL_ORIGIN}/chrome"))
            .with_ipc_handler(move |req| {
                let _ = chrome_proxy.send_event(UserEvent::Ipc {
                    raw: req.body().to_string(),
                });
            })
            .build_as_child(&window)
            .expect("Failed to create STRYX chrome WebView");

        let mut app = Self {
            window,
            proxy,
            store,
            adblock,
            perf,
            web_context,
            chrome,
            side_panel: None,
            panel_mode: None,
            splash_active,
            tabs: Vec::new(),
            active_tab_id: 0,
            split_tab_id: None,
            next_tab_id: 1,
            closed_tabs: Vec::new(),
            updater_state: UpdaterState::Idle,
            last_win_size: (win_w, win_h),
        };

        // Determine initial tabs
        let initial_urls: Vec<String> = if !startup_urls.is_empty() {
            startup_urls
                .into_iter()
                .map(|u| protocol::resolve_omnibox_input(&u, &app.store.settings))
                .collect()
        } else if app.store.settings.restore_tabs {
            let sess = app.store.load_session();
            if sess.tabs.is_empty() {
                vec![format!("{INTERNAL_ORIGIN}/newtab")]
            } else {
                sess.tabs
            }
        } else {
            vec![format!("{INTERNAL_ORIGIN}/newtab")]
        };

        for (idx, u) in initial_urls.iter().enumerate() {
            let make_active = idx == initial_urls.len() - 1;
            app.create_tab(u.clone(), false, make_active);
        }

        if app.splash_active {
            app.layout();
        }
        app.perf.mark_started();
        app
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
        let cfg_json = json!({
            "stryxGoogleStyle": self.store.settings.stryx_google_style,
            "universalDarkMode": self.store.settings.universal_dark_mode,
            "accent": self.store.settings.accent_color,
        });
        let init_js = format!(
            "window.__STRYX_CFG = {cfg_json};\n{}",
            protocol::SEARCH_THEME_JS
        );

        let proxy_ipc = self.proxy.clone();
        let proxy_title = self.proxy.clone();
        let proxy_nav = self.proxy.clone();
        let proxy_newwin = self.proxy.clone();
        let proxy_dl_start = self.proxy.clone();
        let proxy_dl_done = self.proxy.clone();
        let proxy_load = self.proxy.clone();
        let domain_for_nav = page_domain.clone();

        let builder = if incognito {
            WebViewBuilder::new().with_incognito(true)
        } else {
            WebViewBuilder::new_with_web_context(&mut self.web_context)
        };

        let wv = builder
            .with_bounds(make_rect(0.0, CHROME_HEIGHT, self.last_win_size.0, (self.last_win_size.1 - CHROME_HEIGHT).max(100.0)))
            .with_custom_protocol("stryx".into(), move |_id, req| {
                protocol::serve(data_dir.clone(), req)
            })
            .with_background_color((0, 0, 0, 255))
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
            .with_new_window_req_handler(move |target_url, _features| {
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

        // Attach native WebView2 ad & tracker blocker filter
        self.attach_adblock(&wv, blocked_count, page_domain);

        wv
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
            let filter = HSTRING::from("*");
            let _ = core.AddWebResourceRequestedFilter(&filter, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
            let mut token = 0i64;
            let handler = WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
                let Some(args) = args else { return Ok(()) };
                let Ok(req) = args.Request() else { return Ok(()) };
                let mut uri_ptr = windows::core::PWSTR::null();
                if req.Uri(&mut uri_ptr).is_err() || uri_ptr.is_null() {
                    return Ok(());
                }
                let uri = uri_ptr.to_string().unwrap_or_default();
                windows::Win32::System::Com::CoTaskMemFree(Some(uri_ptr.0 as *const _));
                let level = shared
                    .level
                    .read()
                    .map(|l| l.clone())
                    .unwrap_or_else(|_| "balanced".into());
                let dom = page_domain.read().map(|d| d.clone()).unwrap_or_default();
                let should = shared
                    .whitelist
                    .read()
                    .map(|wl| adblock::should_block_with_level(&uri, &dom, &level, &wl))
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

        let wv = if make_active {
            Some(self.build_tab_webview(id, &resolved, incognito, blocked_count.clone(), page_domain.clone()))
        } else {
            None
        };

        let title = if resolved.ends_with("/settings") || resolved.contains("/settings#") {
            "Paramètres".into()
        } else if resolved.ends_with("/updates") {
            "Mises à jour".into()
        } else if incognito {
            "Onglet privé".into()
        } else {
            "Nouvel onglet".into()
        };

        let unloaded = wv.is_none();
        self.tabs.push(Tab {
            id,
            title,
            url: resolved,
            incognito,
            sleeping: false,
            unloaded,
            pinned: false,
            group_id: None,
            last_active: Instant::now(),
            blocked_count,
            page_domain,
            webview: wv,
        });

        if make_active {
            self.active_tab_id = id;
        }
        self.layout();
        self.push_chrome_state();
        self.persist_session();
        id
    }

    pub fn switch_tab(&mut self, tab_id: u64) {
        if !self.tabs.iter().any(|t| t.id == tab_id) {
            return;
        }
        if let Some(prev) = self.tabs.iter_mut().find(|t| t.id == self.active_tab_id) {
            prev.last_active = Instant::now();
        }
        self.active_tab_id = tab_id;
        self.ensure_tab_loaded(tab_id);
        self.layout();
        self.push_chrome_state();
        self.push_panel_state();
        self.persist_session();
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
            self.tabs[idx].last_active = Instant::now();
            return;
        }
        let url = self.tabs[idx].url.clone();
        let incognito = self.tabs[idx].incognito;
        let blocked = self.tabs[idx].blocked_count.clone();
        let domain = self.tabs[idx].page_domain.clone();
        let wv = self.build_tab_webview(tab_id, &url, incognito, blocked, domain);
        self.tabs[idx].webview = Some(wv);
        self.tabs[idx].unloaded = false;
        self.tabs[idx].sleeping = false;
        self.tabs[idx].last_active = Instant::now();
    }

    pub fn close_tab(&mut self, tab_id: u64) {
        let Some(idx) = self.tabs.iter().position(|t| t.id == tab_id) else {
            return;
        };
        let removed = self.tabs.remove(idx);
        if !removed.incognito && !removed.url.is_empty() {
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
        self.persist_session();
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
        let cur = self.tabs.iter().position(|t| t.id == self.active_tab_id).unwrap_or(0);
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
        self.push_chrome_state();
        self.persist_session();
    }

    pub fn new_or_focus_internal(&mut self, stryx_url: &str) {
        let target = protocol::display_to_internal_url(stryx_url).unwrap_or_else(|| format!("{INTERNAL_ORIGIN}/newtab"));
        if let Some(tab) = self.tabs.iter().find(|t| t.url == target) {
            let id = tab.id;
            self.switch_tab(id);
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

    pub fn toggle_panel(&mut self, mode: &str) {
        if self.panel_mode.as_deref() == Some(mode) {
            self.close_panel();
            return;
        }
        self.panel_mode = Some(mode.to_string());
        if self.side_panel.is_none() {
            let data_dir = self.store.data_dir.clone();
            let proxy = self.proxy.clone();
            let sp = WebViewBuilder::new_with_web_context(&mut self.web_context)
                .with_bounds(make_rect(self.last_win_size.0 - PANEL_WIDTH, CHROME_HEIGHT, PANEL_WIDTH, (self.last_win_size.1 - CHROME_HEIGHT).max(100.0)))
                .with_custom_protocol("stryx".into(), move |_id, req| protocol::serve(data_dir.clone(), req))
                .with_background_color((10, 13, 20, 255))
                .with_url(&format!("{INTERNAL_ORIGIN}/sidepanel"))
                .with_ipc_handler(move |req| {
                    let _ = proxy.send_event(UserEvent::Ipc {
                        raw: req.body().to_string(),
                    });
                })
                .build_as_child(&self.window)
                .expect("Failed to create side panel WebView");
            self.side_panel = Some(sp);
        }
        self.layout();
        self.push_panel_state();
        self.push_chrome_state();
    }

    pub fn close_panel(&mut self) {
        self.panel_mode = None;
        if let Some(sp) = &self.side_panel {
            let _ = sp.set_visible(false);
        }
        self.layout();
        self.push_chrome_state();
    }

    pub fn layout(&self) {
        let (w, h) = self.last_win_size;
        if self.splash_active {
            let _ = self.chrome.set_bounds(make_rect(0.0, 0.0, w, h));
            let _ = self.chrome.set_visible(true);
            for tab in &self.tabs {
                if let Some(wv) = &tab.webview {
                    let _ = wv.set_visible(false);
                }
            }
            if let Some(sp) = &self.side_panel {
                let _ = sp.set_visible(false);
            }
            return;
        }

        let _ = self.chrome.set_bounds(make_rect(0.0, 0.0, w, CHROME_HEIGHT));
        let _ = self.chrome.set_visible(true);

        let content_h = (h - CHROME_HEIGHT).max(50.0);
        let panel_w = if self.panel_mode.is_some() { PANEL_WIDTH.min(w * 0.48) } else { 0.0 };
        let content_w = (w - panel_w).max(100.0);

        if let Some(sp) = &self.side_panel {
            if self.panel_mode.is_some() {
                let _ = sp.set_bounds(make_rect(content_w, CHROME_HEIGHT, panel_w, content_h));
                let _ = sp.set_visible(true);
            } else {
                let _ = sp.set_visible(false);
            }
        }

        let split_id = self.split_tab_id.filter(|id| *id != self.active_tab_id);
        for tab in &self.tabs {
            let Some(wv) = &tab.webview else { continue };
            if tab.id == self.active_tab_id {
                if split_id.is_some() {
                    let half = (content_w / 2.0).floor();
                    let _ = wv.set_bounds(make_rect(0.0, CHROME_HEIGHT, half - 1.0, content_h));
                } else {
                    let _ = wv.set_bounds(make_rect(0.0, CHROME_HEIGHT, content_w, content_h));
                }
                let _ = wv.set_visible(true);
            } else if split_id == Some(tab.id) {
                let half = (content_w / 2.0).floor();
                let _ = wv.set_bounds(make_rect(half + 1.0, CHROME_HEIGHT, content_w - half - 1.0, content_h));
                let _ = wv.set_visible(true);
            } else {
                let _ = wv.set_visible(false);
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

        let (update_available, latest_version) = match &self.updater_state {
            UpdaterState::Available { version, .. } | UpdaterState::Ready { version, .. } => {
                (true, Some(version.clone()))
            }
            _ => (false, None),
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
                group_id: t.group_id.clone(),
                blocked_count: t.blocked_count.load(Ordering::Relaxed),
            })
            .collect();

        let payload = json!({
            "tabs": tabs,
            "groups": self.store.tab_groups,
            "activeTabId": self.active_tab_id,
            "splitTabId": self.split_tab_id,
            "activeUrl": active_url,
            "displayUrl": display_url,
            "isBookmarked": is_bookmarked,
            "blockedCount": blocked_count,
            "adblockEnabled": self.store.settings.adblock_enabled,
            "trackerLevel": self.store.settings.tracker_level,
            "version": APP_VERSION,
            "updateAvailable": update_available,
            "latestVersion": latest_version,
            "panelMode": self.panel_mode,
            "accent": self.store.settings.accent_color,
            "lang": self.store.settings.language,
            "canGoBack": true,
            "canGoForward": true
        });
        let js = format!("window.__stryxUpdateChrome && window.__stryxUpdateChrome({payload});");
        let _ = self.chrome.evaluate_script(&js);
    }

    pub fn push_panel_state(&self) {
        let Some(sp) = &self.side_panel else { return };
        let active = self.tabs.iter().find(|t| t.id == self.active_tab_id);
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
                group_id: t.group_id.clone(),
                blocked_count: t.blocked_count.load(Ordering::Relaxed),
            })
            .collect();

        let payload = json!({
            "mode": self.panel_mode.clone().unwrap_or_else(|| "menu".into()),
            "settings": self.store.settings,
            "bookmarks": self.store.bookmarks,
            "history": self.store.history,
            "downloads": self.store.downloads,
            "readingList": self.store.reading_list,
            "tabs": tabs_summary,
            "groups": self.store.tab_groups,
            "activeTabId": self.active_tab_id,
            "activeDomain": active_domain,
            "activeBlocked": active_blocked,
            "totalBlocked": total_blocked,
            "version": APP_VERSION,
        });
        let js = format!("window.__stryxPanelState && window.__stryxPanelState({payload});");
        let _ = sp.evaluate_script(&js);
    }

    pub fn broadcast_internal_state(&self, trigger_preview: bool) {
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
                group_id: t.group_id.clone(),
                blocked_count: t.blocked_count.load(Ordering::Relaxed),
            })
            .collect();
        let web_tabs_loaded = self
            .tabs
            .iter()
            .filter(|t| t.webview.is_some() && !t.url.starts_with(INTERNAL_ORIGIN))
            .count();
        let perf = self.perf.snapshot(web_tabs_loaded);
        let total_blocked = self.adblock.total_blocked.load(Ordering::Relaxed);
        let payload = json!({
            "settings": self.store.settings,
            "version": APP_VERSION,
            "updater": self.updater_state,
            "tabs": tabs,
            "groups": self.store.tab_groups,
            "perf": perf,
            "totalBlocked": total_blocked,
            "userThemes": self.store.list_user_themes(),
            "userSounds": self.store.list_user_sounds(),
            "triggerPreview": trigger_preview,
        });
        let js = format!("window.__stryxApplyState && window.__stryxApplyState({payload});");
        for tab in &self.tabs {
            if tab.url.starts_with(INTERNAL_ORIGIN) {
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
            if tab.url.starts_with(&format!("{INTERNAL_ORIGIN}/updates")) {
                if let Some(wv) = &tab.webview {
                    let _ = wv.evaluate_script(&js);
                }
            }
        }
        self.push_chrome_state();
    }

    pub fn sync_web_tab_config(&self, target_tab_id: Option<u64>) {
        let cfg_json = json!({
            "stryxGoogleStyle": self.store.settings.stryx_google_style,
            "universalDarkMode": self.store.settings.universal_dark_mode,
            "accent": self.store.settings.accent_color,
        });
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

    pub fn sleep_inactive_tabs(&mut self, force: bool) {
        let sleep_mins = self.store.settings.sleep_after_minutes;
        let unload_mins = self.store.settings.unload_after_minutes;
        let active_id = self.active_tab_id;
        let split_id = self.split_tab_id;
        let mut changed = false;

        for tab in &mut self.tabs {
            if tab.id == active_id || Some(tab.id) == split_id {
                continue;
            }
            if tab.url.starts_with(INTERNAL_ORIGIN) {
                continue;
            }
            let elapsed_mins = tab.last_active.elapsed().as_secs() / 60;
            if !force && unload_mins > 0 && elapsed_mins >= unload_mins as u64 && tab.webview.is_some() {
                tab.webview = None;
                tab.unloaded = true;
                tab.sleeping = false;
                changed = true;
            } else if (force || (sleep_mins > 0 && elapsed_mins >= sleep_mins as u64))
                && !tab.sleeping
                && tab.webview.is_some()
            {
                if let Some(wv) = &tab.webview {
                    unsafe {
                        if let Ok(wv3) = wv.webview().cast::<ICoreWebView2_3>() {
                            let handler = TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(())));
                            let _ = wv3.TrySuspend(&handler);
                        }
                    }
                }
                tab.sleeping = true;
                changed = true;
            }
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

    pub fn unload_inactive_tabs(&mut self) {
        let active_id = self.active_tab_id;
        let split_id = self.split_tab_id;
        let mut changed = false;
        for tab in &mut self.tabs {
            if tab.id == active_id || Some(tab.id) == split_id || tab.pinned {
                continue;
            }
            if tab.url.starts_with(INTERNAL_ORIGIN) {
                continue;
            }
            if tab.webview.is_some() {
                tab.webview = None;
                tab.unloaded = true;
                tab.sleeping = false;
                changed = true;
            }
        }
        if changed {
            self.push_chrome_state();
            self.broadcast_internal_state(false);
        }
    }

    pub fn clear_browsing_data(&mut self, history: bool, cookies: bool, cache: bool) {
        if history {
            self.store.history.clear();
            self.store.save_history();
        }
        if cookies {
            let eb_net = self.store.profile_dir.join("EBWebView").join("Default").join("Network");
            let _ = fs::remove_file(eb_net.join("Cookies"));
            let _ = fs::remove_file(eb_net.join("Cookies-journal"));
        }
        if cache {
            let def = self.store.profile_dir.join("EBWebView").join("Default");
            let _ = fs::remove_dir_all(def.join("Cache"));
            let _ = fs::remove_dir_all(def.join("Code Cache"));
            let _ = fs::remove_dir_all(def.join("GPUCache"));
        }
        self.push_panel_state();
        self.broadcast_internal_state(false);
    }

    pub fn add_active_to_reading_list(&mut self) {
        let Some(t) = self.tabs.iter().find(|t| t.id == self.active_tab_id) else { return };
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
        self.toggle_panel("commands");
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

pub fn run_updater_download(proxy: EventLoopProxy<UserEvent>, url: String, asset: String, version: String) {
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
