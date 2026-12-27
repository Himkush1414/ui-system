//! Shell windows: one top bar and one dock per monitor (plus a popup created on
//! demand). They are transparent, borderless, topmost, absent from Alt+Tab and
//! the taskbar, and never take focus from the app you are using.
//!
//! The frontend owns all design math. Each view tells us where its window goes
//! (`shell_place`) and which parts are clickable (`shell_hit`). Everything outside
//! the hit region is click-through, so the transparent area above the dock never
//! blocks the window underneath.

use crate::monitors::{self, Monitor};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Gdi::{CombineRgn, CreateRectRgn, DeleteObject, SetWindowRgn, HRGN, RGN_OR};
use windows::Win32::UI::WindowsAndMessaging::*;

pub const KINDS: [&str; 5] = ["topbar", "dock", "notch", "wings", "side"];

pub fn hwnd(w: &WebviewWindow) -> Option<HWND> {
    w.hwnd().ok().map(|h| HWND(h.0 as *mut _))
}

/// Which monitor a shell window belongs to, from its label (`dock-1` → 1).
pub fn monitor_index(label: &str) -> Option<usize> {
    label.rsplit_once('-').and_then(|(_, i)| i.parse().ok())
}

pub fn wanted_monitors(app: &AppHandle) -> Vec<Monitor> {
    let mode = app.state::<crate::config::Config>().general_str("monitors", "all");
    monitors::list().into_iter().filter(|m| mode != "primary" || m.primary).collect()
}

/// The dock replaces the taskbar (it may use the whole screen). Otherwise the
/// dock keeps to the work area, so it sits beside the real Windows taskbar
/// (above a bottom taskbar) and never covers it.
static DOCK_FULL: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn set_dock_full(full: bool) -> bool {
    DOCK_FULL.swap(full, std::sync::atomic::Ordering::SeqCst) != full
}

/// The rectangle a shell view lays itself out in: its monitor, except for a
/// dock that keeps the taskbar, which gets the monitor's work area.
pub fn view_monitor(label: &str) -> Option<Monitor> {
    let mut m = monitors::by_index(monitor_index(label)?)?;
    if label.starts_with("dock-") && !DOCK_FULL.load(std::sync::atomic::Ordering::SeqCst) {
        let [l, t, r, b] = m.work;
        if r - l > 200 && b - t > 200 {
            (m.x, m.y, m.width, m.height) = (l, t, r - l, b - t);
        }
    }
    Some(m)
}

/// Close every shell window (Restore Windows / paused).
pub fn close_all(app: &AppHandle) {
    for (label, w) in app.webview_windows() {
        if KINDS.iter().chain(["popup", "float", "overview", "saver"].iter()).any(|k| label.starts_with(&format!("{k}-"))) {
            crate::overview::forget(&label);
            crate::saver::forget();
            crate::dockcover::forget(&label);
            crate::drops::forget(&label);
            crate::notch::forget(&w);
            crate::glass::forget(&w);
            crate::edges::forget(w.label());
            let _ = w.destroy();
        }
    }
}

/// Create missing shell windows and close those whose monitor is gone.
/// While UI System is paused (restore hotkey / Restore Windows) there are none.
pub fn ensure(app: &AppHandle) {
    if crate::safety::is_suspended() {
        close_all(app);
        return;
    }
    let mons = wanted_monitors(app);
    let plan = app.state::<crate::config::Config>().plan();
    let kinds: Vec<&str> = KINDS.iter().copied().filter(|k| match *k { "dock" => plan.dock, "notch" => plan.notch, "wings" => plan.wings, "side" => plan.side, _ => plan.host }).collect();
    let wanted: Vec<String> = mons
        .iter()
        .flat_map(|m| kinds.iter().map(move |k| format!("{k}-{}", m.index)))
        .collect();
    for (label, w) in app.webview_windows() {
        let is_shell = KINDS.iter().chain(["popup", "float"].iter()).any(|k| label.starts_with(&format!("{k}-")));
        let wanted_popup = (label.starts_with("popup-") || label.starts_with("float-"))
            && mons.iter().any(|m| label == format!("popup-{}", m.index) || label == format!("float-{}", m.index));
        if is_shell && !wanted.contains(&label) && !wanted_popup {
            crate::dockcover::forget(&label);
            crate::drops::forget(&label);
            crate::notch::forget(&w);
            crate::glass::forget(&w);
            crate::edges::forget(w.label());
            let _ = crate::corners::corners_set(w.clone(), None);
            crate::appbar::forget(&label);
            uis_restore::log::line("app", &format!("shell: closing {label}"));
            let _ = w.destroy();
        }
    }
    for m in &mons {
        crate::popup::ensure(app, m);
        for kind in kinds.iter().copied() {
            let label = format!("{kind}-{}", m.index);
            if app.get_webview_window(&label).is_none() {
                uis_restore::log::line("app", &format!("shell: creating {label}"));
                if let Err(e) = create(app, kind, m) {
                    uis_restore::log::line("app", &format!("cannot create {label}: {e}"));
                }
            }
        }
    }
}

