use crate::state::HistoryEntry;
use std::collections::HashSet;
use std::mem::ManuallyDrop;
use std::ptr;
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::System::Com::StructuredStorage::{
    PROPVARIANT, PROPVARIANT_0, PROPVARIANT_0_0, PROPVARIANT_0_0_0, PropVariantClear,
};
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
    CoTaskMemAlloc, CoUninitialize, IPersistFile, STGM_READWRITE,
};
use windows::Win32::System::Variant::VT_LPWSTR;
use windows::Win32::UI::Shell::Common::{IObjectArray, IObjectCollection};
use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};
use windows::Win32::UI::Shell::{
    DestinationList, EnumerableObjectCollection, ICustomDestinationList, IShellLinkW,
    SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST,
    SetCurrentProcessExplicitAppUserModelID, ShellLink,
};
use windows_core::{GUID, Interface, PCWSTR, PWSTR};

pub const APP_USER_MODEL_ID: &str = "Astral.STRYX.Browser";
const MAX_RECENT_CLOSED: usize = 5;

const PKEY_TITLE: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0xf29f85e0_4ff9_1068_ab91_08002b27b3d9),
    pid: 2,
};
const PKEY_APP_USER_MODEL_ID: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3),
    pid: 5,
};
const PKEY_APP_USER_MODEL_RELAUNCH_CMD: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3),
    pid: 2,
};
const PKEY_APP_USER_MODEL_RELAUNCH_ICON: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3),
    pid: 3,
};
const PKEY_APP_USER_MODEL_RELAUNCH_NAME: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3),
    pid: 4,
};

#[derive(Debug, Clone, PartialEq, Eq)]
struct JumpEntry {
    title: String,
    url: String,
}

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn is_valid_jump_url(url: &str) -> bool {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return false;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("http://stryx.localhost")
        || lower.starts_with("https://stryx.localhost")
        || lower.starts_with("stryx://")
        || lower.starts_with("about:")
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("javascript:")
    {
        return false;
    }
    lower.starts_with("https://") || lower.starts_with("http://") || lower.starts_with("file://")
}

fn fallback_title_for_url(url: &str) -> String {
    if let Ok(parsed) = url::Url::parse(url) {
        if let Some(host) = parsed.host_str() {
            let clean = host.strip_prefix("www.").unwrap_or(host);
            if !clean.is_empty() {
                return clean.to_string();
            }
        }
        if parsed.scheme() == "file" {
            if let Ok(path) = parsed.to_file_path() {
                if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                    return name.to_string();
                }
            }
        }
    }
    url.to_string()
}

fn select_recent_closed(closed: &[HistoryEntry], max_items: usize) -> Vec<JumpEntry> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for entry in closed {
        if out.len() >= max_items {
            break;
        }
        let url = entry.url.trim();
        if !is_valid_jump_url(url) {
            continue;
        }
        let key = url.to_ascii_lowercase();
        if !seen.insert(key) {
            continue;
        }
        let raw_title = entry.title.trim();
        let mut title = if raw_title.is_empty() || raw_title == url {
            fallback_title_for_url(url)
        } else {
            raw_title.to_string()
        };
        if title.chars().count() > 72 {
            title = title.chars().take(71).collect::<String>() + "…";
        }
        out.push(JumpEntry {
            title,
            url: url.to_string(),
        });
    }
    out
}

pub fn set_browser_app_id() {
    let wide = to_wide(APP_USER_MODEL_ID);
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(PCWSTR(wide.as_ptr()));
    }
}

pub fn set_webapp_app_id(slug: &str) {
    let safe_slug: String = slug
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let id = if safe_slug.is_empty() {
        format!("{APP_USER_MODEL_ID}.App")
    } else {
        format!("{APP_USER_MODEL_ID}.App.{safe_slug}")
    };
    let wide = to_wide(&id);
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(PCWSTR(wide.as_ptr()));
    }
}

/// Stamp explicit AppUserModelID + Relaunch metadata directly on the window HWND so
/// Windows 10/11 groups and pins the window under the exact same taskbar button forever.
pub fn stamp_window_app_id(
    hwnd_raw: isize,
    exe_path: &std::path::Path,
    display_name: &str,
    app_id: &str,
) {
    let hwnd = windows::Win32::Foundation::HWND(hwnd_raw as *mut std::ffi::c_void);
    let exe_str = exe_path.to_string_lossy().to_string();
    let relaunch_cmd = format!("\"{exe_str}\"");
    let relaunch_icon = format!("{exe_str},0");
    unsafe {
        let Ok(store) = SHGetPropertyStoreForWindow::<IPropertyStore>(hwnd) else {
            return;
        };
        for (key, val) in [
            (&PKEY_APP_USER_MODEL_ID, app_id),
            (&PKEY_APP_USER_MODEL_RELAUNCH_CMD, relaunch_cmd.as_str()),
            (&PKEY_APP_USER_MODEL_RELAUNCH_ICON, relaunch_icon.as_str()),
            (&PKEY_APP_USER_MODEL_RELAUNCH_NAME, display_name),
        ] {
            if let Ok(mut pv) = make_propvariant_lpwstr(val) {
                let _ = store.SetValue(key, &pv);
                let _ = PropVariantClear(&mut pv);
            }
        }
        let _ = store.Commit();
    }
}

