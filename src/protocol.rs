use std::borrow::Cow;
use std::fs;
use std::path::PathBuf;
use wry::http::{header::CONTENT_TYPE, Request, Response, StatusCode};

pub const INTERNAL_ORIGIN: &str = "http://stryx.localhost";

const BASE_CSS: &str = include_str!("../ui/shared/base.css");
const BRAND_JS: &str = include_str!("../ui/shared/brand.js");
const LIVE_STAGE_JS: &str = include_str!("../ui/shared/live_stage.js");
const AMBIENT_AUDIO_JS: &str = include_str!("../ui/shared/ambient_audio.js");
const CHROME_HTML: &str = include_str!("../ui/chrome.html");
const CHROME_CSS: &str = include_str!("../ui/chrome.css");
const CHROME_JS: &str = include_str!("../ui/chrome.js");
const NEWTAB_HTML: &str = include_str!("../ui/newtab.html");
const NEWTAB_CSS: &str = include_str!("../ui/newtab.css");
const NEWTAB_JS: &str = include_str!("../ui/newtab.js");
const SETTINGS_HTML: &str = include_str!("../ui/settings.html");
const SETTINGS_CSS: &str = include_str!("../ui/settings.css");
const SETTINGS_JS: &str = include_str!("../ui/settings.js");
const UPDATES_HTML: &str = include_str!("../ui/updates.html");
const UPDATES_CSS: &str = include_str!("../ui/updates.css");
const UPDATES_JS: &str = include_str!("../ui/updates.js");
const SIDEPANEL_HTML: &str = include_str!("../ui/sidepanel.html");
const SIDEPANEL_CSS: &str = include_str!("../ui/sidepanel.css");
const SIDEPANEL_JS: &str = include_str!("../ui/sidepanel.js");

const LOGO_SVG: &str = include_str!("../assets/logo.svg");
const ASTRAL_LOGO_SVG: &str = include_str!("../assets/astral-logo.svg");
const SELENE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-selene/open.jpg");
const SELENE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-selene/closed.jpg");
const VESPERA_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-vespera/open.jpg");
const VESPERA_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-vespera/closed.jpg");
const NYX_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-nyx/open.jpg");
const NYX_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-nyx/closed.jpg");
const KIRA_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-kira/open.jpg");
const KIRA_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-kira/closed.jpg");
const LYRA_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-lyra/open.jpg");
const LYRA_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-lyra/closed.jpg");
const NOVA_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-nova/open.jpg");
const NOVA_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-nova/closed.jpg");
const REN_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-ren/open.jpg");
const REN_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-ren/closed.jpg");
const KAGE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-kage/open.jpg");
const KAGE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-kage/closed.jpg");
const RAIDEN_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-raiden/open.jpg");
const RAIDEN_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-raiden/closed.jpg");
const ORION_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-orion/open.jpg");
const ORION_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-orion/closed.jpg");
const SOLARIS_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-solaris/open.jpg");
const SOLARIS_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-solaris/closed.jpg");
const KURO_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-kuro/open.jpg");
const KURO_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-kuro/closed.jpg");
const BLACKHOLE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/cosmos-blackhole/open.jpg");
const SATURN_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/cosmos-saturn/open.jpg");
const EXOPLANET_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/cosmos-exoplanet/open.jpg");
const NEBULA_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/cosmos-nebula/open.jpg");
const ISS_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/cosmos-iss/open.jpg");
const STARSHIP_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/cosmos-starship/open.jpg");
const JUPITER_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/cosmos-jupiter/open.jpg");
const EARTH_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/cosmos-earth/open.jpg");
const TORII_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/scene-torii/open.jpg");
const CYBERCITY_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/scene-cybercity/open.jpg");
const FUJI_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/scene-fuji/open.jpg");

pub const SEARCH_THEME_JS: &str = include_str!("../ui/inject/search_theme.js");

pub fn is_safe_segment(s: &str) -> bool {
    !s.is_empty()
        && !s.contains("..")
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
}

