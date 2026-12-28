#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::window::WindowBuilder;
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
};
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;
use wry::{WebContext, WebViewBuilder};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const STRYX_EXE: &[u8] = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/target/release/stryx.exe"));
const UNINSTALL_EXE: &[u8] = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/target/release/stryx-uninstall.exe"));
const INSTALLER_HTML: &str = include_str!("../../ui/installer.html");
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone)]
enum SetupEvent {
    Ipc(String),
    Progress(u8, String),
    Done { auto_launched: bool, taskbar_note: String },
    Error(String),
}

fn install_dir() -> Option<PathBuf> {
    std::env::var("LOCALAPPDATA").ok().map(|l| PathBuf::from(l).join("STRYX"))
}

fn perform_install(
    desktop: bool,
    startmenu: bool,
    taskbar: bool,
    register: bool,
    launch: bool,
    progress: impl Fn(u8, &str),
) -> Result<(PathBuf, String), String> {
    let dir = install_dir().ok_or("LOCALAPPDATA introuvable.")?;
    progress(12, "Arrêt des instances STRYX en cours…");
    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/IM", "stryx.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
    std::thread::sleep(std::time::Duration::from_millis(250));

    fs::create_dir_all(&dir).map_err(|e| format!("Création dossier impossible : {e}"))?;
    let exe_path = dir.join("stryx.exe");
    let uninstall_path = dir.join("uninstall.exe");

    progress(42, "Extraction de STRYX Browser…");
    fs::write(&exe_path, STRYX_EXE).map_err(|e| format!("Écriture stryx.exe impossible : {e}"))?;

    progress(66, "Installation du désinstallateur…");
    let _ = fs::write(&uninstall_path, UNINSTALL_EXE);

    if register {
        progress(78, "Enregistrement Windows (stryx:// & Programmes)…");
        register_windows_integration(&exe_path, &uninstall_path, &dir);
    }

    if desktop || startmenu || taskbar {
        progress(88, "Création des raccourcis…");
        create_shortcuts(&exe_path, desktop, startmenu || taskbar);
    }

    let mut taskbar_note = String::new();
    if taskbar {
        progress(94, "Épinglage à la barre des tâches…");
        if try_pin_to_taskbar(&exe_path) {
            taskbar_note = "STRYX a été ajouté à la barre des tâches.".into();
        } else {
            taskbar_note = "Raccourci ajouté au Menu Démarrer (sous Windows 11, faites clic droit sur STRYX → Épingler à la barre des tâches si non épinglé automatiquement).".into();
        }
    }

    progress(100, "Installation terminée !");
    if launch {
        let _ = std::process::Command::new(&exe_path).spawn();
    }
    Ok((exe_path, taskbar_note))
}