pub fn create(app: &AppHandle, kind: &str, m: &Monitor) -> tauri::Result<WebviewWindow> {
    let label = format!("{kind}-{}", m.index);
    // A new window has no place until its page gives it one.
    PLACES.lock().unwrap().remove(&label);
    let url = WebviewUrl::App(format!("index.html?view={kind}&monitor={}", m.index).into());
    let w = WebviewWindowBuilder::new(app, &label, url)
        .title(crate::APP_NAME)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(false)
        .build()?;
    if let Some(h) = hwnd(&w) {
        make_bare(h, WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE);
    }
    // Debug builds only: what Windows tells of a drag (no names), for file-drag.ps1.
    #[cfg(debug_assertions)]
    {
        let label = label.clone();
        w.on_window_event(move |e| {
            if let tauri::WindowEvent::DragDrop(d) = e {
                let what = match d {
                    tauri::DragDropEvent::Enter { paths, .. } => format!("enter, {} file(s)", paths.len()),
                    tauri::DragDropEvent::Drop { paths, .. } => format!("drop, {} file(s)", paths.len()),
                    tauri::DragDropEvent::Leave => "leave".into(),
                    _ => return,
                };
                uis_restore::log::line("app", &format!("dev {label}: drag {what}"));
            }
        });
    }
    Ok(w)
}

/// Turn a window into a bare popup: no caption, system menu or sizing frame.
/// An undecorated window that still has WS_CAPTION gets a classic title bar
/// painted over it whenever it is deactivated (WM_NCACTIVATE).
pub fn make_bare(h: HWND, add_ex: WINDOW_EX_STYLE) {
    unsafe {
        let style = GetWindowLongPtrW(h, GWL_STYLE) as u32;
        let strip = WS_CAPTION.0 | WS_SYSMENU.0 | WS_MINIMIZEBOX.0 | WS_MAXIMIZEBOX.0 | WS_THICKFRAME.0;
        SetWindowLongPtrW(h, GWL_STYLE, ((style & !strip) | WS_POPUP.0) as isize);
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        SetWindowLongPtrW(h, GWL_EXSTYLE, ex | add_ex.0 as isize);
        let _ = windows::Win32::UI::Shell::SetWindowSubclass(h, Some(bare_proc), 0x5549, 0);
        let _ = SetWindowPos(h, None, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
    }
}

/// No non-client area, ever: the default handlers would otherwise paint a
/// caption band into the (transparent) window when activation changes.
unsafe extern "system" fn bare_proc(h: HWND, m: u32, w: windows::Win32::Foundation::WPARAM, l: windows::Win32::Foundation::LPARAM, _id: usize, _data: usize) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::Foundation::LRESULT;
    match m {
        WM_NCACTIVATE => LRESULT(1),
        WM_NCPAINT => LRESULT(0),
        WM_NCCALCSIZE if w.0 != 0 => LRESULT(0),
        _ => unsafe { windows::Win32::UI::Shell::DefSubclassProc(h, m, w, l) },
    }
}

