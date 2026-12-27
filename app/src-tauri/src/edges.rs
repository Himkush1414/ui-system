//! Screen-edge triggers for hidden bars.
//!
//! A hidden dock or top bar must not catch clicks (a maximized browser's tabs
//! reach the very top pixel row), so instead of keeping a thin window strip at
//! the edge, the bar registers the strip here. While any strip is registered a
//! light loop checks where the cursor is (60 times a second, nothing else) and
//! tells the bar `edge-hit` once the cursor has rested in its strip for the
//! bar's delay, and `edge-left` when it moves out again. Nothing runs while
//! every bar is showing.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Emitter;
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

struct Strip {
    label: String,
    id: String,
    /// Physical screen px: left, top, right, bottom (exclusive).
    rect: [i32; 4],
    delay: Duration,
    /// Only a rest with no mouse button held counts (not while dragging).
    free_hands: bool,
    /// Only while files (or anything with Windows' drag picture) are dragged.
    drags: bool,
    since: Option<Instant>,
    fired: bool,
}

/// Keyed by window label + strip id (a window may watch several edges).
static STRIPS: Mutex<Option<HashMap<(String, String), Strip>>> = Mutex::new(None);
static RUNNING: AtomicBool = AtomicBool::new(false);

/// Corners belong to hot corners: an edge strip never reaches closer than this
/// (physical px) to a monitor corner, or `2 x` its thickness if that is more.
const CORNER_PX: i32 = 16;

/// The physical strip for an edge zone: `rect` (physical) taken along its edge,
/// then `px` thick from the monitor's own edge, and kept out of the corners.
pub fn zone(rect: [i32; 4], mon: [i32; 4], edge: &str, px: i32) -> [i32; 4] {
    let px = px.clamp(1, 64);
    let c = CORNER_PX.max(2 * px);
    let [ml, mt, mr, mb] = mon;
    let along = |a: i32, b: i32, lo: i32, hi: i32| (a.max(lo + c), b.min(hi - c));
    match edge {
        "bottom" | "top" => {
            let (l, r) = along(rect[0], rect[2], ml, mr);
            if edge == "bottom" { [l, mb - px, r, mb] } else { [l, mt, r, mt + px] }
        }
        "left" | "right" => {
            let (t, b) = along(rect[1], rect[3], mt, mb);
            if edge == "left" { [ml, t, ml + px, b] } else { [mr - px, t, mr, b] }
        }
        _ => rect,
    }
}

/// A strip given in CSS px (relative to its monitor) as screen pixels; with an
/// edge and a depth, `zone` makes it that many physical px from the edge.
fn strip_rect([x, y, w, h]: [f64; 4], s: f64, mon: [i32; 4], edge: Option<&str>, px: Option<i32>) -> [i32; 4] {
    let r = [
        mon[0] + (x * s).floor() as i32,
        mon[1] + (y * s).floor() as i32,
        mon[0] + ((x + w) * s).ceil() as i32,
        mon[1] + ((y + h) * s).ceil() as i32,
    ];
    match (edge, px) {
        (Some(e), Some(px)) => zone(r, mon, e, px),
        _ => r,
    }
}

