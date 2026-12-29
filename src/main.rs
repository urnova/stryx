#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![recursion_limit = "256"]

mod adblock;
mod audio_viz;
mod browser_import;
mod jumplist;
mod media_hub;
mod perf;
mod protocol;
mod search;
mod state;
mod suggest;
mod support;
mod tabs;
mod translator;
mod tray;
mod updater;
mod webapps;

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tao::dpi::{LogicalSize, PhysicalPosition};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::platform::windows::WindowBuilderExtWindows;
use tao::window::{Icon, ResizeDirection, WindowBuilder};
use tabs::{BrowserApp, MediaSession, UserEvent};
use updater::UpdaterState;
use windows::Win32::Foundation::{COLORREF, HWND, POINT, RECT};
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE,
    DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
};
use windows::Win32::Graphics::Gdi::{CreateSolidBrush, SetWindowRgn};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetWindowLongW, GetWindowRect, IsWindow, LoadImageW, SendMessageW,
    SetClassLongPtrW, SetLayeredWindowAttributes, SetWindowLongW, GCLP_HBRBACKGROUND, GWL_EXSTYLE,
    ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_DEFAULTSIZE, LR_LOADFROMFILE, LWA_ALPHA, WM_SETICON,
    WS_EX_LAYERED,
};
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;
use wry::{WebContext, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows};

fn main() {
    let raw_args: Vec<String> = std::env::args().skip(1).collect();
    let app_url = raw_args
        .iter()
        .find_map(|a| a.strip_prefix("--app=").map(|s| s.to_string()));
    let app_name = raw_args
        .iter()
        .find_map(|a| a.strip_prefix("--app-name=").map(|s| s.to_string()));
    let app_icon = raw_args
        .iter()
        .find_map(|a| a.strip_prefix("--app-icon=").map(|s| s.to_string()));
    let profile_arg = raw_args
        .iter()
        .find_map(|a| a.strip_prefix("--profile=").map(|s| s.to_string()));
    let force_new_window = raw_args.iter().any(|a| a == "--new-window");
    let start_incognito = raw_args.iter().any(|a| a == "--incognito");
    let win_pos: Option<(i32, i32)> = raw_args.iter().find_map(|a| {
        let rest = a.strip_prefix("--win-pos=")?;
        let (xs, ys) = rest.split_once(',')?;
        Some((xs.parse::<i32>().ok()?, ys.parse::<i32>().ok()?))
    });
    let startup_urls: Vec<String> = raw_args
        .iter()
        .filter(|a| !a.starts_with("--"))
        .cloned()
        .collect();

    let store = state::AppStore::load_for_profile(profile_arg.as_deref());

    // Standalone PWA Window mode (`--app=<url>`) sharing STRYX profile & login cookies
    if let Some(target_url) = app_url {
        let app_slug = webapps::sanitize_app_slug(
            app_name.as_deref().unwrap_or("app"),
        );
        jumplist::set_webapp_app_id(&app_slug);
        run_web_app_window(target_url, app_name, app_icon, store);
        return;
    }

    jumplist::set_browser_app_id();

    let is_secondary_window = force_new_window;

    // Single-instance forwarding: ALWAYS wake existing primary STRYX instance if running
    // (even with no CLI args!) so relaunching from taskbar/desktop never spawns duplicate tray icons.
    if profile_arg.is_none()
        && !is_secondary_window
        && try_forward_to_running_instance(&store.data_dir, &startup_urls, start_incognito)
    {
        return;
    }

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let icon = load_window_icon();

    let mut wb = WindowBuilder::new()
        .with_title("STRYX")
        .with_decorations(false)
        .with_visible(false)
        .with_inner_size(LogicalSize::new(1360.0, 820.0))
        .with_min_inner_size(LogicalSize::new(720.0, 480.0))
        .with_resizable(true);
    if let Some(ico) = icon {
        wb = wb.with_window_icon(Some(ico));
    }

    let window = wb.build(&event_loop).expect("Failed to create main window");
    let main_win_id = window.id();
    if let Some((px, py)) = win_pos {
        window.set_outer_position(PhysicalPosition::new(px, py));
    }

    // Register loopback IPC listener for ALL browser windows (multi-window tab merge/tear-off).
    // Only the primary default-profile window claims `instance.lock` & the system tray icon!
    let main_hwnd_val = {
        use tao::platform::windows::WindowExtWindows;
        window.hwnd() as isize
    };
    if let Ok(cur_exe) = std::env::current_exe() {
        jumplist::stamp_window_app_id(
            main_hwnd_val,
            &cur_exe,
            "STRYX",
            jumplist::APP_USER_MODEL_ID,
        );
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let installed = PathBuf::from(local).join("STRYX").join("stryx.exe");
            if cur_exe.to_string_lossy().eq_ignore_ascii_case(&installed.to_string_lossy()) {
                let heal_exe = installed;
                std::thread::spawn(move || {
                    jumplist::ensure_shortcuts_have_app_id(&heal_exe);
                });
            }
        }
    }
    let (lock_path, win_reg_path) = start_window_ipc_listener(
        &store.data_dir,
        main_hwnd_val,
        profile_arg.is_none() && !is_secondary_window,
        proxy.clone(),
    );

    // Eliminate white background flashes & apply Windows 11 rounded chrome matching user's UI theme!
    let initial_ui_theme = state::resolve_ui_theme(&store.settings.ui_theme);
    let (_, initial_bgr, initial_dark) = state::ui_theme_palette_rgb(initial_ui_theme);
    apply_win11_frame_color(&window, initial_bgr, initial_dark);

    // Separate native popup window for ALL menus/bubbles/context menus:
    // - Native Win11 DWMWCP_ROUND (silky anti-aliased corners, zero jagged GDI regions!)
    // - Closes INSTANTLY on Focused(false) when clicking anywhere outside (web page, chrome, taskbar!)
    let side_panel_win = WindowBuilder::new()
        .with_title("STRYX Menu")
        .with_decorations(false)
        .with_resizable(false)
        .with_always_on_top(true)
        .with_visible(false)
        .with_skip_taskbar(true)
        .with_inner_size(LogicalSize::new(340.0, 420.0))
        .build(&event_loop)
        .expect("Failed to create popup menu window");
    apply_win11_popup_style(&side_panel_win, initial_bgr, initial_dark);
    let side_panel_win_id = side_panel_win.id();

    // Separate native popup window for real extension popups (toolbar icon -> floating popup, NOT a tab!)
    let ext_popup_win = WindowBuilder::new()
        .with_title("STRYX Extension")
        .with_decorations(false)
        .with_resizable(false)
        .with_always_on_top(true)
        .with_visible(false)
        .with_skip_taskbar(true)
        .with_inner_size(LogicalSize::new(380.0, 500.0))
        .build(&event_loop)
        .expect("Failed to create extension popup window");
    apply_win11_popup_style(&ext_popup_win, initial_bgr, initial_dark);
    let ext_popup_win_id = ext_popup_win.id();

    // Floating translucent always-on-top mini media bubble (shown only when minimized/hidden + active media)
    let media_bubble_win = WindowBuilder::new()
        .with_title("STRYX Media")
        .with_decorations(false)
        .with_resizable(false)
        .with_always_on_top(true)
        .with_visible(false)
        .with_skip_taskbar(true)
        .with_inner_size(LogicalSize::new(448.0, 104.0))
        .build(&event_loop)
        .expect("Failed to create media bubble window");
    apply_bubble_window_style(&media_bubble_win, initial_bgr, initial_dark);

    // Register native Windows System Tray icon ONLY on the primary browser window (no duplicate icons!)
    if !is_secondary_window {
        tray::start_system_tray(proxy.clone());
    }

    let auto_show_picker = profile_arg.is_none()
        && !is_secondary_window
        && !start_incognito
        && startup_urls.is_empty()
        && store.profiles.profiles.len() > 1
        && store.profiles.show_picker_on_startup;

    let has_startup_urls = !startup_urls.is_empty();
    let mut app = BrowserApp::new(
        window,
        side_panel_win,
        ext_popup_win,
        media_bubble_win,
        proxy.clone(),
        store,
        startup_urls,
    );
    app.show_profile_picker = auto_show_picker;
    if auto_show_picker {
        app.layout();
        app.push_chrome_state();
    }
    // Reveal main window cleanly AFTER theme brush, chrome & splash/picker state are ready (zero black flash!)
    app.window.set_visible(true);
    if start_incognito {
        app.create_tab(format!("{}/newtab", protocol::INTERNAL_ORIGIN), true, true);
    }
    jumplist::update_jump_list(&app.store.closed_history);
    audio_viz::start_wasapi_visualizer(proxy.clone());
    app.sync_audio_viz_active();

    // Startup silent auto-update: clean old installers; if a newer version was already downloaded, install & relaunch immediately!
    let updates_dir = updater::updates_dir(&app.store.data_dir);
    updater::cleanup_old_installers(&updates_dir, state::APP_VERSION);
    if !is_secondary_window && !has_startup_urls {
        if let Some((_ver, path)) = updater::find_cached_newer_installer(
            &updates_dir,
            state::APP_VERSION,
            &app.store.settings.update_channel,
        ) {
            if updater::launch_update_installer(&path).is_ok() {
                return;
            }
        }
    }

    // Background ticker for tab sleeping & automatic startup + periodic update check/download
    let ticker_proxy = proxy.clone();
    let initial_channel = app.store.settings.update_channel.clone();
    let telemetry_opt_in = app.store.settings.telemetry_analytics_consent;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(2));
        if telemetry_opt_in {
            let _ = support::send_opt_in_event(true, "app_launch", "feature", state::APP_VERSION);
        }
        let res = updater::check_latest_release(state::APP_VERSION, &initial_channel);
        if matches!(res, UpdaterState::Available { .. }) {
            let _ = ticker_proxy.send_event(UserEvent::UpdaterEvent(res));
        }
        let mut count = 0u32;
        loop {
            std::thread::sleep(Duration::from_secs(2));
            count = count.wrapping_add(1);
            if ticker_proxy.send_event(UserEvent::PruneMedia).is_err() {
                break;
            }
            if count % 15 == 0 && ticker_proxy.send_event(UserEvent::Tick).is_err() {
                break;
            }
            // Re-check GitHub releases automatically every 15 minutes (450 * 2s)
            if count % 450 == 0 {
                let p = ticker_proxy.clone();
                let ch = initial_channel.clone();
                std::thread::spawn(move || {
                    let res = updater::check_latest_release(state::APP_VERSION, &ch);
                    if matches!(res, UpdaterState::Available { .. }) {
                        let _ = p.send_event(UserEvent::UpdaterEvent(res));
                    }
                });
            }
        }
    });

    let mut was_minimized = false;
    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent { window_id, event, .. } => {
                if window_id == side_panel_win_id {
                    if matches!(event, WindowEvent::Focused(false)) {
                        if matches!(app.panel_mode.as_deref(), Some("omnibox_suggest" | "tab_preview")) {
                            return;
                        }
                        let recent = app
                            .panel_opened_at
                            .map(|t| t.elapsed() < Duration::from_millis(260))
                            .unwrap_or(false);
                        if !recent {
                            app.close_panel();
                        }
                    }
                    return;
                }
                if window_id == ext_popup_win_id {
                    if matches!(event, WindowEvent::Focused(false)) {
                        let recent = app
                            .ext_popup_opened_at
                            .map(|t| t.elapsed() < Duration::from_millis(260))
                            .unwrap_or(false);
                        if !recent {
                            app.close_ext_popup();
                        }
                    }
                    return;
                }
                if window_id != main_win_id {
                    return;
                }
                match event {
                    WindowEvent::CloseRequested => {
                        if app.store.settings.run_in_background && !is_secondary_window {
                            app.flush_dirty_state(true);
                            app.close_panel();
                            app.close_ext_popup();
                            app.window.set_visible(false);
                            app.on_window_hidden_or_minimized();
                            app.sync_media_bubble_visibility();
                            app.sync_audio_viz_active();
                        } else {
                            audio_viz::set_active(false);
                            app.flush_dirty_state(true);
                            app.persist_session();
                            app.cleanup_incognito();
                            if !is_secondary_window {
                                tray::remove_system_tray();
                            }
                            if let Some(lp) = &lock_path {
                                let _ = std::fs::remove_file(lp);
                            }
                            if let Some(wp) = &win_reg_path {
                                let _ = std::fs::remove_file(wp);
                            }
                            *control_flow = ControlFlow::Exit;
                        }
                    }
                    WindowEvent::Focused(false) => {
                        if matches!(app.panel_mode.as_deref(), Some("omnibox_suggest" | "tab_preview")) {
                            app.close_panel();
                        }
                    }
                    WindowEvent::Moved(_) => {
                        if app.panel_visible {
                            app.position_and_show_popover();
                        }
                        if app.ext_popup_visible {
                            app.close_ext_popup();
                        }
                    }
                    WindowEvent::Resized(new_size) => {
                        let is_min = app.window.is_minimized();
                        app.sync_media_bubble_visibility();
                        app.sync_audio_viz_active();
                        if is_min {
                            if !was_minimized {
                                was_minimized = true;
                                app.on_window_hidden_or_minimized();
                            }
                            app.close_panel();
                            app.close_ext_popup();
                        } else {
                            if was_minimized {
                                was_minimized = false;
                                app.on_window_restored();
                            }
                            let logical = new_size.to_logical::<f64>(app.window.scale_factor());
                            if logical.width > 10.0 && logical.height > 10.0 {
                                app.last_win_size = (logical.width, logical.height);
                                app.layout();
                            }
                        }
                    }
                    _ => {}
                }
            }
            Event::UserEvent(user_ev) => match user_ev {
                UserEvent::Ipc { raw } => {
                    handle_ipc(
                        &mut app,
                        &raw,
                        control_flow,
                        lock_path.as_deref(),
                        win_reg_path.as_deref(),
                        is_secondary_window,
                    );
                }
                UserEvent::AttachTab { url, title, incognito, pinned } => {
                    let resolved = protocol::resolve_omnibox_input(&url, &app.store.settings);
                    let id = app.create_tab(resolved, incognito, true);
                    if let Some(t) = app.tabs.iter_mut().find(|t| t.id == id) {
                        if !title.is_empty() {
                            t.title = title;
                        }
                        if pinned {
                            t.pinned = true;
                        }
                    }
                    app.window.set_visible(true);
                    app.window.set_minimized(false);
                    app.window.set_focus();
                    app.push_chrome_state();
                    app.session_dirty = true;
                }
                UserEvent::OpenExternalArgs(urls) => {
                    let count = urls.len();
                    for (idx, raw_u) in urls.into_iter().enumerate() {
                        if raw_u == "__STRYX_SHOW__" {
                            continue;
                        } else if raw_u == "__STRYX_INCOGNITO__" {
                            app.create_tab(format!("{}/newtab", protocol::INTERNAL_ORIGIN), true, idx + 1 == count);
                        } else {
                            let resolved = protocol::resolve_omnibox_input(&raw_u, &app.store.settings);
                            app.create_tab(resolved, false, idx + 1 == count);
                        }
                    }
                    app.window.set_visible(true);
                    app.window.set_minimized(false);
                    app.window.set_focus();
                    app.sync_media_bubble_visibility();
                }
                UserEvent::TranslationReady { tab_id, batch_id, ok, translated, error } => {
                    if let Some(tab) = app.tabs.iter().find(|t| t.id == tab_id) {
                        if let Some(wv) = &tab.webview {
                            let arr = serde_json::to_string(&translated).unwrap_or_else(|_| "[]".into());
                            let err_js = serde_json::to_string(&error.unwrap_or_default()).unwrap_or_else(|_| "\"\"".into());
                            let _ = wv.evaluate_script(&format!(
                                "window.__stryxApplyTranslation && window.__stryxApplyTranslation({batch_id}, {ok}, {arr}, {err_js});"
                            ));
                        }
                    }
                }
                UserEvent::ScreenshotSaved(res) => {
                    match res {
                        Ok(path) => {
                            app.last_status_msg = Some(format!("Capture enregistrée : {path}"));
                        }
                        Err(e) => {
                            app.last_status_msg = Some(e);
                        }
                    }
                    app.broadcast_internal_state(false);
                }
                UserEvent::TitleChanged { tab_id, title } => {
                    if let Some(t) = app.tabs.iter_mut().find(|t| t.id == tab_id) {
                        t.title = title.clone();
                        let url = t.url.clone();
                        let incog = t.incognito;
                        if !incog {
                            app.store.push_history(title, url);
                            app.history_dirty = true;
                        }
                    }
                    app.push_chrome_state();
                }
                UserEvent::Navigated { tab_id, url } => {
                    let mut origin_changed = false;
                    if let Some(t) = app.tabs.iter_mut().find(|t| t.id == tab_id) {
                        let old_dom = protocol::extract_domain(&t.url);
                        let new_dom = protocol::extract_domain(&url);
                        let left_media_watch = (old_dom != new_dom)
                            || url.starts_with(protocol::INTERNAL_ORIGIN)
                            || (old_dom.contains("youtube.com") && !old_dom.contains("music.youtube.com")
                                && !url.contains("/watch") && !url.contains("/shorts"));
                        if left_media_watch {
                            origin_changed = true;
                        }
                        t.url = url.clone();
                        let incog = t.incognito;
                        let title = t.title.clone();
                        if !incog {
                            app.store.push_history(title, url);
                            app.history_dirty = true;
                        }
                    }
                    if origin_changed && app.media_sessions.remove(&tab_id).is_some() {
                        app.broadcast_media_state();
                        app.sync_media_bubble_visibility();
                    }
                    let next_bm_vis = app.is_bookmarks_bar_visible();
                    if app.last_bm_visible != next_bm_vis {
                        app.last_bm_visible = next_bm_vis;
                        app.layout();
                    }
                    app.push_chrome_state();
                    app.session_dirty = true;
                    app.sync_audio_viz_active();
                }
                UserEvent::PageLoaded { tab_id } => {
                    app.reveal_tab(tab_id);
                    app.sync_web_tab_config(Some(tab_id));
                    app.detect_account_from_active();
                }
                UserEvent::RevealTab { tab_id } => {
                    app.reveal_tab(tab_id);
                }
                UserEvent::HidePanel { seq } => {
                    app.finish_hide_panel(seq);
                }
                UserEvent::OpenContextMenu {
                    x,
                    y,
                    link_url,
                    image_url,
                    selected_text,
                    is_editable,
                    is_tab,
                    tab_id,
                    is_newtab,
                } => {
                    let (in_l, in_t, _, _) = app.content_insets();
                    let (ax, ay) = if is_tab { (x, y) } else { (x + in_l, y + in_t) };
                    let mode = if is_tab { "tab_context" } else { "context" };
                    let has_clip = read_clipboard_text().map(|s| !s.is_empty()).unwrap_or(false);
                    app.open_custom_context_menu(
                        mode,
                        tabs::ContextMenuPayload {
                            x: ax,
                            y: ay,
                            link_url,
                            image_url,
                            selected_text,
                            is_editable,
                            is_tab,
                            tab_id,
                            is_newtab,
                            has_clipboard: has_clip,
                        },
                    );
                }
                UserEvent::ExtensionAddResult {
                    ok,
                    real_id,
                    name,
                    version,
                    path,
                    icon_data,
                    popup_path,
                    options_path,
                    error,
                } => {
                    app.handle_extension_add_result(
                        ok,
                        real_id,
                        name,
                        version,
                        path,
                        icon_data,
                        popup_path,
                        options_path,
                        error,
                    );
                }
                UserEvent::ExtensionsSynced(items) => {
                    app.handle_extensions_synced(items);
                }
                UserEvent::OpenUrlInNewTab { url, incognito } => {
                    app.create_tab(url, incognito, true);
                }
                UserEvent::DownloadStarted { url, path } => {
                    app.handle_download_started(url, path);
                }
                UserEvent::DownloadCompleted { url, path, success } => {
                    app.handle_download_completed(url, path, success);
                }
                UserEvent::BlockedIncrement => {
                    app.push_chrome_state();
                    if app.panel_mode.as_deref() == Some("shield") || app.panel_mode.as_deref() == Some("siteinfo") {
                        app.push_panel_state();
                    }
                }
                UserEvent::UpdaterEvent(state) => {
                    // Prevent stale/duplicate "Available" events from clobbering an active download or ready state
                    let is_busy = matches!(
                        app.updater_state,
                        UpdaterState::Downloading { .. } | UpdaterState::Ready { .. }
                    );
                    if matches!(state, UpdaterState::Available { .. }) && is_busy {
                        return;
                    }
                    let auto_dl_payload = match &state {
                        UpdaterState::Available { version, download_url, asset_name, .. } => {
                            let cached = updater::find_cached_newer_installer(
                                &updater::updates_dir(&app.store.data_dir),
                                state::APP_VERSION,
                                &app.store.settings.update_channel,
                            );
                            if let Some((cv, cp)) = cached {
                                if cv == *version {
                                    Some(Err((cv, cp)))
                                } else {
                                    Some(Ok((version.clone(), download_url.clone(), asset_name.clone())))
                                }
                            } else {
                                Some(Ok((version.clone(), download_url.clone(), asset_name.clone())))
                            }
                        }
                        _ => None,
                    };
                    app.updater_state = state;
                    app.broadcast_updater_state();
                    if let Some(action) = auto_dl_payload {
                        match action {
                            Err((ver, path)) => {
                                app.updater_state = UpdaterState::Ready {
                                    version: ver,
                                    installer_path: path.to_string_lossy().to_string(),
                                };
                                app.broadcast_updater_state();
                            }
                            Ok((version, download_url, asset_name)) => {
                                tabs::run_updater_download(app.proxy.clone(), download_url, asset_name, version);
                            }
                        }
                    }
                }
                UserEvent::ScanCacheReady { browsers, extensions } => {
                    app.scan_in_flight = false;
                    app.cached_browsers = browsers;
                    app.cached_extensions = extensions;
                    app.broadcast_internal_state(false);
                }
                UserEvent::PerfReady(snap) => {
                    app.perf_in_flight = false;
                    app.cached_perf = Some(snap);
                    app.broadcast_internal_state(false);
                }
                UserEvent::TrayShow => {
                    app.window.set_visible(true);
                    app.window.set_minimized(false);
                    was_minimized = false;
                    app.on_window_restored();
                    app.window.set_focus();
                    app.sync_media_bubble_visibility();
                    app.sync_audio_viz_active();
                }
                UserEvent::TrayNewTab => {
                    app.window.set_visible(true);
                    app.window.set_minimized(false);
                    was_minimized = false;
                    app.on_window_restored();
                    app.window.set_focus();
                    app.create_tab(format!("{}/newtab", protocol::INTERNAL_ORIGIN), false, true);
                    app.sync_media_bubble_visibility();
                }
                UserEvent::TrayNewIncognito => {
                    app.window.set_visible(true);
                    app.window.set_minimized(false);
                    was_minimized = false;
                    app.on_window_restored();
                    app.window.set_focus();
                    app.create_tab(format!("{}/newtab", protocol::INTERNAL_ORIGIN), true, true);
                    app.sync_media_bubble_visibility();
                }
                UserEvent::TrayMediaToggle => {
                    app.control_media("play_pause", None, None, None);
                }
                UserEvent::ExternalMediaUpdate(src) => {
                    app.update_external_media(src);
                }
                UserEvent::ExternalMediaRemove(source_id) => {
                    app.remove_external_media(&source_id);
                }
                UserEvent::AudioSpectrum(frame) => {
                    app.push_audio_spectrum(&frame);
                }
                UserEvent::SuggestionsReady { source, query, seq, remote } => {
                    app.apply_remote_suggestions(&source, &query, seq, remote);
                }
                UserEvent::BubbleAnimStep { seq, w, h } => {
                    if seq == app.media_bubble_anim_seq {
                        app.set_media_bubble_size(w, h);
                    }
                }
                UserEvent::GoogleAvatarCached { email, local_url } => {
                    let mut changed = false;
                    if email.is_empty()
                        || app
                            .store
                            .settings
                            .account_email
                            .as_deref()
                            .map(|e| e.eq_ignore_ascii_case(&email))
                            .unwrap_or(true)
                    {
                        if app.store.settings.account_avatar_url.as_deref() != Some(local_url.as_str()) {
                            app.store.settings.account_avatar_url = Some(local_url.clone());
                            changed = true;
                        }
                    }
                    if let Some(ga) = app
                        .store
                        .settings
                        .google_accounts
                        .iter_mut()
                        .find(|a| !email.is_empty() && a.email.eq_ignore_ascii_case(&email))
                    {
                        if ga.avatar_url != local_url {
                            ga.avatar_url = local_url;
                            changed = true;
                        }
                    }
                    if changed {
                        app.store.save_settings();
                        app.push_chrome_state();
                        app.push_panel_state();
                        app.broadcast_internal_state(false);
                    }
                }
                UserEvent::TabPreviewCaptured { tab_id, data_url } => {
                    if let Some(tab) = app.tabs.iter_mut().find(|t| t.id == tab_id) {
                        tab.preview_data_url = Some(data_url);
                    }
                    if app.panel_visible
                        && app.panel_mode.as_deref() == Some("tab_preview")
                        && app.preview_tab_id == Some(tab_id)
                    {
                        app.push_panel_state();
                    }
                }
                UserEvent::SearchResults { req_id, data } => {
                    let mut payload = data;
                    if let Some(obj) = payload.as_object_mut() {
                        obj.insert("reqId".into(), json!(req_id));
                    }
                    let encoded = serde_json::to_string(&payload).unwrap_or_else(|_| "{}".into());
                    let js = format!("window.__stryxSearchResults && window.__stryxSearchResults({encoded});");
                    for tab in &app.tabs {
                        if tab.url.starts_with(protocol::INTERNAL_ORIGIN) && tab.url.contains("/search") {
                            if let Some(wv) = &tab.webview {
                                let _ = wv.evaluate_script(&js);
                            }
                        }
                    }
                }
                UserEvent::SupportResponse(payload) => {
                    let encoded = serde_json::to_string(&payload).unwrap_or_else(|_| "{}".into());
                    let js = format!("window.__stryxSupportResponse && window.__stryxSupportResponse({encoded});");
                    for tab in &app.tabs {
                        if tab.url.starts_with(protocol::INTERNAL_ORIGIN) && tab.url.contains("/settings") {
                            if let Some(wv) = &tab.webview {
                                let _ = wv.evaluate_script(&js);
                            }
                        }
                    }
                }
                UserEvent::PruneMedia => {
                    app.refresh_tab_audio_states();
                    app.prune_external_media();
                    app.flush_dirty_state(false);
                }
                UserEvent::TrayQuit => {
                    app.flush_dirty_state(true);
                    app.persist_session();
                    app.cleanup_incognito();
                    if !is_secondary_window {
                        tray::remove_system_tray();
                    }
                    if let Some(lp) = &lock_path {
                        let _ = std::fs::remove_file(lp);
                    }
                    if let Some(wp) = &win_reg_path {
                        let _ = std::fs::remove_file(wp);
                    }
                    *control_flow = ControlFlow::Exit;
                }
                UserEvent::Tick => {
                    app.flush_dirty_state(false);
                    app.sleep_inactive_tabs(false);
                }
            },
            _ => {}
        }
    });
}

