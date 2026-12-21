//! Screen saver (queued item G): a large clock and date over the wallpaper on
//! every monitor, from a hot corner. Any input ends it: a key, a click or the
//! pointer moving. With "Require password" (default on) ending it locks Windows
//! with the real lock screen (LockWorkStation): UI System never shows a
//! password box of its own.
//!
//! It never keeps the PC awake: no SetThreadExecutionState, so Windows' own
//! screen-off, auto-lock and sleep timers run as usual underneath.
//!
//! Debug builds started with `--dev-dry-apply` (tests) never lock: they log it.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::WindowsAndMessaging::*;

use crate::{monitors, shell};

static ON: AtomicBool = AtomicBool::new(false);
static RUN: AtomicU64 = AtomicU64::new(0);
/// Input in the first moments is the hand still leaving the corner.
const GRACE: Duration = Duration::from_millis(700);
/// The pointer moving this far (physical px) ends it.
const MOVE_PX: i32 = 4;

fn window_for(app: &AppHandle, m: &monitors::Monitor) -> Option<WebviewWindow> {
    let label = format!("saver-{}", m.index);
    if let Some(w) = app.get_webview_window(&label) {
        return Some(w);
    }
    let url = WebviewUrl::App(format!("index.html?view=saver&monitor={}", m.index).into());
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

fn last_input() -> u32 {
    let mut i = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe {
        let _ = GetLastInputInfo(&mut i);
    }
    i.dwTime
}

fn cursor() -> POINT {
    let mut p = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut p);
    }
    p
}

/// Start the screen saver on every monitor.
pub fn open(app: &AppHandle, require_password: bool) {
    if ON.swap(true, Ordering::SeqCst) {
        return;
    }
    let run = RUN.fetch_add(1, Ordering::SeqCst) + 1;
    let mut first = true;
    let mut ours = Vec::new();
    for m in shell::wanted_monitors(app) {
        let Some(w) = window_for(app, &m) else { continue };
        if let Some(h) = shell::hwnd(&w) {
            ours.push((m.index, h.0 as isize));
            unsafe {
                let _ = SetWindowPos(h, Some(HWND_TOPMOST), m.x, m.y, m.width, m.height, SWP_SHOWWINDOW | if first { SET_WINDOW_POS_FLAGS(0) } else { SWP_NOACTIVATE });
                if first {
                    let _ = SetForegroundWindow(h);
                }
            }
        }
        first = false;
        let _ = w.emit_to(tauri::EventTarget::webview_window(w.label()), "saver-open", ());
    }
    // Its own background under the clock, if the live wallpaper is to be there.
    crate::wallpaper::saver(ours);
    uis_restore::log::line("app", &format!("screen saver: on (require password: {require_password})"));
    let app = app.clone();
    std::thread::spawn(move || {
        let t0 = Instant::now();
        let mut input0 = last_input();
        let mut p0 = cursor();
        loop {
            std::thread::sleep(Duration::from_millis(40));
            if RUN.load(Ordering::SeqCst) != run || !ON.load(Ordering::SeqCst) {
                return;
            }
            if t0.elapsed() < GRACE {
                input0 = last_input();
                p0 = cursor();
                continue;
            }
            let p = cursor();
            let moved = (p.x - p0.x).abs() > MOVE_PX || (p.y - p0.y).abs() > MOVE_PX;
            if moved || last_input() != input0 {
                close(&app, require_password);
                return;
            }
        }
    });
}

/// End it: lock first (so the desktop is never shown unlocked), then take the
/// clock away.
pub fn close(app: &AppHandle, lock: bool) {
    if !ON.swap(false, Ordering::SeqCst) {
        return;
    }
    if lock {
        if crate::safety::dry_apply() {
            uis_restore::log::line("app", "screen saver: off, would lock now (dry run: not locked)");
        } else {
            uis_restore::log::line("app", "screen saver: off, locking");
            if let Err(e) = unsafe { windows::Win32::System::Shutdown::LockWorkStation() } {
                uis_restore::log::line("app", &format!("screen saver: lock failed: {e}"));
            }
        }
    } else {
        uis_restore::log::line("app", "screen saver: off");
    }
    crate::wallpaper::saver(vec![]);
    for (label, w) in app.webview_windows() {
        if label.starts_with("saver-") {
            let _ = w.emit_to(tauri::EventTarget::webview_window(&label), "saver-close", ());
            if let Some(h) = shell::hwnd(&w) {
                unsafe {
                    let _ = ShowWindow(h, SW_HIDE);
                }
            }
        }
    }
}

/// Is it showing? (A saver page that has just loaded missed the open event.)
#[tauri::command]
pub fn saver_active() -> bool {
    ON.load(Ordering::SeqCst)
}

/// UI System turned off while it shows: just take it away (no lock).
pub fn forget() {
    ON.store(false, Ordering::SeqCst);
    crate::wallpaper::saver(vec![]);
}
