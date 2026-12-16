//! The Windows taskbar: find, hide, show, and read or set auto-hide.
//!
//! Hiding uses `ShowWindow(SW_HIDE)`, which Explorer forgets on restart or
//! reboot, so the taskbar always comes back on its own in the worst case. The
//! auto-hide setting persists, which is why it is backed up before it changes.

use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::UI::Shell::{
    ABM_GETSTATE, ABM_SETSTATE, ABS_ALWAYSONTOP, ABS_AUTOHIDE, APPBARDATA, SHAppBarMessage,
};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, FindWindowW, IsWindowVisible, SW_HIDE, SW_SHOWNA, ShowWindow,
};
use windows::core::w;

/// Primary (`Shell_TrayWnd`) and secondary-monitor (`Shell_SecondaryTrayWnd`)
/// taskbar windows.
pub fn windows() -> Vec<HWND> {
    let mut v = Vec::new();
    unsafe {
        if let Ok(h) = FindWindowW(w!("Shell_TrayWnd"), None) {
            if !h.is_invalid() {
                v.push(h);
            }
        }
        let mut after: Option<HWND> = None;
        while let Ok(h) = FindWindowExW(None, after, w!("Shell_SecondaryTrayWnd"), None) {
            if h.is_invalid() {
                break;
            }
            v.push(h);
            after = Some(h);
        }
    }
    v
}

pub fn primary() -> Option<HWND> {
    unsafe { FindWindowW(w!("Shell_TrayWnd"), None).ok().filter(|h| !h.is_invalid()) }
}

/// Show every taskbar window. Returns how many were found.
pub fn show_all() -> usize {
    let ws = windows();
    for h in &ws {
        unsafe {
            let _ = ShowWindow(*h, SW_SHOWNA);
        }
    }
    ws.len()
}

/// Hide every taskbar window. Returns how many were found.
pub fn hide_all() -> usize {
    let ws = windows();
    for h in &ws {
        unsafe {
            let _ = ShowWindow(*h, SW_HIDE);
        }
    }
    ws.len()
}

pub fn is_visible() -> bool {
    primary().map(|h| unsafe { IsWindowVisible(h).as_bool() }).unwrap_or(false)
}

fn abd() -> APPBARDATA {
    APPBARDATA {
        cbSize: std::mem::size_of::<APPBARDATA>() as u32,
        hWnd: primary().unwrap_or_default(),
        ..Default::default()
    }
}

/// Is "Automatically hide the taskbar" on?
pub fn autohide() -> bool {
    let mut d = abd();
    let state = unsafe { SHAppBarMessage(ABM_GETSTATE, &mut d) } as u32;
    state & ABS_AUTOHIDE != 0
}

/// Turn "Automatically hide the taskbar" on or off (Explorer persists it).
pub fn set_autohide(on: bool) -> Result<(), String> {
    let mut d = abd();
    d.lParam = LPARAM(if on { ABS_AUTOHIDE as isize } else { ABS_ALWAYSONTOP as isize });
    unsafe { SHAppBarMessage(ABM_SETSTATE, &mut d) };
    if autohide() == on {
        Ok(())
    } else {
        Err(format!("auto-hide did not change to {on}"))
    }
}
