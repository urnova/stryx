#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::{Path, PathBuf};
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

const STRYX_EXE: &[u8] = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/target/release/stryx.exe"));
const UNINSTALL_EXE: &[u8] = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/target/release/stryx-uninstall.exe"));
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

fn main() {
    let silent = std::env::args().any(|a| a == "--silent" || a == "/S");

    if !silent {
        let res = rfd::MessageDialog::new()
            .set_title("Installer STRYX Browser")
            .set_description(&format!(
                "Installer STRYX Browser v{APP_VERSION} pour votre compte Windows ?\n\n\
                Emplacement : %LOCALAPPDATA%\\STRYX\n\
                Inclut : raccourci Bureau, Menu Démarrer, protocole stryx:// et mises à jour automatiques."
            ))
            .set_buttons(rfd::MessageButtons::OkCancel)
            .show();
        if res != rfd::MessageDialogResult::Ok {
            return;
        }
    }

    let Ok(local) = std::env::var("LOCALAPPDATA") else { return };
    let install_dir = PathBuf::from(local).join("STRYX");
    if fs::create_dir_all(&install_dir).is_err() {
        return;
    }

    let exe_path = install_dir.join("stryx.exe");
    let uninstall_path = install_dir.join("uninstall.exe");

    // Terminate running STRYX before overwriting
    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/IM", "stryx.exe"])
        .status();

    if let Err(err) = fs::write(&exe_path, STRYX_EXE) {
        if !silent {
            let _ = rfd::MessageDialog::new()
                .set_title("Erreur d'installation")
                .set_description(&format!("Impossible d'écrire stryx.exe : {err}"))
                .show();
        }
        return;
    }
    let _ = fs::write(&uninstall_path, UNINSTALL_EXE);

    register_windows_integration(&exe_path, &uninstall_path, &install_dir);
    create_shortcuts(&exe_path);

    let _ = std::process::Command::new(&exe_path).spawn();
}

fn register_windows_integration(exe_path: &Path, uninstall_path: &Path, install_dir: &Path) {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let exe_str = exe_path.to_string_lossy().to_string();
    let cmd = format!("\"{exe_str}\" \"%1\"");

    // Custom protocol stryx://
    if let Ok((key, _)) = hkcu.create_subkey(r"Software\Classes\stryx") {
        let _ = key.set_value("", &"URL:STRYX Protocol");
        let _ = key.set_value("URL Protocol", &"");
        if let Ok((ic, _)) = key.create_subkey("DefaultIcon") {
            let _ = ic.set_value("", &format!("{exe_str},0"));
        }
        if let Ok((sc, _)) = key.create_subkey(r"shell\open\command") {
            let _ = sc.set_value("", &cmd);
        }
    }

    // URL/HTML ProgID
    if let Ok((key, _)) = hkcu.create_subkey(r"Software\Classes\STRYXHTML") {
        let _ = key.set_value("", &"STRYX Web Document");
        if let Ok((ic, _)) = key.create_subkey("DefaultIcon") {
            let _ = ic.set_value("", &format!("{exe_str},0"));
        }
        if let Ok((sc, _)) = key.create_subkey(r"shell\open\command") {
            let _ = sc.set_value("", &cmd);
        }
    }

    // StartMenuInternet / Default Apps registration
    let client_path = r"Software\Clients\StartMenuInternet\STRYX";
    if let Ok((key, _)) = hkcu.create_subkey(client_path) {
        let _ = key.set_value("", &"STRYX");
        if let Ok((ic, _)) = key.create_subkey("DefaultIcon") {
            let _ = ic.set_value("", &format!("{exe_str},0"));
        }
        if let Ok((sc, _)) = key.create_subkey(r"shell\open\command") {
            let _ = sc.set_value("", &format!("\"{exe_str}\""));
        }
        if let Ok((cap, _)) = key.create_subkey("Capabilities") {
            let _ = cap.set_value("ApplicationName", &"STRYX");
            let _ = cap.set_value("ApplicationDescription", &"Un navigateur Rust natif avec son propre ciel");
            let _ = cap.set_value("ApplicationIcon", &format!("{exe_str},0"));
            if let Ok((ua, _)) = cap.create_subkey("URLAssociations") {
                let _ = ua.set_value("http", &"STRYXHTML");
                let _ = ua.set_value("https", &"STRYXHTML");
                let _ = ua.set_value("stryx", &"STRYXHTML");
            }
            if let Ok((fa, _)) = cap.create_subkey("FileAssociations") {
                let _ = fa.set_value(".htm", &"STRYXHTML");
                let _ = fa.set_value(".html", &"STRYXHTML");
            }
        }
    }

    if let Ok((reg_apps, _)) = hkcu.create_subkey(r"Software\RegisteredApplications") {
        let _ = reg_apps.set_value("STRYX", &r"Software\Clients\StartMenuInternet\STRYX\Capabilities");
    }

    // Add / Remove Programs
    if let Ok((uninst, _)) = hkcu.create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\STRYX") {
        let _ = uninst.set_value("DisplayName", &"STRYX Browser");
        let _ = uninst.set_value("DisplayVersion", &APP_VERSION);
        let _ = uninst.set_value("Publisher", &"Astral");
        let _ = uninst.set_value("DisplayIcon", &format!("{exe_str},0"));
        let _ = uninst.set_value("InstallLocation", &install_dir.to_string_lossy().to_string());
        let _ = uninst.set_value("UninstallString", &format!("\"{}\"", uninstall_path.to_string_lossy()));
        let _ = uninst.set_value("NoModify", &1u32);
        let _ = uninst.set_value("NoRepair", &1u32);
    }
}

fn create_shortcuts(exe_path: &Path) {
    let exe_esc = exe_path.to_string_lossy().replace('\'', "''");
    let script = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
        foreach ($p in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {{ \
          $lnk = $ws.CreateShortcut((Join-Path $p 'STRYX.lnk')); \
          $lnk.TargetPath = '{exe_esc}'; \
          $lnk.IconLocation = '{exe_esc},0'; \
          $lnk.Description = 'STRYX Browser'; \
          $lnk.Save(); \
        }}"
    );
    let _ = std::process::Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
        .status();
}

