//! The Windows taskbar: find, hide, show, and read or set auto-hide.
//!
//! Hiding uses `ShowWindow(SW_HIDE)`, which Explorer forgets on restart or
//! reboot, so the taskbar always comes back on its own in the worst case.
//!
//! The space the hidden taskbar still reserves is released with
//! `SPI_SETWORKAREA` *without* saving it (no `SPIF_UPDATEINIFILE`): a runtime
//! value that Explorer recomputes on its own and that no reboot or sign-out
//! keeps. The persistent auto-hide setting is no longer changed (it was, up to
//! December 2026; restores still put back the pinned original from then).

use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::core::BOOL;
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, HMONITOR, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows::Win32::UI::HiDpi::{SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
use windows::Win32::UI::Shell::{
    ABM_GETSTATE, ABM_SETSTATE, ABS_ALWAYSONTOP, ABS_AUTOHIDE, APPBARDATA, SHAppBarMessage,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, FindWindowExW, FindWindowW, GetWindowRect, IsIconic, IsWindowVisible, IsZoomed, SPI_SETWORKAREA,
    SPIF_SENDCHANGE, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS, SW_HIDE, SW_SHOWNA, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOZORDER,
    SetWindowPos, ShowWindow, SystemParametersInfoW,
};
use windows::core::w;

/// Primary (`Shell_TrayWnd`) and secondary-monitor (`Shell_SecondaryTrayWnd`)
/// taskbar windows.
pub fn windows() -> Vec<HWND> {
    let mut v = Vec::new();
    unsafe {
        if let Ok(h) = FindWindowW(w!("Shell_TrayWnd"), None) {
            if !h.is_invalid() {
                v.push(h);
            }
        }
        let mut after: Option<HWND> = None;
        while let Ok(h) = FindWindowExW(None, after, w!("Shell_SecondaryTrayWnd"), None) {
            if h.is_invalid() {
                break;
            }
            v.push(h);
            after = Some(h);
        }
    }
    v
}

pub fn primary() -> Option<HWND> {
    unsafe { FindWindowW(w!("Shell_TrayWnd"), None).ok().filter(|h| !h.is_invalid()) }
}

/// Show every taskbar window. Returns how many were found.
pub fn show_all() -> usize {
    let ws = windows();
    for h in &ws {
        unsafe {
            let _ = ShowWindow(*h, SW_SHOWNA);
        }
    }
    ws.len()
}

/// Hide every taskbar window. Returns how many were found.
pub fn hide_all() -> usize {
    let ws = windows();
    for h in &ws {
        unsafe {
            let _ = ShowWindow(*h, SW_HIDE);
        }
    }
    ws.len()
}

pub fn is_visible() -> bool {
    primary().map(|h| unsafe { IsWindowVisible(h).as_bool() }).unwrap_or(false)
}

fn abd() -> APPBARDATA {
    APPBARDATA {
        cbSize: std::mem::size_of::<APPBARDATA>() as u32,
        hWnd: primary().unwrap_or_default(),
        ..Default::default()
    }
}

/// Is "Automatically hide the taskbar" on?
pub fn autohide() -> bool {
    let mut d = abd();
    let state = unsafe { SHAppBarMessage(ABM_GETSTATE, &mut d) } as u32;
    state & ABS_AUTOHIDE != 0
}

/// Turn "Automatically hide the taskbar" on or off (Explorer persists it).
pub fn set_autohide(on: bool) -> Result<(), String> {
    let mut d = abd();
    d.lParam = LPARAM(if on { ABS_AUTOHIDE as isize } else { ABS_ALWAYSONTOP as isize });
    unsafe { SHAppBarMessage(ABM_SETSTATE, &mut d) };
    if autohide() == on {
        Ok(())
    } else {
        Err(format!("auto-hide did not change to {on}"))
    }
}

/// Set auto-hide and wait until Explorer has really applied it. On Windows 11
/// the change lands asynchronously and ABM_GETSTATE can flip back to the old
/// value for a few seconds, so require a steady reading and re-send on drift.
pub fn set_autohide_settled(on: bool) -> Result<(), String> {
    use std::time::{Duration, Instant};
    let _ = set_autohide(on);
    let deadline = Instant::now() + Duration::from_secs(4);
    let mut steady_since: Option<Instant> = None;
    while Instant::now() < deadline {
        if autohide() == on {
            let since = *steady_since.get_or_insert_with(Instant::now);
            if since.elapsed() >= Duration::from_millis(800) {
                return Ok(());
            }
        } else {
            steady_since = None;
            let _ = set_autohide(on);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    if autohide() == on { Ok(()) } else { Err(format!("auto-hide did not settle at {on}")) }
}

/// A rectangle as (left, top, right, bottom), so the edge logic can be tested
/// without Windows.
pub type Rect = (i32, i32, i32, i32);

/// Which monitor edge a taskbar rectangle sits on.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Edge {
    Left,
    Top,
    Right,
    Bottom,
}

pub fn edge_of(monitor: Rect, bar: Rect) -> Edge {
    let (w, h) = (bar.2 - bar.0, bar.3 - bar.1);
    if w >= h {
        if bar.1 <= monitor.1 { Edge::Top } else { Edge::Bottom }
    } else if bar.0 <= monitor.0 {
        Edge::Left
    } else {
        Edge::Right
    }
}

/// The work area with the taskbar's space given to windows. Only an edge that
/// ends exactly at the taskbar moves (so another program's reserved strip on
/// that edge is never taken). `None`: nothing to change.
pub fn released(work: Rect, monitor: Rect, bar: Rect) -> Option<Rect> {
    let mut w = work;
    match edge_of(monitor, bar) {
        Edge::Bottom if w.3 == bar.1 && w.3 != monitor.3 => w.3 = monitor.3,
        Edge::Top if w.1 == bar.3 && w.1 != monitor.1 => w.1 = monitor.1,
        Edge::Left if w.0 == bar.2 && w.0 != monitor.0 => w.0 = monitor.0,
        Edge::Right if w.2 == bar.0 && w.2 != monitor.2 => w.2 = monitor.2,
        _ => return None,
    }
    Some(w)
}

/// The work area with the taskbar's space reserved again, as Windows has it
/// normally: an edge that reaches into the taskbar is pulled back to it.
/// `None`: already so.
pub fn reserved(work: Rect, monitor: Rect, bar: Rect) -> Option<Rect> {
    let mut w = work;
    match edge_of(monitor, bar) {
        Edge::Bottom if w.3 > bar.1 => w.3 = bar.1,
        Edge::Top if w.1 < bar.3 => w.1 = bar.3,
        Edge::Left if w.0 < bar.2 => w.0 = bar.2,
        Edge::Right if w.2 > bar.0 => w.2 = bar.0,
        _ => return None,
    }
    Some(w)
}

/// A maximized window's rectangle after its monitor's work area changed from
/// `old` to `new`: each edge that sat on the old work area's edge (within the
/// frame Windows adds around a maximized window) moves with it. `None` if the
/// window does not fill the old work area (not ours to move).
pub fn refit(win: Rect, old: Rect, new: Rect) -> Option<Rect> {
    const FRAME: i32 = 16;
    let near = |a: i32, b: i32| (a - b).abs() <= FRAME;
    if !(near(win.0, old.0) && near(win.1, old.1) && near(win.2, old.2) && near(win.3, old.3)) {
        return None;
    }
    let out = (win.0 + new.0 - old.0, win.1 + new.1 - old.1, win.2 + new.2 - old.2, win.3 + new.3 - old.3);
    (out != win).then_some(out)
}

struct Refit {
    mon: HMONITOR,
    old: Rect,
    new: Rect,
    moved: usize,
}

unsafe extern "system" fn refit_one(h: HWND, l: LPARAM) -> BOOL {
    unsafe {
        let job = &mut *(l.0 as *mut Refit);
        if !IsWindowVisible(h).as_bool() || IsIconic(h).as_bool() || !IsZoomed(h).as_bool() {
            return BOOL(1);
        }
        if MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST) != job.mon {
            return BOOL(1);
        }
        let mut rc = RECT::default();
        if GetWindowRect(h, &mut rc).is_err() {
            return BOOL(1);
        }
        if let Some((x0, y0, x1, y1)) = refit(r(rc), job.old, job.new) {
            // Asynchronous: a window that does not answer never holds us up.
            let flags = SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS;
            if SetWindowPos(h, None, x0, y0, x1 - x0, y1 - y0, flags).is_ok() {
                job.moved += 1;
            }
        }
        BOOL(1)
    }
}

/// Fit the maximized windows on `mon` to its new work area, as Explorer does
/// when its taskbar changes size. Windows does not do it for SPI_SETWORKAREA.
fn refit_maximized(mon: HMONITOR, old: Rect, new: Rect) -> usize {
    let mut job = Refit { mon, old, new, moved: 0 };
    unsafe {
        let _ = EnumWindows(Some(refit_one), LPARAM(&mut job as *mut Refit as isize));
    }
    job.moved
}

fn r(rc: RECT) -> Rect {
    (rc.left, rc.top, rc.right, rc.bottom)
}

/// Apply `f` to the work area of each taskbar's monitor; returns how many work
/// areas changed. Physical pixels whatever the calling process's DPI mode.
fn each_work_area(f: fn(Rect, Rect, Rect) -> Option<Rect>, flags: SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS) -> usize {
    let mut changed = 0;
    unsafe {
        let old = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        for h in windows() {
            let mut bar = RECT::default();
            if GetWindowRect(h, &mut bar).is_err() {
                continue;
            }
            let mon = MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST);
            let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
            if !GetMonitorInfoW(mon, &mut mi).as_bool() {
                continue;
            }
            if let Some((left, top, right, bottom)) = f(r(mi.rcWork), r(mi.rcMonitor), r(bar)) {
                let mut rc = RECT { left, top, right, bottom };
                // Runtime only: SPIF_UPDATEINIFILE is deliberately absent.
                if SystemParametersInfoW(SPI_SETWORKAREA, 0, Some(&mut rc as *mut RECT as *mut _), flags).is_ok() {
                    changed += 1;
                    refit_maximized(mon, r(mi.rcWork), (left, top, right, bottom));
                }
            }
        }
        if !old.is_invalid() {
            SetThreadDpiAwarenessContext(old);
        }
    }
    changed
}

