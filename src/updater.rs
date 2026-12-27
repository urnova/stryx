use semver::Version;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub const GITHUB_REPO: &str = "urnova/stryx";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum UpdaterState {
    Idle,
    Checking,
    UpToDate,
    Available {
        version: String,
        notes: String,
        download_url: String,
        asset_name: String,
    },
    Downloading {
        version: String,
        progress: u8,
    },
    Ready {
        version: String,
        installer_path: String,
    },
    Error {
        message: String,
    },
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    body: Option<String>,
    assets: Vec<GhAsset>,
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
}

pub fn check_latest_release(current_version: &str) -> UpdaterState {
    let url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases/latest");
    let resp = ureq::get(&url)
        .header("User-Agent", &format!("STRYX/{current_version}"))
        .header("Accept", "application/vnd.github+json")
        .call();

    let mut response = match resp {
        Ok(r) => r,
        Err(e) => {
            return UpdaterState::Error {
                message: format!("Impossible de contacter GitHub : {e}"),
            }
        }
    };

    let release: GhRelease = match response.body_mut().read_json() {
        Ok(r) => r,
        Err(e) => {
            return UpdaterState::Error {
                message: format!("Réponse GitHub invalide : {e}"),
            }
        }
    };

    let latest_clean = release.tag_name.trim_start_matches('v').to_string();
    let cur = Version::parse(current_version.trim_start_matches('v')).unwrap_or_else(|_| Version::new(0, 1, 0));
    let latest = match Version::parse(&latest_clean) {
        Ok(v) => v,
        Err(_) => return UpdaterState::UpToDate,
    };

    if latest <= cur {
        return UpdaterState::UpToDate;
    }

    let preferred = release
        .assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("stryx-portable-x64.exe"))
        .or_else(|| release.assets.iter().find(|a| a.name.eq_ignore_ascii_case("STRYX-Setup-x64.exe")))
        .or_else(|| release.assets.iter().find(|a| a.name.ends_with(".exe")));

    match preferred {
        Some(asset) => UpdaterState::Available {
            version: latest_clean,
            notes: release.body.unwrap_or_default(),
            download_url: asset.browser_download_url.clone(),
            asset_name: asset.name.clone(),
        },
        None => UpdaterState::Error {
            message: format!("Release v{latest_clean} trouvée sans exécutable Windows."),
        },
    }
}

pub fn download_asset<F: Fn(u8)>(
    download_url: &str,
    asset_name: &str,
    updates_dir: &Path,
    on_progress: F,
) -> Result<PathBuf, String> {
    fs::create_dir_all(updates_dir).map_err(|e| e.to_string())?;
    let dest = updates_dir.join(asset_name);

    let mut resp = ureq::get(download_url)
        .header("User-Agent", "STRYX-Updater")
        .call()
        .map_err(|e| format!("Échec du téléchargement : {e}"))?;

    let total = resp
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);

    let mut reader = resp.body_mut().as_reader();
    let mut file = File::create(&dest).map_err(|e| e.to_string())?;
    let mut buf = [0u8; 32 * 1024];
    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 0;

    loop {
        let n = reader.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        downloaded += n as u64;
        if total > 0 {
            let pct = ((downloaded as f64 / total as f64) * 100.0).min(100.0) as u8;
            if pct != last_pct {
                last_pct = pct;
                on_progress(pct);
            }
        }
    }
    on_progress(100);
    Ok(dest)
}

pub fn launch_update_installer(downloaded_path: &Path) -> Result<(), String> {
    let name = downloaded_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_lowercase();

    if name.contains("setup") {
        std::process::Command::new(downloaded_path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    // Portable self-replace via helper process waiting for current PID to exit
    let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let pid = std::process::id();
    let ps_script = format!(
        "Wait-Process -Id {pid} -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 300; Copy-Item -LiteralPath '{}' -Destination '{}' -Force; Start-Process -FilePath '{}'",
        downloaded_path.display().to_string().replace('\'', "''"),
        current_exe.display().to_string().replace('\'', "''"),
        current_exe.display().to_string().replace('\'', "''"),
    );
    std::process::Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_script])
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_works() {
        let cur = Version::parse("0.1.0").unwrap();
        let next = Version::parse("0.2.0").unwrap();
        assert!(next > cur);
    }
}

