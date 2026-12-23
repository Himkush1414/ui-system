//! The Microsoft Store flavour: the Store alone updates the app. Nothing here
//! downloads or installs; the code that does (updater.rs) is not built.

#[derive(serde::Serialize, Default)]
pub struct Progress {
    pub stage: String,
}

pub fn possible() -> bool {
    false
}

pub fn wait_for_the_one_before() {}

pub fn start() {}

#[tauri::command]
pub fn update_progress() -> Progress {
    Progress::default()
}

#[tauri::command]
pub fn update_download() -> Result<(), String> {
    Err("The Microsoft Store keeps this app up to date.".into())
}

#[tauri::command]
pub fn update_stop() {}

#[tauri::command]
pub fn update_finish() -> Result<(), String> {
    update_download()
}
