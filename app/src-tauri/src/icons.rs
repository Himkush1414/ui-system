//! Real, high-resolution app icons (256 px) from the Windows shell, cached as PNG
//! in `%LOCALAPPDATA%\UISystem\icons`. Works for executables, shortcuts and
//! packaged apps (`shell:AppsFolder\<AUMID>`).

use std::path::PathBuf;
use windows::Win32::Foundation::SIZE;
use windows::Win32::Graphics::Gdi::{
    DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP,
};
use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
use windows::Win32::UI::Shell::{IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_ICONONLY};
use windows::core::HSTRING;

/// Shell parsing name for an icon source: a path, or an AppUserModelID.
pub fn parsing_name(source: &str) -> String {
    let looks_like_path = source.contains('\\') || source.contains(':');
    if looks_like_path { source.to_string() } else { format!("shell:AppsFolder\\{source}") }
}

fn cache_path(source: &str) -> PathBuf {
    // FNV-1a over the source plus the file's modification time, so an app update
    // refreshes its icon.
    let mtime = std::fs::metadata(source)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let mut h: u64 = 0xcbf29ce484222325;
    for b in source.to_lowercase().bytes().chain(mtime.to_le_bytes()) {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    uis_restore::paths::local_dir().join("icons").join(format!("{h:016x}.png"))
}

/// Icon PNG path for `source` (exe, lnk, folder or AUMID), extracting it if needed.
pub fn icon_png(source: &str, size: i32) -> Result<PathBuf, String> {
    // "c": small icons without Windows' frame (below).
    icon_png_at(source, size, cache_path(&format!("{source}@{size}@c")))
}

/// Like `icon_png`, for a picture file that may change (a browser profile picture):
/// the cache follows the file's modification time.
pub fn icon_png_fresh(path: &str, size: i32) -> Result<PathBuf, String> {
    let mtime = std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    icon_png_at(path, size, cache_path(&format!("{path}@{size}@{mtime}")))
}

/// Pictures handed out since the start: "Clear caches" leaves these, or an icon
/// on the screen would turn blank.
static SHOWN: std::sync::Mutex<std::collections::BTreeSet<PathBuf>> = std::sync::Mutex::new(std::collections::BTreeSet::new());

pub fn is_shown(p: &std::path::Path) -> bool {
    SHOWN.lock().unwrap_or_else(|e| e.into_inner()).contains(p)
}

fn icon_png_at(source: &str, size: i32, out: PathBuf) -> Result<PathBuf, String> {
    SHOWN.lock().unwrap_or_else(|e| e.into_inner()).insert(out.clone());
    if out.exists() {
        return Ok(out);
    }
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let factory: IShellItemImageFactory =
            SHCreateItemFromParsingName(&HSTRING::from(parsing_name(source)), None).map_err(|e| e.to_string())?;
        let read = |n: i32| -> Result<Pixels, String> {
            let hbm: HBITMAP = factory.GetImage(SIZE { cx: n, cy: n }, SIIGBF_ICONONLY).map_err(|e| e.to_string())?;
            let px = pixels(hbm);
            let _ = DeleteObject(hbm.into());
            px
        };
        let mut px = read(size)?;
        // An app with only a small icon: asked for a large one, Windows puts it
        // in the middle of an empty tile with a thin frame. Its own size is better.
        for n in [64, 48, 32] {
            if n >= size || !small_inside(&px) {
                break;
            }
            px = read(n)?;
        }
        save(&px, &out).map(|_| out)
    }
}

/// RGBA, top-down.
struct Pixels {
    px: Vec<u8>,
    w: usize,
    h: usize,
}

/// Is there only something small in the middle, or something with Windows'
/// thin frame around it and nothing between the two?
fn small_inside(p: &Pixels) -> bool {
    let (mut middle, mut large, mut around, mut frame) = (false, false, false, false);
    for y in 0..p.h {
        for x in 0..p.w {
            if p.px[(y * p.w + x) * 4 + 3] <= 8 {
                continue;
            }
            // 0 in the middle, 1 at the edge, square rings.
            let ring = |v: usize, n: usize| ((2 * v + 1) as f64 / n as f64 - 1.0).abs();
            match ring(x, p.w).max(ring(y, p.h)) {
                d if d < 0.5 => middle = true,
                d if d < 0.78 => large = true,
                d if d < 0.88 => around = true,
                _ => frame = true,
            }
        }
    }
    middle && !around && (!large || frame)
}

