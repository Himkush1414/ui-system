//! Recovery when UI System did not get to restore Windows itself: a crash of
//! both processes, a hang, or power loss.
//!
//! * While changes are applied, a self-deleting `HKCU\...\RunOnce` value runs
//!   `ui-system-watchdog --recover-if-dirty` at the next logon. Windows deletes
//!   a RunOnce value before running it, and every successful restore deletes it
//!   too, so it exists only while UI System's changes are in effect.
//! * [`recover_if_dirty`] restores when the backup says "applied" but the app
//!   that applied it is gone. The app runs it at every start (even while Off),
//!   the watchdog at logon.

use std::path::Path;
use windows::Win32::Foundation::{CloseHandle, WAIT_OBJECT_0};
use windows::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_SZ,
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegGetValueW, RegOpenKeyExW, RegSetValueExW,
};
use windows::Win32::System::Threading::{
    OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
    QueryFullProcessImageNameW, WaitForSingleObject,
};
use windows::core::{PWSTR, w};

const RUNONCE: windows::core::PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce");
const VALUE: windows::core::PCWSTR = w!("UISystemRecovery");
/// Every command we write contains this; anything else is never touched.
const MARK: &str = "ui-system-watchdog";

/// The command line the RunOnce value holds.
pub fn command_for(watchdog: &Path) -> String {
    format!("\"{}\" --recover-if-dirty", watchdog.display())
}

/// Is `data` a RunOnce command UI System wrote (and so ours to delete)?
pub fn is_ours(data: &str) -> bool {
    data.to_ascii_lowercase().contains(MARK) && data.contains("--recover-if-dirty")
}

/// Arm the logon safety net (call right after marking changes applied).
///
/// In a Store package the registry we would write to is private, so Windows
/// would never read it. Nothing is lost: hiding the taskbar does not outlive a
/// sign-out, and the next start checks as well.
pub fn arm(watchdog: &Path) -> Result<(), String> {
    if crate::paths::package_family().is_some() {
        return Ok(());
    }
    let cmd = command_for(watchdog);
    unsafe {
        let mut key = HKEY::default();
        RegCreateKeyExW(HKEY_CURRENT_USER, RUNONCE, None, None, REG_OPTION_NON_VOLATILE, KEY_SET_VALUE, None, &mut key, None)
            .ok()
            .map_err(|e| e.to_string())?;
        let wide: Vec<u16> = cmd.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
        let r = RegSetValueExW(key, VALUE, None, REG_SZ, Some(bytes)).ok().map_err(|e| e.to_string());
        let _ = RegCloseKey(key);
        r
    }
}

fn current() -> Option<String> {
    unsafe {
        let mut key = HKEY::default();
        RegOpenKeyExW(HKEY_CURRENT_USER, RUNONCE, None, KEY_QUERY_VALUE, &mut key).ok().ok()?;
        let mut buf = vec![0u16; 1024];
        let mut len = (buf.len() * 2) as u32;
        let r = RegGetValueW(key, None, VALUE, RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut len));
        let _ = RegCloseKey(key);
        r.ok().ok()?;
        let n = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        Some(String::from_utf16_lossy(&buf[..n]))
    }
}

/// Is the logon safety net armed?
pub fn armed() -> bool {
    current().map(|d| is_ours(&d)).unwrap_or(false)
}

/// Disarm: delete the RunOnce value, only if it is one UI System wrote.
pub fn disarm() {
    if !armed() {
        return;
    }
    unsafe {
        let mut key = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, RUNONCE, None, KEY_SET_VALUE, &mut key).is_ok() {
            let _ = RegDeleteValueW(key, VALUE);
            let _ = RegCloseKey(key);
        }
    }
}

/// Is `pid` a running UI System app (not a reused PID of some other program)?
pub fn app_alive(pid: u32) -> bool {
    unsafe {
        let Ok(h) = OpenProcess(PROCESS_SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return false;
        };
        let running = WaitForSingleObject(h, 0) != WAIT_OBJECT_0;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let named = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok()
            && is_app_image(&String::from_utf16_lossy(&buf[..len as usize]));
        let _ = CloseHandle(h);
        running && named
    }
}

/// `...\ui-system.exe` (any folder), case-insensitive.
pub fn is_app_image(path: &str) -> bool {
    path.rsplit(['\\', '/']).next().map(|f| f.eq_ignore_ascii_case("ui-system.exe")).unwrap_or(false)
}

/// If UI System's changes are applied but the app that applied them is gone,
/// restore Windows now. Returns the report when it restored.
pub fn recover_if_dirty(reason: &str) -> Option<crate::RestoreReport> {
    let b = crate::backup::load();
    if !b.applied {
        // Clean. A stale safety net (for example after a manual edit) goes too.
        disarm();
        return None;
    }
    if b.app_pid.map(app_alive).unwrap_or(false) {
        return None; // the app is running; it owns the state
    }
    crate::log::line("restore", &format!("{reason}: changes applied but the app is gone -> restoring"));
    Some(crate::restore_all(reason))
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_our_runonce_command_counts_as_ours() {
        let cmd = command_for(Path::new(r"C:\Apps\UISystem\ui-system-watchdog.exe"));
        assert!(is_ours(&cmd));
        assert!(!is_ours(r#""C:\Program Files\Other\setup.exe" /cleanup"#));
        assert!(!is_ours(r#""C:\x\ui-system-watchdog.exe" --restore"#));
    }

    #[test]
    fn app_image_name_is_exact() {
        assert!(is_app_image(r"E:\build\debug\ui-system.exe"));
        assert!(is_app_image(r"C:\X\UI-SYSTEM.EXE"));
        assert!(!is_app_image(r"C:\X\ui-system-watchdog.exe"));
        assert!(!is_app_image(r"C:\X\notepad.exe"));
    }
}
