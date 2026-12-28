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
    pub has_bookmarks: bool,
    pub has_history: bool,
    pub extension_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedExtension {
    pub browser: String,
    pub id: String,
    pub name: String,
    pub version: String,
    pub path: String,
    pub store_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportReport {
    pub browser: String,
    pub bookmarks_added: usize,
    pub history_added: usize,
    pub extensions_found: Vec<DetectedExtension>,
    pub note: String,
}

fn browser_roots() -> Vec<(&'static str, &'static str, PathBuf)> {
    let mut out = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let l = PathBuf::from(&local);
        out.push(("chrome", "Google Chrome", l.join("Google/Chrome/User Data/Default")));
        out.push(("edge", "Microsoft Edge", l.join("Microsoft/Edge/User Data/Default")));
        out.push(("brave", "Brave", l.join("BraveSoftware/Brave-Browser/User Data/Default")));
        out.push(("vivaldi", "Vivaldi", l.join("Vivaldi/User Data/Default")));
    }
    if let Ok(roaming) = std::env::var("APPDATA") {
        let r = PathBuf::from(&roaming);
        out.push(("opera", "Opera", r.join("Opera Software/Opera Stable")));
        if let Some(ff) = find_firefox_profile(&r.join("Mozilla/Firefox/Profiles")) {
            out.push(("firefox", "Mozilla Firefox", ff));
        }
    }
    out
}

fn find_firefox_profile(profiles_dir: &Path) -> Option<PathBuf> {
    let entries = fs::read_dir(profiles_dir).ok()?;
    let mut best: Option<(u64, PathBuf)> = None;
    for e in entries.flatten() {
        let p = e.path();
        if !p.is_dir() {
            continue;
        }
        let places = p.join("places.sqlite");
        if places.is_file() {
            let size = fs::metadata(&places).map(|m| m.len()).unwrap_or(0);
            if best.as_ref().map(|(s, _)| size > *s).unwrap_or(true) {
                best = Some((size, p));
            }
        }
    }
    best.map(|(_, p)| p)
}

pub fn detect_browsers() -> Vec<DetectedBrowser> {
    browser_roots()
        .into_iter()
        .filter_map(|(id, name, dir)| {
            if !dir.is_dir() {
                return None;
            }
            let is_ff = id == "firefox";
            let has_bookmarks = if is_ff {
                dir.join("places.sqlite").is_file()
            } else {
                dir.join("Bookmarks").is_file()
            };
            let has_history = if is_ff {
                dir.join("places.sqlite").is_file()
            } else {
                dir.join("History").is_file()
            };
            let extension_count = if is_ff {
                dir.join("extensions").read_dir().map(|d| d.count()).unwrap_or(0)
            } else {
                scan_chromium_extensions(id, &dir.join("Extensions")).len()
            };
            if !has_bookmarks && !has_history && extension_count == 0 {
                return None;
            }
            Some(DetectedBrowser {
                id: id.into(),
                name: name.into(),
                has_bookmarks,
                has_history,
                extension_count,
            })
        })
        .collect()
}

pub fn scan_all_extensions() -> Vec<DetectedExtension> {
    let mut all = Vec::new();
    for (id, name, dir) in browser_roots() {
        if id != "firefox" && dir.join("Extensions").is_dir() {
            let mut exts = scan_chromium_extensions(name, &dir.join("Extensions"));
            all.append(&mut exts);
        }
    }
    all
}

fn scan_chromium_extensions(browser_name: &str, ext_root: &Path) -> Vec<DetectedExtension> {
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
        let mut latest: Option<PathBuf> = None;
        for v in vers.flatten() {
            let vp = v.path();
            if vp.join("manifest.json").is_file() {
                latest = Some(vp);
            }
        }
        let Some(ver_dir) = latest else { continue };
        let Ok(raw) = fs::read_to_string(ver_dir.join("manifest.json")) else { continue };
        let Ok(val) = serde_json::from_str::<Value>(&raw) else { continue };
        let mut name = val
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(&ext_id)
            .to_string();
        if name.starts_with("__MSG_") {
            name = resolve_i18n_name(&ver_dir, &name).unwrap_or_else(|| ext_id.clone());
        }
        let version = val
            .get("version")
            .and_then(|v| v.as_str())
            .unwrap_or("?")
            .to_string();
        let store_url = if is_edge {
            format!("https://microsoftedge.microsoft.com/addons/detail/{ext_id}")
        } else {
            format!("https://chromewebstore.google.com/detail/{ext_id}")
        };
        out.push(DetectedExtension {
            browser: browser_name.to_string(),
            id: ext_id,
            name,
            version,
            path: ver_dir.to_string_lossy().to_string(),
            store_url,
        });
    }
    out
}

