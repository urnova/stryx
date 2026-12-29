use std::borrow::Cow;
use std::fs;
use std::path::PathBuf;
use wry::http::{header::CONTENT_TYPE, Request, Response, StatusCode};

pub const INTERNAL_ORIGIN: &str = "http://stryx.localhost";

const BASE_CSS: &str = include_str!("../ui/shared/base.css");
const BRAND_JS: &str = include_str!("../ui/shared/brand.js");
const LIVE_STAGE_JS: &str = include_str!("../ui/shared/live_stage.js");
const AMBIENT_AUDIO_JS: &str = include_str!("../ui/shared/ambient_audio.js");
const UI_SFX_JS: &str = include_str!("../ui/shared/ui_sfx.js");
const CHROME_HTML: &str = include_str!("../ui/chrome.html");
const CHROME_CSS: &str = include_str!("../ui/chrome.css");
const CHROME_JS: &str = include_str!("../ui/chrome.js");
const NEWTAB_HTML: &str = include_str!("../ui/newtab.html");
const NEWTAB_CSS: &str = include_str!("../ui/newtab.css");
const NEWTAB_JS: &str = include_str!("../ui/newtab.js");
const SEARCH_HTML: &str = include_str!("../ui/search.html");
const SEARCH_CSS: &str = include_str!("../ui/search.css");
const SEARCH_JS: &str = include_str!("../ui/search.js");
const SETTINGS_HTML: &str = include_str!("../ui/settings.html");
const SETTINGS_CSS: &str = include_str!("../ui/settings.css");
const SETTINGS_JS: &str = include_str!("../ui/settings.js");
const UPDATES_HTML: &str = include_str!("../ui/updates.html");
const UPDATES_CSS: &str = include_str!("../ui/updates.css");
const UPDATES_JS: &str = include_str!("../ui/updates.js");
const SIDEPANEL_HTML: &str = include_str!("../ui/sidepanel.html");
const SIDEPANEL_CSS: &str = include_str!("../ui/sidepanel.css");
const SIDEPANEL_JS: &str = include_str!("../ui/sidepanel.js");
const MEDIA_BUBBLE_HTML: &str = include_str!("../ui/media_bubble.html");
const MEDIA_BUBBLE_CSS: &str = include_str!("../ui/media_bubble.css");
const MEDIA_BUBBLE_JS: &str = include_str!("../ui/media_bubble.js");
const APP_SHELL_HTML: &str = include_str!("../ui/app_shell.html");
const APP_SHELL_CSS: &str = include_str!("../ui/app_shell.css");
const APP_SHELL_JS: &str = include_str!("../ui/app_shell.js");

const LOGO_SVG: &str = include_str!("../assets/logo.svg");
const ASTRAL_LOGO_SVG: &str = include_str!("../assets/astral-logo.svg");
const SELENE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-selene/open.jpg");
const SELENE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-selene/closed.jpg");
const VESPERA_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-vespera/open.jpg");
const VESPERA_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-vespera/closed.jpg");
const VESPERA_BASE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-vespera/base_open.jpg");
const VESPERA_BASE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-vespera/base_closed.jpg");
const VESPERA_STRAND_LEFT_PNG: &[u8] = include_bytes!("../assets/themes/anime-vespera/strand_left.png");
const NYX_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/anime-nyx/open.jpg");
const NYX_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/anime-nyx/closed.jpg");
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
const AURORA_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/scene-aurora/open.jpg");
const LIGHTHOUSE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/scene-lighthouse/open.jpg");

