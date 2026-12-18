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
    /// The user's own auto-hide setting from before UI System ever changed it.
    /// Pinned: a restore never clears it, so it can never be replaced by a
    /// value UI System itself caused (see [`Backup::pin_original`]). Removed
    /// only with the whole file by the uninstaller.
    pub original_taskbar: Option<TaskbarBackup>,
    /// Legacy (before the pinned original): captured at each apply and
    /// dropped at each restore. Read once and folded into `original_taskbar`.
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

impl Backup {
    /// Record the original auto-hide before UI System applies its changes.
    /// `live` is auto-hide as Windows reports it right now.
    ///
    /// UI System only ever turns auto-hide ON. So a live OFF is always the
    /// user's own choice and is trusted, while a live ON is trusted only when
    /// nothing was recorded before: it may be UI System's own leftover. On
    /// Windows 11 Explorer applies a restore's ABM_SETSTATE asynchronously and
    /// keeps reporting ON for a few seconds, so an app restarted right after a
    /// restore read ON and saved it as the "original" (2026-12-18 incident).
    pub fn pin_original(&mut self, live: bool) {
        let legacy = self.taskbar.take();
        let pinned = match self.original_taskbar.take().or(legacy) {
            None => TaskbarBackup { autohide: live, captured_at: now() },
            Some(o) if o.autohide && !live => TaskbarBackup { autohide: false, captured_at: now() },
            Some(o) => o,
        };
        self.original_taskbar = Some(pinned);
    }

    /// The auto-hide value a restore must put back, if one was ever recorded.
    /// Never clears it: every later restore puts back the same original.
    pub fn original_autohide(&mut self) -> Option<bool> {
        if self.original_taskbar.is_none() {
            self.original_taskbar = self.taskbar.take();
        }
        self.original_taskbar.as_ref().map(|t| t.autohide)
    }
}

/// Parse backup.json. Tolerates a UTF-8 byte-order mark (Windows PowerShell 5.1
/// writes one), which used to make the backup unreadable.
pub fn parse(bytes: &[u8]) -> serde_json::Result<Backup> {
    serde_json::from_slice(bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes))
}

pub fn load() -> Backup {
    let path = crate::paths::backup_file();
    match std::fs::read(&path) {
        Ok(bytes) => parse(&bytes).unwrap_or_else(|e| {
            // Never discard a damaged backup: keep it aside for manual recovery.
            crate::log::line("backup", &format!("backup.json unreadable ({e}); kept as backup.corrupt.json"));
            let _ = std::fs::copy(&path, path.with_file_name("backup.corrupt.json"));
            // Unknown state counts as applied, so the watchdog and the logon
            // check still restore (show the taskbar) instead of skipping.
            Backup { version: VERSION, applied: true, ..Default::default() }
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

#[cfg(test)]
mod tests {
    use super::*;

    fn tb(autohide: bool) -> Option<TaskbarBackup> {
        Some(TaskbarBackup { autohide, captured_at: 1 })
    }

    #[test]
    fn first_apply_records_live_value() {
        let mut b = Backup::default();
        b.pin_original(false);
        assert_eq!(b.original_autohide(), Some(false));
        let mut b = Backup::default();
        b.pin_original(true);
        assert_eq!(b.original_autohide(), Some(true));
    }

    /// The 2026-12-18 incident: original OFF; restore; the app restarts while
    /// Explorer still reports ON. The original must stay OFF, every time.
    #[test]
    fn restart_right_after_restore_keeps_original_off() {
        let mut b = Backup::default();
        b.pin_original(false); // first run: user had auto-hide off
        for _ in 0..50 {
            assert_eq!(b.original_autohide(), Some(false), "restore target");
            b.pin_original(true); // stale ON read at the next apply
        }
        assert_eq!(b.original_autohide(), Some(false));
    }

    #[test]
    fn restore_never_forgets_the_original() {
        let mut b = Backup::default();
        b.pin_original(false);
        for _ in 0..3 {
            assert_eq!(b.original_autohide(), Some(false));
        }
        let json = serde_json::to_vec(&b).unwrap();
        let mut again = parse(&json).unwrap();
        assert_eq!(again.original_autohide(), Some(false));
    }

    #[test]
    fn user_turning_auto_hide_off_is_respected() {
        let mut b = Backup::default();
        b.pin_original(true); // user's original was ON
        b.pin_original(true);
        assert_eq!(b.original_autohide(), Some(true));
        b.pin_original(false); // later the user turned it off themselves
        assert_eq!(b.original_autohide(), Some(false));
    }

    #[test]
    fn legacy_backup_is_adopted_once() {
        let mut b = Backup { taskbar: tb(false), ..Default::default() };
        b.pin_original(true);
        assert_eq!(b.original_autohide(), Some(false));
        assert!(b.taskbar.is_none());
        let mut legacy_restore = Backup { taskbar: tb(false), ..Default::default() };
        assert_eq!(legacy_restore.original_autohide(), Some(false));
    }

    #[test]
    fn backup_with_bom_parses() {
        let mut bytes = b"\xEF\xBB\xBF".to_vec();
        bytes.extend_from_slice(br#"{"version":1,"applied":true,"app_pid":7,"taskbar":{"autohide":false,"captured_at":5}}"#);
        let mut b = parse(&bytes).expect("BOM must not make the backup unreadable");
        assert!(b.applied);
        assert_eq!(b.original_autohide(), Some(false));
    }
}
