//! Backup and restore of every Windows setting UI System changes.
//!
//! Rules this crate enforces:
//! * An original value is captured **once**, before the first change, and never
//!   overwritten by our own modified state (for example after an app restart).
//! * Every change is per user and reversible. Nothing here touches system files,
//!   the shell, login, boot or UAC.
//! * [`restore_all`] is the single restore routine. The Off switch, quit, the
//!   uninstaller, the Ctrl+Alt+Shift+R hotkey, the crash and hang watchdog, the
//!   sign-out/shutdown handlers and the startup and logon recovery checks all
//!   call it (docs/SAFETY.md).

pub mod backup;
pub mod crashes;
pub mod log;
pub mod paths;
pub mod recovery;
pub mod taskbar;

pub use backup::{Backup, TaskbarBackup};

/// Record the original taskbar state and mark UI System's changes applied for
/// `pid`, then arm the logon safety net (power loss). The single apply-side
/// counterpart of [`restore_all`]; call it before changing anything. With no
/// watchdog path nothing may be applied, so it refuses.
pub fn mark_applied(pid: u32, watchdog: &std::path::Path) -> std::io::Result<()> {
    let live = taskbar::autohide();
    backup::with_locked(|b| {
        b.pin_original(live);
        b.applied = true;
        b.app_pid = Some(pid);
    })?;
    recovery::arm(watchdog).map_err(std::io::Error::other)
}

/// Outcome of a restore, step by step, so callers can report honestly.
#[derive(Debug, Default, serde::Serialize)]
pub struct RestoreReport {
    pub taskbar_shown: bool,
    pub autohide_restored: Option<bool>,
    /// Monitors whose taskbar space was reserved again.
    pub work_areas_reserved: usize,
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
    restore(reason, true)
}

/// [`restore_all`] for sign-out and shutdown, where Windows allows only a few
/// seconds: the same steps without waiting for Explorer to settle. The logon
/// safety net stays armed unless everything succeeded.
pub fn restore_all_quick(reason: &str) -> RestoreReport {
    restore(reason, false)
}

fn restore(reason: &str, settle: bool) -> RestoreReport {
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
        //    UI System no longer changes auto-hide, so normally it already is the
        //    original and is left untouched.
        if let Some(orig) = b.original_autohide() {
            let set = if taskbar::autohide() == orig {
                Ok(())
            } else if settle {
                taskbar::set_autohide_settled(orig)
            } else {
                taskbar::set_autohide(orig)
            };
            match set {
                Ok(()) => report.autohide_restored = Some(orig),
                Err(e) => report.errors.push(format!("taskbar auto-hide: {e}")),
            }
        }
        // 3. The taskbar's space: reserved again, as Windows has it normally.
        report.work_areas_reserved = taskbar::reserve_work_areas();
        // Only a complete restore counts as clean; otherwise the startup and
        // logon checks try again.
        b.applied = !report.errors.is_empty();
        if !b.applied {
            b.app_pid = None;
        }
    });
    if let Err(e) = result {
        // The backup could not be read or written. Still show the taskbar.
        report.errors.push(format!("backup: {e}"));
        report.taskbar_shown = taskbar::show_all() > 0;
        report.work_areas_reserved = taskbar::reserve_work_areas();
    }

    if report.ok() {
        recovery::disarm();
    }
    log::line(
        "restore",
        &format!("restore_all done: ok={} {:?}", report.ok(), report.errors),
    );
    report
}
