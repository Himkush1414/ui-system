//! ui-system-watchdog: the safety net.
//!
//! Modes:
//!   --parent <pid>      supervise the app (started by the app itself)
//!   --restore           restore Windows now (uninstaller, Settings fallback)
//!   --recover-if-dirty  at logon: restore if UI System's changes are applied
//!                       but the app is not running (e.g. after a power loss)
//!   --status            print the current state as JSON
//!
//! In supervise mode the watchdog:
//!   * waits on the app's process handle (no polling). If the app exits while
//!     its changes are applied (a crash or a kill), it restores Windows;
//!   * owns the Ctrl+Alt+Shift+R hotkey: it asks the app to quit, terminates it if
//!     it hangs, restores Windows, and leaves UI System paused until it is resumed.

#![windows_subsystem = "windows"]

use std::time::Duration;
use uis_restore::{backup, log, paths, restore_all, taskbar};
use windows::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, HWND, LPARAM, LRESULT, WAIT_OBJECT_0, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::{
    CreateEventW, CreateMutexW, OpenProcess, SetEvent, TerminateProcess, WaitForSingleObject,
    PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, MsgWaitForMultipleObjects, PeekMessageW,
    RegisterClassW, TranslateMessage, HWND_MESSAGE, MSG, PM_REMOVE, QS_ALLINPUT, WINDOW_EX_STYLE,
    WM_HOTKEY, WM_QUIT, WNDCLASSW, WS_OVERLAPPED,
};
use windows::core::{w, PCWSTR};

const HOTKEY_ID: i32 = 0x5552; // "UR"
const READY_EVENT: PCWSTR = w!("Local\\UISystem.Watchdog.Ready");
const APP_QUIT_EVENT: PCWSTR = w!("Local\\UISystem.App.Quit");
const SINGLE_INSTANCE: PCWSTR = w!("Local\\UISystem.Watchdog.Instance");

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let code = match args.get(1).map(String::as_str) {
        Some("--parent") => match args.get(2).and_then(|s| s.parse::<u32>().ok()) {
            Some(pid) => supervise(pid),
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
    let b = backup::load();
    let s = serde_json::json!({
        "applied": b.applied,
        "app_pid": b.app_pid,
        "taskbar_visible": taskbar::is_visible(),
        "taskbar_autohide": taskbar::autohide(),
        "autohide_backup": b.taskbar.as_ref().map(|t| t.autohide),
        "suspended": paths::config_dir().join("suspended").exists(),
    });
    println!("{s}");
}

fn process_alive(pid: u32) -> bool {
    unsafe {
        match OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
            Ok(h) => {
                let alive = WaitForSingleObject(h, 0) != WAIT_OBJECT_0;
                let _ = CloseHandle(h);
                alive
            }
            Err(_) => false,
        }
    }
}

fn recover_if_dirty() -> i32 {
    let b = backup::load();
    if !b.applied {
        return 0;
    }
    if let Some(pid) = b.app_pid {
        if process_alive(pid) {
            return 0; // the app is running; it owns the state
        }
    }
    log::line("watchdog", "logon check: changes applied but app not running -> restoring");
    let r = restore_all("logon recovery (app not running)");
    write_report(&r);
    if r.ok() { 0 } else { 1 }
}

unsafe extern "system" fn wndproc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    unsafe { DefWindowProcW(h, m, w, l) }
}

fn message_window() -> Option<HWND> {
    unsafe {
        let hinst = GetModuleHandleW(None).ok()?;
        let class = w!("UISystemWatchdogMsg");
        let wc = WNDCLASSW { lpfnWndProc: Some(wndproc), hInstance: hinst.into(), lpszClassName: class, ..Default::default() };
        RegisterClassW(&wc);
        CreateWindowExW(WINDOW_EX_STYLE(0), class, w!(""), WS_OVERLAPPED, 0, 0, 0, 0, Some(HWND_MESSAGE), None, Some(hinst.into()), None).ok()
    }
}

fn supervise(pid: u32) -> i32 {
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

        loop {
            let handles = [parent];
            let r = MsgWaitForMultipleObjects(Some(&handles), false, u32::MAX, QS_ALLINPUT);
            if r == WAIT_OBJECT_0 {
                // The app exited. If its changes are still applied, it did not shut
                // down cleanly: restore.
                let b = backup::load();
                if b.applied {
                    log::line("watchdog", "app exited while changes were applied -> restoring");
                    let rep = restore_all("app crashed or was killed");
                    write_report(&rep);
                } else {
                    log::line("watchdog", "app exited cleanly");
                }
                let _ = CloseHandle(parent);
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
