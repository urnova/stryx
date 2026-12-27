use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuickShortcut {
    pub title: String,
    pub url: String,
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
    pub accent_color: String,
    pub shooting_stars: bool,
    pub home_blink: bool,
    pub cursor_sparkles: bool,
    pub show_intro: bool,
    pub stryx_google_style: bool,
    pub universal_dark_mode: bool,
    pub adblock_enabled: bool,
    pub adblock_whitelist: Vec<String>,
    pub https_only: bool,
    pub custom_wallpaper_path: Option<String>,
    pub shortcuts: Vec<QuickShortcut>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: "fr".into(),
            search_engine: "google".into(),
            restore_tabs: true,
            offer_save_passwords: true,
            sleep_after_minutes: 5,
            unload_after_minutes: 30,
            theme: "anime-selene".into(),
            accent_color: "#ffffff".into(),
            shooting_stars: true,
            home_blink: true,
            cursor_sparkles: true,
            show_intro: true,
            stryx_google_style: true,
            universal_dark_mode: false,
            adblock_enabled: true,
            adblock_whitelist: Vec::new(),
            https_only: false,
            custom_wallpaper_path: None,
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
        }
        if let Some(v) = obj.get("https_only").and_then(|v| v.as_bool()) {
            self.https_only = v;
        }
        if let Some(v) = obj.get("adblock_whitelist") {
            if let Ok(list) = serde_json::from_value::<Vec<String>>(v.clone()) {
                self.adblock_whitelist = list;
            }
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

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SavedSession {
    pub tabs: Vec<String>,
    pub active_index: usize,
}

pub struct AppStore {
    pub data_dir: PathBuf,
    pub profile_dir: PathBuf,
    pub settings: Settings,
    pub bookmarks: Vec<Bookmark>,
    pub history: Vec<HistoryEntry>,
    pub downloads: Vec<DownloadEntry>,
}

impl AppStore {
    pub fn load() -> Self {
        let data_dir = app_data_dir();
        let profile_dir = data_dir.join("WebView2Profile");
        let _ = fs::create_dir_all(&data_dir);
        let _ = fs::create_dir_all(&profile_dir);

        let mut settings = load_json::<Settings>(&data_dir.join("settings.json")).unwrap_or_default();
        settings.theme = normalize_theme_id(&settings.theme).to_string();
        let bookmarks = load_json::<Vec<Bookmark>>(&data_dir.join("bookmarks.json")).unwrap_or_default();
        let history = load_json::<Vec<HistoryEntry>>(&data_dir.join("history.json")).unwrap_or_default();
        let downloads = load_json::<Vec<DownloadEntry>>(&data_dir.join("downloads.json")).unwrap_or_default();

        let store = Self {
            data_dir,
            profile_dir,
            settings,
            bookmarks,
            history,
            downloads,
        };
        if !store.data_dir.join("settings.json").exists() {
            store.save_settings();
        }
        store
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
                },
            );
            self.save_bookmarks();
            true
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
            self.save_history();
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
        self.save_history();
    }

    pub fn custom_wallpaper_file(&self) -> PathBuf {
        self.data_dir.join("custom-wallpaper")
    }
}

pub fn normalize_theme_id(id: &str) -> &str {
    match id {
        "anime-celeste" => "anime-selene",
        "event-horizon" => "cosmos-blackhole",
        "cosmos-planets" => "cosmos-saturn",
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
        assert!(s.stryx_google_style);
        assert!(s.adblock_enabled);
        assert_eq!(s.search_url("rust lang"), "https://www.google.com/search?q=rust+lang");
    }

    #[test]
    fn settings_patch_updates_fields() {
        let mut s = Settings::default();
        let patch = serde_json::json!({
            "theme": "event-horizon",
            "accent_color": "#7aa2ff",
            "shooting_stars": false,
            "sleep_after_minutes": 15
        });
        s.apply_patch(&patch);
        assert_eq!(s.theme, "cosmos-blackhole");
        assert_eq!(s.accent_color, "#7aa2ff");
        assert!(!s.shooting_stars);
        assert_eq!(s.sleep_after_minutes, 15);
    }
}
