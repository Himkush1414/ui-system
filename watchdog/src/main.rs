//! ui-system-watchdog: the safety net.
//!
//! Modes:
//!   --parent <pid> [--dry]  supervise the app (started by the app itself;
//!                       --dry when the app only pretends to apply, in tests)
//!   --restore           restore Windows now (uninstaller, Settings fallback)
//!   --recover-if-dirty  at logon: restore if UI System's changes are applied
//!                       but the app is not running (e.g. after a power loss)
//!   --status            print the current state as JSON
//!
//! In supervise mode the watchdog:
//!   * waits on the app's process handle. If the app exits while its changes
//!     are applied (a crash or a kill), it restores Windows;
//!   * reads the app's heartbeat every second. The app only writes it while its
//!     pages answer (pulse.rs). Alive but silent for more than 5 s while UI is
//!     On: it ends the app, restores Windows and leaves UI System Off. More
//!     patient while the app starts and right after the PC wakes up;
//!   * if the app ends unexpectedly (a non-zero exit while UI is On), starts it
//!     again once; a second unexpected end within 10 minutes leaves UI Off
//!     (marker "crashed"), so it can never loop (uis_restore::crashes);
//!   * restores at sign-out, shutdown and restart (WM_ENDSESSION);
//!   * owns the Ctrl+Alt+Shift+R hotkey: it asks the app to quit, terminates it if
//!     it hangs, restores Windows, and leaves UI System paused until it is resumed.

#![windows_subsystem = "windows"]

use std::time::Duration;
use uis_restore::{backup, log, paths, recovery, restore_all, restore_all_quick, taskbar};
use windows::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, HWND, LPARAM, LRESULT, WAIT_OBJECT_0, WAIT_TIMEOUT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::{
    CreateEventW, CreateMutexW, GetExitCodeProcess, OpenProcess, QueryFullProcessImageNameW, SetEvent, TerminateProcess,
    WaitForSingleObject, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, MsgWaitForMultipleObjects, PeekMessageW,
    RegisterClassW, TranslateMessage, MSG, PM_REMOVE, QS_ALLINPUT, WM_ENDSESSION, WM_HOTKEY, WM_POWERBROADCAST, PBT_APMRESUMEAUTOMATIC,
    WM_QUERYENDSESSION, WM_QUIT, WNDCLASSW, WS_EX_TOOLWINDOW, WS_POPUP,
};
use windows::core::{w, PCWSTR, PWSTR};

const HOTKEY_ID: i32 = 0x5552; // "UR"
const READY_EVENT: PCWSTR = w!("Local\\UISystem.Watchdog.Ready");
const APP_QUIT_EVENT: PCWSTR = w!("Local\\UISystem.App.Quit");
const SINGLE_INSTANCE: PCWSTR = w!("Local\\UISystem.Watchdog.Instance");
/// Heartbeat checks every second; this many unchanged checks in a row = hung.
/// The app beats every 2 s, so this is 5 to 7 s without an answer.
const HEARTBEAT_EVERY_MS: u32 = 1000;
const HUNG_AFTER_CHECKS: u32 = 7;
/// While its first page is still loading, and after the PC slept.
const PATIENT_CHECKS: u32 = 25;
/// The PC woke up (set by the window, read by the loop).
static WOKE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let code = match args.get(1).map(String::as_str) {
        Some("--parent") => match args.get(2).and_then(|s| s.parse::<u32>().ok()) {
            Some(pid) => supervise(pid, args.iter().any(|a| a == "--dry")),
            None => 2,
        },
        Some("--restore") => {
            let r = restore_all("manual (--restore)");
            write_report(&r);
            if r.ok() { 0 } else { 1 }
        }
        Some("--recover-if-dirty") => recover_if_dirty(),
        Some("--status") => {
            print_status();
            0
        }
        _ => 2,
    };
    std::process::exit(code);
}

fn write_report(r: &uis_restore::RestoreReport) {
    let json = serde_json::to_string_pretty(r).unwrap_or_default();
    let _ = paths::write_atomic(&paths::log_dir().join("last-restore.json"), json.as_bytes());
    println!("{json}");
}

