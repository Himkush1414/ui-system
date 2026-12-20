//! Quick notes module: one plain-text note in the right-edge panel, kept in
//! %APPDATA%\UISystem\notes.txt. Never logged, never sent anywhere, and the
//! uninstaller keeps it (it is your writing).

const MAX: usize = 64 * 1024;

fn path() -> std::path::PathBuf {
    uis_restore::paths::config_dir().join("notes.txt")
}

#[tauri::command]
pub fn notes_read() -> String {
    std::fs::read_to_string(path()).unwrap_or_default()
}

#[tauri::command]
pub fn notes_write(text: String) -> Result<(), String> {
    if text.len() > MAX {
        return Err("Notes are limited to 64 KB.".into());
    }
    uis_restore::paths::write_atomic(&path(), text.as_bytes()).map_err(|e| e.to_string())
}
