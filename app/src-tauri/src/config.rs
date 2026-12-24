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
        "version": crate::modules::VERSION,
        "modules": crate::modules::defaults(),
        "theme": "mac-classic",
        "overrides": {},
        "pinned": null,
        "general": {
            // Only when chosen; what is really set is read at every start.
            "startWithWindows": false,
            // After sign-in also what takes the taskbar's place (starts.rs).
            "bringAllBack": false,
            "monitors": "all",
            "desktopFolders": false,
            "performanceMode": false,
            "checkUpdates": false,
            // Other apps' notifications in the notch: only after the consent screen.
            "readNotifications": false,
            // The welcome and setup are shown until this is true.
            "firstRunDone": false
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

/// "Hide" of the notch, the dock and the top bar, taken back. True: one was on.
fn show_all(v: &mut Value) -> bool {
    let mut any = false;
    for part in ["notch", "dock", "topbar"] {
        if let Some(on) = v.pointer_mut(&format!("/overrides/{part}/away/on"))
            && *on != Value::Bool(false)
        {
            *on = Value::Bool(false);
            any = true;
        }
    }
    any
}

/// The floating dock has a button that pins it: after a recovery it is pinned,
/// so that it is there to be seen. True: it was not.
fn pin_dock(v: &mut Value) -> bool {
    match v.pointer_mut("/overrides/dock") {
        Some(Value::Object(d)) if d.get("style").is_some_and(|s| s == "window") && d.get("stay") != Some(&Value::Bool(true)) => {
            d.insert("stay".into(), Value::Bool(true));
            true
        }
        _ => false,
    }
}

impl Config {
    pub fn load() -> Self {
        let mut v = defaults();
        let path = uis_restore::paths::config_dir().join("config.json");
        if let Ok(bytes) = std::fs::read(&path) {
            match serde_json::from_slice::<Value>(&bytes) {
                Ok(mut user) => {
                    // Older settings: brought up to date once, with a copy of
                    // the old file kept next to it (config.v<N>.json).
                    let old = user["version"].as_u64().unwrap_or(1);
                    if crate::modules::migrate(&mut user) {
                        let _ = std::fs::copy(&path, path.with_file_name(format!("config.v{old}.json")));
                        if let Ok(b) = serde_json::to_vec_pretty(&user) {
                            let _ = uis_restore::paths::write_atomic(&path, &b);
                        }
                        uis_restore::log::line("app", &format!("settings migrated from version {old} to {}", crate::modules::VERSION));
                    }
                    merge(&mut v, &user)
                }
                Err(e) => {
                    uis_restore::log::line("app", &format!("config.json unreadable ({e}); using defaults, kept a copy"));
                    let _ = std::fs::copy(&path, path.with_file_name("config.corrupt.json"));
                }
            }
        }
        // After the emergency shortcut, a hang or a crash the notch, the dock and
        // the top bar are always there and to be seen, whatever they were set
        // to: nobody gets stuck with one that hides.
        let rescued = std::fs::read(crate::safety::suspended_marker()).is_ok_and(|why| why != b"off") || std::env::args().any(|a| a == "--after-crash");
        if rescued && (show_all(&mut v) | pin_dock(&mut v)) {
            uis_restore::log::line("app", "something was set to hide: shown again after the recovery");
            if let Ok(b) = serde_json::to_vec_pretty(&v) {
                let _ = uis_restore::paths::write_atomic(&path, &b);
            }
        }
        // Windows decides this one: the installer, or its own Startup page, may
        // have changed it since.
        if let Some(on) = crate::autostart::is_set() {
            v["general"]["startWithWindows"] = Value::Bool(on);
        }
        Self { value: RwLock::new(v) }
    }

    pub fn get(&self) -> Value {
        self.value.read().unwrap().clone()
    }

    pub fn general_bool(&self, key: &str, default: bool) -> bool {
        self.value.read().unwrap()["general"][key].as_bool().unwrap_or(default)
    }

    /// What the modules ask for (see modules.rs).
    pub fn plan(&self) -> crate::modules::Plan {
        crate::modules::plan(&crate::starts::without(self.get(), crate::starts::held()))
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
        self.say(app);
        Ok(snapshot)
    }

    /// Every page gets the settings as they are now.
    pub fn say(&self, app: &AppHandle) {
        let _ = app.emit("config-changed", crate::starts::told(self.get()));
    }

    /// Replace one top-level key exactly (no merge), persist, broadcast.
    pub fn set_key(&self, app: &AppHandle, key: &str, value: Value) -> Result<Value, String> {
        let snapshot = {
            let mut v = self.value.write().unwrap();
            v[key] = value;
            v.clone()
        };
        self.save(&snapshot)?;
        self.say(app);
        Ok(snapshot)
    }

    /// Replace the whole config (used by "Import profile").
    pub fn replace(&self, app: &AppHandle, new: Value) -> Result<Value, String> {
        let mut v = defaults();
        merge(&mut v, &new);
        *self.value.write().unwrap() = v.clone();
        self.save(&v)?;
        crate::starts::hold(Default::default());
        self.say(app);
        Ok(v)
    }

    /// Turned on again after Off: nothing starts hidden.
    pub fn show_all(&self) {
        let mut v = self.value.write().unwrap();
        if show_all(&mut v) {
            let snapshot = v.clone();
            drop(v);
            let _ = self.save(&snapshot);
        }
    }

    fn save(&self, v: &Value) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(v).map_err(|e| e.to_string())?;
        uis_restore::paths::write_atomic(&uis_restore::paths::config_dir().join("config.json"), &bytes)
            .map_err(|e| e.to_string())
    }
}

