//! Per-user locations. Nothing is written outside the user's profile.

use std::path::PathBuf;

fn env_dir(var: &str) -> PathBuf {
    std::env::var_os(var)
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir())
}

/// `%APPDATA%\UISystem`: settings, backup, user-imported UI packs.
pub fn config_dir() -> PathBuf {
    env_dir("APPDATA").join("UISystem")
}

/// `%LOCALAPPDATA%\UISystem`: caches and logs (safe to delete).
pub fn local_dir() -> PathBuf {
    env_dir("LOCALAPPDATA").join("UISystem")
}

pub fn backup_file() -> PathBuf {
    config_dir().join("backup.json")
}

/// Written by the app every 2 s; the watchdog treats a stalled one as a hang.
pub fn heartbeat_file() -> PathBuf {
    local_dir().join("heartbeat")
}

pub fn log_dir() -> PathBuf {
    local_dir().join("logs")
}

/// Write `bytes` to `path` atomically: temp file in the same folder, then rename.
pub fn write_atomic(path: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)
}
