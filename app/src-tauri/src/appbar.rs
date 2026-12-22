//! Screen-space reservation with the shell's AppBar API, so maximized windows
//! stop at the top bar and the dock exactly like they stop at the taskbar.
//!
//! Each shell view reports how much of its monitor edge it needs
//! (`shell_reserve`). The hub thread owns one hidden appbar window per
//! (monitor, edge) and keeps the shell informed. The same appbars tell us when
//! a fullscreen app (game, video) takes a monitor: the shell windows on that
//! monitor hide until it leaves.

use crate::{hub, monitors, shell};

use std::collections::BTreeMap;
use std::sync::Mutex;
use tauri::{Emitter, Manager, WebviewWindow};
use uis_restore::log;
use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Shell::*;
use windows::Win32::UI::WindowsAndMessaging::*;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub enum Edge {
    Top,
    Bottom,
    Left,
    Right,
}

impl Edge {
    fn parse(s: &str) -> Option<Edge> {
        Some(match s {
            "top" => Edge::Top,
            "bottom" => Edge::Bottom,
            "left" => Edge::Left,
            "right" => Edge::Right,
            _ => return None,
        })
    }
    fn abe(self) -> u32 {
        match self {
            Edge::Top => ABE_TOP,
            Edge::Bottom => ABE_BOTTOM,
            Edge::Left => ABE_LEFT,
            Edge::Right => ABE_RIGHT,
        }
    }
}

/// Monitor id + edge -> thickness in physical px (0 = none). Keyed by the stable
/// device name, so a reservation follows its monitor across rearrangements.
type Wants = BTreeMap<(String, Edge), i32>;

struct Bar {
    hwnd: HWND,
    monitor: String,
    edge: Edge,
    thickness: i32,
}
unsafe impl Send for Bar {}

static WANTS: Mutex<Wants> = Mutex::new(BTreeMap::new());
/// Only touched on the hub thread. Slot index = position in the vec.
static BARS: Mutex<Vec<Option<Bar>>> = Mutex::new(Vec::new());
static FULLSCREEN: Mutex<BTreeMap<String, bool>> = Mutex::new(BTreeMap::new());

/// A shell view asks for `thickness` CSS px along `edge` of its monitor.
#[tauri::command]
pub fn shell_reserve(window: WebviewWindow, edge: String, thickness: f64) -> Result<(), String> {
    let edge = Edge::parse(&edge).ok_or("bad edge")?;
    let m = monitors::by_index(shell::monitor_index(window.label()).ok_or("not a shell window")?).ok_or("monitor gone")?;
    let kind = window.label().split('-').next().unwrap_or("");
    // Nothing reserves space any more: the top bar and the dock float over
    // windows and slide away when one touches them, so showing or hiding never
    // resizes or moves a window. The top bar stays registered with zero
    // thickness, only to hear about full-screen apps (ABN_FULLSCREENAPP).
    let edge = if kind == "topbar" || kind == "notch" { edge } else { return Ok(()) };
    want(window.label(), &m.id, edge, thickness > 0.0);
    Ok(())
}

/// The windows that want to hear about full-screen apps, by label. The top bar
/// and the notch share one registration per monitor: it lasts while either
/// wants it.
static LISTENERS: Mutex<Vec<(String, String, Edge)>> = Mutex::new(Vec::new());

fn want(label: &str, monitor: &str, edge: Edge, on: bool) {
    let mut all = LISTENERS.lock().unwrap();
    all.retain(|(l, _, _)| l != label);
    if on {
        all.push((label.into(), monitor.into(), edge));
    }
    let shared = all.iter().any(|(_, m, e)| m == monitor && *e == edge);
    drop(all);
    let mut wants = WANTS.lock().unwrap();
    if shared {
        wants.insert((monitor.into(), edge), 0);
    } else {
        wants.remove(&(monitor.into(), edge));
    }
    drop(wants);
    hub::post(hub::WM_HUB_APPBARS, 0, 0);
}

