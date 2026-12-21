//! What the notch's pages keep for the person: notes, reminders, own links and
//! the file shelf's list of paths. One small JSON file each in
//! %APPDATA%\UISystem\notch, written whole or not at all. Theirs: uninstalling
//! leaves it alone. Never logged, never sent anywhere.

use serde_json::Value;
use std::path::PathBuf;

const NAMES: [&str; 4] = ["notes", "reminders", "links", "shelf"];
const MOST: usize = 1024 * 1024;

fn file(name: &str) -> Result<PathBuf, String> {
    if !NAMES.contains(&name) {
        return Err("unknown list".into());
    }
    Ok(uis_restore::paths::config_dir().join("notch").join(format!("{name}.json")))
}

#[tauri::command]
pub fn kept_read(name: String) -> Result<Value, String> {
    let path = file(&name)?;
    let Ok(text) = std::fs::read(&path) else { return Ok(Value::Null) };
    match crate::seal::unwrap(text).and_then(|t| serde_json::from_slice(&t).ok()) {
        Some(v) => Ok(v),
        None => {
            // Never overwritten: put aside for a look, and a new one begins.
            let _ = std::fs::rename(&path, path.with_extension("bad.json"));
            Ok(Value::Null)
        }
    }
}

#[tauri::command]
pub fn kept_write(app: tauri::AppHandle, name: String, value: Value) -> Result<(), String> {
    let path = file(&name)?;
    let bytes = serde_json::to_vec(&value).map_err(|e| e.to_string())?;
    if bytes.len() > MOST {
        return Err("That is more than fits (1 MB).".into());
    }
    let bytes = crate::seal::wrap(&bytes).ok_or("Windows could not protect the file.")?;
    uis_restore::paths::write_atomic(&path, &bytes).map_err(|e| e.to_string())?;
    // The other monitors' notches show the same.
    let _ = tauri::Emitter::emit(&app, "kept-changed", &name);
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Recent {
    pub name: String,
    pub path: String,
    pub at: i64,
}

/// The files Windows lists as recent (its Recent folder), newest first. Read
/// when the search page opens; only names and links, nothing is kept.
#[tauri::command]
pub async fn recent_files() -> Vec<Recent> {
    tauri::async_runtime::spawn_blocking(|| {
        let Some(dir) = std::env::var_os("APPDATA").map(|a| PathBuf::from(a).join("Microsoft\\Windows\\Recent")) else { return Vec::new() };
        let mut all: Vec<Recent> = std::fs::read_dir(dir)
            .map(|d| d.flatten().filter_map(|e| recent(&e)).collect())
            .unwrap_or_default();
        all.sort_by_key(|r| -r.at);
        all.truncate(60);
        all
    })
    .await
    .unwrap_or_default()
}

fn recent(e: &std::fs::DirEntry) -> Option<Recent> {
    let file = e.file_name().into_string().ok()?;
    let name = file.strip_suffix(".lnk")?;
    // Folders have no ending; web addresses and Windows' own pages are left out.
    if !name.contains('.') || name.contains("://") || name.starts_with("ms-") {
        return None;
    }
    let at = e.metadata().ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64;
    Some(Recent { name: name.to_string(), path: e.path().to_string_lossy().into_owned(), at })
}

/// Name, size and whether it is a folder, for the shelf's cards; missing files are left out.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub folder: bool,
}

#[tauri::command]
pub async fn files_info(paths: Vec<String>) -> Vec<FileInfo> {
    tauri::async_runtime::spawn_blocking(move || {
        paths
            .into_iter()
            .take(200)
            .filter_map(|p| {
                let path = PathBuf::from(&p);
                let m = std::fs::metadata(&path).ok()?;
                let name = path.file_name()?.to_string_lossy().into_owned();
                Some(FileInfo { name, size: if m.is_dir() { 0 } else { m.len() }, folder: m.is_dir(), path: p })
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_four_lists_exist() {
        for bad in ["", "../config", "config", "notes.json", "clipboard"] {
            assert!(file(bad).is_err(), "{bad}");
        }
        assert!(NAMES.iter().all(|n| file(n).unwrap().ends_with(format!("notch\\{n}.json")) || file(n).unwrap().ends_with(format!("notch/{n}.json"))));
    }
}