unsafe fn pixels(hbm: HBITMAP) -> Result<Pixels, String> {
    unsafe {
        let mut bm = BITMAP::default();
        if GetObjectW(hbm.into(), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut _)) == 0 {
            return Err("GetObject failed".into());
        }
        let (w, h) = (bm.bmWidth, bm.bmHeight.abs());
        let header = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h, // top-down
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        };
        let mut bi = BITMAPINFO { bmiHeader: header, ..Default::default() };
        let mut px = vec![0u8; (w * h * 4) as usize];
        let dc = GetDC(None);
        let lines = GetDIBits(dc, hbm, 0, h as u32, Some(px.as_mut_ptr() as *mut _), &mut bi, DIB_RGB_COLORS);
        ReleaseDC(None, dc);
        if lines == 0 {
            return Err("GetDIBits failed".into());
        }
        // BGRA (premultiplied) -> RGBA (straight). Bitmaps with no alpha are opaque.
        let has_alpha = px.chunks_exact(4).any(|p| p[3] != 0);
        for p in px.chunks_exact_mut(4) {
            let a = if has_alpha { p[3] } else { 255 };
            let (b, g, r) = (p[0], p[1], p[2]);
            let un = |c: u8| if a == 0 || a == 255 { c } else { ((c as u32 * 255 + a as u32 / 2) / a as u32).min(255) as u8 };
            p[0] = un(r);
            p[1] = un(g);
            p[2] = un(b);
            p[3] = a;
        }
        Ok(Pixels { px, w: w as usize, h: h as usize })
    }
}

fn save(p: &Pixels, out: &std::path::Path) -> Result<(), String> {
    if let Some(dir) = out.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = out.with_extension("tmp");
    {
        let f = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
        let mut enc = png::Encoder::new(std::io::BufWriter::new(f), p.w as u32, p.h as u32);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let mut wr = enc.write_header().map_err(|e| e.to_string())?;
        wr.write_image_data(&p.px).map_err(|e| e.to_string())?;
    }
    std::fs::rename(&tmp, out).map_err(|e| e.to_string())
}

/// PNG file path of an app's icon; the frontend loads it through the asset protocol.
#[tauri::command]
pub async fn app_icon(source: String, size: Option<i32>) -> Result<String, String> {
    let size = size.unwrap_or(256).clamp(16, 512);
    tauri::async_runtime::spawn_blocking(move || icon_png(&source, size).map(|p| p.to_string_lossy().into_owned()))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_small_icon_in_an_empty_tile_is_noticed() {
        let tile = |on: &dyn Fn(usize, usize) -> bool| {
            let n = 256;
            let px = (0..n * n).flat_map(|i| [90, 90, 90, if on(i % n, i / n) { 255 } else { 0 }]).collect();
            small_inside(&Pixels { px, w: n, h: n })
        };
        let small = |x: usize, y: usize| (112..144).contains(&x) && (112..144).contains(&y);
        let frame = |x: usize, y: usize| [x, y].iter().any(|&v| v == 4 || v == 251) && [x, y].iter().all(|&v| (4..=251).contains(&v));
        assert!(tile(&small) && tile(&|x, y| small(x, y) || frame(x, y)));
        let medium = |x: usize, y: usize| (40..216).contains(&x) && (40..216).contains(&y);
        assert!(!tile(&medium) && tile(&|x, y| medium(x, y) || frame(x, y)));
        assert!(!tile(&|_, _| true) && !tile(&|_, _| false) && !tile(&frame));
        assert!(!tile(&|x, y| (30..220).contains(&x) && (90..160).contains(&y)), "a wide sign is an icon of its own");
    }
}
