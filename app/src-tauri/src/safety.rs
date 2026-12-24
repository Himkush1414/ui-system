//! The safety controller: the only code that hides the Windows taskbar.
//!
//! Rules (docs/DECISIONS.md D-050..D-053):
//! * Nothing is changed until the watchdog is running and has said it is ready.
//!   No watchdog, no hiding.
//! * Every setting is backed up (once, the original) before it is changed.
//!   Hiding changes nothing persistent: the taskbar window is hidden and its
//!   space released for this session only (`SPI_SETWORKAREA`, not saved).
//! * If the watchdog dies, the taskbar comes back at once, then a new watchdog
//!   is started and only after it is ready is the taskbar hidden again.
//! * Ctrl+Alt+Shift+R (owned by the watchdog) signals `App.Quit`; the app then
//!   exits cleanly and restores. The watchdog restores anyway and leaves a
//!   `suspended` marker so UI System stays paused until the user resumes it.
//! * A clean exit restores everything.
//! * The On/Off switch in Settings: Off restores Windows exactly as it was and
//!   closes every overlay; the choice is kept in the `suspended` marker, so it
//!   survives restarts (an autostart while Off exits at once). On brings back
//!   the last UI pack and settings, which never leave config.json.

use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use uis_restore::{backup, log, paths, restore_all, taskbar};
use windows::core::w;
use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{CreateEventW, OpenProcess, ResetEvent, WaitForMultipleObjects, WaitForSingleObject, INFINITE, PROCESS_SYNCHRONIZE};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

static APPLIED: AtomicBool = AtomicBool::new(false);
static WATCHDOG_READY: AtomicBool = AtomicBool::new(false);
static WANT_HIDE: AtomicBool = AtomicBool::new(false);
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SafetyState {
    pub watchdog: bool,
    pub applied: bool,
    pub suspended: bool,
    pub taskbar_visible: bool,
    pub backup: Option<bool>,
    /// Why UI is Off: "off" (the switch), "hotkey", "hung", "crashed", "starts".
    pub off_reason: Option<String>,
}

pub fn suspended_marker() -> std::path::PathBuf {
    paths::config_dir().join("suspended")
}

pub fn is_suspended() -> bool {
    suspended_marker().exists()
}

pub fn state() -> SafetyState {
    SafetyState {
        watchdog: WATCHDOG_READY.load(Ordering::SeqCst),
        applied: APPLIED.load(Ordering::SeqCst),
        suspended: is_suspended(),
        taskbar_visible: taskbar::is_visible(),
        backup: backup::load().original_autohide(),
        off_reason: std::fs::read_to_string(suspended_marker()).ok().map(|s| s.trim().to_string()),
    }
}

fn notify() {
    if let Some(app) = crate::hub::app() {
        let _ = app.emit("safety-changed", state());
    }
}

/// Debug builds only, `--dev-dry-apply` at launch: every safety step runs
/// (backup marked applied, logon safety net armed, watchdog supervising) but
/// the taskbar is never touched, so the exit paths can be tested while
/// Windows stays exactly as it is. Hot corners then only log their action.
pub(crate) fn dry_apply() -> bool {
    cfg!(debug_assertions) && std::env::args().any(|a| a == "--dev-dry-apply")
}

/// Hide the taskbar (backing up first). Only with a ready watchdog.
fn apply() {
    let _g = LOCK.lock().unwrap();
    if APPLIED.load(Ordering::SeqCst) || !WATCHDOG_READY.load(Ordering::SeqCst) || is_suspended() || !WANT_HIDE.load(Ordering::SeqCst) {
        return;
    }
    let pid = std::process::id();
    // The logon safety net runs the watchdog: without it nothing is applied.
    let Some(watchdog) = watchdog_exe() else {
        log::line("app", "watchdog missing: not hiding the taskbar");
        return;
    };
    if let Err(e) = uis_restore::mark_applied(pid, &watchdog) {
        log::line("app", &format!("backup failed, not hiding the taskbar: {e}"));
        return;
    }
    if dry_apply() {
        APPLIED.store(true, Ordering::SeqCst);
        log::line("app", "applied (dry run: the taskbar is not touched)");
        drop(_g);
        notify();
        return;
    }
    // Hide the taskbar, then give its space to windows. Both are runtime only:
    // the persistent auto-hide setting is never changed.
    // Keep-hidden goes first, so a recompute by Explorer during the release
    // is already caught and released again.
    crate::hub::keep_taskbar_hidden(true);
    taskbar::hide_all();
    let n = taskbar::release_work_areas();
    APPLIED.store(true, Ordering::SeqCst);
    log::line("app", &format!("applied: taskbar hidden, space released on {n} monitor(s)"));
    drop(_g);
    notify();
}