/// Self-heal existing STRYX `.lnk` files in TaskBar, Desktop, and Start Menu so their
/// `System.AppUserModel.ID` matches `APP_USER_MODEL_ID` (prevents duplicate taskbar icons!).
pub fn ensure_shortcuts_have_app_id(exe_path: &std::path::Path) {
    let exe_str = exe_path.to_string_lossy().to_string();
    let work_dir = exe_path
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let mut dirs = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        let base = std::path::PathBuf::from(&appdata);
        dirs.push(base.join(r"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"));
        dirs.push(base.join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        dirs.push(std::path::PathBuf::from(&profile).join("Desktop"));
    }

    let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    let did_init = hr.is_ok();
    let mut updated_any = false;
    for dir in dirs {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() { continue; }
            let Some(ext) = p.extension().and_then(|e| e.to_str()) else { continue };
            if !ext.eq_ignore_ascii_case("lnk") { continue; }
            let Some(stem) = p.file_stem().and_then(|s| s.to_str()) else { continue };
            let lc = stem.to_ascii_lowercase();
            if lc != "stryx" && lc != "stryx browser" { continue; }

            let ok = unsafe {
                let Ok(link) = CoCreateInstance::<_, IShellLinkW>(&ShellLink, None, CLSCTX_INPROC_SERVER) else {
                    continue;
                };
                let Ok(pf) = link.cast::<IPersistFile>() else { continue };
                let path_w = to_wide(&p.to_string_lossy());
                if pf.Load(PCWSTR(path_w.as_ptr()), STGM_READWRITE).is_err() {
                    continue;
                }
                let exe_w = to_wide(&exe_str);
                let wd_w = to_wide(&work_dir);
                let _ = link.SetPath(PCWSTR(exe_w.as_ptr()));
                if !work_dir.is_empty() {
                    let _ = link.SetWorkingDirectory(PCWSTR(wd_w.as_ptr()));
                }
                let _ = link.SetIconLocation(PCWSTR(exe_w.as_ptr()), 0);
                if let Ok(store) = link.cast::<IPropertyStore>() {
                    if let Ok(mut pv) = make_propvariant_lpwstr(APP_USER_MODEL_ID) {
                        let _ = store.SetValue(&PKEY_APP_USER_MODEL_ID, &pv);
                        let _ = PropVariantClear(&mut pv);
                        let _ = store.Commit();
                    }
                }
                pf.Save(PCWSTR(path_w.as_ptr()), true).is_ok()
            };
            if ok {
                updated_any = true;
            }
        }
    }
    if updated_any {
        unsafe {
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
        }
    }
    if did_init {
        unsafe { CoUninitialize() };
    }
}

/// Refreshes the Windows taskbar Jump List on a background STA thread so UI stays instant.
pub fn update_jump_list(closed: &[HistoryEntry]) {
    let entries = select_recent_closed(closed, MAX_RECENT_CLOSED);
    std::thread::spawn(move || {
        let _ = rebuild_jump_list_com(&entries);
    });
}

unsafe fn make_propvariant_lpwstr(text: &str) -> windows_core::Result<PROPVARIANT> {
    let wide = to_wide(text);
    let byte_len = wide.len() * std::mem::size_of::<u16>();
    let mem = unsafe { CoTaskMemAlloc(byte_len) } as *mut u16;
    if mem.is_null() {
        return Err(windows_core::Error::from_hresult(
            windows::Win32::Foundation::E_OUTOFMEMORY,
        ));
    }
    unsafe {
        ptr::copy_nonoverlapping(wide.as_ptr(), mem, wide.len());
    }
    Ok(PROPVARIANT {
        Anonymous: PROPVARIANT_0 {
            Anonymous: ManuallyDrop::new(PROPVARIANT_0_0 {
                vt: VT_LPWSTR,
                wReserved1: 0,
                wReserved2: 0,
                wReserved3: 0,
                Anonymous: PROPVARIANT_0_0_0 {
                    pwszVal: PWSTR(mem),
                },
            }),
        },
    })
}

unsafe fn create_shell_link(
    exe_path: &str,
    args: &str,
    title: &str,
    description: &str,
) -> windows_core::Result<IShellLinkW> {
    let link: IShellLinkW = unsafe { CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)? };
    let exe_w = to_wide(exe_path);
    let args_w = to_wide(args);
    let desc_w = to_wide(description);
    unsafe {
        link.SetPath(PCWSTR(exe_w.as_ptr()))?;
        link.SetArguments(PCWSTR(args_w.as_ptr()))?;
        link.SetDescription(PCWSTR(desc_w.as_ptr()))?;
        link.SetIconLocation(PCWSTR(exe_w.as_ptr()), 0)?;
    }
    let store: IPropertyStore = link.cast()?;
    let mut pv = unsafe { make_propvariant_lpwstr(title)? };
    let set_res = unsafe { store.SetValue(&PKEY_TITLE, &pv) };
    let _ = unsafe { PropVariantClear(&mut pv) };
    set_res?;
    unsafe { store.Commit()? };
    Ok(link)
}

