use crate::tabs::UserEvent;
use std::path::PathBuf;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tao::event_loop::EventLoopProxy;
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Shell::{
    Shell_NotifyIconW, NIF_ICON, NIF_MESSAGE, NIF_TIP, NIM_ADD, NIM_DELETE, NOTIFYICONDATAW,
};
use windows::Win32::UI::WindowsAndMessaging::{
    AppendMenuW, CreatePopupMenu, CreateWindowExW, DefWindowProcW, DestroyMenu, DispatchMessageW,
    GetCursorPos, GetMessageW, LoadIconW, LoadImageW, PostMessageW, PostQuitMessage,
    RegisterClassW, SetForegroundWindow, TrackPopupMenu, TranslateMessage, CW_USEDEFAULT, HICON,
    IMAGE_ICON, LR_DEFAULTSIZE, LR_LOADFROMFILE, MF_SEPARATOR, MF_STRING, MSG, TPM_BOTTOMALIGN,
    TPM_LEFTALIGN, TPM_NONOTIFY, TPM_RETURNCMD, TPM_RIGHTBUTTON, WM_APP, WM_CLOSE, WM_DESTROY,
    WM_LBUTTONDBLCLK, WM_LBUTTONUP, WM_RBUTTONUP, WNDCLASSW, WS_OVERLAPPEDWINDOW,
};

const WM_TRAYICON: u32 = WM_APP + 42;
const TRAY_UID: u32 = 1;

const IDM_OPEN: usize = 1001;
const IDM_NEWTAB: usize = 1002;
const IDM_INCOG: usize = 1003;
const IDM_MEDIA: usize = 1004;
const IDM_QUIT: usize = 1005;

static TRAY_PROXY: OnceLock<EventLoopProxy<UserEvent>> = OnceLock::new();
static TRAY_HWND: AtomicIsize = AtomicIsize::new(0);

#[derive(Debug, Clone, Copy)]
pub enum WebAppTrayAction {
    Show,
    ToggleMedia,
    Quit,
}

type WebAppCb = Arc<dyn Fn(WebAppTrayAction) + Send + Sync + 'static>;
static WEBAPP_CB: OnceLock<Mutex<Option<WebAppCb>>> = OnceLock::new();
static WEBAPP_TITLE: OnceLock<Mutex<String>> = OnceLock::new();
static WEBAPP_TRAY_HWND: AtomicIsize = AtomicIsize::new(0);

pub fn start_system_tray(proxy: EventLoopProxy<UserEvent>) {
    if TRAY_HWND.load(Ordering::SeqCst) != 0 {
        return; // Prevent duplicate tray icons within the same process
    }
    let _ = TRAY_PROXY.set(proxy);
    std::thread::Builder::new()
        .name("stryx-tray".into())
        .spawn(|| unsafe {
            let hinst = GetModuleHandleW(None).unwrap_or_default();
            let class_name = w!("STRYX_TRAY_HOST_CLASS");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(tray_wndproc),
                hInstance: hinst.into(),
                lpszClassName: class_name,
                ..Default::default()
            };
            let _ = RegisterClassW(&wc);

            let Ok(hwnd) = CreateWindowExW(
                Default::default(),
                class_name,
                w!("STRYX Tray"),
                WS_OVERLAPPEDWINDOW,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                0,
                0,
                None,
                None,
                Some(hinst.into()),
                None,
            ) else {
                return;
            };
            TRAY_HWND.store(hwnd.0 as isize, Ordering::SeqCst);

            let hicon: HICON = LoadIconW(Some(hinst.into()), PCWSTR(1 as *const u16))
                .or_else(|_| LoadIconW(None, windows::Win32::UI::WindowsAndMessaging::IDI_APPLICATION))
                .unwrap_or_default();

            let mut nid = NOTIFYICONDATAW {
                cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: hwnd,
                uID: TRAY_UID,
                uFlags: NIF_MESSAGE | NIF_ICON | NIF_TIP,
                uCallbackMessage: WM_TRAYICON,
                hIcon: hicon,
                ..Default::default()
            };
            write_tip(&mut nid, "STRYX — Navigateur Astral");
            // Delete any stale icon with same HWND/ID before adding
            let _ = Shell_NotifyIconW(NIM_DELETE, &nid);
            let _ = Shell_NotifyIconW(NIM_ADD, &nid);

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        })
        .ok();
}

