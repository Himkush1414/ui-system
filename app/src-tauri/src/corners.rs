//! Hot corners (queued item E): resting the cursor in a screen corner starts an
//! action. Each top bar registers its monitor's four corners (`corners_set`); one
//! thread watches the cursor.
//!
//! * A corner counts only where the cursor really stops: no other monitor lies
//!   past it. Between two side-by-side monitors there is no corner.
//! * The cursor must rest within `ZONE` physical px of the exact corner for the
//!   delay (0.5 s by default); never while a mouse button is held (dragging,
//!   selecting) or while a full-screen app is on that monitor.
//! * Each corner fires once per visit: leave it to use it again.
//! * Sleep asks first: after the rest, a note "Going to sleep, move the pointer
//!   away to cancel" shows in the corner, and sleep comes only if the cursor stays
//!   another second.
//! * Debug builds started with `--dev-dry-apply` (every test) only log the action:
//!   tests never really sleep, lock or open anything.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::Emitter;
use windows::Win32::Foundation::POINT;
use windows::Win32::Graphics::Gdi::{MonitorFromPoint, MONITOR_DEFAULTTONULL};
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

/// How close to the exact corner the cursor must be, physical px.
const ZONE: i32 = 3;
/// Sleep waits this much longer, with the cancel note showing.
const SLEEP_CONFIRM: Duration = Duration::from_millis(1000);

#[derive(serde::Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Corners {
    tl: String,
    tr: String,
    bl: String,
    br: String,
    delay_ms: u64,
    /// The screen saver locks Windows when it ends ("Require password").
    #[serde(default = "yes")]
    lock_saver: bool,
}

fn yes() -> bool {
    true
}

struct Mon {
    /// Screen rectangle, physical px.
    rect: [i32; 4],
    id: String,
    corners: Corners,
}

