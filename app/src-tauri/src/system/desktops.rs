//! Virtual desktops (D-029): read the list, names and the current one from
//! Explorer's registry key (read only, never written), tell the views when it
//! changes, and switch with Windows' own shortcut (Ctrl+Win+←/→), so Windows
//! draws its own slide. Nothing here creates, closes, renames or reorders a
//! desktop.

use serde::Serialize;
use tauri::Emitter;
use windows::core::{w, GUID, PCWSTR};
use windows::Win32::Foundation::{HWND, WAIT_OBJECT_0};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::Registry::*;
use windows::Win32::System::Threading::{CreateEventW, WaitForSingleObject, INFINITE};
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_CONTROL, VK_LEFT, VK_LWIN, VK_RIGHT};
use windows::Win32::UI::Shell::{IVirtualDesktopManager, VirtualDesktopManager};

const KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VirtualDesktops");

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Desktop {
    pub id: String,
    pub name: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct DesktopsState {
    pub desktops: Vec<Desktop>,
    /// Index of the current desktop (None if Windows does not say).
    pub current: Option<usize>,
}

fn read_binary(sub: PCWSTR, name: PCWSTR) -> Option<Vec<u8>> {
    let mut len = 0u32;
    unsafe {
        RegGetValueW(HKEY_CURRENT_USER, sub, name, RRF_RT_REG_BINARY, None, None, Some(&mut len)).ok().ok()?;
        let mut buf = vec![0u8; len as usize];
        RegGetValueW(HKEY_CURRENT_USER, sub, name, RRF_RT_REG_BINARY, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut len)).ok().ok()?;
        buf.truncate(len as usize);
        Some(buf)
    }
}

fn read_string(sub: &str, name: PCWSTR) -> Option<String> {
    let sub: Vec<u16> = sub.encode_utf16().chain([0]).collect();
    let mut len = 0u32;
    unsafe {
        RegGetValueW(HKEY_CURRENT_USER, PCWSTR(sub.as_ptr()), name, RRF_RT_REG_SZ, None, None, Some(&mut len)).ok().ok()?;
        let mut buf = vec![0u16; (len as usize).div_ceil(2)];
        RegGetValueW(HKEY_CURRENT_USER, PCWSTR(sub.as_ptr()), name, RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut len)).ok().ok()?;
        let s = String::from_utf16_lossy(&buf);
        Some(s.trim_end_matches('\0').to_string())
    }
}

fn guid_string(b: &[u8]) -> String {
    let g = GUID::from_values(
        u32::from_le_bytes([b[0], b[1], b[2], b[3]]),
        u16::from_le_bytes([b[4], b[5]]),
        u16::from_le_bytes([b[6], b[7]]),
        [b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]],
    );
    format!("{{{g:?}}}").to_uppercase()
}

#[tauri::command]
pub fn desktops_state() -> DesktopsState {
    let ids: Vec<String> = read_binary(KEY, w!("VirtualDesktopIDs")).map(|b| b.chunks_exact(16).map(guid_string).collect()).unwrap_or_default();
    let current = read_binary(KEY, w!("CurrentVirtualDesktop")).filter(|b| b.len() == 16).map(|b| guid_string(&b));
    let desktops: Vec<Desktop> = if ids.is_empty() {
        vec![Desktop { id: String::new(), name: "Desktop 1".into() }]
    } else {
        ids.iter()
            .enumerate()
            .map(|(i, id)| {
                let name = read_string(&format!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VirtualDesktops\\Desktops\\{id}"), w!("Name"))
                    .filter(|n| !n.is_empty())
                    .unwrap_or_else(|| format!("Desktop {}", i + 1));
                Desktop { id: id.clone(), name }
            })
            .collect()
    };
    let current = if ids.is_empty() { Some(0) } else { current.and_then(|c| ids.iter().position(|i| *i == c)) };
    DesktopsState { desktops, current }
}

/// Which desktop each window is on (public IVirtualDesktopManager); "" if unknown.
#[tauri::command]
pub fn desktops_of(hwnds: Vec<isize>) -> Vec<String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let Ok(m) = CoCreateInstance::<_, IVirtualDesktopManager>(&VirtualDesktopManager, None, CLSCTX_ALL) else {
            return vec![String::new(); hwnds.len()];
        };
        hwnds
            .iter()
            .map(|&h| match m.GetWindowDesktopId(HWND(h as *mut _)) {
                Ok(g) if g != GUID::zeroed() => format!("{{{g:?}}}").to_uppercase(),
                _ => String::new(),
            })
            .collect()
    }
}

/// Number of Ctrl+Win+arrow presses from `from` to `to` (negative = left).
pub fn steps(from: usize, to: usize) -> i64 {
    to as i64 - from as i64
}

/// Go to desktop `index` with Windows' own shortcut.
#[tauri::command]
pub fn desktops_switch(index: usize) -> Result<(), String> {
    let st = desktops_state();
    let cur = st.current.ok_or("current desktop unknown")?;
    if index >= st.desktops.len() {
        return Err("no such desktop".into());
    }
    let n = steps(cur, index);
    if n == 0 {
        return Ok(());
    }
    let arrow = if n > 0 { VK_RIGHT } else { VK_LEFT };
    for _ in 0..n.unsigned_abs() {
        super::actions::chord(&[VK_CONTROL, VK_LWIN, arrow]);
    }
    Ok(())
}

/// One step left (-1) or right (+1), as the mouse gesture does.
#[tauri::command]
pub fn desktops_step(dir: i32) -> Result<(), String> {
    let st = desktops_state();
    let cur = st.current.ok_or("current desktop unknown")? as i64;
    let to = cur + dir.signum() as i64;
    if to < 0 || to >= st.desktops.len() as i64 {
        return Ok(()); // at the end: nothing to do (Windows would bounce)
    }
    super::actions::chord(&[VK_CONTROL, VK_LWIN, if dir > 0 { VK_RIGHT } else { VK_LEFT }]);
    Ok(())
}

/// Watch the key (and its subkeys, for names) and tell every view.
pub fn start() {
    std::thread::Builder::new()
        .name("uis-desktops".into())
        .spawn(|| unsafe {
            let mut key = HKEY::default();
            if RegOpenKeyExW(HKEY_CURRENT_USER, KEY, None, KEY_NOTIFY | KEY_READ, &mut key).is_err() {
                return;
            }
            let Ok(ev) = CreateEventW(None, false, false, None) else { return };
            loop {
                if RegNotifyChangeKeyValue(key, true, REG_NOTIFY_CHANGE_NAME | REG_NOTIFY_CHANGE_LAST_SET, Some(ev), true).is_err() {
                    return;
                }
                if WaitForSingleObject(ev, INFINITE) != WAIT_OBJECT_0 {
                    return;
                }
                std::thread::sleep(std::time::Duration::from_millis(40)); // coalesce a burst of writes
                if let Some(app) = crate::hub::app() {
                    let _ = app.emit("desktops-changed", desktops_state());
                }
            }
        })
        .ok();
}
