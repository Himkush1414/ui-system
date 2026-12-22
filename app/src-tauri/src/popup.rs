//! Popups (menus, control center, confirmations): one pre-created hidden,
//! transparent window per monitor, so opening is instant. The window is sized to
//! the popup plus room for its shadow; the box itself is native glass drawn by
//! glass.rs (real blur inside the box only). Clicking anywhere else takes focus
//! away and closes it.
//!
//! Flow: opener -> `popup_open` (emit to the popup view) -> the view lays out
//! and measures -> `popup_show(rect)` places, shows and focuses the window.

use crate::{monitors, shell};
use serde::Serialize;
use serde_json::Value;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE};
use windows::Win32::UI::WindowsAndMessaging::*;

/// The last open request per popup window, in case its view had not finished
/// loading when the event was sent (first open right after start).
static PENDING: std::sync::Mutex<Vec<(String, PopupOpen)>> = std::sync::Mutex::new(Vec::new());

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PopupOpen {
    pub kind: String,
    /// The opener's rectangle, CSS px relative to the monitor.
    pub anchor: [f64; 4],
    pub data: Value,
    pub opener: String,
    /// The system draws a blurred backdrop (Windows 11). Otherwise the view
    /// paints a denser fill of its own.
    pub backdrop: bool,
    pub monitor: [f64; 2],
}

/// Windows 11 22H2+ (build 22621) has the transient-window acrylic backdrop and
/// rounded corners for popup windows.
pub fn has_backdrop() -> bool {
    windows_build() >= 22621
}

pub fn windows_build() -> u32 {
    use windows::Win32::System::Registry::*;
    let mut buf = [0u16; 16];
    let mut len = (buf.len() * 2) as u32;
    let r = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            windows::core::w!("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion"),
            windows::core::w!("CurrentBuildNumber"),
            RRF_RT_REG_SZ,
            None,
            Some(buf.as_mut_ptr() as *mut _),
            Some(&mut len),
        )
    };
    if r.is_err() {
        return 0;
    }
    String::from_utf16_lossy(&buf[..(len as usize / 2).saturating_sub(1)]).parse().unwrap_or(0)
}

/// Every popup now shows in the transparent window: the Controls as floating
/// pieces, everything else as one native glass box (any corner radius,
/// anti-aliased, blur inside the box only, rim, sheen and soft shadow).
pub fn ensure(app: &AppHandle, m: &monitors::Monitor) {
    ensure_float(app, m);
}

fn ensure_float(app: &AppHandle, m: &monitors::Monitor) {
    let label = format!("float-{}", m.index);
    if app.get_webview_window(&label).is_some() {
        return;
    }
    let url = WebviewUrl::App(format!("index.html?view=popup&float=1&monitor={}", m.index).into());
    let b = WebviewWindowBuilder::new(app, &label, url)
        .title(crate::APP_NAME)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(false)
        .inner_size(10.0, 10.0);
    match b.build() {
        Ok(w) => {
            if let Some(h) = shell::hwnd(&w) {
                shell::make_bare(h, WS_EX_TOOLWINDOW);
                unsafe {
                    let pref = windows::Win32::Graphics::Dwm::DWMWCP_DONOTROUND;
                    let _ = DwmSetWindowAttribute(h, DWMWA_WINDOW_CORNER_PREFERENCE, &pref as *const _ as _, 4);
                }
            }
        }
        Err(e) => uis_restore::log::line("app", &format!("cannot create {label}: {e}")),
    }
}

fn set_dark(w: &WebviewWindow, dark: bool) {
    if let Some(h) = shell::hwnd(w) {
        let v: i32 = dark as i32;
        unsafe {
            let _ = DwmSetWindowAttribute(h, DWMWA_USE_IMMERSIVE_DARK_MODE, &v as *const _ as _, 4);
        }
    }
}

