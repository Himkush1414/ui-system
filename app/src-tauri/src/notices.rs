//! Other apps' notifications in the notch, only after the user said yes on our
//! own consent screen (`general.readNotifications`) and only if Windows allows
//! it (Settings > Privacy > Notifications).
//!
//! Windows sends no change events to an app without a package, so the list is
//! read every 3 seconds while the notch is on. What was read stays in memory,
//! goes only to the notch's own windows, and is never written to a file or a
//! log, not even in part. Apps muted in Windows never get here or stay quiet;
//! Do Not Disturb keeps every message quiet.
//!
//! The idea of polling this list without change events, and reading its texts
//! through the generic toast binding, follows PixelPerch,
//! src/notifications/listener.rs, Copyright (c) 2026 Rover1218, MIT licence
//! (THIRD_PARTY_NOTICES.txt).

use serde::Serialize;
use std::sync::{Condvar, Mutex, MutexGuard};
use std::time::Duration;
use windows::core::HSTRING;
use windows::UI::Notifications::Management::{UserNotificationListener, UserNotificationListenerAccessStatus};
use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds, ToastNotificationManager, ToastNotificationMode, UserNotification};

#[derive(Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Notice {
    pub id: u32,
    pub app: String,
    /// For its icon and for opening it.
    pub aumid: String,
    pub title: String,
    pub body: String,
    /// Unix ms.
    pub at: i64,
    /// Listed, but not announced (muted in Windows, or Do Not Disturb).
    pub quiet: bool,
}

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Access {
    /// Not asked for (off).
    Off,
    Allowed,
    /// Windows says no.
    Denied,
    /// This Windows cannot do it.
    Missing,
}

#[derive(Serialize, Clone, PartialEq)]
pub struct Notices {
    pub access: Access,
    pub items: Vec<Notice>,
}

struct Shared {
    now: Notices,
    /// Raised by one with every start and stop: a thread of an earlier start ends.
    turn: u32,
    on: bool,
    /// Taken off our list by the user (Windows keeps its own).
    hidden: Vec<u32>,
}

static SHARED: Mutex<Shared> = Mutex::new(Shared { now: Notices { access: Access::Off, items: Vec::new() }, turn: 0, on: false, hidden: Vec::new() });
static CHANGED: Condvar = Condvar::new();
const EVERY: Duration = Duration::from_secs(3);
const MOST: usize = 60;

fn lock() -> MutexGuard<'static, Shared> {
    SHARED.lock().unwrap_or_else(|e| e.into_inner())
}

/// First line and the rest, trimmed and cut to a sensible length.
pub fn split(lines: &[String]) -> (String, String) {
    let cut = |s: &str, n: usize| s.chars().take(n).collect::<String>();
    let mut full = lines.iter().map(|l| l.trim()).filter(|l| !l.is_empty());
    let title = cut(full.next().unwrap_or_default(), 200);
    (title, cut(&full.collect::<Vec<_>>().join("\n"), 600))
}

/// Windows' own per-app switches: (may it notify at all, may it show a banner).
fn app_allows(aumid: &str) -> (bool, bool) {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let key = HSTRING::from(format!("Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings\\{aumid}"));
    let read = |name: &str| {
        let mut v = 1u32;
        let mut size = 4u32;
        let ok = unsafe { RegGetValueW(HKEY_CURRENT_USER, &key, &HSTRING::from(name), RRF_RT_REG_DWORD, None, Some(&mut v as *mut _ as *mut _), Some(&mut size)) }.is_ok();
        !ok || v != 0
    };
    (read("Enabled"), read("ShowBanner"))
}

fn do_not_disturb() -> bool {
    ToastNotificationManager::GetDefault().and_then(|m| m.NotificationMode()).is_ok_and(|m| m != ToastNotificationMode::Unrestricted)
}

fn read_one(n: &UserNotification, dnd: bool) -> windows::core::Result<Option<Notice>> {
    let info = n.AppInfo()?;
    let aumid = info.AppUserModelId()?.to_string_lossy();
    let (enabled, banner) = app_allows(&aumid);
    if !enabled {
        return Ok(None);
    }
    let app = info.DisplayInfo().and_then(|d| d.DisplayName()).map(|s| s.to_string_lossy()).unwrap_or_default();
    let lines: Vec<String> = n
        .Notification()?
        .Visual()?
        .GetBinding(&KnownNotificationBindings::ToastGeneric()?)?
        .GetTextElements()?
        .into_iter()
        .filter_map(|t| t.Text().ok())
        .map(|t| t.to_string_lossy())
        .collect();
    let (title, body) = split(&lines);
    let at = (n.CreationTime()?.universal_time - 116_444_736_000_000_000) / 10_000;
    Ok(Some(Notice { id: n.Id()?, app, aumid, title, body, at, quiet: dnd || !banner }))
}

fn read(l: &UserNotificationListener) -> windows::core::Result<Vec<Notice>> {
    let dnd = do_not_disturb();
    let mut all: Vec<Notice> = l
        .GetNotificationsAsync(NotificationKinds::Toast)?
        .join()?
        .into_iter()
        // One that cannot be read (its app is gone) is left out.
        .filter_map(|n| read_one(&n, dnd).ok().flatten())
        .collect();
    all.sort_by_key(|n| std::cmp::Reverse(n.at));
    all.truncate(MOST);
    Ok(all)
}