fn print_status() {
    let mut b = backup::load();
    let s = serde_json::json!({
        "applied": b.applied,
        "app_pid": b.app_pid,
        "taskbar_visible": taskbar::is_visible(),
        "taskbar_autohide": taskbar::autohide(),
        "autohide_backup": b.original_autohide(),
        "recovery_armed": recovery::armed(),
        "suspended": paths::config_dir().join("suspended").exists(),
    });
    println!("{s}");
}

fn recover_if_dirty() -> i32 {
    match recovery::recover_if_dirty("logon recovery (app not running)") {
        Some(r) => {
            write_report(&r);
            if r.ok() { 0 } else { 1 }
        }
        None => 0,
    }
}

unsafe extern "system" fn wndproc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match m {
        WM_QUERYENDSESSION => LRESULT(1),
        WM_POWERBROADCAST => {
            if w.0 as u32 == PBT_APMRESUMEAUTOMATIC {
                WOKE.store(true, std::sync::atomic::Ordering::SeqCst);
            }
            LRESULT(1)
        }
        WM_ENDSESSION if w.0 != 0 => {
            // Sign-out, shutdown or restart: put Windows back before we are ended.
            if backup::load().applied {
                log::line("watchdog", "session ending -> restoring");
                write_report(&restore_all_quick("sign-out or shutdown (watchdog)"));
            }
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(h, m, w, l) },
    }
}

fn message_window() -> Option<HWND> {
    unsafe {
        let hinst = GetModuleHandleW(None).ok()?;
        let class = w!("UISystemWatchdogMsg");
        let wc = WNDCLASSW { lpfnWndProc: Some(wndproc), hInstance: hinst.into(), lpszClassName: class, ..Default::default() };
        RegisterClassW(&wc);
        // A hidden top-level window (never shown), not a message-only one:
        // WM_QUERYENDSESSION / WM_ENDSESSION only reach top-level windows.
        CreateWindowExW(WS_EX_TOOLWINDOW, class, w!("UI System Watchdog"), WS_POPUP, 0, 0, 0, 0, None, None, Some(hinst.into()), None).ok()
    }
}