fn handle_ipc(
    app: &mut BrowserApp,
    raw: &str,
    control_flow: &mut ControlFlow,
    lock_path: Option<&Path>,
    win_reg_path: Option<&Path>,
    is_secondary_window: bool,
) {
    let Ok(val) = serde_json::from_str::<Value>(raw) else {
        return;
    };
    let Some(msg_type) = val.get("type").and_then(|v| v.as_str()) else {
        return;
    };

    match msg_type {
        "chrome_ready" => {
            app.push_chrome_state();
            if app.splash_active {
                let _ = app
                    .chrome
                    .evaluate_script("window.__stryxShowSplash && window.__stryxShowSplash(1150);");
            }
        }
        "splash_done" => {
            app.splash_active = false;
            app.layout();
            app.broadcast_internal_state(false);
        }
        "internal_ready" | "panel_ready" => {
            if msg_type == "panel_ready" {
                app.push_panel_state();
                if app.panel_visible {
                    app.panel_pending_show = false;
                    app.position_and_show_popover();
                }
            } else {
                app.broadcast_internal_state(false);
            }
        }
        "navigate" => {
            app.close_panel();
            if let Some(input) = val.get("input").and_then(|v| v.as_str()) {
                app.navigate_active(input);
            }
        }
        "new_tab" => {
            app.close_panel();
            let url = val
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or("stryx://newtab");
            let incognito = val.get("incognito").and_then(|v| v.as_bool()).unwrap_or(false);
            app.create_tab(url.to_string(), incognito, true);
        }
        "new_or_focus_internal" => {
            app.close_panel();
            if let Some(url) = val.get("url").and_then(|v| v.as_str()) {
                app.new_or_focus_internal(url);
            }
        }
        "switch_tab" => {
            app.close_panel();
            if let Some(id) = val.get("tabId").and_then(|v| v.as_u64()) {
                app.switch_tab(id);
            }
        }
        "close_tab" => {
            if let Some(id) = val.get("tabId").and_then(|v| v.as_u64()) {
                app.close_tab(id);
            }
        }
        "duplicate_tab" => {
            let id = val.get("tabId").and_then(|v| v.as_u64()).unwrap_or(app.active_tab_id);
            app.duplicate_tab(id);
        }
        "close_other_tabs" => {
            let id = val.get("tabId").and_then(|v| v.as_u64()).unwrap_or(app.active_tab_id);
            app.close_other_tabs(id);
        }
        "close_tabs_right" => {
            let id = val.get("tabId").and_then(|v| v.as_u64()).unwrap_or(app.active_tab_id);
            app.close_tabs_right(id);
        }
        "close_active_tab" => {
            let id = app.active_tab_id;
            app.close_tab(id);
        }
        "reopen_closed_tab" => {
            app.reopen_closed_tab();
        }
        "cycle_tab" => {
            let rev = val.get("reverse").and_then(|v| v.as_bool()).unwrap_or(false);
            app.cycle_tab(rev);
        }
        "focus_omnibox" => {
            let _ = app
                .chrome
                .evaluate_script("window.__stryxFocusOmnibox && window.__stryxFocusOmnibox();");
        }
        "go_back" => {
            if let Some(wv) = app.active_webview() {
                let _ = wv.evaluate_script("history.back()");
            }
        }
        "go_forward" => {
            if let Some(wv) = app.active_webview() {
                let _ = wv.evaluate_script("history.forward()");
            }
        }
        "reload" => {
            if let Some(wv) = app.active_webview() {
                let _ = wv.evaluate_script("location.reload()");
            }
        }
        "print_page" => {
            app.close_panel();
            if let Some(wv) = app.active_webview() {
                let _ = wv.evaluate_script("window.print()");
            }
        }
        "toggle_devtools" => {
            app.close_panel();
            if let Some(wv) = app.active_webview() {
                if wv.is_devtools_open() {
                    wv.close_devtools();
                } else {
                    wv.open_devtools();
                }
            }
        }
        "toggle_split_view" => {
            app.close_panel();
            app.toggle_split_view();
        }
        "toggle_reader_mode" => {
            app.close_panel();
            if let Some(wv) = app.active_webview() {
                let _ = wv.evaluate_script(
                    "window.__stryxToggleReaderMode && window.__stryxToggleReaderMode();",
                );
            }
        }
        "toggle_bookmark" => {
            let active = app.tabs.iter().find(|t| t.id == app.active_tab_id);
            if let Some(t) = active {
                if !t.url.starts_with(protocol::INTERNAL_ORIGIN) {
                    app.store.toggle_bookmark(t.title.clone(), t.url.clone());
                    app.push_chrome_state();
                    app.push_panel_state();
                    app.broadcast_internal_state(false);
                }
            }
        }
        "add_bookmark" => {
            let title = val.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let url = val.get("url").and_then(|v| v.as_str()).unwrap_or("");
            if !url.is_empty() {
                app.store.toggle_bookmark(title.to_string(), url.to_string());
                app.push_chrome_state();
                app.push_panel_state();
                app.broadcast_internal_state(false);
            }
        }
        "remove_bookmark" => {
            if let Some(u) = val.get("url").and_then(|v| v.as_str()) {
                app.store.bookmarks.retain(|b| b.url != u);
                app.store.save_bookmarks();
                app.push_chrome_state();
                app.push_panel_state();
                app.broadcast_internal_state(false);
            }
        }
        "toggle_panel" => {
            if let Some(mode) = val.get("mode").and_then(|v| v.as_str()) {
                let anchor_x = val.get("anchorX").and_then(|v| v.as_f64());
                let folder = val.get("folder").and_then(|v| v.as_str()).map(|s| s.to_string());
                app.toggle_panel_at_folder(mode, anchor_x, folder);
            }
        }
        "vrail_hover" => {
            let hovered = val.get("hovered").and_then(|v| v.as_bool()).unwrap_or(false);
            app.set_vertical_rail_hovered(hovered);
        }
        "toggle_pin_extension" => {
            if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                app.toggle_pin_extension(id);
            }
        }
        "set_bookmark_folder" => {
            if let (Some(u), Some(f)) = (
                val.get("url").and_then(|v| v.as_str()),
                val.get("folder").and_then(|v| v.as_str()),
            ) {
                app.store.set_bookmark_folder(u, f);
                app.push_chrome_state();
                app.push_panel_state();
                app.broadcast_internal_state(false);
            }
        }
        "create_profile" => {
            let name = val.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let color = val.get("color").and_then(|v| v.as_str()).unwrap_or("#7aa2ff");
            let icon = val.get("icon").and_then(|v| v.as_str()).unwrap_or("user");
            let open_now = val.get("openNow").and_then(|v| v.as_bool()).unwrap_or(false);
            app.create_user_profile(name, color, icon, open_now);
        }
        "rename_profile" => {
            let id = val.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let name = val.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let color = val.get("color").and_then(|v| v.as_str());
            app.rename_user_profile(id, name, color);
        }
        "delete_profile" => {
            if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                app.delete_user_profile(id);
            }
        }
        "open_profile_window" => {
            if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                app.close_panel();
                app.open_profile_window(id);
            }
        }
        "open_profile_picker" => {
            app.close_panel();
            app.show_profile_picker = true;
            app.layout();
            app.push_chrome_state();
        }
        "dismiss_profile_picker" => {
            app.show_profile_picker = false;
            app.layout();
            app.push_chrome_state();
        }
        "select_startup_profile" => {
            let id = val.get("id").and_then(|v| v.as_str()).unwrap_or("default");
            let keep_current = val.get("keepCurrent").and_then(|v| v.as_bool()).unwrap_or(true);
            app.show_profile_picker = false;
            if id == app.store.profile_id {
                app.layout();
                app.push_chrome_state();
            } else {
                app.open_profile_window(id);
                if keep_current {
                    app.layout();
                    app.push_chrome_state();
                } else {
                    let _ = app.proxy.send_event(UserEvent::TrayQuit);
                }
            }
        }
        "set_profile_picker_startup" => {
            let enabled = val.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            app.store.profiles = state::set_show_picker_on_startup(&app.store.root_dir, enabled);
            app.push_chrome_state();
            app.broadcast_internal_state(false);
        }
        "new_window" => {
            app.close_panel();
            if let Ok(exe) = std::env::current_exe() {
                let mut cmd = std::process::Command::new(exe);
                cmd.arg("--new-window");
                if app.store.profile_id != "default" {
                    cmd.arg(format!("--profile={}", app.store.profile_id));
                }
                let _ = cmd.spawn();
            }
        }
        "quit_app" => {
            let _ = app.proxy.send_event(UserEvent::TrayQuit);
        }
        "toggle_fullscreen" => {
            let is_fs = app.window.fullscreen().is_some();
            if is_fs {
                app.window.set_fullscreen(None);
            } else {
                app.window.set_fullscreen(Some(tao::window::Fullscreen::Borderless(None)));
            }
        }
        "reload_web_apps" => {
            app.reload_web_apps();
            app.push_chrome_state();
            app.broadcast_internal_state(false);
        }
        "refresh_scan_cache" => {
            app.trigger_background_scan();
        }
        "open_tab_context_menu" => {
            let tab_id = val.get("tabId").and_then(|v| v.as_u64()).unwrap_or(app.active_tab_id);
            let x = val.get("x").and_then(|v| v.as_f64()).unwrap_or(180.0);
            let y = val.get("y").and_then(|v| v.as_f64()).unwrap_or(42.0);
            app.open_context_menu(x, y, None, true, Some(tab_id), false);
        }
        "open_chrome_context_menu" => {
            let kind = val.get("kind").and_then(|v| v.as_str()).unwrap_or("chrome");
            let x = val.get("x").and_then(|v| v.as_f64()).unwrap_or(180.0);
            let y = val.get("y").and_then(|v| v.as_f64()).unwrap_or(48.0);
            let sel = val.get("selectedText").and_then(|v| v.as_str()).map(|s| s.to_string()).filter(|s| !s.is_empty());
            let has_clip = read_clipboard_text().map(|s| !s.is_empty()).unwrap_or(false);
            let mode = if kind == "edit" { "edit_context" } else { "chrome_context" };
            app.open_custom_context_menu(
                mode,
                tabs::ContextMenuPayload {
                    x,
                    y,
                    selected_text: sel,
                    is_editable: kind == "edit",
                    has_clipboard: has_clip,
                    ..Default::default()
                },
            );
        }
        "context_action" => {
            let action = val.get("action").and_then(|v| v.as_str()).unwrap_or("");
            let value = val.get("value").and_then(|v| v.as_str()).unwrap_or("");
            let target_chrome = val.get("chrome").and_then(|v| v.as_bool()).unwrap_or(false);
            app.close_panel();
            match action {
                "copy_text" => {
                    if !value.is_empty() {
                        write_clipboard_text(value);
                    } else if target_chrome {
                        let _ = app.chrome.evaluate_script("window.__stryxOmniEdit && window.__stryxOmniEdit('copy');");
                    } else if let Some(wv) = app.tabs.iter().find(|t| t.id == app.active_tab_id).and_then(|t| t.webview.as_ref()) {
                        let _ = wv.evaluate_script("document.execCommand('copy');");
                    }
                }
                "cut" => {
                    if target_chrome {
                        if !value.is_empty() { write_clipboard_text(value); }
                        let _ = app.chrome.evaluate_script("window.__stryxOmniEdit && window.__stryxOmniEdit('cut');");
                    } else if let Some(wv) = app.tabs.iter().find(|t| t.id == app.active_tab_id).and_then(|t| t.webview.as_ref()) {
                        let _ = wv.evaluate_script("document.execCommand('cut');");
                    }
                }
                "paste" | "paste_and_go" => {
                    if let Some(clip) = read_clipboard_text() {
                        if action == "paste_and_go" {
                            let resolved = protocol::resolve_omnibox_input(&clip, &app.store.settings);
                            app.navigate_active(&resolved);
                        } else if target_chrome {
                            let js_val = serde_json::to_string(&clip).unwrap_or_else(|_| "\"\"".into());
                            let _ = app.chrome.evaluate_script(&format!("window.__stryxOmniEdit && window.__stryxOmniEdit('paste', {js_val});"));
                        } else if let Some(wv) = app.tabs.iter().find(|t| t.id == app.active_tab_id).and_then(|t| t.webview.as_ref()) {
                            let js_val = serde_json::to_string(&clip).unwrap_or_else(|_| "\"\"".into());
                            let _ = wv.evaluate_script(&format!(
                                "(function(t){{var a=document.activeElement;if(a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA')){{var s=a.selectionStart||0,e=a.selectionEnd||0;a.setRangeText(t,s,e,'end');a.dispatchEvent(new Event('input',{{bubbles:true}}));}}else{{document.execCommand('insertText',false,t);}}}})({js_val});"
                            ));
                        }
                    }
                }
                "select_all" => {
                    if target_chrome {
                        let _ = app.chrome.evaluate_script("window.__stryxOmniEdit && window.__stryxOmniEdit('select_all');");
                    } else if let Some(wv) = app.tabs.iter().find(|t| t.id == app.active_tab_id).and_then(|t| t.webview.as_ref()) {
                        let _ = wv.evaluate_script("document.execCommand('selectAll');");
                    }
                }
                "search_selection" => {
                    if !value.trim().is_empty() {
                        let url = app.store.settings.search_url(value.trim());
                        app.create_tab(url, false, true);
                    }
                }
                "lens_image" => {
                    if value.starts_with("http://") || value.starts_with("https://") {
                        let enc = url::form_urlencoded::byte_serialize(value.as_bytes()).collect::<String>();
                        app.create_tab(format!("https://lens.google.com/uploadbyurl?url={enc}"), false, true);
                    }
                }
                _ => {}
            }
        }
        "set_audio_eq" => {
            if let Some(preset) = val.get("preset").and_then(|v| v.as_str()) {
                if preset != "custom" {
                    app.store.settings.audio_eq.preset = preset.to_string();
                    app.store.settings.audio_eq.bands = state::eq_preset_bands(preset);
                    if preset != "flat" {
                        app.store.settings.audio_eq.enabled = true;
                    }
                }
            }
            if let Some(en) = val.get("enabled").and_then(|v| v.as_bool()) {
                app.store.settings.audio_eq.enabled = en;
            }
            if let Some(bal) = val.get("balance").and_then(|v| v.as_f64()) {
                app.store.settings.audio_eq.balance = bal;
            }
            if let Some(g) = val.get("gain").and_then(|v| v.as_f64()) {
                app.store.settings.audio_eq.gain = g;
            }
            if let Some(arr) = val.get("bands").and_then(|v| v.as_array()) {
                if arr.len() == 5 {
                    for (i, item) in arr.iter().enumerate() {
                        if let Some(n) = item.as_f64() {
                            app.store.settings.audio_eq.bands[i] = n;
                        }
                    }
                    if val.get("preset").is_none() {
                        app.store.settings.audio_eq.preset = "custom".into();
                    }
                    app.store.settings.audio_eq.enabled = true;
                }
            }
            if val.get("reset").and_then(|v| v.as_bool()).unwrap_or(false) {
                app.store.settings.audio_eq = state::AudioEqSettings::default();
            }
            app.store.settings.audio_eq.normalize();
            app.store.save_settings();
            app.apply_audio_eq_to_all_tabs();
            app.push_chrome_state();
            app.push_panel_state();
        }
        "google_accounts_detected" => {
            if let Some(arr) = val.get("accounts").and_then(|v| v.as_array()) {
                let mut changed = false;
                let mut to_cache: Vec<(String, String)> = Vec::new();
                for (idx, item) in arr.iter().enumerate() {
                    let email = item.get("email").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
                    let raw_name = item.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
                    let name = state::sanitize_google_display_name(raw_name, &email);
                    let raw_avatar = item.get("avatar_url").and_then(|v| v.as_str()).unwrap_or("").trim();
                    let avatar = if state::is_valid_google_avatar_url(raw_avatar) {
                        raw_avatar.to_string()
                    } else {
                        String::new()
                    };
                    if email.is_empty() && name.is_empty() && avatar.is_empty() {
                        continue;
                    }
                    if avatar.starts_with("https://") {
                        to_cache.push((email.clone(), avatar.clone()));
                    }
                    let auth_index = item.get("auth_index").and_then(|v| v.as_u64()).unwrap_or(idx as u64) as usize;
                    if !email.is_empty() {
                        if let Some(existing) = app.store.settings.google_accounts.iter_mut().find(|a| a.email.eq_ignore_ascii_case(&email)) {
                            if !name.is_empty() && existing.name != name { existing.name = name.clone(); changed = true; }
                            if !avatar.is_empty() && existing.avatar_url != avatar && !existing.avatar_url.starts_with("http://stryx.localhost/user-avatar/") {
                                existing.avatar_url = avatar.clone();
                                changed = true;
                            }
                            if existing.auth_index != auth_index { existing.auth_index = auth_index; changed = true; }
                        } else {
                            app.store.settings.google_accounts.push(state::GoogleAccountInfo {
                                name: if name.is_empty() { email.clone() } else { name.clone() },
                                email: email.clone(),
                                avatar_url: avatar.clone(),
                                auth_index,
                            });
                            changed = true;
                        }
                    } else if !avatar.is_empty()
                        && app.store.settings.account_avatar_url.as_deref() != Some(avatar.as_str())
                        && !app.store.settings.account_avatar_url.as_deref().unwrap_or("").starts_with("http://stryx.localhost/user-avatar/")
                    {
                        app.store.settings.account_avatar_url = Some(avatar.clone());
                        changed = true;
                    }
                    if idx == 0 {
                        if app.store.settings.account_provider.is_none() {
                            app.store.settings.account_provider = Some("google".into());
                            changed = true;
                        }
                        if !email.is_empty() && app.store.settings.account_email.as_deref() != Some(email.as_str()) {
                            app.store.settings.account_email = Some(email);
                            changed = true;
                        }
                        if !name.is_empty() && app.store.settings.account_name.as_deref() != Some(name.as_str()) {
                            app.store.settings.account_name = Some(name);
                            changed = true;
                        }
                        if !avatar.is_empty()
                            && app.store.settings.account_avatar_url.as_deref() != Some(avatar.as_str())
                            && !app.store.settings.account_avatar_url.as_deref().unwrap_or("").starts_with("http://stryx.localhost/user-avatar/")
                        {
                            app.store.settings.account_avatar_url = Some(avatar);
                            changed = true;
                        }
                    }
                }
                for (em, u) in to_cache {
                    app.cache_google_avatar_async(em, u);
                }
                if changed {
                    app.store.save_settings();
                    app.push_chrome_state();
                    app.push_panel_state();
                    app.broadcast_internal_state(false);
                }
            }
        }
        "add_google_account" => {
            app.close_panel();
            app.create_tab("https://accounts.google.com/AddSession?continue=https://myaccount.google.com/".into(), false, true);
        }
        "refresh_google_accounts" => {
            if !app.probe_google_accounts_in_tabs() {
                app.close_panel();
                app.create_tab("https://myaccount.google.com/".into(), false, true);
            }
        }
        "open_newtab_context_menu" => {
            let x = val.get("x").and_then(|v| v.as_f64()).unwrap_or(300.0);
            let y = val.get("y").and_then(|v| v.as_f64()).unwrap_or(200.0);
            let (in_l, in_t, _, _) = app.content_insets();
            app.open_context_menu(x + in_l, y + in_t, None, false, None, true);
        }
        "reorder_tab" => {
            if let (Some(from_id), Some(to_id)) = (
                val.get("fromId").and_then(|v| v.as_u64()),
                val.get("toId").and_then(|v| v.as_u64()),
            ) {
                app.reorder_tab(from_id, to_id);
            }
        }
        "reorder_tab_at" => {
            if let (Some(from_id), Some(target_id)) = (
                val.get("fromId").and_then(|v| v.as_u64()),
                val.get("targetId").and_then(|v| v.as_u64()),
            ) {
                let after = val.get("after").and_then(|v| v.as_bool()).unwrap_or(false);
                app.reorder_tab_at(from_id, target_id, after);
            }
        }
        "detach_or_merge_tab" => {
            let Some(tab_id) = val.get("tabId").and_then(|v| v.as_u64()) else {
                return;
            };
            let Some(tab_snap) = app
                .tabs
                .iter()
                .find(|t| t.id == tab_id)
                .map(|t| (t.url.clone(), t.title.clone(), t.incognito, t.pinned))
            else {
                return;
            };
            let (url, title, incognito, pinned) = tab_snap;
            let (cursor_x, cursor_y) = get_cursor_screen_pos(
                val.get("screenX").and_then(|v| v.as_i64()).unwrap_or(200) as i32,
                val.get("screenY").and_then(|v| v.as_i64()).unwrap_or(200) as i32,
            );
            // 1. Try merging into another live STRYX window under the cursor (tab bar top 120px or left 260px)
            if try_attach_tab_to_window_at(
                &app.store.data_dir,
                cursor_x,
                cursor_y,
                &url,
                &title,
                incognito,
                pinned,
            ) {
                let emptied = app.remove_transferred_tab(tab_id);
                if emptied {
                    app.flush_dirty_state(true);
                    app.cleanup_incognito();
                    if !is_secondary_window {
                        tray::remove_system_tray();
                    }
                    if let Some(lp) = lock_path {
                        let _ = std::fs::remove_file(lp);
                    }
                    if let Some(wp) = win_reg_path {
                        let _ = std::fs::remove_file(wp);
                    }
                    *control_flow = ControlFlow::Exit;
                }
                return;
            }
            // 2. Otherwise tear off into a new STRYX window at the drop coordinates!
            if app.tabs.len() <= 1 {
                app.window.set_outer_position(PhysicalPosition::new(cursor_x - 160, (cursor_y - 24).max(0)));
                return;
            }
            if let Ok(exe) = std::env::current_exe() {
                let mut cmd = std::process::Command::new(exe);
                cmd.arg("--new-window");
                cmd.arg(format!("--win-pos={},{}", (cursor_x - 160).max(-8), (cursor_y - 22).max(0)));
                if incognito {
                    cmd.arg("--incognito");
                }
                if !url.is_empty() {
                    cmd.arg(&url);
                }
                if cmd.spawn().is_ok() {
                    let _ = app.remove_transferred_tab(tab_id);
                }
            }
        }
        "open_dropped_item" => {
            let kind = val.get("kind").and_then(|v| v.as_str()).unwrap_or("text");
            let value = val.get("value").and_then(|v| v.as_str()).unwrap_or("").trim();
            if !value.is_empty() {
                let target = if kind == "image" && (value.starts_with("http://") || value.starts_with("https://")) {
                    let enc = url::form_urlencoded::byte_serialize(value.as_bytes()).collect::<String>();
                    format!("https://lens.google.com/uploadbyurl?url={enc}")
                } else {
                    protocol::resolve_omnibox_input(value, &app.store.settings)
                };
                app.create_tab(target, false, true);
            }
        }
        "media_fft" => {
            let bass = val.get("bass").and_then(|v| v.as_f64()).unwrap_or(0.0).clamp(0.0, 1.0);
            let mid = val.get("mid").and_then(|v| v.as_f64()).unwrap_or(0.0).clamp(0.0, 1.0);
            let high = val.get("high").and_then(|v| v.as_f64()).unwrap_or(0.0).clamp(0.0, 1.0);
            let js = format!("window.__stryxAudioBands && window.__stryxAudioBands({bass:.3}, {mid:.3}, {high:.3});");
            for tab in &app.tabs {
                if tab.id == app.active_tab_id && tab.url.starts_with(protocol::INTERNAL_ORIGIN) && !tab.url.contains("/settings") {
                    if let Some(wv) = &tab.webview {
                        let _ = wv.evaluate_script(&js);
                    }
                }
            }
        }
        "media_state" => {
            let tab_id = val.get("tabId").and_then(|v| v.as_u64()).unwrap_or(0);
            if tab_id > 0 {
                let session = MediaSession {
                    tab_id,
                    active: val.get("active").and_then(|v| v.as_bool()).unwrap_or(false),
                    playing: val.get("playing").and_then(|v| v.as_bool()).unwrap_or(false),
                    title: val.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    artist: val.get("artist").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    artwork: val.get("artwork").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    site_name: val.get("siteName").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    site_icon: val.get("siteIcon").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    volume: val.get("volume").and_then(|v| v.as_f64()).unwrap_or(1.0),
                    muted: val.get("muted").and_then(|v| v.as_bool()).unwrap_or(false),
                };
                app.update_media_state(session);
            }
        }
        "media_bubble_ready" => {
            app.broadcast_media_state();
        }
        "media_control" => {
            let action = val.get("action").and_then(|v| v.as_str()).unwrap_or("play_pause");
            let volume = val.get("volume").and_then(|v| v.as_f64());
            let tab_id = val.get("tabId").and_then(|v| v.as_u64());
            let source_key = val.get("sourceKey").and_then(|v| v.as_str());
            app.control_media(action, volume, tab_id, source_key);
        }
        "media_select_source" => {
            let delta = val.get("delta").and_then(|v| v.as_i64()).unwrap_or(1) as i32;
            app.cycle_media_source(delta);
        }
        "restore_main_window" => {
            let source_key = val.get("sourceKey").and_then(|v| v.as_str());
            app.restore_media_owner(source_key);
        }
        "dismiss_media_bubble" => {
            app.media_bubble_dismissed = true;
            app.media_bubble_eq_open = false;
            app.media_bubble_compact = false;
            app.sync_media_bubble_visibility();
        }
        "toggle_bubble_eq" => {
            let open = val.get("open").and_then(|v| v.as_bool()).unwrap_or(!app.media_bubble_eq_open);
            app.media_bubble_eq_open = open;
            if open {
                app.media_bubble_compact = false;
            }
            app.animate_media_bubble();
        }
        "toggle_bubble_compact" => {
            let compact = val.get("compact").and_then(|v| v.as_bool()).unwrap_or(!app.media_bubble_compact);
            app.media_bubble_compact = compact;
            if compact {
                app.media_bubble_eq_open = false;
            }
            app.animate_media_bubble();
        }
        "install_current_site_as_app" => {
            app.close_panel();
            app.install_current_site_as_app();
        }
        "install_web_app_url" => {
            let name = val.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let url = val.get("url").and_then(|v| v.as_str()).unwrap_or("");
            app.install_web_app_url(name, url);
        }
        "launch_web_app" => {
            if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                app.launch_web_app_by_id(id);
            }
        }
        "uninstall_web_app" => {
            if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                app.uninstall_web_app_by_id(id);
            }
        }
        "translate_page_batch" => {
            let tab_id = val.get("tabId").and_then(|v| v.as_u64()).unwrap_or(app.active_tab_id);
            let batch_id = val.get("batchId").and_then(|v| v.as_u64()).unwrap_or(0);
            let target_lang = val
                .get("targetLang")
                .and_then(|v| v.as_str())
                .unwrap_or(&app.store.settings.translate_target_lang)
                .to_string();
            let texts: Vec<String> = val
                .get("texts")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect())
                .unwrap_or_default();
            if !texts.is_empty() {
                let p = app.proxy.clone();
                std::thread::spawn(move || {
                    match translator::translate_batch(&target_lang, &texts) {
                        Ok(translated) => {
                            let _ = p.send_event(UserEvent::TranslationReady {
                                tab_id,
                                batch_id,
                                ok: true,
                                translated,
                                error: None,
                            });
                        }
                        Err(err) => {
                            let _ = p.send_event(UserEvent::TranslationReady {
                                tab_id,
                                batch_id,
                                ok: false,
                                translated: texts,
                                error: Some(err),
                            });
                        }
                    }
                });
            }
        }
        "trigger_translate_page" => {
            app.close_panel();
            let lang = val
                .get("targetLang")
                .and_then(|v| v.as_str())
                .unwrap_or(&app.store.settings.translate_target_lang)
                .to_string();
            let lang_js = serde_json::to_string(&lang).unwrap_or_else(|_| "\"fr\"".into());
            if let Some(wv) = app.active_webview() {
                let _ = wv.evaluate_script(&format!(
                    "window.__stryxTranslatePage && window.__stryxTranslatePage({lang_js});"
                ));
            }
        }
        "open_find_in_page" => {
            app.close_panel();
            if let Some(wv) = app.active_webview() {
                let _ = wv.evaluate_script("window.__stryxOpenFind && window.__stryxOpenFind();");
            }
        }
        "toggle_pip" => {
            app.close_panel();
            if let Some(wv) = app.active_webview() {
                let _ = wv.evaluate_script("window.__stryxTogglePiP && window.__stryxTogglePiP();");
            }
        }
        "capture_screenshot" => {
            app.close_panel();
            app.capture_active_screenshot();
        }
        "reset_settings" => {
            app.reset_settings();
        }
        "toggle_bookmarks_bar" => {
            let next = match app.store.settings.bookmarks_bar_mode.as_str() {
                "never" => "always",
                _ => "never",
            };
            app.store.settings.bookmarks_bar_mode = next.into();
            app.store.settings.show_bookmarks_bar = next != "never";
            app.store.save_settings();
            app.layout();
            app.push_chrome_state();
            app.broadcast_internal_state(false);
        }
        "toggle_vertical_tabs" => {
            app.store.settings.vertical_tabs = !app.store.settings.vertical_tabs;
            app.store.save_settings();
            app.layout();
            app.push_chrome_state();
            app.broadcast_internal_state(false);
        }
        "toggle_vertical_tabs_collapse" => {
            app.store.settings.vertical_tabs_collapsed = !app.store.settings.vertical_tabs_collapsed;
            app.store.save_settings();
            app.layout();
            app.push_chrome_state();
            app.broadcast_internal_state(false);
        }
        "toggle_sidebar_dock" => {
            app.store.settings.sidebar_dock_enabled = !app.store.settings.sidebar_dock_enabled;
            app.store.save_settings();
            app.layout();
            app.push_chrome_state();
            app.broadcast_internal_state(false);
        }
        "close_panel" => {
            app.close_panel();
        }
        "update_settings" => {
            if let Some(patch) = val.get("patch") {
                let prev_channel = app.store.settings.update_channel.clone();
                let prev_dark = app.store.settings.universal_dark_mode;
                let prev_search = app.store.settings.stryx_google_style;
                let prev_ui_theme = app.store.settings.ui_theme.clone();
                app.store.settings.apply_patch(patch);
                app.store.save_settings();
                app.adblock.update(
                    &app.store.settings.tracker_level,
                    app.store.settings.adblock_whitelist.clone(),
                );
                if app.store.settings.ui_theme != prev_ui_theme {
                    let res = state::resolve_ui_theme(&app.store.settings.ui_theme);
                    let (_, bgr, dark_dwm) = state::ui_theme_palette_rgb(res);
                    apply_win11_frame_color(&app.window, bgr, dark_dwm);
                    apply_win11_popup_style(&app.side_panel_win, bgr, dark_dwm);
                    apply_win11_popup_style(&app.ext_popup_win, bgr, dark_dwm);
                    apply_bubble_window_style(&app.media_bubble_win, bgr, dark_dwm);
                    app.apply_preferred_color_scheme_all();
                    app.broadcast_media_state();
                }
                if app.store.settings.universal_dark_mode != prev_dark
                    || app.store.settings.stryx_google_style != prev_search
                {
                    app.apply_preferred_color_scheme_all();
                }
                app.apply_engine_settings_all();
                app.vertical_rail_hovered = false;
                app.last_bm_visible = app.is_bookmarks_bar_visible();
                app.layout();
                app.push_chrome_state();
                app.broadcast_internal_state(false);
                app.sync_web_tab_config(None);
                app.push_panel_state();
                if app.store.settings.update_channel != prev_channel {
                    tabs::run_updater_check(app.proxy.clone(), app.store.settings.update_channel.clone());
                }
            }
        }
        "toggle_adblock_whitelist" => {
            if let Some(domain) = val.get("domain").and_then(|v| v.as_str()) {
                let d = domain.to_lowercase();
                if let Some(idx) = app
                    .store
                    .settings
                    .adblock_whitelist
                    .iter()
                    .position(|x| x.eq_ignore_ascii_case(&d))
                {
                    app.store.settings.adblock_whitelist.remove(idx);
                } else {
                    app.store.settings.adblock_whitelist.push(d);
                }
                app.store.save_settings();
                app.adblock.update(
                    &app.store.settings.tracker_level,
                    app.store.settings.adblock_whitelist.clone(),
                );
                app.broadcast_internal_state(false);
                app.push_panel_state();
            }
        }
        "toggle_dark_whitelist" => {
            if let Some(domain) = val.get("domain").and_then(|v| v.as_str()) {
                let d = domain.to_lowercase();
                if let Some(idx) = app
                    .store
                    .settings
                    .dark_mode_whitelist
                    .iter()
                    .position(|x| x.eq_ignore_ascii_case(&d))
                {
                    app.store.settings.dark_mode_whitelist.remove(idx);
                } else {
                    app.store.settings.dark_mode_whitelist.push(d);
                }
                app.store.save_settings();
                app.sync_web_tab_config(None);
                app.broadcast_internal_state(false);
                app.push_panel_state();
            }
        }
        "set_site_permission" => {
            if let (Some(domain), Some(perm), Some(state_val)) = (
                val.get("domain").and_then(|v| v.as_str()),
                val.get("perm").and_then(|v| v.as_str()),
                val.get("value").and_then(|v| v.as_str()),
            ) {
                let entry = app
                    .store
                    .settings
                    .site_permissions
                    .entry(domain.to_lowercase())
                    .or_default();
                let v = match state_val {
                    "allow" => "allow",
                    "deny" => "deny",
                    _ => "ask",
                }
                .to_string();
                match perm {
                    "camera" => entry.camera = v,
                    "mic" => entry.mic = v,
                    "location" => entry.location = v,
                    "notifications" => entry.notifications = v,
                    "clipboard" => entry.clipboard = v,
                    _ => {}
                }
                app.store.save_settings();
                app.sync_permissions_shared();
                app.push_panel_state();
                app.broadcast_internal_state(false);
            }
        }
        "clear_site_data" => {
            app.clear_browsing_data(false, true, true, false, false);
        }
        "account_signin" => {
            let provider = val.get("provider").and_then(|v| v.as_str()).unwrap_or("google");
            app.store.settings.account_provider = Some(provider.to_string());
            app.store.save_settings();
            let url = if provider == "outlook" {
                "https://login.live.com/"
            } else {
                "https://accounts.google.com/ServiceLogin?continue=https://myaccount.google.com/"
            };
            app.close_panel();
            app.create_tab(url.into(), false, true);
            app.broadcast_internal_state(false);
        }
        "account_signout" => {
            app.store.settings.account_provider = None;
            app.store.settings.account_email = None;
            app.store.settings.account_name = None;
            app.store.settings.account_avatar_url = None;
            app.store.settings.google_accounts.clear();
            app.store.save_settings();
            app.push_chrome_state();
            app.push_panel_state();
            app.broadcast_internal_state(false);
        }
        "export_sync_bundle" => {
            app.export_sync_bundle_dialog();
        }
        "import_sync_bundle" => {
            app.import_sync_bundle_dialog();
        }
        "pick_sync_folder" => {
            app.pick_sync_folder();
        }
        "sync_now" => {
            app.sync_with_folder();
        }
        "import_browser" => {
            if let Some(browser_id) = val.get("browserId").and_then(|v| v.as_str()) {
                let want_bm = val.get("bookmarks").and_then(|v| v.as_bool()).unwrap_or(true);
                let want_hist = val.get("history").and_then(|v| v.as_bool()).unwrap_or(true);
                app.run_browser_import(browser_id, want_bm, want_hist);
            }
        }
        "install_extension_folder" => {
            app.install_extension_folder();
        }
        "install_detected_extension" => {
            if let Some(path) = val.get("path").and_then(|v| v.as_str()) {
                app.add_browser_extension_from_path(&PathBuf::from(path));
            }
        }
        "toggle_extension" => {
            if let (Some(id), Some(enabled)) = (
                val.get("id").and_then(|v| v.as_str()),
                val.get("enabled").and_then(|v| v.as_bool()),
            ) {
                app.toggle_extension(id, enabled);
            }
        }
        "remove_extension" => {
            if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                app.remove_extension(id);
            }
        }
        "pick_custom_wallpaper" => {
            app.pick_custom_wallpaper();
        }
        "pick_custom_closed" => {
            app.pick_custom_closed_wallpaper();
        }
        "clear_custom_wallpaper" => {
            app.clear_custom_wallpaper();
        }
        "import_theme_folder" => {
            app.import_theme_folder();
        }
        "delete_user_theme" => {
            if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                app.delete_user_theme(id);
            }
        }
        "pick_custom_sound" => {
            app.pick_custom_sound();
        }
        "delete_user_sound" => {
            if let Some(filename) = val.get("filename").and_then(|v| v.as_str()) {
                app.delete_user_sound(filename);
            }
        }
        "sleep_inactive_tabs" => {
            app.sleep_inactive_tabs(true);
        }
        "unload_inactive_tabs" => {
            app.unload_inactive_tabs();
        }
        "request_perf" => {
            app.trigger_background_perf();
        }
        "clear_browsing_data" => {
            let h = val.get("history").and_then(|v| v.as_bool()).unwrap_or(false);
            let c = val.get("cookies").and_then(|v| v.as_bool()).unwrap_or(false);
            let ca = val.get("cache").and_then(|v| v.as_bool()).unwrap_or(false);
            let af = val.get("autofill").and_then(|v| v.as_bool()).unwrap_or(false);
            let pw = val.get("passwords").and_then(|v| v.as_bool()).unwrap_or(false);
            app.clear_browsing_data(h, c, ca, af, pw);
        }
        "zoom_in" => {
            app.adjust_active_zoom(Some(0.1));
        }
        "zoom_out" => {
            app.adjust_active_zoom(Some(-0.1));
        }
        "zoom_reset" => {
            app.adjust_active_zoom(None);
        }
        "toggle_mute_tab" => {
            let id = val.get("tabId").and_then(|v| v.as_u64()).unwrap_or(app.active_tab_id);
            app.toggle_mute_tab(id);
        }
        "pick_download_folder" => {
            app.pick_download_folder();
        }
        "open_extension_popup" => {
            let ext_id = val.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let page = val.get("page").and_then(|v| v.as_str()).unwrap_or("");
            let anchor_x = val.get("anchorX").and_then(|v| v.as_f64());
            app.open_extension_popup_win(ext_id, page, anchor_x);
        }
        "save_notes" => {
            if let Some(txt) = val.get("text").and_then(|v| v.as_str()) {
                app.store.settings.notes = txt.to_string();
                app.store.save_settings();
            }
        }
        "add_reading_item" => {
            app.add_active_to_reading_list();
        }
        "toggle_reading_read" => {
            if let Some(u) = val.get("url").and_then(|v| v.as_str()) {
                if let Some(it) = app.store.reading_list.iter_mut().find(|r| r.url == u) {
                    it.read = !it.read;
                    app.store.save_reading_list();
                    app.push_panel_state();
                }
            }
        }
        "remove_reading_item" => {
            if let Some(u) = val.get("url").and_then(|v| v.as_str()) {
                app.store.reading_list.retain(|r| r.url != u);
                app.store.save_reading_list();
                app.push_panel_state();
            }
        }
        "toggle_pin_tab" => {
            if let Some(id) = val.get("tabId").and_then(|v| v.as_u64()) {
                app.toggle_pin_tab(id);
            }
        }
        "create_tab_group" => {
            let name = val.get("name").and_then(|v| v.as_str()).unwrap_or("Groupe");
            let color = val.get("color").and_then(|v| v.as_str()).unwrap_or("#7aa2ff");
            let tab_id = val.get("tabId").and_then(|v| v.as_u64());
            app.create_tab_group(name, color, tab_id);
        }
        "assign_tab_group" => {
            if let Some(tab_id) = val.get("tabId").and_then(|v| v.as_u64()) {
                let gid = val.get("groupId").and_then(|v| v.as_str());
                app.assign_tab_group(tab_id, gid);
            }
        }
        "open_command_palette" => {
            app.open_command_palette();
        }
        "relaunch_onboarding" => {
            app.close_panel();
            app.store.settings.onboarding_completed = false;
            app.store.save_settings();
            app.new_or_focus_internal("stryx://newtab");
            app.broadcast_internal_state(false);
        }
        "clear_history" => {
            app.store.history.clear();
            app.store.save_history();
            app.push_panel_state();
            app.broadcast_internal_state(false);
        }
        "remove_history_entry" => {
            if let Some(u) = val.get("url").and_then(|v| v.as_str()) {
                app.store.history.retain(|h| h.url != u);
                app.store.save_history();
                app.push_panel_state();
                app.broadcast_internal_state(false);
            }
        }
        "clear_closed_history" => {
            app.store.closed_history.clear();
            app.store.save_closed_history();
            jumplist::update_jump_list(&app.store.closed_history);
            app.push_panel_state();
            app.broadcast_internal_state(false);
        }
        "resize_popover" => {
            if let Some(h) = val.get("height").and_then(|v| v.as_f64()) {
                let reveal = val.get("reveal").and_then(|v| v.as_bool()).unwrap_or(false);
                let seq = val.get("seq").and_then(|v| v.as_u64());
                app.resize_popover(h, reveal, seq);
            }
        }
        "query_suggestions" => {
            let source = val.get("source").and_then(|v| v.as_str()).unwrap_or("omnibox");
            let query = val.get("query").and_then(|v| v.as_str()).unwrap_or("");
            let seq = val.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
            let rect = val.get("rect").and_then(|r| {
                Some((
                    r.get("x")?.as_f64()?,
                    r.get("y")?.as_f64()?,
                    r.get("w")?.as_f64()?,
                ))
            });
            app.handle_query_suggestions(source, query, seq, rect);
        }
        "suggest_select" => {
            let idx = val.get("index").and_then(|v| v.as_u64()).map(|n| n as usize);
            app.set_omnibox_suggest_selected(idx);
        }
        "close_omnibox_suggest" => {
            if app.panel_mode.as_deref() == Some("omnibox_suggest") {
                app.close_panel();
            }
        }
        "pick_template_file" => {
            if let Some(slot) = val.get("slot").and_then(|v| v.as_str()) {
                app.pick_template_file(slot);
            }
        }
        "create_custom_theme_pack" => {
            app.create_template_pack_from_payload(&val);
        }
        "bulk_import_extensions" => {
            if let Some(arr) = val.get("paths").and_then(|v| v.as_array()) {
                let paths: Vec<String> = arr.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect();
                app.bulk_import_detected_extensions(&paths);
            }
        }
        "export_bookmarks_html" => {
            app.export_bookmarks_html_dialog();
        }
        "export_history_json" => {
            app.export_history_json_dialog();
        }
        "clear_downloads" => {
            app.store.downloads.clear();
            app.store.save_downloads();
            app.push_panel_state();
        }
        "preview_home_animation" => {
            app.new_or_focus_internal("stryx://newtab");
            app.broadcast_internal_state(true);
        }
        "check_updates" => {
            tabs::run_updater_check(app.proxy.clone(), app.store.settings.update_channel.clone());
        }
        "download_update" => {
            if let UpdaterState::Available {
                version,
                download_url,
                asset_name,
                ..
            } = app.updater_state.clone()
            {
                tabs::run_updater_download(app.proxy.clone(), download_url, asset_name, version);
            }
        }
        "install_update" | "restart_to_update" => {
            if let UpdaterState::Ready { installer_path, .. } = app.updater_state.clone() {
                if updater::launch_update_installer(&PathBuf::from(installer_path)).is_ok() {
                    app.persist_session();
                    *control_flow = ControlFlow::Exit;
                }
            } else {
                app.new_or_focus_internal("stryx://updates");
            }
        }
        "open_default_browser_settings" => {
            if let Ok(exe) = std::env::current_exe() {
                register_browser_associations_hkcu(&exe);
            }
            use std::os::windows::process::CommandExt;
            let _ = std::process::Command::new("cmd")
                .args(["/C", "start", "ms-settings:defaultapps"])
                .creation_flags(0x0800_0000)
                .spawn();
        }
        "open_install_folder" => {
            let _ = std::process::Command::new("explorer")
                .arg(&app.store.data_dir)
                .spawn();
        }
        "open_downloads_folder" => {
            if let Ok(profile) = std::env::var("USERPROFILE") {
                let dl = PathBuf::from(profile).join("Downloads");
                let _ = std::process::Command::new("explorer").arg(dl).spawn();
            }
        }
        "open_path" => {
            if let Some(p) = val.get("path").and_then(|v| v.as_str()) {
                let _ = std::process::Command::new("explorer")
                    .args(["/select,", p])
                    .spawn();
            }
        }
        "window_minimize" => {
            app.window.set_minimized(true);
            app.sync_media_bubble_visibility();
        }
        "window_maximize" => app.window.set_maximized(!app.window.is_maximized()),
        "show_tab_preview" => {
            if let Some(id) = val.get("tabId").and_then(|v| v.as_u64()) {
                let ax = val.get("anchorX").and_then(|v| v.as_f64()).unwrap_or(140.0);
                app.show_tab_preview(id, ax);
            }
        }
        "hide_tab_preview" => {
            app.hide_tab_preview();
        }
        "stryx_search_query" => {
            let req_id = val.get("reqId").and_then(|v| v.as_u64()).unwrap_or(0);
            let query = val.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let tab = val.get("tab").and_then(|v| v.as_str()).unwrap_or("web").to_string();
            let lang = app.store.settings.language.clone();
            let proxy = app.proxy.clone();
            std::thread::spawn(move || {
                let res = search::search_query(&query, &tab, &lang);
                let data = serde_json::to_value(res).unwrap_or_else(|_| json!({}));
                let _ = proxy.send_event(UserEvent::SearchResults { req_id, data });
            });
        }
        "support_check_config" => {
            let proxy = app.proxy.clone();
            std::thread::spawn(move || {
                let res = support::check_hub_config();
                let _ = proxy.send_event(UserEvent::SupportResponse(json!({ "action": "config", "data": res })));
            });
        }
        "support_chat" => {
            let msg = val.get("message").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let history = val.get("history").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            let proxy = app.proxy.clone();
            std::thread::spawn(move || {
                let res = support::chat_with_eva(&msg, history);
                let _ = proxy.send_event(UserEvent::SupportResponse(json!({
                    "action": "chat",
                    "data": res
                })));
            });
        }
        "support_ticket_create" => {
            let name = val.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let email = val.get("email").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let subject = val.get("subject").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let message = val.get("message").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let transcript = val.get("evaTranscript").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            let proxy = app.proxy.clone();
            std::thread::spawn(move || {
                let res = support::create_ticket(&name, &email, &subject, &message, transcript, state::APP_VERSION);
                let _ = proxy.send_event(UserEvent::SupportResponse(json!({
                    "action": "ticket_create",
                    "data": res
                })));
            });
        }
        "support_ticket_get" => {
            let id = val.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let token = val.get("token").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let proxy = app.proxy.clone();
            std::thread::spawn(move || {
                let res = support::get_ticket(&id, &token);
                let _ = proxy.send_event(UserEvent::SupportResponse(json!({
                    "action": "ticket_get",
                    "data": res
                })));
            });
        }
        "support_ticket_reply" => {
            let id = val.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let token = val.get("token").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let message = val.get("message").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let proxy = app.proxy.clone();
            std::thread::spawn(move || {
                let res = support::reply_ticket(&id, &token, &message);
                let _ = proxy.send_event(UserEvent::SupportResponse(json!({
                    "action": "ticket_reply",
                    "data": res
                })));
            });
        }
        "telemetry_report_error" => {
            let err_type = val.get("errorType").and_then(|v| v.as_str()).unwrap_or("UserReport").to_string();
            let message = val.get("message").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let stack = val.get("stackTrace").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let proxy = app.proxy.clone();
            std::thread::spawn(move || {
                let res = support::report_error(&err_type, &message, &stack, state::APP_VERSION);
                let _ = proxy.send_event(UserEvent::SupportResponse(json!({
                    "action": "error_report",
                    "data": res
                })));
            });
        }
        "window_close" => {
            if app.store.settings.run_in_background && !is_secondary_window {
                app.flush_dirty_state(true);
                app.close_panel();
                app.close_ext_popup();
                app.window.set_visible(false);
                app.on_window_hidden_or_minimized();
                app.sync_media_bubble_visibility();
                app.sync_audio_viz_active();
            } else {
                app.flush_dirty_state(true);
                app.persist_session();
                app.cleanup_incognito();
                if !is_secondary_window {
                    tray::remove_system_tray();
                }
                if let Some(lp) = lock_path {
                    let _ = std::fs::remove_file(lp);
                }
                if let Some(wp) = win_reg_path {
                    let _ = std::fs::remove_file(wp);
                }
                *control_flow = ControlFlow::Exit;
            }
        }
        "window_drag" => {
            let _ = app.window.drag_window();
        }
        "window_resize" => {
            if let Some(dir_str) = val.get("direction").and_then(|v| v.as_str()) {
                let dir = match dir_str {
                    "North" => Some(ResizeDirection::North),
                    "South" => Some(ResizeDirection::South),
                    "East" => Some(ResizeDirection::East),
                    "West" => Some(ResizeDirection::West),
                    "NorthEast" => Some(ResizeDirection::NorthEast),
                    "NorthWest" => Some(ResizeDirection::NorthWest),
                    "SouthEast" => Some(ResizeDirection::SouthEast),
                    "SouthWest" => Some(ResizeDirection::SouthWest),
                    _ => None,
                };
                if let Some(d) = dir {
                    let _ = app.window.drag_resize_window(d);
                }
            }
        }
        _ => {}
    }
}

