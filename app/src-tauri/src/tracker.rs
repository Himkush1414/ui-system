//! Running-window tracker for the dock and the top bar's app name.
//!
//! Event-driven: a WinEvent hook on a dedicated thread. Bursts of events are
//! coalesced with a one-shot 40 ms timer that is armed only when something
//! changed. There is no polling and nothing runs while the desktop is idle.

use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, MAX_PATH};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Storage::EnhancedStorage::PKEY_AppUserModel_ID;
use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::BOOL;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Win {
    pub hwnd: isize,
    pub title: String,
    pub minimized: bool,
    /// False when the window lives on another virtual desktop.
    pub on_current_desktop: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RunningApp {
    /// Grouping key: AppUserModelID when the window has one, else the exe path (lowercase).
    pub key: String,
    pub aumid: Option<String>,
    pub exe: Option<String>,
    pub name: String,
    pub windows: Vec<Win>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Foreground {
    pub hwnd: isize,
    pub key: Option<String>,
    pub name: String,
    pub title: String,
}

static APP: OnceLock<AppHandle> = OnceLock::new();
static OWN_PID: OnceLock<u32> = OnceLock::new();
static LAST: Mutex<(Vec<RunningApp>, Foreground)> = Mutex::new((Vec::new(), Foreground { hwnd: 0, key: None, name: String::new(), title: String::new() }));
static NAMES: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
static TRACKER_THREAD: OnceLock<u32> = OnceLock::new();
/// The coalescing timer's id. Thread timers ignore the id passed in unless it
/// names an existing timer, so keep the one Windows returns.
static TIMER: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
const WM_REFRESH: u32 = WM_APP + 41;
/// Ask the tracker thread to arm the dock-cover timer.
pub const WM_ARM_COVER: u32 = WM_APP + 40;

pub fn post_to_thread(msg: u32) {
    if let Some(&tid) = TRACKER_THREAD.get() {
        unsafe {
            let _ = PostThreadMessageW(tid, msg, windows::Win32::Foundation::WPARAM(0), LPARAM(0));
        }
    }
}

fn arm_timer() {
    use std::sync::atomic::Ordering;
    unsafe {
        let id = SetTimer(None, TIMER.load(Ordering::SeqCst), 40, None);
        TIMER.store(id, Ordering::SeqCst);
    }
}

pub fn start(app: AppHandle) {
    let _ = APP.set(app);
    let _ = OWN_PID.set(std::process::id());
    std::thread::Builder::new()
        .name("window-tracker".into())
        .spawn(|| unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let _ = TRACKER_THREAD.set(windows::Win32::System::Threading::GetCurrentThreadId());
            let flags = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
            // Object events: destroy..namechange (0x8001..0x800C) and cloaked/uncloaked (0x8017..0x8018).
            let _h1 = SetWinEventHook(EVENT_OBJECT_DESTROY, EVENT_OBJECT_NAMECHANGE, None, Some(on_event), 0, 0, flags);
            let _h2 = SetWinEventHook(EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED, None, Some(on_event), 0, 0, flags);
            // System events: foreground (3) and minimize start/end (0x16..0x17).
            let _h3 = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, None, Some(on_event), 0, 0, flags);
            let _h4 = SetWinEventHook(EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND, None, Some(on_event), 0, 0, flags);
            publish(true);
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                match msg.message {
                    WM_TIMER if msg.wParam.0 != 0 && msg.wParam.0 == TIMER.load(std::sync::atomic::Ordering::SeqCst) => {
                        let _ = KillTimer(None, msg.wParam.0);
                        TIMER.store(0, std::sync::atomic::Ordering::SeqCst);
                        publish(false);
                    }
                    WM_TIMER if crate::dockcover::on_timer(msg.wParam.0) => {}
                    WM_REFRESH => publish(false),
                    WM_ARM_COVER => crate::dockcover::arm_here(),
                    _ => {
                        DispatchMessageW(&msg);
                    }
                }
            }
        })
        .expect("spawn tracker");
}

/// Ask the tracker to re-publish (e.g. after a virtual-desktop switch).
pub fn refresh() {
    post_to_thread(WM_REFRESH);
}

