use crate::state::{Bookmark, HistoryEntry};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::ffi::{CStr, CString};
use std::fs;
use std::os::raw::{c_char, c_int, c_void};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedBrowser {
    pub id: String,
    pub name: String,
    pub profile_count: usize,
    pub has_bookmarks: bool,
    pub has_history: bool,
    pub extension_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedExtension {
    pub browser: String,
    pub profile: String,
    pub id: String,
    pub name: String,
    pub version: String,
    pub path: String,
    pub store_url: String,
    pub icon_data: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportReport {
    pub browser: String,
    pub bookmarks_added: usize,
    pub history_added: usize,
    pub extensions_found: Vec<DetectedExtension>,
    pub extensions_loaded: usize,
    pub extensions_failed: usize,
    pub note: String,
}

fn browser_user_data_dirs() -> Vec<(&'static str, &'static str, PathBuf, bool)> {
    let mut out = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let l = PathBuf::from(&local);
        out.push(("chrome", "Google Chrome", l.join("Google/Chrome/User Data"), false));
        out.push(("edge", "Microsoft Edge", l.join("Microsoft/Edge/User Data"), false));
        out.push(("brave", "Brave", l.join("BraveSoftware/Brave-Browser/User Data"), false));
        out.push(("vivaldi", "Vivaldi", l.join("Vivaldi/User Data"), false));
    }
    if let Ok(roaming) = std::env::var("APPDATA") {
        let r = PathBuf::from(&roaming);
        out.push(("opera", "Opera", r.join("Opera Software/Opera Stable"), true));
        out.push(("firefox", "Mozilla Firefox", r.join("Mozilla/Firefox/Profiles"), true));
    }
    out
}

/// Enumerate all real profiles inside a Chromium User Data folder (Default, Profile 1, Profile 2, ...)
fn list_profiles_for(id: &str, base: &Path) -> Vec<(String, PathBuf)> {
    if !base.is_dir() {
        return Vec::new();
    }
    if id == "opera" {
        return vec![("Default".into(), base.to_path_buf())];
    }
    if id == "firefox" {
        let mut list = Vec::new();
        if let Ok(entries) = fs::read_dir(base) {
            for e in entries.flatten() {
                let p = e.path();
                if p.is_dir() && p.join("places.sqlite").is_file() {
                    let name = e.file_name().to_string_lossy().to_string();
                    list.push((name, p));
                }
            }
        }
        list.sort_by_key(|(_, p)| std::cmp::Reverse(fs::metadata(p.join("places.sqlite")).map(|m| m.len()).unwrap_or(0)));
        return list;
    }
    let mut list = Vec::new();
    if let Ok(entries) = fs::read_dir(base) {
        for e in entries.flatten() {
            let p = e.path();
            if !p.is_dir() {
                continue;
            }
            let name = e.file_name().to_string_lossy().to_string();
            if name == "Default" || name.starts_with("Profile ") {
                if p.join("Bookmarks").is_file() || p.join("History").is_file() || p.join("Extensions").is_dir() {
                    list.push((name, p));
                }
            }
        }
    }
    list.sort_by(|a, b| a.0.cmp(&b.0));
    list
}

pub fn detect_browsers() -> Vec<DetectedBrowser> {
    browser_user_data_dirs()
        .into_iter()
        .filter_map(|(id, name, base, _)| {
            let profiles = list_profiles_for(id, &base);
            if profiles.is_empty() {
                return None;
            }
            let is_ff = id == "firefox";
            let mut has_bookmarks = false;
            let mut has_history = false;
            let mut seen_exts = HashSet::new();
            for (pname, dir) in &profiles {
                if is_ff {
                    if dir.join("places.sqlite").is_file() {
                        has_bookmarks = true;
                        has_history = true;
                    }
                    if let Ok(rd) = dir.join("extensions").read_dir() {
                        for e in rd.flatten() {
                            seen_exts.insert(e.file_name().to_string_lossy().to_string());
                        }
                    }
                } else {
                    if dir.join("Bookmarks").is_file() {
                        has_bookmarks = true;
                    }
                    if dir.join("History").is_file() {
                        has_history = true;
                    }
                    for ext in scan_chromium_extensions(name, pname, &dir.join("Extensions")) {
                        seen_exts.insert(ext.id);
                    }
                }
            }
            Some(DetectedBrowser {
                id: id.into(),
                name: name.into(),
                profile_count: profiles.len(),
                has_bookmarks,
                has_history,
                extension_count: seen_exts.len(),
            })
        })
        .collect()
}

pub fn scan_all_extensions() -> Vec<DetectedExtension> {
    let mut all = Vec::new();
    let mut seen = HashSet::new();
    for (id, name, base, _) in browser_user_data_dirs() {
        if id == "firefox" {
            continue;
        }
        for (pname, dir) in list_profiles_for(id, &base) {
            for ext in scan_chromium_extensions(name, &pname, &dir.join("Extensions")) {
                let key = format!("{}:{}", id, ext.id);
                if seen.insert(key) {
                    all.push(ext);
                }
            }
        }
    }
    all.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    all
}

fn scan_chromium_extensions(browser_name: &str, profile_name: &str, ext_root: &Path) -> Vec<DetectedExtension> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(ext_root) else { return out };
    let is_edge = browser_name.to_lowercase().contains("edge");
    for entry in entries.flatten() {
        let id_dir = entry.path();
        if !id_dir.is_dir() {
            continue;
        }
        let ext_id = entry.file_name().to_string_lossy().to_string();
        if ext_id.len() < 16 {
            continue;
        }
        let Ok(vers) = fs::read_dir(&id_dir) else { continue };
        let mut candidates: Vec<(std::time::SystemTime, PathBuf)> = Vec::new();
        for v in vers.flatten() {
            let vp = v.path();
            if vp.join("manifest.json").is_file() {
                let mtime = fs::metadata(&vp).and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH);
                candidates.push((mtime, vp));
            }
        }
        candidates.sort_by(|a, b| b.0.cmp(&a.0));
        let Some((_, ver_dir)) = candidates.into_iter().next() else { continue };
        let Ok(raw) = fs::read_to_string(ver_dir.join("manifest.json")) else { continue };
        let Ok(val) = serde_json::from_str::<Value>(&raw) else { continue };
        let mut name = val
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(&ext_id)
            .to_string();
        if crate::state::is_system_extension(&ext_id, &name) {
            continue;
        }
        if name.starts_with("__MSG_") {
            name = resolve_i18n_name(&ver_dir, &name).unwrap_or_else(|| {
                // Human-readable fallback from description or folder id
                val.get("short_name")
                    .and_then(|s| s.as_str())
                    .filter(|s| !s.starts_with("__MSG_"))
                    .unwrap_or(&ext_id)
                    .to_string()
            });
        }
        let version = val.get("version").and_then(|v| v.as_str()).unwrap_or("?").to_string();
        let store_url = if is_edge {
            format!("https://microsoftedge.microsoft.com/addons/detail/{ext_id}")
        } else {
            format!("https://chromewebstore.google.com/detail/{ext_id}")
        };
        let icon_data = load_extension_icon_data_uri(&ver_dir, &val);
        out.push(DetectedExtension {
            browser: browser_name.to_string(),
            profile: profile_name.to_string(),
            id: ext_id,
            name,
            version,
            path: ver_dir.to_string_lossy().to_string(),
            store_url,
            icon_data,
        });
    }
    // Filter out internal system extensions after i18n resolution as well
    out.retain(|ext| !crate::state::is_system_extension(&ext.id, &ext.name));
    out
}