/// Only the notch's own windows hear it.
fn tell(n: &Notices) {
    use tauri::{Emitter, EventTarget, Manager};
    let Some(app) = crate::hub::app() else { return };
    for label in app.webview_windows().keys().filter(|l| l.starts_with("notch-")) {
        let _ = app.emit_to(EventTarget::webview_window(label), "notices-changed", n);
    }
}

fn set(turn: u32, new: Notices) {
    let mut s = lock();
    if s.turn != turn || !s.on {
        return;
    }
    let present: Vec<u32> = new.items.iter().map(|i| i.id).collect();
    s.hidden.retain(|h| present.contains(h));
    let hidden = s.hidden.clone();
    let new = Notices { access: new.access, items: new.items.into_iter().filter(|i| !hidden.contains(&i.id)).collect() };
    if s.now != new {
        s.now = new.clone();
        drop(s);
        tell(&new);
    }
}

fn follow(turn: u32) {
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let Ok(l) = UserNotificationListener::Current() else {
        return set(turn, Notices { access: Access::Missing, items: Vec::new() });
    };
    // Asking shows Windows' own question where it has one; it answers at once
    // if the user has decided already.
    let _ = l.RequestAccessAsync().and_then(|a| a.join());
    loop {
        let now = match l.GetAccessStatus() {
            Ok(UserNotificationListenerAccessStatus::Allowed) => match read(&l) {
                Ok(items) => Notices { access: Access::Allowed, items },
                Err(_) => Notices { access: Access::Missing, items: Vec::new() },
            },
            Ok(_) => Notices { access: Access::Denied, items: Vec::new() },
            Err(_) => Notices { access: Access::Missing, items: Vec::new() },
        };
        set(turn, now);
        let s = lock();
        if s.turn != turn {
            return;
        }
        let (s, _) = CHANGED.wait_timeout(s, EVERY).unwrap_or_else(|e| e.into_inner());
        if s.turn != turn {
            return;
        }
    }
}

/// Start or stop reading (the notch and the consent, both needed).
pub fn watch(on: bool) {
    let mut s = lock();
    if s.on == on {
        return;
    }
    s.on = on;
    s.turn += 1;
    // Off: what was read is forgotten at once.
    s.now = Notices { access: Access::Off, items: Vec::new() };
    s.hidden.clear();
    let turn = s.turn;
    drop(s);
    CHANGED.notify_all();
    if on {
        if let Err(e) = std::thread::Builder::new().name("notices".into()).spawn(move || follow(turn)) {
            uis_restore::log::line("app", &format!("notices: {e}"));
        }
    } else {
        tell(&Notices { access: Access::Off, items: Vec::new() });
    }
}

/// How many there are and whether Windows allows it: never what they say.
#[cfg(debug_assertions)]
pub fn count() -> (Access, usize) {
    let s = lock();
    (s.now.access, s.now.items.len())
}

fn only_notch(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label().starts_with("notch-") { Ok(()) } else { Err("not the notch".into()) }
}

#[tauri::command]
pub fn notices_state(window: tauri::WebviewWindow) -> Result<Notices, String> {
    only_notch(&window)?;
    Ok(lock().now.clone())
}

/// Does Windows let us read them? (For Settings, which never gets contents.)
#[tauri::command]
pub fn notices_access() -> Access {
    lock().now.access
}

/// Open the app a notification came from; it leaves our list.
#[tauri::command(async)]
pub fn notice_open(window: tauri::WebviewWindow, id: u32) -> Result<(), String> {
    only_notch(&window)?;
    let aumid = lock().now.items.iter().find(|n| n.id == id).map(|n| n.aumid.clone()).ok_or("it is gone")?;
    crate::apps::shell_open(&format!("shell:AppsFolder\\{aumid}"), None)?;
    notice_hide(window, vec![id])
}

/// Take notifications off our list. Windows' notification centre keeps them.
#[tauri::command]
pub fn notice_hide(window: tauri::WebviewWindow, ids: Vec<u32>) -> Result<(), String> {
    only_notch(&window)?;
    let mut s = lock();
    s.now.items.retain(|n| !ids.contains(&n.id));
    s.hidden.extend(ids);
    let now = s.now.clone();
    drop(s);
    tell(&now);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_first_line_is_the_title_and_long_texts_are_cut() {
        let l = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(split(&l(&["  Demo ", "", "One", "Two "])), ("Demo".into(), "One\nTwo".into()));
        assert_eq!(split(&[]), (String::new(), String::new()));
        let long = "é".repeat(5000);
        let (t, b) = split(&[long.clone(), long]);
        assert_eq!((t.chars().count(), b.chars().count()), (200, 600));
    }

    #[test]
    fn a_stopped_reader_cannot_bring_anything_back() {
        let n = Notice { id: 1, app: "Demo".into(), aumid: "Demo".into(), title: "Hi".into(), body: String::new(), at: 0, quiet: false };
        let mut s = lock();
        s.on = true;
        s.turn = 7;
        drop(s);
        set(7, Notices { access: Access::Allowed, items: vec![n.clone()] });
        assert_eq!(lock().now.items.len(), 1);
        // Taken off the list: the next reading does not bring it back.
        lock().hidden.push(1);
        set(7, Notices { access: Access::Allowed, items: vec![n.clone()] });
        assert!(lock().now.items.is_empty());
        watch(false);
        set(7, Notices { access: Access::Allowed, items: vec![n] });
        assert!(lock().now.items.is_empty() && lock().now.access == Access::Off);
    }
}
