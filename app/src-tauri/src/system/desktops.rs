//! Virtual desktops (D-029): read the list, names and the current one from
//! Explorer's registry key (read only, never written), tell the views when it
//! changes, and switch with Windows' own shortcut (Ctrl+Win+←/→), so Windows
//! draws its own slide. Nothing here creates, closes, renames or reorders a
//! desktop.

use serde::Serialize;
use tauri::Emitter;
use windows::core::{w, GUID, PCWSTR};
use windows::Win32::Foundation::{HWND, WAIT_OBJECT_0};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::Registry::*;
use windows::Win32::System::Threading::{CreateEventW, WaitForSingleObject, INFINITE};
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_CONTROL, VK_LEFT, VK_LWIN, VK_RIGHT};
use windows::Win32::UI::Shell::{IVirtualDesktopManager, VirtualDesktopManager};

const KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VirtualDesktops");

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Desktop {
    pub id: String,
    pub name: String,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct DesktopsState {
    pub desktops: Vec<Desktop>,
    /// Index of the current desktop (None if Windows does not say).
    pub current: Option<usize>,
}

fn read_binary(sub: PCWSTR, name: PCWSTR) -> Option<Vec<u8>> {
    let mut len = 0u32;
    unsafe {
        RegGetValueW(HKEY_CURRENT_USER, sub, name, RRF_RT_REG_BINARY, None, None, Some(&mut len)).ok().ok()?;
        let mut buf = vec![0u8; len as usize];
        RegGetValueW(HKEY_CURRENT_USER, sub, name, RRF_RT_REG_BINARY, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut len)).ok().ok()?;
        buf.truncate(len as usize);
        Some(buf)
    }
}

fn read_string(sub: &str, name: PCWSTR) -> Option<String> {
    let sub: Vec<u16> = sub.encode_utf16().chain([0]).collect();
    let mut len = 0u32;
    unsafe {
        RegGetValueW(HKEY_CURRENT_USER, PCWSTR(sub.as_ptr()), name, RRF_RT_REG_SZ, None, None, Some(&mut len)).ok().ok()?;
        let mut buf = vec![0u16; (len as usize).div_ceil(2)];
        RegGetValueW(HKEY_CURRENT_USER, PCWSTR(sub.as_ptr()), name, RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut len)).ok().ok()?;
        let s = String::from_utf16_lossy(&buf);
        Some(s.trim_end_matches('\0').to_string())
    }
}

fn guid_string(b: &[u8]) -> String {
    let g = GUID::from_values(
        u32::from_le_bytes([b[0], b[1], b[2], b[3]]),
        u16::from_le_bytes([b[4], b[5]]),
        u16::from_le_bytes([b[6], b[7]]),
        [b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]],
    );
    format!("{{{g:?}}}").to_uppercase()
}

#[tauri::command]
pub fn desktops_state() -> DesktopsState {
    let ids: Vec<String> = read_binary(KEY, w!("VirtualDesktopIDs")).map(|b| b.chunks_exact(16).map(guid_string).collect()).unwrap_or_default();
    let current = read_binary(KEY, w!("CurrentVirtualDesktop")).filter(|b| b.len() == 16).map(|b| guid_string(&b));
    let desktops: Vec<Desktop> = if ids.is_empty() {
        vec![Desktop { id: String::new(), name: "Desktop 1".into() }]
    } else {
        ids.iter()
            .enumerate()
            .map(|(i, id)| {
                let name = read_string(&format!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VirtualDesktops\\Desktops\\{id}"), w!("Name"))
                    .filter(|n| !n.is_empty())
                    .unwrap_or_else(|| format!("Desktop {}", i + 1));
                Desktop { id: id.clone(), name }
            })
            .collect()
    };
    let current = if ids.is_empty() { Some(0) } else { current.and_then(|c| ids.iter().position(|i| *i == c)) };
    DesktopsState { desktops, current }
}

/// Which desktop each window is on (public IVirtualDesktopManager); "" if unknown.
#[tauri::command(async)]
pub fn desktops_of(hwnds: Vec<isize>) -> Vec<String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let Ok(m) = CoCreateInstance::<_, IVirtualDesktopManager>(&VirtualDesktopManager, None, CLSCTX_ALL) else {
            return vec![String::new(); hwnds.len()];
        };
        hwnds
            .iter()
            .map(|&h| match m.GetWindowDesktopId(HWND(h as *mut _)) {
                Ok(g) if g != GUID::zeroed() => format!("{{{g:?}}}").to_uppercase(),
                _ => String::new(),
            })
            .collect()
    }
}

