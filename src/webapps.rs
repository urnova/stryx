use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebAppEntry {
    pub id: String,
    pub name: String,
    pub url: String,
    pub icon_path: Option<String>,
    pub icon_data: Option<String>,
    pub installed_at: String,
}

pub fn load_web_apps(data_dir: &Path) -> Vec<WebAppEntry> {
    let p = data_dir.join("web_apps.json");
    let Ok(raw) = fs::read_to_string(&p) else { return Vec::new() };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn save_web_apps(data_dir: &Path, apps: &[WebAppEntry]) {
    let p = data_dir.join("web_apps.json");
    if let Ok(text) = serde_json::to_string_pretty(apps) {
        let _ = fs::write(p, text);
    }
}

pub fn sanitize_app_slug(name: &str) -> String {
    let mut out = String::new();
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch == '-' || ch == '_' || ch == ' ') && !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let s = out.trim_matches('-').to_string();
    if s.is_empty() { "webapp".into() } else { s }
}

/// Build a valid Windows .ICO container wrapping a PNG image payload (Vista+ standard).
pub fn wrap_png_as_ico(png_bytes: &[u8]) -> Vec<u8> {
    let mut ico = Vec::with_capacity(22 + png_bytes.len());
    // ICONDIR (6 bytes)
    ico.extend_from_slice(&0u16.to_le_bytes()); // reserved
    ico.extend_from_slice(&1u16.to_le_bytes()); // type = icon
    ico.extend_from_slice(&1u16.to_le_bytes()); // count = 1
    // ICONDIRENTRY (16 bytes): width=0(256), height=0(256), colors=0, reserved=0, planes=1, bpp=32
    ico.push(0);
    ico.push(0);
    ico.push(0);
    ico.push(0);
    ico.extend_from_slice(&1u16.to_le_bytes());
    ico.extend_from_slice(&32u16.to_le_bytes());
    ico.extend_from_slice(&(png_bytes.len() as u32).to_le_bytes());
    ico.extend_from_slice(&22u32.to_le_bytes()); // image offset
    ico.extend_from_slice(png_bytes);
    ico
}

fn fetch_site_icon_png(url_str: &str) -> Option<Vec<u8>> {
    let domain = crate::protocol::extract_domain(url_str);
    if domain.is_empty() || domain == "stryx.localhost" {
        return None;
    }
    let icon_url = format!(
        "https://www.google.com/s2/favicons?sz=128&domain={}",
        url::form_urlencoded::byte_serialize(domain.as_bytes()).collect::<String>()
    );
    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(6)))
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .root_certs(RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
        .new_agent();
    let resp = agent.get(&icon_url).call().ok()?;
    let mut buf = Vec::new();
    use std::io::Read;
    resp.into_body().into_reader().take(256_000).read_to_end(&mut buf).ok()?;
    // Verify PNG signature
    if buf.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
        Some(buf)
    } else {
        None
    }
}

fn base64_png_data_uri(png: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((png.len() + 2) / 3 * 4 + 22);
    out.push_str("data:image/png;base64,");
    for chunk in png.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((n >> 6) & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(n & 63) as usize] as char } else { '=' });
    }
    out
}

fn ps_escape(s: &str) -> String {
    s.replace('\'', "''")
}

