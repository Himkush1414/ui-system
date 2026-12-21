//! Live wallpaper (docs/DECISIONS.md D-090 to D-093): our own moving
//! backgrounds or the person's own video, behind the desktop icons and in the
//! screen saver. Off by default.
//!
//! It rests, and then costs nothing, while windows cover the screen, on
//! battery (if wanted), with the energy saver, while the screen is off or
//! locked, and on the desktop while the screen saver shows. Settings of its
//! own: `overrides.wallpaper` in config.json (packs and profiles cannot set
//! the video).

pub mod host;
pub mod library;
pub mod lock;
pub mod scene;

use host::{Place, Source, Stage};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{Emitter, Manager};
use windows::Win32::Foundation::RECT;

#[derive(Clone, Debug, PartialEq)]
pub struct Options {
    /// "aurora", … or "video:<id>".
    pub source: String,
    pub colors: Vec<String>,
    pub speed: f32,
    pub fps: u32,
    /// "auto" (half the pixels, up to 1600 wide), "full" or "light".
    pub detail: String,
    /// "all" or "primary".
    pub show: String,
    pub desktop: bool,
    pub saver: bool,
    /// A still on Windows' lock screen (lock.rs).
    pub lock: bool,
    pub sound: bool,
    pub pause_covered: bool,
    pub pause_battery: bool,
    pub light: bool,
}

pub fn options(cfg: &Value) -> Options {
    let w = &cfg["overrides"]["wallpaper"];
    let yes = |k: &str, or: bool| w[k].as_bool().unwrap_or(or);
    let text = |k: &str, or: &str| w[k].as_str().unwrap_or(or).to_string();
    Options {
        source: text("source", "aurora"),
        colors: w["colors"].as_array().map(|a| a.iter().map(|c| c.as_str().unwrap_or("").to_string()).collect()).unwrap_or_default(),
        speed: w["speed"].as_f64().unwrap_or(1.0).clamp(0.1, 4.0) as f32,
        fps: w["fps"].as_u64().unwrap_or(30).clamp(10, 60) as u32,
        detail: text("detail", "auto"),
        show: text("show", "all"),
        desktop: yes("desktop", true),
        saver: yes("saver", false),
        lock: yes("lock", false),
        sound: yes("sound", false),
        pause_covered: yes("pauseCovered", true),
        pause_battery: yes("pauseBattery", true),
        light: match cfg["overrides"]["appearance"]["mode"].as_str() {
            Some("dark") => false,
            Some("light") => true,
            _ => windows_is_light(),
        },
    }
}