pub fn load_extension_icon_data_uri(ver_dir: &Path, manifest: &Value) -> Option<String> {
    let icons = manifest.get("icons")?.as_object()?;
    let rel = ["48", "32", "64", "128", "16"]
        .iter()
        .find_map(|k| icons.get(*k).and_then(|v| v.as_str()))
        .or_else(|| icons.values().find_map(|v| v.as_str()))?;
    let p = ver_dir.join(rel.trim_start_matches('/'));
    if !p.is_file() {
        return None;
    }
    let bytes = fs::read(&p).ok()?;
    if bytes.len() > 48_000 {
        return None;
    }
    let mime = if rel.to_lowercase().ends_with(".svg") {
        "image/svg+xml"
    } else if rel.to_lowercase().ends_with(".jpg") || rel.to_lowercase().ends_with(".jpeg") {
        "image/jpeg"
    } else {
        "image/png"
    };
    Some(format!("data:{mime};base64,{}", base64_encode(&bytes)))
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for chunk in input.chunks(3) {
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

pub fn resolve_i18n_name(ver_dir: &Path, key_raw: &str) -> Option<String> {
    let key = key_raw.trim_start_matches("__MSG_").trim_end_matches("__");
    for loc in ["fr", "en", "en_US", "en_GB", "fr_FR"] {
        let msg_path = ver_dir.join("_locales").join(loc).join("messages.json");
        let Ok(txt) = fs::read_to_string(&msg_path) else { continue };
        // Parse tolerantly via serde_json::Value (handles mixed-case duplicate keys gracefully)
        if let Ok(val) = serde_json::from_str::<Value>(&txt) {
            if let Some(obj) = val.as_object() {
                let hit = obj.get(key).or_else(|| {
                    obj.iter()
                        .find(|(k, _)| k.eq_ignore_ascii_case(key))
                        .map(|(_, v)| v)
                });
                if let Some(m) = hit.and_then(|o| o.get("message")).and_then(|s| s.as_str()) {
                    if !m.trim().is_empty() {
                        return Some(m.to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn import_from_browser(
    browser_id: &str,
    want_bookmarks: bool,
    want_history: bool,
    bookmarks: &mut Vec<Bookmark>,
    history: &mut Vec<HistoryEntry>,
) -> Result<ImportReport, String> {
    let Some((_, name, base, _)) = browser_user_data_dirs()
        .into_iter()
        .find(|(id, _, _, _)| *id == browser_id)
    else {
        return Err("Navigateur introuvable sur ce PC.".into());
    };
    let profiles = list_profiles_for(browser_id, &base);
    if profiles.is_empty() {
        return Err(format!("Aucun profil trouvé pour {name}."));
    }

    let is_ff = browser_id == "firefox";
    let mut existing_bm: HashSet<String> = bookmarks.iter().map(|b| b.url.clone()).collect();
    let mut existing_hist: HashSet<String> = history.iter().map(|h| h.url.clone()).collect();
    let mut bookmarks_added = 0usize;
    let mut history_added = 0usize;
    let mut extensions_found = Vec::new();
    let mut seen_ext_ids = HashSet::new();

    for (pname, dir) in profiles {
        if is_ff {
            let places = dir.join("places.sqlite");
            if places.is_file() {
                if want_bookmarks {
                    let rows = query_sqlite_copy(
                        &places,
                        "SELECT IFNULL(b.title,''), p.url FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id WHERE b.type = 1 AND p.url LIKE 'http%' LIMIT 800",
                    );
                    for (title, url) in rows {
                        if existing_bm.insert(url.clone()) {
                            bookmarks.push(Bookmark {
                                title: if title.is_empty() { url.clone() } else { title },
                                url,
                                added_at: chrono::Local::now().to_rfc3339(),
                                folder: String::new(),
                            });
                            bookmarks_added += 1;
                        }
                    }
                }
                if want_history {
                    let rows = query_sqlite_copy(
                        &places,
                        "SELECT IFNULL(title,''), url FROM moz_places WHERE url LIKE 'http%' ORDER BY last_visit_date DESC LIMIT 400",
                    );
                    for (title, url) in rows {
                        if existing_hist.insert(url.clone()) {
                            history.push(HistoryEntry {
                                title: if title.is_empty() { url.clone() } else { title },
                                url,
                                visited_at: chrono::Local::now().to_rfc3339(),
                            });
                            history_added += 1;
                        }
                    }
                }
            }
        } else {
            if want_bookmarks {
                let bm_path = dir.join("Bookmarks");
                if let Ok(raw) = fs::read_to_string(&bm_path) {
                    if let Ok(val) = serde_json::from_str::<Value>(&raw) {
                        let mut found = Vec::new();
                        if let Some(roots) = val.get("roots").and_then(|r| r.as_object()) {
                            for (_, node) in roots {
                                collect_chromium_bookmarks(node, "", &mut found);
                            }
                        }
                        for (title, url, folder) in found {
                            if existing_bm.insert(url.clone()) {
                                bookmarks.push(Bookmark {
                                    title: if title.is_empty() { url.clone() } else { title },
                                    url,
                                    added_at: chrono::Local::now().to_rfc3339(),
                                    folder,
                                });
                                bookmarks_added += 1;
                            }
                        }
                    }
                }
            }
            if want_history {
                let hist_path = dir.join("History");
                if hist_path.is_file() {
                    let rows = query_sqlite_copy(
                        &hist_path,
                        "SELECT IFNULL(title,''), url FROM urls WHERE url LIKE 'http%' ORDER BY last_visit_time DESC LIMIT 400",
                    );
                    for (title, url) in rows {
                        if existing_hist.insert(url.clone()) {
                            history.push(HistoryEntry {
                                title: if title.is_empty() { url.clone() } else { title },
                                url,
                                visited_at: chrono::Local::now().to_rfc3339(),
                            });
                            history_added += 1;
                        }
                    }
                }
            }
            for ext in scan_chromium_extensions(name, &pname, &dir.join("Extensions")) {
                if seen_ext_ids.insert(ext.id.clone()) {
                    extensions_found.push(ext);
                }
            }
        }
    }

    if history.len() > 800 {
        history.truncate(800);
    }

    Ok(ImportReport {
        browser: name.into(),
        bookmarks_added,
        history_added,
        extensions_found,
        extensions_loaded: 0,
        extensions_failed: 0,
        note: "Les mots de passe et cookies chiffrés par Windows DPAPI/App-Bound restent protégés par votre navigateur d'origine. Les sessions Google/Outlook se reconnectent en un clic dans Compte.".into(),
    })
}

pub fn export_bookmarks_netscape_html(bookmarks: &[Bookmark], target: &Path) -> Result<usize, String> {
    let mut html = String::from(
        "<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n<TITLE>Favoris STRYX</TITLE>\n<H1>Favoris STRYX</H1>\n<DL><p>\n",
    );
    for b in bookmarks {
        let t = html_escape(&b.title);
        let u = html_escape(&b.url);
        html.push_str(&format!("  <DT><A HREF=\"{u}\">{t}</A>\n"));
    }
    html.push_str("</DL><p>\n");
    fs::write(target, html).map_err(|e| format!("Écriture impossible: {e}"))?;
    Ok(bookmarks.len())
}

pub fn export_history_json(history: &[HistoryEntry], target: &Path) -> Result<usize, String> {
    let txt = serde_json::to_string_pretty(history).map_err(|e| e.to_string())?;
    fs::write(target, txt).map_err(|e| format!("Écriture impossible: {e}"))?;
    Ok(history.len())
}

fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn collect_chromium_bookmarks(node: &Value, current_folder: &str, out: &mut Vec<(String, String, String)>) {
    let kind = node.get("type").and_then(|v| v.as_str()).unwrap_or("");
    if kind == "url" {
        if let Some(url) = node.get("url").and_then(|v| v.as_str()) {
            if url.starts_with("http://") || url.starts_with("https://") {
                let name = node.get("name").and_then(|v| v.as_str()).unwrap_or(url);
                out.push((name.to_string(), url.to_string(), current_folder.to_string()));
            }
        }
        return;
    }
    let next_folder = if kind == "folder" {
        let nm = node.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
        match nm {
            "" | "Bookmarks bar" | "Favoris" | "Barre de favoris" | "Other bookmarks" | "Autres favoris" | "Mobile bookmarks" => current_folder,
            other => other,
        }
    } else {
        current_folder
    };
    if let Some(children) = node.get("children").and_then(|c| c.as_array()) {
        for ch in children {
            collect_chromium_bookmarks(ch, next_folder, out);
        }
    }
}

fn query_sqlite_copy(src: &Path, sql: &str) -> Vec<(String, String)> {
    let tmp = std::env::temp_dir().join(format!(
        "stryx_import_{}.sqlite",
        chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
    ));
    if fs::copy(src, &tmp).is_err() {
        return Vec::new();
    }
    let rows = unsafe { run_winsqlite_query(&tmp, sql) };
    let _ = fs::remove_file(&tmp);
    rows
}

unsafe fn run_winsqlite_query(db_path: &Path, sql: &str) -> Vec<(String, String)> {
    use windows::core::PCSTR;
    use windows::Win32::Foundation::FreeLibrary;
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryA};

    type FnOpenV2 = unsafe extern "C" fn(*const c_char, *mut *mut c_void, c_int, *const c_char) -> c_int;
    type FnPrepareV2 = unsafe extern "C" fn(*mut c_void, *const c_char, c_int, *mut *mut c_void, *mut *const c_char) -> c_int;
    type FnStep = unsafe extern "C" fn(*mut c_void) -> c_int;
    type FnColText = unsafe extern "C" fn(*mut c_void, c_int) -> *const c_char;
    type FnFinalize = unsafe extern "C" fn(*mut c_void) -> c_int;
    type FnClose = unsafe extern "C" fn(*mut c_void) -> c_int;

    let dll_name = CString::new("winsqlite3.dll").unwrap();
    let Ok(hmod) = (unsafe { LoadLibraryA(PCSTR(dll_name.as_ptr() as *const u8)) }) else {
        return Vec::new();
    };
    let get = |name: &str| -> Option<*const ()> {
        let c = CString::new(name).ok()?;
        unsafe { GetProcAddress(hmod, PCSTR(c.as_ptr() as *const u8)).map(|f| f as *const ()) }
    };
    let (Some(p_open), Some(p_prep), Some(p_step), Some(p_text), Some(p_fin), Some(p_close)) = (
        get("sqlite3_open_v2"),
        get("sqlite3_prepare_v2"),
        get("sqlite3_step"),
        get("sqlite3_column_text"),
        get("sqlite3_finalize"),
        get("sqlite3_close"),
    ) else {
        let _ = unsafe { FreeLibrary(hmod) };
        return Vec::new();
    };

    let open_v2: FnOpenV2 = unsafe { std::mem::transmute(p_open) };
    let prep_v2: FnPrepareV2 = unsafe { std::mem::transmute(p_prep) };
    let step: FnStep = unsafe { std::mem::transmute(p_step) };
    let col_text: FnColText = unsafe { std::mem::transmute(p_text) };
    let finalize: FnFinalize = unsafe { std::mem::transmute(p_fin) };
    let close: FnClose = unsafe { std::mem::transmute(p_close) };

    let path_c = match CString::new(db_path.to_string_lossy().as_bytes()) {
        Ok(c) => c,
        Err(_) => {
            let _ = unsafe { FreeLibrary(hmod) };
            return Vec::new();
        }
    };
    let sql_c = match CString::new(sql) {
        Ok(c) => c,
        Err(_) => {
            let _ = unsafe { FreeLibrary(hmod) };
            return Vec::new();
        }
    };

    let mut db: *mut c_void = std::ptr::null_mut();
    let mut rows = Vec::new();
    if unsafe { open_v2(path_c.as_ptr(), &mut db, 1, std::ptr::null()) } == 0 && !db.is_null() {
        let mut stmt: *mut c_void = std::ptr::null_mut();
        if unsafe { prep_v2(db, sql_c.as_ptr(), -1, &mut stmt, std::ptr::null_mut()) } == 0 && !stmt.is_null() {
            while unsafe { step(stmt) } == 100 {
                let p0 = unsafe { col_text(stmt, 0) };
                let p1 = unsafe { col_text(stmt, 1) };
                let title = if p0.is_null() {
                    String::new()
                } else {
                    unsafe { CStr::from_ptr(p0) }.to_string_lossy().to_string()
                };
                let url = if p1.is_null() {
                    String::new()
                } else {
                    unsafe { CStr::from_ptr(p1) }.to_string_lossy().to_string()
                };
                if !url.is_empty() {
                    rows.push((title, url));
                }
            }
            unsafe { finalize(stmt) };
        }
        unsafe { close(db) };
    }
    let _ = unsafe { FreeLibrary(hmod) };
    rows
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collects_nested_chromium_bookmarks() {
        let sample = serde_json::json!({
            "type": "folder",
            "children": [
                { "type": "url", "name": "GitHub", "url": "https://github.com" },
                { "type": "folder", "children": [
                    { "type": "url", "name": "Astral", "url": "https://stryx.astraltechnologie.fr/" },
                    { "type": "url", "name": "Bad", "url": "javascript:void(0)" }
                ]}
            ]
        });
        let mut out = Vec::new();
        collect_chromium_bookmarks(&sample, "", &mut out);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0].0, "GitHub");
        assert_eq!(out[1].1, "https://stryx.astraltechnologie.fr/");
        assert_eq!(out[0].2, "");
    }

    #[test]
    fn base64_encodes_properly() {
        assert_eq!(base64_encode(b"STRYX"), "U1RSWVg=");
        assert_eq!(base64_encode(b"hi"), "aGk=");
    }
}
