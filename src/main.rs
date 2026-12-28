#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod adblock;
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
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
};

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
        .with_inner_size(LogicalSize::new(1280.0, 780.0))
        .with_min_inner_size(LogicalSize::new(720.0, 480.0))
        .with_resizable(true);
    if let Some(ico) = icon {
        wb = wb.with_window_icon(Some(ico));
    }

    let window = wb.build(&event_loop).expect("Failed to create main window");

    // Apply Windows 11 rounded corners when supported
    apply_win11_rounded_corners(&window);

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
                    app.sync_web_tab_config(Some(tab_id));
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
                    if app.panel_mode.as_deref() == Some("shield") {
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
                    .evaluate_script("window.__stryxShowSplash && window.__stryxShowSplash(1250);");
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
            if let Some(input) = val.get("input").and_then(|v| v.as_str()) {
                app.navigate_active(input);
            }
        }
        "new_tab" => {
            let url = val
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or("stryx://newtab");
            let incognito = val.get("incognito").and_then(|v| v.as_bool()).unwrap_or(false);
            app.create_tab(url.to_string(), incognito, true);
        }
        "new_or_focus_internal" => {
            if let Some(url) = val.get("url").and_then(|v| v.as_str()) {
                app.new_or_focus_internal(url);
            }
        }
        "switch_tab" => {
            if let Some(id) = val.get("tabId").and_then(|v| v.as_u64()) {
                app.switch_tab(id);
            }
        }
        "close_tab" => {
            if let Some(id) = val.get("tabId").and_then(|v| v.as_u64()) {
                app.close_tab(id);
            }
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
        "toggle_devtools" => {
            if let Some(wv) = app.active_webview() {
                if wv.is_devtools_open() {
                    wv.close_devtools();
                } else {
                    wv.open_devtools();
                }
            }
        }
        "toggle_split_view" => {
            app.toggle_split_view();
        }
        "toggle_reader_mode" => {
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
                }
            }
        }
        "remove_bookmark" => {
            if let Some(u) = val.get("url").and_then(|v| v.as_str()) {
                app.store.bookmarks.retain(|b| b.url != u);
                app.store.save_bookmarks();
                app.push_chrome_state();
                app.push_panel_state();
            }
        }
        "toggle_panel" => {
            if let Some(mode) = val.get("mode").and_then(|v| v.as_str()) {
                app.toggle_panel(mode);
            }
        }
        "close_panel" => {
            app.close_panel();
        }
        "update_settings" => {
            if let Some(patch) = val.get("patch") {
                let prev_channel = app.store.settings.update_channel.clone();
                app.store.settings.apply_patch(patch);
                app.store.save_settings();
                if let Ok(mut lv) = app.adblock.level.write() {
                    *lv = app.store.settings.tracker_level.clone();
                }
                if let Ok(mut wl) = app.adblock.whitelist.write() {
                    *wl = app.store.settings.adblock_whitelist.clone();
                }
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
            app.clear_browsing_data(h, c, ca);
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
            app.store.settings.onboarding_completed = false;
            app.store.save_settings();
            app.new_or_focus_internal("stryx://newtab");
            app.broadcast_internal_state(false);
        }
        "clear_history" => {
            app.store.history.clear();
            app.store.save_history();
            app.push_panel_state();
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

fn apply_win11_rounded_corners(window: &tao::window::Window) {
    use tao::platform::windows::WindowExtWindows;
    let hwnd = HWND(window.hwnd() as *mut std::ffi::c_void);
    let pref = DWMWCP_ROUND;
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &pref as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
    }
}
