//! A still picture of the live wallpaper on Windows' lock screen: only when the
//! person asks for it. Windows allows no moving pictures there.
//!
//! This is the one thing of ours that Windows keeps, so it is handled like the
//! taskbar: the picture from before is saved first, and it comes back when the
//! option, the module or the whole app is switched off, and before an uninstall
//! (`--restore-lock-screen`). While Windows Spotlight is on we change nothing,
//! because no app can switch Spotlight on again.

use std::path::{Path, PathBuf};
use windows::core::{w, HSTRING};
use windows::Storage::Streams::DataReader;
use windows::Storage::StorageFile;
use windows::System::UserProfile::LockScreen;

fn folder() -> PathBuf {
    uis_restore::paths::config_dir().join("lockscreen")
}

fn marker() -> PathBuf {
    folder().join("before.json")
}

pub fn is_ours() -> bool {
    marker().is_file()
}

/// Windows chooses the pictures itself (read only).
fn spotlight() -> bool {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let (mut v, mut n) = (0u32, 4u32);
    unsafe { RegGetValueW(HKEY_CURRENT_USER, w!("Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager"), w!("RotatingLockScreenEnabled"), RRF_RT_REG_DWORD, None, Some(&mut v as *mut _ as *mut _), Some(&mut n)) }.is_ok() && v == 1
}

fn plain(e: windows::core::Error) -> String {
    e.message()
}

fn use_file(p: &Path) -> Result<(), String> {
    let f = StorageFile::GetFileFromPathAsync(&HSTRING::from(p)).and_then(|a| a.join()).map_err(plain)?;
    LockScreen::SetImageFileAsync(&f).and_then(|a| a.join()).map_err(plain)
}

/// The picture there now, as bytes.
fn current() -> Result<Vec<u8>, String> {
    let s = LockScreen::GetImageStream().map_err(plain)?;
    let size = s.Size().map_err(plain)?;
    if size == 0 || size > 64 << 20 {
        return Err("Windows did not say which picture is there now.".into());
    }
    let r = DataReader::CreateDataReader(&s.GetInputStreamAt(0).map_err(plain)?).map_err(plain)?;
    r.LoadAsync(size as u32).and_then(|a| a.join()).map_err(plain)?;
    let mut b = vec![0u8; size as usize];
    r.ReadBytes(&mut b).map_err(plain)?;
    Ok(b)
}

/// Put this picture there; the one from before is saved the first time.
pub fn set(png: &[u8]) -> Result<(), String> {
    if !is_ours() {
        if spotlight() {
            return Err("Windows Spotlight chooses your lock screen, and no app can switch it back on afterwards. Choose \"Picture\" under Windows Settings > Personalization > Lock screen first.".into());
        }
        let before = current()?;
        let name = if before.starts_with(&[0xFF, 0xD8]) { "before.jpg" } else { "before.png" };
        let e = |e: std::io::Error| e.to_string();
        uis_restore::paths::write_atomic(&folder().join(name), &before).map_err(e)?;
        uis_restore::paths::write_atomic(&marker(), serde_json::json!({ "file": name }).to_string().as_bytes()).map_err(e)?;
    }
    // Windows ignores a file of the same name as the last one.
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let ours = folder().join(format!("still-{now}.png"));
    std::fs::write(&ours, png).map_err(|e| e.to_string())?;
    let r = use_file(&ours);
    tidy(r.is_ok().then_some(&ours));
    uis_restore::log::line("app", &format!("wallpaper: lock screen picture {}", if r.is_ok() { "set" } else { "refused by Windows" }));
    r
}

/// Our earlier stills go; the picture from before never does.
fn tidy(keep: Option<&PathBuf>) {
    for e in std::fs::read_dir(folder()).into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy().starts_with("still-") && Some(&e.path()) != keep {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

/// The picture from before, back again. The marker stays until it is there.
pub fn restore() -> Result<(), String> {
    let Ok(text) = std::fs::read(marker()) else { return Ok(()) };
    let v: serde_json::Value = serde_json::from_slice(&text).unwrap_or_default();
    let name = v["file"].as_str().filter(|n| ["before.jpg", "before.png"].contains(n)).unwrap_or("before.jpg");
    use_file(&folder().join(name))?;
    let _ = std::fs::remove_file(marker());
    tidy(None);
    uis_restore::log::line("app", "wallpaper: lock screen picture from before is back");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Reads only: what `set` would save first. Changes nothing.
    #[test]
    #[ignore]
    fn the_picture_from_before_can_be_read() {
        unsafe { windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED).unwrap() };
        println!("spotlight: {}", spotlight());
        let r = current();
        println!("picture: {:?}", r.as_ref().map(|b| (b.len(), b.starts_with(&[0xFF, 0xD8]) || crate::picture::is_png(b))));
    }
}
