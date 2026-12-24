//! "Keep UI System on? Reverting in 15 s" (docs/SAFETY.md).
//!
//! Shown each time UI System turns on (every start while On, and the On
//! switch). Only "Keep UI System on" keeps it. A timeout, "Revert now", Esc,
//! closing the dialog, or the dialog failing to appear at all turns UI System
//! Off, which restores Windows exactly as it was. A native Windows dialog on
//! its own thread, so it works even if the web views do not.
//!
//! After sign-in it asks about less: what was On is On again, and only what
//! takes the taskbar's place waits for a yes (`ask_for_the_rest`, starts.rs).

use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::Mutex;
use tauri::AppHandle;
use uis_restore::log;
use windows::core::PCWSTR;
use windows::Win32::Foundation::{HWND, LPARAM, S_FALSE, S_OK, WPARAM};
use windows::Win32::UI::Controls::*;
use windows::Win32::UI::WindowsAndMessaging::{SendMessageW, SetForegroundWindow, SetWindowPos, HWND_TOPMOST, SWP_NOMOVE, SWP_NOSIZE};

pub const SECONDS: u64 = 15;
const KEEP: i32 = 100;
const REVERT: i32 = 101;

/// What the open dialog says; `{left}` is the seconds.
static WORDS: Mutex<String> = Mutex::new(String::new());
static OPEN: AtomicBool = AtomicBool::new(false);
static DIALOG: AtomicIsize = AtomicIsize::new(0);

/// What the person (or the clock) decided.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Decision {
    Keep,
    Revert,
}

/// The dialog's result as a decision. Anything but an explicit Keep reverts.
pub fn decide(shown: bool, button: i32) -> Decision {
    if shown && button == KEEP { Decision::Keep } else { Decision::Revert }
}