fn load_window_icon() -> Option<Icon> {
    const RGBA: &[u8] = include_bytes!("../assets/icon_64.rgba");
    Icon::from_rgba(RGBA.to_vec(), 64, 64).ok()
}

fn apply_win11_frame_color(window: &tao::window::Window, bgr_color: u32, is_dark: bool) {
    use tao::platform::windows::WindowExtWindows;
    let hwnd = HWND(window.hwnd() as *mut std::ffi::c_void);
    let round = DWMWCP_ROUND;
    let dark: i32 = if is_dark { 1 } else { 0 };
    unsafe {
        let brush = CreateSolidBrush(COLORREF(bgr_color));
        let _ = SetClassLongPtrW(hwnd, GCLP_HBRBACKGROUND, brush.0 as isize);
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const _ as *const _,
            std::mem::size_of::<i32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &round as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
    }
}

fn apply_win11_popup_style(window: &tao::window::Window, bgr_color: u32, is_dark: bool) {
    use tao::platform::windows::WindowExtWindows;
    apply_win11_frame_color(window, bgr_color, is_dark);
    let hwnd = HWND(window.hwnd() as *mut std::ffi::c_void);
    let border_bgr: u32 = if is_dark { 0x0046_3d3a } else { 0x00d6_cdc9 };
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &border_bgr as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        let _ = SetWindowRgn(hwnd, None, true);
    }
}