// Gaming Legends (13 themes — 25 frames)
const MIKU_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-miku/open.jpg");
const MIKU_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-miku/closed.jpg");
const MIKU_BASE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-miku/base_open.jpg");
const MIKU_BASE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-miku/base_closed.jpg");
const MIKU_STRAND_LEFT_PNG: &[u8] = include_bytes!("../assets/themes/gaming-miku/strand_left.png");
const MIKU_STRAND_RIGHT_PNG: &[u8] = include_bytes!("../assets/themes/gaming-miku/strand_right.png");
const TETO_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-teto/open.jpg");
const TETO_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-teto/closed.jpg");
const TETO_BASE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-teto/base_open.jpg");
const TETO_BASE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-teto/base_closed.jpg");
const TETO_STRAND_LEFT_PNG: &[u8] = include_bytes!("../assets/themes/gaming-teto/strand_left.png");
const TETO_STRAND_RIGHT_PNG: &[u8] = include_bytes!("../assets/themes/gaming-teto/strand_right.png");
const V_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-v/open.jpg");
const V_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-v/closed.jpg");
const CHIEF_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-chief/open.jpg");
const NIER2B_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-2b/open.jpg");
const NIER2B_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-2b/closed.jpg");
const GERALT_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-geralt/open.jpg");
const GERALT_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-geralt/closed.jpg");
const GERALT_BASE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-geralt/base_open.jpg");
const GERALT_BASE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-geralt/base_closed.jpg");
const GERALT_STRAND_LEFT_PNG: &[u8] = include_bytes!("../assets/themes/gaming-geralt/strand_left.png");
const JASON_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-jason/open.jpg");
const JASON_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-jason/closed.jpg");
const LUCIA_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-lucia/open.jpg");
const LUCIA_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-lucia/closed.jpg");
const LUCIA_BASE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-lucia/base_open.jpg");
const LUCIA_BASE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-lucia/base_closed.jpg");
const LUCIA_STRAND_LEFT_PNG: &[u8] = include_bytes!("../assets/themes/gaming-lucia/strand_left.png");
const TREVOR_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-trevor/open.jpg");
const TREVOR_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-trevor/closed.jpg");
const MICHAEL_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-michael/open.jpg");
const MICHAEL_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-michael/closed.jpg");
const FRANKLIN_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-franklin/open.jpg");
const FRANKLIN_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-franklin/closed.jpg");
const STEVE_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-steve/open.jpg");
const STEVE_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-steve/closed.jpg");
const ALEX_OPEN_JPG: &[u8] = include_bytes!("../assets/themes/gaming-alex/open.jpg");
const ALEX_CLOSED_JPG: &[u8] = include_bytes!("../assets/themes/gaming-alex/closed.jpg");

// Cars & Bikes (8 themes — feathered wet-asphalt spotlight pools on #000000)
const CAR_GTR_JPG: &[u8] = include_bytes!("../assets/themes/car-gtr-r34/open.jpg");
const CAR_PORSCHE_JPG: &[u8] = include_bytes!("../assets/themes/car-porsche-gt3rs/open.jpg");
const CAR_SUPRA_JPG: &[u8] = include_bytes!("../assets/themes/car-supra-mk4/open.jpg");
const CAR_LAMBO_JPG: &[u8] = include_bytes!("../assets/themes/car-lambo-revuelto/open.jpg");
const CAR_RX7_JPG: &[u8] = include_bytes!("../assets/themes/car-rx7-fd/open.jpg");
const CAR_JESKO_JPG: &[u8] = include_bytes!("../assets/themes/car-jesko/open.jpg");
const CAR_MUSCLE_JPG: &[u8] = include_bytes!("../assets/themes/car-cyber-muscle/open.jpg");
const CAR_BIKE_JPG: &[u8] = include_bytes!("../assets/themes/car-stealth-bike/open.jpg");

