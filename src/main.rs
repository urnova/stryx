#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod adblock;
mod browser_import;
mod perf;
mod protocol;
mod state;
mod tabs;
mod updater;

use serde_json::Value;
use std::path::PathBuf;
use std::time::Duration;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::{Icon, ResizeDirection, WindowBuilder};
use tabs::{BrowserApp, UserEvent};
use updater::UpdaterState;
use windows::Win32::Foundation::{COLORREF, HWND};
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
    DWMWCP_ROUND,
};
use windows::Win32::Graphics::Gdi::CreateSolidBrush;
use windows::Win32::UI::WindowsAndMessaging::{SetClassLongPtrW, GCLP_HBRBACKGROUND};

fn main() {
    let startup_urls: Vec<String> = std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with("--"))
        .collect();

    let store = state::AppStore::load();

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let icon = load_window_icon();

    let mut wb = WindowBuilder::new()
        .with_title("STRYX")
        .with_decorations(false)
        .with_inner_size(LogicalSize::new(1360.0, 820.0))
        .with_min_inner_size(LogicalSize::new(720.0, 480.0))
        .with_resizable(true);
    if let Some(ico) = icon {
        wb = wb.with_window_icon(Some(ico));
    }

    let window = wb.build(&event_loop).expect("Failed to create main window");

    // Eliminate white background flashes & apply Windows 11 dark rounded chrome
    apply_win11_dark_frame(&window);

    let mut app = BrowserApp::new(window, proxy.clone(), store, startup_urls);

    // Background ticker for tab sleeping & silent startup update check
    let ticker_proxy = proxy.clone();
    let initial_channel = app.store.settings.update_channel.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(4));
        let res = updater::check_latest_release(state::APP_VERSION, &initial_channel);
        if matches!(res, UpdaterState::Available { .. }) {
            let _ = ticker_proxy.send_event(UserEvent::UpdaterEvent(res));
        }
        loop {
            std::thread::sleep(Duration::from_secs(30));
            if ticker_proxy.send_event(UserEvent::Tick).is_err() {
                break;
            }
        }
    });

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent { event, .. } => match event {
                WindowEvent::CloseRequested => {
                    app.persist_session();
                    *control_flow = ControlFlow::Exit;
                }
                WindowEvent::Resized(new_size) => {
                    let logical = new_size.to_logical::<f64>(app.window.scale_factor());
                    if logical.width > 10.0 && logical.height > 10.0 {
                        app.last_win_size = (logical.width, logical.height);
                        app.layout();
                    }
                }
                _ => {}
            },
            Event::UserEvent(user_ev) => match user_ev {
                UserEvent::Ipc { raw } => {
                    handle_ipc(&mut app, &raw, control_flow);
                }
                UserEvent::TitleChanged { tab_id, title } => {
                    if let Some(t) = app.tabs.iter_mut().find(|t| t.id == tab_id) {
                        t.title = title.clone();
                        let url = t.url.clone();
                        let incog = t.incognito;
                        if !incog {
                            app.store.push_history(title, url);
                        }
                    }
                    app.push_chrome_state();
                }
                UserEvent::Navigated { tab_id, url } => {
                    if let Some(t) = app.tabs.iter_mut().find(|t| t.id == tab_id) {
                        t.url = url.clone();
                        let incog = t.incognito;
                        let title = t.title.clone();
                        if !incog {
                            app.store.push_history(title, url);
                        }
                    }
                    app.push_chrome_state();
                    app.persist_session();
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
                UserEvent::OpenContextMenu { x, y, link_url, is_tab, tab_id, is_newtab } => {
                    app.open_context_menu(x, y, link_url, is_tab, tab_id, is_newtab);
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
                    app.updater_state = state;
                    app.broadcast_updater_state();
                }
                UserEvent::Tick => {
                    app.sleep_inactive_tabs(false);
                }
            },
            _ => {}
        }
    });
}

fn handle_ipc(app: &mut BrowserApp, raw: &str, control_flow: &mut ControlFlow) {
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
                app.toggle_panel_at(mode, anchor_x);
            }
        }
        "open_tab_context_menu" => {
            let tab_id = val.get("tabId").and_then(|v| v.as_u64()).unwrap_or(app.active_tab_id);
            let x = val.get("x").and_then(|v| v.as_f64()).unwrap_or(180.0);
            let y = val.get("y").and_then(|v| v.as_f64()).unwrap_or(42.0);
            app.open_context_menu(x, y, None, true, Some(tab_id), false);
        }
        "open_newtab_context_menu" => {
            let x = val.get("x").and_then(|v| v.as_f64()).unwrap_or(300.0);
            let y = val.get("y").and_then(|v| v.as_f64()).unwrap_or(200.0);
            app.open_context_menu(x, y + tabs::CHROME_HEIGHT, None, false, None, true);
        }
        "close_panel" => {
            app.close_panel();
        }
        "update_settings" => {
            if let Some(patch) = val.get("patch") {
                let prev_channel = app.store.settings.update_channel.clone();
                let prev_dark = app.store.settings.universal_dark_mode;
                let prev_search = app.store.settings.stryx_google_style;
                app.store.settings.apply_patch(patch);
                app.store.save_settings();
                if let Ok(mut lv) = app.adblock.level.write() {
                    *lv = app.store.settings.tracker_level.clone();
                }
                if let Ok(mut wl) = app.adblock.whitelist.write() {
                    *wl = app.store.settings.adblock_whitelist.clone();
                }
                if app.store.settings.universal_dark_mode != prev_dark
                    || app.store.settings.stryx_google_style != prev_search
                {
                    app.apply_preferred_color_scheme_all();
                }
                app.apply_engine_settings_all();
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
                if let Ok(mut wl) = app.adblock.whitelist.write() {
                    *wl = app.store.settings.adblock_whitelist.clone();
                }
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
            app.store.save_settings();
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
            app.broadcast_internal_state(false);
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
            app.close_panel();
            let ext_id = val.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let page = val.get("page").and_then(|v| v.as_str()).unwrap_or("");
            if !ext_id.is_empty() && !page.is_empty() {
                app.create_tab(format!("chrome-extension://{ext_id}/{page}"), false, true);
            } else {
                app.new_or_focus_internal("stryx://settings#extensions");
            }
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
            app.push_panel_state();
            app.broadcast_internal_state(false);
        }
        "resize_popover" => {
            if let Some(h) = val.get("height").and_then(|v| v.as_f64()) {
                app.resize_popover(h);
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
        "install_update" => {
            if let UpdaterState::Ready { installer_path, .. } = app.updater_state.clone() {
                if updater::launch_update_installer(&PathBuf::from(installer_path)).is_ok() {
                    app.persist_session();
                    *control_flow = ControlFlow::Exit;
                }
            }
        }
        "open_default_browser_settings" => {
            let _ = std::process::Command::new("cmd")
                .args(["/C", "start", "ms-settings:defaultapps"])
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
        "window_minimize" => app.window.set_minimized(true),
        "window_maximize" => app.window.set_maximized(!app.window.is_maximized()),
        "window_close" => {
            app.persist_session();
            *control_flow = ControlFlow::Exit;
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

fn apply_win11_dark_frame(window: &tao::window::Window) {
    use tao::platform::windows::WindowExtWindows;
    let hwnd = HWND(window.hwnd() as *mut std::ffi::c_void);
    let round = DWMWCP_ROUND;
    let dark: i32 = 1;
    unsafe {
        // Obsidian #07090d in BGR = 0x000D0907 — eliminates white WM_ERASEBKGND flash!
        let brush = CreateSolidBrush(COLORREF(0x000D0907));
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
