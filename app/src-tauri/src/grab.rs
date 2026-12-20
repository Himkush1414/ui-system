//! Grab the desktop to switch virtual desktops (PROGRESS C).
//!
//! On the empty desktop (the wallpaper, not an icon), hold the left or right
//! button still for a moment and the cursor becomes a closed hand; drag left or
//! right and Windows switches to the desktop on that side (its own Ctrl+Win+
//! arrow, so Windows draws its own slide). Everything else stays normal:
//!
//! * A quick click (left or right) reaches the desktop as it was, so the right
//!   button still gives Windows' menu and a left click still selects.
//! * Moving before the hold time is a normal drag (selection box, icon drag).
//! * After a grab the release is kept, so a long right press never opens the menu.
//!
//! How: a low-level mouse hook on its own thread holds back the button-down on
//! the desktop for the hold time, then either gives it back (replayed with
//! SendInput, marked so the hook lets it through) or starts the grab. The hand
//! is the class cursor of an invisible window of ours laid over the monitor
//! during the grab, so no system cursor is ever replaced: if UI System stops,
//! that window goes with it and the cursor is the normal one again. Off (or UI
//! System off) removes the hook.

use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU8, Ordering};
use std::sync::Mutex;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// Our own replayed input carries this, so the hook lets it pass.
const MARK: usize = 0x5549_5347; // "UISG"
const WM_REPLAY: u32 = WM_APP + 1;
const WM_SWITCH: u32 = WM_APP + 2;
const WM_GRAB_END: u32 = WM_APP + 3;
const WM_GRAB_CANCEL: u32 = WM_APP + 4;
const TIMER_HOLD: usize = 1;
/// Movement that still counts as holding still (physical px).
const STILL: i32 = 5;

static THREAD: AtomicU32 = AtomicU32::new(0);
static HOLD_MS: AtomicU32 = AtomicU32::new(350);
/// Debug-only dry run: my own test window counts as the desktop and switches
/// are only logged (never touches the person's desktops).
pub static DRY_RUN: AtomicBool = AtomicBool::new(false);
/// What is under the press, found off the hook thread: 0 unknown, 1 empty desktop, 2 an icon.
static UNDER: AtomicU8 = AtomicU8::new(0);
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Copy, PartialEq)]
enum Btn {
    Left,
    Right,
}

#[derive(Clone, Copy)]
enum State {
    Idle,
    /// A press on the desktop, held back for now.
    Pending { btn: Btn, at: POINT },
    /// Grabbing: `x` is where the current step started.
    Grab { btn: Btn, x: i32, step: i32 },
}

struct Ctx {
    state: State,
    win: HWND,
}

thread_local! {
    static CTX: RefCell<Option<Ctx>> = const { RefCell::new(None) };
}

/// Is the mouse hook installed?
pub fn is_on() -> bool {
    THREAD.load(Ordering::SeqCst) != 0
}

/// Turn the gesture on with this hold time, or off (`None`) to remove the hook.
#[tauri::command]
pub fn grab_set(hold_ms: Option<u32>) {
    let _g = LOCK.lock().unwrap();
    let running = THREAD.load(Ordering::SeqCst);
    match hold_ms {
        Some(ms) => {
            HOLD_MS.store(ms.clamp(150, 1500), Ordering::SeqCst);
            if running == 0 {
                let (tx, rx) = std::sync::mpsc::channel();
                let _ = std::thread::Builder::new().name("grab".into()).spawn(move || run(tx));
                let _ = rx.recv_timeout(std::time::Duration::from_secs(2));
            }
        }
        None => {
            if running != 0 {
                unsafe {
                    let _ = PostThreadMessageW(running, WM_QUIT, WPARAM(0), LPARAM(0));
                }
                THREAD.store(0, Ordering::SeqCst);
            }
        }
    }
}

/// The PC is locking, switching user or going to sleep: drop any press held
/// back and any grab, so nothing is half done when the person comes back. A
/// held-back press was never delivered, so dropping it leaves no button down;
/// the hand window hides, so the cursor is the normal one.
pub fn cancel() {
    if is_on() {
        post(WM_GRAB_CANCEL, 0, 0);
    }
}

