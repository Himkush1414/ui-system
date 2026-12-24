//! Pictures of someone's own behind the notch. They choose a file; the page
//! makes it small and hands over a new JPEG, so nothing else of the file is kept.
//! A few of them lie in %APPDATA%\UISystem\pictures, readable by this Windows
//! user only (seal.rs), and go with the app. Windows' own wallpaper is never
//! read here, nothing is sent, and an exported profile does not hold them.

use base64::Engine;
use std::path::PathBuf;

/// How many are kept, and how large one may be.
const MOST: usize = 4;
const LARGEST: usize = 3 * 1024 * 1024;
const KIND: &str = "data:image/jpeg;base64,";

fn dir() -> PathBuf {
    uis_restore::paths::config_dir().join("pictures")
}

/// Names are ours: sixteen hex digits, so one can never point elsewhere.
fn known(id: &str) -> bool {
    id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn bytes_of(data: &str) -> Result<Vec<u8>, String> {
    let text = data.strip_prefix(KIND).ok_or("That is not a picture.")?;
    if text.len() > LARGEST * 4 / 3 + 4 {
        return Err("That picture is too large.".into());
    }
    let b = base64::engine::general_purpose::STANDARD.decode(text).map_err(|_| "That is not a picture.")?;
    if b.starts_with(&[0xff, 0xd8, 0xff]) { Ok(b) } else { Err("That is not a picture.".into()) }
}

fn name_of(b: &[u8]) -> String {
    // FNV-1a: only a name, the same picture has the same one.
    format!("{:016x}", b.iter().fold(0xcbf2_9ce4_8422_2325u64, |h, x| (h ^ *x as u64).wrapping_mul(0x0100_0000_01b3)))
}

fn list_in(dir: &std::path::Path) -> Vec<String> {
    let mut all: Vec<(std::time::SystemTime, String)> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|f| {
            let name = f.file_name().to_string_lossy().strip_suffix(".bin")?.to_string();
            known(&name).then(|| (f.metadata().and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH), name))
        })
        .collect();
    all.sort();
    all.into_iter().map(|(_, n)| n).collect()
}

fn add_in(dir: &std::path::Path, data: &str) -> Result<String, String> {
    let b = bytes_of(data)?;
    let id = name_of(&b);
    let all = list_in(dir);
    if !all.contains(&id) && all.len() >= MOST {
        return Err(format!("There are {MOST} already. Remove one first."));
    }
    let sealed = crate::seal::always(&b).ok_or("Windows could not protect the file.")?;
    uis_restore::paths::write_atomic(&dir.join(format!("{id}.bin")), &sealed).map_err(|_| "The picture could not be saved.".to_string())?;
    Ok(id)
}

fn only_ours(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label().starts_with("notch-") { Ok(()) } else { Err("not the notch".into()) }
}

#[tauri::command]
pub async fn back_add(window: tauri::WebviewWindow, data: String) -> Result<String, String> {
    only_ours(&window)?;
    let d = dir();
    std::fs::create_dir_all(&d).map_err(|_| "The picture could not be saved.".to_string())?;
    add_in(&d, &data)
}

#[tauri::command]
pub async fn back_list(window: tauri::WebviewWindow) -> Result<Vec<String>, String> {
    only_ours(&window)?;
    Ok(list_in(&dir()))
}

/// None: it is gone, and the notch is as it was.
#[tauri::command]
pub async fn back_read(window: tauri::WebviewWindow, id: String) -> Result<Option<String>, String> {
    only_ours(&window)?;
    if !known(&id) {
        return Ok(None);
    }
    let read = || crate::seal::unwrap(std::fs::read(dir().join(format!("{id}.bin"))).ok()?);
    Ok(read().map(|b| format!("{KIND}{}", base64::engine::general_purpose::STANDARD.encode(b))))
}

#[tauri::command]
pub async fn back_remove(window: tauri::WebviewWindow, id: String) -> Result<(), String> {
    only_ours(&window)?;
    if known(&id) {
        let _ = std::fs::remove_file(dir().join(format!("{id}.bin")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_jpegs_of_a_size_and_only_a_few() {
        let at = std::env::temp_dir().join(format!("uis-backs-{}", std::process::id()));
        std::fs::create_dir_all(&at).unwrap();
        let jpeg = |n: u8| format!("{KIND}{}", base64::engine::general_purpose::STANDARD.encode([0xff, 0xd8, 0xff, n]));
        for bad in ["", "http://x/a.jpg", "data:image/svg+xml;base64,AAAA", "data:image/jpeg;base64,%%%", "data:image/jpeg;base64,AAAA"] {
            assert!(add_in(&at, bad).is_err(), "{bad}");
        }
        assert!(bytes_of(&format!("{KIND}{}", "A".repeat(LARGEST * 4 / 3 + 8))).is_err());
        let first = add_in(&at, &jpeg(0)).unwrap();
        assert!(known(&first));
        assert_eq!(add_in(&at, &jpeg(0)).unwrap(), first, "the same picture is kept once");
        for n in 1..MOST as u8 {
            add_in(&at, &jpeg(n)).unwrap();
        }
        assert_eq!(list_in(&at).len(), MOST);
        assert!(add_in(&at, &jpeg(99)).is_err() && add_in(&at, &jpeg(0)).is_ok());
        // Nothing of what is written can be read as a picture by others.
        let raw = std::fs::read(at.join(format!("{first}.bin"))).unwrap();
        assert!(!raw.starts_with(&[0xff, 0xd8, 0xff]) && crate::seal::unwrap(raw).unwrap()[3] == 0);
        for bad in ["..", "../../x", "ABCDEF0123456789", "0123", ""] {
            assert!(!known(bad), "{bad}");
        }
        std::fs::remove_dir_all(at).unwrap();
    }
}
