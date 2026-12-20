//! The hub: one hidden top-level window on its own thread that receives the
//! system broadcasts the UI reacts to (display changes, settings changes, power,
//! Explorer restarts), plus the WinEvent hook that keeps the taskbar hidden while
//! UI System's changes are applied. Event-driven: the thread sleeps in
//! GetMessage until Windows has something to say.

use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter};
use uis_restore::{log, taskbar};
use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows::Win32::UI::WindowsAndMessaging::*;

static APP: OnceLock<AppHandle> = OnceLock::new();
static HUB: AtomicIsize = AtomicIsize::new(0);
static TASKBAR_CREATED: AtomicU32 = AtomicU32::new(0);
/// While true, any taskbar window Explorer shows is hidden again.
static KEEP_HIDDEN: AtomicBool = AtomicBool::new(false);
static HOOK: AtomicIsize = AtomicIsize::new(0);

/// Custom messages posted to the hub from other threads.
pub const WM_HUB_REHOOK: u32 = WM_APP + 1;
pub const WM_HUB_APPBARS: u32 = WM_APP + 2;
/// Shell change notification for the Recycle Bin (see system/recycle.rs).
pub const WM_HUB_RECYCLE: u32 = WM_APP + 3;
/// One-shot timer that settles a burst of Recycle Bin notifications.
const TIMER_RECYCLE: usize = 1;
/// Heartbeat for the watchdog (docs/SAFETY.md): every 2 s the hub asks the main
/// thread to write it, so a hang of either thread stops the heartbeat.
const TIMER_HEARTBEAT: usize = 2;
static BEATS: AtomicU32 = AtomicU32::new(0);
/// Debounce for giving the taskbar's space back after Explorer recomputed it.
const TIMER_WORKAREA: usize = 3;
/// Recent re-releases (to stop, rather than fight Explorer, if it insists).
static RELEASES: std::sync::Mutex<Vec<std::time::Instant>> = std::sync::Mutex::new(Vec::new());
/// Appbar callback messages (see appbar.rs).
pub const WM_HUB_APPBAR_CB: u32 = WM_APP + 16;

pub fn hwnd() -> Option<HWND> {
    match HUB.load(Ordering::Acquire) {
        0 => None,
        v => Some(HWND(v as *mut _)),
    }
}

pub fn post(msg: u32, w: usize, l: isize) {
    if let Some(h) = hwnd() {
        unsafe {
            let _ = PostMessageW(Some(h), msg, WPARAM(w), LPARAM(l));
        }
    }
}

pub fn app() -> Option<&'static AppHandle> {
    APP.get()
}

/// Keep the taskbar hidden (true) or stop doing so (false). Does not itself
/// show or hide anything; safety.rs owns that.
pub fn keep_taskbar_hidden(on: bool) {
    KEEP_HIDDEN.store(on, Ordering::SeqCst);
    post(WM_HUB_REHOOK, 0, 0);
}

pub fn start(app: AppHandle) {
    let _ = APP.set(app);
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::Builder::new()
        .name("uis-hub".into())
        .spawn(move || unsafe { run(tx) })
        .expect("hub thread");
    // Wait until the window exists so callers can post to it right away.
    let _ = rx.recv_timeout(std::time::Duration::from_secs(5));
}

