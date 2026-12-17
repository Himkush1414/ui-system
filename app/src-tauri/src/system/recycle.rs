//! Recycle Bin state for the dock's bin (empty / full glyph) and its menu.
//!
//! Push-based: the hub window registers for shell change notifications on the
//! Recycle Bin (the virtual folder, plus each fixed drive's `$Recycle.Bin` on
//! the file-system level, which also catches recycling done by other apps).
//! Notifications come in bursts, so the hub waits a quarter second after the
//! last one, then counts the bin once and emits `recycle-changed` only if the
//! state really changed. Nothing polls.

use serde::Serialize;
use std::sync::Mutex;
use tauri::Emitter;
use windows::core::{HSTRING, PCWSTR};
use windows::Win32::Foundation::{HANDLE, HWND};
use windows::Win32::UI::Shell::Common::ITEMIDLIST;
use windows::Win32::UI::Shell::*;

#[derive(Serialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecycleState {
    pub items: u64,
    pub bytes: u64,
}

static LAST: Mutex<Option<RecycleState>> = Mutex::new(None);
static REGISTRATION: Mutex<u32> = Mutex::new(0);

/// Count what is in the Recycle Bins of all drives.
pub fn query() -> RecycleState {
    let mut info = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    match unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) } {
        Ok(()) => RecycleState { items: info.i64NumItems.max(0) as u64, bytes: info.i64Size.max(0) as u64 },
        Err(_) => RecycleState::default(),
    }
}

#[tauri::command]
pub fn recycle_state() -> RecycleState {
    let s = query();
    *LAST.lock().unwrap() = Some(s);
    s
}

/// Empty every Recycle Bin. Windows shows its own confirmation and progress.
#[tauri::command]
pub async fn recycle_empty() -> Result<(), String> {
    // SHEmptyRecycleBin blocks while its dialog is up; keep it off the IPC thread.
    tauri::async_runtime::spawn_blocking(|| {
        let r = unsafe { SHEmptyRecycleBinW(None, PCWSTR::null(), 0) };
        refresh();
        // E_UNEXPECTED / S_FALSE when the bin was already empty or the user said no.
        r.map_err(|e| e.message())
    })
    .await
    .map_err(|e| e.to_string())?
    .or(Ok(()))
}

/// Re-count and tell the views if anything changed.
pub fn refresh() {
    let s = query();
    let changed = {
        let mut last = LAST.lock().unwrap();
        let changed = *last != Some(s);
        *last = Some(s);
        changed
    };
    if changed {
        uis_restore::log::line("app", &format!("recycle bin: {} item(s)", s.items));
        if let Some(app) = crate::hub::app() {
            let _ = app.emit("recycle-changed", s);
        }
    }
}

/// Register the hub window for Recycle Bin change notifications (`msg`).
/// Called on the hub thread.
pub fn watch(hub: HWND, msg: u32) {
    let mut entries: Vec<SHChangeNotifyEntry> = Vec::new();
    let mut owned: Vec<*mut ITEMIDLIST> = Vec::new();
    unsafe {
        // The hub is a window thread: a single-threaded apartment.
        let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_APARTMENTTHREADED);
        if let Ok(pidl) = SHGetKnownFolderIDList(&windows::Win32::UI::Shell::FOLDERID_RecycleBinFolder, KF_FLAG_DEFAULT.0 as u32, None) {
            owned.push(pidl);
            entries.push(SHChangeNotifyEntry { pidl, fRecursive: true.into() });
        }
        for path in drive_bins() {
            let pidl = ILCreateFromPathW(&HSTRING::from(path.as_str()));
            if !pidl.is_null() {
                owned.push(pidl);
                entries.push(SHChangeNotifyEntry { pidl, fRecursive: true.into() });
            }
        }
        if entries.is_empty() {
            return;
        }
        let events = SHCNE_CREATE | SHCNE_DELETE | SHCNE_MKDIR | SHCNE_RMDIR | SHCNE_RENAMEITEM | SHCNE_RENAMEFOLDER | SHCNE_UPDATEDIR | SHCNE_UPDATEITEM;
        let id = SHChangeNotifyRegister(
            hub,
            SHCNRF_ShellLevel | SHCNRF_InterruptLevel | SHCNRF_NewDelivery,
            events.0 as i32,
            msg,
            entries.len() as i32,
            entries.as_ptr(),
        );
        // The registration keeps its own copies of the PIDLs.
        for p in owned {
            ILFree(Some(p));
        }
        let mut reg = REGISTRATION.lock().unwrap();
        if *reg != 0 {
            let _ = SHChangeNotifyDeregister(*reg);
        }
        *reg = id;
        log_registration(id, entries.len());
    }
}

fn log_registration(id: u32, n: usize) {
    if id == 0 {
        uis_restore::log::line("app", "recycle bin: change notifications unavailable");
    } else {
        uis_restore::log::line("app", &format!("recycle bin: watching {n} location(s)"));
    }
}

/// Acknowledge one notification (frees the shared memory of a NewDelivery message).
pub fn ack(w: usize, l: isize) {
    unsafe {
        let mut pidls: *mut *mut ITEMIDLIST = std::ptr::null_mut();
        let mut event = 0i32;
        let lock = SHChangeNotification_Lock(HANDLE(w as *mut _), l as u32, Some(&mut pidls), Some(&mut event));
        if !lock.is_invalid() {
            let _ = SHChangeNotification_Unlock(lock);
        }
    }
}

/// `X:\$Recycle.Bin` on every fixed drive that has one.
fn drive_bins() -> Vec<String> {
    use windows::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives};
    let mask = unsafe { GetLogicalDrives() };
    (0..26u8)
        .filter(|i| mask & (1 << i) != 0)
        .map(|i| format!("{}:\\", (b'A' + i) as char))
        .filter(|root| unsafe { GetDriveTypeW(&HSTRING::from(root.as_str())) } == 3 /* DRIVE_FIXED */)
        .map(|root| format!("{root}$Recycle.Bin"))
        .filter(|p| std::path::Path::new(p).exists())
        .collect()
}
