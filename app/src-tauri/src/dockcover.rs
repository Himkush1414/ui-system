//! Smart hide: is any real window touching the dock's (or the top bar's) area?
//!
//! Each dock tells us its area at rest (the glass plus the gap to the screen
//! edge, physical px). Window events from the tracker's hook thread (show, hide,
//! move/resize, minimize, cloak, foreground) arm a one-shot 30 ms timer (not re-armed
//! while pending); when it fires we check the windows once and tell each dock whether it is covered.
//! Covered: the dock slides away and comes back over the window when the cursor
//! reaches that screen edge. No polling: nothing runs while windows stay put.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Mutex;
use tauri::Emitter;
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::UI::WindowsAndMessaging::*;

/// Window label -> (area in physical screen px, last covered state, report it again).
static AREAS: Mutex<Option<HashMap<String, (RECT, Option<bool>, bool)>>> = Mutex::new(None);
static TIMER: AtomicUsize = AtomicUsize::new(0);
/// Debug builds only (`--dev-uncover on|off`): treat the bars as never covered,
/// so screenshots can show them over a test backdrop whatever windows are open.
static IGNORE: AtomicBool = AtomicBool::new(false);
pub fn dev_uncovered() -> bool {
    cfg!(debug_assertions) && IGNORE.load(Ordering::SeqCst)
}

#[cfg(debug_assertions)]
pub fn dev_ignore(on: bool) {
    IGNORE.store(on, Ordering::SeqCst);
    if let Some(map) = AREAS.lock().unwrap().as_mut() {
        for v in map.values_mut() {
            v.2 = true; // report again
        }
    }
    arm();
}

/// The dock reports its area at rest: CSS px relative to its monitor.
#[tauri::command]
pub fn dock_area(window: tauri::WebviewWindow, x: f64, y: f64, w: f64, h: f64) -> Result<(), String> {
    let m = crate::shell::view_monitor(window.label()).ok_or("monitor gone")?;
    let s = m.scale;
    let r = RECT {
        left: m.x + (x * s).floor() as i32,
        top: m.y + (y * s).floor() as i32,
        right: m.x + ((x + w) * s).ceil() as i32,
        bottom: m.y + ((y + h) * s).ceil() as i32,
    };
    {
        let mut a = AREAS.lock().unwrap();
        let map = a.get_or_insert_with(HashMap::new);
        // A new area: report again even if the answer is unchanged, but keep the
        // last answer for `dock_covered` meanwhile (a reloading view asks at once).
        let last = map.get(window.label()).and_then(|(_, c, _)| *c);
        map.insert(window.label().to_string(), (r, last, true));
    }
    arm();
    Ok(())
}

/// The dock asks for the current answer (after loading or reloading).
#[tauri::command]
pub fn dock_covered(window: tauri::WebviewWindow) -> bool {
    AREAS.lock().unwrap().as_ref().and_then(|m| m.get(window.label())).and_then(|(_, c, _)| *c).unwrap_or(false)
}

/// Arm the check timer on the tracker thread (thread timers get their id from
/// Windows; it is kept in TIMER).
pub fn arm() {
    crate::tracker::post_to_thread(crate::tracker::WM_ARM_COVER);
}

/// Called on the tracker thread. Already armed: leave it, so a window being
/// dragged across the dock is checked every 30 ms rather than only when it stops.
pub fn arm_here() {
    if TIMER.load(Ordering::SeqCst) != 0 {
        return;
    }
    unsafe {
        let id = SetTimer(None, 0, 30, None);
        TIMER.store(id, Ordering::SeqCst);
    }
}

/// Called on the tracker thread for every WM_TIMER: true if it was ours.
pub fn on_timer(id: usize) -> bool {
    if id == 0 || id != TIMER.load(Ordering::SeqCst) {
        return false;
    }
    unsafe {
        let _ = KillTimer(None, id);
    }
    TIMER.store(0, Ordering::SeqCst);
    compute();
    true
}

unsafe extern "system" fn collect(h: HWND, l: LPARAM) -> BOOL {
    unsafe { (*(l.0 as *mut Vec<HWND>)).push(h) };
    BOOL(1)
}

/// Bounds of the windows that can cover the dock.
fn covering_windows() -> Vec<RECT> {
    let own = std::process::id();
    let mut hwnds: Vec<HWND> = Vec::new();
    let mut out = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut hwnds as *mut _ as isize));
        for h in hwnds {
            if !IsWindowVisible(h).as_bool() || IsIconic(h).as_bool() {
                continue;
            }
            let ex = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
            // Click-through overlays, tool palettes and notification-style windows do not count.
            if ex & (WS_EX_TRANSPARENT.0 | WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0) != 0 {
                continue;
            }
            let mut cloaked: u32 = 0;
            let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut _, 4);
            if cloaked != 0 {
                continue; // another virtual desktop, or not really shown
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, Some(&mut pid));
            if pid == own {
                continue;
            }
            let class = crate::tracker::class_name(h);
            if matches!(class.as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd") {
                continue;
            }
            let mut r = RECT::default();
            if DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut _ as *mut _, std::mem::size_of::<RECT>() as u32).is_err() {
                let _ = GetWindowRect(h, &mut r);
            }
            if r.right - r.left > 1 && r.bottom - r.top > 1 {
                out.push(r);
            }
        }
    }
    out
}

fn intersects(a: &RECT, b: &RECT) -> bool {
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

fn compute() {
    let mut changes: Vec<(String, bool)> = Vec::new();
    let wallpaper = crate::wallpaper::is_on();
    let none = AREAS.lock().unwrap().as_ref().is_none_or(|m| m.is_empty());
    if none && !wallpaper {
        return;
    }
    let wins = covering_windows();
    if wallpaper {
        crate::wallpaper::windows_changed(&wins);
    }
    {
        let mut a = AREAS.lock().unwrap();
        let Some(map) = a.as_mut() else { return };
        for (label, (area, last, again)) in map.iter_mut() {
            let covered = !IGNORE.load(Ordering::SeqCst) && wins.iter().any(|w| intersects(w, area));
            if *last != Some(covered) || *again {
                *last = Some(covered);
                *again = false;
                changes.push((label.clone(), covered));
            }
        }
    }
    let Some(app) = crate::hub::app() else { return };
    for (label, covered) in changes {
        // Only that window (`emit` on a window reaches every window).
        let _ = app.emit_to(tauri::EventTarget::webview_window(&label), "dock-covered", covered);
    }
}

/// A dock window went away.
pub fn forget(label: &str) {
    if let Some(m) = AREAS.lock().unwrap().as_mut() {
        m.remove(label);
    }
}
