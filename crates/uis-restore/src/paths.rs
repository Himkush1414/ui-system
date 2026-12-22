//! Per-user locations. Nothing is written outside the user's profile.
//!
//! Installed from the Microsoft Store the app has a package identity. Windows
//! may then send AppData writes to a private place other programs cannot see,
//! so everything goes to the package's own local folder instead: a real path,
//! known to us, that Windows removes with the app.

use std::path::PathBuf;
use std::sync::OnceLock;

/// The package this process belongs to (Store flavour), or None.
pub fn package_family() -> Option<&'static str> {
    static NAME: OnceLock<Option<String>> = OnceLock::new();
    NAME.get_or_init(|| unsafe {
        use windows::Win32::Storage::Packaging::Appx::GetCurrentPackageFamilyName;
        let mut buf = [0u16; 256];
        let mut len = buf.len() as u32;
        let r = GetCurrentPackageFamilyName(&mut len, Some(windows::core::PWSTR(buf.as_mut_ptr())));
        (r.0 == 0 && len > 1).then(|| String::from_utf16_lossy(&buf[..len as usize - 1]))
    })
    .as_deref()
}

/// `%LOCALAPPDATA%\Packages\<family>\LocalState`.
fn package_dir(family: &str) -> PathBuf {
    env_dir("LOCALAPPDATA").join("Packages").join(family).join("LocalState")
}

fn env_dir(var: &str) -> PathBuf {
    std::env::var_os(var)
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
}

/// `%APPDATA%\UISystem`: settings, backup, user-imported UI packs.
pub fn config_dir() -> PathBuf {
    if let Some(f) = package_family() {
        return package_dir(f).join("UISystem");
    }
    env_dir("APPDATA").join("UISystem")
}

/// `%LOCALAPPDATA%\UISystem`: caches and logs (safe to delete).
pub fn local_dir() -> PathBuf {
    if let Some(f) = package_family() {
        return package_dir(f).join("Cache");
    }
    env_dir("LOCALAPPDATA").join("UISystem")
}

pub fn backup_file() -> PathBuf {
    config_dir().join("backup.json")
}

/// Written by the app every 2 s while its pages answer; the watchdog treats a stalled one as a hang.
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

#[cfg(test)]
mod tests {
    #[test]
    fn a_plain_program_has_no_package() {
        assert_eq!(super::package_family(), None);
        assert!(super::config_dir().ends_with("UISystem"));
        assert!(super::package_dir("A.B_x").ends_with("Packages\\A.B_x\\LocalState"));
    }
}
