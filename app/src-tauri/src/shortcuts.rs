//! The app's shortcuts in the Start menu and on the desktop, so Settings and
//! the On/Off switch can be reached while Windows' taskbar is hidden. Windows
//! does not let apps pin themselves to its taskbar, so that is not attempted.
//!
//! Ownership rule (docs/SAFETY.md): a shortcut is created only where no file of
//! that name exists, and removed only when it points at this very program.
//! Anything else with the same name is left alone and reported.

use crate::APP_NAME;
use serde::Serialize;
use std::path::{Path, PathBuf};
use windows::core::{Interface, HSTRING, PWSTR};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, STGM_READ};
use windows::Win32::UI::Shell::{IShellLinkW, SHGetKnownFolderPath, ShellLink, FOLDERID_Desktop, FOLDERID_Programs, KF_FLAG_DEFAULT};

/// "Dream UI.lnk".
fn file_name() -> String {
    format!("{APP_NAME}.lnk")
}
/// The app's earlier names. Shortcuts of ours with these names are renamed.
const LEGACY: [&str; 2] = ["UI.lnk", "UI System.lnk"];

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Place {
    StartMenu,
    Desktop,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutState {
    /// Ours (points at this program).
    pub start_menu: bool,
    pub desktop: bool,
    /// A shortcut of that name that is not ours sits there (left alone).
    pub start_menu_foreign: bool,
    pub desktop_foreign: bool,
}

fn folder(p: Place) -> Option<PathBuf> {
    let id = match p {
        Place::StartMenu => &FOLDERID_Programs,
        Place::Desktop => &FOLDERID_Desktop, // follows OneDrive or other redirection
    };
    unsafe {
        let raw: PWSTR = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let s = raw.to_string().ok();
        CoTaskMemFree(Some(raw.0 as *const _));
        s.map(PathBuf::from)
    }
}

fn link_path(p: Place) -> Option<PathBuf> {
    folder(p).map(|f| f.join(file_name()))
}

/// Shortcuts under an earlier name that point at this very program.
fn legacy_paths(p: Place) -> Vec<PathBuf> {
    let Some(f) = folder(p) else { return Vec::new() };
    LEGACY.iter().map(|n| f.join(n)).filter(|l| l.exists() && is_ours(l)).collect()
}

/// A shortcut of ours under an earlier name gets the current one (the new one
/// is made first; the old one is removed only once the new one exists and only
/// if it points at this very program). Anything else is left alone.
pub fn rename_legacy() {
    for p in [Place::StartMenu, Place::Desktop] {
        for old in legacy_paths(p) {
            let made = create(p).is_ok() && link_path(p).is_some_and(|l| l.exists() && is_ours(&l));
            if made {
                match std::fs::remove_file(&old) {
                    Ok(()) => uis_restore::log::line("app", &format!("shortcut renamed to \"{APP_NAME}\": {p:?}")),
                    Err(e) => uis_restore::log::line("app", &format!("old shortcut kept ({p:?}): {e}")),
                }
            }
        }
    }
}

fn this_exe() -> Option<PathBuf> {
    std::env::current_exe().ok()
}

fn com() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }
}

/// The program a shortcut points at.
fn target_of(lnk: &Path) -> Option<PathBuf> {
    com();
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        link.cast::<IPersistFile>().ok()?.Load(&HSTRING::from(lnk.as_os_str()), STGM_READ).ok()?;
        let mut buf = [0u16; 1024];
        link.GetPath(&mut buf, std::ptr::null_mut(), 0).ok()?;
        let n = buf.iter().position(|&c| c == 0).unwrap_or(0);
        (n > 0).then(|| PathBuf::from(String::from_utf16_lossy(&buf[..n])))
    }
}

/// Same file, compared the way Windows does (case-insensitive).
pub fn same_path(a: &Path, b: &Path) -> bool {
    a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy())
}

fn is_ours(lnk: &Path) -> bool {
    match (target_of(lnk), this_exe()) {
        (Some(t), Some(me)) => same_path(&t, &me),
        _ => false,
    }
}

pub fn state() -> ShortcutState {
    let probe = |p: Place| -> (bool, bool) {
        match link_path(p) {
            Some(l) if l.exists() => {
                let ours = is_ours(&l);
                (ours, !ours)
            }
            _ => (false, false),
        }
    };
    let (sm, smf) = probe(Place::StartMenu);
    let (dt, dtf) = probe(Place::Desktop);
    ShortcutState { start_menu: sm, desktop: dt, start_menu_foreign: smf, desktop_foreign: dtf }
}

/// Create the shortcut. Never replaces an existing file.
pub fn create(p: Place) -> Result<(), String> {
    let lnk = link_path(p).ok_or("folder not found")?;
    if lnk.exists() {
        return if is_ours(&lnk) { Ok(()) } else { Err(format!("a different \"{}\" is already there; left as is", file_name())) };
    }
    let exe = this_exe().ok_or("own path unknown")?;
    com();
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).map_err(|e| e.to_string())?;
        link.SetPath(&HSTRING::from(exe.as_os_str())).map_err(|e| e.to_string())?;
        if let Some(dir) = exe.parent() {
            let _ = link.SetWorkingDirectory(&HSTRING::from(dir.as_os_str()));
        }
        let _ = link.SetDescription(&HSTRING::from(format!("{APP_NAME}: settings and the On/Off switch")));
        let _ = link.SetIconLocation(&HSTRING::from(exe.as_os_str()), 0);
        link.cast::<IPersistFile>()
            .map_err(|e| e.to_string())?
            .Save(&HSTRING::from(lnk.as_os_str()), true)
            .map_err(|e| e.to_string())?;
    }
    uis_restore::log::line("app", &format!("shortcut created: {p:?}"));
    Ok(())
}

/// Remove the shortcut, only if it points at this program.
pub fn remove(p: Place) -> Result<(), String> {
    let Some(lnk) = link_path(p) else { return Ok(()) };
    if !lnk.exists() {
        return Ok(());
    }
    if !is_ours(&lnk) {
        return Err(format!("\"{}\" there is not {APP_NAME}'s; left as is", file_name()));
    }
    std::fs::remove_file(&lnk).map_err(|e| e.to_string())?;
    // One of ours under an earlier name goes too.
    for old in legacy_paths(p) {
        let _ = std::fs::remove_file(old);
    }
    uis_restore::log::line("app", &format!("shortcut removed: {p:?}"));
    Ok(())
}

#[tauri::command(async)]
pub fn shortcuts_state() -> ShortcutState {
    state()
}

#[tauri::command(async)]
pub fn shortcuts_set(place: String, on: bool) -> Result<ShortcutState, String> {
    let p = match place.as_str() {
        "startMenu" => Place::StartMenu,
        "desktop" => Place::Desktop,
        _ => return Err("unknown place".into()),
    };
    if on { create(p)? } else { remove(p)? }
    Ok(state())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_path_ignores_case_only() {
        assert!(same_path(Path::new(r"C:\Apps\UISystem\ui-system.exe"), Path::new(r"c:\apps\uisystem\UI-SYSTEM.EXE")));
        assert!(!same_path(Path::new(r"C:\Apps\UISystem\ui-system.exe"), Path::new(r"C:\Other\ui-system.exe")));
    }
}