/// Windows' own choice for apps (read only).
fn windows_is_light() -> bool {
    use windows::core::w;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let (mut v, mut n) = (0u32, 4u32);
    let r = unsafe { RegGetValueW(HKEY_CURRENT_USER, w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"), w!("AppsUseLightTheme"), RRF_RT_REG_DWORD, None, Some(&mut v as *mut _ as *mut _), Some(&mut n)) };
    r.is_ok() && v == 1
}

/// Part of the pixels drawn. The scenes are soft, so half of them look the
/// same and cost a quarter.
fn detail(kind: &str, width: i32) -> f32 {
    match kind {
        "full" => 1.0,
        "light" => (960.0 / width.max(1) as f32).min(0.5),
        _ => (1600.0 / width.max(1) as f32).min(0.6),
    }
}

fn source(o: &Options) -> Result<Source, String> {
    if let Some(id) = o.source.strip_prefix("video:") {
        let path = library::path(id).ok_or("That video is gone. Choose another one.")?;
        return Ok(Source::Video { path, sound: o.sound });
    }
    let look = scene::Look::new(&o.source, &o.colors, o.light).ok_or("That background does not exist.")?;
    Ok(Source::Scene { look, speed: o.speed })
}

fn stage(o: &Options, source: &Source, place: Place, area: [i32; 4]) -> Stage {
    Stage { place, area, source: source.clone(), fps: o.fps, detail: detail(&o.detail, area[2]) }
}

// -------------------------------------------------------------------- state

#[derive(Default)]
struct Live {
    on: bool,
    /// Monitors we show on: key, whole screen, work area.
    screens: Vec<(String, [i32; 4], RECT)>,
    /// The screen saver's windows of ours: monitor index and handle.
    saver: Vec<(usize, isize)>,
    covered: Vec<String>,
    problem: Option<String>,
    options: Option<Options>,
}

static LIVE: Mutex<Option<Live>> = Mutex::new(None);
static ON: AtomicBool = AtomicBool::new(false);

fn live<R>(f: impl FnOnce(&mut Live) -> R) -> R {
    f(LIVE.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(Live::default))
}

/// Switch the module on or off (modules.rs).
pub fn set(on: bool) {
    ON.store(on, Ordering::SeqCst);
    live(|l| l.on = on);
    refresh();
}

pub fn is_on() -> bool {
    ON.load(Ordering::SeqCst)
}

/// Settings, monitors or Explorer changed: bring the screens in line.
pub fn refresh() {
    let Some(app) = crate::hub::app().cloned() else { return };
    if !is_on() && live(|l| l.screens.is_empty() && l.saver.is_empty()) {
        return;
    }
    std::thread::spawn(move || line_up(&app));
}

fn line_up(app: &tauri::AppHandle) {
    // One at a time, or an older answer could win.
    static ONE: Mutex<()> = Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let o = options(&app.state::<crate::config::Config>().get());
    let monitors = crate::monitors::list();
    let (on, saver) = live(|l| (l.on, l.saver.clone()));
    let mut want = Vec::new();
    let mut screens = Vec::new();
    let mut problem = None;
    match source(&o) {
        Err(e) if on => problem = Some(e),
        Err(_) => {}
        Ok(src) => {
            if on && o.desktop {
                for m in monitors.iter().filter(|m| o.show != "primary" || m.primary) {
                    let key = format!("desk-{}", m.index);
                    let area = [m.x, m.y, m.width, m.height];
                    want.push((key.clone(), stage(&o, &src, Place::Desktop, area)));
                    screens.push((key, area, RECT { left: m.work[0], top: m.work[1], right: m.work[0] + m.work[2], bottom: m.work[1] + m.work[3] }));
                }
            }
            if on && o.saver {
                for (i, h) in &saver {
                    if let Some(m) = monitors.iter().find(|m| m.index == *i) {
                        want.push((format!("saver-{i}"), stage(&o, &src, Place::Under(*h), [m.x, m.y, m.width, m.height])));
                    }
                }
            }
        }
    }
    let still = on.then(|| still_for_lock(&o)).flatten();
    let changed = live(|l| {
        let c = l.screens != screens || l.options.as_ref() != Some(&o);
        l.screens = screens;
        l.options = Some(o);
        c
    });
    let app = app.clone();
    host::show(want, move |e| {
        let problem = problem.or(e);
        if let Some(p) = &problem {
            uis_restore::log::line("app", &format!("wallpaper: {p}"));
        }
        live(|l| l.problem = problem);
        let _ = app.emit("wallpaper-changed", ());
    });
    if changed {
        uis_restore::log::line("app", &format!("wallpaper: {} screen(s)", live(|l| l.screens.len())));
    }
    look_again();
    if on {
        let r = match still {
            Some(make) => make.and_then(|png| lock::set(&png)),
            None if !live(|l| l.options.as_ref().is_some_and(|o| o.lock)) => lock::restore(),
            None => Ok(()),
        };
        if let Err(e) = r {
            uis_restore::log::line("app", "wallpaper: the lock screen picture could not be changed");
            live(|l| l.problem = Some(e));
        }
    }
}

/// The still for the lock screen, if one is wanted and it is not there yet.
fn still_for_lock(o: &Options) -> Option<Result<Vec<u8>, String>> {
    static LAST: Mutex<Option<(String, Vec<String>, bool)>> = Mutex::new(None);
    if !o.lock {
        return None;
    }
    let what = (o.source.clone(), o.colors.clone(), o.light);
    if LAST.lock().unwrap_or_else(|e| e.into_inner()).replace(what.clone()) == Some(what) && lock::is_ours() {
        return None;
    }
    let m = crate::monitors::list().into_iter().find(|m| m.primary)?;
    let (w, h) = (m.width.clamp(640, 3840) as u32, m.height.clamp(360, 2160) as u32);
    Some(match source(o) {
        Ok(Source::Scene { look, .. }) => scene::png(&look, 47.0, w, h),
        Ok(Source::Video { path, .. }) => library::still(&path, 1.0, w),
        Err(e) => Err(e),
    })
}

/// The part of `area` no window covers, 0..1.
pub fn uncovered(area: &RECT, windows: &[RECT]) -> f64 {
    let size = |r: &RECT| ((r.right - r.left).max(0) as f64) * ((r.bottom - r.top).max(0) as f64);
    let mut open = vec![*area];
    for w in windows {
        let mut next = Vec::with_capacity(open.len() + 3);
        for r in open {
            if w.left >= r.right || w.right <= r.left || w.top >= r.bottom || w.bottom <= r.top {
                next.push(r);
                continue;
            }
            let (t, b) = (w.top.max(r.top), w.bottom.min(r.bottom));
            for p in [
                RECT { bottom: t, ..r },
                RECT { top: b, ..r },
                RECT { top: t, bottom: b, right: w.left, ..r },
                RECT { top: t, bottom: b, left: w.right, ..r },
            ] {
                if p.right > p.left && p.bottom > p.top {
                    next.push(p);
                }
            }
        }
        open = next;
        if open.is_empty() {
            break;
        }
    }
    open.iter().map(size).sum::<f64>() / size(area).max(1.0)
}

/// Less than this left to see: rest.
const ENOUGH: f64 = 0.03;

/// The windows on the screen changed (tracker thread, at most every 30 ms).
pub fn windows_changed(windows: &[RECT]) {
    live(|l| l.covered = l.screens.iter().filter(|(_, _, work)| uncovered(work, windows) < ENOUGH).map(|(k, _, _)| k.clone()).collect());
    rest();
}

fn look_again() {
    crate::dockcover::arm();
    rest();
}

/// Who rests now, and why nobody else needs to know.
pub fn rest() {
    if !is_on() {
        return;
    }
    let power = crate::system::power::power_state();
    let away = crate::hub::away() || crate::hub::screen_off();
    let list = live(|l| {
        let Some(o) = &l.options else { return vec![] };
        let saving = power.saver || (o.pause_battery && power.has_battery && !power.plugged_in);
        let mut v: Vec<(String, bool)> = l.screens.iter().map(|(k, _, _)| (k.clone(), away || saving || !l.saver.is_empty() || (o.pause_covered && l.covered.contains(k)))).collect();
        v.extend(l.saver.iter().map(|(i, _)| (format!("saver-{i}"), away)));
        v
    });
    host::pause(list);
}

/// The screen saver shows (its windows) or ended (none).
pub fn saver(windows: Vec<(usize, isize)>) {
    if !is_on() {
        return;
    }
    live(|l| l.saver = windows);
    refresh();
}

/// Windows asked everything to go (UI System Off, quit).
pub fn stop() {
    ON.store(false, Ordering::SeqCst);
    live(|l| {
        l.on = false;
        l.saver.clear();
        l.screens.clear();
    });
    host::show(vec![], |_| {});
    if lock::is_ours() {
        std::thread::spawn(|| {
            let _ = lock::restore();
        });
    }
}

/// Debug builds: what the live test checks.
#[cfg(debug_assertions)]
pub fn dev_state() -> Value {
    live(|l| json!({ "on": is_on(), "screens": l.screens.iter().map(|(k, a, _)| json!([k, a])).collect::<Vec<_>>(), "covered": l.covered, "problem": l.problem, "frames": host::frames() }))
}

/// Debug builds: bring a video of the test's in, or take it out again.
#[cfg(debug_assertions)]
pub fn dev_video(what: &str) {
    let what = what.to_string();
    std::thread::spawn(move || {
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        }
        let r = match what.strip_prefix("remove:") {
            Some(id) => library::remove(id).map(|_| "removed".to_string()),
            None => library::add(std::path::Path::new(&what), 0, 0, |_| {}).map(|v| v.id),
        };
        uis_restore::log::line("app", &format!("dev wall video {r:?}"));
    });
}

// ----------------------------------------------------------------- commands

fn only_settings(w: &tauri::WebviewWindow) -> Result<(), String> {
    if w.label() == "settings" { Ok(()) } else { Err("not Settings".into()) }
}

#[tauri::command]
pub async fn wallpaper_state(window: tauri::WebviewWindow) -> Result<Value, String> {
    only_settings(&window)?;
    let (problem, resting) = live(|l| (l.problem.clone(), !l.screens.is_empty() && l.screens.iter().all(|(k, _, _)| l.covered.contains(k))));
    let videos: Vec<Value> = library::list()
        .iter()
        .map(|v| {
            let mut j = json!(v);
            j["still"] = json!(library::thumbnail(&v.id));
            j
        })
        .collect();
    Ok(json!({ "on": is_on(), "videos": videos, "problem": problem.or(host::desktop().err().map(str::to_string)), "resting": resting, "lock": lock::is_ours(), "colours": scene::own_colours(), "kinds": library::KINDS }))
}

/// A still of one of our own backgrounds, as a data address.
#[tauri::command]
pub async fn wallpaper_preview(window: tauri::WebviewWindow, scene: String, colors: Vec<String>, light: bool) -> Result<String, String> {
    use base64::Engine;
    only_settings(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let look = scene::Look::new(&scene, &colors, light).ok_or("no such background")?;
        let png = scene::png(&look, 47.0, 384, 216)?;
        Ok(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png)))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Add a video: the file dropped on Settings, or one picked in Windows' own
/// dialog. `None`: nothing was picked.
#[tauri::command]
pub async fn wallpaper_add(window: tauri::WebviewWindow, app: tauri::AppHandle, path: Option<String>, height: u32, fps: u32) -> Result<Option<library::Video>, String> {
    only_settings(&window)?;
    let from = match path {
        Some(p) => std::path::PathBuf::from(p),
        None => {
            let kinds = library::KINDS.map(|k| format!("*.{k}")).join(";");
            match crate::uiprofile::pick_file(&app, "Choose a video", "Videos", &kinds).await? {
                Some(p) => p,
                None => return Ok(None),
            }
        }
    };
    tauri::async_runtime::spawn_blocking(move || {
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        }
        let last = std::cell::Cell::new(-1.0f64);
        library::add(&from, height, fps, |p| {
            if p - last.get() >= 0.01 {
                last.set(p);
                let _ = app.emit_to(tauri::EventTarget::webview_window("settings"), "wallpaper-progress", p);
            }
        })
        .map(Some)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn wallpaper_cancel(window: tauri::WebviewWindow) -> Result<(), String> {
    only_settings(&window)?;
    library::cancel();
    Ok(())
}

#[tauri::command]
pub async fn wallpaper_remove(window: tauri::WebviewWindow, app: tauri::AppHandle, id: String) -> Result<(), String> {
    only_settings(&window)?;
    let source = options(&app.state::<crate::config::Config>().get()).source;
    if source == format!("video:{id}") {
        return Err("It is in use. Choose another background first.".into());
    }
    library::remove(&id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT { left, top, right, bottom }
    }

    #[test]
    fn covered_means_covered_by_all_windows_together() {
        let screen = r(0, 0, 1920, 1032);
        assert_eq!(uncovered(&screen, &[]), 1.0);
        assert_eq!(uncovered(&screen, &[r(0, 0, 1920, 1032)]), 0.0);
        // Two snapped halves, a maximized window that sticks out, overlaps.
        assert_eq!(uncovered(&screen, &[r(0, 0, 960, 1032), r(960, 0, 1920, 1032)]), 0.0);
        assert_eq!(uncovered(&screen, &[r(-8, -8, 1928, 1040)]), 0.0);
        assert!((uncovered(&screen, &[r(0, 0, 960, 1032), r(500, 0, 960, 1032)]) - 0.5).abs() < 1e-9);
        // A window with gaps around it is not enough, a hairline is.
        assert!(uncovered(&screen, &[r(40, 40, 1880, 990)]) > ENOUGH);
        assert!(uncovered(&screen, &[r(0, 0, 1920, 1010)]) < ENOUGH);
        // On another monitor.
        assert_eq!(uncovered(&screen, &[r(1920, 0, 3840, 1080)]), 1.0);
    }

    #[test]
    fn options_have_safe_defaults_and_limits() {
        let o = options(&json!({}));
        assert_eq!((o.source.as_str(), o.fps, o.sound, o.saver, o.pause_covered, o.pause_battery), ("aurora", 30, false, false, true, true));
        let o = options(&json!({ "overrides": { "wallpaper": { "fps": 9000, "speed": 1e9, "source": "nope" }, "appearance": { "mode": "light" } } }));
        assert_eq!((o.fps, o.speed, o.light), (60, 4.0, true));
        assert!(source(&o).is_err());
        assert!(source(&Options { source: "video:../../x".into(), ..o }).is_err());
        assert!(detail("auto", 7680) < 0.25 && detail("full", 7680) == 1.0 && detail("auto", 1920) == 0.6);
    }
}