#[tauri::command]
pub fn popup_open(app: AppHandle, window: WebviewWindow, kind: String, anchor: [f64; 4], data: Value) -> Result<(), String> {
    let idx = shell::monitor_index(window.label()).ok_or("not a shell window")?;
    let m = monitors::by_index(idx).ok_or("monitor gone")?;
    let popup = app.get_webview_window(&format!("float-{idx}")).ok_or("popup window missing")?;
    // A dock beside the taskbar lays out in the work area: anchors move to
    // the monitor's coordinates the popup uses.
    let v = shell::view_monitor(window.label()).unwrap_or_else(|| m.clone());
    let (dx, dy) = ((v.x - m.x) as f64 / m.scale, (v.y - m.y) as f64 / m.scale);
    let anchor = [anchor[0] + dx, anchor[1] + dy, anchor[2], anchor[3]];
    let open = PopupOpen {
        kind,
        anchor,
        data,
        opener: window.label().to_string(),
        backdrop: has_backdrop(),
        monitor: [m.width as f64 / m.scale, m.height as f64 / m.scale],
    };
    {
        let mut p = PENDING.lock().unwrap();
        p.retain(|(l, _)| l != popup.label());
        p.push((popup.label().to_string(), open.clone()));
    }
    // Only that popup window (`emit` on a window reaches every window).
    popup.emit_to(tauri::EventTarget::webview_window(popup.label()), "popup-open", open).map_err(|e| e.to_string())
}

/// Called by the popup view when it mounts and on every open event: returns
/// (and clears) the request waiting for it.
#[tauri::command]
pub fn popup_take(window: WebviewWindow) -> Option<PopupOpen> {
    let mut p = PENDING.lock().unwrap();
    let i = p.iter().position(|(l, _)| l == window.label())?;
    Some(p.remove(i).1)
}

/// The popup view has laid itself out: place it (CSS px relative to its monitor)
/// and give it focus so keys work and a click elsewhere closes it.
#[tauri::command]
pub fn popup_show(window: WebviewWindow, x: f64, y: f64, w: f64, h: f64, dark: bool, activate: Option<bool>) -> Result<(), String> {
    // A panel that comes out on its own (the right edge) must not take the
    // keyboard from the app the person is typing in.
    let activate = activate.unwrap_or(true);
    let m = monitors::by_index(shell::monitor_index(window.label()).ok_or("not a popup")?).ok_or("monitor gone")?;
    let hw = shell::hwnd(&window).ok_or("no hwnd")?;
    let s = m.scale;
    // One that was fading out stays.
    SHOWN.fetch_add(1, Ordering::SeqCst);
    set_dark(&window, dark);
    unsafe {
        SetWindowPos(
            hw,
            Some(HWND_TOPMOST),
            m.x + (x * s).round() as i32,
            m.y + (y * s).round() as i32,
            (w * s).round() as i32,
            (h * s).round() as i32,
            if activate { SWP_SHOWWINDOW } else { SWP_SHOWWINDOW | SWP_NOACTIVATE },
        )
        .map_err(|e| e.to_string())?;
        if activate {
            let _ = SetForegroundWindow(hw);
        }
    }
    if activate {
        let _ = window.set_focus();
    }
    Ok(())
}

#[derive(Serialize, Clone)]
pub struct PopupClosed {
    pub kind: String,
}

/// Counts every time a popup is placed: one that is shown again while it fades
/// out must not be hidden.
static SHOWN: AtomicU64 = AtomicU64::new(0);

/// On a thread of its own: the main thread never waits.
fn hide_later(h: HWND, after: u64) {
    let (h, seen) = (h.0 as isize, SHOWN.load(Ordering::SeqCst));
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(after));
        if SHOWN.load(Ordering::SeqCst) == seen {
            unsafe {
                let _ = ShowWindow(HWND(h as *mut _), SW_HIDE);
            }
        }
    });
}

/// The opener hears it at once. The window goes `after` ms (it fades out first).
#[tauri::command]
pub fn popup_close(app: AppHandle, window: WebviewWindow, kind: String, opener: String, after: Option<u64>) {
    if let Some(h) = shell::hwnd(&window) {
        let after = after.unwrap_or(0).min(1000);
        if after == 0 {
            unsafe {
                let _ = ShowWindow(h, SW_HIDE);
            }
        } else {
            hide_later(h, after);
        }
    }
    let _ = app.emit_to(tauri::EventTarget::webview_window(&opener), "popup-closed", PopupClosed { kind });
}
