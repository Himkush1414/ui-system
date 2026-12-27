//! UI profiles (not browser profiles, see profiles.rs): export the look (modules, UI pack, your changes) to a file and
//! import one. A profile never holds anything personal or tied to this PC:
//! no wallpaper path, no pinned apps, nothing that names your apps (their order,
//! per-app sizes, folders);
//! importing keeps this PC's own. Files are picked with Windows' own Open
//! and Save dialogs; logs never name the file.

use crate::config::Config;
use crate::APP_NAME;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

pub const KIND: &str = "ui-profile";
const MAX_BYTES: usize = 1 << 20;

/// Settings that stay on this PC (never exported, kept on import): paths, apps
/// and places, and every choice to record or to ask the network. Someone
/// else's profile can never switch those on.
const LOCAL: &[&[&str]] = &[
    &["appearance", "wallpaper"],
    &["dock", "appScale"],
    // Which apps there are, and what is in the docks' folders and groups.
    &["dock", "order"],
    &["dock", "window", "folder"],
    &["dock", "window", "folderName"],
    &["dock", "pro", "folder"],
    &["dock", "pro", "folderName"],
    &["dock", "aura", "groups"],
    &["topbar", "window", "order"],
    &["notch", "clipboard"],
    &["notch", "weather"],
    &["notch", "screentime"],
    &["notch", "agents"],
    &["notch", "picture"],
    &["wallpaper", "source"],
    &["side", "apps"],
];

/// Takes the setting at `path` out of `overrides`; a group left empty stays.
fn take(overrides: &mut Value, path: &[&str]) {
    let Some((last, groups)) = path.split_last() else { return };
    let mut at = overrides;
    for g in groups {
        let Some(next) = at.get_mut(*g) else { return };
        at = next;
    }
    if let Some(o) = at.as_object_mut() {
        o.remove(*last);
    }
}

/// Puts `v` at `path`; what is not a group on the way becomes one.
fn put(overrides: &mut Value, path: &[&str], v: Value) {
    let mut at = overrides;
    for key in path {
        if !at.is_object() {
            *at = json!({});
        }
        at = &mut at[*key];
    }
    *at = v;
}

/// The profile for a config.
pub fn to_profile(cfg: &Value) -> Value {
    let mut overrides = cfg["overrides"].clone();
    for path in LOCAL {
        take(&mut overrides, path);
    }
    json!({
        "kind": KIND,
        "version": crate::modules::VERSION,
        "modules": cfg["modules"],
        "theme": cfg["theme"],
        "overrides": overrides,
    })
}

/// The config after importing `text` over `current`, or a message for the
/// person (plain words, no codes).
pub fn from_profile(current: &Value, text: &str) -> Result<Value, String> {
    let not_one = format!("That file is not a {APP_NAME} profile.");
    if text.len() > MAX_BYTES {
        return Err(format!("That file is too large to be a {APP_NAME} profile."));
    }
    let mut p: Value = serde_json::from_str(text).map_err(|_| not_one.clone())?;
    if p["kind"] != json!(KIND) {
        return Err(not_one);
    }
    if p["version"].as_u64().unwrap_or(1) > crate::modules::VERSION {
        return Err(format!("This profile comes from a newer version of {APP_NAME}. Update {APP_NAME}, then import it again."));
    }
    let ok = (p["modules"].is_object() || p["modules"].is_null())
        && (p["overrides"].is_object() || p["overrides"].is_null())
        && (p["theme"].is_string() || p["theme"].is_null());
    if !ok {
        return Err("That profile is damaged: some of its settings have the wrong form.".into());
    }
    crate::modules::migrate(&mut p);
    let mut next = current.clone();
    for k in ["modules", "theme", "overrides"] {
        if !p[k].is_null() {
            next[k] = p[k].clone();
        }
    }
    // This PC's own settings stay.
    for path in LOCAL {
        take(&mut next["overrides"], path);
        if let Some(mine) = current.pointer(&format!("/overrides/{}", path.join("/"))).filter(|v| !v.is_null()) {
            put(&mut next["overrides"], path, mine.clone());
        }
    }
    Ok(next)
}

// ------------------------------------------------------------ Windows dialogs

