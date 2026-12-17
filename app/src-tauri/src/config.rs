//! `%APPDATA%\UISystem\config.json`
//!
//! The visual settings are the active UI pack's defaults, deep-merged with the
//! user's `overrides`. All design math lives in the frontend. Rust reads only
//! `general.*` (behaviour) and stores the rest as JSON.

use serde_json::{json, Value};
use std::sync::RwLock;
use tauri::{AppHandle, Emitter};

pub struct Config {
    value: RwLock<Value>,
}

pub fn defaults() -> Value {
    json!({
        "version": 1,
        "theme": "mac-classic",
        "overrides": {},
        "pinned": null,
        "general": {
            "startWithWindows": true,
            "monitors": "all",
            "hideTaskbar": true,
            "desktopFolders": false,
            "performanceMode": false,
            "checkUpdates": false
        }
    })
}

/// Recursively merge `patch` into `base`. `null` in the patch deletes a key.
pub fn merge(base: &mut Value, patch: &Value) {
    match (base, patch) {
        (Value::Object(b), Value::Object(p)) => {
            for (k, v) in p {
                if v.is_null() {
                    b.remove(k);
                } else {
                    merge(b.entry(k.clone()).or_insert(Value::Null), v);
                }
            }
        }
        (b, p) => *b = p.clone(),
    }
}

impl Config {
    pub fn load() -> Self {
        let mut v = defaults();
        let path = uis_restore::paths::config_dir().join("config.json");
        if let Ok(bytes) = std::fs::read(&path) {
            match serde_json::from_slice::<Value>(&bytes) {
                Ok(user) => merge(&mut v, &user),
                Err(e) => {
                    uis_restore::log::line("app", &format!("config.json unreadable ({e}); using defaults, kept a copy"));
                    let _ = std::fs::copy(&path, path.with_file_name("config.corrupt.json"));
                }
            }
        }
        Self { value: RwLock::new(v) }
    }

    pub fn get(&self) -> Value {
        self.value.read().unwrap().clone()
    }

    pub fn general_bool(&self, key: &str, default: bool) -> bool {
        self.value.read().unwrap()["general"][key].as_bool().unwrap_or(default)
    }

    pub fn general_str(&self, key: &str, default: &str) -> String {
        self.value.read().unwrap()["general"][key].as_str().unwrap_or(default).to_string()
    }

    /// Merge `patch`, persist, and broadcast the new config to every window.
    pub fn update(&self, app: &AppHandle, patch: &Value) -> Result<Value, String> {
        let snapshot = {
            let mut v = self.value.write().unwrap();
            merge(&mut v, patch);
            v.clone()
        };
        self.save(&snapshot)?;
        let _ = app.emit("config-changed", &snapshot);
        Ok(snapshot)
    }

    /// Replace the whole config (used by "Import profile").
    pub fn replace(&self, app: &AppHandle, new: Value) -> Result<Value, String> {
        let mut v = defaults();
        merge(&mut v, &new);
        *self.value.write().unwrap() = v.clone();
        self.save(&v)?;
        let _ = app.emit("config-changed", &v);
        Ok(v)
    }

    fn save(&self, v: &Value) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(v).map_err(|e| e.to_string())?;
        uis_restore::paths::write_atomic(&uis_restore::paths::config_dir().join("config.json"), &bytes)
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn get_config(cfg: tauri::State<'_, Config>) -> Value {
    cfg.get()
}

#[tauri::command]
pub fn set_config(app: AppHandle, cfg: tauri::State<'_, Config>, patch: Value) -> Result<Value, String> {
    let v = cfg.update(&app, &patch)?;
    if let Some(on) = patch["general"]["startWithWindows"].as_bool() {
        crate::autostart::set(on)?;
    }
    if patch.get("general").is_some() {
        // Monitors, taskbar hiding, etc. take effect immediately.
        crate::shell::ensure(&app);
        let a = app.clone();
        std::thread::spawn(move || crate::safety::sync(&a));
    }
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn merge_deep_and_delete() {
        let mut a = json!({"a": {"b": 1, "c": 2}, "d": 3});
        merge(&mut a, &json!({"a": {"b": 5, "c": null}, "e": [1]}));
        assert_eq!(a, json!({"a": {"b": 5}, "d": 3, "e": [1]}));
    }
}
