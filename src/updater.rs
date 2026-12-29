use semver::Version;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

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
        is_prerelease: bool,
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

#[derive(Debug, Clone, Deserialize)]
pub struct GhRelease {
    pub tag_name: String,
    pub body: Option<String>,
    #[serde(default)]
    pub prerelease: bool,
    #[serde(default)]
    pub draft: bool,
    pub assets: Vec<GhAsset>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GhAsset {
    pub name: String,
    pub browser_download_url: String,
}

/// Explicitly select Windows NativeTls (Schannel) because ureq 3 defaults to Rustls.
pub fn http_agent() -> ureq::Agent {
    let tls = ureq::tls::TlsConfig::builder()
        .provider(ureq::tls::TlsProvider::NativeTls)
        .root_certs(ureq::tls::RootCerts::PlatformVerifier)
        .build();
    ureq::Agent::config_builder()
        .tls_config(tls)
        .timeout_global(Some(Duration::from_secs(25)))
        .build()
        .new_agent()
}

pub fn select_best_release<'a>(
    releases: &'a [GhRelease],
    current: &Version,
    channel: &str,
) -> Option<(&'a GhRelease, Version)> {
    let allow_beta = channel.eq_ignore_ascii_case("beta");
    let mut best: Option<(&'a GhRelease, Version)> = None;

    for rel in releases {
        if rel.draft {
            continue;
        }
        if !allow_beta && rel.prerelease {
            continue;
        }
        let Ok(ver) = Version::parse(rel.tag_name.trim_start_matches('v')) else {
            continue;
        };
        if ver <= *current {
            continue;
        }
        if best.as_ref().map(|(_, bv)| ver > *bv).unwrap_or(true) {
            best = Some((rel, ver));
        }
    }
    best
}

pub fn pick_installer_asset(assets: &[GhAsset]) -> Option<&GhAsset> {
    assets
        .iter()
        .find(|a| {
            let lc = a.name.to_lowercase();
            lc.starts_with("stryx-setup-") && lc.ends_with(".exe")
        })
        .or_else(|| assets.iter().find(|a| a.name.ends_with(".exe")))
}

pub fn check_latest_release(current_version: &str, channel: &str) -> UpdaterState {
    let agent = http_agent();
    let url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases?per_page=20");
    let resp = agent
        .get(&url)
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

    let releases: Vec<GhRelease> = match response.body_mut().read_json() {
        Ok(r) => r,
        Err(e) => {
            return UpdaterState::Error {
                message: format!("Réponse GitHub invalide : {e}"),
            }
        }
    };

    let cur = Version::parse(current_version.trim_start_matches('v'))
        .unwrap_or_else(|_| Version::new(0, 4, 0));

    let Some((release, latest)) = select_best_release(&releases, &cur, channel) else {
        return UpdaterState::UpToDate;
    };

    match pick_installer_asset(&release.assets) {
        Some(asset) => UpdaterState::Available {
            version: latest.to_string(),
            notes: release.body.clone().unwrap_or_default(),
            download_url: asset.browser_download_url.clone(),
            asset_name: asset.name.clone(),
            is_prerelease: release.prerelease,
        },
        None => UpdaterState::Error {
            message: format!("Release v{latest} trouvée sans installateur Windows."),
        },
    }
}

pub fn updates_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("updates")
}

