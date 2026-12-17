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
    since: Option<Instant>,
    fired: bool,
}

/// Keyed by window label + strip id (a window may watch several edges).
static STRIPS: Mutex<Option<HashMap<(String, String), Strip>>> = Mutex::new(None);
static RUNNING: AtomicBool = AtomicBool::new(false);

/// Watch strip `id`: `rect` in CSS px relative to this window's monitor, and
/// report a rest of `delay_ms` there; `None` stops watching it.
#[tauri::command]
pub fn edge_watch(window: tauri::WebviewWindow, id: String, rect: Option<[f64; 4]>, delay_ms: f64, free_hands: Option<bool>) -> Result<(), String> {
    let free_hands = free_hands.unwrap_or(false);
    let label = window.label().to_string();
    let mut g = STRIPS.lock().unwrap();
    let map = g.get_or_insert_with(HashMap::new);
    let key = (label.clone(), id.clone());
    let Some([x, y, w, h]) = rect else {
        map.remove(&key);
        return Ok(());
    };
    let m = crate::monitors::by_index(crate::shell::monitor_index(&label).ok_or("not a shell window")?).ok_or("monitor gone")?;
    let s = m.scale;
    let r = [
        m.x + (x * s).floor() as i32,
        m.y + (y * s).floor() as i32,
        m.x + ((x + w) * s).ceil() as i32,
        m.y + ((y + h) * s).ceil() as i32,
    ];
    let delay = Duration::from_millis(delay_ms.max(0.0) as u64);
    match map.get_mut(&key) {
        Some(st) if st.rect == r => {
            st.delay = delay;
            st.free_hands = free_hands;
        }
        _ => {
            map.insert(key, Strip { label, id, rect: r, delay, free_hands, since: None, fired: false });
        }
    }
    drop(g);
    if !RUNNING.swap(true, Ordering::SeqCst) {
        std::thread::Builder::new().name("edges".into()).spawn(run).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn run() {
    loop {
        std::thread::sleep(Duration::from_millis(16));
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
            let now = Instant::now();
            for st in map.values_mut() {
                let [l, t, r, b] = st.rect;
                let inside = ok && p.x >= l && p.x < r && p.y >= t && p.y < b && !(st.free_hands && held);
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
                // Only that window (`emit` on a window reaches every window).
                let _ = app.emit_to(tauri::EventTarget::webview_window(&label), ev, id);
            }
        }
    }
    RUNNING.store(false, Ordering::SeqCst);
}

/// Is any mouse button down (a drag or a press in progress)?
fn buttons_held() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON};
    [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON].iter().any(|k| unsafe { GetAsyncKeyState(k.0 as i32) } as u16 & 0x8000 != 0)
}

/// A window went away.
pub fn forget(label: &str) {
    if let Some(m) = STRIPS.lock().unwrap().as_mut() {
        m.retain(|(l, _), _| l != label);
    }
}
