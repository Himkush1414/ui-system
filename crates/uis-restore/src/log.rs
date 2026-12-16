//! Minimal local log (no telemetry: it never leaves the machine). Size-capped.
//! Only states and error messages are logged, never personal content.

use std::io::Write;

const MAX_BYTES: u64 = 512 * 1024;

pub fn line(component: &str, msg: &str) {
    let dir = crate::paths::log_dir();
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join(format!("{component}.log"));
    if std::fs::metadata(&path).map(|m| m.len() > MAX_BYTES).unwrap_or(false) {
        let _ = std::fs::rename(&path, path.with_extension("log.old"));
    }
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(f, "{secs} [{}] {msg}", std::process::id());
    }
}
