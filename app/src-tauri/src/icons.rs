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

/// The profile's own picture out of a browser's window icon. Chromium draws the
/// browser's logo and, as a full circle in one quarter of it, the profile's
/// picture (measured 25 Dec 2026: the upper right quarter, in all sizes). As a
/// badge the whole icon would be the same little logo for every profile. None:
/// there is no such circle, or it could not be told from the logo.
pub fn avatar_png(ico: &str, exe: &str, size: usize) -> Result<Option<PathBuf>, String> {
    let made = |p: &str| std::fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
    let out = cache_path(&format!("{ico}@avatar{size}@{}", made(ico)));
    if !out.exists() {
        let side = 256;
        let (icon, logo) = (raw(ico, side)?, raw(exe, side)?);
        let Some(q) = quarter(&icon, &logo) else { return Ok(None) };
        save(&round(&icon, q, size), &out)?;
    }
    SHOWN.lock().unwrap_or_else(|e| e.into_inner()).insert(out.clone());
    Ok(Some(out))
}

fn raw(source: &str, n: i32) -> Result<Pixels, String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let factory: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(parsing_name(source)), None).map_err(|e| e.to_string())?;
        let hbm: HBITMAP = factory.GetImage(SIZE { cx: n, cy: n }, SIIGBF_ICONONLY).map_err(|e| e.to_string())?;
        let px = pixels(hbm);
        let _ = DeleteObject(hbm.into());
        px
    }
}

/// Which quarter (right, lower) of `icon` holds a circle that is not in `logo`,
/// while the other three are the logo's.
fn quarter(icon: &Pixels, logo: &Pixels) -> Option<(bool, bool)> {
    if icon.w != logo.w || icon.h != logo.h || icon.w != icon.h || icon.w < 32 {
        return None;
    }
    let half = icon.w / 2;
    let at = |p: &Pixels, x: usize, y: usize| {
        let i = (y * p.w + x) * 4;
        let a = p.px[i + 3] as i32;
        [p.px[i] as i32 * a / 255, p.px[i + 1] as i32 * a / 255, p.px[i + 2] as i32 * a / 255, a]
    };
    let mut other = [0usize; 4];
    for y in 0..icon.h {
        for x in 0..icon.w {
            let (a, b) = (at(icon, x, y), at(logo, x, y));
            if (0..4).any(|i| (a[i] - b[i]).abs() > 48) {
                other[(y >= half) as usize * 2 + (x >= half) as usize] += 1;
            }
        }
    }
    let all: usize = other.iter().sum();
    let (i, &most) = other.iter().enumerate().max_by_key(|(_, n)| **n)?;
    // A circle covers 78 % of its quarter; parts of it may look like the logo.
    (most * 100 > half * half * 30 && (all - most) * 100 < half * half * 8).then_some((i & 1 == 1, i & 2 == 2))
}

/// The circle in that quarter, `size` px, its edge smooth.
fn round(p: &Pixels, (right, lower): (bool, bool), size: usize) -> Pixels {
    let half = p.w / 2;
    let (x0, y0) = (if right { half } else { 0 }, if lower { half } else { 0 });
    let k = half as f64 / size as f64;
    let mut px = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        for x in 0..size {
            let (from, to) = (|v: usize| (v as f64 * k) as usize, |v: usize| (((v + 1) as f64 * k).ceil() as usize).min(half));
            let (mut sum, mut n) = ([0u32; 4], 0u32);
            for sy in from(y)..to(y) {
                for sx in from(x)..to(x) {
                    let i = ((y0 + sy) * p.w + x0 + sx) * 4;
                    let a = p.px[i + 3] as u32;
                    for (s, c) in sum.iter_mut().zip([p.px[i] as u32 * a, p.px[i + 1] as u32 * a, p.px[i + 2] as u32 * a, a]) {
                        *s += c;
                    }
                    n += 1;
                }
            }
            // A pixel inside the circle, or the logo behind it would show as a rim.
            let r = size as f64 / 2.0;
            let far = ((x as f64 + 0.5 - r).powi(2) + (y as f64 + 0.5 - r).powi(2)).sqrt();
            let edge = (r - 0.6 - far + 0.5).clamp(0.0, 1.0);
            let a = sum[3].max(1);
            px.extend([(sum[0] / a) as u8, (sum[1] / a) as u8, (sum[2] / a) as u8, ((sum[3] / n.max(1)) as f64 * edge).round() as u8]);
        }
    }
    Pixels { px, w: size, h: size }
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
    // One at a time: the dock and Settings may want the same icon at the same
    // moment, and one took the other's half-written file away.
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    if out.exists() {
        return Ok(());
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
    fn many_may_save_the_same_picture_at_once() {
        let dir = std::env::temp_dir().join(format!("uis-same-icon-{}", std::process::id()));
        let px = || Pixels { px: vec![200; 64 * 64 * 4], w: 64, h: 64 };
        for round in 0..20 {
            let out = dir.join(format!("{round}.png"));
            std::thread::scope(|s| {
                let all: Vec<_> = (0..8).map(|_| s.spawn(|| save(&px(), &out))).collect();
                for t in all {
                    assert_eq!(t.join().unwrap(), Ok(()));
                }
            });
            assert!(out.exists());
        }
        let left = std::fs::read_dir(&dir).unwrap().filter(|f| f.as_ref().unwrap().path().extension().is_some_and(|e| e == "tmp")).count();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(left, 0, "half-written files stayed");
    }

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

    /// A logo (a dark disc) with, for a profile, a bright circle in a quarter.
    fn icon(n: usize, badge: Option<(bool, bool)>) -> Pixels {
        let mut px = vec![0u8; n * n * 4];
        for y in 0..n {
            for x in 0..n {
                let inside = |cx: f64, cy: f64, r: f64| (x as f64 + 0.5 - cx).powi(2) + (y as f64 + 0.5 - cy).powi(2) < r * r;
                let (h, i) = (n as f64 / 2.0, (y * n + x) * 4);
                if inside(h, h, h) {
                    px[i..i + 4].copy_from_slice(&[40, 90, 60, 255]);
                }
                if let Some((right, lower)) = badge {
                    let c = |on: bool| if on { h * 1.5 } else { h / 2.0 };
                    if inside(c(right), c(lower), h / 2.0) {
                        px[i..i + 4].copy_from_slice(&[250, 180, 90, 255]);
                    }
                }
            }
        }
        Pixels { px, w: n, h: n }
    }
    #[test]
    fn the_profile_is_cut_out_of_the_logo() {
        let logo = icon(256, None);
        for q in [(true, false), (true, true), (false, true)] {
            let own = icon(256, Some(q));
            assert_eq!(quarter(&own, &logo), Some(q));
            let r = round(&own, q, 64);
            let at = |x: usize, y: usize| &r.px[(y * 64 + x) * 4..(y * 64 + x) * 4 + 4];
            assert_eq!(at(32, 32), &[250, 180, 90, 255]);
            assert_eq!((at(0, 0)[3], at(63, 63)[3]), (0, 0), "clear corners");
            // No rim of the logo: whatever can be seen is the picture.
            assert!(r.px.chunks(4).all(|p| p[3] < 40 || p[0] > 200), "the logo shows at the edge");
        }
        assert_eq!(quarter(&logo, &logo), None, "one profile only: just the logo");
        assert_eq!(quarter(&icon(64, None), &logo), None, "other sizes");
    }
}