/// Give the hidden taskbar's space to windows (runtime only, never saved).
/// Without the change broadcast: while another app bar is registered (our top
/// bar), Explorer answers the broadcast by recomputing every work area, which
/// reserves the taskbar's space again before the call even returns (measured
/// 2026-12-19). Maximized windows are re-fitted here instead.
pub fn release_work_areas() -> usize {
    each_work_area(released, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0))
}

/// Reserve the taskbar's space again, unless auto-hide is on (then Windows
/// reserves none). Safe to call any time: an area already right is left alone.
pub fn reserve_work_areas() -> usize {
    if autohide() {
        return 0;
    }
    // With the broadcast: Explorer's own recompute agrees with this value.
    each_work_area(reserved, SPIF_SENDCHANGE)
}

#[cfg(test)]
mod tests {
    use super::*;

    const MON: Rect = (0, 0, 1920, 1080);
    const BOTTOM: Rect = (0, 1032, 1920, 1080);

    #[test]
    fn bottom_taskbar_released_and_reserved() {
        assert_eq!(edge_of(MON, BOTTOM), Edge::Bottom);
        assert_eq!(released((0, 0, 1920, 1032), MON, BOTTOM), Some(MON));
        assert_eq!(released(MON, MON, BOTTOM), None, "already released");
        assert_eq!(reserved(MON, MON, BOTTOM), Some((0, 0, 1920, 1032)));
        assert_eq!(reserved((0, 0, 1920, 1032), MON, BOTTOM), None, "already normal");
    }