/// Watch strip `id`: `rect` in CSS px relative to this window's monitor, and
/// report a rest of `delay_ms` there; `None` stops watching it. With `edge`
/// (top, bottom, left, right) and `px`, the strip is `px` physical pixels deep
/// from that screen edge at any display scaling, and stays out of the corners.
#[tauri::command]
pub fn edge_watch(window: tauri::WebviewWindow, id: String, rect: Option<[f64; 4]>, delay_ms: f64, free_hands: Option<bool>, edge: Option<String>, px: Option<i32>, drags: Option<bool>) -> Result<(), String> {
    let free_hands = free_hands.unwrap_or(false);
    let drags = drags.unwrap_or(false);
    let label = window.label().to_string();
    let mut g = STRIPS.lock().unwrap();
    let map = g.get_or_insert_with(HashMap::new);
    let key = (label.clone(), id.clone());
    let Some([x, y, w, h]) = rect else {
        map.remove(&key);
        return Ok(());
    };
    let m = crate::shell::view_monitor(&label).ok_or("monitor gone")?;
    let r = strip_rect([x, y, w, h], m.scale, [m.x, m.y, m.x + m.width, m.y + m.height], edge.as_deref(), px);
    let delay = Duration::from_millis(delay_ms.max(0.0) as u64);
    match map.get_mut(&key) {
        Some(st) if st.rect == r => {
            st.delay = delay;
            st.free_hands = free_hands;
            st.drags = drags;
        }
        _ => {
            map.insert(key, Strip { label, id, rect: r, delay, free_hands, drags, since: None, fired: false });
        }
    }
    drop(g);
    if !RUNNING.swap(true, Ordering::SeqCst) {
        std::thread::Builder::new().name("edges".into()).spawn(run).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn run() {
    // Zones that only wait for a drag are looked at eight times a second, and
    // more often once a button is held.
    let mut rest = 16;
    loop {
        std::thread::sleep(Duration::from_millis(rest));
        let mut p = POINT::default();
        let ok = unsafe { GetCursorPos(&mut p).is_ok() };
        let held = buttons_held();
        let mut events: Vec<(String, &'static str, String)> = Vec::new();
        {
            let mut g = STRIPS.lock().unwrap();
            let Some(map) = g.as_mut() else { break };
            if map.is_empty() {
                RUNNING.store(false, Ordering::SeqCst);
                return;
            }
            rest = if map.values().any(|s| !s.drags) { 16 } else if held { 40 } else { 125 };
            let now = Instant::now();
            for st in map.values_mut() {
                let [l, t, r, b] = st.rect;
                let inside = ok && p.x >= l && p.x < r && p.y >= t && p.y < b && !(st.free_hands && held) && (!st.drags || (held && dragging()));
                if inside {
                    let since = *st.since.get_or_insert(now);
                    if !st.fired && now - since >= st.delay {
                        st.fired = true;
                        events.push((st.label.clone(), "edge-hit", st.id.clone()));
                    }
                } else {
                    st.since = None;
                    if st.fired {
                        st.fired = false;
                        events.push((st.label.clone(), "edge-left", st.id.clone()));
                    }
                }
            }
        }
        if let Some(app) = crate::hub::app() {
            for (label, ev, id) in events {
                if ev == "edge-hit" && (id == "notch-drag" || id == "dock-drag") {
                    crate::drops::begin(app, &label);
                }
                // Only that window (`emit` on a window reaches every window).
                let _ = app.emit_to(tauri::EventTarget::webview_window(&label), ev, id);
            }
        }
    }
    RUNNING.store(false, Ordering::SeqCst);
}

/// Is something being dragged with Windows' own drag and drop? Two signs, and
/// either will do: its picture under the cursor is a window of this class, and
/// a drag without a picture has a cursor of its own (`drag_cursor`). Only looked
/// for while a button is held inside a zone. No hook, and what is dragged is
/// not known here.
pub fn dragging() -> bool {
    // Something dragged out of the notch itself is not coming in.
    if crate::drag::out() {
        return false;
    }
    use windows::core::w;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowExW, IsWindowVisible};
    let mut at = None;
    while let Ok(h) = unsafe { FindWindowExW(None, at, w!("SysDragImage"), None) } {
        if unsafe { IsWindowVisible(h) }.as_bool() {
            return true;
        }
        at = Some(h);
    }
    cursor().is_some_and(|(module, id)| drag_cursor(&module, id))
}

/// Where the cursor on the screen comes from: a program file and a number in it.
fn cursor() -> Option<(String, u16)> {
    use windows::Win32::Graphics::Gdi::DeleteObject;
    use windows::Win32::UI::WindowsAndMessaging::{CURSORINFO, GetCursorInfo, GetIconInfoExW, HICON, ICONINFOEXW};
    let mut c = CURSORINFO { cbSize: size_of::<CURSORINFO>() as u32, ..Default::default() };
    let mut i = ICONINFOEXW { cbSize: size_of::<ICONINFOEXW>() as u32, ..Default::default() };
    unsafe {
        GetCursorInfo(&mut c).ok()?;
        if !GetIconInfoExW(HICON(c.hCursor.0), &mut i).as_bool() {
            return None;
        }
        // Copies made for us.
        let _ = DeleteObject(i.hbmMask.into());
        let _ = DeleteObject(i.hbmColor.into());
    }
    let name = &i.szModName;
    Some((String::from_utf16_lossy(&name[..name.iter().position(|c| *c == 0).unwrap_or(name.len())]), i.wResID))
}

/// "Not here" over what takes no drop; the drag library's own (move, copy,
/// link) over what does. A moved window or a held scroll bar has neither.
fn drag_cursor(module: &str, id: u16) -> bool {
    const NOT_HERE: u16 = 32648; // IDC_NO
    let file = module.rsplit(['\\', '/']).next().unwrap_or_default().to_ascii_lowercase();
    match file.trim_end_matches(".dll") {
        "user32" => id == NOT_HERE,
        "ole32" | "combase" => (1..=6).contains(&id),
        _ => false,
    }
}

/// Is any mouse button down (a drag or a press in progress)?
pub fn buttons_held() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON};
    [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON].iter().any(|k| unsafe { GetAsyncKeyState(k.0 as i32) } as u16 & 0x8000 != 0)
}