pub const SEARCH_THEME_JS: &str = include_str!("../ui/inject/search_theme.js");
pub const MEDIA_BRIDGE_JS: &str = include_str!("../ui/inject/media_bridge.js");
pub const PAGE_TOOLS_JS: &str = include_str!("../ui/inject/page_tools.js");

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
        "/search" | "/search.html" => (StatusCode::OK, "text/html; charset=utf-8", Cow::Borrowed(SEARCH_HTML.as_bytes())),
        "/search.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(SEARCH_CSS.as_bytes())),
        "/search.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(SEARCH_JS.as_bytes())),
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
        "/media-bubble" | "/media_bubble.html" => (StatusCode::OK, "text/html; charset=utf-8", Cow::Borrowed(MEDIA_BUBBLE_HTML.as_bytes())),
        "/media_bubble.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(MEDIA_BUBBLE_CSS.as_bytes())),
        "/media_bubble.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(MEDIA_BUBBLE_JS.as_bytes())),
        "/app-shell" | "/app_shell.html" => (StatusCode::OK, "text/html; charset=utf-8", Cow::Borrowed(APP_SHELL_HTML.as_bytes())),
        "/app_shell.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(APP_SHELL_CSS.as_bytes())),
        "/app_shell.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(APP_SHELL_JS.as_bytes())),
        "/shared/base.css" => (StatusCode::OK, "text/css; charset=utf-8", Cow::Borrowed(BASE_CSS.as_bytes())),
        "/shared/brand.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(BRAND_JS.as_bytes())),
        "/shared/live_stage.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(LIVE_STAGE_JS.as_bytes())),
        "/shared/ambient_audio.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(AMBIENT_AUDIO_JS.as_bytes())),
        "/shared/ui_sfx.js" => (StatusCode::OK, "application/javascript; charset=utf-8", Cow::Borrowed(UI_SFX_JS.as_bytes())),
        "/assets/logo.svg" => (StatusCode::OK, "image/svg+xml", Cow::Borrowed(LOGO_SVG.as_bytes())),
        "/assets/astral-logo.svg" => (StatusCode::OK, "image/svg+xml", Cow::Borrowed(ASTRAL_LOGO_SVG.as_bytes())),
        "/assets/themes/anime-selene/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(SELENE_OPEN_JPG)),
        "/assets/themes/anime-selene/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(SELENE_CLOSED_JPG)),
        "/assets/themes/anime-vespera/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(VESPERA_OPEN_JPG)),
        "/assets/themes/anime-vespera/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(VESPERA_CLOSED_JPG)),
        "/assets/themes/anime-vespera/base_open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(VESPERA_BASE_OPEN_JPG)),
        "/assets/themes/anime-vespera/base_closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(VESPERA_BASE_CLOSED_JPG)),
        "/assets/themes/anime-vespera/strand_left.png" => (StatusCode::OK, "image/png", Cow::Borrowed(VESPERA_STRAND_LEFT_PNG)),
        "/assets/themes/anime-nyx/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NYX_OPEN_JPG)),
        "/assets/themes/anime-nyx/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NYX_CLOSED_JPG)),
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
        "/assets/themes/scene-aurora/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(AURORA_OPEN_JPG)),
        "/assets/themes/scene-lighthouse/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(LIGHTHOUSE_OPEN_JPG)),
        "/assets/themes/gaming-miku/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(MIKU_OPEN_JPG)),
        "/assets/themes/gaming-miku/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(MIKU_CLOSED_JPG)),
        "/assets/themes/gaming-miku/base_open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(MIKU_BASE_OPEN_JPG)),
        "/assets/themes/gaming-miku/base_closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(MIKU_BASE_CLOSED_JPG)),
        "/assets/themes/gaming-miku/strand_left.png" => (StatusCode::OK, "image/png", Cow::Borrowed(MIKU_STRAND_LEFT_PNG)),
        "/assets/themes/gaming-miku/strand_right.png" => (StatusCode::OK, "image/png", Cow::Borrowed(MIKU_STRAND_RIGHT_PNG)),
        "/assets/themes/gaming-teto/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(TETO_OPEN_JPG)),
        "/assets/themes/gaming-teto/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(TETO_CLOSED_JPG)),
        "/assets/themes/gaming-teto/base_open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(TETO_BASE_OPEN_JPG)),
        "/assets/themes/gaming-teto/base_closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(TETO_BASE_CLOSED_JPG)),
        "/assets/themes/gaming-teto/strand_left.png" => (StatusCode::OK, "image/png", Cow::Borrowed(TETO_STRAND_LEFT_PNG)),
        "/assets/themes/gaming-teto/strand_right.png" => (StatusCode::OK, "image/png", Cow::Borrowed(TETO_STRAND_RIGHT_PNG)),
        "/assets/themes/gaming-v/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(V_OPEN_JPG)),
        "/assets/themes/gaming-v/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(V_CLOSED_JPG)),
        "/assets/themes/gaming-chief/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CHIEF_OPEN_JPG)),
        "/assets/themes/gaming-2b/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NIER2B_OPEN_JPG)),
        "/assets/themes/gaming-2b/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(NIER2B_CLOSED_JPG)),
        "/assets/themes/gaming-geralt/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(GERALT_OPEN_JPG)),
        "/assets/themes/gaming-geralt/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(GERALT_CLOSED_JPG)),
        "/assets/themes/gaming-geralt/base_open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(GERALT_BASE_OPEN_JPG)),
        "/assets/themes/gaming-geralt/base_closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(GERALT_BASE_CLOSED_JPG)),
        "/assets/themes/gaming-geralt/strand_left.png" => (StatusCode::OK, "image/png", Cow::Borrowed(GERALT_STRAND_LEFT_PNG)),
        "/assets/themes/gaming-jason/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(JASON_OPEN_JPG)),
        "/assets/themes/gaming-jason/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(JASON_CLOSED_JPG)),
        "/assets/themes/gaming-lucia/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(LUCIA_OPEN_JPG)),
        "/assets/themes/gaming-lucia/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(LUCIA_CLOSED_JPG)),
        "/assets/themes/gaming-lucia/base_open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(LUCIA_BASE_OPEN_JPG)),
        "/assets/themes/gaming-lucia/base_closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(LUCIA_BASE_CLOSED_JPG)),
        "/assets/themes/gaming-lucia/strand_left.png" => (StatusCode::OK, "image/png", Cow::Borrowed(LUCIA_STRAND_LEFT_PNG)),
        "/assets/themes/gaming-trevor/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(TREVOR_OPEN_JPG)),
        "/assets/themes/gaming-trevor/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(TREVOR_CLOSED_JPG)),
        "/assets/themes/gaming-michael/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(MICHAEL_OPEN_JPG)),
        "/assets/themes/gaming-michael/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(MICHAEL_CLOSED_JPG)),
        "/assets/themes/gaming-franklin/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(FRANKLIN_OPEN_JPG)),
        "/assets/themes/gaming-franklin/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(FRANKLIN_CLOSED_JPG)),
        "/assets/themes/gaming-steve/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(STEVE_OPEN_JPG)),
        "/assets/themes/gaming-steve/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(STEVE_CLOSED_JPG)),
        "/assets/themes/gaming-alex/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(ALEX_OPEN_JPG)),
        "/assets/themes/gaming-alex/closed.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(ALEX_CLOSED_JPG)),
        "/assets/themes/car-gtr-r34/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CAR_GTR_JPG)),
        "/assets/themes/car-porsche-gt3rs/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CAR_PORSCHE_JPG)),
        "/assets/themes/car-supra-mk4/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CAR_SUPRA_JPG)),
        "/assets/themes/car-lambo-revuelto/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CAR_LAMBO_JPG)),
        "/assets/themes/car-rx7-fd/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CAR_RX7_JPG)),
        "/assets/themes/car-jesko/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CAR_JESKO_JPG)),
        "/assets/themes/car-cyber-muscle/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CAR_MUSCLE_JPG)),
        "/assets/themes/car-stealth-bike/open.jpg" => (StatusCode::OK, "image/jpeg", Cow::Borrowed(CAR_BIKE_JPG)),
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
        p if p.starts_with("/user-avatar/") => {
            let filename = &p["/user-avatar/".len()..];
            if is_safe_segment(filename) {
                let target = data_dir.join("avatars").join(filename);
                match fs::read(&target) {
                    Ok(bytes) => {
                        let mime = mime_for_ext_or_bytes(filename, &bytes);
                        (StatusCode::OK, mime, Cow::Owned(bytes))
                    }
                    Err(_) => (StatusCode::NOT_FOUND, "text/plain", Cow::Borrowed(b"Avatar not found")),
                }
            } else {
                (StatusCode::BAD_REQUEST, "text/plain", Cow::Borrowed(b"Invalid avatar path"))
            }
        }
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
        .header("X-Content-Type-Options", "nosniff")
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
    if trimmed.get(..8).map_or(false, |p| p.eq_ignore_ascii_case("stryx://")) {
        let rest = &trimmed[8..];
        let (path_part, hash_part) = match rest.split_once('#') {
            Some((p, h)) => (p.trim_end_matches('/'), format!("#{h}")),
            None => (rest.trim_end_matches('/'), String::new()),
        };
        let path_lc = path_part.to_ascii_lowercase();
        let route = match path_lc.as_str() {
            "" | "newtab" | "home" => "/newtab",
            "search" => "/search",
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
        if path.starts_with("/search") {
            return format!("stryx://search{}", rest.strip_prefix("/search").unwrap_or(""));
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

pub fn local_file_display_title(url_str: &str) -> Option<String> {
    if !url_str.starts_with("file://") {
        return None;
    }
    let parsed = url::Url::parse(url_str).ok()?;
    let path = parsed.to_file_path().ok()?;
    let name = path.file_name()?.to_string_lossy().to_string();
    if name.is_empty() { None } else { Some(name) }
}

fn looks_like_windows_drive_path(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() >= 3
        && b[0].is_ascii_alphabetic()
        && b[1] == b':'
        && (b[2] == b'\\' || b[2] == b'/')
}

fn looks_like_unc_path(s: &str) -> bool {
    let rest = if let Some(r) = s.strip_prefix(r"\\") {
        r
    } else {
        return false;
    };
    let mut parts = rest.split('\\');
    matches!((parts.next(), parts.next()), (Some(srv), Some(share)) if !srv.is_empty() && !share.is_empty())
}

fn percent_encode_path_segment(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for byte in s.bytes() {
        let keep = byte.is_ascii_alphanumeric()
            || matches!(byte, b'-' | b'_' | b'.' | b'~' | b':' | b'/' | b'(' | b')' | b'!' | b'$' | b'&' | b'\'' | b'*' | b'+' | b',' | b';' | b'=' | b'@');
        if keep {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn convert_local_path_to_file_url(raw: &str) -> Option<String> {
    let cleaned = raw.trim().trim_matches('"').trim();
    if cleaned.is_empty() {
        return None;
    }
    // Split optional #fragment or ?query suffix while preserving Windows paths
    let (path_part, suffix) = match cleaned.find('#') {
        Some(idx) => (&cleaned[..idx], &cleaned[idx..]),
        None => (cleaned, ""),
    };
    let is_drive = looks_like_windows_drive_path(path_part);
    let is_unc = looks_like_unc_path(path_part);
    let candidate_path = std::path::Path::new(path_part);

    let has_separator = path_part.contains('/') || path_part.contains('\\');
    if is_drive || is_unc || (has_separator && candidate_path.exists() && candidate_path.is_file()) {
        let abs_path = if candidate_path.is_absolute() {
            candidate_path.to_path_buf()
        } else {
            std::env::current_dir().ok()?.join(candidate_path)
        };
        if let Ok(u) = url::Url::from_file_path(&abs_path) {
            return Some(format!("{}{suffix}", u.as_str()));
        }
        // Fallback for non-existent drive/UNC paths
        let normalized = path_part.replace('\\', "/");
        if is_unc {
            let trimmed_unc = normalized.trim_start_matches('/');
            return Some(format!("file://{}{suffix}", percent_encode_path_segment(trimmed_unc)));
        }
        return Some(format!("file:///{}{suffix}", percent_encode_path_segment(&normalized)));
    }
    None
}

pub fn resolve_omnibox_input(input: &str, settings: &crate::state::Settings) -> String {
    let trimmed = input.trim().trim_matches('"').trim();
    if trimmed.is_empty() {
        return format!("{INTERNAL_ORIGIN}/newtab");
    }
    if let Some(internal) = display_to_internal_url(trimmed) {
        return internal;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        if settings.https_only && lower.starts_with("http://") && !lower.starts_with("http://localhost") && !lower.starts_with("http://127.0.0.1") && !lower.starts_with(INTERNAL_ORIGIN) {
            return format!("https://{}", &trimmed["http://".len()..]);
        }
        return trimmed.to_string();
    }
    if lower.starts_with("file://") {
        let normalized = trimmed.replace('\\', "/").replace(' ', "%20");
        return normalized;
    }
    if lower == "about:blank"
        || lower.starts_with("view-source:")
        || lower.starts_with("data:")
        || lower.starts_with("chrome-extension:")
    {
        return trimmed.to_string();
    }
    if let Some(file_url) = convert_local_path_to_file_url(trimmed) {
        return file_url;
    }
    let looks_like_host = !trimmed.contains(' ')
        && (trimmed.contains('.')
            || trimmed.eq_ignore_ascii_case("localhost")
            || trimmed.starts_with("localhost:"));
    if looks_like_host {
        let scheme = if trimmed.starts_with("localhost")
            || trimmed.starts_with("127.0.0.1")
            || trimmed.starts_with("192.168.")
            || trimmed.starts_with("10.")
        {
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
            "http://stryx.localhost/search?q=rust+webview2"
        );
        assert_eq!(
            resolve_omnibox_input("stryx://updates", &s),
            "http://stryx.localhost/settings#updates"
        );
    }

    #[test]
    fn omnibox_local_windows_files() {
        let s = crate::state::Settings::default();
        assert_eq!(
            resolve_omnibox_input(r"C:\Users\test\page.html", &s),
            "file:///C:/Users/test/page.html"
        );
        assert_eq!(
            resolve_omnibox_input("\"C:\\Users\\test\\Mon Rapport (1).pdf\"", &s),
            "file:///C:/Users/test/Mon%20Rapport%20(1).pdf"
        );
        assert_eq!(
            resolve_omnibox_input(r"C:\Users\test\doc.html#section2", &s),
            "file:///C:/Users/test/doc.html#section2"
        );
        assert_eq!(
            resolve_omnibox_input("file:///C:/a/b.pdf", &s),
            "file:///C:/a/b.pdf"
        );
        assert_eq!(
            local_file_display_title("file:///C:/Users/test/Mon%20Rapport%20(1).pdf"),
            Some("Mon Rapport (1).pdf".into())
        );
    }

    #[test]
    fn omnibox_case_insensitive_schemes() {
        let s = crate::state::Settings::default();
        assert_eq!(resolve_omnibox_input("HTTPS://Example.com", &s), "HTTPS://Example.com");
        assert_eq!(
            display_to_internal_url("STRYX://Settings"),
            Some("http://stryx.localhost/settings".into())
        );
        assert_eq!(
            resolve_omnibox_input("192.168.1.1:8080", &s),
            "http://192.168.1.1:8080"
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
