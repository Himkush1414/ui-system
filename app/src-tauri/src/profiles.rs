//! Browser profiles of windows (Chrome, Brave, Edge and other Chromium browsers).
//!
//! Only what the browser itself tells Windows about each window, for the taskbar:
//! the window's shell properties (relaunch command, relaunch display name
//! "Name - Chrome", relaunch icon: the logo with the profile's picture in it). No
//! browser file is opened except that picture: no Local State, cookies, passwords,
//! history or anything else in the profile.

use serde::Serialize;
use windows::Win32::Foundation::HWND;
use windows::Win32::Storage::EnhancedStorage::{
    PKEY_AppUserModel_RelaunchCommand, PKEY_AppUserModel_RelaunchDisplayNameResource,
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
    /// The browser gave it a name (with one profile only, it does not).
    pub named: bool,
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

/// The program at the start of a command line.
fn program(cmd: &str) -> Option<&str> {
    let cmd = cmd.trim_start();
    match cmd.strip_prefix('"') {
        Some(r) => r.split('"').next(),
        None => cmd.split_whitespace().next(),
    }
    .filter(|p| p.to_ascii_lowercase().ends_with(".exe"))
}

/// Why a browser's window has no profile here.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum Miss {
    /// Windows gave no properties (the window has just closed, or runs with
    /// more rights than this app).
    Closed,
    /// The browser says nothing about it: a private window, or one that opened
    /// this moment.
    Silent,
    /// It gives a command without a profile: a browser of another make.
    NoProfile,
}

fn window_profile(hwnd: isize) -> Result<Profile, Miss> {
    let store: IPropertyStore = unsafe { SHGetPropertyStoreForWindow(HWND(hwnd as *mut _)).map_err(|_| Miss::Closed)? };
    let cmd = prop(&store, &PKEY_AppUserModel_RelaunchCommand).ok_or(Miss::Silent)?;
    let dir = profile_dir(&cmd).ok_or(Miss::NoProfile)?;
    // An installed web app: its name and icon are the page's, not the profile's.
    let web_app = cmd.contains("--app-id=") || cmd.contains("--app=");
    let display = prop(&store, &PKEY_AppUserModel_RelaunchDisplayNameResource).filter(|_| !web_app).unwrap_or_default();
    let named = profile_name(&display);
    let is_named = named.is_some();
    let name = named.unwrap_or_else(|| if dir == "Default" { "Default profile".into() } else { dir.clone() });
    // The picture: only out of the .ico the browser named for this window ("path,index").
    let picture = prop(&store, &PKEY_AppUserModel_RelaunchIconResource)
        .filter(|_| !web_app)
        .map(|r| r.rsplit_once(',').map(|(p, _)| p.to_string()).unwrap_or(r))
        .filter(|p| p.to_ascii_lowercase().ends_with(".ico") && std::path::Path::new(p).is_file())
        .and_then(|p| crate::icons::avatar_png(&p, program(&cmd)?, 64).ok().flatten())
        .map(|p| p.to_string_lossy().into_owned());
    Ok(Profile { id: dir, name, picture, named: is_named })
}

async fn each<T: Send + 'static>(hwnds: Vec<isize>, f: fn(isize) -> T) -> Vec<T> {
    tauri::async_runtime::spawn_blocking(move || {
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_APARTMENTTHREADED);
        }
        hwnds.into_iter().map(f).collect()
    })
    .await
    .unwrap_or_default()
}

/// The browser profile of each window (None for windows of other apps).
#[tauri::command]
pub async fn window_profiles(hwnds: Vec<isize>) -> Vec<Option<Profile>> {
    each(hwnds, |h| window_profile(h).ok()).await
}

/// The same for Settings, which also says why there is none.
#[derive(Serialize)]
#[serde(untagged)]
pub enum Looked {
    Found(Profile),
    Missed { miss: Miss },
}
#[tauri::command]
pub async fn profile_report(hwnds: Vec<isize>) -> Vec<Looked> {
    let all = each(hwnds, |h| window_profile(h).map_or_else(|miss| Looked::Missed { miss }, Looked::Found)).await;
    // Numbers only: no name, no title.
    let (found, pictures) = all.iter().fold((0, 0), |(f, p), l| match l {
        Looked::Found(x) => (f + 1, p + x.picture.is_some() as usize),
        Looked::Missed { .. } => (f, p),
    });
    uis_restore::log::line("app", &format!("profiles: {} browser window(s), {found} with a profile, {pictures} with its picture", all.len()));
    all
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
        assert_eq!(program(r#""C:\x y\chrome.exe" --profile-directory="Profile 3""#), Some(r"C:\x y\chrome.exe"));
        assert_eq!(program(r"C:\x\brave.exe --a"), Some(r"C:\x\brave.exe"));
        assert_eq!(program(""), None);
    }
}
