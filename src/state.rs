use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuickShortcut {
    pub title: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserThemePack {
    pub id: String,
    pub name: String,
    pub desc: String,
    pub mode: String, // "character" | "cosmos" | "scenic" | "media"
    pub open_file: String,
    pub closed_file: Option<String>,
    pub sound_file: Option<String>,
    pub has_blink: bool,
    pub hair_sway: bool,
    pub face_center: [f32; 2],
    #[serde(default = "default_sway_amp")]
    pub sway_amp: f32,
    #[serde(default = "default_sway_speed")]
    pub sway_speed: f32,
    #[serde(default = "default_true")]
    pub stars_behind: bool,
    #[serde(default = "default_true")]
    pub halo_enabled: bool,
    #[serde(default = "default_right_fade")]
    pub right_fade: f32,
    #[serde(default = "default_anchor_y")]
    pub anchor_y: f32,
    #[serde(default)]
    pub accent_color: Option<String>,
}

fn default_sway_amp() -> f32 { 0.0048 }
fn default_sway_speed() -> f32 { 1.0 }
fn default_true() -> bool { true }
fn default_right_fade() -> f32 { 0.85 }
fn default_anchor_y() -> f32 { 0.34 }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSound {
    pub id: String,
    pub name: String,
    pub filename: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SitePermissions {
    #[serde(default)]
    pub camera: String,        // "ask" | "allow" | "deny"
    #[serde(default)]
    pub mic: String,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub notifications: String,
    #[serde(default)]
    pub clipboard: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionMeta {
    pub id: String,
    pub name: String,
    pub version: String,
    pub path: String,
    pub enabled: bool,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub icon_data: Option<String>,
    #[serde(default)]
    pub popup_path: Option<String>,
    #[serde(default)]
    pub options_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileEntry {
    pub id: String,
    pub name: String,
    pub avatar_color: String,
    #[serde(default = "default_profile_icon")]
    pub avatar_icon: String,
    #[serde(default)]
    pub created_at: String,
}

fn default_profile_icon() -> String {
    "user".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfilesRegistry {
    pub active_profile_id: String,
    #[serde(default = "default_true")]
    pub show_picker_on_startup: bool,
    pub profiles: Vec<ProfileEntry>,
}

impl Default for ProfilesRegistry {
    fn default() -> Self {
        Self {
            active_profile_id: "default".into(),
            show_picker_on_startup: true,
            profiles: vec![ProfileEntry {
                id: "default".into(),
                name: "Principal".into(),
                avatar_color: "#7aa2ff".into(),
                avatar_icon: "user".into(),
                created_at: String::new(),
            }],
        }
    }
}

pub fn set_show_picker_on_startup(root_dir: &Path, show: bool) -> ProfilesRegistry {
    let mut reg = load_profiles_registry(root_dir);
    reg.show_picker_on_startup = show;
    save_profiles_registry(root_dir, &reg);
    reg
}

pub fn enriched_profiles(root_dir: &Path, reg: &ProfilesRegistry) -> Vec<serde_json::Value> {
    reg.profiles
        .iter()
        .map(|p| {
            let dir = profile_data_dir(root_dir, &p.id);
            let s = load_json::<Settings>(&dir.join("settings.json"));
            let email = s
                .as_ref()
                .and_then(|st| st.account_email.clone())
                .unwrap_or_default();
            let avatar_url = s
                .as_ref()
                .and_then(|st| st.account_avatar_url.clone())
                .filter(|u| is_valid_google_avatar_url(u))
                .unwrap_or_default();
            serde_json::json!({
                "id": p.id,
                "name": p.name,
                "avatar_color": p.avatar_color,
                "avatar_icon": p.avatar_icon,
                "created_at": p.created_at,
                "email": email,
                "avatar_url": avatar_url,
            })
        })
        .collect()
}

pub fn sanitize_google_display_name(raw: &str, email: &str) -> String {
    let mut s = raw.trim().to_string();
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("compte google") {
        s = s["compte google".len()..].trim_start_matches([':', ' ', '\t']).to_string();
    } else if lower.starts_with("google account") {
        s = s["google account".len()..].trim_start_matches([':', ' ', '\t']).to_string();
    }
    let lc2 = s.to_ascii_lowercase();
    for marker in [
        ", abonnement",
        ",abonnement",
        ", google one",
        ",google one",
        ", google ai",
        ",google ai",
        ", membre",
        ", subscription",
        ", plan",
        ", offre",
    ] {
        if let Some(pos) = lc2.find(marker) {
            s.truncate(pos);
            break;
        }
    }
    // Remove parenthesized email segments and bare emails
    let mut cleaned = String::with_capacity(s.len());
    let mut in_paren = false;
    let mut paren_buf = String::new();
    for ch in s.chars() {
        if ch == '(' {
            in_paren = true;
            paren_buf.clear();
        } else if ch == ')' && in_paren {
            in_paren = false;
            if !paren_buf.contains('@') {
                cleaned.push('(');
                cleaned.push_str(&paren_buf);
                cleaned.push(')');
            }
        } else if in_paren {
            paren_buf.push(ch);
        } else {
            cleaned.push(ch);
        }
    }
    let tokens: Vec<&str> = cleaned
        .split_whitespace()
        .filter(|tok| !tok.contains('@'))
        .collect();
    let res = tokens
        .join(" ")
        .trim_matches(|c: char| c.is_whitespace() || matches!(c, ',' | ':' | '(' | ')' | '-'))
        .to_string();
    let res_lc = res.to_ascii_lowercase();
    if res.is_empty()
        || res_lc.starts_with("ouvrir")
        || res_lc.starts_with("open")
        || res_lc.starts_with("menu")
        || res_lc.starts_with("param")
    {
        if let Some((local, _)) = email.split_once('@') {
            let local_clean = local.trim();
            if !local_clean.is_empty() {
                return local_clean.to_string();
            }
        }
        return String::new();
    }
    res
}

pub fn is_valid_google_avatar_url(url: &str) -> bool {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return false;
    }
    if trimmed.starts_with("http://stryx.localhost/user-avatar/") {
        return true;
    }
    if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
        return false;
    }
    let lc = trimmed.to_ascii_lowercase();
    if lc.contains("gstatic.com")
        || lc.contains("googleone")
        || lc.contains("ring")
        || lc.contains("badge")
        || lc.contains(".svg")
        || lc.contains("default-user")
    {
        return false;
    }
    lc.contains("googleusercontent.com/ogw/")
        || lc.contains("googleusercontent.com/a/")
        || lc.contains("googleusercontent.com/a-/")
        || lc.contains("lh3.googleusercontent.com/")
}

pub fn profile_data_dir(root_dir: &Path, profile_id: &str) -> PathBuf {
    if profile_id.is_empty() || profile_id == "default" || !is_safe_id(profile_id) {
        root_dir.to_path_buf()
    } else {
        root_dir.join("profiles").join(profile_id)
    }
}

pub fn load_profiles_registry(root_dir: &Path) -> ProfilesRegistry {
    let p = root_dir.join("profiles.json");
    let mut reg = load_json::<ProfilesRegistry>(&p).unwrap_or_default();
    if !reg.profiles.iter().any(|x| x.id == "default") {
        reg.profiles.insert(
            0,
            ProfileEntry {
                id: "default".into(),
                name: "Principal".into(),
                avatar_color: "#7aa2ff".into(),
                avatar_icon: "user".into(),
                created_at: String::new(),
            },
        );
    }
    if !reg.profiles.iter().any(|x| x.id == reg.active_profile_id) {
        reg.active_profile_id = "default".into();
    }
    reg
}

pub fn save_profiles_registry(root_dir: &Path, reg: &ProfilesRegistry) {
    save_json(&root_dir.join("profiles.json"), reg);
}

pub fn create_profile(
    root_dir: &Path,
    name: &str,
    avatar_color: &str,
    avatar_icon: &str,
) -> Result<(ProfilesRegistry, ProfileEntry), String> {
    let clean_name = name.trim();
    if clean_name.is_empty() {
        return Err("Veuillez saisir un nom de profil.".into());
    }
    let mut reg = load_profiles_registry(root_dir);
    let base = sanitize_slug(clean_name);
    let mut id = format!("p-{base}");
    let mut n = 2usize;
    while reg.profiles.iter().any(|p| p.id == id) {
        id = format!("p-{base}-{n}");
        n += 1;
    }
    let color = if avatar_color.starts_with('#') && avatar_color.len() == 7 {
        avatar_color.to_string()
    } else {
        "#7aa2ff".to_string()
    };
    let entry = ProfileEntry {
        id: id.clone(),
        name: clean_name.to_string(),
        avatar_color: color,
        avatar_icon: if avatar_icon.trim().is_empty() {
            "user".into()
        } else {
            avatar_icon.trim().to_string()
        },
        created_at: chrono::Local::now().to_rfc3339(),
    };
    let dir = profile_data_dir(root_dir, &id);
    let _ = fs::create_dir_all(dir.join("WebView2Profile"));
    let mut def_settings = Settings::default();
    def_settings.onboarding_completed = true;
    def_settings.accent_color = entry.avatar_color.clone();
    save_json(&dir.join("settings.json"), &def_settings);
    reg.profiles.push(entry.clone());
    save_profiles_registry(root_dir, &reg);
    Ok((reg, entry))
}

pub fn rename_profile(
    root_dir: &Path,
    profile_id: &str,
    name: &str,
    avatar_color: Option<&str>,
) -> Result<ProfilesRegistry, String> {
    let mut reg = load_profiles_registry(root_dir);
    let Some(p) = reg.profiles.iter_mut().find(|x| x.id == profile_id) else {
        return Err("Profil introuvable.".into());
    };
    if !name.trim().is_empty() {
        p.name = name.trim().to_string();
    }
    if let Some(c) = avatar_color {
        if c.starts_with('#') && c.len() == 7 {
            p.avatar_color = c.to_string();
        }
    }
    save_profiles_registry(root_dir, &reg);
    Ok(reg)
}

pub fn delete_profile(root_dir: &Path, profile_id: &str) -> Result<ProfilesRegistry, String> {
    if profile_id == "default" {
        return Err("Le profil Principal ne peut pas être supprimé.".into());
    }
    if !is_safe_id(profile_id) {
        return Err("Identifiant de profil invalide.".into());
    }
    let mut reg = load_profiles_registry(root_dir);
    let before = reg.profiles.len();
    reg.profiles.retain(|p| p.id != profile_id);
    if reg.profiles.len() == before {
        return Err("Profil introuvable.".into());
    }
    if reg.active_profile_id == profile_id {
        reg.active_profile_id = "default".into();
    }
    let _ = fs::remove_dir_all(profile_data_dir(root_dir, profile_id));
    save_profiles_registry(root_dir, &reg);
    Ok(reg)
}

pub fn is_system_extension(id: &str, name: &str) -> bool {
    let id_lc = id.to_ascii_lowercase();
    let nm_lc = name.trim().to_ascii_lowercase();
    const SYS_IDS: &[&str] = &[
        "mhjfbmdgcfjbbpaeojofohoefgiehjai", // Chromium / Edge PDF Viewer
        "nkeimhogjdpnpccoofpliimaahmaaome", // Google Hangouts internal
        "ahfgeienlihckogmohjhadlkjgocpleb", // Chrome Web Store internal
        "fignfifoniblkonapihmkfakmlgkbkcf", // Google Network Speech
        "jdiccldimpdaibmpdkjnbmckianbfold", // Edge Voices
        "jmjflgjpcpepeafmmgdpfkogkghcpiha", // Edge relevant text / clipboard
        "ihmafllikibpmigkcoadcmckbfhibefp", // Edge feedback
        "ncbjelpjchkpbikmflnhbdoflcbhkhko", // Edge internal
        "nobcjgjkhlhnebjgamjfmegahginkmbj", // Microsoft Edge DevTools Enhancements
        "kobpadkdbgcmcfbdeendnncekihhkjii", // Microsoft Edge Unminification Extension
    ];
    if SYS_IDS.contains(&id_lc.as_str()) {
        return true;
    }
    if nm_lc.is_empty() {
        return false;
    }
    nm_lc == "microsoft clipboard extension"
        || nm_lc == "microsoft edge pdf viewer"
        || nm_lc == "microsoft edge devtools enhancements"
        || nm_lc == "microsoft edge unminification extension"
        || nm_lc == "edge pdf viewer"
        || nm_lc == "chromium pdf viewer"
        || nm_lc == "crypto token"
        || nm_lc == "web store"
        || nm_lc == "edge feedback"
        || nm_lc == "microsoft voices"
        || nm_lc.starts_with("microsoft edge ") && nm_lc.contains("internal")
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GoogleAccountInfo {
    pub name: String,
    pub email: String,
    #[serde(default)]
    pub avatar_url: String,
    #[serde(default)]
    pub auth_index: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AudioEqSettings {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_eq_preset")]
    pub preset: String,
    #[serde(default)]
    pub balance: f64, // -1.0 (left) .. 0.0 (center) .. +1.0 (right)
    #[serde(default = "default_eq_gain")]
    pub gain: f64, // 0.0 .. 1.5
    #[serde(default)]
    pub bands: [f64; 5], // 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz (-12..+12 dB)
}

fn default_eq_preset() -> String {
    "flat".into()
}

fn default_eq_gain() -> f64 {
    1.0
}

impl Default for AudioEqSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            preset: "flat".into(),
            balance: 0.0,
            gain: 1.0,
            bands: [0.0; 5],
        }
    }
}

pub fn eq_preset_bands(preset: &str) -> [f64; 5] {
    match preset {
        "hiphop" => [5.5, 3.0, -1.0, 2.0, 4.0],
        "bass" => [8.0, 4.5, 0.0, 0.5, 1.0],
        "rock" => [4.5, 2.0, -1.5, 3.5, 5.0],
        "electronic" => [6.0, 2.5, -1.0, 3.0, 6.0],
        "vocal" => [-2.0, 1.0, 5.0, 4.0, 1.5],
        "night" => [2.0, 0.0, 1.5, -1.5, -3.5],
        _ => [0.0, 0.0, 0.0, 0.0, 0.0],
    }
}

impl AudioEqSettings {
    pub fn is_modified(&self) -> bool {
        self.enabled
            || self.preset != "flat"
            || self.balance.abs() > 0.01
            || (self.gain - 1.0).abs() > 0.01
            || self.bands.iter().any(|b| b.abs() > 0.1)
    }

    pub fn normalize(&mut self) {
        self.balance = self.balance.clamp(-1.0, 1.0);
        self.gain = self.gain.clamp(0.0, 1.5);
        for b in &mut self.bands {
            *b = b.clamp(-12.0, 12.0);
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub language: String,
    pub search_engine: String,
    pub restore_tabs: bool,
    pub offer_save_passwords: bool,
    pub sleep_after_minutes: u32,
    pub unload_after_minutes: u32,
    pub theme: String,
    pub ui_theme: String, // "dark" | "light" | "system" | "obsidian" | "rose" | "ocean" | "forest" | "violet"
    pub accent_color: String,
    pub run_in_background: bool,
    pub shooting_stars: bool,
    pub home_blink: bool,
    pub cursor_sparkles: bool,
    pub show_intro: bool,
    pub stryx_google_style: bool,
    pub universal_dark_mode: bool,
    pub dark_mode_whitelist: Vec<String>,
    pub adblock_enabled: bool,
    pub tracker_level: String,
    pub adblock_whitelist: Vec<String>,
    pub https_only: bool,
    pub update_channel: String,
    pub onboarding_completed: bool,
    pub ambient_sound_enabled: bool,
    pub ambient_sound_id: String,
    pub ambient_volume: f32,
    pub custom_animated: bool,
    pub custom_wallpaper_path: Option<String>,
    pub custom_wallpaper_closed_path: Option<String>,
    pub account_provider: Option<String>,
    pub account_email: Option<String>,
    pub account_name: Option<String>,
    pub account_avatar_url: Option<String>,
    pub google_accounts: Vec<GoogleAccountInfo>,
    pub audio_eq: AudioEqSettings,
    pub sync_folder: Option<String>,
    pub last_sync_at: Option<String>,
    pub extensions_enabled: bool,
    pub installed_extensions: Vec<ExtensionMeta>,
    pub site_permissions: std::collections::HashMap<String, SitePermissions>,
    pub voice_lang: String,
    pub notes: String,
    pub edge_window_frame: bool,
    pub startup_mode: String, // "restore" | "newtab" | "custom"
    pub startup_urls: Vec<String>,
    pub default_zoom: f64,
    pub general_autofill: bool,
    pub pinch_zoom: bool,
    pub swipe_navigation: bool,
    pub status_bar_enabled: bool,
    pub devtools_enabled: bool,
    pub download_dir: Option<String>,
    pub custom_user_agent: String,
    pub show_bookmarks_bar: bool,
    pub bookmarks_bar_mode: String, // "never" | "newtab" | "always"
    pub bookmarks_bar_icons_only: bool,
    pub vertical_tabs: bool,
    pub vertical_tabs_collapsed: bool,
    pub vertical_tabs_auto_retract: bool,
    pub sidebar_dock_enabled: bool,
    pub sidebar_dock_side: String, // "right" | "left"
    pub random_theme_on_newtab: bool,
    pub media_home_widget: bool,
    pub media_floating_bubble: bool,
    pub translate_target_lang: String,
    pub ui_sfx_enabled: bool,
    pub ui_sfx_pack: String, // "mechanical" | "cyber" | "soft" | "crystal"
    pub eco_gpu_mode: bool,
    pub telemetry_analytics_consent: bool,
    pub telemetry_crash_reports: bool,
    pub shortcuts: Vec<QuickShortcut>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: "fr".into(),
            search_engine: "stryx".into(),
            restore_tabs: true,
            offer_save_passwords: true,
            sleep_after_minutes: 5,
            unload_after_minutes: 15,
            theme: "anime-selene".into(),
            ui_theme: "dark".into(),
            accent_color: "#ffffff".into(),
            run_in_background: true,
            shooting_stars: true,
            home_blink: true,
            cursor_sparkles: true,
            show_intro: true,
            stryx_google_style: false,
            universal_dark_mode: false,
            dark_mode_whitelist: Vec::new(),
            adblock_enabled: true,
            tracker_level: "balanced".into(),
            adblock_whitelist: Vec::new(),
            https_only: false,
            update_channel: "stable".into(),
            onboarding_completed: false,
            ambient_sound_enabled: false,
            ambient_sound_id: "midnight-rain".into(),
            ambient_volume: 0.30,
            custom_animated: false,
            custom_wallpaper_path: None,
            custom_wallpaper_closed_path: None,
            account_provider: None,
            account_email: None,
            account_name: None,
            account_avatar_url: None,
            google_accounts: Vec::new(),
            audio_eq: AudioEqSettings::default(),
            sync_folder: None,
            last_sync_at: None,
            extensions_enabled: true,
            installed_extensions: Vec::new(),
            site_permissions: std::collections::HashMap::new(),
            voice_lang: "fr-FR".into(),
            notes: String::new(),
            edge_window_frame: true,
            startup_mode: "restore".into(),
            startup_urls: Vec::new(),
            default_zoom: 1.0,
            general_autofill: true,
            pinch_zoom: true,
            swipe_navigation: true,
            status_bar_enabled: true,
            devtools_enabled: true,
            download_dir: None,
            custom_user_agent: String::new(),
            show_bookmarks_bar: false,
            bookmarks_bar_mode: "never".into(),
            bookmarks_bar_icons_only: false,
            vertical_tabs: false,
            vertical_tabs_collapsed: false,
            vertical_tabs_auto_retract: false,
            sidebar_dock_enabled: false,
            sidebar_dock_side: "right".into(),
            random_theme_on_newtab: false,
            media_home_widget: true,
            media_floating_bubble: true,
            translate_target_lang: "fr".into(),
            ui_sfx_enabled: false,
            ui_sfx_pack: "mechanical".into(),
            eco_gpu_mode: false,
            telemetry_analytics_consent: false,
            telemetry_crash_reports: false,
            shortcuts: vec![
                QuickShortcut {
                    title: "YouTube".into(),
                    url: "https://www.youtube.com".into(),
                },
                QuickShortcut {
                    title: "GitHub".into(),
                    url: "https://github.com".into(),
                },
                QuickShortcut {
                    title: "Discord".into(),
                    url: "https://discord.com/app".into(),
                },
                QuickShortcut {
                    title: "Twitch".into(),
                    url: "https://www.twitch.tv".into(),
                },
            ],
        }
    }
}

impl Settings {
    pub fn apply_patch(&mut self, patch: &serde_json::Value) {
        let Some(obj) = patch.as_object() else { return };
        if let Some(v) = obj.get("language").and_then(|v| v.as_str()) {
            self.language = if v == "en" { "en".into() } else { "fr".into() };
        }
        if let Some(v) = obj.get("search_engine").and_then(|v| v.as_str()) {
            self.search_engine = v.to_string();
        }
        if let Some(v) = obj.get("restore_tabs").and_then(|v| v.as_bool()) {
            self.restore_tabs = v;
        }
        if let Some(v) = obj.get("offer_save_passwords").and_then(|v| v.as_bool()) {
            self.offer_save_passwords = v;
        }
        if let Some(v) = obj.get("sleep_after_minutes").and_then(|v| v.as_u64()) {
            self.sleep_after_minutes = v as u32;
        }
        if let Some(v) = obj.get("unload_after_minutes").and_then(|v| v.as_u64()) {
            self.unload_after_minutes = v as u32;
        }
        if let Some(v) = obj.get("theme").and_then(|v| v.as_str()) {
            self.theme = normalize_theme_id(v).to_string();
        }
        if let Some(v) = obj.get("ui_theme").and_then(|v| v.as_str()) {
            self.ui_theme = normalize_ui_theme(v).to_string();
        }
        if let Some(v) = obj.get("run_in_background").and_then(|v| v.as_bool()) {
            self.run_in_background = v;
        }
        if let Some(v) = obj.get("accent_color").and_then(|v| v.as_str()) {
            if v.starts_with('#') && v.len() == 7 {
                self.accent_color = v.to_string();
            }
        }
        if let Some(v) = obj.get("shooting_stars").and_then(|v| v.as_bool()) {
            self.shooting_stars = v;
        }
        if let Some(v) = obj.get("home_blink").and_then(|v| v.as_bool()) {
            self.home_blink = v;
        }
        if let Some(v) = obj.get("cursor_sparkles").and_then(|v| v.as_bool()) {
            self.cursor_sparkles = v;
        }
        if let Some(v) = obj.get("show_intro").and_then(|v| v.as_bool()) {
            self.show_intro = v;
        }
        if let Some(v) = obj.get("stryx_google_style").and_then(|v| v.as_bool()) {
            self.stryx_google_style = v;
        }
        if let Some(v) = obj.get("universal_dark_mode").and_then(|v| v.as_bool()) {
            self.universal_dark_mode = v;
        }
        if let Some(v) = obj.get("adblock_enabled").and_then(|v| v.as_bool()) {
            self.adblock_enabled = v;
            if !v {
                self.tracker_level = "off".into();
            } else if self.tracker_level == "off" {
                self.tracker_level = "balanced".into();
            }
        }
        if let Some(v) = obj.get("tracker_level").and_then(|v| v.as_str()) {
            let lv = crate::adblock::normalize_level(v);
            self.tracker_level = lv.to_string();
            self.adblock_enabled = lv != "off";
        }
        if let Some(v) = obj.get("notes").and_then(|v| v.as_str()) {
            self.notes = v.to_string();
        }
        if let Some(v) = obj.get("https_only").and_then(|v| v.as_bool()) {
            self.https_only = v;
        }
        if let Some(v) = obj.get("update_channel").and_then(|v| v.as_str()) {
            self.update_channel = if v == "beta" { "beta".into() } else { "stable".into() };
        }
        if let Some(v) = obj.get("onboarding_completed").and_then(|v| v.as_bool()) {
            self.onboarding_completed = v;
        }
        if let Some(v) = obj.get("ambient_sound_enabled").and_then(|v| v.as_bool()) {
            self.ambient_sound_enabled = v;
        }
        if let Some(v) = obj.get("ambient_sound_id").and_then(|v| v.as_str()) {
            if !v.trim().is_empty() {
                self.ambient_sound_id = v.to_string();
            }
        }
        if let Some(v) = obj.get("ambient_volume").and_then(|v| v.as_f64()) {
            self.ambient_volume = (v as f32).clamp(0.0, 1.0);
        }
        if let Some(v) = obj.get("custom_animated").and_then(|v| v.as_bool()) {
            self.custom_animated = v;
        }
        if let Some(v) = obj.get("adblock_whitelist") {
            if let Ok(list) = serde_json::from_value::<Vec<String>>(v.clone()) {
                self.adblock_whitelist = list;
            }
        }
        if let Some(v) = obj.get("dark_mode_whitelist") {
            if let Ok(list) = serde_json::from_value::<Vec<String>>(v.clone()) {
                self.dark_mode_whitelist = list;
            }
        }
        if let Some(v) = obj.get("extensions_enabled").and_then(|v| v.as_bool()) {
            self.extensions_enabled = v;
        }
        if obj.contains_key("account_provider") {
            self.account_provider = obj.get("account_provider").and_then(|v| v.as_str()).map(|s| s.to_string());
        }
        if obj.contains_key("account_email") {
            self.account_email = obj.get("account_email").and_then(|v| v.as_str()).map(|s| s.to_string());
        }
        if obj.contains_key("account_name") {
            self.account_name = obj.get("account_name").and_then(|v| v.as_str()).map(|s| s.to_string());
        }
        if let Some(v) = obj.get("voice_lang").and_then(|v| v.as_str()) {
            self.voice_lang = if v.starts_with("en") { "en-US".into() } else { "fr-FR".into() };
        }
        if let Some(v) = obj.get("edge_window_frame").and_then(|v| v.as_bool()) {
            self.edge_window_frame = v;
        }
        if let Some(v) = obj.get("startup_mode").and_then(|v| v.as_str()) {
            let mode = match v {
                "newtab" => "newtab",
                "custom" => "custom",
                _ => "restore",
            };
            self.startup_mode = mode.into();
            self.restore_tabs = mode == "restore";
        }
        if let Some(v) = obj.get("startup_urls") {
            if let Ok(list) = serde_json::from_value::<Vec<String>>(v.clone()) {
                self.startup_urls = list
                    .into_iter()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
            }
        }
        if let Some(v) = obj.get("default_zoom").and_then(|v| v.as_f64()) {
            self.default_zoom = v.clamp(0.5, 2.0);
        }
        if let Some(v) = obj.get("general_autofill").and_then(|v| v.as_bool()) {
            self.general_autofill = v;
        }
        if let Some(v) = obj.get("pinch_zoom").and_then(|v| v.as_bool()) {
            self.pinch_zoom = v;
        }
        if let Some(v) = obj.get("swipe_navigation").and_then(|v| v.as_bool()) {
            self.swipe_navigation = v;
        }
        if let Some(v) = obj.get("status_bar_enabled").and_then(|v| v.as_bool()) {
            self.status_bar_enabled = v;
        }
        if let Some(v) = obj.get("devtools_enabled").and_then(|v| v.as_bool()) {
            self.devtools_enabled = v;
        }
        if obj.contains_key("download_dir") {
            self.download_dir = obj
                .get("download_dir")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
        }
        if let Some(v) = obj.get("custom_user_agent").and_then(|v| v.as_str()) {
            self.custom_user_agent = v.trim().to_string();
        }
        if let Some(v) = obj.get("show_bookmarks_bar").and_then(|v| v.as_bool()) {
            self.show_bookmarks_bar = v;
            self.bookmarks_bar_mode = if v { "always".into() } else { "never".into() };
        }
        if let Some(v) = obj.get("bookmarks_bar_mode").and_then(|v| v.as_str()) {
            let mode = match v {
                "always" => "always",
                "newtab" => "newtab",
                _ => "never",
            };
            self.bookmarks_bar_mode = mode.into();
            self.show_bookmarks_bar = mode != "never";
        }
        if let Some(v) = obj.get("bookmarks_bar_icons_only").and_then(|v| v.as_bool()) {
            self.bookmarks_bar_icons_only = v;
        }
        if let Some(v) = obj.get("vertical_tabs").and_then(|v| v.as_bool()) {
            self.vertical_tabs = v;
        }
        if let Some(v) = obj.get("vertical_tabs_collapsed").and_then(|v| v.as_bool()) {
            self.vertical_tabs_collapsed = v;
        }
        if let Some(v) = obj.get("vertical_tabs_auto_retract").and_then(|v| v.as_bool()) {
            self.vertical_tabs_auto_retract = v;
        }
        if let Some(v) = obj.get("sidebar_dock_enabled").and_then(|v| v.as_bool()) {
            self.sidebar_dock_enabled = v;
        }
        if let Some(v) = obj.get("sidebar_dock_side").and_then(|v| v.as_str()) {
            self.sidebar_dock_side = if v == "left" {
                "left".into()
            } else {
                "right".into()
            };
        }
        if let Some(eq_val) = obj.get("audio_eq") {
            if let Ok(mut parsed) = serde_json::from_value::<AudioEqSettings>(eq_val.clone()) {
                parsed.normalize();
                self.audio_eq = parsed;
            }
        }
        if let Some(v) = obj.get("random_theme_on_newtab").and_then(|v| v.as_bool()) {
            self.random_theme_on_newtab = v;
        }
        if let Some(v) = obj.get("media_home_widget").and_then(|v| v.as_bool()) {
            self.media_home_widget = v;
        }
        if let Some(v) = obj.get("media_floating_bubble").and_then(|v| v.as_bool()) {
            self.media_floating_bubble = v;
        }
        if let Some(v) = obj.get("translate_target_lang").and_then(|v| v.as_str()) {
            if !v.trim().is_empty() {
                self.translate_target_lang = v.trim().to_string();
            }
        }
        if let Some(v) = obj.get("ui_sfx_enabled").and_then(|v| v.as_bool()) {
            self.ui_sfx_enabled = v;
        }
        if let Some(v) = obj.get("ui_sfx_pack").and_then(|v| v.as_str()) {
            let p = match v {
                "cyber" => "cyber",
                "soft" => "soft",
                "crystal" => "crystal",
                _ => "mechanical",
            };
            self.ui_sfx_pack = p.into();
        }
        if let Some(v) = obj.get("eco_gpu_mode").and_then(|v| v.as_bool()) {
            self.eco_gpu_mode = v;
        }
        if let Some(v) = obj.get("telemetry_analytics_consent").and_then(|v| v.as_bool()) {
            self.telemetry_analytics_consent = v;
        }
        if let Some(v) = obj.get("telemetry_crash_reports").and_then(|v| v.as_bool()) {
            self.telemetry_crash_reports = v;
        }
        if let Some(v) = obj.get("shortcuts") {
            if let Ok(list) = serde_json::from_value::<Vec<QuickShortcut>>(v.clone()) {
                self.shortcuts = list;
            }
        }
    }

    pub fn search_url(&self, query: &str) -> String {
        let encoded = url::form_urlencoded::byte_serialize(query.as_bytes()).collect::<String>();
        match self.search_engine.as_str() {
            "stryx" => format!("{}/search?q={encoded}", crate::protocol::INTERNAL_ORIGIN),
            "duckduckgo" => format!("https://duckduckgo.com/?q={encoded}"),
            "bing" => format!("https://www.bing.com/search?q={encoded}"),
            "brave" => format!("https://search.brave.com/search?q={encoded}"),
            "ecosia" => format!("https://www.ecosia.org/search?q={encoded}"),
            "startpage" => format!("https://www.startpage.com/sp/search?query={encoded}"),
            _ => format!("https://www.google.com/search?q={encoded}"),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bookmark {
    pub title: String,
    pub url: String,
    pub added_at: String,
    #[serde(default)]
    pub folder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub title: String,
    pub url: String,
    pub visited_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadEntry {
    pub filename: String,
    pub url: String,
    pub path: String,
    pub status: String,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReadingItem {
    pub title: String,
    pub url: String,
    pub saved_at: String,
    pub read: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TabGroup {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SavedSession {
    pub tabs: Vec<String>,
    pub active_index: usize,
}

pub struct AppStore {
    pub root_dir: PathBuf,
    pub profile_id: String,
    pub data_dir: PathBuf,
    pub profile_dir: PathBuf,
    pub profiles: ProfilesRegistry,
    pub settings: Settings,
    pub bookmarks: Vec<Bookmark>,
    pub history: Vec<HistoryEntry>,
    pub closed_history: Vec<HistoryEntry>,
    pub downloads: Vec<DownloadEntry>,
    pub reading_list: Vec<ReadingItem>,
    pub tab_groups: Vec<TabGroup>,
}

impl AppStore {
    #[allow(dead_code)]
    pub fn load() -> Self {
        Self::load_for_profile(None)
    }

    pub fn load_for_profile(explicit_profile: Option<&str>) -> Self {
        let root_dir = app_data_dir();
        let _ = fs::create_dir_all(&root_dir);
        let mut profiles = load_profiles_registry(&root_dir);
        let profile_id = explicit_profile
            .filter(|id| !id.trim().is_empty() && profiles.profiles.iter().any(|p| p.id == *id))
            .map(|s| s.to_string())
            .unwrap_or_else(|| profiles.active_profile_id.clone());
        if profiles.active_profile_id != profile_id && explicit_profile.is_none() {
            profiles.active_profile_id = profile_id.clone();
            save_profiles_registry(&root_dir, &profiles);
        }
        let data_dir = profile_data_dir(&root_dir, &profile_id);
        let profile_dir = data_dir.join("WebView2Profile");
        let _ = fs::create_dir_all(&data_dir);
        let _ = fs::create_dir_all(&profile_dir);

        let mut settings = load_json::<Settings>(&data_dir.join("settings.json")).unwrap_or_default();
        settings.theme = normalize_theme_id(&settings.theme).to_string();
        settings.tracker_level = crate::adblock::normalize_level(&settings.tracker_level).to_string();
        settings.adblock_enabled = settings.tracker_level != "off";
        if settings.show_bookmarks_bar && settings.bookmarks_bar_mode == "never" {
            settings.bookmarks_bar_mode = "always".into();
        } else {
            settings.show_bookmarks_bar = settings.bookmarks_bar_mode != "never";
        }
        if settings.vertical_tabs && settings.sidebar_dock_side == "left" {
            settings.sidebar_dock_side = "right".into();
        }
        // Purge built-in WebView2 system extensions (Clipboard, Edge PDF Viewer, etc.)
        settings
            .installed_extensions
            .retain(|e| !is_system_extension(&e.id, &e.name));
        // Clean legacy Google One / AI Pro verbose account labels & invalid ring/badge avatar URLs
        let primary_email = settings.account_email.clone().unwrap_or_default();
        if let Some(ref nm) = settings.account_name {
            let cleaned = sanitize_google_display_name(nm, &primary_email);
            settings.account_name = if cleaned.is_empty() { None } else { Some(cleaned) };
        }
        if let Some(ref av) = settings.account_avatar_url {
            if !is_valid_google_avatar_url(av) {
                settings.account_avatar_url = None;
            }
        }
        for ga in &mut settings.google_accounts {
            let cleaned = sanitize_google_display_name(&ga.name, &ga.email);
            if !cleaned.is_empty() {
                ga.name = cleaned;
            }
            if !is_valid_google_avatar_url(&ga.avatar_url) {
                ga.avatar_url.clear();
            }
        }
        if !matches!(settings.ui_sfx_pack.as_str(), "mechanical" | "cyber" | "soft" | "crystal") {
            settings.ui_sfx_pack = "mechanical".into();
        }
        let bookmarks = load_json::<Vec<Bookmark>>(&data_dir.join("bookmarks.json")).unwrap_or_default();
        let history = load_json::<Vec<HistoryEntry>>(&data_dir.join("history.json")).unwrap_or_default();
        let closed_history = load_json::<Vec<HistoryEntry>>(&data_dir.join("closed_history.json")).unwrap_or_default();
        let downloads = load_json::<Vec<DownloadEntry>>(&data_dir.join("downloads.json")).unwrap_or_default();
        let reading_list = load_json::<Vec<ReadingItem>>(&data_dir.join("reading_list.json")).unwrap_or_default();
        let tab_groups = load_json::<Vec<TabGroup>>(&data_dir.join("tab_groups.json")).unwrap_or_default();

        let store = Self {
            root_dir,
            profile_id,
            data_dir,
            profile_dir,
            profiles,
            settings,
            bookmarks,
            history,
            closed_history,
            downloads,
            reading_list,
            tab_groups,
        };
        if !store.data_dir.join("settings.json").exists() {
            store.save_settings();
        }
        if !store.root_dir.join("profiles.json").exists() {
            save_profiles_registry(&store.root_dir, &store.profiles);
        }
        store
    }

    pub fn active_profile(&self) -> ProfileEntry {
        self.profiles
            .profiles
            .iter()
            .find(|p| p.id == self.profile_id)
            .cloned()
            .unwrap_or_else(|| ProfileEntry {
                id: "default".into(),
                name: "Principal".into(),
                avatar_color: "#7aa2ff".into(),
                avatar_icon: "user".into(),
                created_at: String::new(),
            })
    }

    #[allow(dead_code)]
    pub fn refresh_profiles(&mut self) {
        self.profiles = load_profiles_registry(&self.root_dir);
    }

    pub fn save_reading_list(&self) {
        save_json(&self.data_dir.join("reading_list.json"), &self.reading_list);
    }

    pub fn save_tab_groups(&self) {
        save_json(&self.data_dir.join("tab_groups.json"), &self.tab_groups);
    }

    pub fn save_settings(&self) {
        save_json(&self.data_dir.join("settings.json"), &self.settings);
    }

    pub fn save_bookmarks(&self) {
        save_json(&self.data_dir.join("bookmarks.json"), &self.bookmarks);
    }

    pub fn save_history(&self) {
        save_json(&self.data_dir.join("history.json"), &self.history);
    }

    pub fn save_closed_history(&self) {
        save_json(&self.data_dir.join("closed_history.json"), &self.closed_history);
    }

    pub fn push_closed_history(&mut self, title: String, url: String) {
        if url.is_empty() || url.starts_with("http://stryx.localhost") || url.starts_with("stryx://") {
            return;
        }
        self.closed_history.retain(|x| x.url != url);
        self.closed_history.insert(
            0,
            HistoryEntry {
                title: if title.is_empty() { url.clone() } else { title },
                url,
                visited_at: chrono::Local::now().to_rfc3339(),
            },
        );
        if self.closed_history.len() > 50 {
            self.closed_history.truncate(50);
        }
        self.save_closed_history();
    }

    pub fn save_downloads(&self) {
        save_json(&self.data_dir.join("downloads.json"), &self.downloads);
    }

    pub fn load_session(&self) -> SavedSession {
        load_json::<SavedSession>(&self.data_dir.join("session.json")).unwrap_or_default()
    }

    pub fn save_session(&self, session: &SavedSession) {
        save_json(&self.data_dir.join("session.json"), session);
    }

    pub fn is_bookmarked(&self, url: &str) -> bool {
        self.bookmarks.iter().any(|b| b.url == url)
    }

    pub fn toggle_bookmark(&mut self, title: String, url: String) -> bool {
        self.toggle_bookmark_in_folder(title, url, "")
    }

    pub fn toggle_bookmark_in_folder(&mut self, title: String, url: String, folder: &str) -> bool {
        if let Some(idx) = self.bookmarks.iter().position(|b| b.url == url) {
            self.bookmarks.remove(idx);
            self.save_bookmarks();
            false
        } else {
            self.bookmarks.insert(
                0,
                Bookmark {
                    title: if title.is_empty() { url.clone() } else { title },
                    url,
                    added_at: chrono::Local::now().to_rfc3339(),
                    folder: folder.trim().to_string(),
                },
            );
            self.save_bookmarks();
            true
        }
    }

    pub fn set_bookmark_folder(&mut self, url: &str, folder: &str) {
        if let Some(bm) = self.bookmarks.iter_mut().find(|b| b.url == url) {
            bm.folder = folder.trim().to_string();
            self.save_bookmarks();
        }
    }

    pub fn push_history(&mut self, title: String, url: String) {
        if url.is_empty() || url.starts_with("http://stryx.localhost") || url.starts_with("stryx://") {
            return;
        }
        if self.history.first().map(|h| h.url.as_str()) == Some(url.as_str()) {
            if let Some(first) = self.history.first_mut() {
                if !title.is_empty() {
                    first.title = title;
                }
            }
            return;
        }
        self.history.insert(
            0,
            HistoryEntry {
                title: if title.is_empty() { url.clone() } else { title },
                url,
                visited_at: chrono::Local::now().to_rfc3339(),
            },
        );
        if self.history.len() > 500 {
            self.history.truncate(500);
        }
    }

    pub fn custom_wallpaper_file(&self) -> PathBuf {
        self.data_dir.join("custom-wallpaper")
    }

    pub fn custom_wallpaper_closed_file(&self) -> PathBuf {
        self.data_dir.join("custom-wallpaper-closed")
    }

    pub fn user_themes_dir(&self) -> PathBuf {
        self.data_dir.join("themes")
    }

    pub fn user_sounds_dir(&self) -> PathBuf {
        self.data_dir.join("sounds")
    }

    pub fn list_user_themes(&self) -> Vec<UserThemePack> {
        let dir = self.user_themes_dir();
        let Ok(entries) = fs::read_dir(&dir) else { return Vec::new() };
        let mut packs = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let manifest = path.join("theme.json");
            if let Ok(raw) = fs::read_to_string(&manifest) {
                if let Ok(pack) = serde_json::from_str::<UserThemePack>(&raw) {
                    if is_safe_id(&pack.id) && path.join(&pack.open_file).is_file() {
                        packs.push(pack);
                    }
                }
            }
        }
        packs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        packs
    }

    pub fn import_user_theme_folder(&self, src_dir: &Path) -> Result<UserThemePack, String> {
        if !src_dir.is_dir() {
            return Err("Dossier invalide.".into());
        }
        let folder_name = src_dir
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("custom-theme");
        let base_slug = sanitize_slug(folder_name);
        let themes_root = self.user_themes_dir();
        let _ = fs::create_dir_all(&themes_root);

        let mut id = format!("user-{base_slug}");
        let mut n = 2usize;
        while themes_root.join(&id).exists() {
            id = format!("user-{base_slug}-{n}");
            n += 1;
        }
        let dest = themes_root.join(&id);
        fs::create_dir_all(&dest).map_err(|e| format!("Création dossier échouée: {e}"))?;

        let mut files: Vec<PathBuf> = fs::read_dir(src_dir)
            .map_err(|e| format!("Lecture dossier échouée: {e}"))?
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_file())
            .collect();
        files.sort();

        let is_img = |p: &Path| {
            matches!(
                p.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).as_deref(),
                Some("jpg" | "jpeg" | "png" | "webp" | "gif")
            )
        };
        let is_vid = |p: &Path| {
            matches!(
                p.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).as_deref(),
                Some("mp4" | "webm")
            )
        };
        let is_aud = |p: &Path| {
            matches!(
                p.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).as_deref(),
                Some("mp3" | "wav" | "ogg" | "m4a" | "flac")
            )
        };

        let stem_lc = |p: &Path| {
            p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_lowercase()
        };

        // Optional existing theme.json metadata
        let meta_val: Option<serde_json::Value> = fs::read_to_string(src_dir.join("theme.json"))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok());

        let open_src = files
            .iter()
            .find(|p| is_img(p) && stem_lc(p) == "open")
            .or_else(|| files.iter().find(|p| is_vid(p)))
            .or_else(|| files.iter().find(|p| is_img(p) && !stem_lc(p).contains("closed") && !stem_lc(p).contains("blink")))
            .or_else(|| files.iter().find(|p| is_img(p)))
            .cloned()
            .ok_or_else(|| {
                let _ = fs::remove_dir_all(&dest);
                "Aucune image ou vidéo trouvée dans ce dossier.".to_string()
            })?;

        let closed_src = if is_img(&open_src) {
            files
                .iter()
                .find(|p| is_img(p) && *p != &open_src && (stem_lc(p) == "closed" || stem_lc(p).contains("closed") || stem_lc(p).contains("blink")))
                .cloned()
        } else {
            None
        };

        let sound_src = files
            .iter()
            .find(|p| is_aud(p) && stem_lc(p).contains("ambient"))
            .or_else(|| files.iter().find(|p| is_aud(p)))
            .cloned();

        let ext_of = |p: &Path| {
            p.extension().and_then(|e| e.to_str()).unwrap_or("jpg").to_lowercase()
        };
        let open_name = format!("open.{}", ext_of(&open_src));
        fs::copy(&open_src, dest.join(&open_name)).map_err(|e| format!("Copie média échouée: {e}"))?;

        let closed_file = if let Some(cs) = closed_src {
            let cname = format!("closed.{}", ext_of(&cs));
            fs::copy(&cs, dest.join(&cname)).ok().map(|_| cname)
        } else {
            None
        };

        let sound_file = if let Some(ss) = sound_src {
            let sname = format!("ambient.{}", ext_of(&ss));
            fs::copy(&ss, dest.join(&sname)).ok().map(|_| sname)
        } else {
            None
        };

        let default_mode = if is_vid(&open_src) { "media" } else { "character" };
        let name = meta_val
            .as_ref()
            .and_then(|v| v.get("name"))
            .and_then(|n| n.as_str().or_else(|| n.get("fr").and_then(|x| x.as_str())))
            .map(|s| s.to_string())
            .unwrap_or_else(|| folder_name.to_string());
        let desc = meta_val
            .as_ref()
            .and_then(|v| v.get("desc"))
            .and_then(|d| d.as_str().or_else(|| d.get("fr").and_then(|x| x.as_str())))
            .map(|s| s.to_string())
            .unwrap_or_else(|| {
                if closed_file.is_some() {
                    "Pack dossier importé — cheveux WebGL2 & clignement".into()
                } else if is_vid(&open_src) {
                    "Pack dossier importé — vidéo animée en boucle".into()
                } else {
                    "Pack dossier importé — fond animé STRYX".into()
                }
            });
        let mode = meta_val
            .as_ref()
            .and_then(|v| v.get("mode").and_then(|m| m.as_str()))
            .unwrap_or(default_mode)
            .to_string();
        let hair_sway = meta_val
            .as_ref()
            .and_then(|v| v.get("hairSway").and_then(|b| b.as_bool()))
            .unwrap_or(mode == "character");
        let face_center = meta_val
            .as_ref()
            .and_then(|v| v.get("faceCenter").and_then(|a| a.as_array()))
            .and_then(|arr| {
                if arr.len() == 2 {
                    Some([arr[0].as_f64()? as f32, arr[1].as_f64()? as f32])
                } else {
                    None
                }
            })
            .unwrap_or([0.27, 0.35]);

        let has_blink = closed_file.is_some()
            && meta_val
                .as_ref()
                .and_then(|v| v.get("hasBlink").and_then(|b| b.as_bool()))
                .unwrap_or(true);

        let pack = UserThemePack {
            id,
            name,
            desc,
            mode,
            open_file: open_name,
            closed_file,
            sound_file,
            has_blink,
            hair_sway,
            face_center,
            sway_amp: 0.0048,
            sway_speed: 1.0,
            stars_behind: true,
            halo_enabled: true,
            right_fade: 0.85,
            anchor_y: 0.34,
            accent_color: None,
        };
        save_json(&dest.join("theme.json"), &pack);
        Ok(pack)
    }

    pub fn create_custom_theme_pack(
        &self,
        name: &str,
        desc: &str,
        mode: &str,
        open_src: &Path,
        closed_src: Option<&Path>,
        sound_src: Option<&Path>,
        face_center: [f32; 2],
        hair_sway: bool,
        sway_amp: f32,
        sway_speed: f32,
        stars_behind: bool,
        halo_enabled: bool,
        right_fade: f32,
        anchor_y: f32,
        accent_color: Option<String>,
    ) -> Result<UserThemePack, String> {
        if !open_src.is_file() {
            return Err("Veuillez sélectionner une image ou vidéo principale.".into());
        }
        let base_slug = sanitize_slug(if name.trim().is_empty() { "mon-theme" } else { name });
        let themes_root = self.user_themes_dir();
        let _ = fs::create_dir_all(&themes_root);
        let mut id = format!("user-{base_slug}");
        let mut n = 2usize;
        while themes_root.join(&id).exists() {
            id = format!("user-{base_slug}-{n}");
            n += 1;
        }
        let dest = themes_root.join(&id);
        fs::create_dir_all(&dest).map_err(|e| format!("Création dossier échouée: {e}"))?;
        let ext_of = |p: &Path| p.extension().and_then(|e| e.to_str()).unwrap_or("jpg").to_lowercase();
        let open_name = format!("open.{}", ext_of(open_src));
        fs::copy(open_src, dest.join(&open_name)).map_err(|e| format!("Copie média échouée: {e}"))?;
        let closed_file = closed_src.filter(|p| p.is_file()).and_then(|cs| {
            let nm = format!("closed.{}", ext_of(cs));
            fs::copy(cs, dest.join(&nm)).ok().map(|_| nm)
        });
        let sound_file = sound_src.filter(|p| p.is_file()).and_then(|ss| {
            let nm = format!("ambient.{}", ext_of(ss));
            fs::copy(ss, dest.join(&nm)).ok().map(|_| nm)
        });
        let has_blink = closed_file.is_some();
        let pack = UserThemePack {
            id,
            name: if name.trim().is_empty() { "Mon Thème STRYX".into() } else { name.trim().to_string() },
            desc: if desc.trim().is_empty() { "Template personnalisé créé dans STRYX Studio".into() } else { desc.trim().to_string() },
            mode: mode.to_string(),
            open_file: open_name,
            closed_file,
            sound_file,
            has_blink,
            hair_sway,
            face_center,
            sway_amp: sway_amp.clamp(0.0, 0.012),
            sway_speed: sway_speed.clamp(0.2, 2.5),
            stars_behind,
            halo_enabled,
            right_fade: right_fade.clamp(0.0, 1.0),
            anchor_y: anchor_y.clamp(0.15, 0.7),
            accent_color,
        };
        save_json(&dest.join("theme.json"), &pack);
        Ok(pack)
    }

    pub fn delete_user_theme(&self, id: &str) -> bool {
        if !id.starts_with("user-") || !is_safe_id(id) {
            return false;
        }
        let target = self.user_themes_dir().join(id);
        if target.is_dir() {
            fs::remove_dir_all(target).is_ok()
        } else {
            false
        }
    }

    pub fn list_user_sounds(&self) -> Vec<UserSound> {
        let dir = self.user_sounds_dir();
        let Ok(entries) = fs::read_dir(&dir) else { return Vec::new() };
        let mut list = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
            if !matches!(ext.as_str(), "mp3" | "wav" | "ogg" | "m4a" | "flac" | "webm") {
                continue;
            }
            let Some(filename) = path.file_name().and_then(|n| n.to_str()).map(|s| s.to_string()) else {
                continue;
            };
            let display = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(&filename)
                .replace(['-', '_'], " ");
            list.push(UserSound {
                id: format!("user-sound:{filename}"),
                name: display,
                filename,
            });
        }
        list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        list
    }

    pub fn import_user_sound(&self, src: &Path) -> Result<UserSound, String> {
        if !src.is_file() {
            return Err("Fichier audio introuvable.".into());
        }
        let ext = src
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("mp3")
            .to_lowercase();
        if !matches!(ext.as_str(), "mp3" | "wav" | "ogg" | "m4a" | "flac" | "webm") {
            return Err("Format audio non supporté.".into());
        }
        let raw_stem = src.file_stem().and_then(|s| s.to_str()).unwrap_or("ambiance");
        let base = sanitize_slug(raw_stem);
        let dir = self.user_sounds_dir();
        let _ = fs::create_dir_all(&dir);
        let mut filename = format!("{base}.{ext}");
        let mut n = 2usize;
        while dir.join(&filename).exists() {
            filename = format!("{base}-{n}.{ext}");
            n += 1;
        }
        fs::copy(src, dir.join(&filename)).map_err(|e| format!("Copie audio échouée: {e}"))?;
        let display = raw_stem.replace(['-', '_'], " ");
        Ok(UserSound {
            id: format!("user-sound:{filename}"),
            name: display,
            filename,
        })
    }

    pub fn delete_user_sound(&self, filename: &str) -> bool {
        if !is_safe_id(filename) {
            return false;
        }
        let target = self.user_sounds_dir().join(filename);
        if target.is_file() {
            fs::remove_file(target).is_ok()
        } else {
            false
        }
    }

    pub fn export_sync_bundle(&self, target_file: &Path) -> Result<usize, String> {
        let bundle = serde_json::json!({
            "format": "stryx-sync-v1",
            "exported_at": chrono::Local::now().to_rfc3339(),
            "version": APP_VERSION,
            "account_provider": self.settings.account_provider,
            "account_email": self.settings.account_email,
            "settings": {
                "language": self.settings.language,
                "search_engine": self.settings.search_engine,
                "theme": self.settings.theme,
                "accent_color": self.settings.accent_color,
                "shooting_stars": self.settings.shooting_stars,
                "home_blink": self.settings.home_blink,
                "cursor_sparkles": self.settings.cursor_sparkles,
                "stryx_google_style": self.settings.stryx_google_style,
                "universal_dark_mode": self.settings.universal_dark_mode,
                "tracker_level": self.settings.tracker_level,
                "dark_mode_whitelist": self.settings.dark_mode_whitelist,
                "adblock_whitelist": self.settings.adblock_whitelist,
                "shortcuts": self.settings.shortcuts,
                "notes": self.settings.notes,
            },
            "bookmarks": self.bookmarks,
            "history": self.history.iter().take(400).cloned().collect::<Vec<_>>(),
            "reading_list": self.reading_list,
        });
        let text = serde_json::to_string_pretty(&bundle).map_err(|e| e.to_string())?;
        fs::write(target_file, text).map_err(|e| format!("Écriture échouée: {e}"))?;
        Ok(self.bookmarks.len() + self.history.len().min(400))
    }

    pub fn import_sync_bundle(&mut self, src_file: &Path) -> Result<(usize, usize), String> {
        let raw = fs::read_to_string(src_file).map_err(|e| format!("Lecture échouée: {e}"))?;
        let val: serde_json::Value = serde_json::from_str(&raw).map_err(|e| format!("JSON invalide: {e}"))?;
        if let Some(s) = val.get("settings") {
            self.settings.apply_patch(s);
            self.save_settings();
        }
        let mut bm_added = 0usize;
        if let Some(arr) = val.get("bookmarks").and_then(|v| serde_json::from_value::<Vec<Bookmark>>(v.clone()).ok()) {
            for b in arr {
                if !self.bookmarks.iter().any(|x| x.url == b.url) {
                    self.bookmarks.push(b);
                    bm_added += 1;
                }
            }
            self.save_bookmarks();
        }
        let mut h_added = 0usize;
        if let Some(arr) = val.get("history").and_then(|v| serde_json::from_value::<Vec<HistoryEntry>>(v.clone()).ok()) {
            for h in arr {
                if !self.history.iter().any(|x| x.url == h.url) {
                    self.history.push(h);
                    h_added += 1;
                }
            }
            if self.history.len() > 600 {
                self.history.truncate(600);
            }
            self.save_history();
        }
        if let Some(arr) = val.get("reading_list").and_then(|v| serde_json::from_value::<Vec<ReadingItem>>(v.clone()).ok()) {
            for r in arr {
                if !self.reading_list.iter().any(|x| x.url == r.url) {
                    self.reading_list.push(r);
                }
            }
            self.save_reading_list();
        }
        self.settings.last_sync_at = Some(chrono::Local::now().to_rfc3339());
        self.save_settings();
        Ok((bm_added, h_added))
    }
}

fn sanitize_slug(s: &str) -> String {
    let mut out = String::new();
    for ch in s.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch == '-' || ch == '_' || ch == ' ') && !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() { "pack".into() } else { trimmed }
}

fn is_safe_id(s: &str) -> bool {
    !s.is_empty()
        && !s.contains("..")
        && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
}

pub fn normalize_ui_theme(v: &str) -> &'static str {
    match v.trim().to_ascii_lowercase().as_str() {
        "light" | "clair" => "light",
        "system" | "pc" | "auto" => "system",
        "obsidian" | "oled" => "obsidian",
        "rose" | "pink" => "rose",
        "ocean" | "blue" => "ocean",
        "forest" | "green" => "forest",
        "violet" | "purple" => "violet",
        _ => "dark",
    }
}