/// A shell window went away (its module was turned off): it no longer listens.
pub fn forget(label: &str) {
    let known = LISTENERS.lock().unwrap().iter().find(|(l, _, _)| l == label).cloned();
    if let Some((_, monitor, edge)) = known {
        want(label, &monitor, edge, false);
    }
}

/// Forget every reservation (Restore Windows / exit). Runs synchronously when
/// called on the hub thread, otherwise via the hub.
pub fn clear_all() {
    LISTENERS.lock().unwrap().clear();
    WANTS.lock().unwrap().clear();
    hub::post(hub::WM_HUB_APPBARS, 0, 0);
}

/// Unregister everything right now (process exit). Safe from any thread: the
/// shell only needs the window handle.
pub fn remove_all_now() {
    let mut bars = BARS.lock().unwrap();
    for b in bars.iter_mut().filter_map(|b| b.take()) {
        unsafe {
            let mut abd = data(b.hwnd);
            SHAppBarMessage(ABM_REMOVE, &mut abd);
        }
    }
}

fn data(hwnd: HWND) -> APPBARDATA {
    APPBARDATA { cbSize: std::mem::size_of::<APPBARDATA>() as u32, hWnd: hwnd, ..Default::default() }
}

fn monitor_rect(id: &str) -> Option<RECT> {
    monitors::list().into_iter().find(|m| m.id == id).map(|m| RECT { left: m.x, top: m.y, right: m.x + m.width, bottom: m.y + m.height })
}

/// Tell the shell where bar `b` sits (QUERYPOS, adjust, SETPOS).
unsafe fn place(b: &Bar) {
    let Some(mr) = monitor_rect(&b.monitor) else { return };
    unsafe {
        let mut abd = data(b.hwnd);
        abd.uEdge = b.edge.abe();
        abd.rc = mr;
        SHAppBarMessage(ABM_QUERYPOS, &mut abd);
        // The shell may have moved our proposed edge inward past other bars.
        match b.edge {
            Edge::Top => abd.rc.bottom = abd.rc.top + b.thickness,
            Edge::Bottom => abd.rc.top = abd.rc.bottom - b.thickness,
            Edge::Left => abd.rc.right = abd.rc.left + b.thickness,
            Edge::Right => abd.rc.left = abd.rc.right - b.thickness,
        }
        SHAppBarMessage(ABM_SETPOS, &mut abd);
    }
}

unsafe fn create_bar_window() -> Option<HWND> {
    unsafe {
        let hinst = GetModuleHandleW(None).ok()?;
        let class = w!("UISystemAppBar");
        let wc = WNDCLASSW { lpfnWndProc: Some(bar_wndproc), hInstance: hinst.into(), lpszClassName: class, ..Default::default() };
        RegisterClassW(&wc); // fails harmlessly after the first time
        CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, class, w!("UI System AppBar"), WS_POPUP, 0, 0, 0, 0, None, None, Some(hinst.into()), None).ok()
    }
}

unsafe extern "system" fn bar_wndproc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if (hub::WM_HUB_APPBAR_CB..hub::WM_HUB_APPBAR_CB + 64).contains(&m) {
        callback((m - hub::WM_HUB_APPBAR_CB) as usize, w, l);
        return LRESULT(0);
    }
    unsafe { DefWindowProcW(h, m, w, l) }
}

/// Bring the registered bars in line with WANTS. Hub thread only.
pub fn sync() {
    let wants = WANTS.lock().unwrap().clone();
    let mut bars = BARS.lock().unwrap();
    unsafe {
        // Drop or resize existing bars.
        for slot in bars.iter_mut() {
            let Some(b) = slot else { continue };
            match wants.get(&(b.monitor.clone(), b.edge)) {
                Some(&t) if monitor_rect(&b.monitor).is_some() => {
                    if t != b.thickness {
                        b.thickness = t;
                        place(b);
                    }
                }
                _ => {
                    let mut abd = data(b.hwnd);
                    SHAppBarMessage(ABM_REMOVE, &mut abd);
                    let _ = DestroyWindow(b.hwnd);
                    *slot = None;
                }
            }
        }
        // Register new ones.
        for ((monitor, edge), t) in wants {
            if bars.iter().flatten().any(|b| b.monitor == monitor && b.edge == edge) || monitor_rect(&monitor).is_none() {
                continue;
            }
            let slot = bars.iter().position(|b| b.is_none()).unwrap_or_else(|| {
                bars.push(None);
                bars.len() - 1
            });
            if slot >= 64 {
                break;
            }
            let Some(hwnd) = create_bar_window() else { continue };
            let mut abd = data(hwnd);
            abd.uCallbackMessage = hub::WM_HUB_APPBAR_CB + slot as u32;
            if SHAppBarMessage(ABM_NEW, &mut abd) == 0 {
                log::line("app", "ABM_NEW refused");
                let _ = DestroyWindow(hwnd);
                continue;
            }
            let b = Bar { hwnd, monitor, edge, thickness: t };
            place(&b);
            bars[slot] = Some(b);
        }
    }
}

