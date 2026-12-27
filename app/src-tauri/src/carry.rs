//! While something is carried along the dock (views/Dock.tsx).
//!
//! The dock never has the keyboard, so its page cannot hear Esc. For as long as
//! the drag lasts, and not a moment more, Esc is a shortcut of ours
//! (RegisterHotKey: Windows' own way, no hook, and no other key is looked at).
//! The same loop notices a mouse button that was let go without the page being
//! told, so nothing can stay in the hand. Either way the page hears
//! `carry-stop` and puts back what it held.

use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use std::time::{Duration, Instant};
use tauri::Emitter;
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, MOD_NOREPEAT, VK_ESCAPE};
use windows::Win32::UI::WindowsAndMessaging::{PeekMessageW, MSG, PM_REMOVE, WM_HOTKEY};

/// Which drag is going on; 0: none. A new one ends the watch over the last.
static NOW: AtomicU32 = AtomicU32::new(0);
static LAST: AtomicU32 = AtomicU32::new(0);

/// No drag lasts longer: Esc goes back to the other apps whatever happens.
const LONGEST: Duration = Duration::from_secs(60);
/// The page is normally told of the button first.
const LET_GO: Duration = Duration::from_millis(250);

/// Is it over? `up`: how long no mouse button has been held (never for a finger
/// or a pen, which Windows does not report as one).
fn over(esc: bool, up: Option<Duration>, lasted: Duration) -> bool {
    esc || up.is_some_and(|t| t >= LET_GO) || lasted >= LONGEST
}

/// The dock picked something up (`on`), or it is out of the hand again.
#[tauri::command]
pub fn dock_carry(app: tauri::AppHandle, window: tauri::WebviewWindow, on: bool, mouse: bool) -> Result<(), String> {
    let label = window.label().to_string();
    if !label.starts_with("dock-") {
        return Err("not a dock".into());
    }
    if !on {
        NOW.store(0, SeqCst);
        return Ok(());
    }
    let me = LAST.fetch_add(1, SeqCst).wrapping_add(1).max(1);
    NOW.store(me, SeqCst);
    std::thread::Builder::new()
        .name("carry".into())
        .spawn(move || {
            if watch(me, mouse) {
                let _ = app.emit_to(tauri::EventTarget::webview_window(&label), "carry-stop", ());
            }
        })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// True: the page must stop it. False: it ended by itself.
fn watch(me: u32, mouse: bool) -> bool {
    let began = Instant::now();
    let mut up: Option<Instant> = None;
    // Taken by another app: the drag still ends when the button is let go.
    let key = unsafe { RegisterHotKey(None, 1, MOD_NOREPEAT, VK_ESCAPE.0 as u32) }.is_ok();
    let stop = loop {
        if NOW.load(SeqCst) != me {
            break false;
        }
        let mut msg = MSG::default();
        let mut esc = false;
        while unsafe { PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE) }.as_bool() {
            esc |= msg.message == WM_HOTKEY;
        }
        let now = Instant::now();
        up = (mouse && !crate::edges::buttons_held()).then(|| up.unwrap_or(now));
        if over(esc, up.map(|t| now - t), now - began) {
            let _ = NOW.compare_exchange(me, 0, SeqCst, SeqCst);
            break true;
        }
        std::thread::sleep(Duration::from_millis(15));
    };
    if key {
        let _ = unsafe { UnregisterHotKey(None, 1) };
    }
    stop
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_drag_ends_with_esc_a_lost_button_or_after_a_minute() {
        let ms = Duration::from_millis;
        assert!(!over(false, None, ms(5000)) && !over(false, Some(ms(100)), ms(5000)));
        assert!(over(true, None, ms(1)) && over(false, Some(ms(250)), ms(400)) && over(false, None, LONGEST));
    }
}