/// Number of Ctrl+Win+arrow presses from `from` to `to` (negative = left).
pub fn steps(from: usize, to: usize) -> i64 {
    to as i64 - from as i64
}

/// Go to desktop `index` with Windows' own shortcut.
#[tauri::command(async)]
pub fn desktops_switch(index: usize) -> Result<(), String> {
    let st = desktops_state();
    let cur = st.current.ok_or("current desktop unknown")?;
    if index >= st.desktops.len() {
        return Err("no such desktop".into());
    }
    let n = steps(cur, index);
    if n == 0 {
        return Ok(());
    }
    let arrow = if n > 0 { VK_RIGHT } else { VK_LEFT };
    for _ in 0..n.unsigned_abs() {
        super::actions::chord(&[VK_CONTROL, VK_LWIN, arrow]);
    }
    Ok(())
}

/// One step left (-1) or right (+1), as the mouse gesture does.
#[tauri::command(async)]
pub fn desktops_step(dir: i32) -> Result<(), String> {
    let st = desktops_state();
    let cur = st.current.ok_or("current desktop unknown")? as i64;
    let to = cur + dir.signum() as i64;
    if to < 0 || to >= st.desktops.len() as i64 {
        return Ok(()); // at the end: nothing to do (Windows would bounce)
    }
    super::actions::chord(&[VK_CONTROL, VK_LWIN, if dir > 0 { VK_RIGHT } else { VK_LEFT }]);
    Ok(())
}

/// Watch the key (and its subkeys, for names) and tell every view.
pub fn start() {
    std::thread::Builder::new()
        .name("uis-desktops".into())
        .spawn(|| unsafe {
            let mut key = HKEY::default();
            if RegOpenKeyExW(HKEY_CURRENT_USER, KEY, None, KEY_NOTIFY | KEY_READ, &mut key).is_err() {
                return;
            }
            let Ok(ev) = CreateEventW(None, false, false, None) else { return };
            loop {
                if RegNotifyChangeKeyValue(key, true, REG_NOTIFY_CHANGE_NAME | REG_NOTIFY_CHANGE_LAST_SET, Some(ev), true).is_err() {
                    return;
                }
                if WaitForSingleObject(ev, INFINITE) != WAIT_OBJECT_0 {
                    return;
                }
                std::thread::sleep(std::time::Duration::from_millis(40)); // coalesce a burst of writes
                if let Some(app) = crate::hub::app() {
                    let _ = app.emit("desktops-changed", desktops_state());
                }
            }
        })
        .ok();
}

// ------------------------------------------------------------- strip previews
// Each desktop's card shows its wallpaper and, live, the window in front on it.
// Nothing is saved: the wallpaper is decoded and shrunk in memory (WIC) and kept
// in this process only; the window preview is a DWM thumbnail, which Windows
// draws straight into our window and which holds no copy of the pixels.

use std::collections::HashMap;
use std::sync::Mutex;
use windows::core::BOOL;
use windows::Win32::Foundation::{GENERIC_READ, LPARAM, RECT, TRUE};
use windows::Win32::Graphics::Dwm::*;
use windows::Win32::Graphics::Imaging::*;
use windows::Win32::System::Com::CLSCTX_INPROC_SERVER;
use windows::Win32::UI::WindowsAndMessaging::*;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Wall {
    /// A small PNG of the picture as a data URL, if there is a picture.
    pub image: Option<String>,
    /// The solid background colour (#rrggbb), if Windows uses one.
    pub color: Option<String>,
}

static WALLS: Mutex<Option<HashMap<(String, u64), String>>> = Mutex::new(None);
static THUMBS: Mutex<Vec<isize>> = Mutex::new(Vec::new());

fn exists(p: &str) -> bool {
    !p.is_empty() && std::path::Path::new(p).is_file()
}