fn main() {
    let silent = std::env::args().any(|a| a == "--silent" || a == "/S");
    if silent {
        let _ = perform_install(true, true, false, true, true, |_, _| {});
        return;
    }

    let event_loop = EventLoopBuilder::<SetupEvent>::with_user_event().build();
    let proxy: EventLoopProxy<SetupEvent> = event_loop.create_proxy();

    let window = WindowBuilder::new()
        .with_title("Installer STRYX")
        .with_decorations(false)
        .with_resizable(false)
        .with_inner_size(LogicalSize::new(560.0, 512.0))
        .build(&event_loop)
        .expect("Failed to create installer window");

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

    let mut web_context = WebContext::new(Some(std::env::temp_dir().join("STRYX-Setup-WebView2")));
    let ipc_proxy = proxy.clone();
    let webview = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_html(INSTALLER_HTML)
        .with_background_color((17, 18, 21, 255))
        .with_ipc_handler(move |req| {
            let _ = ipc_proxy.send_event(SetupEvent::Ipc(req.body().to_string()));
        })
        .build(&window)
        .expect("Failed to create installer WebView");

    let mut installed_exe: Option<PathBuf> = None;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(ev) => match ev {
                SetupEvent::Progress(pct, msg) => {
                    let msg_js = serde_json::to_string(&msg).unwrap_or_else(|_| "\"\"".into());
                    let _ = webview.evaluate_script(&format!("window.__setProgress({pct}, {msg_js});"));
                }
                SetupEvent::Done { auto_launched, taskbar_note } => {
                    installed_exe = install_dir().map(|d| d.join("stryx.exe"));
                    let note_js = serde_json::to_string(&taskbar_note).unwrap_or_else(|_| "\"\"".into());
                    let _ = webview.evaluate_script(&format!("window.__setDone({auto_launched}, {note_js});"));
                    if auto_launched && taskbar_note.is_empty() {
                        *control_flow = ControlFlow::Exit;
                    }
                }
                SetupEvent::Error(msg) => {
                    let msg_js = serde_json::to_string(&msg).unwrap_or_else(|_| "\"Erreur\"".into());
                    let _ = webview.evaluate_script(&format!("window.__setError({msg_js});"));
                }
                SetupEvent::Ipc(raw) => {
                    let Ok(val) = serde_json::from_str::<Value>(&raw) else { return };
                    match val.get("type").and_then(|v| v.as_str()) {
                        Some("ready") => {
                            let path_str = install_dir()
                                .map(|p| p.to_string_lossy().to_string())
                                .unwrap_or_else(|| "%LOCALAPPDATA%\\STRYX".into());
                            let meta = json!({ "version": APP_VERSION, "path": path_str });
                            let _ = webview.evaluate_script(&format!("window.__setMeta({meta});"));
                        }
                        Some("drag") => { let _ = window.drag_window(); }
                        Some("minimize") => window.set_minimized(true),
                        Some("close") => *control_flow = ControlFlow::Exit,
                        Some("launch") => {
                            if let Some(p) = installed_exe.clone().or_else(|| install_dir().map(|d| d.join("stryx.exe"))) {
                                let _ = std::process::Command::new(p).spawn();
                            }
                            *control_flow = ControlFlow::Exit;
                        }
                        Some("install") => {
                            let desktop = val.get("desktop").and_then(|v| v.as_bool()).unwrap_or(true);
                            let startmenu = val.get("startmenu").and_then(|v| v.as_bool()).unwrap_or(true);
                            let taskbar = val.get("taskbar").and_then(|v| v.as_bool()).unwrap_or(true);
                            let register = val.get("register").and_then(|v| v.as_bool()).unwrap_or(true);
                            let launch = val.get("launch").and_then(|v| v.as_bool()).unwrap_or(true);
                            let p = proxy.clone();
                            std::thread::spawn(move || {
                                let res = perform_install(desktop, startmenu, taskbar, register, launch, |pct, msg| {
                                    let _ = p.send_event(SetupEvent::Progress(pct, msg.to_string()));
                                });
                                match res {
                                    Ok((_, note)) => {
                                        std::thread::sleep(std::time::Duration::from_millis(300));
                                        let _ = p.send_event(SetupEvent::Done { auto_launched: launch, taskbar_note: note });
                                    }
                                    Err(err) => {
                                        let _ = p.send_event(SetupEvent::Error(err));
                                    }
                                }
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

fn register_windows_integration(exe_path: &Path, uninstall_path: &Path, install_dir: &Path) {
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

    let client_path = r"Software\Clients\StartMenuInternet\STRYX";
    if let Ok((key, _)) = hkcu.create_subkey(client_path) {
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

    if let Ok((uninst, _)) = hkcu.create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\STRYX") {
        let _ = uninst.set_value("DisplayName", &"STRYX Browser");
        let _ = uninst.set_value("DisplayVersion", &APP_VERSION);
        let _ = uninst.set_value("Publisher", &"Astral");
        let _ = uninst.set_value("URLInfoAbout", &"https://stryx.astraltechnologie.fr");
        let _ = uninst.set_value("DisplayIcon", &format!("{exe_str},0"));
        let _ = uninst.set_value("InstallLocation", &install_dir.to_string_lossy().to_string());
        let _ = uninst.set_value("UninstallString", &format!("\"{}\"", uninstall_path.to_string_lossy()));
        let _ = uninst.set_value("NoModify", &1u32);
        let _ = uninst.set_value("NoRepair", &1u32);
    }
}

fn create_shortcuts(exe_path: &Path, desktop: bool, startmenu: bool) {
    let exe_esc = exe_path.to_string_lossy().replace('\'', "''");
    let mut dirs = Vec::new();
    if desktop { dirs.push("'Desktop'"); }
    if startmenu { dirs.push("'Programs'"); }
    if dirs.is_empty() { return; }
    let list = dirs.join(", ");
    let script = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
        foreach ($d in @({list})) {{ \
          $p = [Environment]::GetFolderPath($d); \
          $lnk = $ws.CreateShortcut((Join-Path $p 'STRYX.lnk')); \
          $lnk.TargetPath = '{exe_esc}'; \
          $lnk.IconLocation = '{exe_esc},0'; \
          $lnk.Description = 'STRYX Browser — Fait par Astral'; \
          $lnk.Save(); \
        }}"
    );
    let _ = std::process::Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

/// Best-effort silent taskbar pinning. Note: modern Windows 10/11 blocks third-party silent
/// pinning in many builds; returns true ONLY if the pinned shortcut actually exists afterwards.
fn try_pin_to_taskbar(_exe_path: &Path) -> bool {
    let script = r#"
$pinnedDir = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
$targetLnk = Join-Path (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs') 'STRYX.lnk'
if (Test-Path (Join-Path $pinnedDir 'STRYX.lnk')) { Write-Output 'PINNED'; exit 0 }
try {
  $shell = New-Object -ComObject Shell.Application
  $folder = $shell.NameSpace((Split-Path $targetLnk))
  $item = $folder.ParseName((Split-Path $targetLnk -Leaf))
  foreach ($verb in $item.Verbs()) {
    $n = ($verb.Name -replace '&','').ToLowerInvariant()
    if ($n -like '*pin to taskbar*' -or $n -like '*épingler à la barre des tâches*' -or $n -like '*epingler a la barre des taches*') {
      $verb.DoIt()
      Start-Sleep -Milliseconds 400
      break
    }
  }
} catch {}
if (Test-Path (Join-Path $pinnedDir 'STRYX.lnk')) { Write-Output 'PINNED' } else { Write-Output 'BLOCKED' }
"#;
    let Ok(out) = std::process::Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return false;
    };
    String::from_utf8_lossy(&out.stdout).contains("PINNED")
}
