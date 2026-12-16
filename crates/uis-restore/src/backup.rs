//! `%APPDATA%\UISystem\backup.json`: originals captured before UI System
//! changes anything. Read-modify-write is serialised across processes with a
//! named mutex, so the app, the watchdog and the uninstaller never race.

use serde::{Deserialize, Serialize};
use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{CreateMutexW, ReleaseMutex, WaitForSingleObject};
use windows::core::w;

pub const VERSION: u32 = 1;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Backup {
    pub version: u32,
    /// True while UI System's changes are in effect (taskbar hidden and so on).
    /// If this is true and the app is not running, something crashed. The watchdog
    /// and the logon check then restore.
    pub applied: bool,
    /// PID of the app instance that applied the changes.
    pub app_pid: Option<u32>,
    pub taskbar: Option<TaskbarBackup>,
    /// Desktop icon positions and view flags (filled by the desktop-folders module).
    pub desktop_icons: Option<serde_json::Value>,
    /// Wallpaper per monitor (filled when a UI pack wallpaper is applied).
    pub wallpapers: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskbarBackup {
    /// Was "Automatically hide the taskbar" on before we changed it?
    pub autohide: bool,
    /// Unix seconds when captured.
    pub captured_at: u64,
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

impl TaskbarBackup {
    pub fn capture() -> Self {
        Self { autohide: crate::taskbar::autohide(), captured_at: now() }
    }
}

pub fn load() -> Backup {
    let path = crate::paths::backup_file();
    match std::fs::read(&path) {
        Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|e| {
            // Never discard a damaged backup: keep it aside for manual recovery.
            crate::log::line("backup", &format!("backup.json unreadable ({e}); kept as backup.corrupt.json"));
            let _ = std::fs::copy(&path, path.with_file_name("backup.corrupt.json"));
            Backup { version: VERSION, ..Default::default() }
        }),
        Err(_) => Backup { version: VERSION, ..Default::default() },
    }
}

pub fn save(b: &Backup) -> std::io::Result<()> {
    let bytes = serde_json::to_vec_pretty(b).map_err(std::io::Error::other)?;
    crate::paths::write_atomic(&crate::paths::backup_file(), &bytes)
}

struct NamedLock(HANDLE);

impl NamedLock {
    fn acquire() -> std::io::Result<Self> {
        unsafe {
            let h = CreateMutexW(None, false, w!("Local\\UISystem.Backup.Lock")).map_err(std::io::Error::other)?;
            let r = WaitForSingleObject(h, 10_000);
            if r == WAIT_OBJECT_0 || r == WAIT_ABANDONED {
                Ok(Self(h))
            } else {
                let _ = CloseHandle(h);
                Err(std::io::Error::other("timed out waiting for backup lock"))
            }
        }
    }
}

impl Drop for NamedLock {
    fn drop(&mut self) {
        unsafe {
            let _ = ReleaseMutex(self.0);
            let _ = CloseHandle(self.0);
        }
    }
}

/// Lock, load, let `f` modify, save. Returns what `f` returned.
pub fn with_locked<R>(f: impl FnOnce(&mut Backup) -> R) -> std::io::Result<R> {
    let _lock = NamedLock::acquire()?;
    let mut b = load();
    b.version = VERSION;
    let r = f(&mut b);
    save(&b)?;
    Ok(r)
}
