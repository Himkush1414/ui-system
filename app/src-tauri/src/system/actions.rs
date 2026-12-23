//! Real actions: Start menu, lock, sleep, restart, shut down, sign out, and
//! Windows Settings pages. `plan` says what a name does (tested for every
//! name); `perform` does it; a debug dry run only logs it.

use windows::Win32::System::Shutdown::{EWX_LOGOFF, EWX_POWEROFF, EWX_REBOOT, EWX_SHUTDOWN, EXIT_WINDOWS_FLAGS};
use windows::Win32::UI::Input::KeyboardAndMouse::*;

/// Press and release a key chord (modifiers first, released in reverse).
pub fn chord(keys: &[VIRTUAL_KEY]) {
    let mut inputs: Vec<INPUT> = Vec::new();
    let key = |vk: VIRTUAL_KEY, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) },
                ..Default::default()
            },
        },
    };
    for &k in keys {
        inputs.push(key(k, false));
    }
    for &k in keys.iter().rev() {
        inputs.push(key(k, true));
    }
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

/// A chord a moment from now (after a popup has given focus back).
fn later(keys: &[VIRTUAL_KEY]) {
    let keys = keys.to_vec();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(150));
        chord(&keys);
    });
}

pub(crate) fn open(target: &str) -> Result<(), String> {
    crate::apps::shell_open(target, None)
}

/// Show the desktop (Windows' own Win+D: press again to bring the windows back).
pub fn show_desktop() {
    use windows::Win32::UI::Input::KeyboardAndMouse::{VK_D, VK_LWIN};
    chord(&[VK_LWIN, VK_D]);
}

/// What an action does, worked out without doing it (so every name can be
/// tested, and a dry run can log it instead).
#[derive(Debug, Clone, PartialEq)]
pub enum Effect {
    /// Press these keys now (Windows' own shortcuts).
    Keys(Vec<u16>),
    /// Press these keys once the popup has given focus back.
    KeysLater(Vec<u16>),
    Lock,
    Sleep,
    Restart,
    Shutdown,
    SignOut,
    /// Open a Windows page, tool or folder.
    Open(&'static str),
}

impl Effect {
    /// Ends the session or puts the PC to sleep: never done in a dry run, and
    /// the menus ask first (restart, shut down, sign out).
    pub fn is_power(&self) -> bool {
        matches!(self, Effect::Lock | Effect::Sleep | Effect::Restart | Effect::Shutdown | Effect::SignOut)
    }
}

/// The action behind each name the views send.
pub fn plan(name: &str) -> Result<Effect, String> {
    use Effect::*;
    let k = |v: &[VIRTUAL_KEY]| v.iter().map(|x| x.0).collect::<Vec<u16>>();
    Ok(match name {
        "start" => Keys(k(&[VK_LWIN])),
        "quick-settings" => Keys(k(&[VK_LWIN, VK_A])),
        "notifications" => Keys(k(&[VK_LWIN, VK_N])),
        "widgets" => Keys(k(&[VK_LWIN, VK_W])),
        "task-view" => Keys(k(&[VK_LWIN, VK_TAB])),
        "tray" => Keys(k(&[VK_LWIN, VK_B])),
        "project" => Keys(k(&[VK_LWIN, VK_P])),
        "lock" => Lock,
        "sleep" => Sleep,
        "restart" => Restart,
        "shutdown" => Shutdown,
        "signout" => SignOut,
        "about" => Open("ms-settings:about"),
        "settings" => Open("ms-settings:"),
        "task-manager" => Open("taskmgr.exe"),
        "recycle-bin" => Open("shell:RecycleBinFolder"),
        // Controls panel (top bar). Windows' own shortcuts and tools; the keys go
        // once the panel has closed, so the window the user was in gets them.
        "live-captions" => KeysLater(k(&[VK_LWIN, VK_CONTROL, VK_L])),
        "voice-typing" => KeysLater(k(&[VK_LWIN, VK_H])),
        "snip" => KeysLater(k(&[VK_LWIN, VK_SHIFT, VK_S])),
        "screen-record" => KeysLater(k(&[VK_LWIN, VK_SHIFT, VK_R])),
        "emoji" => KeysLater(k(&[VK_LWIN, VK_OEM_PERIOD])),
        "clipboard" => KeysLater(k(&[VK_LWIN, VK_V])),
        "cast" => KeysLater(k(&[VK_LWIN, VK_K])),
        "magnifier" => KeysLater(k(&[VK_LWIN, VK_OEM_PLUS])),
        "on-screen-keyboard" => Open("osk.exe"),
        // The next input language (the top bar's sign for it).
        "input-language" => KeysLater(k(&[VK_LWIN, VK_SPACE])),
        "timer" => Open("ms-clock:"),
        other => return Err(format!("unknown action {other}")),
    })
}

/// The few calls that end the session or stop the PC. Behind a trait, so that
/// no test can ever reach the real ones.
trait Machine {
    fn lock(&self) -> Result<(), String>;
    fn sleep(&self) -> Result<(), String>;
    fn end(&self, how: EXIT_WINDOWS_FLAGS) -> Result<(), String>;
}

/// Not in a test build at all.
#[cfg(not(test))]
mod real {
    use super::Machine;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{CloseHandle, HANDLE, LUID};
    use windows::Win32::Security::{AdjustTokenPrivileges, LookupPrivilegeValueW, SE_PRIVILEGE_ENABLED, TOKEN_ADJUST_PRIVILEGES, TOKEN_PRIVILEGES, TOKEN_QUERY};
    use windows::Win32::System::Power::SetSuspendState;
    use windows::Win32::System::Shutdown::{ExitWindowsEx, LockWorkStation, EWX_LOGOFF, EXIT_WINDOWS_FLAGS, SHTDN_REASON_FLAG_PLANNED, SHTDN_REASON_MAJOR_OTHER};
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    /// This PC, as the person's own session may use it: no admin rights, and never
    /// by force, so an app with unsaved work can ask and can stop it.
    pub struct ThisPc;
    impl Machine for ThisPc {
        fn lock(&self) -> Result<(), String> {
            unsafe { LockWorkStation() }.map_err(|e| e.to_string())
        }
        fn sleep(&self) -> Result<(), String> {
            enable_shutdown_privilege()?;
            // (hibernate = false, force = false, wake events allowed)
            if unsafe { SetSuspendState(0, 0, 0) } == 0 { Err("Windows did not let this PC sleep.".into()) } else { Ok(()) }
        }
        fn end(&self, how: EXIT_WINDOWS_FLAGS) -> Result<(), String> {
            if how != EWX_LOGOFF {
                enable_shutdown_privilege()?;
            }
            unsafe { ExitWindowsEx(how, SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_FLAG_PLANNED) }.map_err(|e| e.to_string())
        }
    }