unsafe extern "system" fn on_event(_: HWINEVENTHOOK, event: u32, hwnd: HWND, id_object: i32, id_child: i32, _: u32, _: u32) {
    // Only whole top-level windows matter; ignore carets, cursors, children.
    if event != EVENT_SYSTEM_FOREGROUND && (id_object != OBJID_WINDOW.0 || id_child != CHILDID_SELF as i32) {
        return;
    }
    if hwnd.is_invalid() {
        return;
    }
    unsafe {
        if event != EVENT_OBJECT_DESTROY && GetAncestor(hwnd, GA_ROOT) != hwnd {
            return;
        }
        // Moves and resizes only matter to the dock's smart hide.
        if event != EVENT_OBJECT_LOCATIONCHANGE {
            // Coalesce bursts: (re)arm a one-shot timer on this thread.
            arm_timer();
        }
        crate::dockcover::arm_here();
    }
}

fn publish(force: bool) {
    let apps = snapshot();
    let fg = foreground();
    let Some(app) = APP.get() else { return };
    let mut last = LAST.lock().unwrap();
    if force || last.0 != apps {
        let _ = app.emit("apps-changed", &apps);
    }
    if force || last.1 != fg {
        let _ = app.emit("foreground-changed", &fg);
    }
    *last = (apps, fg);
}

/// Current state, for windows that load after startup.
#[tauri::command]
pub fn tracker_state() -> (Vec<RunningApp>, Foreground) {
    let last = LAST.lock().unwrap();
    (last.0.clone(), last.1.clone())
}

unsafe extern "system" fn enum_cb(h: HWND, l: LPARAM) -> BOOL {
    unsafe { (*(l.0 as *mut Vec<HWND>)).push(h) };
    BOOL(1)
}

fn snapshot() -> Vec<RunningApp> {
    let mut hwnds: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(enum_cb), LPARAM(&mut hwnds as *mut _ as isize));
    }
    // EnumWindows returns top-to-bottom z-order, so each app's first window is its
    // most recently used one.
    let mut order: Vec<String> = Vec::new();
    let mut map: HashMap<String, RunningApp> = HashMap::new();
    for h in hwnds {
        let Some(info) = describe(h) else { continue };
        let entry = map.entry(info.key.clone()).or_insert_with(|| {
            order.push(info.key.clone());
            RunningApp { key: info.key.clone(), aumid: info.aumid.clone(), exe: info.exe.clone(), name: app_name(&info), windows: vec![] }
        });
        entry.windows.push(info.win);
    }
    // Stable order: the order apps first appeared is decided by the frontend; we
    // send a key-sorted list so z-order changes alone do not reshuffle the dock.
    order.sort();
    order.into_iter().filter_map(|k| map.remove(&k)).collect()
}

struct Described {
    key: String,
    aumid: Option<String>,
    exe: Option<String>,
    win: Win,
}

/// Is `h` an app window the taskbar would show? If so, describe it.
fn describe(h: HWND) -> Option<Described> {
    unsafe {
        if !IsWindowVisible(h).as_bool() {
            return None;
        }
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
        let app_window = ex & WS_EX_APPWINDOW.0 != 0;
        if ex & WS_EX_TOOLWINDOW.0 != 0 && !app_window {
            return None;
        }
        if ex & WS_EX_NOACTIVATE.0 != 0 && !app_window {
            return None;
        }
        if GetWindow(h, GW_OWNER).map(|o| !o.is_invalid()).unwrap_or(false) && !app_window {
            return None;
        }
        let mut cloaked: u32 = 0;
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut _, 4);
        // 2 = cloaked by the shell: the window is on another virtual desktop.
        // Any other cloak (app-cloaked, inherited) means it is not really shown.
        if cloaked != 0 && cloaked != 2 {
            return None;
        }
        // UWP content windows live inside an ApplicationFrameWindow; the frame is
        // what the taskbar shows, so skip the inner CoreWindow.
        if class_name(h) == "Windows.UI.Core.CoreWindow" {
            return None;
        }
        let title = window_text(h);
        if title.is_empty() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, Some(&mut pid));
        if Some(&pid) == OWN_PID.get() {
            return None;
        }
        let (key, aumid, exe) = identity(h, pid)?;
        Some(Described {
            key,
            aumid,
            exe,
            win: Win { hwnd: h.0 as isize, title, minimized: IsIconic(h).as_bool(), on_current_desktop: cloaked == 0 },
        })
    }
}