#[cfg(test)]
mod tests {
    use super::{drag_cursor, strip_rect, zone};
    const MON: [i32; 4] = [0, 0, 2880, 1620];

    #[test]
    fn only_the_cursors_of_a_drag_count() {
        for (m, id) in [("USER32", 32648), (r"C:\Windows\System32\ole32.dll", 3), ("OLE32.dll", 1), ("ole32", 6)] {
            assert!(drag_cursor(m, id), "{m} {id}");
        }
        // The arrow, the text beam, sizing arrows, the hand; a picture an app made.
        for (m, id) in [("USER32", 32512), ("USER32", 32513), ("USER32", 32642), ("USER32", 32649), ("ole32.dll", 40), ("", 0), ("browser.dll", 3), ("notole32.dll", 3)] {
            assert!(!drag_cursor(m, id), "{m} {id}");
        }
    }

    #[test]
    fn zones_are_physical_px_from_the_edge_and_skip_corners() {
        // Full-width bottom strip at 150 %: 8 physical px, corners left free.
        assert_eq!(zone([0, 1617, 2880, 1620], MON, "bottom", 8), [16, 1612, 2864, 1620]);
        assert_eq!(zone([0, 0, 2880, 3], MON, "top", 8), [16, 0, 2864, 8]);
        // A dock-length strip in the middle is unchanged along the edge.
        assert_eq!(zone([900, 1617, 1980, 1620], MON, "bottom", 6), [900, 1614, 1980, 1620]);
        // Thick zones keep corners at least 2x their depth.
        assert_eq!(zone([0, 0, 3, 1620], MON, "left", 12), [0, 24, 12, 1596]);
        assert_eq!(zone([2877, 0, 2880, 1620], MON, "right", 1), [2879, 16, 2880, 1604]);
    }

    #[test]
    fn the_reveal_zone_is_the_same_physical_depth_at_100_to_200_percent() {
        // A full-width 3-CSS-px strip at the bottom of a 1920 x 1080 (CSS) screen,
        // at each scaling: always 8 physical px deep, corners max(16, 16) px free.
        for s in [1.0, 1.25, 1.5, 1.75, 2.0] {
            let (w, h) = ((1920.0 * s) as i32, (1080.0 * s) as i32);
            let mon = [0, 0, w, h];
            let r = strip_rect([0.0, 1077.0, 1920.0, 3.0], s, mon, Some("bottom"), Some(8));
            assert_eq!(r, [16, h - 8, w - 16, h], "scale {s}");
            // The top bar's strip likewise.
            let r = strip_rect([0.0, 0.0, 1920.0, 3.0], s, mon, Some("top"), Some(8));
            assert_eq!(r, [16, 0, w - 16, 8], "scale {s}");
        }
        // A second monitor to the right at 200 %: offsets carried, depth unchanged.
        let mon = [1920, 0, 1920 + 3840, 2160];
        assert_eq!(strip_rect([600.0, 1077.0, 720.0, 3.0], 2.0, mon, Some("bottom"), Some(8)), [1920 + 1200, 2152, 1920 + 2640, 2160]);
    }
}

/// Watched strips, as "label:id" (tests).
pub fn ids() -> Vec<String> {
    STRIPS.lock().unwrap().as_ref().map(|m| m.keys().map(|(l, i)| format!("{l}:{i}")).collect()).unwrap_or_default()
}

/// A watched strip of every window goes (its module was turned off).
pub fn forget_id(id: &str) {
    if let Some(m) = STRIPS.lock().unwrap().as_mut() {
        m.retain(|(_, i), _| i != id);
    }
}

/// A window went away.
pub fn forget(label: &str) {
    if let Some(m) = STRIPS.lock().unwrap().as_mut() {
        m.retain(|(l, _), _| l != label);
    }
}
