//! Browser profiles of windows (Chrome, Brave, Edge and other Chromium browsers).
//!
//! Only what the browser itself tells Windows about each window, for the taskbar:
//! the window's shell properties (AppUserModel ID, relaunch command, relaunch
//! display name "Name - Chrome", relaunch icon = the profile picture's .ico). No
//! browser file is opened except that picture: no Local State, cookies, passwords,
//! history or anything else in the profile.

use serde::Serialize;
use windows::Win32::Foundation::HWND;
use windows::Win32::Storage::EnhancedStorage::{
    PKEY_AppUserModel_ID, PKEY_AppUserModel_RelaunchCommand, PKEY_AppUserModel_RelaunchDisplayNameResource,
    PKEY_AppUserModel_RelaunchIconResource,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    /// Stable per profile (its folder name, e.g. "Default", "Profile 3").
    pub id: String,
    /// The name the user gave the profile; several profiles may share one.
    pub name: String,
    /// PNG of the profile picture (our icon cache), if there is one.
    pub picture: Option<String>,
}

fn prop(store: &IPropertyStore, key: &PROPERTYKEY) -> Option<String> {
    unsafe {
        let v = store.GetValue(key).ok()?;
        let s = PropVariantToStringAlloc(&v).ok()?;
        let out = s.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(s.0 as *const _));
        out.filter(|s| !s.is_empty())
    }
}

/// `--profile-directory="Profile 3"` or `--profile-directory=Default`.
fn profile_dir(cmd: &str) -> Option<String> {
    let i = cmd.find("--profile-directory=")? + "--profile-directory=".len();
    let rest = &cmd[i..];
    let v = if let Some(r) = rest.strip_prefix('"') { r.split('"').next()? } else { rest.split_whitespace().next()? };
    (!v.is_empty()).then(|| v.to_string())
}

/// "Joe - Chrome" -> "Joe"; a bare browser name ("Brave") is no profile name.
fn profile_name(display: &str) -> Option<String> {
    const BROWSERS: [&str; 8] = ["Google Chrome", "Chrome", "Brave", "Microsoft Edge", "Edge", "Chromium", "Vivaldi", "Opera"];
    if BROWSERS.iter().any(|b| display.eq_ignore_ascii_case(b)) {
        return None;
    }
    for b in BROWSERS {
        if let Some(n) = display.strip_suffix(&format!(" - {b}")) {
            return Some(n.trim().to_string()).filter(|n| !n.is_empty());
        }
    }
    None
}

fn window_profile(hwnd: isize) -> Option<Profile> {
    let store: IPropertyStore = unsafe { SHGetPropertyStoreForWindow(HWND(hwnd as *mut _)).ok()? };
    let cmd = prop(&store, &PKEY_AppUserModel_RelaunchCommand)?;
    let dir = profile_dir(&cmd)?; // not a profile-aware browser window
    let display = prop(&store, &PKEY_AppUserModel_RelaunchDisplayNameResource).unwrap_or_default();
    let name = profile_name(&display).unwrap_or_else(|| if dir == "Default" { "Default profile".into() } else { dir.clone() });
    // The picture: only an .ico the browser named for this window ("path,index").
    let picture = prop(&store, &PKEY_AppUserModel_RelaunchIconResource)
        .map(|r| r.rsplit_once(',').map(|(p, _)| p.to_string()).unwrap_or(r))
        .filter(|p| p.to_ascii_lowercase().ends_with(".ico") && std::path::Path::new(p).is_file())
        .and_then(|p| crate::icons::icon_png_fresh(&p, 64).ok())
        .map(|p| p.to_string_lossy().into_owned());
    let _ = prop(&store, &PKEY_AppUserModel_ID);
    Some(Profile { id: dir, name, picture })
}

/// The browser profile of each window (None for windows of other apps).
#[tauri::command]
pub async fn window_profiles(hwnds: Vec<isize>) -> Vec<Option<Profile>> {
    tauri::async_runtime::spawn_blocking(move || {
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_APARTMENTTHREADED);
        }
        hwnds.into_iter().map(window_profile).collect()
    })
    .await
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses() {
        assert_eq!(profile_dir(r#""C:\x\chrome.exe" --profile-directory="Profile 3""#).as_deref(), Some("Profile 3"));
        assert_eq!(profile_dir(r#""C:\x\brave.exe" --profile-directory=Default --foo"#).as_deref(), Some("Default"));
        assert_eq!(profile_dir(r#""C:\x\app.exe""#), None);
        assert_eq!(profile_name("Joe - Chrome").as_deref(), Some("Joe"));
        assert_eq!(profile_name("Work - Microsoft Edge").as_deref(), Some("Work"));
        assert_eq!(profile_name("Brave"), None);
    }
}