/// After Explorer restarts every appbar registration is gone: register again.
pub fn reregister() {
    {
        let mut bars = BARS.lock().unwrap();
        for b in bars.iter_mut().filter_map(|b| b.take()) {
            unsafe {
                let _ = DestroyWindow(b.hwnd);
            }
        }
    }
    sync();
}

/// Appbar notifications (hub thread).
pub fn callback(slot: usize, w: WPARAM, l: LPARAM) {
    let (monitor, edge) = {
        let bars = BARS.lock().unwrap();
        match bars.get(slot).and_then(|b| b.as_ref()) {
            Some(b) => (b.monitor.clone(), b.edge),
            None => return,
        }
    };
    match w.0 as u32 {
        ABN_POSCHANGED => {
            let bars = BARS.lock().unwrap();
            if let Some(Some(b)) = bars.get(slot) {
                unsafe { place(b) };
            }
        }
        ABN_FULLSCREENAPP => {
            let on = l.0 != 0;
            let mut fs = FULLSCREEN.lock().unwrap();
            if fs.get(&monitor).copied().unwrap_or(false) == on {
                return; // every bar on the monitor reports it; act once
            }
            fs.insert(monitor.clone(), on);
            drop(fs);
            let _ = edge;
            set_fullscreen(&monitor, on);
        }
        _ => {}
    }
}

/// Debug builds only (`--dev-uncover on`): full-screen reports are logged but
/// do not hide the bars, so screenshots over a full-screen test backdrop work.
static IGNORE_FULLSCREEN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg_attr(not(debug_assertions), allow(dead_code))]
pub fn dev_ignore_fullscreen(on: bool) {
    IGNORE_FULLSCREEN.store(on, std::sync::atomic::Ordering::SeqCst);
    let open: Vec<String> = FULLSCREEN.lock().unwrap().iter().filter(|(_, v)| **v).map(|(k, _)| k.clone()).collect();
    for m in open {
        apply_fullscreen(&m, !on);
    }
}

#[cfg(debug_assertions)]
pub fn dev_mark_fullscreen() {
    if let Some(m) = monitors::list().into_iter().find(|m| m.primary) {
        FULLSCREEN.lock().unwrap().insert(m.id.clone(), true);
        log::line("app", &format!("dev: {} marked full screen", m.id));
    }
}

fn set_fullscreen(monitor: &str, on: bool) {
    log::line("app", &format!("fullscreen app {} on {monitor}", if on { "opened" } else { "closed" }));
    if IGNORE_FULLSCREEN.load(std::sync::atomic::Ordering::SeqCst) {
        return;
    }
    apply_fullscreen(monitor, on);
}

fn apply_fullscreen(monitor: &str, on: bool) {
    let Some(app) = hub::app() else { return };
    let Some(m) = monitors::list().into_iter().find(|m| m.id == monitor) else { return };
    for kind in ["topbar", "dock", "notch"] {
        if let Some(w) = app.get_webview_window(&format!("{kind}-{}", m.index)) {
            let _ = w.emit("fullscreen", on);
            // Direct ShowWindow: tao's show/hide may re-apply its own styles.
            if let Some(h) = shell::hwnd(&w) {
                if kind == "notch" {
                    crate::notch::show_shadow(h.0 as isize, !on);
                }
                unsafe {
                    let _ = ShowWindow(h, if on { SW_HIDE } else { SW_SHOWNOACTIVATE });
                }
            }
        }
    }
}

