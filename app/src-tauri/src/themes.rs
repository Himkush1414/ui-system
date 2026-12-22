//! UI packs: `themes/<id>/theme.json` + assets. Built-in packs live next to the
//! executable; user packs in `%APPDATA%\UISystem\themes`. Adding a pack is
//! dropping a folder, with no code changes. The frontend validates packs against
//! `themes/schema.json` and merges them over its defaults.

use base64::Engine;
use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackInfo {
    pub id: String,
    pub builtin: bool,
    pub dir: String,
    pub theme: Value,
}

/// Built-in packs: `<exe dir>\themes`; in development, the repository's `themes`.
pub fn builtin_dir() -> PathBuf {
    let beside = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.join("themes")));
    if let Some(d) = beside.filter(|d| d.is_dir()) {
        return d;
    }
    #[cfg(debug_assertions)]
    {
        let dev = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("themes");
        if dev.is_dir() {
            return dev;
        }
    }
    PathBuf::from("themes")
}

pub fn user_dir() -> PathBuf {
    uis_restore::paths::config_dir().join("themes")
}

fn read_dir_packs(dir: &Path, builtin: bool, out: &mut Vec<PackInfo>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let p = e.path();
        let Ok(bytes) = std::fs::read(p.join("theme.json")) else { continue };
        let Ok(theme) = serde_json::from_slice::<Value>(&bytes) else {
            uis_restore::log::line("app", &format!("pack {:?}: theme.json is not valid JSON", p.file_name()));
            continue;
        };
        let folder = p.file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default();
        if theme["id"].as_str() != Some(folder.as_str()) {
            uis_restore::log::line("app", &format!("pack {folder}: id does not match folder; skipped"));
            continue;
        }
        // A user pack never replaces a built-in pack with the same id.
        if out.iter().any(|x| x.id == folder) {
            continue;
        }
        out.push(PackInfo { id: folder, builtin, dir: p.to_string_lossy().into_owned(), theme });
    }
}

/// Open the user's packs folder in File Explorer (created if missing).
#[tauri::command(async)]
pub fn themes_open_user_dir() -> Result<(), String> {
    let dir = user_dir();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    crate::apps::shell_open(&dir.to_string_lossy(), None)
}

#[tauri::command(async)]
pub fn themes_list() -> Vec<PackInfo> {
    let mut out = Vec::new();
    read_dir_packs(&builtin_dir(), true, &mut out);
    read_dir_packs(&user_dir(), false, &mut out);
    out.sort_by_key(|p| (!p.builtin, p.id.clone()));
    out
}

/// Resolve `asset` inside pack `id`, refusing anything that escapes the folder.
pub fn asset_path(id: &str, asset: &str) -> Result<PathBuf, String> {
    if asset.contains("..") || asset.starts_with(['/', '\\']) || asset.contains(':') {
        return Err("invalid asset path".into());
    }
    let pack = themes_list().into_iter().find(|p| p.id == id).ok_or("unknown pack")?;
    let base = PathBuf::from(&pack.dir).canonicalize().map_err(|e| e.to_string())?;
    let full = base.join(asset).canonicalize().map_err(|e| e.to_string())?;
    if !full.starts_with(&base) {
        return Err("asset outside pack".into());
    }
    Ok(full)
}

/// A pack asset as a data URL (wallpapers and previews are small vector files).
#[tauri::command(async)]
pub fn theme_asset(id: String, asset: String) -> Result<String, String> {
    let path = asset_path(&id, &asset)?;
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    let mime = match path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        _ => return Err("unsupported asset type".into()),
    };
    Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}