    /// What Windows asks of any program before it may end the session.
    fn enable_shutdown_privilege() -> Result<(), String> {
        unsafe {
            let mut token = HANDLE::default();
            OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token).map_err(|e| e.to_string())?;
            let mut luid = LUID::default();
            let name: Vec<u16> = "SeShutdownPrivilege\0".encode_utf16().collect();
            let r = LookupPrivilegeValueW(PCWSTR::null(), PCWSTR(name.as_ptr()), &mut luid);
            if let Err(e) = r {
                let _ = CloseHandle(token);
                return Err(e.to_string());
            }
            let mut tp = TOKEN_PRIVILEGES { PrivilegeCount: 1, ..Default::default() };
            tp.Privileges[0].Luid = luid;
            tp.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;
            let r = AdjustTokenPrivileges(token, false, Some(&tp), 0, None, None);
            let _ = CloseHandle(token);
            r.map_err(|e| e.to_string())
        }
    }
}

/// Do it.
fn perform(e: Effect, pc: &dyn Machine) -> Result<(), String> {
    let vks = |v: &[u16]| v.iter().map(|&x| VIRTUAL_KEY(x)).collect::<Vec<_>>();
    match e {
        Effect::Keys(v) => chord(&vks(&v)),
        Effect::KeysLater(v) => later(&vks(&v)),
        Effect::Lock => pc.lock()?,
        Effect::Sleep => pc.sleep()?,
        Effect::Restart => pc.end(EWX_REBOOT)?,
        Effect::Shutdown => pc.end(EWX_SHUTDOWN | EWX_POWEROFF)?,
        Effect::SignOut => pc.end(EWX_LOGOFF)?,
        Effect::Open(t) => open(t)?,
    }
    Ok(())
}

/// Debug builds run with `--dev-dry-apply`: actions are logged, never done.
pub fn dry() -> bool {
    crate::safety::dry_apply()
}

#[tauri::command]
pub async fn sys_action(name: String) -> Result<(), String> {
    let e = plan(&name)?;
    if dry() {
        uis_restore::log::line("app", &format!("action {name}: {e:?} (dry run: not done)"));
        return Ok(());
    }
    #[cfg(not(test))]
    return perform(e, &real::ThisPc);
    #[cfg(test)]
    Err("a test never does it".into())
}