/// Seconds left to show at `elapsed_ms` since the dialog appeared.
pub fn seconds_left(elapsed_ms: u64) -> u64 {
    SECONDS.saturating_sub(elapsed_ms / 1000)
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn content(left: u64) -> Vec<u16> {
    wide(&WORDS.lock().unwrap().replace("{left}", &left.to_string()))
}

/// A question: its title, its text, and its two buttons.
struct Question {
    main: &'static str,
    text: String,
    yes: String,
    no: &'static str,
    /// A box to tick under it.
    always: Option<&'static str>,
}

fn keep() -> Question {
    Question {
        main: "Keep these changes?",
        text: format!(
            "Reverting in {{left}} s.\n\nIf anything looks wrong, do nothing: Windows is put back exactly as it was. \
             Ctrl+Alt+Shift+R also turns {} off at any time.",
            crate::APP_NAME
        ),
        yes: format!("Keep {} on", crate::APP_NAME),
        no: "Revert now",
        always: None,
    }
}

/// What waits, in words.
fn the_rest(h: crate::starts::Held) -> Question {
    let what = match (h.taskbar, h.bar) {
        (true, true) => "the Top Bar, and the Dock in place of the Windows taskbar",
        (true, false) => "the Dock in place of the Windows taskbar",
        _ => "the Top Bar",
    };
    Question {
        main: "Bring back the rest too?",
        text: format!(
            "{} is on again, as you left it. Still waiting, because it changes where your windows fit: {what}.\n\n\
             No answer in {{left}} s: it stays away. Settings can bring it back later.",
            crate::APP_NAME
        ),
        yes: "Bring it back".into(),
        no: "Not now",
        always: Some("Always bring it back, without asking"),
    }
}

unsafe extern "system" fn callback(h: HWND, msg: u32, wp: WPARAM, _lp: LPARAM, _data: isize) -> windows::core::HRESULT {
    unsafe {
        if msg == TDN_CREATED.0 as u32 {
            DIALOG.store(h.0 as isize, Ordering::SeqCst);
            let _ = SetWindowPos(h, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
            let _ = SetForegroundWindow(h);
        } else if msg == TDN_DESTROYED.0 as u32 {
            DIALOG.store(0, Ordering::SeqCst);
        } else if msg == TDN_TIMER.0 as u32 {
            let left = seconds_left(wp.0 as u64);
            if left == 0 {
                let _ = SendMessageW(h, TDM_CLICK_BUTTON.0 as u32, Some(WPARAM(REVERT as usize)), Some(LPARAM(0)));
                return S_FALSE;
            }
            let text = content(left);
            let _ = SendMessageW(h, TDM_UPDATE_ELEMENT_TEXT.0 as u32, Some(WPARAM(TDE_CONTENT.0 as usize)), Some(LPARAM(text.as_ptr() as isize)));
        }
        S_OK
    }
}

/// Ask; runs the dialog's own message loop. Returns (shown, button id, box ticked).
fn ask(q: Question) -> (bool, i32, bool) {
    *WORDS.lock().unwrap() = q.text;
    let keep = wide(&q.yes);
    let title = wide(crate::APP_NAME);
    let revert = wide(q.no);
    let main = wide(q.main);
    let always = q.always.map(wide);
    let buttons = [
        TASKDIALOG_BUTTON { nButtonID: KEEP, pszButtonText: PCWSTR(keep.as_ptr()) },
        TASKDIALOG_BUTTON { nButtonID: REVERT, pszButtonText: PCWSTR(revert.as_ptr()) },
    ];
    let body = content(SECONDS);
    let cfg = TASKDIALOGCONFIG {
        cbSize: std::mem::size_of::<TASKDIALOGCONFIG>() as u32,
        dwFlags: TDF_CALLBACK_TIMER | TDF_ALLOW_DIALOG_CANCELLATION | TDF_POSITION_RELATIVE_TO_WINDOW,
        pszWindowTitle: PCWSTR(title.as_ptr()),
        pszMainInstruction: PCWSTR(main.as_ptr()),
        pszContent: PCWSTR(body.as_ptr()),
        cButtons: buttons.len() as u32,
        pButtons: buttons.as_ptr(),
        nDefaultButton: REVERT,
        pszVerificationText: always.as_ref().map_or(PCWSTR::null(), |a| PCWSTR(a.as_ptr())),
        pfCallback: Some(callback),
        ..Default::default()
    };
    let mut button = 0i32;
    let mut ticked = windows::core::BOOL(0);
    let shown = unsafe { TaskDialogIndirect(&cfg, Some(&mut button), None, Some(&mut ticked)) }.is_ok();
    (shown, button, ticked.as_bool())
}

/// UI System has just turned on: ask, and turn it Off unless kept. At most one
/// dialog at a time.
pub fn ask_to_keep(app: &AppHandle, why: &str) {
    ask_then(app, why, |a| crate::safety::turn_off(a, "not confirmed within 15 s"));
}

/// The same question for a change made while UI is on (the Dock now replaces
/// the taskbar): anything but Keep runs `revert` on the main thread.
pub fn ask_then(app: &AppHandle, why: &str, revert: impl FnOnce(&AppHandle) + Send + 'static) {
    if OPEN.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    let why = why.to_string();
    let _ = std::thread::Builder::new().name("uis-confirm".into()).spawn(move || {
        log::line("app", &format!("confirm: asking to keep the changes ({why})"));
        let (shown, button, _) = ask(keep());
        let decision = decide(shown, button);
        OPEN.store(false, Ordering::SeqCst);
        log::line("app", &format!("confirm: shown={shown} button={button} -> {decision:?}"));
        if decision == Decision::Revert {
            let a = app.clone();
            let _ = app.run_on_main_thread(move || revert(&a));
        }
    });
}

/// After sign-in: may what takes the taskbar's place come back as well? No
/// answer, or no dialog, and it stays away.
pub fn ask_for_the_rest(app: &AppHandle, held: crate::starts::Held) {
    if OPEN.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    let _ = std::thread::Builder::new().name("uis-confirm".into()).spawn(move || {
        log::line("app", "confirm: asking for the rest");
        let (shown, button, always) = ask(the_rest(held));
        let decision = decide(shown, button);
        OPEN.store(false, Ordering::SeqCst);
        log::line("app", &format!("confirm: the rest, shown={shown} button={button} -> {decision:?}"));
        // Switched Off, or moved by hand, while it was asked.
        if decision == Decision::Keep && !crate::safety::is_suspended() && crate::starts::held().any() {
            if always {
                let cfg = tauri::Manager::state::<crate::config::Config>(&app);
                let _ = cfg.update(&app, &serde_json::json!({ "general": { "bringAllBack": true } }));
            }
            crate::starts::bring_back(&app);
        }
    });
}

/// Debug builds only: press a button of the open dialog (`keep` or `revert`),
/// so tests can answer it without synthetic mouse input.
#[cfg(debug_assertions)]
pub fn dev_answer(keep: bool) {
    let h = DIALOG.load(Ordering::SeqCst);
    if h != 0 {
        unsafe {
            let _ = SendMessageW(
                HWND(h as *mut _),
                TDM_CLICK_BUTTON.0 as u32,
                Some(WPARAM(if keep { KEEP } else { REVERT } as usize)),
                Some(LPARAM(0)),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_an_explicit_keep_keeps() {
        assert_eq!(decide(true, KEEP), Decision::Keep);
        assert_eq!(decide(true, REVERT), Decision::Revert);
        assert_eq!(decide(true, 2), Decision::Revert, "Esc / close (IDCANCEL)");
        assert_eq!(decide(true, 0), Decision::Revert);
        assert_eq!(decide(false, KEEP), Decision::Revert, "dialog failed to appear");
    }

    #[test]
    fn countdown_runs_out_after_fifteen_seconds() {
        assert_eq!(seconds_left(0), 15);
        assert_eq!(seconds_left(14_999), 1);
        assert_eq!(seconds_left(15_000), 0);
        assert_eq!(seconds_left(60_000), 0);
    }
}