fn cancel_now() {
    let was = state();
    if let Some(w) = win() {
        unsafe {
            let _ = KillTimer(Some(w), TIMER_HOLD);
        }
    }
    show_hand(false, None);
    set_state(State::Idle);
    if !matches!(was, State::Idle) {
        uis_restore::log::line("app", "grab: cancelled (session locked, switched or asleep)");
    }
}

fn run(ready: std::sync::mpsc::Sender<()>) {
    unsafe {
        let hinst: HINSTANCE = GetModuleHandleW(None).map(|h| h.into()).unwrap_or_default();
        let win = make_window(hinst);
        let hook = match SetWindowsHookExW(WH_MOUSE_LL, Some(hook_proc), Some(hinst), 0) {
            Ok(h) => h,
            Err(e) => {
                uis_restore::log::line("app", &format!("grab: cannot hook the mouse: {e}"));
                let _ = ready.send(());
                return;
            }
        };
        CTX.with(|c| *c.borrow_mut() = Some(Ctx { state: State::Idle, win }));
        THREAD.store(GetCurrentThreadId(), Ordering::SeqCst);
        uis_restore::log::line("app", "grab: on");
        let _ = ready.send(());
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            match msg.message {
                WM_TIMER if msg.wParam.0 == TIMER_HOLD => on_hold(),
                WM_REPLAY => replay(msg.wParam.0, msg.lParam.0 != 0),
                WM_SWITCH => switch(msg.wParam.0 as i32),
                WM_GRAB_END => show_hand(false, None),
                WM_GRAB_CANCEL => cancel_now(),
                _ => {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
        }
        let _ = KillTimer(Some(win), TIMER_HOLD);
        show_hand(false, None);
        let _ = UnhookWindowsHookEx(hook);
        if let Some(w) = CTX.with(|c| c.borrow().as_ref().map(|x| x.win)) {
            let _ = DestroyWindow(w);
        }
        CTX.with(|c| *c.borrow_mut() = None);
        uis_restore::log::line("app", "grab: off");
    }
}

fn state() -> State {
    CTX.with(|c| c.borrow().as_ref().map(|x| x.state).unwrap_or(State::Idle))
}
fn set_state(s: State) {
    CTX.with(|c| {
        if let Some(x) = c.borrow_mut().as_mut() {
            x.state = s;
        }
    });
}
/// The grab window: owner of the hold timer (a window timer keeps its id).
fn win() -> Option<HWND> {
    CTX.with(|c| c.borrow().as_ref().map(|x| x.win))
}

fn post(msg: u32, w: usize, l: isize) {
    let t = THREAD.load(Ordering::SeqCst);
    if t != 0 {
        unsafe {
            let _ = PostThreadMessageW(t, msg, WPARAM(w), LPARAM(l));
        }
    }
}

/// Is `pt` on the desktop itself (the wallpaper window), not a window of an app?
fn on_desktop(pt: POINT) -> bool {
    unsafe {
        let h = WindowFromPoint(pt);
        if h.is_invalid() {
            return false;
        }
        let root = GetAncestor(h, GA_ROOT);
        let mut buf = [0u16; 64];
        let n = GetClassNameW(root, &mut buf).max(0) as usize;
        let class = String::from_utf16_lossy(&buf[..n]);
        if class == "Progman" || class == "WorkerW" {
            return true;
        }
        // Dry run: my own test form (WinForms) stands in for the desktop.
        DRY_RUN.load(Ordering::Relaxed) && class.starts_with("WindowsForms10.Window")
    }
}

/// Look, off the hook thread, whether the press is on a desktop icon. One
/// worker keeps UI Automation ready, so the answer comes in a few ms.
static ASK: Mutex<Option<std::sync::mpsc::Sender<POINT>>> = Mutex::new(None);

fn check_under(pt: POINT) {
    UNDER.store(0, Ordering::SeqCst);
    let mut g = ASK.lock().unwrap();
    if g.is_none() {
        let (tx, rx) = std::sync::mpsc::channel::<POINT>();
        let _ = std::thread::Builder::new().name("grab-uia".into()).spawn(move || unsafe {
            use windows::Win32::System::Com::*;
            use windows::Win32::UI::Accessibility::*;
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let uia: Option<IUIAutomation> = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok();
            for pt in rx {
                let r = uia.as_ref().and_then(|u| u.ElementFromPoint(pt).ok()).and_then(|el| el.CurrentControlType().ok());
                // An icon (list item) or no answer: leave the press alone.
                UNDER.store(match r { Some(ct) if ct != UIA_ListItemControlTypeId => 1, _ => 2 }, Ordering::SeqCst);
            }
        });
        *g = Some(tx);
    }
    if let Some(tx) = g.as_ref() {
        let _ = tx.send(pt);
    }
}

unsafe extern "system" fn hook_proc(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    unsafe {
        if code < 0 {
            return CallNextHookEx(None, code, w, l);
        }
        let m = &*(l.0 as *const MSLLHOOKSTRUCT);
        if m.dwExtraInfo == MARK {
            return CallNextHookEx(None, code, w, l); // our own replay
        }
        let msg = w.0 as u32;
        if msg != WM_MOUSEMOVE && DRY_RUN.load(Ordering::Relaxed) {
            dbg(&format!("ev {msg:#x} at {},{} state {}", m.pt.x, m.pt.y, match state() { State::Idle => "idle", State::Pending { .. } => "pending", State::Grab { .. } => "grab" }));
        }
        let btn = match msg {
            WM_LBUTTONDOWN | WM_LBUTTONUP => Some(Btn::Left),
            WM_RBUTTONDOWN | WM_RBUTTONUP => Some(Btn::Right),
            _ => None,
        };
        let down = msg == WM_LBUTTONDOWN || msg == WM_RBUTTONDOWN;
        let up = msg == WM_LBUTTONUP || msg == WM_RBUTTONUP;
        match state() {
            State::Idle => {
                if down && on_desktop(m.pt) {
                    let b = btn.unwrap();
                    set_state(State::Pending { btn: b, at: m.pt });
                    check_under(m.pt);
                    WAITED.with(|w| w.set(0));
                    SetTimer(win(), TIMER_HOLD, HOLD_MS.load(Ordering::Relaxed), None);
                    return LRESULT(1); // held back for now
                }
            }
            State::Pending { btn: b, at, .. } => {
                if up && btn == Some(b) {
                    // A quick click: give the desktop its click.
                    let _ = KillTimer(win(), TIMER_HOLD);
                    set_state(State::Idle);
                    post(WM_REPLAY, pack(b, at), 1);
                    return LRESULT(1);
                }
                if msg == WM_MOUSEMOVE && ((m.pt.x - at.x).abs() > STILL || (m.pt.y - at.y).abs() > STILL) {
                    // Moving straight away: a normal drag from where it began.
                    let _ = KillTimer(win(), TIMER_HOLD);
                    set_state(State::Idle);
                    post(WM_REPLAY, pack(b, at), 0);
                }
            }
            State::Grab { btn: b, x, step } => {
                if msg == WM_MOUSEMOVE {
                    let dx = m.pt.x - x;
                    if dx.abs() >= step {
                        // Pull the desktops along: dragging right shows the one on the left.
                        post(WM_SWITCH, if dx > 0 { usize::MAX } else { 1 }, 0);
                        set_state(State::Grab { btn: b, x: m.pt.x, step });
                    }
                } else if up && btn == Some(b) {
                    // The release is kept: no menu after a long right press.
                    set_state(State::Idle);
                    post(WM_GRAB_END, 0, 0);
                    return LRESULT(1);
                } else if down {
                    return LRESULT(1);
                }
            }
        }
        CallNextHookEx(None, code, w, l)
    }
}

fn pack(b: Btn, at: POINT) -> usize {
    let bit = if b == Btn::Right { 1usize << 63 } else { 0 };
    bit | ((at.x as u16 as usize) << 16) | (at.y as u16 as usize)
}

fn mouse(flags: MOUSE_EVENT_FLAGS, x: i32, y: i32) -> INPUT {
    // Absolute coordinates over the whole virtual screen (0..65535).
    let (vx, vy, vw, vh) = unsafe {
        (
            GetSystemMetrics(SM_XVIRTUALSCREEN),
            GetSystemMetrics(SM_YVIRTUALSCREEN),
            GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1),
            GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1),
        )
    };
    INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dx: ((x - vx) as i64 * 65535 / (vw - 1).max(1) as i64) as i32,
                dy: ((y - vy) as i64 * 65535 / (vh - 1).max(1) as i64) as i32,
                mouseData: 0,
                dwFlags: flags | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
                time: 0,
                dwExtraInfo: MARK,
            },
        },
    }
}