fn apply_bubble_window_style(window: &tao::window::Window, bgr_color: u32, is_dark: bool) {
    use tao::platform::windows::WindowExtWindows;
    apply_win11_popup_style(window, bgr_color, is_dark);
    let hwnd = HWND(window.hwnd() as *mut std::ffi::c_void);
    unsafe {
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
        let _ = SetWindowLongW(hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED.0 as i32);
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 238, LWA_ALPHA);
    }
}

fn apply_ico_file_to_window(window: &tao::window::Window, ico_path: &Path) {
    use tao::platform::windows::WindowExtWindows;
    if !ico_path.is_file() {
        return;
    }
    let hwnd = HWND(window.hwnd() as *mut std::ffi::c_void);
    let hpath = windows::core::HSTRING::from(ico_path.to_string_lossy().as_ref());
    unsafe {
        if let Ok(hico) = LoadImageW(
            None,
            &hpath,
            IMAGE_ICON,
            0,
            0,
            LR_LOADFROMFILE | LR_DEFAULTSIZE,
        ) {
            if !hico.0.is_null() {
                let _ = SendMessageW(hwnd, WM_SETICON, Some(windows::Win32::Foundation::WPARAM(ICON_BIG as usize)), Some(windows::Win32::Foundation::LPARAM(hico.0 as isize)));
                let _ = SendMessageW(hwnd, WM_SETICON, Some(windows::Win32::Foundation::WPARAM(ICON_SMALL as usize)), Some(windows::Win32::Foundation::LPARAM(hico.0 as isize)));
            }
        }
    }
}

