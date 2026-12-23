//! Search launcher module (Spotlight-style): a global hotkey opens a glass
//! search box over the screen with the pointer. It finds apps (the shell's
//! Apps folder: every Start menu app, desktop or packaged), UI's own
//! settings, Windows Settings pages, and does sums. Off by default; it never
//! touches the taskbar. Turning it off unregisters the hotkey and closes its
//! window: nothing is left.

use serde::Serialize;
use std::sync::Mutex;
use std::thread::JoinHandle;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN, VK_SPACE};
use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_HOTKEY, WM_QUIT, WM_USER};
use windows::Win32::System::Threading::GetCurrentThreadId;

const LABEL: &str = "launcher";

/// The hotkey choices offered in Settings (`overrides.launcher.hotkey`).
pub const HOTKEYS: &[&str] = &["alt+space", "ctrl+space", "ctrl+alt+space", "ctrl+shift+space"];
pub const DEFAULT_HOTKEY: &str = "alt+space";

/// `"ctrl+alt+space"` -> modifiers and key. Only the offered choices.
pub fn parse_hotkey(s: &str) -> Option<(HOT_KEY_MODIFIERS, u32)> {
    if !HOTKEYS.contains(&s) {
        return None;
    }
    let mut mods = HOT_KEY_MODIFIERS(0);
    for part in s.split('+') {
        match part {
            "ctrl" => mods |= MOD_CONTROL,
            "alt" => mods |= MOD_ALT,
            "shift" => mods |= MOD_SHIFT,
            "win" => mods |= MOD_WIN,
            "space" => {}
            _ => return None,
        }
    }
    Some((mods, VK_SPACE.0 as u32))
}

#[derive(Serialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LauncherState {
    pub on: bool,
    pub hotkey: String,
    /// False when another app already uses that key.
    pub registered: bool,
}

struct Running {
    thread_id: u32,
    handle: JoinHandle<()>,
}

static RUNNING: Mutex<Option<Running>> = Mutex::new(None);
static STATE: Mutex<Option<LauncherState>> = Mutex::new(None);

fn chosen_hotkey(app: &AppHandle) -> String {
    let cfg = app.state::<crate::config::Config>().get();
    let k = cfg["overrides"]["launcher"]["hotkey"].as_str().unwrap_or(DEFAULT_HOTKEY).to_string();
    if HOTKEYS.contains(&k.as_str()) { k } else { DEFAULT_HOTKEY.into() }
}

/// Module on: register the hotkey on a thread of its own.
pub fn start(app: &AppHandle) {
    stop(app);
    let key = chosen_hotkey(app);
    let Some((mods, vk)) = parse_hotkey(&key) else { return };
    let (tx, rx) = std::sync::mpsc::channel();
    let a = app.clone();
    let handle = std::thread::Builder::new()
        .name("uis-launcher-hotkey".into())
        .spawn(move || unsafe {
            let mut msg = MSG::default();
            // Make the thread's message queue before anyone posts to it.
            let _ = PeekMessageW(&mut msg, None, WM_USER, WM_USER, PM_NOREMOVE);
            let ok = RegisterHotKey(None, 1, mods | MOD_NOREPEAT, vk).is_ok();
            let _ = tx.send((GetCurrentThreadId(), ok));
            while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
                if msg.message == WM_HOTKEY {
                    let b = a.clone();
                    let _ = a.run_on_main_thread(move || toggle(&b));
                }
            }
            if ok {
                let _ = UnregisterHotKey(None, 1);
            }
        });
    let Ok(handle) = handle else { return };
    let Ok((thread_id, registered)) = rx.recv() else { return };
    *RUNNING.lock().unwrap() = Some(Running { thread_id, handle });
    *STATE.lock().unwrap() = Some(LauncherState { on: true, hotkey: key.clone(), registered });
    uis_restore::log::line("app", &format!("launcher: on, {key} {}", if registered { "registered" } else { "is taken by another app" }));
}

/// Module off: unregister the hotkey and close the window.
pub fn stop(app: &AppHandle) {
    let running = RUNNING.lock().unwrap().take();
    if let Some(r) = running {
        unsafe {
            let _ = PostThreadMessageW(r.thread_id, WM_QUIT, Default::default(), Default::default());
        }
        let _ = r.handle.join();
        uis_restore::log::line("app", "launcher: off");
    }
    *STATE.lock().unwrap() = None;
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.destroy();
    }
}

/// The hotkey choice changed in Settings: register the new one.
pub fn refresh(app: &AppHandle) {
    let on = RUNNING.lock().unwrap().is_some();
    if on && STATE.lock().unwrap().as_ref().map(|s| s.hotkey.clone()) != Some(chosen_hotkey(app)) {
        start(app);
    }
}

pub fn is_on() -> bool {
    RUNNING.lock().unwrap().is_some()
}

/// Show the launcher on the screen with the pointer, or hide it.
pub fn toggle(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            return;
        }
        place(app, &w);
        let _ = w.show();
        let _ = w.set_focus();
        let _ = tauri::Emitter::emit_to(app, tauri::EventTarget::webview_window(LABEL), "launcher-open", ());
        return;
    }
    let made = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html?view=launcher".into()))
        .title(format!("{} search", crate::APP_NAME))
        .inner_size(680.0, 460.0)
        .decorations(false)
        .shadow(false)
        .transparent(true)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false)
        .build();
    match made {
        Ok(w) => {
            place(app, &w);
            let _ = w.show();
            let _ = w.set_focus();
        }
        Err(e) => uis_restore::log::line("app", &format!("launcher: window failed: {e}")),
    }
}