pub fn serve(data_dir: PathBuf, request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let raw_path = request.uri().path();
    let path = raw_path.split('?').next().unwrap_or(raw_path);

    let (status, mime, body): (StatusCode, &str, Cow<'static, [u8]>) = match path {
        "/" | "/newtab" | "/newtab.html" => (StatusCode::OK, "text/html; charset=utf-8", Cow::Borrowed(NEWTAB_HTML.as_bytes())),
        "/newtab.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(NEWTAB_CSS.as_bytes())),
        "/newtab.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(NEWTAB_JS.as_bytes())),
        "/chrome" | "/chrome.html" => (StatusCode::OK, "text/html; charset=utf-8", Cow::Borrowed(CHROME_HTML.as_bytes())),
        "/chrome.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(CHROME_CSS.as_bytes())),
        "/chrome.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(CHROME_JS.as_bytes())),
        "/settings" | "/settings.html" => (StatusCode::OK, "text/html; charset=utf-8", Cow::Borrowed(SETTINGS_HTML.as_bytes())),
        "/settings.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(SETTINGS_CSS.as_bytes())),
        "/settings.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(SETTINGS_JS.as_bytes())),
        "/updates" | "/updates.html" => (StatusCode::OK, "text/html; charset=utf-8", Cow::Borrowed(UPDATES_HTML.as_bytes())),
        "/updates.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(UPDATES_CSS.as_bytes())),
        "/updates.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(UPDATES_JS.as_bytes())),
        "/sidepanel" | "/sidepanel.html" => (StatusCode::OK, "text/html; charset=utf-8", Cow::Borrowed(SIDEPANEL_HTML.as_bytes())),
        "/sidepanel.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(SIDEPANEL_CSS.as_bytes())),
        "/sidepanel.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(SIDEPANEL_JS.as_bytes())),
        "/shared/base.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(BASE_CSS.as_bytes())),
        "/shared/brand.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(BRAND_JS.as_bytes())),
        "/shared/live_stage.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(LIVE_STAGE_JS.as_bytes())),
        "/shared/ambient_audio.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(AMBIENT_AUDIO_JS.as_bytes())),
        "/assets/logo.svg" => (StatusCode::OK, "image/svg+xml", Cow::Borrowed(LOGO_SVG.as_bytes())),
        "/assets/astral-logo.svg" => (StatusCode::OK, "image/svg+xml", Cow::Borrowed(ASTRAL_LOGO_SVG.as_bytes())),
        "/assets/themes/anime-selene/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(SELENE_OPEN_JPG)),
        "/assets/themes/anime-selene/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(SELENE_CLOSED_JPG)),
        "/assets/themes/anime-vespera/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(VESPERA_OPEN_JPG)),
        "/assets/themes/anime-vespera/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(VESPERA_CLOSED_JPG)),
        "/assets/themes/anime-nyx/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NYX_OPEN_JPG)),
        "/assets/themes/anime-nyx/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NYX_CLOSED_JPG)),
        "/assets/themes/anime-kira/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(KIRA_OPEN_JPG)),
        "/assets/themes/anime-kira/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(KIRA_CLOSED_JPG)),
        "/assets/themes/anime-lyra/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(LYRA_OPEN_JPG)),
        "/assets/themes/anime-lyra/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(LYRA_CLOSED_JPG)),
        "/assets/themes/anime-nova/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NOVA_OPEN_JPG)),
        "/assets/themes/anime-nova/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NOVA_CLOSED_JPG)),
        "/assets/themes/anime-ren/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(REN_OPEN_JPG)),
        "/assets/themes/anime-ren/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(REN_CLOSED_JPG)),
        "/assets/themes/anime-kage/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(KAGE_OPEN_JPG)),
        "/assets/themes/anime-kage/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(KAGE_CLOSED_JPG)),
        "/assets/themes/anime-raiden/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(RAIDEN_OPEN_JPG)),
        "/assets/themes/anime-raiden/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(RAIDEN_CLOSED_JPG)),
        "/assets/themes/anime-orion/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(ORION_OPEN_JPG)),
        "/assets/themes/anime-orion/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(ORION_CLOSED_JPG)),
        "/assets/themes/anime-solaris/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(SOLARIS_OPEN_JPG)),
        "/assets/themes/anime-solaris/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(SOLARIS_CLOSED_JPG)),
        "/assets/themes/anime-kuro/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(KURO_OPEN_JPG)),
        "/assets/themes/anime-kuro/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(KURO_CLOSED_JPG)),
        "/assets/themes/cosmos-blackhole/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(BLACKHOLE_OPEN_JPG)),
        "/assets/themes/cosmos-saturn/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(SATURN_OPEN_JPG)),
        "/assets/themes/cosmos-exoplanet/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(EXOPLANET_OPEN_JPG)),
        "/assets/themes/cosmos-nebula/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NEBULA_OPEN_JPG)),
        "/assets/themes/cosmos-iss/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(ISS_OPEN_JPG)),
        "/assets/themes/cosmos-starship/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(STARSHIP_OPEN_JPG)),
        "/assets/themes/cosmos-jupiter/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(JUPITER_OPEN_JPG)),
        "/assets/themes/cosmos-earth/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(EARTH_OPEN_JPG)),
        "/assets/themes/scene-torii/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(TORII_OPEN_JPG)),
        "/assets/themes/scene-cybercity/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CYBERCITY_OPEN_JPG)),
        "/assets/themes/scene-fuji/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(FUJI_OPEN_JPG)),
        "/assets/custom-wallpaper" => match fs::read(data_dir.join("custom-wallpaper")) {
            Ok(bytes) => {
                let mime = sniff_media_mime(&bytes);
                (StatusCode::OK, mime, Cow::Owned(bytes))
            }
            Err(_) => (StatusCode::NOT_FOUND, "text/plain", Cow::Borrowed(b"No custom wallpaper")),
        },
        "/assets/custom-wallpaper-closed" => match fs::read(data_dir.join("custom-wallpaper-closed")) {
            Ok(bytes) => {
                let mime = sniff_media_mime(&bytes);
                (StatusCode::OK, mime, Cow::Owned(bytes))
            }
            Err(_) => (StatusCode::NOT_FOUND, "text/plain", Cow::Borrowed(b"No closed frame")),
        },
        p if p.starts_with("/assets/user-themes/") => {
            let rest = &p["/assets/user-themes/".len()..];
            match rest.split_once('/') {
                Some((pack_id, filename)) if is_safe_segment(pack_id) && is_safe_segment(filename) => {
                    let target = data_dir.join("themes").join(pack_id).join(filename);
                    match fs::read(&target) {
                        Ok(bytes) => {
                            let mime = mime_for_ext_or_bytes(filename, &bytes);
                            (StatusCode::OK, mime, Cow::Owned(bytes))
                        }
                        Err(_) => (StatusCode::NOT_FOUND, "text/plain", Cow::Borrowed(b"Not found")),
                    }
                }
                _ => (StatusCode::BAD_REQUEST, "text/plain", Cow::Borrowed(b"Invalid path")),
            }
        }
        p if p.starts_with("/assets/user-sounds/") => {
            let filename = &p["/assets/user-sounds/".len()..];
            let decoded = url::form_urlencoded::parse(format!("f={filename}").as_bytes())
                .find(|(k, _)| k == "f")
                .map(|(_, v)| v.to_string())
                .unwrap_or_else(|| filename.to_string());
            if is_safe_segment(&decoded) {
                let target = data_dir.join("sounds").join(&decoded);
                match fs::read(&target) {
                    Ok(bytes) => {
                        let mime = mime_for_ext_or_bytes(&decoded, &bytes);
                        (StatusCode::OK, mime, Cow::Owned(bytes))
                    }
                    Err(_) => (StatusCode::NOT_FOUND, "text/plain", Cow::Borrowed(b"Not found")),
                }
            } else {
                (StatusCode::BAD_REQUEST, "text/plain", Cow::Borrowed(b"Invalid path"))
            }
        }
        _ => (StatusCode::NOT_FOUND, "text/plain; charset=utf-8", Cow::Borrowed(b"Not found")),
    };

    Response::builder()
        .status(status)
        .header(CONTENT_TYPE, mime)
        .body(body)
        .unwrap()
}