/// Grouping identity of a window: `(key, aumid, exe)`.
///
/// * Packaged apps (`Family!App`) and browser web apps (`_crx_`) are their own
///   apps, keyed by AppUserModelID. Packaged apps often set no window AUMID, so the
///   process's package identity is used.
/// * Everything else is keyed by its executable, so e.g. every Chrome profile is
///   one Chrome in the dock, as on macOS.
pub fn identity(h: HWND, pid: u32) -> Option<(String, Option<String>, Option<String>)> {
    let exe = process_path(pid).map(|p| p.to_lowercase());
    let win_aumid = window_aumid(h);
    let proc_aumid = process_aumid(pid);
    let frame_host = exe.as_deref().is_some_and(|e| e.ends_with("\\applicationframehost.exe"));
    let distinct = |a: &str| a.contains('!') || a.contains("_crx_");
    let aumid = match (&win_aumid, &proc_aumid) {
        (Some(w), _) if distinct(w) || frame_host || proc_aumid.is_some() => Some(w.clone()),
        (_, Some(p)) => Some(p.clone()),
        _ => None,
    };
    let key = aumid.clone().or_else(|| exe.clone())?;
    Some((key, aumid, exe))
}

fn process_aumid(pid: u32) -> Option<String> {
    use windows::Win32::Storage::Packaging::Appx::GetApplicationUserModelId;
    unsafe {
        let hp = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut len: u32 = 256;
        let mut buf = vec![0u16; len as usize];
        let rc = GetApplicationUserModelId(hp, &mut len, Some(windows::core::PWSTR(buf.as_mut_ptr())));
        let _ = CloseHandle(hp);
        (rc.0 == 0 && len > 1).then(|| String::from_utf16_lossy(&buf[..(len - 1) as usize]))
    }
}

pub fn window_text(h: HWND) -> String {
    unsafe {
        let n = GetWindowTextLengthW(h);
        if n <= 0 {
            return String::new();
        }
        let mut buf = vec![0u16; n as usize + 1];
        let got = GetWindowTextW(h, &mut buf);
        String::from_utf16_lossy(&buf[..got as usize])
    }
}

pub fn process_path(pid: u32) -> Option<String> {
    unsafe {
        let hp = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = vec![0u16; MAX_PATH as usize * 4];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(hp, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(hp);
        ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
    }
}

fn window_aumid(h: HWND) -> Option<String> {
    unsafe {
        let store: IPropertyStore = SHGetPropertyStoreForWindow(h).ok()?;
        let v = store.GetValue(&PKEY_AppUserModel_ID).ok()?;
        let s = PropVariantToStringAlloc(&v).ok()?;
        let out = s.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(s.0 as *const _));
        out.filter(|s| !s.is_empty())
    }
}

fn foreground() -> Foreground {
    unsafe {
        let h = GetForegroundWindow();
        if h.is_invalid() {
            return Foreground::default();
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, Some(&mut pid));
        if Some(&pid) == OWN_PID.get() {
            // Our own shell windows never take focus; keep the previous app.
            return LAST.lock().map(|l| l.1.clone()).unwrap_or_default();
        }
        let (key, aumid, exe) = match identity(h, pid) {
            Some((k, a, e)) => (Some(k), a, e),
            None => (None, None, None),
        };
        let name = match &key {
            Some(_) => app_name(&Described {
                key: key.clone().unwrap(),
                aumid,
                exe: exe.clone(),
                win: Win { hwnd: 0, title: String::new(), minimized: false, on_current_desktop: true },
            }),
            None => String::new(),
        };
        // The desktop itself (Progman/WorkerW) reads as "File Explorer"? No: show "Desktop".
        let class = class_name(h);
        let name = if class == "Progman" || class == "WorkerW" { "Desktop".to_string() } else { name };
        Foreground { hwnd: h.0 as isize, key, name, title: window_text(h) }
    }
}

pub fn class_name(h: HWND) -> String {
    let mut buf = [0u16; 128];
    let n = unsafe { GetClassNameW(h, &mut buf) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

fn app_name(d: &Described) -> String {
    let names = NAMES.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(n) = names.lock().unwrap().get(&d.key) {
        return n.clone();
    }
    let n = crate::names::display_name(d.aumid.as_deref(), d.exe.as_deref());
    names.lock().unwrap().insert(d.key.clone(), n.clone());
    n
}

/// `ui-system.exe --diagnose`: what the tracker sees right now.
pub fn diagnose() -> serde_json::Value {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }
    let _ = OWN_PID.set(std::process::id());
    serde_json::json!({ "apps": snapshot(), "foreground": foreground() })
}