/// Monitor info for the calling window, in CSS px (= physical px / scale).
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewMonitor {
    index: usize,
    id: String,
    primary: bool,
    scale: f64,
    width: f64,
    height: f64,
}

#[tauri::command]
pub fn shell_monitor(window: WebviewWindow) -> Option<ViewMonitor> {
    let m = view_monitor(window.label())?;
    Some(ViewMonitor {
        index: m.index,
        id: m.id.clone(),
        primary: m.primary,
        scale: m.scale,
        width: m.width as f64 / m.scale,
        height: m.height as f64 / m.scale,
    })
}

/// Where each window's page last wanted it: `x, y, w, h` in CSS px, or None for
/// "not on the screen". A full-screen app hides all of them; afterwards only
/// this decides which come back. (They all came back once: the host window of
/// a hidden top bar has no place, so it lay over the middle of the screen,
/// unseen, 800 x 600 as it was made, and took every click there.)
static PLACES: std::sync::Mutex<std::collections::BTreeMap<String, Option<[f64; 4]>>> = std::sync::Mutex::new(std::collections::BTreeMap::new());

/// The place a window goes back to; None: it stays hidden (its page wants that,
/// or has not said anything yet).
fn place_of(label: &str) -> Option<[f64; 4]> {
    PLACES.lock().unwrap().get(label).copied().flatten()
}

/// A full-screen app came to or left the window's monitor.
pub fn fullscreen_over(window: &WebviewWindow, on: bool) {
    let to = if on { None } else { place_of(window.label()) };
    if let Err(e) = put(window, to) {
        uis_restore::log::line("app", &format!("cannot place {}: {e}", window.label()));
    }
}

/// Place the calling window at `x, y, w, h` (CSS px relative to its monitor).
#[tauri::command]
pub fn shell_place(window: WebviewWindow, x: f64, y: f64, w: f64, h: f64, visible: bool) -> Result<(), String> {
    let to = visible.then_some([x, y, w, h]);
    // Written down first: during a full-screen app this is what counts after it.
    PLACES.lock().unwrap().insert(window.label().to_string(), to);
    put(&window, to)
}