unsafe fn run(ready: std::sync::mpsc::Sender<()>) {
    unsafe {
        let hinst = GetModuleHandleW(None).unwrap_or_default();
        let class = w!("UISystemHub");
        let wc = WNDCLASSW { lpfnWndProc: Some(wndproc), hInstance: hinst.into(), lpszClassName: class, ..Default::default() };
        RegisterClassW(&wc);
        // A real top-level window (not message-only): broadcasts such as
        // WM_DISPLAYCHANGE and TaskbarCreated only reach top-level windows.
        let h = match CreateWindowExW(
            WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            class,
            w!("UI System Hub"),
            WS_POPUP,
            0, 0, 0, 0,
            None,
            None,
            Some(hinst.into()),
            None,
        ) {
            Ok(h) => h,
            Err(e) => {
                log::line("app", &format!("hub window failed: {e}"));
                let _ = ready.send(());
                return;
            }
        };
        HUB.store(h.0 as isize, Ordering::Release);
        TASKBAR_CREATED.store(RegisterWindowMessageW(w!("TaskbarCreated")), Ordering::SeqCst);
        // Battery percentage, power source and energy saver arrive as
        // PBT_POWERSETTINGCHANGE, so the battery item never polls.
        use windows::Win32::System::Power::RegisterPowerSettingNotification;
        use windows::Win32::System::SystemServices::{GUID_ACDC_POWER_SOURCE, GUID_BATTERY_PERCENTAGE_REMAINING, GUID_POWER_SAVING_STATUS};
        for g in [GUID_BATTERY_PERCENTAGE_REMAINING, GUID_ACDC_POWER_SOURCE, GUID_POWER_SAVING_STATUS] {
            let _ = RegisterPowerSettingNotification(windows::Win32::Foundation::HANDLE(h.0), &g, DEVICE_NOTIFY_WINDOW_HANDLE);
        }
        crate::system::recycle::watch(h, WM_HUB_RECYCLE);
        SetTimer(Some(h), TIMER_HEARTBEAT, 2000, None);
        heartbeat();
        let _ = ready.send(());

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}

fn emit(event: &str) {
    if let Some(app) = APP.get() {
        let _ = app.emit(event, ());
    }
}

/// (Re)install the taskbar SHOW hook, scoped to Explorer's process.
unsafe fn rehook() {
    unsafe {
        let old = HOOK.swap(0, Ordering::SeqCst);
        if old != 0 {
            let _ = UnhookWinEvent(HWINEVENTHOOK(old as *mut _));
        }
        if !KEEP_HIDDEN.load(Ordering::SeqCst) {
            return;
        }
        let Some(tray) = taskbar::primary() else { return };
        let mut pid = 0u32;
        GetWindowThreadProcessId(tray, Some(&mut pid));
        if pid == 0 {
            return;
        }
        let hook = SetWinEventHook(EVENT_OBJECT_SHOW, EVENT_OBJECT_SHOW, None, Some(on_show), pid, 0, WINEVENT_OUTOFCONTEXT);
        HOOK.store(hook.0 as isize, Ordering::SeqCst);
        // Catch a show that happened before the hook existed.
        if taskbar::is_visible() {
            taskbar::hide_all();
        }
    }
}

unsafe extern "system" fn on_show(_: HWINEVENTHOOK, _ev: u32, hwnd: HWND, id_object: i32, _: i32, _: u32, _: u32) {
    if id_object != OBJID_WINDOW.0 || !KEEP_HIDDEN.load(Ordering::SeqCst) {
        return;
    }
    if taskbar::windows().contains(&hwnd) {
        unsafe {
            let _ = ShowWindow(hwnd, SW_HIDE);
        }
    }
}

unsafe extern "system" fn wndproc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    unsafe {
        let tc = TASKBAR_CREATED.load(Ordering::SeqCst);
        if tc != 0 && m == tc {
            // Explorer restarted: the taskbar is new, so hide it again and
            // re-register our appbars with the new shell.
            log::line("app", "Explorer restarted (TaskbarCreated)");
            if KEEP_HIDDEN.load(Ordering::SeqCst) {
                taskbar::hide_all();
                taskbar::release_work_areas();
            }
            rehook();
            crate::appbar::reregister();
            emit("shell-restarted");
            return LRESULT(0);
        }
        match m {
            WM_HUB_REHOOK => {
                rehook();
                LRESULT(0)
            }
            WM_HUB_RECYCLE => {
                crate::system::recycle::ack(w.0, l.0);
                // Restart the settle timer; count once the burst is over.
                SetTimer(Some(h), TIMER_RECYCLE, 250, None);
                LRESULT(0)
            }
            WM_TIMER if w.0 == TIMER_RECYCLE => {
                let _ = KillTimer(Some(h), TIMER_RECYCLE);
                // Counting walks every drive's bin: keep it off the hub thread.
                std::thread::spawn(crate::system::recycle::refresh);
                LRESULT(0)
            }
            WM_TIMER if w.0 == TIMER_HEARTBEAT => {
                heartbeat();
                enforce();
                LRESULT(0)
            }
            WM_QUERYENDSESSION => LRESULT(1),
            WM_ENDSESSION if w.0 != 0 => {
                // Sign-out, shutdown or restart: give Windows back now; the
                // process may be ended without any further notice.
                crate::safety::end_session();
                LRESULT(0)
            }
            WM_HUB_APPBARS => {
                crate::appbar::sync();
                // Our app bar's ABM_SETPOS makes Explorer recompute every work
                // area, which reserves the hidden taskbar's space again.
                if KEEP_HIDDEN.load(Ordering::SeqCst) {
                    SetTimer(Some(h), TIMER_WORKAREA, 150, None);
                }
                LRESULT(0)
            }
            m if m >= WM_HUB_APPBAR_CB && m < WM_HUB_APPBAR_CB + 64 => {
                crate::appbar::callback((m - WM_HUB_APPBAR_CB) as usize, w, l);
                if KEEP_HIDDEN.load(Ordering::SeqCst) {
                    SetTimer(Some(h), TIMER_WORKAREA, 150, None);
                }
                LRESULT(0)
            }
            WM_DISPLAYCHANGE | WM_DPICHANGED => {
                if KEEP_HIDDEN.load(Ordering::SeqCst) {
                    SetTimer(Some(h), TIMER_WORKAREA, 400, None);
                }
                on_displays_changed();
                LRESULT(0)
            }
            WM_SETTINGCHANGE => {
                // Work-area changes (SPI_SETWORKAREA) and theme changes
                // ("ImmersiveColorSet") both arrive here.
                if w.0 as u32 == SPI_SETWORKAREA.0 && KEEP_HIDDEN.load(Ordering::SeqCst) {
                    SetTimer(Some(h), TIMER_WORKAREA, 150, None);
                } else if w.0 as u32 == SPI_SETWORKAREA.0 {
                    // The taskbar moved or resized: a dock beside it follows.
                    emit("displays-changed");
                }
                emit("settings-changed");
                LRESULT(0)
            }
            WM_TIMER if w.0 == TIMER_WORKAREA => {
                let _ = KillTimer(Some(h), TIMER_WORKAREA);
                rerelease();
                LRESULT(0)
            }
            WM_POWERBROADCAST => {
                if let Some(app) = APP.get() {
                    let _ = app.emit("power-changed", crate::system::power::power_state());
                }
                LRESULT(1)
            }
            _ => DefWindowProcW(h, m, w, l),
        }
    }
}