unsafe fn collect_removed_args(removed: &IObjectArray) -> HashSet<String> {
    let mut set = HashSet::new();
    let count = unsafe { removed.GetCount().unwrap_or(0) };
    let mut buf = vec![0u16; 2048];
    for i in 0..count {
        if let Ok(link) = unsafe { removed.GetAt::<IShellLinkW>(i) } {
            if unsafe { link.GetArguments(&mut buf) }.is_ok() {
                let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
                let arg = String::from_utf16_lossy(&buf[..len])
                    .trim()
                    .trim_matches('"')
                    .to_ascii_lowercase();
                if !arg.is_empty() {
                    set.insert(arg);
                }
            }
        }
    }
    set
}

fn rebuild_jump_list_com(entries: &[JumpEntry]) -> windows_core::Result<()> {
    let exe_path = std::env::current_exe()
        .map_err(|_| windows_core::Error::from_hresult(windows::Win32::Foundation::E_FAIL))?
        .to_string_lossy()
        .to_string();

    let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
    let did_init = hr.is_ok();
    let result = unsafe {
        let list: ICustomDestinationList =
            CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;
        let app_id_w = to_wide(APP_USER_MODEL_ID);
        let _ = list.SetAppID(PCWSTR(app_id_w.as_ptr()));

        let mut min_slots: u32 = 0;
        let removed: IObjectArray = list.BeginList(&mut min_slots)?;
        let removed_args = collect_removed_args(&removed);

        // "Fermé récemment" section (up to 5 unique web/local URLs not dismissed by user)
        let max_closed = if min_slots > 0 {
            MAX_RECENT_CLOSED.min(min_slots as usize)
        } else {
            MAX_RECENT_CLOSED
        };
        let recent_col: IObjectCollection =
            CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
        let mut added_recent = 0usize;
        for entry in entries {
            if added_recent >= max_closed {
                break;
            }
            if removed_args.contains(&entry.url.to_ascii_lowercase()) {
                continue;
            }
            let args = format!("\"{}\"", entry.url.replace('"', ""));
            if let Ok(link) = create_shell_link(&exe_path, &args, &entry.title, &entry.url) {
                if recent_col.AddObject(&link).is_ok() {
                    added_recent += 1;
                }
            }
        }
        if added_recent > 0 {
            let recent_arr: IObjectArray = recent_col.cast()?;
            let cat_w = to_wide("Fermé récemment");
            let _ = list.AppendCategory(PCWSTR(cat_w.as_ptr()), &recent_arr);
        }

        // "Tâches" section matching Edge style
        let tasks_col: IObjectCollection =
            CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
        let tasks = [
            ("--new-window", "Nouvelle fenêtre", "Ouvrir une nouvelle fenêtre STRYX"),
            ("stryx://newtab", "Nouvel onglet", "Ouvrir un nouvel onglet STRYX"),
            (
                "--incognito",
                "Nouvelle fenêtre privée",
                "Ouvrir une session privée STRYX",
            ),
        ];
        for (args, title, desc) in tasks {
            if let Ok(link) = create_shell_link(&exe_path, args, title, desc) {
                let _ = tasks_col.AddObject(&link);
            }
        }
        let tasks_arr: IObjectArray = tasks_col.cast()?;
        list.AddUserTasks(&tasks_arr)?;

        list.CommitList()
    };

    if did_init {
        unsafe { CoUninitialize() };
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk(title: &str, url: &str) -> HistoryEntry {
        HistoryEntry {
            title: title.to_string(),
            url: url.to_string(),
            visited_at: "2026-12-28T05:00:00+01:00".to_string(),
        }
    }

    #[test]
    fn filters_dedupes_and_caps_recent_closed() {
        let items = vec![
            mk("New Tab", "http://stryx.localhost/newtab"),
            mk("Settings", "stryx://settings"),
            mk("About", "about:blank"),
            mk("GitHub", "https://github.com/urnova/stryx"),
            mk("GitHub Dup", "https://GITHUB.COM/urnova/stryx"),
            mk("", "https://www.youtube.com/watch?v=1"),
            mk("Three", "https://example.org/3"),
            mk("Four", "https://example.org/4"),
            mk("Five", "https://example.org/5"),
            mk("Six", "https://example.org/6"),
        ];
        let selected = select_recent_closed(&items, MAX_RECENT_CLOSED);
        assert_eq!(selected.len(), 5);
        assert_eq!(selected[0].title, "GitHub");
        assert_eq!(selected[1].title, "youtube.com");
        assert_eq!(selected[4].url, "https://example.org/5");
    }

    #[test]
    fn keeps_file_urls_and_truncates_long_titles() {
        let long_title = "A".repeat(120);
        let items = vec![mk(&long_title, "file:///C:/Users/demo/page.html")];
        let selected = select_recent_closed(&items, MAX_RECENT_CLOSED);
        assert_eq!(selected.len(), 1);
        assert!(selected[0].title.ends_with('…'));
        assert_eq!(selected[0].title.chars().count(), 72);
    }
}