pub fn resolve_ui_theme(pref: &str) -> &'static str {
    let norm = normalize_ui_theme(pref);
    if norm == "system" {
        let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
        if let Ok(key) = hkcu.open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") {
            if let Ok(v) = key.get_value::<u32, _>("AppsUseLightTheme") {
                return if v == 1 { "light" } else { "dark" };
            }
        }
        return "dark";
    }
    norm
}

/// Returns `(rgba_tuple, win32_bgr_colorref, is_dark_dwm_frame)`.
pub fn ui_theme_palette_rgb(resolved: &str) -> ((u8, u8, u8), u32, bool) {
    // Exact --bg-chrome RGB + Win32 COLORREF (0x00BBGGRR) so DWM, chrome, menus & media bubble match identically!
    match resolved {
        "light" => ((238, 240, 244), 0x00F4F0EE, false),
        "obsidian" => ((10, 10, 12), 0x000C0A0A, true),
        "rose" => ((33, 21, 29), 0x001D1521, true),
        "ocean" => ((19, 28, 39), 0x00271C13, true),
        "forest" => ((19, 30, 24), 0x00181E13, true),
        "violet" => ((27, 21, 42), 0x002A151B, true),
        _ => ((20, 21, 25), 0x00191514, true),
    }
}

pub fn normalize_theme_id(id: &str) -> &str {
    match id {
        "anime-celeste"
        | "anime-kira"
        | "anime-lyra"
        | "anime-nova"
        | "anime-ren"
        | "anime-kage"
        | "anime-raiden"
        | "anime-orion"
        | "anime-solaris"
        | "anime-kuro" => "anime-selene",
        "event-horizon" | "cosmos-quasar" | "cosmos-eclipse" | "cosmos-wormhole" => "cosmos-blackhole",
        "cosmos-planets" | "cosmos-binary" => "cosmos-saturn",
        "cosmos-iceplanet" => "cosmos-exoplanet",
        "scene-ronin" => "scene-torii",
        "cyber-minimal" => "scene-cybercity",
        other => other,
    }
}

