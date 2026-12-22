//! Window overview (queued item F, like Mission Control): every window of this
//! desktop on this monitor, live (DWM thumbnails), laid out side by side. The
//! windows themselves are never moved, resized or minimized: only their live
//! pictures move, inside our own full-screen window.
//!
//! Flow: `open` (hot corner or top bar) -> "overview-open" to the view ->
//! `overview_take` (the windows, where they are) -> the view lays them out ->
//! `overview_show(items)` shows our window and flies each picture from where its
//! window is to its place -> click / Esc / empty click -> `overview_close`
//! flies them back, then hides our window (and brings the chosen one forward).
//!
//! Debug builds started with `--dev-dry-apply` (tests) list only windows whose
//! title contains "UI System" (our own test windows): screenshots never show the
//! user's windows.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::core::BOOL;
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, TRUE, WPARAM};
use windows::Win32::Graphics::Dwm::*;
use windows::Win32::UI::WindowsAndMessaging::*;

use crate::{monitors, shell};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OvWin {
    hwnd: isize,
    /// Where the window is: CSS px relative to the monitor (visible frame).
    rect: [f64; 4],
}

#[derive(Deserialize, Clone, Copy)]
pub struct Item {
    hwnd: isize,
    /// From and to, CSS px relative to the monitor.
    from: [f64; 4],
    to: [f64; 4],
}

struct Thumb {
    hwnd: isize,
    id: isize,
}

static PENDING: Mutex<Vec<(String, Vec<OvWin>)>> = Mutex::new(Vec::new());
static THUMBS: Mutex<Vec<(String, Vec<Thumb>)>> = Mutex::new(Vec::new());
/// Per overview: a bare native window just above the page that holds the live
/// pictures. DWM draws thumbnails under a WebView2's content, so the page (with
/// its opaque blurred wallpaper) cannot hold them itself. This window is
/// see-through (layered, colour key; only the pictures show) and lets every
/// click through to the page below.
static PICS: Mutex<Vec<(String, isize)>> = Mutex::new(Vec::new());
const KEY: COLORREF = COLORREF(0x00FF00FF); // magenta, never seen


unsafe extern "system" fn pics_proc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    unsafe { DefWindowProcW(h, m, w, l) }
}

fn pics_window(label: &str) -> Option<HWND> {
    let mut g = PICS.lock().unwrap();
    if let Some((_, h)) = g.iter().find(|(l, _)| l == label) {
        return Some(HWND(*h as *mut _));
    }
    unsafe {
        let hinst = windows::Win32::System::LibraryLoader::GetModuleHandleW(None).ok()?;
        let class = windows::core::w!("UISystemOverviewPictures");
        // Painted all in the key colour, which the layered window makes see-through.
        let brush = windows::Win32::Graphics::Gdi::CreateSolidBrush(KEY);
        let wc = WNDCLASSW { lpfnWndProc: Some(pics_proc), hInstance: hinst.into(), lpszClassName: class, hbrBackground: brush, ..Default::default() };
        RegisterClassW(&wc); // fails harmlessly after the first time
        let ex = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST;
        let h = match CreateWindowExW(ex, class, windows::core::w!("UI System overview"), WS_POPUP, 0, 0, 10, 10, None, None, Some(hinst.into()), None) {
            Ok(h) => h,
            Err(e) => {
                uis_restore::log::line("app", &format!("overview: pictures window: {e}"));
                return None;
            }
        };
        let _ = SetLayeredWindowAttributes(h, KEY, 255, LWA_COLORKEY);
        g.push((label.to_string(), h.0 as isize));
        Some(h)
    }
}

fn hide_pics(label: &str) {
    if let Some((_, h)) = PICS.lock().unwrap().iter().find(|(l, _)| l == label) {
        unsafe {
            let _ = ShowWindow(HWND(*h as *mut _), SW_HIDE);
        }
    }
}
/// Each animation has a number; a newer one stops the older.
static GEN: AtomicU64 = AtomicU64::new(0);

fn label_of(idx: usize) -> String {
    format!("overview-{idx}")
}

fn ensure_window(app: &AppHandle, idx: usize) -> Option<WebviewWindow> {
    let label = label_of(idx);
    if let Some(w) = app.get_webview_window(&label) {
        return Some(w);
    }
    let url = WebviewUrl::App(format!("index.html?view=overview&monitor={idx}").into());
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
            }
            Some(w)
        }
        Err(e) => {
            uis_restore::log::line("app", &format!("cannot create {label}: {e}"));
            None
        }
    }
}

