//! Backup and restore of every Windows setting UI System changes.
//!
//! Rules this crate enforces:
//! * An original value is captured **once**, before the first change, and never
//!   overwritten by our own modified state (for example after an app restart).
//! * Every change is per user and reversible. Nothing here touches system files,
//!   the shell, login, boot or UAC.
//! * [`restore_all`] is the single restore routine. The Settings button, the
//!   uninstaller, the Ctrl+Alt+Shift+R hotkey, the crash watchdog and the logon
//!   recovery check all call it.

pub mod backup;
pub mod log;
pub mod paths;
pub mod taskbar;

pub use backup::{Backup, TaskbarBackup};

/// Record the original taskbar state and mark UI System's changes applied for
/// `pid`. The single apply-side counterpart of [`restore_all`]; call it before
/// changing anything.
pub fn mark_applied(pid: u32) -> std::io::Result<()> {
    let live = taskbar::autohide();
    backup::with_locked(|b| {
        b.pin_original(live);
        b.applied = true;
        b.app_pid = Some(pid);
    })
}

/// Outcome of a restore, step by step, so callers can report honestly.
#[derive(Debug, Default, serde::Serialize)]
pub struct RestoreReport {
    pub taskbar_shown: bool,
    pub autohide_restored: Option<bool>,
    pub errors: Vec<String>,
}

impl RestoreReport {
    pub fn ok(&self) -> bool {
        self.errors.is_empty()
    }
}

/// Put Windows back the way it was before UI System changed anything, then mark
/// the backup clean. Safe to call any number of times, from any process.
pub fn restore_all(reason: &str) -> RestoreReport {
    log::line("restore", &format!("restore_all start (reason: {reason})"));
    let mut report = RestoreReport::default();

    let result = backup::with_locked(|b| {
        // 1. Taskbar: always make it visible, even if no backup exists.
        let shown = taskbar::show_all();
        report.taskbar_shown = shown > 0;
        if shown == 0 {
            report.errors.push("no taskbar window found to show".into());
        }
        // 2. Auto-hide: back to the pinned original. Kept, never cleared, so a
        //    later apply can never mistake UI System's own state for it.
        if let Some(orig) = b.original_autohide() {
            match taskbar::set_autohide_settled(orig) {
                Ok(()) => report.autohide_restored = Some(orig),
                Err(e) => report.errors.push(format!("taskbar auto-hide: {e}")),
            }
        }
        b.applied = false;
        b.app_pid = None;
    });
    if let Err(e) = result {
        // The backup could not be read or written. Still show the taskbar.
        report.errors.push(format!("backup: {e}"));
        report.taskbar_shown = taskbar::show_all() > 0;
    }

    log::line(
        "restore",
        &format!("restore_all done: ok={} {:?}", report.ok(), report.errors),
    );
    report
}