pub fn app_data_dir() -> PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local).join("STRYX")
    } else {
        std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")).join("STRYX-Data")
    }
}

fn load_json<T: for<'de> Deserialize<'de>>(path: &PathBuf) -> Option<T> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

fn save_json<T: Serialize>(path: &PathBuf, value: &T) {
    if let Ok(text) = serde_json::to_string_pretty(value) {
        let _ = fs::write(path, text);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_settings_are_sensible() {
        let s = Settings::default();
        assert_eq!(s.language, "fr");
        assert_eq!(s.theme, "anime-selene");
        assert_eq!(s.search_engine, "stryx");
        assert!(!s.stryx_google_style);
        assert!(s.adblock_enabled);
        assert!(!s.ambient_sound_enabled);
        assert!(!s.onboarding_completed);
        assert_eq!(s.search_url("rust lang"), "http://stryx.localhost/search?q=rust+lang");
    }

    #[test]
    fn settings_patch_updates_fields() {
        let mut s = Settings::default();
        let patch = serde_json::json!({
            "theme": "event-horizon",
            "accent_color": "#7aa2ff",
            "shooting_stars": false,
            "sleep_after_minutes": 15,
            "vertical_tabs": true,
            "sidebar_dock_side": "left",
            "random_theme_on_newtab": true
        });
        s.apply_patch(&patch);
        assert_eq!(s.theme, "cosmos-blackhole");
        assert_eq!(s.accent_color, "#7aa2ff");
        assert!(!s.shooting_stars);
        assert_eq!(s.sleep_after_minutes, 15);
        assert_eq!(s.sidebar_dock_side, "left");
        assert!(s.random_theme_on_newtab);
    }

    #[test]
    fn filters_system_webview2_extensions() {
        assert!(is_system_extension("mhjfbmdgcfjbbpaeojofohoefgiehjai", "PDF Viewer"));
        assert!(is_system_extension("abc", "Microsoft Clipboard Extension"));
        assert!(is_system_extension("xyz", "Microsoft Edge PDF Viewer"));
        assert!(!is_system_extension("gighmmpiobklfepjocnamgkkbiglidom", "AdBlock"));
    }

    #[test]
    fn normalizes_and_resolves_ui_themes() {
        assert_eq!(normalize_ui_theme("rose"), "rose");
        assert_eq!(normalize_ui_theme("clair"), "light");
        assert_eq!(normalize_ui_theme("pc"), "system");
        assert_eq!(normalize_ui_theme("unknown"), "dark");
        let (_, _, light_dark) = ui_theme_palette_rgb("light");
        assert!(!light_dark);
        let (_, _, rose_dark) = ui_theme_palette_rgb("rose");
        assert!(rose_dark);
    }

    #[test]
    fn profile_lifecycle_isolates_and_protects_default() {
        let tmp = std::env::temp_dir().join(format!("stryx-prof-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let (reg, p) = create_profile(&tmp, "Travail", "#6ee7b7", "briefcase").unwrap();
        assert_eq!(reg.profiles.len(), 2);
        assert!(profile_data_dir(&tmp, &p.id).join("settings.json").is_file());
        assert!(delete_profile(&tmp, "default").is_err());
        let reg2 = delete_profile(&tmp, &p.id).unwrap();
        assert_eq!(reg2.profiles.len(), 1);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn audio_eq_and_left_dock_vertical_tabs_work() {
        let mut s = Settings::default();
        assert!(!s.audio_eq.is_modified());
        s.apply_patch(&serde_json::json!({
            "vertical_tabs": true,
            "sidebar_dock_enabled": true,
            "sidebar_dock_side": "left",
            "audio_eq": { "enabled": true, "preset": "hiphop", "balance": 2.5, "gain": 2.0, "bands": [20.0, 3.0, -1.0, 2.0, -25.0] }
        }));
        assert!(s.vertical_tabs);
        assert_eq!(s.sidebar_dock_side, "left");
        assert!(s.audio_eq.is_modified());
        assert_eq!(s.audio_eq.balance, 1.0);
        assert_eq!(s.audio_eq.gain, 1.5);
        assert_eq!(s.audio_eq.bands[0], 12.0);
        assert_eq!(s.audio_eq.bands[4], -12.0);
    }

    #[test]
    fn eco_gpu_and_telemetry_consent_default_off_and_patchable() {
        let mut s = Settings::default();
        assert!(!s.eco_gpu_mode);
        assert!(!s.telemetry_analytics_consent);
        assert!(!s.telemetry_crash_reports);
        assert_eq!(s.unload_after_minutes, 15);
        s.apply_patch(&serde_json::json!({
            "eco_gpu_mode": true,
            "telemetry_analytics_consent": true,
            "telemetry_crash_reports": true
        }));
        assert!(s.eco_gpu_mode);
        assert!(s.telemetry_analytics_consent);
        assert!(s.telemetry_crash_reports);
    }

    #[test]
    fn google_account_name_and_avatar_sanitization() {
        assert_eq!(
            sanitize_google_display_name(
                "Compte Google lucso_infinity , Abonnement Google One actif (zozooscul@gmail.com)",
                "zozooscul@gmail.com"
            ),
            "lucso_infinity"
        );
        assert_eq!(
            sanitize_google_display_name("Google Account: Alex Pro , Google AI Ultra", "alex@gmail.com"),
            "Alex Pro"
        );
        assert_eq!(
            sanitize_google_display_name("Ouvrir le menu", "enzo.dev@gmail.com"),
            "enzo.dev"
        );
        assert!(is_valid_google_avatar_url("https://lh3.googleusercontent.com/ogw/AF2bZy=s96-c"));
        assert!(is_valid_google_avatar_url("http://stryx.localhost/user-avatar/g_123.jpg"));
        assert!(!is_valid_google_avatar_url("https://ssl.gstatic.com/one/ring.png"));
        assert!(!is_valid_google_avatar_url("https://lh3.googleusercontent.com/badge.svg"));
        assert!(!is_valid_google_avatar_url(""));
    }
}