/// Give back a held press (packed by `pack`), with its release when `click`.
fn replay(packed: usize, click: bool) {
    let b = if packed >> 63 == 1 { Btn::Right } else { Btn::Left };
    let at = POINT { x: ((packed >> 16) & 0xffff) as u16 as i16 as i32, y: (packed & 0xffff) as u16 as i16 as i32 };
    do_replay(b, at, click);
}

thread_local! {
    static WAITED: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };
}

fn on_hold() {
    unsafe {
        let _ = KillTimer(win(), TIMER_HOLD);
    }
    dbg("timer");
    let State::Pending { btn, at, .. } = state() else { return };
    let mut under = UNDER.load(Ordering::SeqCst);
    if under == 0 && WAITED.with(|w| w.get()) < 6 {
        // Not known yet: ask again shortly (at most 6 x 40 ms).
        WAITED.with(|w| w.set(w.get() + 1));
        unsafe {
            SetTimer(win(), TIMER_HOLD, 40, None);
        }
        return;
    }
    let waited = WAITED.with(|w| w.get());
    WAITED.with(|w| w.set(0));
    if under == 0 {
        under = 2;
    }
    if DRY_RUN.load(Ordering::Relaxed) {
        dbg(&format!("hold done, under {under}, waited {waited}"));
    }
    if under != 1 {
        // An icon, or not sure yet: a normal long press.
        set_state(State::Idle);
        do_replay(btn, at, false);
        return;
    }
    let step = monitor_width(at) * 8 / 100;
    set_state(State::Grab { btn, x: at.x, step: step.max(80) });
    show_hand(true, Some(at));
    if DRY_RUN.load(Ordering::Relaxed) {
        dbg("grabbing");
    }
}