#[cfg(windows)]
fn pick(owner: isize, save: bool, only: Option<(&str, &str, &str)>, many: bool) -> Result<Vec<std::path::PathBuf>, String> {
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
    use windows::Win32::UI::Shell::{FileOpenDialog, FileSaveDialog, IFileDialog, IFileOpenDialog, IFileSaveDialog, FOS_ALLOWMULTISELECT, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FOS_OVERWRITEPROMPT, FOS_PICKFOLDERS, SIGDN_FILESYSPATH};
    use windows::core::Interface;
    const CANCELLED: i32 = 0x800704C7u32 as i32; // HRESULT_FROM_WIN32(ERROR_CANCELLED)
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let d: IFileDialog = if save {
            CoCreateInstance::<_, IFileSaveDialog>(&FileSaveDialog, None, CLSCTX_INPROC_SERVER).and_then(|d| d.cast()).map_err(|e| e.to_string())?
        } else {
            CoCreateInstance::<_, IFileOpenDialog>(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).and_then(|d| d.cast()).map_err(|e| e.to_string())?
        };
        let kind: Vec<u16> = only.map_or(format!("{APP_NAME} profile (*.json)\0"), |(_, k, _)| format!("{k}\0")).encode_utf16().collect();
        let spec: Vec<u16> = only.map_or("*.json\0".into(), |(_, _, s)| format!("{s}\0")).encode_utf16().collect();
        let filters = [COMDLG_FILTERSPEC { pszName: PCWSTR(kind.as_ptr()), pszSpec: PCWSTR(spec.as_ptr()) }];
        // No file types: a folder is wanted.
        let folder = only.is_some_and(|(_, _, s)| s.is_empty());
        if !folder {
            let _ = d.SetFileTypes(&filters);
        }
        if let Some((title, _, _)) = only {
            let _ = d.SetTitle(&HSTRING::from(title));
        } else if save {
            let _ = d.SetDefaultExtension(w!("json"));
            let _ = d.SetTitle(&HSTRING::from(format!("Export {APP_NAME} profile")));
            let _ = d.SetFileName(&HSTRING::from(format!("{APP_NAME} profile.json")));
        } else {
            let _ = d.SetTitle(&HSTRING::from(format!("Import {APP_NAME} profile")));
        }
        let opts = d.GetOptions().map_err(|e| e.to_string())?;
        let extra = if save { FOS_OVERWRITEPROMPT } else { FOS_FILEMUSTEXIST };
        let extra = if folder { FOS_PICKFOLDERS } else { extra };
        let extra = if many { extra | FOS_ALLOWMULTISELECT } else { extra };
        let _ = d.SetOptions(opts | FOS_FORCEFILESYSTEM | extra);
        let owner = (owner != 0).then_some(HWND(owner as *mut _));
        if let Err(e) = d.Show(owner) {
            return if e.code().0 == CANCELLED { Ok(vec![]) } else { Err(e.message().to_string()) };
        }
        let items = if many {
            let all = d.cast::<IFileOpenDialog>().and_then(|d| d.GetResults()).map_err(|e| e.to_string())?;
            (0..all.GetCount().unwrap_or(0).min(100)).filter_map(|i| all.GetItemAt(i).ok()).collect()
        } else {
            vec![d.GetResult().map_err(|e| e.to_string())?]
        };
        let mut paths = Vec::new();
        for item in items {
            let raw = item.GetDisplayName(SIGDN_FILESYSPATH).map_err(|e| e.to_string())?;
            paths.extend(raw.to_string().ok().map(std::path::PathBuf::from));
            CoTaskMemFree(Some(raw.0 as *const _));
        }
        Ok(paths)
    }
}

/// Run the dialog on a thread of its own (COM, its own message loop), owned
/// by the Settings window.
async fn ask(app: &AppHandle, save: bool) -> Result<Option<std::path::PathBuf>, String> {
    let owner = settings_window(app);
    dialog(move || pick(owner, save, None, false)).await.map(|p| p.into_iter().next())
}

/// A folder instead of a file.
pub async fn pick_folder(app: &AppHandle, title: &str) -> Result<Option<std::path::PathBuf>, String> {
    pick_file(app, title, "", "").await
}

/// Windows' Open dialog for other parts of the app.
pub async fn pick_file(app: &AppHandle, title: &str, kind: &str, spec: &str) -> Result<Option<std::path::PathBuf>, String> {
    let (title, kind, spec) = (title.to_string(), kind.to_string(), spec.to_string());
    let owner = settings_window(app);
    dialog(move || pick(owner, false, Some((&title, &kind, &spec)), false)).await.map(|p| p.into_iter().next())
}

/// The same for several files of any kind, in front of the window that asks.
pub async fn pick_files(owner: isize, title: &str) -> Result<Vec<std::path::PathBuf>, String> {
    let title = title.to_string();
    dialog(move || pick(owner, false, Some((&title, "All files", "*.*")), true)).await
}