/// The picture Windows shows on desktop `id` ("" = the only one).
fn wall_path(id: &str) -> Option<String> {
    if !id.is_empty() {
        let own = read_string(&format!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VirtualDesktops\\Desktops\\{id}"), w!("Wallpaper"));
        if let Some(p) = own.filter(|p| exists(p)) {
            return Some(p);
        }
    }
    if let Some(p) = read_string("Control Panel\\Desktop", w!("WallPaper")).filter(|p| exists(p)) {
        return Some(p);
    }
    // Spotlight and slide shows: the picture Windows made for the screen.
    let t = format!("{}\\Microsoft\\Windows\\Themes\\TranscodedWallpaper", std::env::var("APPDATA").ok()?);
    exists(&t).then_some(t)
}

fn wall_color() -> Option<String> {
    let s = read_string("Control Panel\\Colors", w!("Background"))?;
    let v: Vec<u8> = s.split_whitespace().filter_map(|x| x.parse().ok()).collect();
    (v.len() == 3).then(|| format!("#{:02x}{:02x}{:02x}", v[0], v[1], v[2]))
}

/// Decode `path` and shrink it to `width` px wide, as a PNG data URL.
fn small_png(path: &str, width: u32) -> windows::core::Result<String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let f: IWICImagingFactory = CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
        let wide: Vec<u16> = path.encode_utf16().chain([0]).collect();
        let dec = f.CreateDecoderFromFilename(PCWSTR(wide.as_ptr()), None, GENERIC_READ, WICDecodeMetadataCacheOnDemand)?;
        let frame = dec.GetFrame(0)?;
        let (mut w0, mut h0) = (0u32, 0u32);
        frame.GetSize(&mut w0, &mut h0)?;
        let w = width.min(w0.max(1));
        let h = ((h0 as u64 * w as u64) / w0.max(1) as u64).max(1) as u32;
        let sc = f.CreateBitmapScaler()?;
        sc.Initialize(&frame, w, h, WICBitmapInterpolationModeFant)?;
        let cv = f.CreateFormatConverter()?;
        cv.Initialize(&sc, &GUID_WICPixelFormat32bppRGBA, WICBitmapDitherTypeNone, None::<&IWICPalette>, 0.0, WICBitmapPaletteTypeCustom)?;
        let mut px = vec![0u8; (w * h * 4) as usize];
        cv.CopyPixels(std::ptr::null(), w * 4, &mut px)?;
        for a in px.chunks_exact_mut(4) {
            a[3] = 255; // wallpapers are opaque
        }
        let mut out = Vec::new();
        {
            let mut e = png::Encoder::new(&mut out, w, h);
            e.set_color(png::ColorType::Rgba);
            e.set_compression(png::Compression::Fast);
            let mut wr = e.write_header().map_err(|_| windows::core::Error::from(windows::Win32::Foundation::E_FAIL))?;
            wr.write_image_data(&px).map_err(|_| windows::core::Error::from(windows::Win32::Foundation::E_FAIL))?;
        }
        use base64::Engine as _;
        Ok(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(out)))
    }
}

/// Every desktop's wallpaper, in the strip's order.
#[tauri::command]
pub async fn desktops_walls(width: u32) -> Vec<Wall> {
    let st = desktops_state();
    let color = wall_color();
    st.desktops
        .iter()
        .map(|d| {
            let Some(p) = wall_path(&d.id) else {
                return Wall { image: None, color: color.clone() };
            };
            let stamp = std::fs::metadata(&p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
            let key = (format!("{p}|{width}"), stamp);
            if let Some(hit) = WALLS.lock().unwrap().as_ref().and_then(|m| m.get(&key).cloned()) {
                return Wall { image: Some(hit), color: None };
            }
            match small_png(&p, width.clamp(64, 1024)) {
                Ok(url) => {
                    let mut g = WALLS.lock().unwrap();
                    let m = g.get_or_insert_with(HashMap::new);
                    if m.len() > 16 {
                        m.clear();
                    }
                    m.insert(key, url.clone());
                    Wall { image: Some(url), color: None }
                }
                Err(_) => Wall { image: None, color: color.clone() },
            }
        })
        .collect()
}

/// Is `h` a normal app window a person would call "the window" of a desktop?
pub(crate) unsafe fn is_app_window(h: HWND, me: u32) -> bool {
    unsafe {
        if !IsWindowVisible(h).as_bool() || IsIconic(h).as_bool() || GetWindow(h, GW_OWNER).map(|o| !o.is_invalid()).unwrap_or(false) {
            return false;
        }
        let ex = GetWindowLongW(h, GWL_EXSTYLE) as u32;
        if ex & WS_EX_TOOLWINDOW.0 != 0 || ex & WS_EX_NOACTIVATE.0 != 0 {
            return false;
        }
        if GetWindowTextLengthW(h) == 0 {
            return false;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, Some(&mut pid));
        if pid == me {
            return false;
        }
        // Cloaked by the shell = on another desktop (fine); cloaked by the app
        // = a hidden frame (skip).
        let mut c = 0u32;
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut c as *mut u32 as *mut _, 4);
        c & !DWM_CLOAKED_SHELL == 0
    }
}