pub fn remove_system_tray() {
    delete_tray_hwnd(&TRAY_HWND);
}

pub fn show_webapp_tray(app_name: String, icon_path: Option<PathBuf>, cb: WebAppCb) {
    if WEBAPP_TRAY_HWND.load(Ordering::SeqCst) != 0 {
        return; // Already shown
    }
    let cb_slot = WEBAPP_CB.get_or_init(|| Mutex::new(None));
    if let Ok(mut g) = cb_slot.lock() {
        *g = Some(cb);
    }
    let title_slot = WEBAPP_TITLE.get_or_init(|| Mutex::new(String::new()));
    if let Ok(mut t) = title_slot.lock() {
        *t = app_name.clone();
    }
    std::thread::Builder::new()
        .name("stryx-webapp-tray".into())
        .spawn(move || unsafe {
            let hinst = GetModuleHandleW(None).unwrap_or_default();
            let class_name = w!("STRYX_WEBAPP_TRAY_CLASS");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(webapp_tray_wndproc),
                hInstance: hinst.into(),
                lpszClassName: class_name,
                ..Default::default()
            };
            let _ = RegisterClassW(&wc);
            let Ok(hwnd) = CreateWindowExW(
                Default::default(),
                class_name,
                w!("STRYX App Tray"),
                WS_OVERLAPPEDWINDOW,
                CW_USEDEFAULT,
                CW_USEDEFAULT,
                0,
                0,
                None,
                None,
                Some(hinst.into()),
                None,
            ) else {
                return;
            };
            WEBAPP_TRAY_HWND.store(hwnd.0 as isize, Ordering::SeqCst);

            let custom_icon = icon_path.and_then(|p| {
                let wide = HSTRING::from(p.to_string_lossy().as_ref());
                LoadImageW(None, &wide, IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE)
                    .ok()
                    .map(|h| HICON(h.0))
            });
            let hicon = custom_icon
                .or_else(|| LoadIconW(Some(hinst.into()), PCWSTR(1 as *const u16)).ok())
                .or_else(|| LoadIconW(None, windows::Win32::UI::WindowsAndMessaging::IDI_APPLICATION).ok())
                .unwrap_or_default();

            let mut nid = NOTIFYICONDATAW {
                cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: hwnd,
                uID: TRAY_UID,
                uFlags: NIF_MESSAGE | NIF_ICON | NIF_TIP,
                uCallbackMessage: WM_TRAYICON,
                hIcon: hicon,
                ..Default::default()
            };
            write_tip(&mut nid, &format!("{app_name} — STRYX"));
            let _ = Shell_NotifyIconW(NIM_ADD, &nid);

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        })
        .ok();
}

pub fn remove_webapp_tray() {
    delete_tray_hwnd(&WEBAPP_TRAY_HWND);
}

fn delete_tray_hwnd(slot: &AtomicIsize) {
    let raw = slot.swap(0, Ordering::SeqCst);
    if raw != 0 {
        unsafe {
            let hwnd = HWND(raw as *mut std::ffi::c_void);
            let nid = NOTIFYICONDATAW {
                cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: hwnd,
                uID: TRAY_UID,
                ..Default::default()
            };
            let _ = Shell_NotifyIconW(NIM_DELETE, &nid);
            let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
        }
    }
}

fn write_tip(nid: &mut NOTIFYICONDATAW, tip: &str) {
    let wide: Vec<u16> = tip.encode_utf16().collect();
    let copy_len = wide.len().min(nid.szTip.len() - 1);
    nid.szTip[..copy_len].copy_from_slice(&wide[..copy_len]);
}

