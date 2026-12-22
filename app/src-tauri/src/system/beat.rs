//! The rhythm of what the speakers play, for the notch's eyes: they nod on it.
//!
//! Only Windows' own output meter is read (IAudioMeterInformation: one number,
//! how loud it is right now), about 60 times a second and only while a page asks
//! for it. No sound is captured, kept or sent. A page hears about beats, two or
//! three a second, instead of asking for the level itself.
//!
//! How: every jump of the loudness is an onset. The last six seconds of onsets
//! are laid over themselves to find the time between two beats, and where the
//! beats fall; the next one is then foretold and told a moment early, so that
//! the nod is at its lowest on the beat and not after it. While no steady tempo
//! is found, each clear onset is a beat of its own.

use serde::Serialize;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Emitter, EventTarget, WebviewWindow};

const STEP: Duration = Duration::from_millis(15);
/// One cell of the past, and how many are kept (6.1 s).
const CELL: f32 = 0.016;
const CELLS: usize = 384;
/// 0.32 to 1.0 s between beats: 60 to 187 a minute.
const SHORT: usize = 20;
const LONG: usize = 63;
/// A foretold beat is told this much before it: the way to the page and the
/// first half of the nod.
pub const AHEAD: f32 = 0.09;

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Beat {
    /// 0-1.
    pub strength: f32,
    /// Milliseconds to the next one, 0 when there is no steady tempo.
    pub period: u32,
}

pub struct Finder {
    now: f32,
    smooth: f32,
    /// The usual jump, and how far jumps stray from it.
    mean: f32,
    swing: f32,
    /// When the last beat was told.
    told: f32,
    loud: f32,
    past: [f32; CELLS],
    /// The newest cell, counted from the start.
    cell: usize,
    looked: f32,
    /// Seconds between beats, 0 while unknown, and the time of the next.
    period: f32,
    next: f32,
    /// Another tempo that has come up, and how many times in a row.
    other: (f32, u8),
}

impl Default for Finder {
    fn default() -> Self {
        Finder { now: 0.0, smooth: 0.0, mean: 0.0, swing: 0.0, told: -1.0, loud: -9.0, past: [0.0; CELLS], cell: 0, looked: 0.0, period: 0.0, next: 0.0, other: (0.0, 0) }
    }
}

impl Finder {
    /// The level now, `dt` seconds after the one before: a beat, or nothing.
    pub fn hear(&mut self, level: f32, dt: f32) -> Option<Beat> {
        self.now += dt;
        // As the ear has it: a quiet song jumps as much as a loud one.
        let ear = (1.0 + 30.0 * level.clamp(0.0, 1.0)).ln() / 31f32.ln();
        let was = self.smooth;
        self.smooth += (ear - was) * (dt / 0.012).min(1.0);
        let jump = (self.smooth - was).max(0.0);
        let cell = (self.now / CELL) as usize;
        for c in self.cell + 1..=cell {
            self.past[c % CELLS] = 0.0;
        }
        self.cell = cell;
        let here = &mut self.past[cell % CELLS];
        *here = here.max(jump);

        let bar = self.mean + 1.8 * self.swing + 0.03;
        let onset = level > 0.015 && jump > bar;
        let k = 1.0 - (-dt / 1.2f32).exp();
        self.mean += (jump - self.mean) * k;
        self.swing += ((jump - self.mean).abs() - self.swing) * k;
        if onset {
            self.loud = self.now;
        }
        // Nothing for two seconds: the song is over, or it has no beat.
        if self.now - self.loud > 2.0 {
            self.period = 0.0;
            self.other = (0.0, 0);
            return None;
        }
        if self.now - self.looked >= 0.4 && self.now > 2.5 {
            self.looked = self.now;
            self.find();
        }
        if self.period > 0.0 {
            if self.now < self.next - AHEAD {
                return None;
            }
            while self.next - AHEAD <= self.now {
                self.next += self.period;
            }
            // Two corrections in a row must not become two nods.
            if self.now - self.told < self.period * 0.55 {
                return None;
            }
            self.told = self.now;
            return Some(Beat { strength: (0.5 + self.mean * 14.0).clamp(0.5, 1.0), period: (self.period * 1000.0) as u32 });
        }
        if !onset || self.now - self.told < 0.28 {
            return None;
        }
        self.told = self.now;
        Some(Beat { strength: (0.45 + (jump - bar) * 2.2).clamp(0.45, 1.0), period: 0 })
    }

