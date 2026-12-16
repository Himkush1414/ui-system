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
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, ShowWindow, GWL_EXSTYLE, HWND_TOPMOST,
    SWP_NOACTIVATE, SWP_NOOWNERZORDER, SW_HIDE, SW_SHOWNOACTIVATE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
};

pub const KINDS: [&str; 2] = ["topbar", "dock"];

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

/// Close every shell window (Restore Windows / paused).
pub fn close_all(app: &AppHandle) {
    for (label, w) in app.webview_windows() {
        if KINDS.iter().chain(["popup"].iter()).any(|k| label.starts_with(&format!("{k}-"))) {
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
    let wanted: Vec<String> = mons
        .iter()
        .flat_map(|m| KINDS.iter().map(move |k| format!("{k}-{}", m.index)))
        .collect();
    for (label, w) in app.webview_windows() {
        let is_shell = KINDS.iter().chain(["popup"].iter()).any(|k| label.starts_with(&format!("{k}-")));
        if is_shell && !wanted.contains(&label) && !label.starts_with("popup-") {
            let _ = w.destroy();
        }
    }
    for m in &mons {
        for kind in KINDS {
            let label = format!("{kind}-{}", m.index);
            if app.get_webview_window(&label).is_none() {
                if let Err(e) = create(app, kind, m) {
                    uis_restore::log::line("app", &format!("cannot create {label}: {e}"));
                }
            }
        }
    }
}

pub fn create(app: &AppHandle, kind: &str, m: &Monitor) -> tauri::Result<WebviewWindow> {
    let label = format!("{kind}-{}", m.index);
    let url = WebviewUrl::App(format!("index.html?view={kind}&monitor={}", m.index).into());
    let w = WebviewWindowBuilder::new(app, &label, url)
        .title("UI System")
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
        unsafe {
            let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
            SetWindowLongPtrW(h, GWL_EXSTYLE, ex | (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0) as isize);
        }
    }
    Ok(w)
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
    let m = monitors::by_index(monitor_index(window.label())?)?;
    Some(ViewMonitor {
        index: m.index,
        id: m.id.clone(),
        primary: m.primary,
        scale: m.scale,
        width: m.width as f64 / m.scale,
        height: m.height as f64 / m.scale,
    })
}

/// Place the calling window at `x, y, w, h` (CSS px relative to its monitor).
#[tauri::command]
pub fn shell_place(window: WebviewWindow, x: f64, y: f64, w: f64, h: f64, visible: bool) -> Result<(), String> {
    let m = monitors::by_index(monitor_index(window.label()).ok_or("not a shell window")?).ok_or("monitor gone")?;
    let hw = hwnd(&window).ok_or("no hwnd")?;
    let s = m.scale;
    unsafe {
        if !visible || crate::appbar::is_fullscreen(&m.id) {
            let _ = ShowWindow(hw, SW_HIDE);
            return Ok(());
        }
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
        let _ = ShowWindow(hw, SW_SHOWNOACTIVATE);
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
