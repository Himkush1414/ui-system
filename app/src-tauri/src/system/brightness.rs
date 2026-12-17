//! Display brightness through the monitor's own control (DDC/CI, Windows'
//! monitor configuration API). Many external monitors support it; when none
//! does, the Controls panel leaves the brightness slider out. Calls go to the
//! monitor over its cable and take tens of milliseconds, so they run off the UI.

use windows::core::BOOL;
use windows::Win32::Devices::Display::*;
use windows::Win32::Foundation::{LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR};

fn physical() -> Vec<PHYSICAL_MONITOR> {
    unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, out: LPARAM) -> BOOL {
        unsafe {
            let out = &mut *(out.0 as *mut Vec<PHYSICAL_MONITOR>);
            let mut n = 0u32;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(m, &mut n).is_ok() && n > 0 {
                let mut v = vec![PHYSICAL_MONITOR::default(); n as usize];
                if GetPhysicalMonitorsFromHMONITOR(m, &mut v).is_ok() {
                    out.extend(v);
                }
            }
        }
        true.into()
    }
    let mut out: Vec<PHYSICAL_MONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut out as *mut _ as isize));
    }
    out
}

fn with_monitors<T>(f: impl FnOnce(&[PHYSICAL_MONITOR]) -> T) -> T {
    let mons = physical();
    let r = f(&mons);
    if !mons.is_empty() {
        unsafe {
            let _ = DestroyPhysicalMonitors(&mons);
        }
    }
    r
}

/// Percent 0-100 of the first monitor that supports it, or None.
fn get() -> Option<u32> {
    with_monitors(|mons| {
        mons.iter().find_map(|m| {
            let (mut lo, mut cur, mut hi) = (0u32, 0u32, 0u32);
            let ok = unsafe { GetMonitorBrightness(m.hPhysicalMonitor, &mut lo, &mut cur, &mut hi) } != 0;
            (ok && hi > lo).then(|| ((cur - lo) * 100 + (hi - lo) / 2) / (hi - lo))
        })
    })
}

fn set(percent: u32) -> bool {
    let p = percent.min(100);
    with_monitors(|mons| {
        let mut any = false;
        for m in mons {
            let (mut lo, mut cur, mut hi) = (0u32, 0u32, 0u32);
            if unsafe { GetMonitorBrightness(m.hPhysicalMonitor, &mut lo, &mut cur, &mut hi) } != 0 && hi > lo {
                let v = lo + (hi - lo) * p / 100;
                any |= unsafe { SetMonitorBrightness(m.hPhysicalMonitor, v) } != 0;
            }
        }
        any
    })
}

#[tauri::command]
pub async fn brightness_get() -> Option<u32> {
    tauri::async_runtime::spawn_blocking(get).await.ok().flatten()
}

#[tauri::command]
pub async fn brightness_set(percent: u32) -> Result<(), String> {
    match tauri::async_runtime::spawn_blocking(move || set(percent)).await {
        Ok(true) => Ok(()),
        _ => Err("this display does not accept brightness changes".into()),
    }
}