pub fn create_windows_shortcuts(app: &WebAppEntry) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| format!("Chemin stryx.exe introuvable: {e}"))?;
    let exe_str = exe.to_string_lossy().to_string();
    let ico_str = app.icon_path.clone().unwrap_or_else(|| exe_str.clone());
    let safe_name = app
        .name
        .chars()
        .filter(|c| !matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect::<String>()
        .trim()
        .to_string();
    let link_name = if safe_name.is_empty() { "STRYX App".into() } else { safe_name };
    let args = format!(
        "--app=\"{}\" --app-name=\"{}\" --app-icon=\"{}\"",
        app.url.replace('"', ""),
        link_name.replace('"', ""),
        ico_str.replace('"', "")
    );
    let script = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
         $desk = [Environment]::GetFolderPath('Desktop'); \
         $smDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'STRYX Apps'; \
         New-Item -ItemType Directory -Path $smDir -Force | Out-Null; \
         foreach ($dir in @($desk, $smDir)) {{ \
           $lnk = $ws.CreateShortcut((Join-Path $dir '{}.lnk')); \
           $lnk.TargetPath = '{}'; \
           $lnk.Arguments = '{}'; \
           $lnk.IconLocation = '{},0'; \
           $lnk.Description = 'Application Web STRYX — {}'; \
           $lnk.Save(); \
         }}",
        ps_escape(&link_name),
        ps_escape(&exe_str),
        ps_escape(&args),
        ps_escape(&ico_str),
        ps_escape(&link_name),
    );
    use std::os::windows::process::CommandExt;
    let status = std::process::Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
        .creation_flags(0x0800_0000)
        .status()
        .map_err(|e| format!("Création raccourci échouée: {e}"))?;
    if !status.success() {
        return Err("PowerShell n'a pas pu créer le raccourci Windows.".into());
    }
    Ok(())
}

pub fn remove_windows_shortcuts(app_name: &str) {
    let safe_name: String = app_name
        .chars()
        .filter(|c| !matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect::<String>()
        .trim()
        .to_string();
    if safe_name.is_empty() {
        return;
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let _ = fs::remove_file(PathBuf::from(&profile).join("Desktop").join(format!("{safe_name}.lnk")));
        let _ = fs::remove_file(PathBuf::from(&profile).join("OneDrive/Desktop").join(format!("{safe_name}.lnk")));
        let _ = fs::remove_file(PathBuf::from(&profile).join("OneDrive/Bureau").join(format!("{safe_name}.lnk")));
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        let _ = fs::remove_file(
            PathBuf::from(&appdata)
                .join("Microsoft/Windows/Start Menu/Programs/STRYX Apps")
                .join(format!("{safe_name}.lnk")),
        );
    }
    // Also resolve localized Desktop / Start Menu via .NET Environment::GetFolderPath (handles redirected OneDrive Desktop)
    let script = format!(
        "$d = [Environment]::GetFolderPath('Desktop'); \
         $p = Join-Path ([Environment]::GetFolderPath('Programs')) 'STRYX Apps'; \
         Remove-Item -LiteralPath (Join-Path $d '{}.lnk') -Force -ErrorAction SilentlyContinue; \
         Remove-Item -LiteralPath (Join-Path $p '{}.lnk') -Force -ErrorAction SilentlyContinue;",
        ps_escape(&safe_name),
        ps_escape(&safe_name),
    );
    use std::os::windows::process::CommandExt;
    let _ = std::process::Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
        .creation_flags(0x0800_0000)
        .status();
}

/// Normalizes any site URL to its clean base origin root (`https://music.youtube.com/`),
/// preventing WebApps from installing onto a playlist/video/article subpath.
pub fn normalize_webapp_root_url(raw_url: &str) -> Result<String, String> {
    let trimmed = raw_url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("Seules les URLs http:// ou https:// peuvent être installées comme application.".into());
    }
    let parsed = url::Url::parse(trimmed).map_err(|e| format!("URL invalide : {e}"))?;
    let host = parsed.host_str().ok_or("Domaine introuvable.")?;
    let mut root = format!("{}://{host}", parsed.scheme());
    if let Some(port) = parsed.port() {
        let is_default = (parsed.scheme() == "https" && port == 443)
            || (parsed.scheme() == "http" && port == 80);
        if !is_default {
            root.push_str(&format!(":{port}"));
        }
    }
    root.push('/');
    Ok(root)
}

