//! Is our UI still alive? The watchdog reads one file; this decides when it is
//! written (docs/SAFETY.md).
//!
//! That the main thread runs is not enough: on 21 Dec 2026 it was stuck inside a
//! web view's callback, still handled window messages and still wrote the file,
//! while every page and every command stood still for minutes. So each of our
//! pages is asked for an answer, which only comes when the main thread, the web
//! view and the page all work. The next beat waits for all answers to the last.

use std::collections::HashSet;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::Manager;

#[derive(Default)]
struct Pulse {
    waiting: HashSet<String>,
    /// A page has answered since the app started. Before that, starting the web
    /// view can take long on a slow PC: the watchdog is told to be patient.
    warm: bool,
    missed: u32,
}

impl Pulse {
    /// Every 2 s, with the pages there are. True: write a beat and ask them all.
    fn tick(&mut self, pages: &[String]) -> bool {
        self.waiting.retain(|p| pages.contains(p));
        if self.waiting.is_empty() {
            self.waiting = pages.iter().cloned().collect();
            self.missed = 0;
            return true;
        }
        self.missed += 1;
        false
    }
    fn answered(&mut self, page: &str) {
        self.warm |= self.waiting.remove(page);
    }
}

static PULSE: Mutex<Option<Pulse>> = Mutex::new(None);
static BEATS: AtomicU32 = AtomicU32::new(0);
/// The main thread is in a loop of Windows' own on purpose (dragging a file out).
static BUSY: AtomicU32 = AtomicU32::new(0);

fn with<T>(f: impl FnOnce(&mut Pulse) -> T) -> T {
    f(PULSE.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_default())
}

fn write(cold: bool) {
    let n = BEATS.fetch_add(1, Ordering::SeqCst);
    let text = format!("{} {n}{}", std::process::id(), if cold { " cold" } else { "" });
    let _ = uis_restore::paths::write_atomic(&uis_restore::paths::heartbeat_file(), text.as_bytes());
}

/// Held while the main thread is busy on purpose.
pub struct Busy;
pub fn busy() -> Busy {
    BUSY.fetch_add(1, Ordering::SeqCst);
    Busy
}
impl Drop for Busy {
    fn drop(&mut self) {
        BUSY.fetch_sub(1, Ordering::SeqCst);
    }
}

/// At the start: the file still has the last run's beat in it.
pub fn start() {
    write(true);
}

/// From the hub thread, every 2 s.
pub fn beat(app: &tauri::AppHandle) {
    if BUSY.load(Ordering::SeqCst) > 0 {
        return write(false);
    }
    let (missed, who) = with(|p| (p.missed, p.waiting.iter().cloned().collect::<Vec<_>>().join(", ")));
    if missed == 2 {
        uis_restore::log::line("app", &format!("no answer for about 4 s from: {who}"));
    }
    let a = app.clone();
    let _ = app.run_on_main_thread(move || {
        let pages: Vec<String> = a.webview_windows().into_keys().collect();
        let (go, warm) = with(|p| (p.tick(&pages), p.warm));
        if !go {
            return;
        }
        write(!warm);
        for page in pages {
            let Some(w) = a.get_webview_window(&page) else { continue };
            let me = page.clone();
            // An error: the window is going away, and is not there next time.
            if w.eval_with_callback("1", move |_| with(|p| p.answered(&me))).is_err() {
                with(|p| p.answered(&page));
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pages(p: &[&str]) -> Vec<String> {
        p.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn a_page_that_does_not_answer_stops_the_heart() {
        let mut p = Pulse::default();
        let two = pages(&["dock-0", "notch-0"]);
        assert!(p.tick(&two), "the first beat");
        assert!(!p.warm);
        p.answered("dock-0");
        p.answered("notch-0");
        assert!(p.warm && p.tick(&two));
        // One of the two is stuck: no beat, however often the other answers.
        for i in 1..=9 {
            p.answered("dock-0");
            assert!(!p.tick(&two));
            assert_eq!(p.missed, i);
        }
        p.answered("notch-0");
        assert!(p.tick(&two), "it came back");
        assert_eq!(p.missed, 0);
    }

    #[test]
    fn a_page_that_closed_is_not_waited_for() {
        let mut p = Pulse::default();
        assert!(p.tick(&pages(&["dock-0", "settings"])));
        p.answered("dock-0");
        assert!(p.tick(&pages(&["dock-0"])));
        assert!(p.tick(&[]), "no page at all: the main thread alone counts");
        assert!(p.tick(&[]));
        // An answer that comes late, from a page that is gone, changes nothing.
        p.answered("settings");
        assert!(p.waiting.is_empty());
    }
}
