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
    if name == "shelf" {
        tidy_pasted(&value);
    }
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
    /// What Windows calls files with this ending ("image/jxl"), if it knows.
    pub kind: Option<String>,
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
                Some(FileInfo { name, size: if m.is_dir() { 0 } else { m.len() }, folder: m.is_dir(), kind: content_type(&path), path: p })
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

/// The type Windows has for a file's ending. Only a look into its list.
fn content_type(path: &std::path::Path) -> Option<String> {
    use windows::core::{HSTRING, PCWSTR, PWSTR};
    use windows::Win32::UI::Shell::{AssocQueryStringW, ASSOCF_NOTRUNCATE, ASSOCSTR_CONTENTTYPE};
    let end = HSTRING::from(format!(".{}", path.extension()?.to_str()?));
    let mut buf = [0u16; 128];
    let mut len = buf.len() as u32;
    unsafe { AssocQueryStringW(ASSOCF_NOTRUNCATE, ASSOCSTR_CONTENTTYPE, &end, PCWSTR::null(), Some(PWSTR(buf.as_mut_ptr())), &mut len) }.ok().ok()?;
    String::from_utf16(&buf[..(len as usize).saturating_sub(1).min(buf.len())]).ok().filter(|s| !s.is_empty())
}

/// Pictures that were pasted onto the shelf: they have no file of their own,
/// so they get one here, for as long as they are on the shelf.
pub fn pasted() -> PathBuf {
    uis_restore::paths::local_dir().join("shelf")
}

fn tidy_pasted(shelf: &Value) {
    let on: Vec<&str> = shelf.as_array().map(|a| a.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
    for f in std::fs::read_dir(pasted()).into_iter().flatten().flatten() {
        if !on.iter().any(|p| std::path::Path::new(p) == f.path()) {
            let _ = std::fs::remove_file(f.path());
        }
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Pasted {
    Text(String),
    Files(Vec<String>),
}

/// "Paste" on the shelf: what is on the clipboard at this click, never else.
/// What its app marked as private stays out, as in the history.
#[tauri::command]
pub async fn shelf_paste(window: tauri::WebviewWindow) -> Result<Pasted, String> {
    use crate::clip::What;
    if !window.label().starts_with("notch-") {
        return Err("not the notch".into());
    }
    let what = tauri::async_runtime::spawn_blocking(|| crate::clip::read_now(20 * 1024 * 1024)).await.map_err(|e| e.to_string())?;
    match what.ok_or("There is nothing to paste, or its app keeps it private.")? {
        What::Text(t) if t.trim().is_empty() => Err("There is nothing to paste.".into()),
        What::Text(t) if t.len() > 100_000 => Err("That text is too long (100,000 characters).".into()),
        What::Text(t) => Ok(Pasted::Text(t)),
        What::Files(f) => Ok(Pasted::Files(f)),
        What::Image(png) => {
            let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
            let path = pasted().join(format!("Pasted {ms}.png"));
            std::fs::create_dir_all(pasted()).and_then(|_| std::fs::write(&path, png)).map_err(|e| e.to_string())?;
            Ok(Pasted::Files(vec![path.to_string_lossy().into_owned()]))
        }
    }
}

/// "Choose files" on the shelf. Only their places come back.
#[tauri::command]
pub async fn shelf_choose(window: tauri::WebviewWindow) -> Result<Vec<String>, String> {
    let owner = crate::shell::hwnd(&window).map(|h| h.0 as isize).unwrap_or(0);
    Ok(crate::uiprofile::pick_files(owner, "Put on the shelf").await?.into_iter().map(|p| p.to_string_lossy().into_owned()).collect())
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