/// Remove installers that are already installed (<= current_version) or stale .part files.
pub fn cleanup_old_installers(updates_dir: &Path, current_version: &str) {
    let Ok(cur) = Version::parse(current_version.trim_start_matches('v')) else { return };
    let Ok(entries) = fs::read_dir(updates_dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let lc = name.to_lowercase();
        if lc.ends_with(".part") {
            let _ = fs::remove_file(entry.path());
            continue;
        }
        if let Some(ver_str) = extract_setup_version(&name) {
            if let Ok(ver) = Version::parse(&ver_str) {
                if ver <= cur {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
    }
}

/// Return the highest already-downloaded installer strictly newer than `current_version`.
pub fn find_cached_newer_installer(
    updates_dir: &Path,
    current_version: &str,
    channel: &str,
) -> Option<(String, PathBuf)> {
    let cur = Version::parse(current_version.trim_start_matches('v')).ok()?;
    let allow_beta = channel.eq_ignore_ascii_case("beta");
    let entries = fs::read_dir(updates_dir).ok()?;
    let mut best: Option<(Version, PathBuf)> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let meta = fs::metadata(&path).ok()?;
        if meta.len() < 3_000_000 {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(ver_str) = extract_setup_version(&name) else { continue };
        let Ok(ver) = Version::parse(&ver_str) else { continue };
        if !allow_beta && !ver.pre.is_empty() {
            continue;
        }
        if ver <= cur {
            continue;
        }
        if best.as_ref().map(|(bv, _)| ver > *bv).unwrap_or(true) {
            best = Some((ver, path));
        }
    }
    best.map(|(v, p)| (v.to_string(), p))
}

fn extract_setup_version(filename: &str) -> Option<String> {
    let lc = filename.to_lowercase();
    let rest = lc.strip_prefix("stryx-setup-")?;
    let ver = rest.strip_suffix("-x64.exe")?;
    Some(ver.to_string())
}

pub fn download_asset<F: Fn(u8)>(
    download_url: &str,
    asset_name: &str,
    updates_dir: &Path,
    on_progress: F,
) -> Result<PathBuf, String> {
    fs::create_dir_all(updates_dir).map_err(|e| e.to_string())?;
    let dest = updates_dir.join(asset_name);
    let part = updates_dir.join(format!("{asset_name}.part"));

    let agent = http_agent();
    let mut resp = agent
        .get(download_url)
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
    let mut file = File::create(&part).map_err(|e| e.to_string())?;
    let mut buf = [0u8; 32 * 1024];
    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 0;

    loop {
        let n = reader.read(&mut buf).map_err(|e| {
            let _ = fs::remove_file(&part);
            e.to_string()
        })?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n]).map_err(|e| {
            let _ = fs::remove_file(&part);
            e.to_string()
        })?;
        downloaded += n as u64;
        if total > 0 {
            let pct = ((downloaded as f64 / total as f64) * 100.0).min(100.0) as u8;
            if pct != last_pct {
                last_pct = pct;
                on_progress(pct);
            }
        }
    }
    let _ = file.flush();
    drop(file);
    if downloaded < 3_000_000 || (total > 0 && downloaded != total) {
        let _ = fs::remove_file(&part);
        return Err("Téléchargement incomplet de l'installateur.".into());
    }
    if dest.exists() {
        let _ = fs::remove_file(&dest);
    }
    fs::rename(&part, &dest).map_err(|e| e.to_string())?;
    on_progress(100);
    Ok(dest)
}

pub fn launch_update_installer(downloaded_path: &Path) -> Result<(), String> {
    std::process::Command::new(downloaded_path)
        .arg("--silent")
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_rel(tag: &str, prerelease: bool, draft: bool) -> GhRelease {
        let ver = tag.trim_start_matches('v');
        GhRelease {
            tag_name: tag.into(),
            body: None,
            prerelease,
            draft,
            assets: vec![GhAsset {
                name: format!("STRYX-Setup-{ver}-x64.exe"),
                browser_download_url: format!("https://example.com/{tag}/STRYX-Setup-{ver}-x64.exe"),
            }],
        }
    }

    #[test]
    fn stable_channel_skips_prereleases() {
        let cur = Version::parse("0.4.0").unwrap();
        let list = vec![
            mk_rel("v0.5.0-beta.1", true, false),
            mk_rel("v0.4.1", false, false),
            mk_rel("v0.6.0", false, true),
        ];
        let picked = select_best_release(&list, &cur, "stable").unwrap();
        assert_eq!(picked.1.to_string(), "0.4.1");
        assert_eq!(
            pick_installer_asset(&picked.0.assets).unwrap().name,
            "STRYX-Setup-0.4.1-x64.exe"
        );
    }

    #[test]
    fn beta_channel_picks_highest_semver_including_prerelease() {
        let cur = Version::parse("0.4.0").unwrap();
        let list = vec![
            mk_rel("v0.5.0-beta.1", true, false),
            mk_rel("v0.4.1", false, false),
        ];
        let picked = select_best_release(&list, &cur, "beta").unwrap();
        assert_eq!(picked.1.to_string(), "0.5.0-beta.1");

        let list_with_final = vec![
            mk_rel("v0.5.0-beta.1", true, false),
            mk_rel("v0.5.0", false, false),
        ];
        let picked2 = select_best_release(&list_with_final, &cur, "beta").unwrap();
        assert_eq!(picked2.1.to_string(), "0.5.0");
    }

    #[test]
    fn http_agent_initializes_with_native_tls() {
        let _agent = http_agent();
    }

    #[test]
    fn extracts_setup_versions_and_skips_bad_names() {
        assert_eq!(extract_setup_version("STRYX-Setup-0.10.3-x64.exe"), Some("0.10.3".into()));
        assert_eq!(extract_setup_version("STRYX-Setup-0.11.0-beta.1-x64.exe"), Some("0.11.0-beta.1".into()));
        assert_eq!(extract_setup_version("STRYX-Setup-0.10.3-x64.exe.part"), None);
        assert_eq!(extract_setup_version("other.exe"), None);
    }

    #[test]
    fn checks_github_releases_with_platform_certs() {
        let res = check_latest_release("0.8.0", "stable");
        if let UpdaterState::Error { message } = &res {
            panic!("GitHub updater TLS/HTTP failed: {message}");
        }
    }
}