/// The windows to show on monitor `m`, front first.
fn windows_on(m: &monitors::Monitor) -> Vec<OvWin> {
    let mut all: Vec<HWND> = Vec::new();
    unsafe extern "system" fn push(h: HWND, l: LPARAM) -> BOOL {
        unsafe { (*(l.0 as *mut Vec<HWND>)).push(h) };
        TRUE
    }
    unsafe {
        let _ = EnumWindows(Some(push), LPARAM(&mut all as *mut _ as isize));
    }
    let me = std::process::id();
    let tests_only = crate::safety::dry_apply();
    let s = m.scale;
    all.into_iter()
        .filter(|&h| unsafe { crate::system::desktops::is_app_window(h, me) })
        .filter(|&h| {
            // On this desktop (not cloaked at all), and in tests only ours.
            let mut c = 0u32;
            unsafe {
                let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut c as *mut u32 as *mut _, 4);
            }
            c == 0 && (!tests_only || crate::tracker::window_text(h).contains("UI System"))
        })
        .filter_map(|h| {
            let mut r = RECT::default();
            unsafe { DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut RECT as *mut _, std::mem::size_of::<RECT>() as u32).ok()? };
            let (cx, cy) = ((r.left + r.right) / 2, (r.top + r.bottom) / 2);
            let on = cx >= m.x && cx < m.x + m.width && cy >= m.y && cy < m.y + m.height;
            (on && r.right - r.left > 40 && r.bottom - r.top > 40).then(|| OvWin {
                hwnd: h.0 as isize,
                rect: [(r.left - m.x) as f64 / s, (r.top - m.y) as f64 / s, (r.right - r.left) as f64 / s, (r.bottom - r.top) as f64 / s],
            })
        })
        .collect()
}

