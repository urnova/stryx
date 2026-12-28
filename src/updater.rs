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

pub fn check_latest_release(current_version: &str, channel: &str) -> UpdaterState {
    let url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases?per_page=20");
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

    let releases: Vec<GhRelease> = match response.body_mut().read_json() {
        Ok(r) => r,
        Err(e) => {
            return UpdaterState::Error {
                message: format!("Réponse GitHub invalide : {e}"),
            }
        }
    };

    let cur = Version::parse(current_version.trim_start_matches('v'))
        .unwrap_or_else(|_| Version::new(0, 3, 0));

    let Some((release, latest)) = select_best_release(&releases, &cur, channel) else {
        return UpdaterState::UpToDate;
    };

    let preferred = release
        .assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("STRYX-Setup-x64.exe"))
        .or_else(|| release.assets.iter().find(|a| a.name.ends_with(".exe")));

    match preferred {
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
        GhRelease {
            tag_name: tag.into(),
            body: None,
            prerelease,
            draft,
            assets: vec![GhAsset {
                name: "STRYX-Setup-x64.exe".into(),
                browser_download_url: format!("https://example.com/{tag}/STRYX-Setup-x64.exe"),
            }],
        }
    }

    #[test]
    fn stable_channel_skips_prereleases() {
        let cur = Version::parse("0.3.0").unwrap();
        let list = vec![
            mk_rel("v0.4.0-beta.1", true, false),
            mk_rel("v0.3.1", false, false),
            mk_rel("v0.5.0", false, true), // draft ignored
        ];
        let picked = select_best_release(&list, &cur, "stable").unwrap();
        assert_eq!(picked.1.to_string(), "0.3.1");
    }

    #[test]
    fn beta_channel_picks_highest_semver_including_prerelease() {
        let cur = Version::parse("0.3.0").unwrap();
        let list = vec![
            mk_rel("v0.4.0-beta.1", true, false),
            mk_rel("v0.3.1", false, false),
        ];
        let picked = select_best_release(&list, &cur, "beta").unwrap();
        assert_eq!(picked.1.to_string(), "0.4.0-beta.1");

        let list_with_final = vec![
            mk_rel("v0.4.0-beta.1", true, false),
            mk_rel("v0.4.0", false, false),
        ];
        let picked2 = select_best_release(&list_with_final, &cur, "beta").unwrap();
        assert_eq!(picked2.1.to_string(), "0.4.0");
    }
}
