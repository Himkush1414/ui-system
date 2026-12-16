//! Physical monitor geometry and DPI scale (100 – 250 % and beyond).

use serde::Serialize;
use windows::Win32::Foundation::{LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW,
};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::core::BOOL;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Monitor {
    pub index: usize,
    /// GDI device name, e.g. `\\.\DISPLAY1` (stable while the display is connected).
    pub id: String,
    #[serde(skip)]
    pub hmon: isize,
    /// Full monitor rectangle in physical px (virtual-screen coordinates).
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    /// Current work area (shrinks as AppBars reserve space).
    pub work: [i32; 4],
    /// DPI scale: 1.0 = 100 %, 2.5 = 250 %.
    pub scale: f64,
    pub primary: bool,
}

impl Monitor {
    pub fn rect(&self) -> RECT {
        RECT { left: self.x, top: self.y, right: self.x + self.width, bottom: self.y + self.height }
    }
    pub fn handle(&self) -> HMONITOR {
        HMONITOR(self.hmon as *mut _)
    }
}

unsafe extern "system" fn collect(h: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> BOOL {
    unsafe {
        let v = &mut *(data.0 as *mut Vec<HMONITOR>);
        v.push(h);
    }
    BOOL(1)
}

pub fn list() -> Vec<Monitor> {
    let mut handles: Vec<HMONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(collect), LPARAM(&mut handles as *mut _ as isize));
    }
    let mut out: Vec<Monitor> = handles
        .into_iter()
        .filter_map(|h| unsafe {
            let mut mi = MONITORINFOEXW::default();
            mi.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
            if !GetMonitorInfoW(h, &mut mi as *mut _ as *mut MONITORINFO).as_bool() {
                return None;
            }
            let (mut dx, mut dy) = (96u32, 96u32);
            let _ = GetDpiForMonitor(h, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
            let r = mi.monitorInfo.rcMonitor;
            let w = mi.monitorInfo.rcWork;
            let name_len = mi.szDevice.iter().position(|&c| c == 0).unwrap_or(mi.szDevice.len());
            Some(Monitor {
                index: 0,
                id: String::from_utf16_lossy(&mi.szDevice[..name_len]),
                hmon: h.0 as isize,
                x: r.left,
                y: r.top,
                width: r.right - r.left,
                height: r.bottom - r.top,
                work: [w.left, w.top, w.right - w.left, w.bottom - w.top],
                scale: dx as f64 / 96.0,
                primary: mi.monitorInfo.dwFlags & 1 != 0, // MONITORINFOF_PRIMARY
            })
        })
        .collect();
    // Primary first, then left to right: stable indexes for window labels.
    out.sort_by_key(|m| (!m.primary, m.x, m.y));
    for (i, m) in out.iter_mut().enumerate() {
        m.index = i;
    }
    out
}

pub fn by_index(i: usize) -> Option<Monitor> {
    list().into_iter().find(|m| m.index == i)
}