fn register_browser_associations_hkcu(exe_path: &Path) {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let exe_str = exe_path.to_string_lossy().to_string();
    let cmd = format!("\"{exe_str}\" \"%1\"");

    if let Ok((key, _)) = hkcu.create_subkey(r"Software\Classes\stryx") {
        let _ = key.set_value("", &"URL:STRYX Protocol");
        let _ = key.set_value("URL Protocol", &"");
        if let Ok((ic, _)) = key.create_subkey("DefaultIcon") { let _ = ic.set_value("", &format!("{exe_str},0")); }
        if let Ok((sc, _)) = key.create_subkey(r"shell\open\command") { let _ = sc.set_value("", &cmd); }
    }
    if let Ok((key, _)) = hkcu.create_subkey(r"Software\Classes\STRYXHTML") {
        let _ = key.set_value("", &"STRYX Web Document");
        if let Ok((ic, _)) = key.create_subkey("DefaultIcon") { let _ = ic.set_value("", &format!("{exe_str},0")); }
        if let Ok((sc, _)) = key.create_subkey(r"shell\open\command") { let _ = sc.set_value("", &cmd); }
    }
    if let Ok((key, _)) = hkcu.create_subkey(r"Software\Classes\STRYXPDF") {
        let _ = key.set_value("", &"STRYX PDF Document");
        if let Ok((ic, _)) = key.create_subkey("DefaultIcon") { let _ = ic.set_value("", &format!("{exe_str},0")); }
        if let Ok((sc, _)) = key.create_subkey(r"shell\open\command") { let _ = sc.set_value("", &cmd); }
    }
    if let Ok((key, _)) = hkcu.create_subkey(r"Software\Classes\Applications\stryx.exe") {
        let _ = key.set_value("FriendlyAppName", &"STRYX Browser");
        if let Ok((ic, _)) = key.create_subkey("DefaultIcon") { let _ = ic.set_value("", &format!("{exe_str},0")); }
        if let Ok((sc, _)) = key.create_subkey(r"shell\open\command") { let _ = sc.set_value("", &cmd); }
        if let Ok((st, _)) = key.create_subkey("SupportedTypes") {
            for ext in [".htm", ".html", ".shtml", ".xht", ".xhtml", ".pdf", ".svg", ".webp", ".xml", ".mht", ".mhtml"] {
                let _ = st.set_value(ext, &"");
            }
        }
    }
    if let Ok((key, _)) = hkcu.create_subkey(r"Software\Clients\StartMenuInternet\STRYX") {
        let _ = key.set_value("", &"STRYX");
        if let Ok((ic, _)) = key.create_subkey("DefaultIcon") { let _ = ic.set_value("", &format!("{exe_str},0")); }
        if let Ok((sc, _)) = key.create_subkey(r"shell\open\command") { let _ = sc.set_value("", &format!("\"{exe_str}\"")); }
        if let Ok((cap, _)) = key.create_subkey("Capabilities") {
            let _ = cap.set_value("ApplicationName", &"STRYX");
            let _ = cap.set_value("ApplicationDescription", &"Navigateur Rust natif avec son propre ciel — Fait par Astral");
            let _ = cap.set_value("ApplicationIcon", &format!("{exe_str},0"));
            if let Ok((ua, _)) = cap.create_subkey("URLAssociations") {
                let _ = ua.set_value("http", &"STRYXHTML");
                let _ = ua.set_value("https", &"STRYXHTML");
                let _ = ua.set_value("stryx", &"STRYXHTML");
            }
            if let Ok((fa, _)) = cap.create_subkey("FileAssociations") {
                for ext in [".htm", ".html", ".shtml", ".xht", ".xhtml", ".svg", ".webp", ".xml", ".mht", ".mhtml"] {
                    let _ = fa.set_value(ext, &"STRYXHTML");
                }
                let _ = fa.set_value(".pdf", &"STRYXPDF");
            }
        }
    }
    if let Ok((reg_apps, _)) = hkcu.create_subkey(r"Software\RegisteredApplications") {
        let _ = reg_apps.set_value("STRYX", &r"Software\Clients\StartMenuInternet\STRYX\Capabilities");
    }
    unsafe {
        windows::Win32::UI::Shell::SHChangeNotify(
            windows::Win32::UI::Shell::SHCNE_ASSOCCHANGED,
            windows::Win32::UI::Shell::SHCNF_IDLIST,
            None,
            None,
        );
    }
}

