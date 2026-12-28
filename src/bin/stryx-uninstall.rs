#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::Value;
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::WindowBuilder;
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
};
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;
use wry::{WebContext, WebViewBuilder};

const UNINSTALLER_HTML: &str = include_str!("../../ui/uninstaller.html");
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone)]
enum UninstEvent {
    Ipc(String),
    Progress(u8, String),
    Done(bool),
}

fn perform_uninstall(purge: bool, progress: impl Fn(u8, &str)) {
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let install_dir = PathBuf::from(&local).join("STRYX");

    progress(20, "Arrêt de STRYX…");
    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/IM", "stryx.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    progress(45, "Suppression des clés de registre Windows…");
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let _ = hkcu.delete_subkey_all(r"Software\Classes\stryx");
    let _ = hkcu.delete_subkey_all(r"Software\Classes\STRYXHTML");
    let _ = hkcu.delete_subkey_all(r"Software\Classes\STRYXPDF");
    let _ = hkcu.delete_subkey_all(r"Software\Classes\Applications\stryx.exe");
    let _ = hkcu.delete_subkey_all(r"Software\Clients\StartMenuInternet\STRYX");
    let _ = hkcu.delete_subkey_all(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\STRYX");
    if let Ok(reg_apps) = hkcu.open_subkey_with_flags(
        r"Software\RegisteredApplications",
        winreg::enums::KEY_SET_VALUE,
    ) {
        let _ = reg_apps.delete_value("STRYX");
    }
    unsafe {
        windows::Win32::UI::Shell::SHChangeNotify(
            windows::Win32::UI::Shell::SHCNE_ASSOCCHANGED,
            windows::Win32::UI::Shell::SHCNF_IDLIST,
            None,
            None,
        );
    }

    progress(72, "Suppression des raccourcis…");
    if let Ok(userprofile) = std::env::var("USERPROFILE") {
        let _ = fs::remove_file(PathBuf::from(&userprofile).join("Desktop").join("STRYX.lnk"));
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        let _ = fs::remove_file(
            PathBuf::from(&appdata).join(r"Microsoft\Windows\Start Menu\Programs\STRYX.lnk"),
        );
    }

    if !local.is_empty() {
        let _ = fs::remove_file(install_dir.join("stryx.exe"));
        if purge {
            progress(90, "Suppression des données locales…");
            let cmd = format!(
                "Start-Sleep -Milliseconds 600; Remove-Item -LiteralPath '{}' -Recurse -Force -ErrorAction SilentlyContinue",
                install_dir.display().to_string().replace('\'', "''")
            );
            let _ = std::process::Command::new("powershell")
                .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &cmd])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
    }
    progress(100, "Terminé.");
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let silent = args.iter().any(|a| a == "--silent" || a == "/S");
    let purge_flag = args.iter().any(|a| a == "--purge");

    if silent {
        perform_uninstall(purge_flag, |_, _| {});
        return;
    }

    let event_loop = EventLoopBuilder::<UninstEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let window = WindowBuilder::new()
        .with_title("Désinstaller STRYX")
        .with_decorations(false)
        .with_resizable(false)
        .with_inner_size(LogicalSize::new(500.0, 340.0))
        .build(&event_loop)
        .expect("Failed to create uninstaller window");

    {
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

    let mut web_context = WebContext::new(Some(std::env::temp_dir().join("STRYX-Uninstall-WebView2")));
    let ipc_proxy = proxy.clone();
    let webview = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_html(UNINSTALLER_HTML)
        .with_background_color((6, 9, 15, 255))
        .with_ipc_handler(move |req| {
            let _ = ipc_proxy.send_event(UninstEvent::Ipc(req.body().to_string()));
        })
        .build(&window)
        .expect("Failed to create uninstaller WebView");

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(ev) => match ev {
                UninstEvent::Progress(pct, msg) => {
                    let msg_js = serde_json::to_string(&msg).unwrap_or_else(|_| "\"\"".into());
                    let _ = webview.evaluate_script(&format!("window.__setProgress({pct}, {msg_js});"));
                }
                UninstEvent::Done(purged) => {
                    let _ = webview.evaluate_script(&format!("window.__setDone({purged});"));
                }
                UninstEvent::Ipc(raw) => {
                    let Ok(val) = serde_json::from_str::<Value>(&raw) else { return };
                    match val.get("type").and_then(|v| v.as_str()) {
                        Some("drag") => { let _ = window.drag_window(); }
                        Some("close") => *control_flow = ControlFlow::Exit,
                        Some("uninstall") => {
                            let purge = val.get("purge").and_then(|v| v.as_bool()).unwrap_or(false);
                            let p = proxy.clone();
                            std::thread::spawn(move || {
                                perform_uninstall(purge, |pct, msg| {
                                    let _ = p.send_event(UninstEvent::Progress(pct, msg.to_string()));
                                });
                                std::thread::sleep(std::time::Duration::from_millis(250));
                                let _ = p.send_event(UninstEvent::Done(purge));
                            });
                        }
                        _ => {}
                    }
                }
            },
            _ => {}
        }
    });
}