/// Open a Windows Settings page. Only `ms-settings:` URIs are accepted.
#[tauri::command(async)]
pub fn sys_open_settings(page: String) -> Result<(), String> {
    if !page.starts_with("ms-settings:") || page.contains(char::is_whitespace) {
        return Err("not a settings page".into());
    }
    open(&page)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_action_name_maps_to_its_effect() {
        let k = |v: &[VIRTUAL_KEY]| v.iter().map(|x| x.0).collect::<Vec<u16>>();
        let cases: Vec<(&str, Effect)> = vec![
            ("start", Effect::Keys(k(&[VK_LWIN]))),
            ("quick-settings", Effect::Keys(k(&[VK_LWIN, VK_A]))),
            ("notifications", Effect::Keys(k(&[VK_LWIN, VK_N]))),
            ("widgets", Effect::Keys(k(&[VK_LWIN, VK_W]))),
            ("task-view", Effect::Keys(k(&[VK_LWIN, VK_TAB]))),
            ("tray", Effect::Keys(k(&[VK_LWIN, VK_B]))),
            ("project", Effect::Keys(k(&[VK_LWIN, VK_P]))),
            ("lock", Effect::Lock),
            ("sleep", Effect::Sleep),
            ("restart", Effect::Restart),
            ("shutdown", Effect::Shutdown),
            ("signout", Effect::SignOut),
            ("about", Effect::Open("ms-settings:about")),
            ("settings", Effect::Open("ms-settings:")),
            ("task-manager", Effect::Open("taskmgr.exe")),
            ("recycle-bin", Effect::Open("shell:RecycleBinFolder")),
            ("live-captions", Effect::KeysLater(k(&[VK_LWIN, VK_CONTROL, VK_L]))),
            ("voice-typing", Effect::KeysLater(k(&[VK_LWIN, VK_H]))),
            ("snip", Effect::KeysLater(k(&[VK_LWIN, VK_SHIFT, VK_S]))),
            ("screen-record", Effect::KeysLater(k(&[VK_LWIN, VK_SHIFT, VK_R]))),
            ("emoji", Effect::KeysLater(k(&[VK_LWIN, VK_OEM_PERIOD]))),
            ("clipboard", Effect::KeysLater(k(&[VK_LWIN, VK_V]))),
            ("cast", Effect::KeysLater(k(&[VK_LWIN, VK_K]))),
            ("magnifier", Effect::KeysLater(k(&[VK_LWIN, VK_OEM_PLUS]))),
            ("on-screen-keyboard", Effect::Open("osk.exe")),
            ("timer", Effect::Open("ms-clock:")),
        ];
        for (name, want) in cases {
            assert_eq!(plan(name), Ok(want), "{name}");
        }
        assert!(plan("format-c").is_err(), "unknown names do nothing");
        assert!(plan("empty-recycle-bin").is_err(), "nothing empties the Recycle Bin");
    }

    #[derive(Default)]
    struct Pretend(std::cell::RefCell<Vec<String>>);
    impl Machine for Pretend {
        fn lock(&self) -> Result<(), String> {
            self.0.borrow_mut().push("lock".into());
            Ok(())
        }
        fn sleep(&self) -> Result<(), String> {
            self.0.borrow_mut().push("sleep".into());
            Err("Windows did not let this PC sleep.".into())
        }
        fn end(&self, how: EXIT_WINDOWS_FLAGS) -> Result<(), String> {
            self.0.borrow_mut().push(format!("end {}", how.0));
            Ok(())
        }
    }

    #[test]
    fn power_goes_the_ordinary_way_and_never_by_force() {
        use windows::Win32::System::Shutdown::{EWX_FORCE, EWX_FORCEIFHUNG};
        let pc = Pretend::default();
        for n in ["shutdown", "restart", "signout", "lock"] {
            perform(plan(n).unwrap(), &pc).unwrap();
        }
        assert_eq!(perform(Effect::Sleep, &pc), Err("Windows did not let this PC sleep.".into()), "a refusal is told");
        assert_eq!(*pc.0.borrow(), [format!("end {}", EWX_SHUTDOWN.0 | EWX_POWEROFF.0), format!("end {}", EWX_REBOOT.0), "end 0".into(), "lock".into(), "sleep".into()]);
        for said in pc.0.borrow().iter().filter_map(|s| s.strip_prefix("end ")) {
            assert_eq!(said.parse::<u32>().unwrap() & (EWX_FORCE.0 | EWX_FORCEIFHUNG.0), 0, "never forced");
        }
    }

    #[test]
    fn power_actions_are_marked() {
        for n in ["lock", "sleep", "restart", "shutdown", "signout"] {
            assert!(plan(n).unwrap().is_power(), "{n}");
        }
        for n in ["start", "settings", "snip", "recycle-bin"] {
            assert!(!plan(n).unwrap().is_power(), "{n}");
        }
    }
}
