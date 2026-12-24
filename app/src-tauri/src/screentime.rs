//! Screen time: how long each app was in front today. Off until switched on.
//! Only an app's own name and minutes are counted, never a window's title or
//! an address, and nothing while nobody is there (2 minutes without mouse or
//! keyboard, locked, asleep). Seven days are kept in
//! %APPDATA%\UISystem\notch\screentime.json, on this PC only.

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::sync::{Condvar, Mutex, MutexGuard};
use std::time::Duration;
use windows::Win32::System::SystemInformation::{GetLocalTime, GetTickCount};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

const EVERY: u64 = 5;
const IDLE_MS: u32 = 120_000;
const DAYS: usize = 7;

/// Day ("2026-12-21") -> app -> seconds.
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct Days(BTreeMap<String, BTreeMap<String, u64>>);

impl Days {
    pub fn count(&mut self, day: &str, app: &str, seconds: u64) {
        *self.0.entry(day.into()).or_default().entry(app.into()).or_default() += seconds;
        while self.0.len() > DAYS {
            self.0.pop_first();
        }
    }
}

#[derive(Default)]
struct State {
    on: bool,
    running: bool,
    loaded: bool,
    days: Days,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);
static CHANGED: Condvar = Condvar::new();

fn lock() -> MutexGuard<'static, Option<State>> {
    STATE.lock().unwrap_or_else(|e| e.into_inner())
}

fn path() -> std::path::PathBuf {
    uis_restore::paths::config_dir().join("notch").join("screentime.json")
}

fn save(d: &Days) {
    if let Some(b) = serde_json::to_vec(d).ok().and_then(|b| crate::seal::wrap(&b)) {
        let _ = uis_restore::paths::write_atomic(&path(), &b);
    }
}

fn today() -> String {
    let t = unsafe { GetLocalTime() };
    format!("{:04}-{:02}-{:02}", t.wYear, t.wMonth, t.wDay)
}

/// Has the PC been used in the last minutes? Also asked by the notch: nothing
/// moves on it for an empty chair.
#[tauri::command]
pub fn someone_there() -> bool {
    // Measured as if someone were there (debug builds, --dev-uncover).
    if crate::dockcover::dev_uncovered() {
        return true;
    }
    let mut i = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, ..Default::default() };
    !crate::hub::away() && unsafe { GetLastInputInfo(&mut i).as_bool() && GetTickCount().wrapping_sub(i.dwTime) < IDLE_MS }
}

/// The name of the app in front, as the app calls itself.
fn front(names: &mut HashMap<String, String>) -> Option<String> {
    let mut pid = 0;
    let h = unsafe { GetForegroundWindow() };
    unsafe { GetWindowThreadProcessId(h, Some(&mut pid)) };
    let (key, aumid, exe) = crate::tracker::identity(h, pid)?;
    let own = exe.as_deref().unwrap_or("").rsplit(['\\', '/']).next().unwrap_or("").to_ascii_lowercase();
    if matches!(own.as_str(), "ui-system.exe" | "lockapp.exe" | "searchhost.exe" | "startmenuexperiencehost.exe") {
        return None;
    }
    Some(names.entry(key).or_insert_with(|| crate::names::display_name(aumid.as_deref(), exe.as_deref())).clone())
}

fn run() {
    let mut since_save = 0;
    let mut names = HashMap::new();
    let mut g = lock();
    loop {
        g = CHANGED.wait_timeout(g, Duration::from_secs(EVERY)).map(|(g, _)| g).unwrap_or_else(|e| e.into_inner().0);
        let Some(s) = g.as_mut() else { return };
        if !s.on {
            save(&s.days);
            s.running = false;
            return;
        }
        drop(g);
        let app = if someone_there() { front(&mut names) } else { None };
        g = lock();
        if let (Some(s), Some(app)) = (g.as_mut(), app) {
            s.days.count(&today(), &app, EVERY);
            since_save += EVERY;
            if since_save >= 60 {
                since_save = 0;
                save(&s.days);
            }
        }
    }
}

/// Start or stop counting (the notch's switch, or the notch itself).
pub fn watch(on: bool) {
    let mut g = lock();
    let s = g.get_or_insert_with(State::default);
    if on && !s.loaded {
        s.loaded = true;
        s.days = std::fs::read(path()).ok().and_then(crate::seal::unwrap).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    }
    s.on = on;
    if on && !s.running {
        s.running = std::thread::Builder::new().name("screentime".into()).spawn(run).is_ok();
    }
    drop(g);
    CHANGED.notify_all();
}

#[tauri::command]
pub fn screentime_set(on: bool) {
    watch(on);
}

#[tauri::command]
pub fn screentime_state() -> Days {
    lock().as_ref().map(|s| s.days.clone()).unwrap_or_default()
}

/// Switched off in Settings: the counts and their file go.
pub fn forget() {
    let mut g = lock();
    if let Some(s) = g.as_mut() {
        s.on = false;
        s.days = Days::default();
    }
    let _ = std::fs::remove_file(path());
}

/// Forget everything counted (a button on the page).
#[tauri::command]
pub fn screentime_clear() {
    if let Some(s) = lock().as_mut() {
        s.days = Days::default();
        save(&s.days);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_week_is_kept_and_apps_add_up() {
        let mut d = Days::default();
        for day in 10..20 {
            d.count(&format!("2026-12-{day}"), "Editor", 5);
            d.count(&format!("2026-12-{day}"), "Editor", 5);
        }
        assert_eq!(d.0.len(), DAYS);
        assert_eq!(d.0.keys().next().map(String::as_str), Some("2026-12-13"));
        assert_eq!(d.0["2026-12-19"]["Editor"], 10);
    }
}