/// Put the taskbar back exactly as it was.
pub fn unapply(reason: &str) {
    let _g = LOCK.lock().unwrap();
    crate::hub::keep_taskbar_hidden(false);
    let was = APPLIED.swap(false, Ordering::SeqCst);
    // Restore even if we think nothing was applied: the backup file decides.
    let r = restore_all(reason);
    if was || !r.errors.is_empty() {
        log::line("app", &format!("restored ({reason}): {:?}", r.errors));
    }
    drop(_g);
    notify();
}

/// Follow the modules: only the Dock with "Replace the Windows taskbar" hides it.
/// Off means Off, however the marker came to be there: the dock goes then, and
/// the taskbar must not stay hidden without it.
pub fn sync(app: &AppHandle) {
    let cfg = app.state::<crate::config::Config>();
    let want = cfg.plan().hide_taskbar && !is_suspended();
    WANT_HIDE.store(want, Ordering::SeqCst);
    if want {
        apply();
    } else if APPLIED.load(Ordering::SeqCst) {
        unapply("dock or its taskbar option turned off");
    }
}

fn watchdog_exe() -> Option<std::path::PathBuf> {
    let p = std::env::current_exe().ok()?.parent()?.join("ui-system-watchdog.exe");
    p.is_file().then_some(p)
}

pub fn start(app: AppHandle) {
    std::thread::Builder::new()
        .name("uis-safety".into())
        .spawn(move || supervise_watchdog(app))
        .expect("safety thread");
}

fn supervise_watchdog(app: AppHandle) {
    unsafe {
        let ready = match CreateEventW(None, true, false, w!("Local\\UISystem.Watchdog.Ready")) {
            Ok(h) => h,
            Err(e) => return log::line("app", &format!("ready event: {e}")),
        };
        let quit = match CreateEventW(None, true, false, w!("Local\\UISystem.App.Quit")) {
            Ok(h) => h,
            Err(e) => return log::line("app", &format!("quit event: {e}")),
        };
        let _ = ResetEvent(quit);
        let mut restarts: Vec<Instant> = Vec::new();

        loop {
            let Some(exe) = watchdog_exe() else {
                log::line("app", "watchdog missing: the taskbar stays visible");
                notify();
                return;
            };
            restarts.retain(|t| t.elapsed() < Duration::from_secs(60));
            if restarts.len() >= 5 {
                log::line("app", "watchdog keeps dying: giving up, the taskbar stays visible");
                return;
            }
            restarts.push(Instant::now());

            let _ = ResetEvent(ready);
            let mut cmd = std::process::Command::new(&exe);
            cmd.arg("--parent").arg(std::process::id().to_string()).creation_flags(CREATE_NO_WINDOW);
            if dry_apply() {
                // So a restart after a crash in a test stays dry as well.
                cmd.arg("--dry");
            }
            let child = match cmd.spawn()
            {
                Ok(c) => c,
                Err(e) => {
                    log::line("app", &format!("cannot start watchdog: {e}"));
                    std::thread::sleep(Duration::from_secs(5));
                    continue;
                }
            };
            let Ok(child_h) = OpenProcess(PROCESS_SYNCHRONIZE, false, child.id()) else {
                log::line("app", "cannot open watchdog process");
                std::thread::sleep(Duration::from_secs(5));
                continue;
            };

            if WaitForSingleObject(ready, 5000) != WAIT_OBJECT_0 {
                log::line("app", "watchdog did not become ready in 5 s");
                let _ = CloseHandle(child_h);
                std::thread::sleep(Duration::from_secs(2));
                continue;
            }
            WATCHDOG_READY.store(true, Ordering::SeqCst);
            log::line("app", &format!("watchdog {} ready", child.id()));
            sync(&app);
            notify();

            let handles: [HANDLE; 2] = [child_h, quit];
            let r = WaitForMultipleObjects(&handles, false, INFINITE);
            let _ = CloseHandle(child_h);
            WATCHDOG_READY.store(false, Ordering::SeqCst);

            if r.0 == WAIT_OBJECT_0.0 + 1 {
                // Ctrl+Alt+Shift+R: restore and quit.
                log::line("app", "restore hotkey: quitting");
                unapply("restore hotkey");
                app.exit(0);
                return;
            }
            // Watchdog gone: never stay hidden without a supervisor.
            log::line("app", "watchdog exited: restoring the taskbar, restarting watchdog");
            unapply("watchdog exited");
        }
    }
}

