//! Dev-only test harness (not shipped): apply exactly what the app applies on
//! start (capture backup, auto-hide on, hide taskbar, mark applied for `pid`),
//! so the watchdog's recovery paths can be tested against a disposable process.
//!
//!   cargo run -p uis-restore --example simulate_apply -- <pid>

use uis_restore::{backup, taskbar, TaskbarBackup};

fn main() {
    let pid: u32 = std::env::args().nth(1).and_then(|s| s.parse().ok()).expect("usage: simulate_apply <pid>");
    backup::with_locked(|b| {
        if b.taskbar.is_none() {
            b.taskbar = Some(TaskbarBackup::capture()); // original captured once
        }
        b.applied = true;
        b.app_pid = Some(pid);
    })
    .expect("backup");
    taskbar::set_autohide(true).expect("autohide");
    let n = taskbar::hide_all();
    println!("applied for pid {pid}: hid {n} taskbar window(s); visible now = {}", taskbar::is_visible());
}
