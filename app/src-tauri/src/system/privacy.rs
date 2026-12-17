//! Privacy indicator (as in macOS 27.3's menu bar): which apps are using the
//! microphone, camera or location right now. Windows records this itself in the
//! capability consent store (read only here): an app's entry is in use while its
//! `LastUsedTimeStart` is set and `LastUsedTimeStop` is 0. Watched with
//! RegNotifyChangeKeyValue, so nothing polls.

use serde::Serialize;
use tauri::Emitter;
use windows::core::{w, PCWSTR, PWSTR};
use windows::Win32::Foundation::{ERROR_SUCCESS, WAIT_OBJECT_0};
use windows::Win32::System::Registry::*;
use windows::Win32::System::Threading::{CreateEventW, WaitForSingleObject, INFINITE};

const STORE: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore";
const KINDS: [(&str, &str); 3] = [("microphone", "microphone"), ("camera", "webcam"), ("location", "location")];

#[derive(Serialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PrivacyState {
    pub microphone: Vec<String>,
    pub camera: Vec<String>,
    pub location: Vec<String>,
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

fn subkeys(key: HKEY) -> Vec<String> {
    let mut out = Vec::new();
    let mut i = 0u32;
    loop {
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        let r = unsafe { RegEnumKeyExW(key, i, Some(PWSTR(buf.as_mut_ptr())), &mut len, None, None, None, None) };
        if r != ERROR_SUCCESS {
            break;
        }
        out.push(String::from_utf16_lossy(&buf[..len as usize]));
        i += 1;
    }
    out
}

fn qword(key: HKEY, sub: &str, name: PCWSTR) -> Option<u64> {
    let sub = wide(sub);
    let mut v = 0u64;
    let mut len = 8u32;
    unsafe { RegGetValueW(key, PCWSTR(sub.as_ptr()), name, RRF_RT_REG_QWORD, None, Some(&mut v as *mut u64 as *mut _), Some(&mut len)) }
        .ok()
        .ok()
        .map(|_| v)
}

fn open(path: &str) -> Option<HKEY> {
    let p = wide(path);
    let mut k = HKEY::default();
    unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(p.as_ptr()), None, KEY_READ, &mut k) }.ok().ok().map(|_| k)
}

fn in_use(key: HKEY, sub: &str) -> bool {
    let start = qword(key, sub, w!("LastUsedTimeStart")).unwrap_or(0);
    let stop = qword(key, sub, w!("LastUsedTimeStop")).unwrap_or(1);
    start > 0 && stop == 0
}

/// "C:#Program Files#App#app.exe" -> "app"; "Microsoft.WindowsCamera_8wekyb3d8bbwe" -> "WindowsCamera".
fn display_name(entry: &str) -> String {
    if entry.contains('#') {
        let file = entry.rsplit('#').next().unwrap_or(entry);
        return file.strip_suffix(".exe").or_else(|| file.strip_suffix(".EXE")).unwrap_or(file).to_string();
    }
    let family = entry.split('_').next().unwrap_or(entry);
    family.rsplit('.').next().unwrap_or(family).to_string()
}

fn users(kind: &str) -> Vec<String> {
    let mut out = Vec::new();
    let base = format!("{STORE}\\{kind}");
    if let Some(k) = open(&base) {
        for sub in subkeys(k) {
            if sub == "NonPackaged" {
                continue;
            }
            if in_use(k, &sub) {
                out.push(display_name(&sub));
            }
        }
        unsafe {
            let _ = RegCloseKey(k);
        }
    }
    if let Some(k) = open(&format!("{base}\\NonPackaged")) {
        for sub in subkeys(k) {
            if in_use(k, &sub) {
                out.push(display_name(&sub));
            }
        }
        unsafe {
            let _ = RegCloseKey(k);
        }
    }
    out.sort();
    out.dedup();
    out
}

#[tauri::command]
pub fn privacy_state() -> PrivacyState {
    let mut s = PrivacyState::default();
    for (field, kind) in KINDS {
        let list = users(kind);
        match field {
            "microphone" => s.microphone = list,
            "camera" => s.camera = list,
            _ => s.location = list,
        }
    }
    s
}

pub fn start() {
    std::thread::Builder::new()
        .name("uis-privacy".into())
        .spawn(|| unsafe {
            let Some(key) = open(STORE) else { return };
            let Ok(ev) = CreateEventW(None, false, false, None) else { return };
            let mut last = privacy_state();
            loop {
                if RegNotifyChangeKeyValue(key, true, REG_NOTIFY_CHANGE_NAME | REG_NOTIFY_CHANGE_LAST_SET, Some(ev), true).is_err() {
                    return;
                }
                if WaitForSingleObject(ev, INFINITE) != WAIT_OBJECT_0 {
                    return;
                }
                std::thread::sleep(std::time::Duration::from_millis(100)); // coalesce
                let now = privacy_state();
                if now != last {
                    last = now.clone();
                    if let Some(app) = crate::hub::app() {
                        let _ = app.emit("privacy-changed", now);
                    }
                }
            }
        })
        .ok();
}

#[cfg(test)]
mod tests {
    #[test]
    fn names() {
        assert_eq!(super::display_name("C:#Program Files#Zoom#bin#Zoom.exe"), "Zoom");
        assert_eq!(super::display_name("Microsoft.WindowsCamera_8wekyb3d8bbwe"), "WindowsCamera");
    }
}