unsafe extern "system" fn tray_wndproc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_TRAYICON => {
            let ev = (lparam.0 & 0xFFFF) as u32;
            match ev {
                WM_LBUTTONUP | WM_LBUTTONDBLCLK => {
                    if let Some(p) = TRAY_PROXY.get() {
                        let _ = p.send_event(UserEvent::TrayShow);
                    }
                }
                WM_RBUTTONUP => show_tray_menu(hwnd),
                _ => {}
            }
            LRESULT(0)
        }
        WM_DESTROY => {
            let nid = NOTIFYICONDATAW {
                cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: hwnd,
                uID: TRAY_UID,
                ..Default::default()
            };
            unsafe {
                let _ = Shell_NotifyIconW(NIM_DELETE, &nid);
                PostQuitMessage(0);
            }
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

unsafe extern "system" fn webapp_tray_wndproc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_TRAYICON => {
            let ev = (lparam.0 & 0xFFFF) as u32;
            match ev {
                WM_LBUTTONUP | WM_LBUTTONDBLCLK => emit_webapp_action(WebAppTrayAction::Show),
                WM_RBUTTONUP => show_webapp_menu(hwnd),
                _ => {}
            }
            LRESULT(0)
        }
        WM_DESTROY => {
            let nid = NOTIFYICONDATAW {
                cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: hwnd,
                uID: TRAY_UID,
                ..Default::default()
            };
            unsafe {
                let _ = Shell_NotifyIconW(NIM_DELETE, &nid);
                PostQuitMessage(0);
            }
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

fn emit_webapp_action(action: WebAppTrayAction) {
    if let Some(m) = WEBAPP_CB.get() {
        if let Ok(g) = m.lock() {
            if let Some(cb) = g.as_ref() {
                cb(action);
            }
        }
    }
}

fn show_tray_menu(hwnd: HWND) {
    unsafe {
        let Ok(menu) = CreatePopupMenu() else { return };
        let _ = AppendMenuW(menu, MF_STRING, IDM_OPEN, w!("Ouvrir STRYX"));
        let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
        let _ = AppendMenuW(menu, MF_STRING, IDM_NEWTAB, w!("Nouvel onglet"));
        let _ = AppendMenuW(menu, MF_STRING, IDM_INCOG, w!("Nouvel onglet privé"));
        let _ = AppendMenuW(menu, MF_STRING, IDM_MEDIA, w!("Lecture / Pause média"));
        let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
        let _ = AppendMenuW(menu, MF_STRING, IDM_QUIT, w!("Quitter STRYX"));

        let mut pt = POINT::default();
        let _ = GetCursorPos(&mut pt);
        let _ = SetForegroundWindow(hwnd);
        let cmd = TrackPopupMenu(
            menu,
            TPM_RETURNCMD | TPM_NONOTIFY | TPM_BOTTOMALIGN | TPM_LEFTALIGN | TPM_RIGHTBUTTON,
            pt.x,
            pt.y,
            None,
            hwnd,
            None,
        );
        let _ = DestroyMenu(menu);

        if let Some(p) = TRAY_PROXY.get() {
            match cmd.0 as usize {
                IDM_OPEN => { let _ = p.send_event(UserEvent::TrayShow); }
                IDM_NEWTAB => { let _ = p.send_event(UserEvent::TrayNewTab); }
                IDM_INCOG => { let _ = p.send_event(UserEvent::TrayNewIncognito); }
                IDM_MEDIA => { let _ = p.send_event(UserEvent::TrayMediaToggle); }
                IDM_QUIT => { let _ = p.send_event(UserEvent::TrayQuit); }
                _ => {}
            }
        }
    }
}

fn show_webapp_menu(hwnd: HWND) {
    let app_name = WEBAPP_TITLE
        .get()
        .and_then(|m| m.lock().ok().map(|s| s.clone()))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Application STRYX".into());
    let open_lbl = HSTRING::from(format!("Ouvrir {app_name}"));
    let quit_lbl = HSTRING::from(format!("Quitter {app_name}"));
    unsafe {
        let Ok(menu) = CreatePopupMenu() else { return };
        let _ = AppendMenuW(menu, MF_STRING, IDM_OPEN, &open_lbl);
        let _ = AppendMenuW(menu, MF_STRING, IDM_MEDIA, w!("Lecture / Pause média"));
        let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
        let _ = AppendMenuW(menu, MF_STRING, IDM_QUIT, &quit_lbl);

        let mut pt = POINT::default();
        let _ = GetCursorPos(&mut pt);
        let _ = SetForegroundWindow(hwnd);
        let cmd = TrackPopupMenu(
            menu,
            TPM_RETURNCMD | TPM_NONOTIFY | TPM_BOTTOMALIGN | TPM_LEFTALIGN | TPM_RIGHTBUTTON,
            pt.x,
            pt.y,
            None,
            hwnd,
            None,
        );
        let _ = DestroyMenu(menu);

        match cmd.0 as usize {
            IDM_OPEN => emit_webapp_action(WebAppTrayAction::Show),
            IDM_MEDIA => emit_webapp_action(WebAppTrayAction::ToggleMedia),
            IDM_QUIT => emit_webapp_action(WebAppTrayAction::Quit),
            _ => {}
        }
    }
}