unsafe extern "system" fn collect(h: HWND, l: LPARAM) -> BOOL {
    unsafe { (*(l.0 as *mut Vec<HWND>)).push(h) };
    TRUE
}

/// The window in front on each desktop (top of the z-order), by desktop id.
fn front_windows() -> HashMap<String, HWND> {
    let mut all: Vec<HWND> = Vec::new();
    let mut out = HashMap::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut all as *mut _ as isize));
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let Ok(m) = CoCreateInstance::<_, IVirtualDesktopManager>(&VirtualDesktopManager, None, CLSCTX_ALL) else {
            return out;
        };
        let me = std::process::id();
        for h in all {
            if !is_app_window(h, me) {
                continue;
            }
            if let Ok(g) = m.GetWindowDesktopId(h)
                && g != GUID::zeroed() {
                    out.entry(format!("{{{g:?}}}").to_uppercase()).or_insert(h);
                }
        }
    }
    out
}

fn clear_thumbs() {
    for t in THUMBS.lock().unwrap().drain(..) {
        unsafe {
            let _ = DwmUnregisterThumbnail(t);
        }
    }
}

/// Show each desktop's front window, live, inside its card. `cards` are the
/// cards' picture areas in CSS px of this window, in desktop order; an empty
/// list takes the previews away. Returns which cards got a window.
#[tauri::command]
pub fn desktops_thumbs(window: tauri::WebviewWindow, cards: Vec<[f64; 4]>) -> Vec<bool> {
    clear_thumbs();
    if cards.is_empty() {
        return Vec::new();
    }
    let Some(dest) = crate::shell::hwnd(&window) else { return vec![false; cards.len()] };
    let k = window.scale_factor().unwrap_or(1.0);
    let st = desktops_state();
    let fronts = front_windows();
    let mut got = Vec::new();
    let mut keep = THUMBS.lock().unwrap();
    for (i, c) in cards.iter().enumerate() {
        let src = st.desktops.get(i).and_then(|d| fronts.get(&d.id)).copied();
        let Some(src) = src else {
            got.push(false);
            continue;
        };
        let ok = unsafe {
            match DwmRegisterThumbnail(dest, src) {
                Ok(t) => {
                    let sz = DwmQueryThumbnailSourceSize(t).unwrap_or_default();
                    // Fit inside the card with a margin, keeping the shape.
                    let (cx, cy, cw, ch) = (c[0] * k, c[1] * k, c[2] * k, c[3] * k);
                    let (mw, mh) = (cw * 0.80, ch * 0.78);
                    let (sw, sh) = (sz.cx.max(1) as f64, sz.cy.max(1) as f64);
                    let s = (mw / sw).min(mh / sh);
                    let (w, h) = (sw * s, sh * s);
                    let x = cx + (cw - w) / 2.0;
                    let y = cy + (ch - h) / 2.0;
                    let p = DWM_THUMBNAIL_PROPERTIES {
                        dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_VISIBLE | DWM_TNP_OPACITY | DWM_TNP_SOURCECLIENTAREAONLY,
                        rcDestination: RECT { left: x.round() as i32, top: y.round() as i32, right: (x + w).round() as i32, bottom: (y + h).round() as i32 },
                        rcSource: RECT::default(),
                        opacity: 255,
                        fVisible: TRUE,
                        fSourceClientAreaOnly: false.into(),
                    };
                    if DwmUpdateThumbnailProperties(t, &p).is_ok() {
                        keep.push(t);
                        true
                    } else {
                        let _ = DwmUnregisterThumbnail(t);
                        false
                    }
                }
                Err(_) => false,
            }
        };
        got.push(ok);
    }
    got
}
