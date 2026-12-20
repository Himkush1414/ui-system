//! Real actions: Start menu, lock, sleep, restart, shut down, sign out, and
//! Windows Settings pages. Nothing is simulated.

use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, HANDLE, LUID};
use windows::Win32::Security::{AdjustTokenPrivileges, LookupPrivilegeValueW, SE_PRIVILEGE_ENABLED, TOKEN_ADJUST_PRIVILEGES, TOKEN_PRIVILEGES, TOKEN_QUERY};
use windows::Win32::System::Power::SetSuspendState;
use windows::Win32::System::Shutdown::{ExitWindowsEx, LockWorkStation, EWX_LOGOFF, EWX_POWEROFF, EWX_REBOOT, EWX_SHUTDOWN, SHTDN_REASON_FLAG_PLANNED, SHTDN_REASON_MAJOR_OTHER};
use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
use windows::Win32::UI::Input::KeyboardAndMouse::*;

/// Press and release a key chord (modifiers first, released in reverse).
pub fn chord(keys: &[VIRTUAL_KEY]) {
    let mut inputs: Vec<INPUT> = Vec::new();
    let key = |vk: VIRTUAL_KEY, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) },
                ..Default::default()
            },
        },
    };
    for &k in keys {
        inputs.push(key(k, false));
    }
    for &k in keys.iter().rev() {
        inputs.push(key(k, true));
    }
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

/// A chord a moment from now (after a popup has given focus back).
fn later(keys: &[VIRTUAL_KEY]) {
    let keys = keys.to_vec();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(150));
        chord(&keys);
    });
}

fn enable_shutdown_privilege() -> Result<(), String> {
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token).map_err(|e| e.to_string())?;
        let mut luid = LUID::default();
        let name: Vec<u16> = "SeShutdownPrivilege\0".encode_utf16().collect();
        let r = LookupPrivilegeValueW(PCWSTR::null(), PCWSTR(name.as_ptr()), &mut luid);
        if let Err(e) = r {
            let _ = CloseHandle(token);
            return Err(e.to_string());
        }
        let mut tp = TOKEN_PRIVILEGES { PrivilegeCount: 1, ..Default::default() };
        tp.Privileges[0].Luid = luid;
        tp.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;
        let r = AdjustTokenPrivileges(token, false, Some(&tp), 0, None, None);
        let _ = CloseHandle(token);
        r.map_err(|e| e.to_string())
    }
}

pub(crate) fn open(target: &str) -> Result<(), String> {
    crate::apps::shell_open(target, None)
}

/// Show the desktop (Windows' own Win+D: press again to bring the windows back).
pub fn show_desktop() {
    use windows::Win32::UI::Input::KeyboardAndMouse::{VK_D, VK_LWIN};
    chord(&[VK_LWIN, VK_D]);
}

#[tauri::command]
pub async fn sys_action(name: String) -> Result<(), String> {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        VK_A, VK_B, VK_CONTROL, VK_H, VK_K, VK_L, VK_LWIN, VK_N, VK_OEM_PERIOD, VK_OEM_PLUS, VK_P, VK_R, VK_S, VK_SHIFT, VK_TAB, VK_V, VK_W,
    };
    let reason = SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_FLAG_PLANNED;
    match name.as_str() {
        "start" => chord(&[VK_LWIN]),
        "quick-settings" => chord(&[VK_LWIN, VK_A]),
        "notifications" => chord(&[VK_LWIN, VK_N]),
        "widgets" => chord(&[VK_LWIN, VK_W]),
        "task-view" => chord(&[VK_LWIN, VK_TAB]),
        "tray" => chord(&[VK_LWIN, VK_B]),
        "project" => chord(&[VK_LWIN, VK_P]),
        "lock" => unsafe { LockWorkStation().map_err(|e| e.to_string())? },
        "sleep" => {
            enable_shutdown_privilege()?;
            // (hibernate = false, force = false, wake events allowed)
            if unsafe { SetSuspendState(0, 0, 0) } == 0 {
                return Err("sleep was refused".into());
            }
        }
        "restart" => {
            enable_shutdown_privilege()?;
            unsafe { ExitWindowsEx(EWX_REBOOT, reason).map_err(|e| e.to_string())? }
        }
        "shutdown" => {
            enable_shutdown_privilege()?;
            unsafe { ExitWindowsEx(EWX_SHUTDOWN | EWX_POWEROFF, reason).map_err(|e| e.to_string())? }
        }
        "signout" => unsafe { ExitWindowsEx(EWX_LOGOFF, reason).map_err(|e| e.to_string())? },
        "about" => open("ms-settings:about")?,
        "settings" => open("ms-settings:")?,
        "task-manager" => open("taskmgr.exe")?,
        "recycle-bin" => open("shell:RecycleBinFolder")?,
        // Controls panel (top bar). Windows' own shortcuts and tools; the keys go
        // once the panel has closed, so the window the user was in gets them.
        "live-captions" => later(&[VK_LWIN, VK_CONTROL, VK_L]),
        "voice-typing" => later(&[VK_LWIN, VK_H]),
        "snip" => later(&[VK_LWIN, VK_SHIFT, VK_S]),
        "screen-record" => later(&[VK_LWIN, VK_SHIFT, VK_R]),
        "emoji" => later(&[VK_LWIN, VK_OEM_PERIOD]),
        "clipboard" => later(&[VK_LWIN, VK_V]),
        "cast" => later(&[VK_LWIN, VK_K]),
        "magnifier" => later(&[VK_LWIN, VK_OEM_PLUS]),
        "on-screen-keyboard" => open("osk.exe")?,
        "timer" => open("ms-clock:")?,
        other => return Err(format!("unknown action {other}")),
    }
    Ok(())
}

/// Open a Windows Settings page. Only `ms-settings:` URIs are accepted.
#[tauri::command]
pub fn sys_open_settings(page: String) -> Result<(), String> {
    if !page.starts_with("ms-settings:") || page.contains(char::is_whitespace) {
        return Err("not a settings page".into());
    }
    open(&page)
}