fn settings_window(app: &AppHandle) -> isize {
    app.get_webview_window("settings").and_then(|w| crate::shell::hwnd(&w)).map(|h| h.0 as isize).unwrap_or(0)
}

async fn dialog(pick: impl FnOnce() -> Result<Vec<std::path::PathBuf>, String> + Send + 'static) -> Result<Vec<std::path::PathBuf>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(pick());
    });
    tauri::async_runtime::spawn_blocking(move || rx.recv().unwrap_or_else(|_| Err("the file dialog closed unexpectedly".into())))
        .await
        .map_err(|e| e.to_string())?
}

/// Debug builds: open the Export dialog and say how it ended.
#[cfg(debug_assertions)]
pub async fn dev_dialog(app: &AppHandle) -> String {
    match ask(app, true).await {
        Ok(None) => "cancelled".into(),
        Ok(Some(_)) => "chosen".into(),
        Err(e) => format!("error {e}"),
    }
}

/// Export: returns the file's name (not its folder), or None if cancelled.
#[tauri::command]
pub async fn profile_export(app: AppHandle) -> Result<Option<String>, String> {
    let Some(path) = ask(&app, true).await? else { return Ok(None) };
    export_to(&app, &path)?;
    Ok(path.file_name().map(|n| n.to_string_lossy().into_owned()))
}

pub fn export_to(app: &AppHandle, path: &std::path::Path) -> Result<(), String> {
    let cfg = app.state::<Config>().get();
    let bytes = serde_json::to_vec_pretty(&to_profile(&cfg)).map_err(|e| e.to_string())?;
    std::fs::write(path, bytes).map_err(|e| format!("The profile could not be saved there ({e})."))?;
    uis_restore::log::line("app", "profile exported");
    Ok(())
}

/// Import: returns the settings before it (for Undo), or None if cancelled.
/// If the profile makes the Dock replace the taskbar while UI is on, "Keep
/// these changes?" asks first; no answer puts the old settings back.
#[tauri::command]
pub async fn profile_import(app: AppHandle) -> Result<Option<Value>, String> {
    let Some(path) = ask(&app, false).await? else { return Ok(None) };
    import_from(&app, &path).map(Some)
}

/// Import a profile file; returns the settings from before it.
pub fn import_from(app: &AppHandle, path: &std::path::Path) -> Result<Value, String> {
    let text = std::fs::read_to_string(path).map_err(|_| "That file could not be read.".to_string())?;
    let cfg = app.state::<Config>();
    let before = cfg.get();
    let next = from_profile(&before, &text)?;
    // A copy of the settings before, next to config.json (ours, replaced each time).
    if let Ok(b) = serde_json::to_vec_pretty(&before) {
        let _ = uis_restore::paths::write_atomic(&uis_restore::paths::config_dir().join("config.before-import.json"), &b);
    }
    cfg.replace(app, next.clone())?;
    uis_restore::log::line("app", "profile imported");
    settle(app, &before, &next);
    Ok(before)
}

/// Undo an import: the settings from before it, exactly.
#[tauri::command]
pub fn profile_undo(app: AppHandle, before: Value) -> Result<(), String> {
    let cfg = app.state::<Config>();
    let now = cfg.get();
    cfg.replace(&app, before.clone())?;
    uis_restore::log::line("app", "profile import undone");
    settle(&app, &now, &before);
    Ok(())
}