/// The invariant while UI System's changes are applied, checked every 2 s: the
/// real taskbar is hidden AND its space is given to windows. Never a half state
/// (the taskbar beside our dock, or an empty strip where it was): whichever
/// part Explorer undid is redone, and it is logged.
fn enforce() {
    if !KEEP_HIDDEN.load(Ordering::SeqCst) {
        return;
    }
    if taskbar::is_visible() {
        taskbar::hide_all();
        log::line("app", "invariant: the taskbar was visible while applied -> hidden again");
    }
    rerelease();
}

/// Explorer reserved the hidden taskbar's space again (it recomputes the work
/// area when app bars or displays change): release it again. At most 10 times
/// in 30 s; past that UI System stops and leaves Explorer's value alone.
fn rerelease() {
    if !KEEP_HIDDEN.load(Ordering::SeqCst) {
        return;
    }
    let mut recent = RELEASES.lock().unwrap();
    recent.retain(|t| t.elapsed() < std::time::Duration::from_secs(30));
    if recent.len() >= 10 {
        if recent.len() == 10 {
            log::line("app", "Explorer keeps reserving the taskbar's space: leaving it alone");
            recent.push(std::time::Instant::now());
        }
        return;
    }
    let n = taskbar::release_work_areas();
    if n > 0 {
        recent.push(std::time::Instant::now());
        log::line("app", &format!("taskbar space released again on {n} monitor(s)"));
    }
}

/// Debug builds only: deliver WM_QUERYENDSESSION and WM_ENDSESSION (sign-out)
/// to the hub, exactly as Windows does; nothing else is ended.
#[cfg(debug_assertions)]
pub fn dev_end_session() {
    if let Some(h) = hwnd() {
        log::line("app", "dev: delivering a sign-out to the hub");
        unsafe {
            let _ = SendMessageW(h, WM_QUERYENDSESSION, Some(WPARAM(0)), Some(LPARAM(ENDSESSION_LOGOFF as isize)));
            let _ = SendMessageW(h, WM_ENDSESSION, Some(WPARAM(1)), Some(LPARAM(ENDSESSION_LOGOFF as isize)));
        }
    }
}

fn heartbeat() {
    let Some(app) = APP.get() else { return };
    let n = BEATS.fetch_add(1, Ordering::SeqCst);
    let _ = app.run_on_main_thread(move || {
        let _ = uis_restore::paths::write_atomic(
            &uis_restore::paths::heartbeat_file(),
            format!("{} {n}", std::process::id()).as_bytes(),
        );
    });
}

fn on_displays_changed() {
    log::line("app", "display configuration changed");
    post(WM_HUB_APPBARS, 0, 0);
    if let Some(app) = APP.get() {
        let a = app.clone();
        let _ = app.run_on_main_thread(move || {
            crate::shell::ensure(&a);
            let _ = a.emit("displays-changed", ());
        });
    }
}