fn dbg(t: &str) {
    if DRY_RUN.load(Ordering::Relaxed) {
        uis_restore::log::line("app", &format!("grab dbg {:?}: {t}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() % 100000).unwrap_or(0)));
    }
}

fn do_replay(b: Btn, at: POINT, click: bool) {
    dbg(&format!("replay {} click {click}", if b == Btn::Right { "right" } else { "left" }));
    let (down, up) = match b {
        Btn::Left => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
        Btn::Right => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
    };
    let mut now = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut now);
    }
    let mut v = vec![mouse(MOUSEEVENTF_MOVE, at.x, at.y), mouse(down, at.x, at.y)];
    if click {
        v.push(mouse(up, at.x, at.y));
    }
    v.push(mouse(MOUSEEVENTF_MOVE, now.x, now.y));
    unsafe {
        SendInput(&v, std::mem::size_of::<INPUT>() as i32);
    }
}

fn switch(dir: i32) {
    dbg(&format!("switch {dir}"));
    let dir = if dir < 0 { -1 } else { 1 };
    if DRY_RUN.load(Ordering::Relaxed) {
        uis_restore::log::line("app", &format!("grab: dry run, would switch {}", if dir < 0 { "left" } else { "right" }));
        return;
    }
    let _ = crate::system::desktops::desktops_step(dir);
}

fn monitor_width(pt: POINT) -> i32 {
    unsafe {
        let m = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
        let mut i = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        if GetMonitorInfoW(m, &mut i).as_bool() {
            i.rcMonitor.right - i.rcMonitor.left
        } else {
            1920
        }
    }
}

// ------------------------------------------------------------------ the hand

unsafe extern "system" fn wnd_proc(h: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    unsafe { DefWindowProcW(h, msg, w, l) }
}