    #[test]
    fn another_programs_strip_is_never_taken() {
        // Some other app bar reserves 30 px above the taskbar.
        assert_eq!(released((0, 0, 1920, 1002), MON, BOTTOM), None);
        assert_eq!(reserved((0, 0, 1920, 1002), MON, BOTTOM), None);
    }

    #[test]
    fn maximized_windows_follow_the_work_area() {
        let work = (0, 0, 1920, 1032);
        // A maximized window hangs 8 px over each edge of the work area.
        let max = (-8, -8, 1928, 1040);
        assert_eq!(refit(max, work, MON), Some((-8, -8, 1928, 1088)));
        assert_eq!(refit((-8, -8, 1928, 1088), MON, work), Some(max), "and back");
        // A window that does not fill the work area is left alone.
        assert_eq!(refit((100, 100, 900, 700), work, MON), None);
        // Full screen (already over the taskbar) is left alone too.
        assert_eq!(refit((0, 0, 1920, 1080), work, MON), None);
    }

    #[test]
    fn other_edges_and_second_monitor() {
        let top = (0, 0, 1920, 48);
        assert_eq!(released((0, 48, 1920, 1080), MON, top), Some(MON));
        assert_eq!(reserved(MON, MON, top), Some((0, 48, 1920, 1080)));
        let mon2 = (1920, 0, 4480, 1440);
        let left = (1920, 0, 1982, 1440);
        assert_eq!(edge_of(mon2, left), Edge::Left);
        assert_eq!(released((1982, 0, 4480, 1440), mon2, left), Some(mon2));
        let right = (4418, 0, 4480, 1440);
        assert_eq!(reserved(mon2, mon2, right), Some((1920, 0, 4418, 1440)));
    }
}