/// Derives a clean brand/site name from the base URL (never a playlist or video title).
pub fn default_webapp_name(raw_url: &str) -> String {
    let dom = crate::protocol::extract_domain(raw_url).to_ascii_lowercase();
    let clean = dom.strip_prefix("www.").unwrap_or(&dom);
    let known = match clean {
        "music.youtube.com" => Some("YouTube Music"),
        "youtube.com" | "m.youtube.com" => Some("YouTube"),
        "open.spotify.com" | "spotify.com" => Some("Spotify"),
        "discord.com" => Some("Discord"),
        "github.com" => Some("GitHub"),
        "twitch.tv" => Some("Twitch"),
        "deezer.com" => Some("Deezer"),
        "soundcloud.com" => Some("SoundCloud"),
        "music.apple.com" => Some("Apple Music"),
        "mail.google.com" => Some("Gmail"),
        "drive.google.com" => Some("Google Drive"),
        "calendar.google.com" => Some("Google Agenda"),
        "docs.google.com" => Some("Google Docs"),
        "outlook.live.com" => Some("Outlook"),
        "web.whatsapp.com" => Some("WhatsApp"),
        "web.telegram.org" => Some("Telegram"),
        "chatgpt.com" => Some("ChatGPT"),
        "x.com" | "twitter.com" => Some("X"),
        "reddit.com" => Some("Reddit"),
        "netflix.com" => Some("Netflix"),
        "notion.so" => Some("Notion"),
        "figma.com" => Some("Figma"),
        _ => None,
    };
    if let Some(name) = known {
        return name.into();
    }
    let label = clean.split('.').next().unwrap_or(clean);
    let mut chars = label.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        None => "WebApp".into(),
    }
}

pub fn install_web_app(data_dir: &Path, raw_name: &str, raw_url: &str) -> Result<WebAppEntry, String> {
    let url = normalize_webapp_root_url(raw_url)?;
    let name = if raw_name.trim().is_empty() {
        default_webapp_name(&url)
    } else {
        raw_name.trim().to_string()
    };
    let slug = sanitize_app_slug(&name);
    let app_dir = data_dir.join("apps").join(&slug);
    let _ = fs::create_dir_all(&app_dir);

    let (icon_path, icon_data) = if let Some(png) = fetch_site_icon_png(&url) {
        let ico_file = app_dir.join("app.ico");
        let _ = fs::write(&ico_file, wrap_png_as_ico(&png));
        let _ = fs::write(app_dir.join("app.png"), &png);
        (
            Some(ico_file.to_string_lossy().to_string()),
            Some(base64_png_data_uri(&png)),
        )
    } else {
        (None, None)
    };

    let entry = WebAppEntry {
        id: slug,
        name,
        url,
        icon_path,
        icon_data,
        installed_at: chrono::Local::now().to_rfc3339(),
    };
    let _ = create_windows_shortcuts(&entry);
    Ok(entry)
}

pub fn launch_web_app(app: &WebAppEntry) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| format!("stryx.exe introuvable: {e}"))?;
    let mut cmd = std::process::Command::new(exe);
    cmd.arg(format!("--app={}", app.url));
    cmd.arg(format!("--app-name={}", app.name));
    if let Some(ico) = &app.icon_path {
        cmd.arg(format!("--app-icon={ico}"));
    }
    cmd.spawn().map_err(|e| format!("Impossible de lancer l'application: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wraps_png_into_valid_ico_header() {
        let fake_png = [0x89u8, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        let ico = wrap_png_as_ico(&fake_png);
        assert_eq!(ico.len(), 22 + fake_png.len());
        assert_eq!(&ico[0..6], &[0, 0, 1, 0, 1, 0]);
        assert_eq!(&ico[22..], &fake_png);
    }

    #[test]
    fn sanitizes_app_slug_cleanly() {
        assert_eq!(sanitize_app_slug("YouTube Music"), "youtube-music");
        assert_eq!(sanitize_app_slug("  GitHub / Pro! "), "github-pro");
    }

    #[test]
    fn normalizes_webapp_root_and_brand_name() {
        let root = normalize_webapp_root_url("https://music.youtube.com/playlist?list=PL123456").unwrap();
        assert_eq!(root, "https://music.youtube.com/");
        assert_eq!(default_webapp_name(&root), "YouTube Music");
        assert_eq!(default_webapp_name("https://open.spotify.com/album/abc"), "Spotify");
        assert_eq!(default_webapp_name("https://www.exemple.fr/article/1"), "Exemple");
    }
}

