//! App grid module: one window over the screen with the pointer, holding every
//! app Windows lists (views/AppGrid.tsx; the list is the launcher's). It opens
//! from the dock's nine dots, the top bar's Windows sign, a hot corner and,
//! only if one is chosen in Settings, a shortcut. It never touches the Windows
//! key, the Start button or the Start menu: Windows offers apps no supported
//! way to take their place. Off: the shortcut and the window are gone.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread::JoinHandle;

use tauri::{AppHandle, Emitter, EventTarget, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, MOD_NOREPEAT};
use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_HOTKEY, WM_QUIT, WM_USER, WS_EX_TOOLWINDOW};

use crate::shell;

/// "popup" windows have Windows' own glass (glass.rs); this one is named so that
/// the page may call the same commands (capabilities/default.json).
const LABEL: &str = "appgrid";

static ON: AtomicBool = AtomicBool::new(false);
/// Asked for before the page was there to hear it.
static ASKED: AtomicBool = AtomicBool::new(false);
static OPEN: AtomicBool = AtomicBool::new(false);
static KEY: Mutex<Option<(u32, String, bool, JoinHandle<()>)>> = Mutex::new(None);

fn chosen(app: &AppHandle) -> String {
    let cfg = app.state::<crate::config::Config>().get();
    let k = cfg["overrides"]["appGrid"]["hotkey"].as_str().unwrap_or("").to_string();
    if crate::launcher::HOTKEYS.contains(&k.as_str()) { k } else { String::new() }
}

fn key_off() {
    let was = KEY.lock().unwrap().take();
    if let Some((thread, _, _, handle)) = was {
        unsafe {
            let _ = PostThreadMessageW(thread, WM_QUIT, Default::default(), Default::default());
        }
        let _ = handle.join();
    }
}

/// The shortcut that was chosen, on a thread of its own; none is the default.
fn key_on(app: &AppHandle) {
    let key = chosen(app);
    let Some((mods, vk)) = crate::launcher::parse_hotkey(&key) else { return };
    let (tx, rx) = std::sync::mpsc::channel();
    let a = app.clone();
    let handle = std::thread::Builder::new().name("uis-grid-hotkey".into()).spawn(move || unsafe {
        let mut msg = MSG::default();
        let _ = PeekMessageW(&mut msg, None, WM_USER, WM_USER, PM_NOREMOVE);
        let ok = RegisterHotKey(None, 1, mods | MOD_NOREPEAT, vk).is_ok();
        let _ = tx.send((GetCurrentThreadId(), ok));
        while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
            if msg.message == WM_HOTKEY {
                toggle(&a);
            }
        }
        if ok {
            let _ = UnregisterHotKey(None, 1);
        }
    });
    let Ok(handle) = handle else { return };
    let Ok((thread, ok)) = rx.recv() else { return };
    uis_restore::log::line("app", &format!("app grid: {key} {}", if ok { "registered" } else { "is taken by another app" }));
    *KEY.lock().unwrap() = Some((thread, key, ok, handle));
}

pub fn start(app: &AppHandle) {
    key_off();
    ON.store(true, Ordering::SeqCst);
    key_on(app);
}

pub fn stop(app: &AppHandle) {
    ON.store(false, Ordering::SeqCst);
    key_off();
    OPEN.store(false, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.destroy();
    }
}

/// Another shortcut was chosen in Settings.
pub fn refresh(app: &AppHandle) {
    if ON.load(Ordering::SeqCst) && KEY.lock().unwrap().as_ref().map(|k| k.1.clone()).unwrap_or_default() != chosen(app) {
        key_off();
        key_on(app);
    }
}

pub fn is_on() -> bool {
    ON.load(Ordering::SeqCst)
}

/// Open it on the screen with the pointer, or close it. From any thread. False:
/// the module is off, nothing happened.
pub fn toggle(app: &AppHandle) -> bool {
    if !is_on() {
        return false;
    }
    let a = app.clone();
    // Not from inside a command: a window made there would wait for itself.
    std::thread::spawn(move || {
        let b = a.clone();
        let _ = a.run_on_main_thread(move || {
            if OPEN.load(Ordering::SeqCst) {
                let _ = b.emit_to(EventTarget::webview_window(LABEL), "grid-close", ());
                return;
            }
            ASKED.store(true, Ordering::SeqCst);
            if let Some(w) = ensure(&b) {
                place(&b, &w);
                let _ = b.emit_to(EventTarget::webview_window(LABEL), "grid-open", ());
            }
        });
    });
    true
}

fn ensure(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(w) = app.get_webview_window(LABEL) {
        return Some(w);
    }
    let made = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html?view=appgrid".into()))
        .title(format!("{} apps", crate::APP_NAME))
        .decorations(false)
        .transparent(true)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false)
        .inner_size(10.0, 10.0)
        .build();
    match made {
        Ok(w) => {
            if let Some(h) = shell::hwnd(&w) {
                shell::make_bare(h, WS_EX_TOOLWINDOW);
            }
            Some(w)
        }
        Err(e) => {
            uis_restore::log::line("app", &format!("app grid: window failed: {e}"));
            None
        }
    }
}

fn place(app: &AppHandle, w: &WebviewWindow) {
    let Ok(p) = app.cursor_position() else { return };
    let Ok(Some(m)) = app.monitor_from_point(p.x, p.y) else { return };
    let _ = w.set_position(*m.position());
    let _ = w.set_size(*m.size());
}

/// The dock's nine dots and the top bar's Windows sign.
#[tauri::command]
pub fn grid_open(app: AppHandle) -> bool {
    toggle(&app)
}

/// Was it asked for before the page was ready?
#[tauri::command]
pub fn grid_take() -> bool {
    ASKED.swap(false, Ordering::SeqCst)
}

/// The page is drawn: show it.
#[tauri::command]
pub fn grid_show(window: WebviewWindow) {
    ASKED.store(false, Ordering::SeqCst);
    if is_on() && window.label() == LABEL {
        OPEN.store(true, Ordering::SeqCst);
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn grid_hide(window: WebviewWindow) {
    if window.label() == LABEL {
        OPEN.store(false, Ordering::SeqCst);
        let _ = window.hide();
    }
}

#[derive(serde::Serialize)]
pub struct GridState {
    on: bool,
    /// "" when none is chosen.
    hotkey: String,
    registered: bool,
}

#[tauri::command]
pub fn grid_state() -> GridState {
    let k = KEY.lock().unwrap();
    GridState { on: is_on(), hotkey: k.as_ref().map(|k| k.1.clone()).unwrap_or_default(), registered: k.as_ref().is_some_and(|k| k.2) }
}
