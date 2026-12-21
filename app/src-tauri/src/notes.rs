//! Quick notes module: one plain-text note in the right-edge panel, kept in
//! %APPDATA%\UISystem\notes.txt. Never logged, never sent anywhere, and the
//! uninstaller keeps it (it is your writing).

const MAX: usize = 64 * 1024;

fn path() -> std::path::PathBuf {
    uis_restore::paths::config_dir().join("notes.txt")
}

#[tauri::command]
pub fn notes_read() -> String {
    std::fs::read(path()).ok().and_then(crate::seal::unwrap).and_then(|b| String::from_utf8(b).ok()).unwrap_or_default()
}

#[tauri::command]
pub fn notes_write(text: String) -> Result<(), String> {
    if text.len() > MAX {
        return Err("Notes are limited to 64 KB.".into());
    }
    let bytes = crate::seal::wrap(text.as_bytes()).ok_or("Windows could not protect the file.")?;
    uis_restore::paths::write_atomic(&path(), &bytes).map_err(|e| e.to_string())
}
