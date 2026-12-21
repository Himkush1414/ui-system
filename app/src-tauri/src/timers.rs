//! Timers for the notch: a list kept in memory, gone when the notch turns off
//! or the app ends. One thread sleeps until the next one is due.

use serde::Serialize;
use std::sync::{Condvar, Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Timer {
    pub id: u32,
    pub label: String,
    pub total: i64,
    /// When it ends (Unix ms); 0 while paused.
    pub ends: i64,
    /// What is left (ms) while paused.
    pub left: i64,
}

#[derive(Default)]
pub struct List {
    next: u32,
    pub items: Vec<Timer>,
}

const MOST: usize = 8;
const LONGEST: i64 = 24 * 3600 * 1000;

impl List {
    pub fn add(&mut self, ms: i64, label: &str, now: i64) -> Result<u32, String> {
        if self.items.len() >= MOST {
            return Err(format!("{MOST} timers at most."));
        }
        if !(1000..=LONGEST).contains(&ms) {
            return Err("A timer runs from 1 second to 24 hours.".into());
        }
        self.next += 1;
        let label: String = label.chars().filter(|c| !c.is_control()).take(60).collect();
        self.items.push(Timer { id: self.next, label, total: ms, ends: now + ms, left: 0 });
        Ok(self.next)
    }
    pub fn pause(&mut self, id: u32, now: i64) {
        if let Some(t) = self.items.iter_mut().find(|t| t.id == id && t.ends > 0) {
            (t.left, t.ends) = ((t.ends - now).max(1), 0);
        }
    }
    pub fn resume(&mut self, id: u32, now: i64) {
        if let Some(t) = self.items.iter_mut().find(|t| t.id == id && t.ends == 0) {
            (t.ends, t.left) = (now + t.left, 0);
        }
    }
    pub fn cancel(&mut self, id: u32) {
        self.items.retain(|t| t.id != id);
    }
    /// Take out the ones that are over.
    pub fn due(&mut self, now: i64) -> Vec<Timer> {
        let (over, on): (Vec<_>, Vec<_>) = self.items.drain(..).partition(|t| t.ends > 0 && t.ends <= now);
        self.items = on;
        over
    }
    pub fn next_end(&self) -> Option<i64> {
        self.items.iter().filter(|t| t.ends > 0).map(|t| t.ends).min()
    }
}

struct Shared {
    list: List,
    running: bool,
}

static SHARED: Mutex<Shared> = Mutex::new(Shared { list: List { next: 0, items: Vec::new() }, running: false });
static CHANGED: Condvar = Condvar::new();

fn lock() -> MutexGuard<'static, Shared> {
    SHARED.lock().unwrap_or_else(|e| e.into_inner())
}

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn tell(list: &[Timer]) {
    if let Some(app) = crate::hub::app() {
        let _ = tauri::Emitter::emit(app, "timers-changed", list);
    }
}

/// Waits for the next end; ends itself when no timer runs.
fn run() {
    let mut s = lock();
    loop {
        let over = s.list.due(now());
        if !over.is_empty() {
            tell(&s.list.items);
            if let Some(app) = crate::hub::app() {
                for t in &over {
                    let _ = tauri::Emitter::emit(app, "timer-done", t);
                }
            }
            chime();
        }
        let Some(end) = s.list.next_end() else {
            s.running = false;
            return;
        };
        // At most half a minute at a time: the clock may be set, or the PC sleep.
        let wait = Duration::from_millis((end - now()).clamp(1, 30_000) as u64);
        s = CHANGED.wait_timeout(s, wait).map(|(g, _)| g).unwrap_or_else(|e| e.into_inner().0);
    }
}

/// Windows' own notification sound (silent if the user has set it so).
fn chime() {
    use windows::Win32::Media::Audio::{PlaySoundW, SND_ALIAS, SND_ASYNC, SND_NODEFAULT};
    unsafe {
        let _ = PlaySoundW(windows::core::w!("SystemNotification"), None, SND_ALIAS | SND_ASYNC | SND_NODEFAULT);
    }
}

fn change(f: impl FnOnce(&mut List) -> Result<(), String>) -> Result<Vec<Timer>, String> {
    let mut s = lock();
    f(&mut s.list)?;
    let items = s.list.items.clone();
    if s.list.next_end().is_some() && !s.running {
        s.running = std::thread::Builder::new().name("timers".into()).spawn(run).is_ok();
    }
    drop(s);
    CHANGED.notify_all();
    tell(&items);
    Ok(items)
}

/// Every timer goes (the notch turned off).
pub fn clear() {
    let _ = change(|l| {
        l.items.clear();
        Ok(())
    });
}

#[tauri::command]
pub fn timers_state() -> Vec<Timer> {
    lock().list.items.clone()
}

#[tauri::command]
pub fn timer_add(ms: i64, label: String) -> Result<Vec<Timer>, String> {
    change(|l| l.add(ms, &label, now()).map(drop))
}

/// "pause" | "resume" | "cancel"
#[tauri::command]
pub fn timer_do(id: u32, action: String) -> Result<Vec<Timer>, String> {
    change(|l| {
        match action.as_str() {
            "pause" => l.pause(id, now()),
            "resume" => l.resume(id, now()),
            "cancel" => l.cancel(id),
            _ => return Err("unknown timer action".into()),
        }
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_paused_timer_keeps_what_is_left() {
        let mut l = List::default();
        let id = l.add(60_000, "Tea", 1_000).unwrap();
        l.pause(id, 21_000);
        assert_eq!((l.items[0].ends, l.items[0].left), (0, 40_000));
        assert!(l.due(500_000).is_empty() && l.next_end().is_none());
        l.resume(id, 100_000);
        assert_eq!(l.next_end(), Some(140_000));
        assert_eq!(l.due(140_000).len(), 1);
        assert!(l.items.is_empty());
    }

    #[test]
    fn odd_times_and_too_many_are_refused() {
        let mut l = List::default();
        assert!(l.add(0, "", 0).is_err() && l.add(LONGEST + 1, "", 0).is_err() && l.add(-5, "", 0).is_err());
        for _ in 0..MOST {
            l.add(5_000, "x", 0).unwrap();
        }
        assert!(l.add(5_000, "x", 0).is_err());
        l.cancel(1);
        assert_eq!(l.items.len(), MOST - 1);
    }
}
