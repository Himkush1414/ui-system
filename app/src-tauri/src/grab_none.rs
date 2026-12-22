//! The Microsoft Store flavour has no grab gesture: no mouse hook, no sent
//! mouse input (docs/STORE-READINESS.md). The same names as grab.rs, empty.

#[cfg(debug_assertions)]
pub static DRY_RUN: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(debug_assertions)]
pub fn is_on() -> bool {
    false
}

#[tauri::command]
pub fn grab_set(hold_ms: Option<u32>) {
    let _ = hold_ms;
}

pub fn cancel() {}