fn mime_for_ext_or_bytes(filename: &str, bytes: &[u8]) -> &'static str {
    let ext = filename.rsplit('.').next().unwrap_or("").to_lowercase();
    match ext.as_str() {
        "json" => "application/json; charset=utf-8",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "flac" => "audio/flac",
        "m4a" => "audio/mp4",
        "webm" => {
            if bytes.len() > 16 && bytes.windows(4).take(4096).any(|w| w == b"V_VP" || w == b"V_AV") {
                "video/webm"
            } else {
                "audio/webm"
            }
        }
        "mp4" => "video/mp4",
        "png" => "image/png",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "jpg" | "jpeg" => "image/jpeg",
        _ => sniff_media_mime(bytes),
    }
}

fn sniff_media_mime(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        "video/webm"
    } else if bytes.len() > 12 && &bytes[4..8] == b"ftyp" {
        "video/mp4"
    } else if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
        "image/png"
    } else if bytes.starts_with(&[0x47, 0x49, 0x46]) {
        "image/gif"
    } else if bytes.len() > 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else {
        "image/jpeg"
    }
}

pub fn display_to_internal_url(input: &str) -> Option<String> {
    let trimmed = input.trim();
    if let Some(rest) = trimmed.strip_prefix("stryx://") {
        let (path_part, hash_part) = match rest.split_once('#') {
            Some((p, h)) => (p.trim_end_matches('/'), format!("#{h}")),
            None => (rest.trim_end_matches('/'), String::new()),
        };
        let route = match path_part {
            "" | "newtab" | "home" => "/newtab",
            "settings" => "/settings",
            "updates" => "/settings#updates",
            "history" => "/settings#history",
            "bookmarks" => "/settings#bookmarks",
            "downloads" => "/settings#downloads",
            "extensions" => "/settings#extensions",
            _ => "/newtab",
        };
        return Some(format!("{INTERNAL_ORIGIN}{route}{hash_part}"));
    }
    None
}