fn make_window(hinst: HINSTANCE) -> HWND {
    unsafe {
        let cursor = hand_cursor().unwrap_or_else(|| LoadCursorW(None, IDC_SIZEALL).unwrap_or_default());
        let wc = WNDCLASSW {
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinst,
            hCursor: cursor,
            lpszClassName: w!("UISystemGrab"),
            ..Default::default()
        };
        RegisterClassW(&wc);
        let h = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE,
            w!("UISystemGrab"),
            PCWSTR::null(),
            WS_POPUP,
            0,
            0,
            1,
            1,
            None,
            None,
            Some(hinst),
            None,
        )
        .unwrap_or_default();
        // Nearly clear (1/255): invisible, but it is what the cursor is over.
        let _ = SetLayeredWindowAttributes(h, COLORREF(0), 1, LWA_ALPHA);
        h
    }
}

/// Show (over the monitor under `at`) or hide the window that carries the hand.
fn show_hand(on: bool, at: Option<POINT>) {
    let Some(win) = CTX.with(|c| c.borrow().as_ref().map(|x| x.win)) else { return };
    unsafe {
        if !on {
            let _ = ShowWindow(win, SW_HIDE);
            return;
        }
        let m = MonitorFromPoint(at.unwrap_or_default(), MONITOR_DEFAULTTONEAREST);
        let mut i = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(m, &mut i);
        let r: RECT = i.rcMonitor;
        let _ = SetWindowPos(win, Some(HWND_TOPMOST), r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_SHOWWINDOW | SWP_NOACTIVATE);
        // The cursor takes the window's own (the hand) at once, not on the next move.
        if let Ok(c) = GetClassLongPtrW(win, GCLP_HCURSOR).try_into().map(|v: isize| HCURSOR(v as *mut _)) {
            SetCursor(Some(c));
        }
    }
}

/// Our closed hand (assets/grab-cursor-*.png, drawn for UI System) at the
/// size Windows uses for cursors on this screen.
fn hand_cursor() -> Option<HCURSOR> {
    let dpi = unsafe { windows::Win32::UI::HiDpi::GetDpiForSystem() };
    let png: &[u8] = if dpi >= 168 {
        include_bytes!("../assets/grab-cursor-64.png")
    } else if dpi >= 120 {
        include_bytes!("../assets/grab-cursor-48.png")
    } else {
        include_bytes!("../assets/grab-cursor-32.png")
    };
    let dec = png::Decoder::new(std::io::Cursor::new(png));
    let mut rd = dec.read_info().ok()?;
    let mut buf = vec![0u8; rd.output_buffer_size()?];
    let info = rd.next_frame(&mut buf).ok()?;
    let (w, h) = (info.width as i32, info.height as i32);
    // RGBA -> premultiplied BGRA for a 32-bit DIB.
    let mut bgra = vec![0u8; (w * h * 4) as usize];
    for (i, p) in buf.chunks_exact(4).enumerate().take((w * h) as usize) {
        let a = p[3] as u32;
        bgra[i * 4] = (p[2] as u32 * a / 255) as u8;
        bgra[i * 4 + 1] = (p[1] as u32 * a / 255) as u8;
        bgra[i * 4 + 2] = (p[0] as u32 * a / 255) as u8;
        bgra[i * 4 + 3] = a as u8;
    }
    unsafe {
        let bi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h, // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
        let color = CreateDIBSection(None, &bi, DIB_RGB_COLORS, &mut bits, None, 0).ok()?;
        std::ptr::copy_nonoverlapping(bgra.as_ptr(), bits as *mut u8, bgra.len());
        let mask = CreateBitmap(w, h, 1, 1, None);
        let ii = ICONINFO { fIcon: false.into(), xHotspot: (w / 2) as u32, yHotspot: (h / 2) as u32, hbmMask: mask, hbmColor: color };
        let c = CreateIconIndirect(&ii).ok();
        let _ = DeleteObject(color.into());
        let _ = DeleteObject(mask.into());
        c.map(|i| HCURSOR(i.0))
    }
}