/// Does a window at `w` cover the whole monitor `m` (left, top, right, bottom)?
pub fn covers(w: [i32; 4], m: [i32; 4]) -> bool {
    w[0] <= m[0] && w[1] <= m[1] && w[2] >= m[2] && w[3] >= m[3]
}

/// Heartbeat (hub thread, every 2 s): a monitor marked full screen must still
/// have a visible window covering it. If the shell's "full screen closed"
/// never came (Explorer restarted, our bar went away), clear the mark so the
/// bars come back and the hot corners work again: never stuck hidden.
pub fn check_fullscreen() {
    let marked: Vec<String> = FULLSCREEN.lock().unwrap().iter().filter(|(_, v)| **v).map(|(k, _)| k.clone()).collect();
    if marked.is_empty() {
        return;
    }
    let wins = full_windows();
    for id in marked {
        let Some(r) = monitor_rect(&id) else {
            FULLSCREEN.lock().unwrap().remove(&id);
            continue;
        };
        let m = [r.left, r.top, r.right, r.bottom];
        if !wins.iter().any(|w| covers(*w, m)) {
            FULLSCREEN.lock().unwrap().insert(id.clone(), false);
            log::line("app", &format!("fullscreen app on {id} is gone (no notice came): bars back"));
            if !IGNORE_FULLSCREEN.load(std::sync::atomic::Ordering::SeqCst) {
                apply_fullscreen(&id, false);
            }
        }
    }
}

/// Rectangles of visible, uncloaked, not minimized top-level windows of other
/// processes, except the desktop's own.
fn full_windows() -> Vec<[i32; 4]> {
    use windows::core::BOOL;
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    unsafe extern "system" fn each(h: HWND, l: LPARAM) -> BOOL {
        unsafe {
            let out = &mut *(l.0 as *mut Vec<[i32; 4]>);
            if !IsWindowVisible(h).as_bool() || IsIconic(h).as_bool() {
                return true.into();
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, Some(&mut pid));
            if pid == std::process::id() {
                return true.into();
            }
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut _, 4);
            if cloaked != 0 {
                return true.into();
            }
            let mut cls = [0u16; 32];
            let n = GetClassNameW(h, &mut cls) as usize;
            let cls = String::from_utf16_lossy(&cls[..n]);
            if cls == "Progman" || cls == "WorkerW" {
                return true.into();
            }
            let mut r = RECT::default();
            if GetWindowRect(h, &mut r).is_ok() {
                out.push([r.left, r.top, r.right, r.bottom]);
            }
            true.into()
        }
    }
    let mut out: Vec<[i32; 4]> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&mut out as *mut _ as isize));
    }
    out
}

pub fn is_fullscreen(monitor: &str) -> bool {
    !IGNORE_FULLSCREEN.load(std::sync::atomic::Ordering::SeqCst) && FULLSCREEN.lock().unwrap().get(monitor).copied().unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_registration_lasts_while_the_bar_or_the_notch_wants_it() {
        let key = ("test-monitor".to_string(), Edge::Top);
        let there = || WANTS.lock().unwrap().contains_key(&key);
        want("topbar-9", &key.0, Edge::Top, true);
        want("notch-9", &key.0, Edge::Top, true);
        forget("topbar-9");
        assert!(there(), "the notch still listens");
        forget("notch-9");
        assert!(!there(), "nobody listens any more");
    }

    #[test]
    fn a_full_screen_window_covers_its_monitor() {
        let m = [0, 0, 1920, 1080];
        assert!(covers([0, 0, 1920, 1080], m));
        assert!(covers([-8, -8, 1928, 1088], m), "a borderless window a little larger still covers");
        assert!(!covers([0, 0, 1920, 1040], m), "a maximized window leaves the taskbar's strip");
        assert!(!covers([1920, 0, 3840, 1080], m), "a window on the next monitor does not count");
        let second = [1920, 0, 3840, 1080];
        assert!(covers([1920, 0, 3840, 1080], second));
    }
}