    /// The past, oldest first, a little blurred: no drummer and no timer is exact.
    fn blurred(&self) -> [f32; CELLS] {
        let at = |i: isize| if (0..CELLS as isize).contains(&i) { self.past[(self.cell + 1 + i as usize) % CELLS] } else { 0.0 };
        let mut v: [f32; CELLS] = std::array::from_fn(|i| {
            let i = i as isize;
            at(i) + 0.7 * (at(i - 1) + at(i + 1)) + 0.25 * (at(i - 2) + at(i + 2))
        });
        let mean = v.iter().sum::<f32>() / CELLS as f32;
        v.iter_mut().for_each(|x| *x -= mean);
        v
    }

    fn find(&mut self) {
        let v = self.blurred();
        let with = |lag: usize| v[lag..].iter().zip(&v).map(|(a, b)| a * b).sum::<f32>() / (CELLS - lag) as f32;
        let all = with(0);
        if all <= 1e-7 {
            return;
        }
        // How well the song fits itself one beat later, and two; tempos near
        // 110 a minute are what people nod to.
        let score = |lag: usize| {
            let far = ((lag as f32 * CELL) / 0.545).log2();
            (with(lag) + 0.6 * with(2 * lag) + 0.35 * with(3 * lag)) * (-0.5 * (far / 0.75).powi(2)).exp()
        };
        let s: Vec<f32> = (SHORT - 1..=LONG + 1).map(score).collect();
        let mut best = (1..s.len() - 1).max_by(|&a, &b| s[a].total_cmp(&s[b])).unwrap_or(1);
        // Strong, weak, strong, weak: the beat is the strong one.
        let twice = (2 * (best + SHORT - 1) - 1..=2 * (best + SHORT - 1) + 1).filter(|l| *l <= LONG).max_by(|a, b| with(*a).total_cmp(&with(*b)));
        if let Some(l) = twice
            && with(l) > 1.1 * with(best + SHORT - 1)
        {
            best = l + 1 - SHORT;
        }
        if with(best + SHORT - 1) < 0.2 * all {
            self.other.1 = 0;
            self.period = if self.now - self.told > 3.0 { 0.0 } else { self.period };
            return;
        }
        // Between two cells: the top of the curve through three.
        let (a, b, c) = (s[best - 1], s[best], s[best + 1]);
        let bend = a - 2.0 * b + c;
        let off = if bend < 0.0 { (0.5 * (a - c) / bend).clamp(-0.5, 0.5) } else { 0.0 };
        let new = ((best + SHORT - 1) as f32 + off) * CELL;
        let first = self.period == 0.0;
        if !first && (new / self.period - 1.0).abs() < 0.07 {
            self.period += (new - self.period) * 0.35;
            self.other.1 = 0;
        } else {
            // One odd look is no new tempo.
            self.other = if self.other.1 > 0 && (new / self.other.0 - 1.0).abs() < 0.05 { (new, self.other.1 + 1) } else { (new, 1) };
            if self.other.1 < if first { 2 } else { 4 } {
                return;
            }
            self.period = new;
        }
        // Where the beats fall: the shift at which most onsets lie on them.
        let lag = self.period / CELL;
        let on = |shift: f32| {
            let mut sum = 0.0;
            for k in 0.. {
                let x = (CELLS - 1) as f32 - shift - k as f32 * lag;
                if x < 1.0 {
                    return sum;
                }
                let (i, f) = (x as usize, x.fract());
                let y = v[i] * (1.0 - f) + v[(i + 1).min(CELLS - 1)] * f;
                sum += y * 0.86f32.powi(k);
            }
            sum
        };
        let all: Vec<(f32, f32)> = (0..(lag * 2.0) as usize).map(|i| i as f32 / 2.0).map(|s| (s, on(s))).collect();
        let top = |near: &dyn Fn(f32) -> bool| all.iter().filter(|(s, _)| near(*s)).max_by(|a, b| a.1.total_cmp(&b.1)).copied();
        let mut shift = top(&|_| true).unwrap_or_default();
        // The beat it already nods on stays the beat as long as it fits nearly as
        // well: at half a tempo there are two, and changing would miss both.
        let off = |s: f32| ((self.now - s * CELL - self.next) / self.period).rem_euclid(1.0);
        if !first
            && let Some(near) = top(&|s| off(s) < 0.2 || off(s) > 0.8)
            && near.1 > 0.7 * shift.1
        {
            shift = near;
        }
        let shift = shift.0;
        let last = self.now - shift * CELL;
        let next = last + self.period * ((self.now + AHEAD - last) / self.period).ceil();
        if first {
            self.next = next;
        } else {
            // Drawn towards it, the short way round.
            let d = (next - self.next) / self.period;
            let d = d - d.round();
            self.next += d * self.period * if d.abs() < 0.2 { 0.5 } else { 1.0 };
        }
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
    let mut to: Vec<String> = Vec::new();
    for n in 0u32.. {
        std::thread::sleep(STEP);
        // Who listens, asked four times a second.
        if n % 16 == 0 {
            let mut a = ASKED.lock().unwrap_or_else(|e| e.into_inner());
            // A window that is gone listens no more.
            if let Some(app) = crate::hub::app() {
                a.0.retain(|l| tauri::Manager::get_webview_window(app, l).is_some());
            }
            if a.0.is_empty() {
                a.1 = false;
                return;
            }
            to.clone_from(&a.0);
        }
        let now = Instant::now();
        let dt = (now - then).as_secs_f32().min(0.5);
        then = now;
        if let Some(b) = f.hear(super::audio::audio_peak(), dt)
            && let Some(app) = crate::hub::app()
        {
            for l in &to {
                let _ = app.emit_to(EventTarget::webview_window(l.as_str()), "beat", b);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A small, repeatable noise, 0-1.
    fn noise(seed: &mut u32) -> f32 {
        *seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        (*seed >> 8) as f32 / (1 << 24) as f32
    }

    /// The beats told in `secs` seconds of a made-up level, read as unevenly as
    /// Windows' timer lets us: 11 to 21 ms apart.
    fn hear(secs: f32, mut level: impl FnMut(f32) -> f32) -> Vec<(f32, Beat)> {
        let (mut f, mut t, mut seed, mut out) = (Finder::default(), 0.0, 7, vec![]);
        while t < secs {
            let dt = 0.011 + 0.010 * noise(&mut seed);
            t += dt;
            if let Some(b) = f.hear(level(t), dt) {
                out.push((t, b));
            }
        }
        out
    }

    /// A made-up song: a drum on the beat, a weaker one between, a voice that
    /// comes and goes, and noise.
    fn song(bpm: f32, off: f32, hiss: f32) -> impl FnMut(f32) -> f32 {
        let (mut seed, beat) = (99, 60.0 / bpm);
        move |t| {
            let hit = |t: f32, fall: f32| (-(t.rem_euclid(beat)) * fall).exp();
            let voice = 0.16 + 0.07 * (t * 2.3).sin() + 0.04 * (t * 5.1).sin();
            (voice + 0.5 * hit(t, 11.0) + off * hit(t + beat / 2.0, 18.0) + hiss * noise(&mut seed)).min(1.0)
        }
    }

    /// Once it has settled (8 s): the share of nods within 70 ms of a beat, and
    /// how many there were for each beat.
    fn fit(bpm: f32, off: f32, hiss: f32) -> (f32, f32) {
        let beat = 60.0 / bpm;
        let told: Vec<f32> = hear(40.0, song(bpm, off, hiss)).into_iter().filter(|(t, _)| *t > 8.0).map(|(t, b)| if b.period > 0 { t + AHEAD } else { t }).collect();
        let good = told.iter().filter(|t| ((*t / beat).round() * beat - *t).abs() < 0.07).count();
        (good as f32 / told.len().max(1) as f32, told.len() as f32 / (32.0 / beat))
    }

    #[test]
    fn a_steady_song_is_followed_on_the_beat() {
        let mut wrong = vec![];
        for bpm in [72.0, 88.0, 100.0, 120.0, 128.0, 140.0] {
            for (off, hiss) in [(0.0, 0.05), (0.2, 0.1), (0.3, 0.2)] {
                let (good, many) = fit(bpm, off, hiss);
                println!("{bpm} a minute, between {off}, noise {hiss}: {:.0} % on the beat, {many:.2} nods a beat", good * 100.0);
                if good < 0.9 || !(0.85..1.1).contains(&many) {
                    wrong.push((bpm, off, hiss));
                }
            }
        }
        // The one it does not get: a slow song whose weak beat is nearly as loud
        // under much noise. There it nods twice a beat, which is still in time.
        assert_eq!(wrong, [(72.0, 0.3, 0.2)]);
        let mut s = song(72.0, 0.3, 0.2);
        let told: Vec<f32> = hear(40.0, &mut s).into_iter().filter(|(t, _)| *t > 8.0).map(|(t, _)| t + AHEAD).collect();
        let half = 30.0 / 72.0;
        assert!(told.iter().filter(|t| ((*t / half).round() * half - *t).abs() < 0.07).count() * 10 > told.len() * 9);
        // Very fast: every second beat is what a head does.
        let (good, many) = fit(174.0, 0.0, 0.1);
        println!("174 a minute: {:.0} %, {many:.2} nods a beat", good * 100.0);
        assert!(good > 0.85 && (0.4..1.1).contains(&many));
    }

    #[test]
    fn a_new_song_is_picked_up() {
        let (mut a, mut b) = (song(96.0, 0.1, 0.1), song(126.0, 0.1, 0.1));
        let told = hear(60.0, |t| if t < 30.0 { a(t) } else { b(t) });
        let late: Vec<_> = told.iter().filter(|(t, _)| *t > 42.0).collect();
        let good = late.iter().filter(|(t, x)| x.period.abs_diff(476) < 20 && { let t = t + AHEAD; ((t / 0.47619).round() * 0.47619 - t).abs() < 0.07 }).count();
        assert!(good * 10 > late.len() * 9, "{good} of {}", late.len());
    }

    #[test]
    fn silence_a_tone_and_a_fan_have_no_beat() {
        assert!(hear(20.0, |_| 0.0).is_empty());
        assert!(hear(20.0, |_| 0.6).len() <= 1);
        assert!(hear(20.0, |t| 0.01 + 0.004 * (t * 37.0).sin()).is_empty());
        // And a song that ends is not nodded on for ever.
        let mut s = song(120.0, 0.0, 0.05);
        assert!(hear(30.0, |t| if t < 20.0 { s(t) } else { 0.0 }).iter().all(|(t, _)| *t < 22.5));
    }

    #[test]
    fn never_faster_than_a_head_can_nod() {
        let told = hear(20.0, |t| if ((t / 0.05) as i32) % 3 == 0 { 0.9 } else { 0.1 });
        assert!(told.windows(2).all(|w| w[1].0 - w[0].0 > 0.17), "{}", told.len());
        assert!(told.len() < 80);
    }
}