/// Open the overview on the monitor of shell window `from_label`.
pub fn open(app: &AppHandle, from_label: &str) -> Result<(), String> {
    let idx = shell::monitor_index(from_label).ok_or("not a shell window")?;
    let m = monitors::by_index(idx).ok_or("monitor gone")?;
    let w = ensure_window(app, idx).ok_or("no overview window")?;
    let wins = windows_on(&m);
    {
        let mut p = PENDING.lock().unwrap();
        p.retain(|(l, _)| l != w.label());
        p.push((w.label().to_string(), wins));
    }
    w.emit_to(tauri::EventTarget::webview_window(w.label()), "overview-open", ()).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn overview_open(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    open(&app, window.label())
}

/// The windows waiting for this overview view (when it mounts and on each open).
#[tauri::command]
pub fn overview_take(window: WebviewWindow) -> Option<Vec<OvWin>> {
    let mut p = PENDING.lock().unwrap();
    let i = p.iter().position(|(l, _)| l == window.label())?;
    Some(p.remove(i).1)
}

fn clear(label: &str) {
    let mut g = THUMBS.lock().unwrap();
    if let Some(i) = g.iter().position(|(l, _)| l == label) {
        for t in g.remove(i).1 {
            unsafe {
                let _ = DwmUnregisterThumbnail(t.id);
            }
        }
    }
}

fn place(id: isize, r: [f64; 4], s: f64, opacity: u8) {
    let p = DWM_THUMBNAIL_PROPERTIES {
        dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_VISIBLE | DWM_TNP_OPACITY | DWM_TNP_SOURCECLIENTAREAONLY,
        rcDestination: RECT {
            left: (r[0] * s).round() as i32,
            top: (r[1] * s).round() as i32,
            right: ((r[0] + r[2]) * s).round() as i32,
            bottom: ((r[1] + r[3]) * s).round() as i32,
        },
        rcSource: RECT::default(),
        opacity,
        fVisible: TRUE,
        fSourceClientAreaOnly: false.into(),
    };
    unsafe {
        let _ = DwmUpdateThumbnailProperties(id, &p);
    }
}

/// Critically damped approach from 0 to 1 (as the dock's magnification).
pub fn spring(t: f64, w: f64) -> f64 {
    1.0 - (1.0 + w * t) * (-w * t).exp()
}

fn lerp(a: [f64; 4], b: [f64; 4], k: f64) -> [f64; 4] {
    [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k]
}

/// Fly each picture from `from` to `to` (a few hundred ms), then `done`.
fn animate(label: String, s: f64, items: Vec<Item>, omega: f64, done: impl FnOnce() + Send + 'static) {
    let run_id = GEN.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::spawn(move || {
        let t0 = Instant::now();
        loop {
            if GEN.load(Ordering::SeqCst) != run_id {
                return;
            }
            let t = t0.elapsed().as_secs_f64();
            let k = spring(t, omega);
            let finished = 1.0 - k < 0.002;
            let k = if finished { 1.0 } else { k };
            {
                let g = THUMBS.lock().unwrap();
                if let Some((_, ts)) = g.iter().find(|(l, _)| *l == label) {
                    for it in &items {
                        if let Some(th) = ts.iter().find(|th| th.hwnd == it.hwnd) {
                            place(th.id, lerp(it.from, it.to, k), s, 255);
                        }
                    }
                }
            }
            if finished || t > 1.5 {
                break;
            }
            // One composition frame (or ~one at 120 Hz if DWM cannot say).
            if unsafe { DwmFlush() }.is_err() {
                std::thread::sleep(Duration::from_millis(8));
            }
        }
        done();
    });
}

/// Show the overview window over its monitor and fly the pictures in. `items`
/// back to front (later ones are drawn on top).
#[tauri::command]
pub fn overview_show(window: WebviewWindow, items: Vec<Item>, omega: f64) -> Result<(), String> {
    let idx = shell::monitor_index(window.label()).ok_or("not an overview")?;
    let m = monitors::by_index(idx).ok_or("monitor gone")?;
    let page = shell::hwnd(&window).ok_or("no hwnd")?;
    let label = window.label().to_string();
    let dest = pics_window(&label).ok_or("no pictures window")?;
    clear(&label);
    let mut ts = Vec::new();
    for it in &items {
        if let Ok(id) = unsafe { DwmRegisterThumbnail(dest, HWND(it.hwnd as *mut _)) } {
            place(id, it.from, m.scale, 255);
            ts.push(Thumb { hwnd: it.hwnd, id });
        }
    }
    uis_restore::log::line("app", &format!("overview: {} window(s), {} picture(s)", items.len(), ts.len()));
    THUMBS.lock().unwrap().push((label.clone(), ts));
    unsafe {
        SetWindowPos(page, Some(HWND_TOPMOST), m.x, m.y, m.width, m.height, SWP_SHOWWINDOW).map_err(|e| e.to_string())?;
        let _ = SetForegroundWindow(page);
    }
    let _ = window.set_focus();
    // The pictures just above the page (after focus, which raises the page).
    unsafe {
        let _ = SetWindowPos(dest, Some(HWND_TOPMOST), m.x, m.y, m.width, m.height, SWP_SHOWWINDOW | SWP_NOACTIVATE);
    }
    animate(label, m.scale, items, omega.clamp(4.0, 60.0), || {});
    Ok(())
}

/// Fly the pictures back (`items` with from = their place now, to = their
/// window), then hide; `activate` brings that window to the front first.
#[tauri::command]
pub fn overview_close(window: WebviewWindow, items: Vec<Item>, omega: f64, activate: Option<isize>) -> Result<(), String> {
    let idx = shell::monitor_index(window.label()).ok_or("not an overview")?;
    let m = monitors::by_index(idx).ok_or("monitor gone")?;
    if let Some(h) = activate {
        let _ = crate::apps::window_activate(h);
    }
    let label = window.label().to_string();
    let w = window.clone();
    animate(label.clone(), m.scale, items, omega.clamp(4.0, 60.0), move || {
        clear(&label);
        hide_pics(&label);
        if let Some(h) = shell::hwnd(&w) {
            unsafe {
                let _ = ShowWindow(h, SW_HIDE);
            }
        }
        let _ = w.emit_to(tauri::EventTarget::webview_window(w.label()), "overview-hidden", ());
    });
    Ok(())
}

/// UI System turned off: no pictures left behind.
pub fn forget(label: &str) {
    clear(label);
    hide_pics(label);
}

#[cfg(test)]
mod tests {
    use super::spring;
    #[test]
    fn the_flight_settles_without_overshoot() {
        let w = 18.0;
        let mut last = 0.0;
        for i in 0..100 {
            let k = spring(i as f64 * 0.01, w);
            assert!(k >= last && k <= 1.0);
            last = k;
        }
        // ~97 % of the way after 0.3 s, done (<0.2 % left) by 0.55 s.
        assert!((spring(0.3, w) - 0.97).abs() < 0.01);
        assert!(1.0 - spring(0.55, w) < 0.002);
    }
}