pub fn is_on() -> bool {
    !is_suspended()
}

/// Off: write the marker first (so a crash mid-way still ends Off), put every
/// Windows setting back from the backup, release the reserved screen edges and
/// close every overlay window. User files and apps are never touched.
pub fn turn_off(app: &AppHandle, reason: &str) {
    let _ = paths::write_atomic(&suspended_marker(), b"off");
    crate::starts::well();
    unapply(reason);
    crate::modules::all_off(app);
    crate::shell::close_all(app);
    crate::appbar::clear_all();
    log::line("app", &format!("switched off ({reason})"));
    notify();
}

/// On: the last UI pack and settings come back (they stay in config.json).
/// Then "Keep UI System on?": no answer within 15 s turns it Off again.
pub fn turn_on(app: &AppHandle) {
    let _ = std::fs::remove_file(suspended_marker());
    crate::starts::afresh();
    // Before any window is made: they read it when they start.
    tauri::Manager::state::<crate::config::Config>(app).show_all();
    crate::modules::apply(app);
    log::line("app", "switched on");
    notify();
    crate::confirm::ask_to_keep(app, "switched on");
}

/// The big switch in Settings.
#[tauri::command]
pub async fn uis_set_enabled(app: AppHandle, on: bool) -> SafetyState {
    // Shell windows are created and destroyed on the main thread.
    let a = app.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    let _ = app.run_on_main_thread(move || {
        if on { turn_on(&a) } else { turn_off(&a, "switched off in Settings") }
        let _ = tx.send(());
    });
    let _ = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(10))).await;
    state()
}

#[tauri::command]
pub fn safety_state() -> SafetyState {
    state()
}

/// Sign-out, shutdown or restart (WM_ENDSESSION, on the hub thread): give
/// Windows back at once, without waiting for Explorer to settle; the process
/// may be ended right after. No lock: the main thread may be busy, and the
/// backup file has its own cross-process lock. The watchdog does the same, and
/// the logon safety net stays armed unless the restore fully succeeded.
pub fn end_session() {
    crate::starts::well();
    crate::hub::keep_taskbar_hidden(false);
    let was = APPLIED.swap(false, Ordering::SeqCst);
    if was || backup::load().applied {
        let r = uis_restore::restore_all_quick("sign-out or shutdown (app)");
        log::line("app", &format!("session ending: restored ok={} {:?}", r.ok(), r.errors));
    } else {
        log::line("app", "session ending: nothing applied");
    }
}

/// Process exit: restore synchronously.
pub fn shutdown() {
    crate::starts::well();
    // What was copied in the last seconds is saved, if it is to be kept.
    crate::clip::stop();
    crate::appbar::remove_all_now();
    if APPLIED.load(Ordering::SeqCst) || backup::load().applied {
        unapply("app exit");
    }
}
