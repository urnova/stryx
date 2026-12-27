#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

fn main() {
    let purge = std::env::args().any(|a| a == "--purge");
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    if local.is_empty() {
        return;
    }
    let install_dir = PathBuf::from(local).join("STRYX");

    // Remove registry keys
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let _ = hkcu.delete_subkey_all(r"Software\Classes\stryx");
    let _ = hkcu.delete_subkey_all(r"Software\Classes\STRYXHTML");
    let _ = hkcu.delete_subkey_all(r"Software\Clients\StartMenuInternet\STRYX");
    let _ = hkcu.delete_subkey_all(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\STRYX");
    if let Ok(reg_apps) = hkcu.open_subkey_with_flags(r"Software\RegisteredApplications", winreg::enums::KEY_SET_VALUE) {
        let _ = reg_apps.delete_value("STRYX");
    }

    // Remove shortcuts
    if let Ok(userprofile) = std::env::var("USERPROFILE") {
        let desktop_lnk = PathBuf::from(&userprofile).join("Desktop").join("STRYX.lnk");
        let _ = fs::remove_file(desktop_lnk);
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        let start_lnk = PathBuf::from(&appdata)
            .join(r"Microsoft\Windows\Start Menu\Programs\STRYX.lnk");
        let _ = fs::remove_file(start_lnk);
    }

    if purge {
        // Schedule self-delete of install_dir after exiting
        let cmd = format!(
            "Start-Sleep -Milliseconds 500; Remove-Item -LiteralPath '{}' -Recurse -Force -ErrorAction SilentlyContinue",
            install_dir.display().to_string().replace('\'', "''")
        );
        let _ = std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &cmd])
            .spawn();
    } else {
        let _ = fs::remove_file(install_dir.join("stryx.exe"));
        let _ = rfd::MessageDialog::new()
            .set_title("STRYX Uninstall")
            .set_description("STRYX a été désinstallé. Vos favoris et paramètres ont été conservés dans %LOCALAPPDATA%\\STRYX.")
            .show();
    }
}