/// Windows follows the new modules; a newly replaced taskbar asks first.
fn settle(app: &AppHandle, before: &Value, after: &Value) {
    let (was, now) = (crate::modules::plan(before), crate::modules::plan(after));
    crate::config::later_on_main(app, crate::modules::apply);
    if !was.hide_taskbar && now.hide_taskbar && !crate::safety::is_suspended() {
        let old = before.clone();
        crate::confirm::ask_then(app, "a profile makes the Dock replace the taskbar", move |a| {
            let _ = a.state::<Config>().replace(a, old);
            uis_restore::log::line("app", "profile reverted (not confirmed)");
            crate::config::later_on_main(a, crate::modules::apply);
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> Value {
        json!({
            "version": crate::modules::VERSION,
            "modules": crate::modules::defaults(),
            "theme": "mac-classic",
            "pinned": ["C:\\Apps\\editor.exe"],
            "general": { "startWithWindows": true, "firstRunDone": true },
            "overrides": {
                "appearance": { "mode": "dark", "wallpaper": "C:\\Users\\someone\\Pictures\\a.jpg" },
                "dock": { "position": "left", "appScale": { "editor.exe": 1.2 }, "order": [{ "k": "C:\\Apps\\editor.exe" }], "window": { "clock": "analog", "folder": [{ "key": "C:\\Apps\\editor.exe" }] }, "pro": { "folderName": "Someone's things" } },
                "topbar": { "window": { "order": ["C:\\Apps\\editor.exe"], "tabs": true } },
                "notch": { "style": "floating", "weather": { "on": true, "place": "Smalltown" }, "clipboard": { "on": false } }
            }
        })
    }

    #[test]
    fn export_holds_nothing_personal() {
        let p = to_profile(&cfg());
        let text = p.to_string();
        assert_eq!(p["kind"], json!(KIND));
        assert!(!text.contains("someone") && !text.contains("editor.exe") && !text.contains("a.jpg") && !text.contains("Smalltown") && !text.contains("clipboard"), "{text}");
        assert!(p.get("pinned").is_none() && p.get("general").is_none());
        assert!(!text.contains("Someone"), "{text}");
        let o = &p["overrides"];
        assert_eq!((&o["dock"]["position"], &o["dock"]["window"], &o["topbar"]["window"]), (&json!("left"), &json!({ "clock": "analog" }), &json!({ "tabs": true })));
    }

    #[test]
    fn import_round_trips_and_keeps_this_pcs_own() {
        let mine = cfg();
        let mut other = cfg();
        other["overrides"]["dock"]["position"] = json!("right");
        other["modules"]["topBar"]["enabled"] = json!(false);
        other["overrides"]["appearance"]["wallpaper"] = json!("D:\\elsewhere.jpg");
        let text = to_profile(&other).to_string();
        let next = from_profile(&mine, &text).unwrap();
        assert_eq!(next["overrides"]["dock"]["position"], json!("right"));
        assert_eq!(next["modules"]["topBar"]["enabled"], json!(false));
        assert_eq!(next["overrides"]["appearance"]["wallpaper"], mine["overrides"]["appearance"]["wallpaper"]);
        assert_eq!(next["overrides"]["dock"]["appScale"], mine["overrides"]["dock"]["appScale"]);
        assert_eq!(next["overrides"]["dock"]["order"], mine["overrides"]["dock"]["order"]);
        assert_eq!(next["overrides"]["dock"]["window"], mine["overrides"]["dock"]["window"]);
        assert_eq!(next["pinned"], mine["pinned"]);
        assert_eq!(next["general"], mine["general"]);
        // Someone else's apps, put into the file by hand, do not come in.
        let hand = r#"{"kind":"ui-profile","overrides":{"dock":{"order":[{"k":"x"}],"window":{"folder":[{"key":"x"}]}}}}"#;
        assert_eq!(from_profile(&json!({ "overrides": {} }), hand).unwrap()["overrides"]["dock"], json!({ "window": {} }));
    }

    #[test]
    fn a_profile_never_switches_recording_on() {
        let mine = cfg();
        let bad = r#"{"kind":"ui-profile","overrides":{"notch":{"style":"attached","clipboard":{"on":true,"remember":true},"screentime":{"on":true},"weather":{"on":true,"place":"x"}}}}"#;
        let n = &from_profile(&mine, bad).unwrap()["overrides"]["notch"];
        assert_eq!((&n["style"], &n["clipboard"], &n["weather"], n.get("screentime")), (&json!("attached"), &mine["overrides"]["notch"]["clipboard"], &mine["overrides"]["notch"]["weather"], None));
        // Wrong forms inside are replaced, not tripped over.
        assert!(from_profile(&mine, r#"{"kind":"ui-profile","overrides":{"notch":5,"dock":[],"appearance":"x"}}"#).is_ok());
    }

    #[test]
    fn import_refuses_what_is_not_a_profile() {
        let mine = cfg();
        assert!(from_profile(&mine, "not json").unwrap_err().contains("not a Dream UI profile"));
        assert!(from_profile(&mine, r#"{"theme":"x"}"#).unwrap_err().contains("not a Dream UI profile"));
        assert!(from_profile(&mine, r#"{"kind":"ui-profile","version":99}"#).unwrap_err().contains("newer version"));
        assert!(from_profile(&mine, r#"{"kind":"ui-profile","modules":[1]}"#).unwrap_err().contains("damaged"));
        assert!(from_profile(&mine, &"x".repeat(MAX_BYTES + 1)).unwrap_err().contains("too large"));
    }
}