/// Centre it across the monitor with the pointer, a fifth of the way down.
fn place(app: &AppHandle, w: &tauri::WebviewWindow) {
    let Ok(p) = app.cursor_position() else { return };
    let Ok(Some(m)) = app.monitor_from_point(p.x, p.y) else { return };
    let scale = m.scale_factor();
    let (mw, mh) = (m.size().width as f64, m.size().height as f64);
    let (ww, wh) = (680.0 * scale, 460.0 * scale);
    let x = m.position().x as f64 + (mw - ww) / 2.0;
    let y = m.position().y as f64 + mh * 0.2;
    let _ = w.set_size(tauri::PhysicalSize::new(ww as u32, wh as u32));
    let _ = w.set_position(tauri::PhysicalPosition::new(x as i32, y as i32));
}

#[derive(Serialize, Clone, Debug)]
pub struct AppItem {
    pub name: String,
    /// `shell:AppsFolder\<id>`: opens and gives the icon of desktop and
    /// packaged apps alike.
    pub target: String,
}

static APPS: Mutex<Option<(std::time::Instant, Vec<AppItem>)>> = Mutex::new(None);

/// Every app in the shell's Apps folder (what Start lists), cached a minute.
fn apps() -> Result<Vec<AppItem>, String> {
    if let Some((at, list)) = APPS.lock().unwrap().as_ref()
        && at.elapsed().as_secs() < 60 {
            return Ok(list.clone());
        }
    use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{BHID_EnumItems, FOLDERID_AppsFolder, IEnumShellItems, IShellItem, SHGetKnownFolderItem, KF_FLAG_DEFAULT, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING};
    let mut out = Vec::new();
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let folder: IShellItem = SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None).map_err(|e| e.to_string())?;
        let items: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems).map_err(|e| e.to_string())?;
        loop {
            let mut got = [None];
            let mut n = 0u32;
            if items.Next(&mut got, Some(&mut n)).is_err() || n == 0 {
                break;
            }
            let Some(item) = got[0].take() else { break };
            let text = |kind| -> Option<String> {
                let raw = item.GetDisplayName(kind).ok()?;
                let s = raw.to_string().ok();
                CoTaskMemFree(Some(raw.0 as *const _));
                s
            };
            let (Some(name), Some(id)) = (text(SIGDN_NORMALDISPLAY), text(SIGDN_PARENTRELATIVEPARSING)) else { continue };
            if keep_app(&name, &id) {
                out.push(AppItem { name, target: format!("shell:AppsFolder\\{id}") });
            }
        }
    }
    out.sort_by_key(|a| a.name.to_lowercase());
    out.dedup_by(|a, b| a.name == b.name && a.target == b.target);
    *APPS.lock().unwrap() = Some((std::time::Instant::now(), out.clone()));
    Ok(out)
}

/// Leave out uninstallers, help files and web links that Start also lists.
pub fn keep_app(name: &str, id: &str) -> bool {
    let n = name.to_lowercase();
    let i = id.to_lowercase();
    !(n.starts_with("uninstall") || n.contains("uninstall ")
        || i.ends_with(".url") || i.ends_with(".chm") || i.ends_with(".txt") || i.ends_with(".pdf") || i.ends_with(".htm") || i.ends_with(".html")
        || i.starts_with("http"))
}

#[tauri::command]
pub async fn launcher_apps() -> Result<Vec<AppItem>, String> {
    // COM enumeration on a thread of its own (apartment threaded).
    tauri::async_runtime::spawn_blocking(apps).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn launcher_state() -> LauncherState {
    STATE.lock().unwrap().clone().unwrap_or_default()
}

/// The dock's start button: as the hotkey does. False: the module is off.
#[tauri::command]
pub fn launcher_open(app: AppHandle) -> bool {
    if !is_on() {
        return false;
    }
    // Not from inside this command: a window made there would wait for itself.
    let a = app.clone();
    std::thread::spawn(move || {
        let b = a.clone();
        let _ = a.run_on_main_thread(move || toggle(&b));
    });
    true
}

#[tauri::command]
pub fn launcher_hide(app: AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.hide();
    }
}

/// Open Settings at one of its rows (a launcher result).
#[tauri::command(async)]
pub fn settings_jump(app: AppHandle, page: String, label: String) {
    crate::open_settings(&app);
    std::thread::spawn(move || {
        // Again once a Settings window opened just now is listening.
        for wait in [0, 900] {
            std::thread::sleep(std::time::Duration::from_millis(wait));
            let _ = tauri::Emitter::emit_to(&app, tauri::EventTarget::webview_window("settings"), "open-setting", (page.clone(), label.clone()));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_offered_hotkeys_parse() {
        let (m, vk) = parse_hotkey("ctrl+alt+space").unwrap();
        assert_eq!(m, MOD_CONTROL | MOD_ALT);
        assert_eq!(vk, VK_SPACE.0 as u32);
        assert_eq!(parse_hotkey("alt+space").unwrap().0, MOD_ALT);
        assert!(parse_hotkey("ctrl+alt+delete").is_none());
        assert!(parse_hotkey("win+l").is_none());
        assert!(parse_hotkey("").is_none());
        assert!(HOTKEYS.contains(&DEFAULT_HOTKEY));
    }

    #[test]
    fn start_menu_clutter_is_left_out() {
        assert!(keep_app("Notepad", "Microsoft.WindowsNotepad_8wekyb3d8bbwe!App"));
        assert!(keep_app("Editor", r"{6D809377-6AF0-444B-8957-A3773F02200E}\Editor\editor.exe"));
        assert!(!keep_app("Uninstall Editor", r"{X}\Editor\uninstall.exe"));
        assert!(!keep_app("Editor website", r"{X}\Editor\site.url"));
        assert!(!keep_app("Editor help", r"{X}\Editor\help.chm"));
    }
}