/// `h` goes right below `over`, unless it is below it already.
fn below(h: HWND, over: HWND) {
    unsafe {
        let mut at = over;
        while let Ok(up) = GetWindow(at, GW_HWNDPREV) {
            if up == h {
                let _ = SetWindowPos(h, Some(over), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
                return;
            }
            at = up;
        }
    }
}

fn put(window: &WebviewWindow, to: Option<[f64; 4]>) -> Result<(), String> {
    let m = view_monitor(window.label()).ok_or("monitor gone")?;
    let hw = hwnd(window).ok_or("no hwnd")?;
    let s = m.scale;
    unsafe {
        let Some([x, y, w, h]) = to.filter(|_| !crate::appbar::is_fullscreen(&m.id)) else {
            let _ = ShowWindow(hw, SW_HIDE);
            if window.label().starts_with("notch-") {
                crate::notch::show_shadow(hw.0 as isize, false);
            }
            return Ok(());
        };
        SetWindowPos(
            hw,
            Some(HWND_TOPMOST),
            m.x + (x * s).round() as i32,
            m.y + (y * s).round() as i32,
            (w * s).round().max(1.0) as i32,
            (h * s).round().max(1.0) as i32,
            SWP_NOACTIVATE | SWP_NOOWNERZORDER,
        )
        .map_err(|e| e.to_string())?;
        if window.label().starts_with("dock-") {
            crate::glass::resized(hw.0 as isize);
        }
        // The bar never lies over the notch or the wings: it goes on the screen
        // below them, and they are laid on top of it whenever they are placed.
        if window.label().starts_with("topbar-") {
            let i = m.index;
            for over in ["notch", "wings"].iter().filter_map(|k| window.app_handle().get_webview_window(&format!("{k}-{i}"))).filter_map(|w| hwnd(&w)) {
                below(hw, over);
            }
        }
        let _ = ShowWindow(hw, SW_SHOWNOACTIVATE);
    }
    if window.label().starts_with("notch-") {
        crate::notch::show_shadow(hw.0 as isize, true);
    }
    Ok(())
}

/// Clickable (and painted) parts of the calling window, as rectangles in CSS px
/// relative to the window. Everything else is click-through.
#[tauri::command]
pub fn shell_hit(window: WebviewWindow, rects: Vec<[f64; 4]>) -> Result<(), String> {
    let m = monitors::by_index(monitor_index(window.label()).ok_or("not a shell window")?).ok_or("monitor gone")?;
    let hw = hwnd(&window).ok_or("no hwnd")?;
    let s = m.scale;
    unsafe {
        let region: HRGN = CreateRectRgn(0, 0, 0, 0);
        for [x, y, w, h] in rects {
            let r = CreateRectRgn(
                (x * s).floor() as i32,
                (y * s).floor() as i32,
                ((x + w) * s).ceil() as i32,
                ((y + h) * s).ceil() as i32,
            );
            CombineRgn(Some(region), Some(region), Some(r), RGN_OR);
            let _ = DeleteObject(r.into());
        }
        // On success the system owns the region.
        if SetWindowRgn(hw, Some(region), true) == 0 {
            let _ = DeleteObject(region.into());
            return Err("SetWindowRgn failed".into());
        }
    }
    Ok(())
}

/// The cursor relative to this window, in CSS px. Pointer `leave` events from the
/// WebView are not trustworthy while the window region changes, so views confirm
/// with this before collapsing.
#[tauri::command]
pub fn shell_cursor(window: WebviewWindow) -> Option<[f64; 2]> {
    use windows::Win32::Foundation::{POINT, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowRect};
    let m = monitors::by_index(monitor_index(window.label())?)?;
    let hw = hwnd(&window)?;
    let mut p = POINT::default();
    let mut r = RECT::default();
    unsafe {
        GetCursorPos(&mut p).ok()?;
        GetWindowRect(hw, &mut r).ok()?;
    }
    Some([(p.x - r.left) as f64 / m.scale, (p.y - r.top) as f64 / m.scale])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn after_a_full_screen_app_only_what_was_there_comes_back() {
        let say = |label: &str, to| {
            PLACES.lock().unwrap().insert(label.to_string(), to);
        };
        assert_eq!(place_of("topbar-97"), None, "a window whose page has not placed it stays hidden");
        say("topbar-97", None);
        assert_eq!(place_of("topbar-97"), None, "the host of a hidden top bar stays hidden");
        say("dock-97", Some([0.0, 833.0, 1920.0, 247.0]));
        assert_eq!(place_of("dock-97"), Some([0.0, 833.0, 1920.0, 247.0]), "the dock comes back to its place");
        say("dock-97", None);
        assert_eq!(place_of("dock-97"), None, "hidden during the full-screen app: hidden after it");
    }

    #[test]
    fn the_bar_is_below_the_notch_and_the_wings() {
        // Never shown: windows that are hidden are stacked too.
        let make = || unsafe { CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, windows::core::w!("STATIC"), windows::core::w!(""), WS_POPUP, 0, 0, 1, 1, None, None, None, None).unwrap() };
        let over = |a: HWND, b: HWND| unsafe {
            let mut at = b;
            while let Ok(up) = GetWindow(at, GW_HWNDPREV) {
                if up == a {
                    return true;
                }
                at = up;
            }
            false
        };
        let top = |h: HWND| unsafe { SetWindowPos(h, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE).unwrap() };
        let [bar, notch, wings] = [make(), make(), make()];
        for first in [[notch, wings], [wings, notch]] {
            top(first[0]);
            top(first[1]);
            top(bar);
            assert!(over(bar, notch) && over(bar, wings), "as it was before");
            for _ in 0..2 {
                below(bar, notch);
                below(bar, wings);
                assert!(over(notch, bar) && over(wings, bar));
            }
            assert_ne!(unsafe { GetWindowLongPtrW(bar, GWL_EXSTYLE) } as u32 & WS_EX_TOPMOST.0, 0, "still over ordinary windows");
        }
        for h in [bar, notch, wings] {
            unsafe { DestroyWindow(h).unwrap() };
        }
    }
}