fn resolve_i18n_name(ver_dir: &Path, key_raw: &str) -> Option<String> {
    let key = key_raw.trim_start_matches("__MSG_").trim_end_matches("__");
    for loc in ["fr", "en", "en_US", "en_GB"] {
        let msg_path = ver_dir.join("_locales").join(loc).join("messages.json");
        if let Ok(txt) = fs::read_to_string(msg_path) {
            if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                if let Some(m) = val
                    .get(key)
                    .or_else(|| val.get(key.to_lowercase()))
                    .and_then(|o| o.get("message"))
                    .and_then(|s| s.as_str())
                {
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
    let Some((_, name, dir)) = browser_roots().into_iter().find(|(id, _, _)| *id == browser_id) else {
        return Err("Navigateur introuvable sur ce PC.".into());
    };
    let is_ff = browser_id == "firefox";
    let mut existing_bm: HashSet<String> = bookmarks.iter().map(|b| b.url.clone()).collect();
    let mut existing_hist: HashSet<String> = history.iter().map(|h| h.url.clone()).collect();
    let mut bookmarks_added = 0usize;
    let mut history_added = 0usize;

    if is_ff {
        let places = dir.join("places.sqlite");
        if places.is_file() {
            if want_bookmarks {
                let rows = query_sqlite_copy(
                    &places,
                    "SELECT IFNULL(b.title,''), p.url FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id WHERE b.type = 1 AND p.url LIKE 'http%' LIMIT 500",
                );
                for (title, url) in rows {
                    if existing_bm.insert(url.clone()) {
                        bookmarks.push(Bookmark {
                            title: if title.is_empty() { url.clone() } else { title },
                            url,
                            added_at: chrono::Local::now().to_rfc3339(),
                        });
                        bookmarks_added += 1;
                    }
                }
            }
            if want_history {
                let rows = query_sqlite_copy(
                    &places,
                    "SELECT IFNULL(title,''), url FROM moz_places WHERE url LIKE 'http%' ORDER BY last_visit_date DESC LIMIT 250",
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
                            collect_chromium_bookmarks(node, &mut found);
                        }
                    }
                    for (title, url) in found {
                        if existing_bm.insert(url.clone()) {
                            bookmarks.push(Bookmark {
                                title: if title.is_empty() { url.clone() } else { title },
                                url,
                                added_at: chrono::Local::now().to_rfc3339(),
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
                    "SELECT IFNULL(title,''), url FROM urls WHERE url LIKE 'http%' ORDER BY last_visit_time DESC LIMIT 250",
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
    }

    if history.len() > 600 {
        history.truncate(600);
    }

    let extensions_found = if is_ff {
        Vec::new()
    } else {
        scan_chromium_extensions(name, &dir.join("Extensions"))
    };

    Ok(ImportReport {
        browser: name.into(),
        bookmarks_added,
        history_added,
        extensions_found,
        note: "Les mots de passe et cookies chiffrés par Windows DPAPI/App-Bound ne sont pas extractibles par un navigateur tiers. Les sessions Google/Outlook se reconnectent en un clic dans l'onglet Compte.".into(),
    })
}

fn collect_chromium_bookmarks(node: &Value, out: &mut Vec<(String, String)>) {
    let kind = node.get("type").and_then(|v| v.as_str()).unwrap_or("");
    if kind == "url" {
        if let Some(url) = node.get("url").and_then(|v| v.as_str()) {
            if url.starts_with("http://") || url.starts_with("https://") {
                let name = node.get("name").and_then(|v| v.as_str()).unwrap_or(url);
                out.push((name.to_string(), url.to_string()));
            }
        }
    }
    if let Some(children) = node.get("children").and_then(|c| c.as_array()) {
        for ch in children {
            collect_chromium_bookmarks(ch, out);
        }
    }
}

// Dynamic zero-dependency reader using Windows built-in C:\Windows\System32\winsqlite3.dll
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
    // SQLITE_OPEN_READONLY = 1
    let mut rows = Vec::new();
    if unsafe { open_v2(path_c.as_ptr(), &mut db, 1, std::ptr::null()) } == 0 && !db.is_null() {
        let mut stmt: *mut c_void = std::ptr::null_mut();
        if unsafe { prep_v2(db, sql_c.as_ptr(), -1, &mut stmt, std::ptr::null_mut()) } == 0 && !stmt.is_null() {
            // SQLITE_ROW = 100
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
        collect_chromium_bookmarks(&sample, &mut out);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0].0, "GitHub");
        assert_eq!(out[1].1, "https://stryx.astraltechnologie.fr/");
    }
}
