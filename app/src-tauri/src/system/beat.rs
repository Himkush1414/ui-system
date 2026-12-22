//! The rhythm of what the speakers play, for the notch's eyes: they nod on it.
//!
//! Only Windows' own output meter is read (IAudioMeterInformation: one number,
//! how loud it is right now), 25 times a second and only while a page asks for
//! it. No sound is captured, kept or sent. A page hears about beats, two or
//! three a second, instead of asking for the level itself.

use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Emitter, EventTarget, WebviewWindow};

const STEP: Duration = Duration::from_millis(40);

/// Finds the moments the loudness jumps above what it has been lately.
#[derive(Default)]
pub struct Finder {
    /// The usual level, and how far it strays from it.
    mean: f32,
    swing: f32,
    last: f32,
    /// Seconds since the last beat.
    since: f32,
}

impl Finder {
    /// The level now, `dt` seconds after the one before: a beat and how strong
    /// (0-1), or nothing.
    pub fn hear(&mut self, level: f32, dt: f32) -> Option<f32> {
        self.since += dt;
        let rise = level - self.last;
        let over = level - self.mean;
        self.last = level;
        let bar = (self.swing * 1.1).max(0.025);
        let hit = level > 0.02 && rise > 0.0 && over > bar && self.since >= 0.26;
        let k = 1.0 - (-dt / 0.9f32).exp();
        self.mean += (level - self.mean) * k;
        self.swing += (over.abs() - self.swing) * k;
        if !hit {
            return None;
        }
        self.since = 0.0;
        Some((0.45 + (over - bar) * 2.2).clamp(0.45, 1.0))
    }
}

/// The windows that listen. The thread lives while there is one.
static ASKED: Mutex<(Vec<String>, bool)> = Mutex::new((Vec::new(), false));

#[tauri::command]
pub fn audio_beat(window: WebviewWindow, on: bool) {
    let mut a = ASKED.lock().unwrap_or_else(|e| e.into_inner());
    let me = window.label().to_string();
    a.0.retain(|l| *l != me);
    if !on {
        return;
    }
    a.0.push(me);
    if a.1 {
        return;
    }
    a.1 = std::thread::Builder::new().name("beat".into()).spawn(listen).is_ok();
}

fn listen() {
    let mut f = Finder::default();
    let mut then = Instant::now();
    loop {
        std::thread::sleep(STEP);
        let to = {
            let mut a = ASKED.lock().unwrap_or_else(|e| e.into_inner());
            // A window that is gone listens no more.
            if let Some(app) = crate::hub::app() {
                a.0.retain(|l| tauri::Manager::get_webview_window(app, l).is_some());
            }
            if a.0.is_empty() {
                a.1 = false;
                return;
            }
            a.0.clone()
        };
        let now = Instant::now();
        let dt = (now - then).as_secs_f32().min(0.5);
        then = now;
        if let Some(b) = f.hear(super::audio::audio_peak(), dt)
            && let Some(app) = crate::hub::app()
        {
            for l in to {
                let _ = app.emit_to(EventTarget::webview_window(l), "beat", b);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Beats found in `secs` seconds of a made-up level.
    fn count(secs: f32, level: impl Fn(f32) -> f32) -> usize {
        let mut f = Finder::default();
        (0..(secs / 0.04) as usize).filter(|i| f.hear(level(*i as f32 * 0.04), 0.04).is_some()).count()
    }

    #[test]
    fn a_drum_is_followed_and_silence_is_not() {
        // 120 a minute for 20 s: a sharp hit that dies away over a soft bed.
        let drum = |t: f32| 0.25 + 0.5 * (-(t % 0.5) * 9.0).exp();
        let n = count(20.0, drum);
        assert!((34..=42).contains(&n), "{n} beats of 40");
        assert_eq!(count(20.0, |_| 0.0), 0);
        assert!(count(20.0, |_| 0.6) <= 1, "one steady tone has no beat");
        // Quiet noise of a fan or a call: nothing jumps far enough.
        assert!(count(20.0, |t| 0.01 + 0.004 * (t * 37.0).sin()) == 0);
    }

    #[test]
    fn never_faster_than_a_head_can_nod() {
        assert!(count(10.0, |t| if ((t / 0.04) as i32) % 3 == 0 { 0.9 } else { 0.1 }) <= 39);
    }
}