#[derive(Default)]
struct Visit {
    corner: Option<(String, &'static str)>,
    since: Option<Instant>,
    fired: bool,
    /// Sleep: when the cancel note went up.
    asked: Option<Instant>,
}

/// What one look at the pointer leads to.
#[derive(Default, Debug, PartialEq)]
struct Step {
    /// The sleep note: up, or down again.
    note: Option<bool>,
    /// The pointer left while the sleep note was up.
    cancelled: bool,
    fire: bool,
}

impl Visit {
    /// One look: the pointer is in this corner (window, corner, action, how long to
    /// rest in ms), or in none that does something. `blocked`: a mouse button is
    /// held, a full-screen app runs, or the user session is away.
    fn step(&mut self, here: Option<(&str, &'static str, &str, u64)>, blocked: impl FnOnce() -> bool, now: Instant) -> Step {
        let mut s = Step::default();
        let same = matches!((&here, &self.corner), (Some((l, c, ..)), Some((vl, vc))) if l == vl && c == vc);
        if !same {
            if self.asked.is_some() {
                (s.note, s.cancelled) = (Some(false), true);
            }
            *self = Visit { corner: here.map(|(l, c, ..)| (l.to_string(), c)), since: here.map(|_| now), ..Default::default() };
            return s;
        }
        let Some((_, _, action, delay)) = here else { return s };
        if self.fired {
            return s;
        }
        if blocked() {
            // A drag or a click into the corner, or a full-screen app: nothing now,
            // and the rest starts again afterwards (a sleep note goes away).
            if self.asked.take().is_some() {
                s.note = Some(false);
            }
            self.since = Some(now);
            return s;
        }
        if now - self.since.unwrap_or(now) < Duration::from_millis(delay.clamp(100, 3000)) {
            return s;
        }
        if action == "sleep" {
            match self.asked {
                None => {
                    self.asked = Some(now);
                    s.note = Some(true);
                    return s;
                }
                Some(t) if now - t < SLEEP_CONFIRM => return s,
                Some(_) => {
                    self.asked = None;
                    s.note = Some(false);
                }
            }
        }
        self.fired = true;
        s.fire = true;
        s
    }
}

static MONS: Mutex<Option<HashMap<String, Mon>>> = Mutex::new(None);
static RUNNING: AtomicBool = AtomicBool::new(false);

/// Hot Corners module off: forget every monitor's corners (the watcher thread
/// ends by itself when none are left).
pub fn clear() {
    if let Some(m) = MONS.lock().unwrap().as_mut() {
        m.clear();
    }
}

/// Is any corner registered (tests and the safety log)?
pub fn active() -> bool {
    MONS.lock().unwrap().as_ref().is_some_and(|m| !m.is_empty())
}

/// The top bar of a monitor sets (or with `None` clears) its corners.
#[tauri::command]
pub fn corners_set(window: tauri::WebviewWindow, corners: Option<Corners>) -> Result<(), String> {
    let label = window.label().to_string();
    let m = crate::monitors::by_index(crate::shell::monitor_index(&label).ok_or("not a shell window")?).ok_or("monitor gone")?;
    let mut g = MONS.lock().unwrap();
    let map = g.get_or_insert_with(HashMap::new);
    match corners {
        Some(c) => {
            map.insert(label, Mon { rect: [m.x, m.y, m.x + m.width, m.y + m.height], id: m.id.clone(), corners: c });
        }
        None => {
            map.remove(&label);
        }
    }
    let any = !map.is_empty();
    drop(g);
    if any && !RUNNING.swap(true, Ordering::SeqCst) {
        std::thread::Builder::new().name("corners".into()).spawn(run).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Which corner of `rect` the point is in, if within `zone` px of it.
pub fn corner_at([l, t, r, b]: [i32; 4], x: i32, y: i32, zone: i32) -> Option<&'static str> {
    let (left, right) = (x < l + zone, x >= r - zone);
    let (top, bottom) = (y < t + zone, y >= b - zone);
    if x < l || x >= r || y < t || y >= b {
        return None;
    }
    match (left, right, top, bottom) {
        (true, _, true, _) => Some("tl"),
        (_, true, true, _) => Some("tr"),
        (true, _, _, true) => Some("bl"),
        (_, true, _, true) => Some("br"),
        _ => None,
    }
}

/// The cursor stops in this corner: no monitor lies just past it, sideways or
/// up/down.
fn is_real_corner([l, t, r, b]: [i32; 4], corner: &str) -> bool {
    let (x, y, dx, dy) = match corner {
        "tl" => (l, t, -1, -1),
        "tr" => (r - 1, t, 1, -1),
        "bl" => (l, b - 1, -1, 1),
        _ => (r - 1, b - 1, 1, 1),
    };
    let off = |px: i32, py: i32| unsafe { MonitorFromPoint(POINT { x: px, y: py }, MONITOR_DEFAULTTONULL).is_invalid() };
    off(x + dx, y) && off(x, y + dy) && off(x + dx, y + dy)
}

fn buttons_held() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON};
    unsafe { [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON].iter().any(|k| GetAsyncKeyState(k.0 as i32) as u16 & 0x8000 != 0) }
}

fn action_of(c: &Corners, corner: &str) -> String {
    match corner {
        "tl" => c.tl.clone(),
        "tr" => c.tr.clone(),
        "bl" => c.bl.clone(),
        _ => c.br.clone(),
    }
}

fn run() {
    let mut v = Visit::default();
    loop {
        std::thread::sleep(Duration::from_millis(16));
        let mut p = POINT::default();
        if unsafe { GetCursorPos(&mut p).is_err() } {
            continue;
        }
        // Where is the cursor: (window label, corner, action, delay, monitor id).
        let here = {
            let g = MONS.lock().unwrap();
            let Some(map) = g.as_ref() else { break };
            if map.is_empty() {
                RUNNING.store(false, Ordering::SeqCst);
                return;
            }
            map.iter().find_map(|(label, m)| {
                let c = corner_at(m.rect, p.x, p.y, ZONE)?;
                let a = action_of(&m.corners, c);
                (a != "none" && !a.is_empty() && is_real_corner(m.rect, c)).then(|| (label.clone(), c, a, m.corners.delay_ms, m.id.clone()))
            })
        };
        let blocked = || buttons_held() || here.as_ref().is_some_and(|h| crate::appbar::is_fullscreen(&h.4)) || crate::hub::away();
        let was = v.corner.clone();
        let spot = here.as_ref().map(|(l, c, a, d, _)| (l.as_str(), *c, a.as_str(), *d));
        let s = v.step(spot, blocked, Instant::now());
        // The note belongs to the corner it went up in.
        if let (Some(show), Some((label, corner))) = (s.note, was.as_ref().or(v.corner.as_ref())) {
            note(label, corner, show);
        }
        if s.cancelled {
            uis_restore::log::line("app", "hot corner: sleep cancelled (the pointer moved away)");
        }
        if s.fire && let Some((label, corner, action, ..)) = &here {
            fire(label, corner, action);
        }
    }
    RUNNING.store(false, Ordering::SeqCst);
}

/// Show (in that monitor's top bar) or take away the sleep note.
fn note(label: &str, corner: &str, show: bool) {
    if let Some(app) = crate::hub::app() {
        if show {
            let _ = app.emit_to(tauri::EventTarget::webview_window(label), "corner-note", corner);
        } else {
            let _ = app.emit("popup-dismiss", "corner-sleep");
        }
    }
}
fn fire(label: &str, corner: &str, action: &str) {
    let dry = crate::safety::dry_apply();
    uis_restore::log::line("app", &format!("hot corner {corner}: {action}{}", if dry { " (dry run: not done)" } else { "" }));
    if dry {
        return;
    }
    match action {
        // Windows' own actions.
        "start" | "lock" | "sleep" | "task-view" | "notifications-windows" => {
            let name = if action == "notifications-windows" { "notifications".to_string() } else { action.to_string() };
            tauri::async_runtime::spawn(async move {
                if let Err(e) = crate::system::actions::sys_action(name).await {
                    uis_restore::log::line("app", &format!("hot corner action failed: {e}"));
                }
            });
        }
        "desktop" => {
            tauri::async_runtime::spawn(async { crate::system::actions::show_desktop() });
        }
        "screensaver" => {
            let lock = MONS.lock().unwrap().as_ref().and_then(|m| m.get(label)).map(|m| m.corners.lock_saver).unwrap_or(true);
            if let Some(app) = crate::hub::app() {
                crate::saver::open(app, lock);
            }
        }
        "overview" => {
            if let Some(app) = crate::hub::app()
                && let Err(e) = crate::overview::open(app, label) {
                    uis_restore::log::line("app", &format!("hot corner: overview failed: {e}"));
                }
        }
        "app-grid" => {
            if let Some(app) = crate::hub::app() {
                crate::grid::toggle(app);
            }
        }
        // Ours: the top bar of that monitor opens it.
        _ => {
            if let Some(app) = crate::hub::app() {
                let _ = app.emit_to(tauri::EventTarget::webview_window(label), "corner-action", action);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{corner_at, Step, Visit};
    use std::time::{Duration, Instant};
    const R: [i32; 4] = [0, 0, 1920, 1080];
    #[test]
    fn only_the_exact_corners_count() {
        assert_eq!(corner_at(R, 0, 0, 3), Some("tl"));
        assert_eq!(corner_at(R, 1919, 0, 3), Some("tr"));
        assert_eq!(corner_at(R, 2, 1077, 3), Some("bl"));
        assert_eq!(corner_at(R, 1917, 1079, 3), Some("br"));
        // Along an edge but not in a corner: the edges belong to the dock and bars.
        assert_eq!(corner_at(R, 3, 0, 3), None);
        assert_eq!(corner_at(R, 960, 1079, 3), None);
        assert_eq!(corner_at(R, 0, 540, 3), None);
        // Off this monitor.
        assert_eq!(corner_at(R, -1, 0, 3), None);
        assert_eq!(corner_at(R, 1920, 1079, 3), None);
    }

    /// A pretend pointer rests at a point for `ms`, looked at every 16 ms, with this
    /// action in all four corners: how often it fired, and the note's ups and downs.
    fn rest(v: &mut Visit, t: &mut Instant, at: (i32, i32), action: &str, held: bool, ms: u64) -> (u32, Vec<bool>, bool) {
        let (mut fired, mut notes, mut cancelled) = (0, vec![], false);
        for _ in 0..ms / 16 {
            *t += Duration::from_millis(16);
            let here = corner_at(R, at.0, at.1, 3).map(|c| ("bar-0", c, action, 500));
            let Step { note, cancelled: c, fire } = v.step(here, || held, *t);
            fired += fire as u32;
            notes.extend(note);
            cancelled |= c;
        }
        (fired, notes, cancelled)
    }

    #[test]
    fn every_action_fires_in_every_corner_once_a_visit() {
        let all = ["screensaver", "start", "overview", "task-view", "desktop", "notifications", "controls", "strip", "lock", "sleep"];
        for at in [(0, 0), (1919, 0), (0, 1079), (1919, 1079)] {
            for action in all {
                let (mut v, mut t) = (Visit::default(), Instant::now());
                let asks = action == "sleep";
                assert_eq!(rest(&mut v, &mut t, at, action, false, 400).0, 0, "{action}: not at once");
                let (fired, notes, _) = rest(&mut v, &mut t, at, action, false, 3000);
                assert_eq!((fired, notes), (1, if asks { vec![true, false] } else { vec![] }), "{action} at {at:?}: once, however long it rests");
                rest(&mut v, &mut t, (900, 500), action, false, 100);
                assert_eq!(rest(&mut v, &mut t, at, action, false, 2000).0, 1, "{action}: again on the next visit");
            }
        }
    }

    #[test]
    fn passing_by_dragging_and_leaving_do_nothing() {
        let (mut v, mut t) = (Visit::default(), Instant::now());
        assert_eq!(rest(&mut v, &mut t, (0, 0), "start", false, 300).0, 0, "passing by");
        assert_eq!(rest(&mut v, &mut t, (1919, 0), "start", false, 300).0, 0, "on to the next corner: the rest starts again");
        assert_eq!(rest(&mut v, &mut t, (1919, 0), "start", true, 2000).0, 0, "a button is held");
        assert_eq!(rest(&mut v, &mut t, (1919, 0), "start", false, 400).0, 0, "let go: from the start");
        // Sleep: away while the note is up, and nothing sleeps.
        let (mut v, mut t) = (Visit::default(), Instant::now());
        assert_eq!(rest(&mut v, &mut t, (0, 1079), "sleep", false, 900), (0, vec![true], false));
        assert_eq!(rest(&mut v, &mut t, (500, 500), "sleep", false, 2000), (0, vec![false], true));
    }
}