/// Run `f` on the main thread after the current event has been handled.
pub fn later_on_main(app: &AppHandle, f: impl FnOnce(&AppHandle) + Send + 'static) {
    let a = app.clone();
    std::thread::spawn(move || {
        let b = a.clone();
        let _ = a.run_on_main_thread(move || f(&b));
    });
}

#[tauri::command]
pub fn get_config(cfg: tauri::State<'_, Config>) -> Value {
    crate::starts::told(cfg.get())
}

#[tauri::command]
pub fn set_config(app: AppHandle, cfg: tauri::State<'_, Config>, patch: Value) -> Result<Value, String> {
    let before = cfg.get();
    // What still waited since the start was not there: switching it on now asks.
    let was = cfg.plan();
    crate::starts::moved(&patch);
    let v = cfg.update(&app, &patch)?;
    // The Dock starts replacing the taskbar while UI is on: "Keep these
    // changes?" (15 s); anything but Keep puts the modules back as they were.
    let now = cfg.plan();
    if !was.hide_taskbar && now.hide_taskbar && !crate::safety::is_suspended() {
        let old = before["modules"].clone();
        crate::confirm::ask_then(&app, "the Dock now replaces the taskbar", move |a| {
            let cfg = tauri::Manager::state::<Config>(a);
            // Replaced in one step: the old modules come back exactly.
            let _ = cfg.set_key(a, "modules", old);
            uis_restore::log::line("app", "modules reverted (not confirmed)");
            later_on_main(a, crate::modules::apply);
        });
    }
    if patch["overrides"].get("wallpaper").is_some() || patch["overrides"].get("appearance").is_some() {
        crate::wallpaper::refresh();
    }
    // Recording switched off: what it recorded goes too (PRIVACY.md).
    if patch["overrides"]["notch"]["clipboard"]["on"] == false {
        crate::clip::forget();
    }
    if patch["overrides"]["notch"]["screentime"]["on"] == false {
        crate::screentime::forget();
    }
    if let Some(on) = patch["general"]["startWithWindows"].as_bool() {
        crate::autostart::set(on)?;
    }
    // Windows are created and destroyed on the main thread, but not inside this
    // call: building a WebView window while a synchronous command (or the
    // single-instance callback) holds the event loop deadlocks on Windows.
    // Called from the main thread, run_on_main_thread runs its closure at once
    // (tauri-runtime-wry), so it is queued from a helper thread instead.
    if patch.get("modules").is_some() || patch["general"].get("readNotifications").is_some() {
        // A module on or off: create or remove what it needs, in a safe order.
        later_on_main(&app, crate::modules::apply);
    } else if patch.get("general").is_some() {
        // Monitors etc. take effect immediately.
        later_on_main(&app, crate::shell::ensure);
    }
    if patch["overrides"].get("launcher").is_some() {
        // A new hotkey for the search launcher.
        later_on_main(&app, crate::launcher::refresh);
    }
    if patch["overrides"].get("appGrid").is_some() {
        later_on_main(&app, crate::grid::refresh);
    }
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn what_hides_is_shown_again_and_nothing_else_changes() {
        let mut a = json!({ "overrides": { "notch": { "away": { "on": true, "show": 150 }, "size": 1 } } });
        assert!(show_all(&mut a));
        assert_eq!(a, json!({ "overrides": { "notch": { "away": { "on": false, "show": 150 }, "size": 1 } } }));
        assert!(!show_all(&mut a));
        let mut b = json!({ "overrides": { "dock": { "away": { "on": true, "leave": 900 }, "position": "left" }, "topbar": { "away": { "on": true } } } });
        assert!(show_all(&mut b));
        assert_eq!(b, json!({ "overrides": { "dock": { "away": { "on": false, "leave": 900 }, "position": "left" }, "topbar": { "away": { "on": false } } } }));
        for mut other in [json!({}), json!({ "overrides": null }), json!({ "overrides": { "notch": { "away": 3 } } })] {
            let before = other.clone();
            assert!(!show_all(&mut other) && other == before);
        }
    }

    #[test]
    fn after_a_recovery_the_floating_dock_is_pinned() {
        let mut a = json!({ "overrides": { "dock": { "style": "window", "stay": false, "gap": 1 } } });
        assert!(pin_dock(&mut a) && !pin_dock(&mut a));
        assert_eq!(a, json!({ "overrides": { "dock": { "style": "window", "stay": true, "gap": 1 } } }));
        assert!(!pin_dock(&mut json!({ "overrides": { "dock": { "style": "glass" } } })), "the others have no such button");
    }

    #[test]
    fn merge_deep_and_delete() {
        let mut a = json!({"a": {"b": 1, "c": 2}, "d": 3});
        merge(&mut a, &json!({"a": {"b": 5, "c": null}, "e": [1]}));
        assert_eq!(a, json!({"a": {"b": 5}, "d": 3, "e": [1]}));
    }
}