fn supervise(pid: u32, dry: bool) -> i32 {
    unsafe {
        // One watchdog per session.
        let _instance = CreateMutexW(None, true, SINGLE_INSTANCE);
        if GetLastError() == ERROR_ALREADY_EXISTS {
            log::line("watchdog", "another watchdog is already running; exiting");
            signal_ready();
            return 0;
        }

        let parent = match OpenProcess(PROCESS_SYNCHRONIZE | PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            Ok(h) => h,
            Err(e) => {
                log::line("watchdog", &format!("cannot open app process {pid}: {e}; running recovery check"));
                return recover_if_dirty();
            }
        };

        // The app's own file, to start it again after a crash.
        let app_exe = {
            let mut buf = [0u16; 1024];
            let mut len = buf.len() as u32;
            QueryFullProcessImageNameW(parent, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len)
                .ok()
                .map(|_| std::path::PathBuf::from(String::from_utf16_lossy(&buf[..len as usize])))
        };

        let hwnd = message_window();
        let hotkey_ok = hwnd
            .map(|h| RegisterHotKey(Some(h), HOTKEY_ID, MOD_CONTROL | MOD_ALT | MOD_SHIFT | MOD_NOREPEAT, 'R' as u32).is_ok())
            .unwrap_or(false);
        log::line("watchdog", &format!("supervising pid {pid}; restore hotkey registered: {hotkey_ok}"));
        let _ = paths::write_atomic(
            &paths::local_dir().join("watchdog.json"),
            serde_json::json!({ "pid": std::process::id(), "app_pid": pid, "hotkey": hotkey_ok }).to_string().as_bytes(),
        );
        signal_ready();

        let mut beat = Heartbeat::default();
        loop {
            let handles = [parent];
            let r = MsgWaitForMultipleObjects(Some(&handles), false, HEARTBEAT_EVERY_MS, QS_ALLINPUT);
            if r == WAIT_TIMEOUT {
                if WOKE.swap(false, std::sync::atomic::Ordering::SeqCst) {
                    beat.woke();
                }
                // Off, with nothing changed: a stuck Settings window harms nobody.
                if beat.check() && (backup::load().applied || !paths::config_dir().join("suspended").exists()) {
                    hung_restore(parent);
                    let _ = CloseHandle(parent);
                    return 0;
                }
                continue;
            }
            if r == WAIT_OBJECT_0 {
                // The app exited. If its changes are still applied, it did not shut
                // down cleanly: restore.
                let b = backup::load();
                if b.applied {
                    log::line("watchdog", "app exited while changes were applied -> restoring");
                    let rep = restore_all("app crashed or was killed");
                    write_report(&rep);
                }
                let mut code = 0u32;
                let _ = GetExitCodeProcess(parent, &mut code);
                let _ = CloseHandle(parent);
                if code == 0 {
                    log::line("watchdog", "app exited cleanly");
                } else if paths::config_dir().join("suspended").exists() {
                    log::line("watchdog", &format!("app ended (code {code:#x}) while UI is Off: nothing to restart"));
                } else {
                    after_crash(code, app_exe.as_deref(), dry);
                }
                return 0;
            }
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                if msg.message == WM_QUIT {
                    return 0;
                }
                if msg.message == WM_HOTKEY && msg.wParam.0 as i32 == HOTKEY_ID {
                    emergency_restore(parent);
                    let _ = CloseHandle(parent);
                    return 0;
                }
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
}

/// UI ended unexpectedly while On: start it again once, or (a second time
/// within 10 minutes) leave it Off. In a dry test run nothing is recorded or
/// started unless the test asks (UIS_TEST_CRASH_RESTART=1), and a started
/// app is dry too, so tests never touch the taskbar.
fn after_crash(code: u32, app_exe: Option<&std::path::Path>, dry: bool) {
    log::line("watchdog", &format!("app ended unexpectedly (code {code:#x})"));
    if dry && std::env::var("UIS_TEST_CRASH_RESTART").as_deref() != Ok("1") {
        log::line("watchdog", "dry run: not restarting");
        return;
    }
    match uis_restore::crashes::record() {
        uis_restore::crashes::After::StayOff => {
            let _ = paths::write_atomic(&paths::config_dir().join("suspended"), b"crashed");
            log::line("watchdog", "second unexpected end within 10 minutes: UI stays Off");
        }
        uis_restore::crashes::After::Restart => {
            let Some(exe) = app_exe else {
                return log::line("watchdog", "app file unknown: not restarting");
            };
            let mut cmd = std::process::Command::new(exe);
            cmd.arg("--autostart").arg("--after-crash");
            if dry {
                cmd.arg("--dev-dry-apply");
            }
            match cmd.spawn() {
                Ok(c) => log::line("watchdog", &format!("restarted UI after a crash (pid {})", c.id())),
                Err(e) => log::line("watchdog", &format!("could not restart UI: {e}")),
            }
        }
    }
}

/// Counts heartbeat checks in a row where the app's heartbeat did not change.
/// Counting the watchdog's own wake-ups (not wall-clock time) means a sleep or
/// hibernation of the whole PC never looks like a hang. Before the first
/// heartbeat arrives (app still starting) nothing counts.
#[derive(Default)]
struct Heartbeat {
    last: Option<String>,
    stale: u32,
    /// Checks left in which it is patient.
    calm: u32,
}

impl Heartbeat {
    /// True: it hangs.
    fn check(&mut self) -> bool {
        let now = std::fs::read_to_string(paths::heartbeat_file()).ok();
        self.observe(now) >= self.limit()
    }

    fn limit(&self) -> u32 {
        let starting = self.last.as_deref().is_some_and(|l| l.ends_with(" cold"));
        if starting || self.calm > 0 { PATIENT_CHECKS } else { HUNG_AFTER_CHECKS }
    }

    fn woke(&mut self) {
        self.stale = 0;
        self.calm = PATIENT_CHECKS;
    }

    fn observe(&mut self, now: Option<String>) -> u32 {
        self.calm = self.calm.saturating_sub(1);
        match (&self.last, now) {
            (_, None) => {}
            (Some(prev), Some(cur)) if *prev == cur => self.stale += 1,
            (_, Some(cur)) => {
                self.last = Some(cur);
                self.stale = 0;
            }
        }
        if self.last.is_none() { 0 } else { self.stale }
    }
}

/// The app is alive but has stopped responding while the taskbar is hidden:
/// end it, give Windows back and leave UI System Off until it is turned on.
fn hung_restore(parent: HANDLE) {
    log::line("watchdog", "the app stopped answering for more than 5 s -> ending it, everything Off, Windows restored");
    let _ = paths::write_atomic(&paths::config_dir().join("suspended"), b"hung");
    unsafe {
        let _ = TerminateProcess(parent, 0xDEAD);
        let _ = WaitForSingleObject(parent, 2000);
    }
    write_report(&restore_all("app hung (heartbeat stalled)"));
}

/// Ctrl+Alt+Shift+R: pause UI System and give Windows back, even if the app hangs.
fn emergency_restore(parent: HANDLE) {
    log::line("watchdog", "Ctrl+Alt+Shift+R pressed -> emergency restore");
    // Leave UI System paused, so it does not re-apply itself at the next start.
    let _ = paths::write_atomic(&paths::config_dir().join("suspended"), b"hotkey");
    unsafe {
        if let Ok(ev) = CreateEventW(None, true, false, APP_QUIT_EVENT) {
            let _ = SetEvent(ev);
            let _ = CloseHandle(ev);
        }
        if WaitForSingleObject(parent, 3000) != WAIT_OBJECT_0 {
            log::line("watchdog", "app did not quit within 3 s -> terminating it");
            let _ = TerminateProcess(parent, 0xDEAD);
            let _ = WaitForSingleObject(parent, 2000);
        }
    }
    std::thread::sleep(Duration::from_millis(50));
    let rep = restore_all("Ctrl+Alt+Shift+R");
    write_report(&rep);
}

fn signal_ready() {
    unsafe {
        if let Ok(ev) = CreateEventW(None, true, false, READY_EVENT) {
            let _ = SetEvent(ev);
            // Intentionally leaked: the event must stay alive while we run.
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn heartbeat_counts_only_unchanged_beats() {
        let mut h = Heartbeat::default();
        assert_eq!(h.observe(None), 0, "no heartbeat yet: still starting");
        assert_eq!(h.observe(None), 0);
        assert_eq!(h.observe(Some("1 1".into())), 0);
        assert_eq!(h.observe(Some("1 2".into())), 0);
        for i in 1..=HUNG_AFTER_CHECKS {
            assert_eq!(h.observe(Some("1 2".into())), i);
        }
        assert!(h.stale >= h.limit(), "hung");
        assert_eq!(h.observe(Some("1 3".into())), 0, "a new beat resets the count");
    }

    #[test]
    fn it_is_patient_while_starting_and_after_sleep() {
        let run = |h: &mut Heartbeat, text: &str| (1..60).find(|_| h.observe(Some(text.into())) >= h.limit()).unwrap_or(0);
        let mut h = Heartbeat::default();
        h.observe(Some("1 1 cold".into()));
        assert_eq!(run(&mut h, "1 1 cold"), PATIENT_CHECKS);
        assert_eq!(h.observe(Some("1 2".into())), 0);
        assert_eq!(run(&mut h, "1 2"), HUNG_AFTER_CHECKS);
        // Stale for a while, then the PC slept and woke: a new, longer count.
        h.observe(Some("1 3".into()));
        for _ in 0..4 {
            h.observe(Some("1 3".into()));
        }
        h.woke();
        let n = run(&mut h, "1 3");
        assert!(n > 2 * HUNG_AFTER_CHECKS && n <= PATIENT_CHECKS, "{n}");
    }
}