pub fn internal_to_display_url(url: &str) -> String {
    if let Some(rest) = url.strip_prefix(INTERNAL_ORIGIN) {
        let path = rest.split('?').next().unwrap_or(rest);
        if path == "/" || path.starts_with("/newtab") {
            return "stryx://newtab".into();
        }
        if path.starts_with("/settings") {
            return format!("stryx://settings{}", extract_hash(rest));
        }
        if path.starts_with("/updates") {
            return "stryx://updates".into();
        }
    }
    url.to_string()
}

fn extract_hash(s: &str) -> &str {
    match s.find('#') {
        Some(i) => &s[i..],
        None => "",
    }
}

pub fn resolve_omnibox_input(input: &str, settings: &crate::state::Settings) -> String {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return format!("{INTERNAL_ORIGIN}/newtab");
    }
    if let Some(internal) = display_to_internal_url(trimmed) {
        return internal;
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        if settings.https_only && trimmed.starts_with("http://") && !trimmed.starts_with("http://localhost") && !trimmed.starts_with("http://127.0.0.1") && !trimmed.starts_with(INTERNAL_ORIGIN) {
            return format!("https://{}", &trimmed["http://".len()..]);
        }
        return trimmed.to_string();
    }
    if trimmed.starts_with("file://") {
        return trimmed.to_string();
    }
    let looks_like_host = !trimmed.contains(' ')
        && (trimmed.contains('.')
            || trimmed.eq_ignore_ascii_case("localhost")
            || trimmed.starts_with("localhost:"));
    if looks_like_host {
        let scheme = if trimmed.starts_with("localhost") || trimmed.starts_with("127.0.0.1") {
            "http"
        } else {
            "https"
        };
        return format!("{scheme}://{trimmed}");
    }
    settings.search_url(trimmed)
}

pub fn extract_domain(url_str: &str) -> String {
    url::Url::parse(url_str)
        .ok()
        .and_then(|u| u.host_str().map(|s| s.to_lowercase()))
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stryx_scheme_roundtrip() {
        assert_eq!(
            display_to_internal_url("stryx://settings#themes"),
            Some("http://stryx.localhost/settings#themes".into())
        );
        assert_eq!(
            internal_to_display_url("http://stryx.localhost/settings#themes"),
            "stryx://settings#themes"
        );
        assert_eq!(
            internal_to_display_url("http://stryx.localhost/newtab"),
            "stryx://newtab"
        );
    }

    #[test]
    fn omnibox_resolution() {
        let s = crate::state::Settings::default();
        assert_eq!(resolve_omnibox_input("github.com", &s), "https://github.com");
        assert_eq!(
            resolve_omnibox_input("rust webview2", &s),
            "https://www.google.com/search?q=rust+webview2"
        );
        assert_eq!(
            resolve_omnibox_input("stryx://updates", &s),
            "http://stryx.localhost/settings#updates"
        );
    }

    #[test]
    fn rejects_path_traversal_segments() {
        assert!(is_safe_segment("anime-selene"));
        assert!(is_safe_segment("open.jpg"));
        assert!(!is_safe_segment(""));
        assert!(!is_safe_segment(".."));
        assert!(!is_safe_segment("../secret"));
        assert!(!is_safe_segment("a/b"));
        assert!(!is_safe_segment("a\\b"));
    }

    #[test]
    fn theme_folder_routes_serve_expected_assets() {
        let req = Request::builder()
            .uri("http://stryx.localhost/assets/themes/anime-selene/open.jpg")
            .body(Vec::new())
            .unwrap();
        let resp = serve(PathBuf::from("."), req);
        assert_eq!(resp.status(), StatusCode::OK);
        assert_eq!(resp.headers().get(CONTENT_TYPE).unwrap(), "image/jpeg");
        assert!(!resp.body().is_empty());
    }
}