fn read_clipboard_text() -> Option<String> {
    use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
    use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};
    const CF_UNICODETEXT: u32 = 13;
    unsafe {
        if OpenClipboard(None).is_err() {
            return None;
        }
        let result = (|| {
            let handle = GetClipboardData(CF_UNICODETEXT).ok()?;
            let hmem = windows::Win32::Foundation::HGLOBAL(handle.0);
            let ptr = GlobalLock(hmem) as *const u16;
            if ptr.is_null() {
                return None;
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 && len < 65536 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let text = String::from_utf16_lossy(slice);
            let _ = GlobalUnlock(hmem);
            Some(text)
        })();
        let _ = CloseClipboard();
        result
    }
}

fn write_clipboard_text(text: &str) {
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
    const CF_UNICODETEXT: u32 = 13;
    let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
    let bytes = wide.len() * std::mem::size_of::<u16>();
    unsafe {
        if OpenClipboard(None).is_err() {
            return;
        }
        let _ = EmptyClipboard();
        if let Ok(hmem) = GlobalAlloc(GMEM_MOVEABLE, bytes) {
            let dst = GlobalLock(hmem) as *mut u16;
            if !dst.is_null() {
                std::ptr::copy_nonoverlapping(wide.as_ptr(), dst, wide.len());
                let _ = GlobalUnlock(hmem);
                let _ = SetClipboardData(CF_UNICODETEXT, Some(windows::Win32::Foundation::HANDLE(hmem.0)));
            }
        }
        let _ = CloseClipboard();
    }
}

fn try_forward_to_running_instance(data_dir: &Path, urls: &[String], incognito: bool) -> bool {
    let lock_path = data_dir.join("instance.lock");
    let Ok(raw) = std::fs::read_to_string(&lock_path) else {
        return false;
    };
    let Some((port_str, token)) = raw.trim().split_once(':') else {
        return false;
    };
    let Ok(port) = port_str.parse::<u16>() else {
        return false;
    };
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(250)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let mut forwarded = urls.to_vec();
    if incognito {
        forwarded.push("__STRYX_INCOGNITO__".into());
    }
    if forwarded.is_empty() {
        forwarded.push("__STRYX_SHOW__".into());
    }
    let msg = json!({ "token": token, "urls": forwarded }).to_string();
    if writeln!(stream, "{msg}").is_err() {
        return false;
    }
    let mut ack = String::new();
    let mut reader = BufReader::new(stream);
    reader.read_line(&mut ack).is_ok() && ack.trim() == "OK"
}

fn get_cursor_screen_pos(fallback_x: i32, fallback_y: i32) -> (i32, i32) {
    let mut pt = POINT::default();
    if unsafe { GetCursorPos(&mut pt) }.is_ok() {
        (pt.x, pt.y)
    } else {
        (fallback_x, fallback_y)
    }
}

fn try_attach_tab_to_window_at(
    data_dir: &Path,
    cx: i32,
    cy: i32,
    url: &str,
    title: &str,
    incognito: bool,
    pinned: bool,
) -> bool {
    let win_dir = data_dir.join("windows");
    let Ok(entries) = std::fs::read_dir(&win_dir) else {
        return false;
    };
    let self_pid = std::process::id();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Ok(meta) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        let pid = meta.get("pid").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
        if pid == 0 || pid == self_pid {
            continue;
        }
        let hwnd_raw = meta.get("hwnd").and_then(|v| v.as_i64()).unwrap_or(0) as isize;
        let port = meta.get("port").and_then(|v| v.as_u64()).unwrap_or(0) as u16;
        let token = meta.get("token").and_then(|v| v.as_str()).unwrap_or("");
        if hwnd_raw == 0 || port == 0 || token.is_empty() {
            continue;
        }
        let hwnd = HWND(hwnd_raw as *mut std::ffi::c_void);
        if !unsafe { IsWindow(Some(hwnd)) }.as_bool() {
            let _ = std::fs::remove_file(&path);
            continue;
        }
        let mut rect = RECT::default();
        if unsafe { GetWindowRect(hwnd, &mut rect) }.is_err() {
            continue;
        }
        let in_window = cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom;
        let in_tab_zone = in_window && (cy <= rect.top + 120 || cx <= rect.left + 260);
        if !in_tab_zone {
            continue;
        }
        let payload = json!({
            "token": token,
            "type": "attach_tab",
            "url": url,
            "title": title,
            "incognito": incognito,
            "pinned": pinned
        });
        if let Ok(mut stream) = TcpStream::connect_timeout(
            &format!("127.0.0.1:{port}").parse().unwrap(),
            Duration::from_millis(280),
        ) {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
            let _ = writeln!(stream, "{}", payload);
            let mut reader = BufReader::new(stream);
            let mut ack = String::new();
            if reader.read_line(&mut ack).is_ok() && ack.trim() == "OK" {
                return true;
            }
        }
    }
    false
}

fn start_window_ipc_listener(
    data_dir: &Path,
    hwnd_val: isize,
    claim_primary_lock: bool,
    proxy: tao::event_loop::EventLoopProxy<UserEvent>,
) -> (Option<PathBuf>, Option<PathBuf>) {
    let Ok(listener) = TcpListener::bind("127.0.0.1:0") else {
        return (None, None);
    };
    let Ok(addr) = listener.local_addr() else {
        return (None, None);
    };
    let port = addr.port();
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(42);
    let pid = std::process::id();
    let token = format!("{:x}-{}", nonce, pid);

    let lock_path = if claim_primary_lock {
        let lp = data_dir.join("instance.lock");
        let _ = std::fs::write(&lp, format!("{port}:{token}"));
        Some(lp)
    } else {
        None
    };

    let win_dir = data_dir.join("windows");
    let _ = std::fs::create_dir_all(&win_dir);
    let win_reg_path = win_dir.join(format!("win-{pid}.json"));
    let meta = json!({
        "pid": pid,
        "hwnd": hwnd_val as i64,
        "port": port,
        "token": token
    });
    let _ = std::fs::write(&win_reg_path, meta.to_string());

    let expected = token;
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let mut reader = BufReader::new(stream.try_clone().unwrap_or(stream));
            let mut line = String::new();
            if reader.read_line(&mut line).is_ok() {
                if let Ok(val) = serde_json::from_str::<Value>(&line) {
                    if val.get("token").and_then(|v| v.as_str()) == Some(expected.as_str()) {
                        match val.get("type").and_then(|v| v.as_str()) {
                            Some("attach_tab") => {
                                let url = val.get("url").and_then(|v| v.as_str()).unwrap_or("stryx://newtab").to_string();
                                let title = val.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string();
                                let incognito = val.get("incognito").and_then(|v| v.as_bool()).unwrap_or(false);
                                let pinned = val.get("pinned").and_then(|v| v.as_bool()).unwrap_or(false);
                                let _ = proxy.send_event(UserEvent::AttachTab { url, title, incognito, pinned });
                            }
                            Some("external_media_state") => {
                                if let Some(src_val) = val.get("source") {
                                    if let Ok(src) = serde_json::from_value::<media_hub::ExternalMediaSource>(src_val.clone()) {
                                        let _ = proxy.send_event(UserEvent::ExternalMediaUpdate(src));
                                    }
                                }
                            }
                            Some("external_media_remove") => {
                                if let Some(id) = val.get("sourceId").and_then(|v| v.as_str()) {
                                    let _ = proxy.send_event(UserEvent::ExternalMediaRemove(id.to_string()));
                                }
                            }
                            _ => {
                                let urls: Vec<String> = val
                                    .get("urls")
                                    .and_then(|v| v.as_array())
                                    .map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect())
                                    .unwrap_or_default();
                                if !urls.is_empty() {
                                    let _ = proxy.send_event(UserEvent::OpenExternalArgs(urls));
                                }
                            }
                        }
                        let _ = writeln!(reader.get_mut(), "OK");
                    }
                }
            }
        }
    });
    (lock_path, Some(win_reg_path))
}


