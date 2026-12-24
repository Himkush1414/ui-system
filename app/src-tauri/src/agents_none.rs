//! The Microsoft Store flavour has no Agents tab and looks at nothing: the
//! same name as in agents.rs, empty.

#[tauri::command]
pub fn agents_look() -> serde_json::Value {
    serde_json::json!({ "running": false, "projects": [] })
}