fn run_web_app_window(
    target_url: String,
    app_name: Option<String>,
    app_icon: Option<String>,
    store: state::AppStore,
) {
    use std::collections::HashMap;
    use std::sync::Arc;
    use windows::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SPI_GETWORKAREA};

    #[derive(Debug, Clone)]
    enum AppEv {
        Ipc(String),
        ContentIpc(String),
        BubbleIpc(String),
        RemoteCmd { action: String, volume: Option<f64> },
        HubPeerUpdate(media_hub::ExternalMediaSource),
        HubPeerRemove(String),
        HubHeartbeat,
        BubbleAnimStep { seq: u64, w: i32, h: i32 },
        TrayShow,
        TrayToggleMedia,
        TrayQuit,
    }

    struct HubCtx {
        main_lock: PathBuf,
        hub_lock: PathBuf,
        cb_port: u16,
        cb_token: String,
        bubble_enabled: bool,
        accent_color: String,
        ui_theme: &'static str,
        audio_eq: state::AudioEqSettings,
        settings_path: PathBuf,
        local_media: Option<media_hub::ExternalMediaSource>,
        hub_peers: HashMap<String, media_hub::ExternalMediaSource>,
        selected_key: Option<String>,
        owns_hub_lock: bool,
        bubble_visible: bool,
        bubble_dismissed: bool,
        bubble_eq_open: bool,
        bubble_compact: bool,
        bubble_anim_seq: u64,
        bubble_size: (i32, i32),
    }

    fn hub_entries(ctx: &HubCtx) -> Vec<media_hub::ExternalMediaSource> {
        let mut list: Vec<media_hub::ExternalMediaSource> = Vec::new();
        if let Some(m) = &ctx.local_media {
            if m.active {
                list.push(m.clone());
            }
        }
        for p in ctx.hub_peers.values() {
            if p.active {
                list.push(p.clone());
            }
        }
        list.sort_by_key(|m| (if m.playing { 0u8 } else { 1u8 }, m.source_id.clone()));
        list
    }

    fn push_bubble(ctx: &HubCtx, bwv: &wry::WebView) {
        let list = hub_entries(ctx);
        let payload = if list.is_empty() {
            json!(null)
        } else {
            let idx = ctx
                .selected_key
                .as_deref()
                .and_then(|s| list.iter().position(|x| x.source_id == s))
                .unwrap_or(0);
            let m = &list[idx];
            json!({
                "sourceKey": m.source_id,
                "kind": "app",
                "tabId": 0,
                "active": true,
                "playing": m.playing,
                "title": m.title,
                "artist": m.artist,
                "artwork": m.artwork,
                "siteName": m.site_name,
                "siteIcon": m.site_icon,
                "volume": m.volume,
                "muted": m.muted,
                "accent": ctx.accent_color,
                "resolvedUiTheme": ctx.ui_theme,
                "audioEq": ctx.audio_eq,
                "sourcesCount": list.len(),
                "sourceIndex": idx,
            })
        };
        let _ = bwv.evaluate_script(&format!(
            "window.STRYX_BRAND && window.STRYX_BRAND.applyUiTheme(null, '{}'); window.__stryxMediaUpdate && window.__stryxMediaUpdate({payload});",
            ctx.ui_theme
        ));
    }

    fn target_bubble_size(eq_open: bool, compact: bool) -> (i32, i32) {
        if compact {
            (68, 68)
        } else if eq_open {
            (448, 178)
        } else {
            (448, 104)
        }
    }

    fn apply_bubble_size(bw: &tao::window::Window, bwv: &wry::WebView, w: i32, h: i32) {
        let scale = bw.scale_factor().max(1.0);
        let pw = (w as f64 * scale).round() as i32;
        let ph = (h as f64 * scale).round() as i32;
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
        let _ = bw.set_inner_size(LogicalSize::new(w as f64, h as f64));
        let _ = bwv.set_bounds(tabs::make_rect(0.0, 0.0, w as f64, h as f64));
        bw.set_outer_position(tao::dpi::PhysicalPosition::new(x, y));
    }

    fn pos_bubble(bw: &tao::window::Window, bwv: &wry::WebView, eq_open: bool, compact: bool) {
        let (w, h) = target_bubble_size(eq_open, compact);
        apply_bubble_size(bw, bwv, w, h);
    }

    fn animate_webapp_bubble(
        ctx: &mut HubCtx,
        bw: &tao::window::Window,
        bwv: &wry::WebView,
        proxy: &tao::event_loop::EventLoopProxy<AppEv>,
    ) {
        let (tw, th) = target_bubble_size(ctx.bubble_eq_open, ctx.bubble_compact);
        if !ctx.bubble_visible {
            ctx.bubble_size = (tw, th);
            apply_bubble_size(bw, bwv, tw, th);
            return;
        }
        let (sw, sh) = ctx.bubble_size;
        ctx.bubble_anim_seq = ctx.bubble_anim_seq.wrapping_add(1);
        let seq = ctx.bubble_anim_seq;
        let p = proxy.clone();
        std::thread::spawn(move || {
            let steps = 10;
            for i in 1..=steps {
                std::thread::sleep(Duration::from_millis(16));
                let t = i as f32 / steps as f32;
                let e = 1.0 - (1.0 - t).powi(3);
                let w = (sw as f32 + (tw - sw) as f32 * e).round() as i32;
                let h = (sh as f32 + (th - sh) as f32 * e).round() as i32;
                if p.send_event(AppEv::BubbleAnimStep { seq, w, h }).is_err() {
                    break;
                }
            }
        });
    }

    fn sync_hub(
        ctx: &mut HubCtx,
        win: &tao::window::Window,
        bwin: &tao::window::Window,
        bwv: &wry::WebView,
    ) {
        let is_hidden = win.is_minimized() || !win.is_visible();
        if let Some(m) = ctx.local_media.as_mut() {
            m.window_hidden = is_hidden;
            m.updated_epoch_ms = media_hub::now_epoch_ms();
        }
        let main_ok = if let Some(m) = &ctx.local_media {
            media_hub::send_to_lock(
                &ctx.main_lock,
                json!({ "type": "external_media_state", "source": m }),
            )
        } else {
            false
        };
        if main_ok {
            if ctx.owns_hub_lock {
                let _ = std::fs::remove_file(&ctx.hub_lock);
                ctx.owns_hub_lock = false;
            }
            if ctx.bubble_visible {
                bwin.set_visible(false);
                ctx.bubble_visible = false;
            }
            return;
        }
        media_hub::prune_stale_sources(&mut ctx.hub_peers, 4_500);
        if ctx.local_media.is_none() && ctx.hub_peers.is_empty() {
            if ctx.owns_hub_lock {
                let _ = std::fs::remove_file(&ctx.hub_lock);
                ctx.owns_hub_lock = false;
            }
            if ctx.bubble_visible {
                bwin.set_visible(false);
                ctx.bubble_visible = false;
            }
            return;
        }
        if !ctx.owns_hub_lock {
            let sent_peer = if let Some(m) = &ctx.local_media {
                media_hub::send_to_lock(
                    &ctx.hub_lock,
                    json!({ "type": "external_media_state", "source": m }),
                )
            } else {
                false
            };
            if sent_peer {
                if ctx.bubble_visible {
                    bwin.set_visible(false);
                    ctx.bubble_visible = false;
                }
                return;
            }
            if ctx.cb_port > 0 {
                let _ = std::fs::write(&ctx.hub_lock, format!("{}:{}", ctx.cb_port, ctx.cb_token));
                ctx.owns_hub_lock = true;
            }
        }
        let list = hub_entries(ctx);
        // Only show fallback bubble when a hidden WebApp is ACTIVELY playing!
        let has_hidden_playing = list.iter().any(|m| m.window_hidden && m.playing);
        let want_show = ctx.bubble_enabled && has_hidden_playing && !ctx.bubble_dismissed;
        if want_show {
            if !ctx.bubble_visible {
                pos_bubble(bwin, bwv, ctx.bubble_eq_open, ctx.bubble_compact);
                bwin.set_visible(true);
                ctx.bubble_visible = true;
            }
            push_bubble(ctx, bwv);
        } else if ctx.bubble_visible {
            bwin.set_visible(false);
            ctx.bubble_visible = false;
        }
    }

    fn send_cmd_self(cwv: &wry::WebView, action: &str, volume: Option<f64>) {
        let act_js = serde_json::to_string(action).unwrap_or_else(|_| "\"play_pause\"".into());
        let val_js = volume.map(|v| format!("{v:.3}")).unwrap_or_else(|| "null".into());
        let _ = cwv.evaluate_script(&format!(
            "window.__stryxMediaCmd && window.__stryxMediaCmd({act_js}, {val_js});"
        ));
    }

    fn cleanup_hub(ctx: &HubCtx, source_id: &str) {
        let _ = media_hub::send_to_lock(
            &ctx.main_lock,
            json!({ "type": "external_media_remove", "sourceId": source_id }),
        );
        if ctx.owns_hub_lock {
            let _ = std::fs::remove_file(&ctx.hub_lock);
        } else {
            let _ = media_hub::send_to_lock(
                &ctx.hub_lock,
                json!({ "type": "external_media_remove", "sourceId": source_id }),
            );
        }
        tray::remove_webapp_tray();
    }

    let domain = protocol::extract_domain(&target_url);
    let display_name = app_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| if domain.is_empty() { "STRYX App".into() } else { domain.clone() });
    let slug = webapps::sanitize_app_slug(&display_name);
    let source_id = format!("app:{slug}:{}", std::process::id());

    let event_loop = EventLoopBuilder::<AppEv>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let mut wb = WindowBuilder::new()
        .with_title(&display_name)
        .with_decorations(false)
        .with_inner_size(LogicalSize::new(1160.0, 760.0))
        .with_min_inner_size(LogicalSize::new(480.0, 360.0))
        .with_resizable(true);
    if let Some(ico) = load_window_icon() {
        wb = wb.with_window_icon(Some(ico));
    }
    let app_ui_theme = state::resolve_ui_theme(&store.settings.ui_theme);
    let ((ar, ag, ab), app_bgr, app_dark) = state::ui_theme_palette_rgb(app_ui_theme);
    let window = wb.build(&event_loop).expect("Failed to create STRYX App window");
    apply_win11_frame_color(&window, app_bgr, app_dark);

    let resolved_ico = app_icon
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_file())
        .or_else(|| {
            let apps = webapps::load_web_apps(&store.data_dir);
            apps.into_iter()
                .find(|a| a.url.eq_ignore_ascii_case(&target_url) || a.name.eq_ignore_ascii_case(&display_name))
                .and_then(|a| a.icon_path.map(PathBuf::from))
                .filter(|p| p.is_file())
        });
    if let Some(ico_path) = &resolved_ico {
        apply_ico_file_to_window(&window, ico_path);
    }

    let bubble_win = WindowBuilder::new()
        .with_title("STRYX Media")
        .with_decorations(false)
        .with_always_on_top(true)
        .with_visible(false)
        .with_resizable(false)
        .with_skip_taskbar(true)
        .with_inner_size(LogicalSize::new(448.0, 104.0))
        .build(&event_loop)
        .expect("Failed to create WebApp media bubble window");
    apply_bubble_window_style(&bubble_win, app_bgr, app_dark);

    let size = window.inner_size().to_logical::<f64>(window.scale_factor());
    let mut web_context = WebContext::new(Some(store.profile_dir.clone()));

    let shell_dir = store.data_dir.clone();
    let shell_proxy = proxy.clone();
    let shell_wv = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_bounds(tabs::make_rect(0.0, 0.0, size.width, 36.0))
        .with_additional_browser_args(tabs::STRYX_WEBVIEW_ARGS)
        .with_browser_extensions_enabled(true)
        .with_custom_protocol("stryx".into(), move |_id, req| {
            protocol::serve(shell_dir.clone(), req)
        })
        .with_background_color((ar, ag, ab, 255))
        .with_url(&format!("{}/app-shell", protocol::INTERNAL_ORIGIN))
        .with_ipc_handler(move |req| {
            let _ = shell_proxy.send_event(AppEv::Ipc(req.body().to_string()));
        })
        .build_as_child(&window)
        .expect("Failed to create app shell WebView");

    let bubble_dir = store.data_dir.clone();
    let bubble_proxy = proxy.clone();
    let bubble_wv = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_bounds(tabs::make_rect(0.0, 0.0, 448.0, 104.0))
        .with_additional_browser_args(tabs::STRYX_WEBVIEW_ARGS)
        .with_browser_extensions_enabled(true)
        .with_custom_protocol("stryx".into(), move |_id, req| {
            protocol::serve(bubble_dir.clone(), req)
        })
        .with_background_color((ar, ag, ab, 255))
        .with_url(&format!("{}/media-bubble", protocol::INTERNAL_ORIGIN))
        .with_ipc_handler(move |req| {
            let _ = bubble_proxy.send_event(AppEv::BubbleIpc(req.body().to_string()));
        })
        .build_as_child(&bubble_win)
        .expect("Failed to create WebApp media bubble WebView");

    tabs::set_wv_memory_low(&shell_wv, true);
    tabs::set_wv_memory_low(&bubble_wv, true);

    let eq_json = serde_json::to_string(&store.settings.audio_eq).unwrap_or_else(|_| "{}".into());
    let init_js = format!(
        "window.__STRYX_TAB_ID = 1;\nwindow.__STRYX_CFG = {{ audioEq: {eq_json} }};\n{}\n{}",
        protocol::MEDIA_BRIDGE_JS,
        protocol::PAGE_TOOLS_JS
    );
    let content_proxy = proxy.clone();
    let resolved = protocol::resolve_omnibox_input(&target_url, &store.settings);
    let initial_theme = if state::resolve_ui_theme(&store.settings.ui_theme) == "light" {
        wry::Theme::Light
    } else {
        wry::Theme::Dark
    };
    let content_wv = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_bounds(tabs::make_rect(0.0, 36.0, size.width, (size.height - 36.0).max(100.0)))
        .with_additional_browser_args(tabs::STRYX_WEBVIEW_ARGS)
        .with_browser_extensions_enabled(true)
        .with_theme(initial_theme)
        .with_background_color((ar, ag, ab, 255))
        .with_initialization_script(&init_js)
        .with_ipc_handler(move |req| {
            let _ = content_proxy.send_event(AppEv::ContentIpc(req.body().to_string()));
        })
        .with_url(&resolved)
        .build_as_child(&window)
        .expect("Failed to create app content WebView");

    unsafe {
        if let Ok(settings) = shell_wv.webview().Settings() {
            let _ = settings.SetAreDefaultContextMenusEnabled(false);
        }
        if let Ok(settings) = bubble_wv.webview().Settings() {
            let _ = settings.SetAreDefaultContextMenusEnabled(false);
        }
    }

    let cb_listener = TcpListener::bind("127.0.0.1:0").ok();
    let cb_port = cb_listener
        .as_ref()
        .and_then(|l| l.local_addr().ok())
        .map(|a| a.port())
        .unwrap_or(0);
    let cb_nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(7);
    let cb_token = format!("{:x}-{}", cb_nonce, std::process::id());
    if let Some(listener) = cb_listener {
        let cmd_proxy = proxy.clone();
        let expected_tok = cb_token.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut reader = BufReader::new(stream.try_clone().unwrap_or(stream));
                let mut line = String::new();
                if reader.read_line(&mut line).is_ok() {
                    if let Ok(val) = serde_json::from_str::<Value>(&line) {
                        if val.get("token").and_then(|v| v.as_str()) == Some(expected_tok.as_str()) {
                            match val.get("type").and_then(|v| v.as_str()) {
                                Some("external_media_state") => {
                                    if let Some(sv) = val.get("source") {
                                        if let Ok(src) = serde_json::from_value::<media_hub::ExternalMediaSource>(sv.clone()) {
                                            let _ = cmd_proxy.send_event(AppEv::HubPeerUpdate(src));
                                        }
                                    }
                                }
                                Some("external_media_remove") => {
                                    if let Some(id) = val.get("sourceId").and_then(|v| v.as_str()) {
                                        let _ = cmd_proxy.send_event(AppEv::HubPeerRemove(id.to_string()));
                                    }
                                }
                                _ => {
                                    let action = val.get("action").and_then(|v| v.as_str()).unwrap_or("play_pause").to_string();
                                    let volume = val.get("volume").and_then(|v| v.as_f64());
                                    let _ = cmd_proxy.send_event(AppEv::RemoteCmd { action, volume });
                                }
                            }
                            let _ = writeln!(reader.get_mut(), "OK");
                        }
                    }
                }
            }
        });
    }

    let hb_proxy = proxy.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(2));
        if hb_proxy.send_event(AppEv::HubHeartbeat).is_err() {
            break;
        }
    });

    let meta_json = json!({ "name": display_name, "domain": domain, "resolvedUiTheme": app_ui_theme });
    let url_for_browser = resolved.clone();
    let app_name_uninst = display_name.clone();
    let data_dir_uninst = store.data_dir.clone();
    let run_bg = store.settings.run_in_background;
    let tray_ico = resolved_ico.clone();
    let tray_name = display_name.clone();
    let tray_proxy = proxy.clone();
    let main_win_id = window.id();

    let mut ctx = HubCtx {
        main_lock: store.data_dir.join("instance.lock"),
        hub_lock: store.data_dir.join("media_hub.lock"),
        cb_port,
        cb_token,
        bubble_enabled: store.settings.media_floating_bubble,
        accent_color: store.settings.accent_color.clone(),
        ui_theme: app_ui_theme,
        audio_eq: store.settings.audio_eq.clone(),
        settings_path: store.data_dir.join("settings.json"),
        local_media: None,
        hub_peers: HashMap::new(),
        selected_key: None,
        owns_hub_lock: false,
        bubble_visible: false,
        bubble_dismissed: false,
        bubble_eq_open: false,
        bubble_compact: false,
        bubble_anim_seq: 0,
        bubble_size: (448, 104),
    };

    let handle_close = move |ctx: &mut HubCtx,
                             win: &tao::window::Window,
                             cwv: &wry::WebView,
                             bwin: &tao::window::Window,
                             bwv: &wry::WebView,
                             src_id: &str,
                             cf: &mut ControlFlow| {
        let playing = ctx
            .local_media
            .as_ref()
            .map(|m| m.active && m.playing)
            .unwrap_or(false)
            || tabs::BrowserApp::is_webview_playing_audio(cwv);
        if run_bg && playing {
            win.set_visible(false);
            let tp = tray_proxy.clone();
            tray::show_webapp_tray(
                tray_name.clone(),
                tray_ico.clone(),
                Arc::new(move |act| {
                    let ev = match act {
                        tray::WebAppTrayAction::Show => AppEv::TrayShow,
                        tray::WebAppTrayAction::ToggleMedia => AppEv::TrayToggleMedia,
                        tray::WebAppTrayAction::Quit => AppEv::TrayQuit,
                    };
                    let _ = tp.send_event(ev);
                }),
            );
            sync_hub(ctx, win, bwin, bwv);
        } else {
            cleanup_hub(ctx, src_id);
            *cf = ControlFlow::Exit;
        }
    };

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { window_id, event, .. } => {
                if window_id != main_win_id {
                    return;
                }
                match event {
                    WindowEvent::CloseRequested => {
                        handle_close(&mut ctx, &window, &content_wv, &bubble_win, &bubble_wv, &source_id, control_flow);
                    }
                    WindowEvent::Resized(ns) => {
                        let ls = ns.to_logical::<f64>(window.scale_factor());
                        if ls.width > 10.0 && ls.height > 40.0 {
                            let _ = shell_wv.set_bounds(tabs::make_rect(0.0, 0.0, ls.width, 36.0));
                            let _ = content_wv.set_bounds(tabs::make_rect(0.0, 36.0, ls.width, (ls.height - 36.0).max(50.0)));
                        }
                        sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
                    }
                    _ => {}
                }
            }
            Event::UserEvent(AppEv::ContentIpc(raw)) => {
                let Ok(val) = serde_json::from_str::<Value>(&raw) else { return };
                if val.get("type").and_then(|v| v.as_str()) == Some("media_state") {
                    let active = val.get("active").and_then(|v| v.as_bool()).unwrap_or(false);
                    let playing = val.get("playing").and_then(|v| v.as_bool()).unwrap_or(false);
                    let was_playing = ctx.local_media.as_ref().map(|m| m.playing).unwrap_or(false);
                    if playing && !was_playing {
                        ctx.bubble_dismissed = false;
                    }
                    if active {
                        ctx.local_media = Some(media_hub::ExternalMediaSource {
                            source_id: source_id.clone(),
                            kind: "app".into(),
                            title: val.get("title").and_then(|v| v.as_str()).unwrap_or(&display_name).to_string(),
                            artist: val.get("artist").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                            artwork: val.get("artwork").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                            site_name: val.get("siteName").and_then(|v| v.as_str()).unwrap_or(&display_name).to_string(),
                            site_icon: val.get("siteIcon").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                            playing,
                            active: true,
                            volume: val.get("volume").and_then(|v| v.as_f64()).unwrap_or(1.0),
                            muted: val.get("muted").and_then(|v| v.as_bool()).unwrap_or(false),
                            window_hidden: window.is_minimized() || !window.is_visible(),
                            cb_port: ctx.cb_port,
                            cb_token: ctx.cb_token.clone(),
                            updated_epoch_ms: media_hub::now_epoch_ms(),
                        });
                    } else {
                        ctx.local_media = None;
                        let _ = media_hub::send_to_lock(
                            &ctx.main_lock,
                            json!({ "type": "external_media_remove", "sourceId": source_id }),
                        );
                        if !ctx.owns_hub_lock {
                            let _ = media_hub::send_to_lock(
                                &ctx.hub_lock,
                                json!({ "type": "external_media_remove", "sourceId": source_id }),
                            );
                        }
                    }
                    sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
                }
            }
            Event::UserEvent(AppEv::HubPeerUpdate(mut src)) => {
                src.updated_epoch_ms = media_hub::now_epoch_ms();
                if src.source_id != source_id {
                    if src.active {
                        if src.playing {
                            ctx.bubble_dismissed = false;
                        }
                        ctx.hub_peers.insert(src.source_id.clone(), src);
                    } else {
                        ctx.hub_peers.remove(&src.source_id);
                    }
                    sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
                }
            }
            Event::UserEvent(AppEv::HubPeerRemove(id)) => {
                ctx.hub_peers.remove(&id);
                if ctx.selected_key.as_deref() == Some(id.as_str()) {
                    ctx.selected_key = None;
                }
                sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
            }
            Event::UserEvent(AppEv::HubHeartbeat) => {
                sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
            }
            Event::UserEvent(AppEv::BubbleAnimStep { seq, w, h }) => {
                if seq == ctx.bubble_anim_seq {
                    ctx.bubble_size = (w, h);
                    apply_bubble_size(&bubble_win, &bubble_wv, w, h);
                }
            }
            Event::UserEvent(AppEv::RemoteCmd { action, volume }) => {
                if action == "focus" {
                    tray::remove_webapp_tray();
                    window.set_visible(true);
                    window.set_minimized(false);
                    window.set_focus();
                    sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
                } else {
                    send_cmd_self(&content_wv, &action, volume);
                }
            }
            Event::UserEvent(AppEv::BubbleIpc(raw)) => {
                let Ok(val) = serde_json::from_str::<Value>(&raw) else { return };
                match val.get("type").and_then(|v| v.as_str()) {
                    Some("media_bubble_ready") => push_bubble(&ctx, &bubble_wv),
                    Some("media_select_source") => {
                        let delta = val.get("delta").and_then(|v| v.as_i64()).unwrap_or(1) as i32;
                        let list = hub_entries(&ctx);
                        if list.len() > 1 {
                            let cur = ctx
                                .selected_key
                                .as_deref()
                                .and_then(|s| list.iter().position(|x| x.source_id == s))
                                .unwrap_or(0) as i32;
                            let len = list.len() as i32;
                            let next = ((cur + delta) % len + len) % len;
                            ctx.selected_key = Some(list[next as usize].source_id.clone());
                            push_bubble(&ctx, &bubble_wv);
                        }
                    }
                    Some("media_control") => {
                        let action = val.get("action").and_then(|v| v.as_str()).unwrap_or("play_pause").to_string();
                        let volume = val.get("volume").and_then(|v| v.as_f64());
                        let sk = val.get("sourceKey").and_then(|v| v.as_str()).unwrap_or("");
                        if let Some(peer) = ctx.hub_peers.get(sk) {
                            let port = peer.cb_port;
                            let tok = peer.cb_token.clone();
                            std::thread::spawn(move || {
                                media_hub::send_external_command(port, &tok, &action, volume);
                            });
                        } else {
                            send_cmd_self(&content_wv, &action, volume);
                        }
                    }
                    Some("restore_main_window") => {
                        let sk = val.get("sourceKey").and_then(|v| v.as_str()).unwrap_or("");
                        if let Some(peer) = ctx.hub_peers.get(sk) {
                            let port = peer.cb_port;
                            let tok = peer.cb_token.clone();
                            std::thread::spawn(move || {
                                media_hub::send_external_command(port, &tok, "focus", None);
                            });
                        } else {
                            tray::remove_webapp_tray();
                            window.set_visible(true);
                            window.set_minimized(false);
                            window.set_focus();
                            sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
                        }
                    }
                    Some("toggle_bubble_eq") => {
                        let open = val.get("open").and_then(|v| v.as_bool()).unwrap_or(!ctx.bubble_eq_open);
                        ctx.bubble_eq_open = open;
                        if open {
                            ctx.bubble_compact = false;
                        }
                        animate_webapp_bubble(&mut ctx, &bubble_win, &bubble_wv, &proxy);
                    }
                    Some("toggle_bubble_compact") => {
                        let compact = val.get("compact").and_then(|v| v.as_bool()).unwrap_or(!ctx.bubble_compact);
                        ctx.bubble_compact = compact;
                        if compact {
                            ctx.bubble_eq_open = false;
                        }
                        animate_webapp_bubble(&mut ctx, &bubble_win, &bubble_wv, &proxy);
                    }
                    Some("set_audio_eq") => {
                        if let Some(preset) = val.get("preset").and_then(|v| v.as_str()) {
                            if preset != "custom" {
                                ctx.audio_eq.preset = preset.to_string();
                                ctx.audio_eq.bands = state::eq_preset_bands(preset);
                                ctx.audio_eq.enabled = preset != "flat";
                            }
                        }
                        if let Some(en) = val.get("enabled").and_then(|v| v.as_bool()) {
                            ctx.audio_eq.enabled = en;
                        }
                        if let Some(bal) = val.get("balance").and_then(|v| v.as_f64()) {
                            ctx.audio_eq.balance = bal;
                        }
                        if let Some(g) = val.get("gain").and_then(|v| v.as_f64()) {
                            ctx.audio_eq.gain = g;
                        }
                        if let Some(arr) = val.get("bands").and_then(|v| v.as_array()) {
                            if arr.len() == 5 {
                                for (i, item) in arr.iter().enumerate() {
                                    if let Some(n) = item.as_f64() {
                                        ctx.audio_eq.bands[i] = n;
                                    }
                                }
                                if val.get("preset").is_none() {
                                    ctx.audio_eq.preset = "custom".into();
                                }
                                ctx.audio_eq.enabled = true;
                            }
                        }
                        if val.get("reset").and_then(|v| v.as_bool()).unwrap_or(false) {
                            ctx.audio_eq = state::AudioEqSettings::default();
                        }
                        ctx.audio_eq.normalize();
                        // Apply live to WebApp content WebView immediately!
                        let eq_json = serde_json::to_string(&ctx.audio_eq).unwrap_or_else(|_| "{}".into());
                        let _ = content_wv.evaluate_script(&format!(
                            "window.__stryxApplyAudioEq && window.__stryxApplyAudioEq({eq_json});"
                        ));
                        // Persist audio_eq back into settings.json cleanly without clobbering other fields
                        if let Ok(raw_s) = std::fs::read_to_string(&ctx.settings_path) {
                            if let Ok(mut parsed) = serde_json::from_str::<Value>(&raw_s) {
                                if let Some(obj) = parsed.as_object_mut() {
                                    obj.insert("audio_eq".into(), serde_json::to_value(&ctx.audio_eq).unwrap_or(json!({})));
                                    let _ = std::fs::write(&ctx.settings_path, serde_json::to_string_pretty(&parsed).unwrap_or_default());
                                }
                            }
                        }
                        push_bubble(&ctx, &bubble_wv);
                    }
                    Some("dismiss_media_bubble") => {
                        ctx.bubble_dismissed = true;
                        ctx.bubble_eq_open = false;
                        ctx.bubble_compact = false;
                        bubble_win.set_visible(false);
                        ctx.bubble_visible = false;
                    }
                    _ => {}
                }
            }
            Event::UserEvent(AppEv::TrayShow) => {
                tray::remove_webapp_tray();
                window.set_visible(true);
                window.set_minimized(false);
                window.set_focus();
                sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
            }
            Event::UserEvent(AppEv::TrayToggleMedia) => {
                send_cmd_self(&content_wv, "play_pause", None);
            }
            Event::UserEvent(AppEv::TrayQuit) => {
                cleanup_hub(&ctx, &source_id);
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(AppEv::Ipc(raw)) => {
                let Ok(val) = serde_json::from_str::<Value>(&raw) else { return };
                match val.get("type").and_then(|v| v.as_str()) {
                    Some("app_ready") => {
                        let _ = shell_wv.evaluate_script(&format!(
                            "window.__stryxAppMeta && window.__stryxAppMeta({meta_json});"
                        ));
                    }
                    Some("app_back") => { let _ = content_wv.evaluate_script("history.back()"); }
                    Some("app_reload") => { let _ = content_wv.evaluate_script("location.reload()"); }
                    Some("app_open_in_browser") => {
                        if let Ok(exe) = std::env::current_exe() {
                            let _ = std::process::Command::new(exe).arg(&url_for_browser).spawn();
                        }
                    }
                    Some("app_uninstall") => {
                        let mut apps = webapps::load_web_apps(&data_dir_uninst);
                        let sl = webapps::sanitize_app_slug(&app_name_uninst);
                        apps.retain(|a| {
                            a.id != sl
                                && !a.name.eq_ignore_ascii_case(&app_name_uninst)
                                && !a.url.eq_ignore_ascii_case(&url_for_browser)
                        });
                        webapps::save_web_apps(&data_dir_uninst, &apps);
                        webapps::remove_windows_shortcuts(&app_name_uninst);
                        let _ = std::fs::remove_dir_all(data_dir_uninst.join("apps").join(&sl));
                        cleanup_hub(&ctx, &source_id);
                        *control_flow = ControlFlow::Exit;
                    }
                    Some("window_drag") => { let _ = window.drag_window(); }
                    Some("window_minimize") => {
                        window.set_minimized(true);
                        sync_hub(&mut ctx, &window, &bubble_win, &bubble_wv);
                    }
                    Some("window_maximize") => window.set_maximized(!window.is_maximized()),
                    Some("window_close") => {
                        handle_close(&mut ctx, &window, &content_wv, &bubble_win, &bubble_wv, &source_id, control_flow);
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    });
}
