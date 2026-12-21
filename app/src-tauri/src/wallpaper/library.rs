//! The person's own videos for the live wallpaper. Each is a copy of ours in
//! the app's folder; the original is only read, never moved, changed or
//! deleted, and "Remove" deletes our copy alone. Nothing here uses the network.

use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use windows::core::HSTRING;
use windows::Foundation::TimeSpan;
use windows::Media::Editing::{MediaClip, MediaComposition, VideoFramePrecision};
use windows::Media::MediaProperties::{MediaEncodingProfile, VideoEncodingQuality};
use windows::Media::Transcoding::MediaTranscoder;
use windows::Storage::Streams::DataReader;
use windows::Storage::{CreationCollisionOption, StorageFile, StorageFolder};

/// Kinds Windows plays by itself.
pub const KINDS: [&str; 6] = ["mp4", "m4v", "mov", "wmv", "mkv", "webm"];
const MOST: u64 = 2 << 30;
const MOST_VIDEOS: usize = 30;
/// Always left free on the drive.
const SPARE: u64 = 2 << 30;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    pub id: String,
    /// The original's name, without its folder.
    pub name: String,
    pub file: String,
    pub width: u32,
    pub height: u32,
    pub seconds: f64,
    pub fps: f64,
    pub bytes: u64,
    /// We made a lighter copy than the original.
    pub lighter: bool,
}

pub fn folder() -> PathBuf {
    uis_restore::paths::local_dir().join("wallpapers")
}

fn dir_of(id: &str) -> Option<PathBuf> {
    // Our own ids only: never a path from outside.
    (id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit())).then(|| folder().join(id))
}

pub fn list() -> Vec<Video> {
    let mut all: Vec<(std::time::SystemTime, Video)> = std::fs::read_dir(folder())
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let v: Video = serde_json::from_slice(&std::fs::read(e.path().join("about.json")).ok()?).ok()?;
            let good = dir_of(&v.id).is_some_and(|d| d == e.path()) && !v.file.contains(['\\', '/']) && e.path().join(&v.file).is_file();
            good.then(|| (e.metadata().and_then(|m| m.created()).unwrap_or(std::time::UNIX_EPOCH), v))
        })
        .collect();
    all.sort_by_key(|(t, _)| *t);
    all.into_iter().map(|(_, v)| v).collect()
}

pub fn path(id: &str) -> Option<PathBuf> {
    let v = list().into_iter().find(|v| v.id == id)?;
    Some(dir_of(id)?.join(v.file))
}

pub fn thumbnail(id: &str) -> Option<PathBuf> {
    Some(dir_of(id)?.join("still.png")).filter(|p| p.is_file())
}

/// Delete our copy (this folder holds only files we wrote).
pub fn remove(id: &str) -> Result<(), String> {
    let d = dir_of(id).ok_or("That is not one of the videos.")?;
    if !d.join("about.json").is_file() {
        return Err("That video is gone already.".into());
    }
    std::fs::remove_dir_all(&d).map_err(|e| format!("Windows would not delete it: {e}"))
}

/// What a file says it is, from its first bytes.
pub fn looks_like_video(head: &[u8]) -> bool {
    let at = |i: usize, s: &[u8]| head.get(i..i + s.len()) == Some(s);
    at(4, b"ftyp") || at(4, b"moov") || at(4, b"wide") || at(4, b"mdat") || at(4, b"free") // mp4, mov
        || at(0, &[0x1A, 0x45, 0xDF, 0xA3]) // mkv, webm
        || at(0, &[0x30, 0x26, 0xB2, 0x75, 0x8E, 0x66, 0xCF, 0x11]) // wmv
}

fn plain(e: windows::core::Error) -> String {
    e.message()
}

fn storage(p: &Path) -> Result<StorageFile, String> {
    StorageFile::GetFileFromPathAsync(&HSTRING::from(p)).and_then(|a| a.join()).map_err(plain)
}

/// One moment of the video as PNG bytes, `width` pixels wide.
pub fn still(p: &Path, at: f64, width: u32) -> Result<Vec<u8>, String> {
    let clip = MediaClip::CreateFromFileAsync(&storage(p)?).and_then(|a| a.join()).map_err(plain)?;
    let v = clip.GetVideoEncodingProperties().map_err(plain)?;
    let (w, h) = (v.Width().map_err(plain)?.max(1), v.Height().map_err(plain)?.max(1));
    let film = MediaComposition::new().map_err(plain)?;
    film.Clips().and_then(|c| c.Append(&clip)).map_err(plain)?;
    let width = width.min(w).max(2);
    let height = (h as f64 * width as f64 / w as f64).round().max(2.0);
    let t = TimeSpan { duration: (at.max(0.0) * 1e7) as i64 };
    let s = film.GetThumbnailAsync(t, width as i32, height as i32, VideoFramePrecision::NearestFrame).and_then(|a| a.join()).map_err(plain)?;
    let size = s.Size().map_err(plain)? as u32;
    let r = DataReader::CreateDataReader(&s).map_err(plain)?;
    r.LoadAsync(size).and_then(|a| a.join()).map_err(plain)?;
    let mut buf = vec![0u8; size as usize];
    r.ReadBytes(&mut buf).map_err(plain)?;
    // Windows gives a bitmap or a JPEG, as it likes: always PNG from here on.
    if crate::picture::is_png(&buf) {
        return Ok(buf);
    }
    let picture = if buf.starts_with(b"BM") { crate::picture::from_dib(&buf[14..]) } else { decode(&buf) };
    picture.and_then(|p| crate::picture::to_png(&p)).ok_or("The still picture could not be read.".into())
}

/// Any picture Windows knows, as pixels.
fn decode(bytes: &[u8]) -> Option<crate::picture::Rgba> {
    use windows::Win32::Graphics::Imaging::*;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
    unsafe {
        let f: IWICImagingFactory = CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER).ok()?;
        let s = f.CreateStream().ok()?;
        s.InitializeFromMemory(bytes).ok()?;
        let d = f.CreateDecoderFromStream(&s, std::ptr::null(), WICDecodeMetadataCacheOnDemand).ok()?;
        let c = f.CreateFormatConverter().ok()?;
        c.Initialize(&d.GetFrame(0).ok()?, &GUID_WICPixelFormat32bppRGBA, WICBitmapDitherTypeNone, None, 0.0, WICBitmapPaletteTypeCustom).ok()?;
        let (mut w, mut h) = (0, 0);
        c.GetSize(&mut w, &mut h).ok()?;
        let mut px = vec![0u8; (w * h * 4) as usize];
        c.CopyPixels(std::ptr::null(), w * 4, &mut px).ok()?;
        Some(crate::picture::Rgba { w, h, px })
    }
}

static BUSY: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);

pub fn cancel() {
    STOP.store(true, Ordering::SeqCst);
}

/// Bring a video in: check it, copy it (or make a lighter copy when it is
/// larger than `height` lines or faster than `fps`, 0 = as it is), take a
/// still. `progress` hears 0..1. Whatever goes wrong, nothing half-done stays.
pub fn add(from: &Path, height: u32, fps: u32, progress: impl Fn(f64)) -> Result<Video, String> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("Another video is being added. One moment.".into());
    }
    STOP.store(false, Ordering::SeqCst);
    let r = bring_in(from, height, fps, progress);
    BUSY.store(false, Ordering::SeqCst);
    r
}

fn bring_in(from: &Path, height: u32, fps: u32, progress: impl Fn(f64)) -> Result<Video, String> {
    let kind = from.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if !KINDS.contains(&kind.as_str()) {
        return Err(format!("That is not a video this can use. It takes {}.", KINDS.join(", ")));
    }
    let name = from.file_stem().map(|n| n.to_string_lossy().chars().take(80).collect::<String>()).unwrap_or_default();
    let mut source = std::fs::File::open(from).map_err(|_| "That file cannot be opened.".to_string())?;
    let bytes = source.metadata().map_err(|e| e.to_string())?.len();
    if bytes > MOST {
        return Err("That video is over 2 GB. A shorter or smaller one will do.".into());
    }
    let mut head = [0u8; 16];
    let _ = source.read(&mut head);
    if !looks_like_video(&head) {
        return Err("That file has a video's name, but no video inside.".into());
    }
    let have = list();
    if have.len() >= MOST_VIDEOS {
        return Err(format!("There are {MOST_VIDEOS} videos already. Remove one first."));
    }
    std::fs::create_dir_all(folder()).map_err(|e| e.to_string())?;
    if free_space(&folder()).is_some_and(|f| f < bytes + SPARE) {
        return Err("There is too little room on the drive for a copy.".into());
    }
    // Can Windows play it, and what is it?
    let profile = MediaEncodingProfile::CreateFromFileAsync(&storage(from)?).and_then(|a| a.join()).map_err(|_| "Windows cannot play that video. MP4 with H.264 always works.".to_string())?;
    let v = profile.Video().map_err(plain)?;
    let (w, h) = (v.Width().unwrap_or(0), v.Height().unwrap_or(0));
    if w == 0 || h == 0 {
        return Err("There is no picture in that file.".into());
    }
    let rate = v.FrameRate().ok().and_then(|r| Some(r.Numerator().ok()? as f64 / r.Denominator().ok()?.max(1) as f64)).filter(|f| f.is_finite() && *f > 0.0).unwrap_or(30.0);
    let seconds = MediaClip::CreateFromFileAsync(&storage(from)?).and_then(|a| a.join()).and_then(|c| c.OriginalDuration()).map(|d| d.duration as f64 / 1e7).map_err(|_| "Windows cannot play that video. MP4 with H.264 always works.".to_string())?;
    if seconds < 0.5 {
        return Err("That video is shorter than half a second.".into());
    }

    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(1);
    let id = format!("{stamp:016x}");
    let dir = dir_of(&id).ok_or("no id")?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let made = (|| {
        let lighter = (height > 0 && h > height) || (fps > 0 && rate > fps as f64 + 1.0);
        let file = if lighter { "video.mp4".to_string() } else { format!("video.{kind}") };
        let (mut nw, mut nh, mut nrate) = (w, h, rate);
        if lighter {
            if height > 0 && h > height {
                (nw, nh) = ((w as f64 * height as f64 / h as f64 / 2.0).round() as u32 * 2, height & !1);
            }
            if fps > 0 {
                nrate = rate.min(fps as f64);
            }
            transcode(from, &dir, &file, nw, nh, nrate, &progress)?;
        } else {
            copy(from, &dir.join(&file), bytes, &progress)?;
        }
        let target = dir.join(&file);
        std::fs::write(dir.join("still.png"), still(&target, (seconds * 0.2).min(3.0), 640)?).map_err(|e| e.to_string())?;
        let v = Video { id: id.clone(), name, width: nw, height: nh, seconds, fps: nrate, bytes: std::fs::metadata(&target).map(|m| m.len()).unwrap_or(0), lighter, file };
        // Written last: a folder without it was never finished.
        std::fs::write(dir.join("about.json"), serde_json::to_vec_pretty(&v).unwrap_or_default()).map_err(|e| e.to_string())?;
        Ok(v)
    })();
    if made.is_err() {
        let _ = std::fs::remove_dir_all(&dir);
    }
    made
}

const STOPPED: &str = "Stopped.";

fn copy(from: &Path, to: &Path, bytes: u64, progress: &impl Fn(f64)) -> Result<(), String> {
    let mut a = std::fs::File::open(from).map_err(|e| e.to_string())?;
    let mut b = std::fs::File::create(to).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; 4 << 20];
    let mut done = 0u64;
    loop {
        let n = a.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            return Ok(());
        }
        b.write_all(&buf[..n]).map_err(|_| "The drive is full.".to_string())?;
        done += n as u64;
        progress(done as f64 / bytes.max(1) as f64);
        if STOP.load(Ordering::SeqCst) {
            return Err(STOPPED.into());
        }
    }
}

/// H.264 without sound tracks beyond the first, made by Windows (on the
/// graphics chip where it can).
fn transcode(from: &Path, dir: &Path, file: &str, w: u32, h: u32, fps: f64, progress: &impl Fn(f64)) -> Result<(), String> {
    let out = StorageFolder::GetFolderFromPathAsync(&HSTRING::from(dir)).and_then(|a| a.join()).and_then(|f| f.CreateFileAsync(&HSTRING::from(file), CreationCollisionOption::FailIfExists)).and_then(|a| a.join()).map_err(plain)?;
    let p = MediaEncodingProfile::CreateMp4(VideoEncodingQuality::HD1080p).map_err(plain)?;
    let v = p.Video().map_err(plain)?;
    let set = || -> windows::core::Result<()> {
        v.SetWidth(w)?;
        v.SetHeight(h)?;
        v.FrameRate()?.SetNumerator((fps * 1000.0).round() as u32)?;
        v.FrameRate()?.SetDenominator(1000)?;
        v.SetBitrate(bitrate(w, h, fps))
    };
    set().map_err(plain)?;
    let t = MediaTranscoder::new().map_err(plain)?;
    let _ = t.SetHardwareAccelerationEnabled(true);
    let ready = t.PrepareFileTranscodeAsync(&storage(from)?, &out, &p).and_then(|a| a.join()).map_err(plain)?;
    if !ready.CanTranscode().unwrap_or(false) {
        return Err("Windows cannot make a lighter copy of that video. Choose \"As it is\" under Quality.".into());
    }
    let run = ready.TranscodeAsync().map_err(plain)?;
    let (tx, rx) = std::sync::mpsc::channel();
    let _ = run.SetProgress(&windows_future::AsyncActionProgressHandler::<f64>::new(move |_, p: windows::core::Ref<f64>| {
        let _ = tx.send(p);
        Ok(())
    }));
    loop {
        match rx.recv_timeout(std::time::Duration::from_millis(200)) {
            Ok(p) => progress(p / 100.0),
            Err(_) => {
                if run.Status().map_err(plain)? != windows_future::AsyncStatus::Started {
                    break;
                }
            }
        }
        if STOP.load(Ordering::SeqCst) {
            let _ = run.Cancel();
            return Err(STOPPED.into());
        }
    }
    run.GetResults().map_err(plain)
}

/// Enough for smooth pictures, never wasteful: about 0.09 bits per pixel.
fn bitrate(w: u32, h: u32, fps: f64) -> u32 {
    ((w as f64 * h as f64 * fps * 0.09) as u32).clamp(2_000_000, 40_000_000)
}

fn free_space(p: &Path) -> Option<u64> {
    let mut free = 0u64;
    unsafe { windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(&HSTRING::from(p), Some(&mut free), None, None).ok()? };
    Some(free)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_real_videos_and_our_own_folders() {
        assert!(looks_like_video(b"\0\0\0\x20ftypisom...."));
        assert!(looks_like_video(&[0x1A, 0x45, 0xDF, 0xA3, 1, 2, 3, 4]));
        assert!(!looks_like_video(b"MZ\x90\0\x03\0\0\0"));
        assert!(!looks_like_video(b""));
        for bad in ["..", "../../x", "0123456789abcdeg", "0123", r"C:\Windows\Sys", "0123456789abcde/"] {
            assert!(dir_of(bad).is_none() && remove(bad).is_err(), "{bad}");
        }
        assert!(dir_of("0123456789abcdef").is_some());
    }

    #[test]
    fn what_is_not_a_video_is_refused_and_left_alone() {
        let d = std::env::temp_dir().join(format!("uis-wall-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        for (name, text) in [("notes.txt", "hello"), ("fake.mp4", "not a video at all")] {
            let f = d.join(name);
            std::fs::write(&f, text).unwrap();
            assert!(bring_in(&f, 0, 0, |_| {}).is_err());
            assert_eq!(std::fs::read_to_string(&f).unwrap(), text);
        }
        std::fs::remove_dir_all(d).unwrap();
    }

    /// The whole way with videos the test script makes (`UIS_VIDEO`: 1920 x 1080
    /// at 60, ours): as it is, lighter, still, list, remove. Its own app folder.
    #[test]
    #[ignore]
    fn video_end_to_end() {
        let from = PathBuf::from(std::env::var("UIS_VIDEO").expect("UIS_VIDEO"));
        let home = from.parent().unwrap().join(format!("home-{}", std::process::id()));
        // This process runs no other test (--exact).
        unsafe { std::env::set_var("LOCALAPPDATA", &home) };
        unsafe { windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED).unwrap() };
        let before = std::fs::read(&from).unwrap();
        let steps = std::cell::RefCell::new(vec![]);
        let a = add(&from, 0, 0, |p| steps.borrow_mut().push(p)).unwrap();
        println!("as it is: {a:?}");
        assert_eq!((a.width, a.height, a.lighter, a.fps.round()), (1920, 1080, false, 60.0));
        assert_eq!(std::fs::read(path(&a.id).unwrap()).unwrap(), before);
        assert_eq!(steps.borrow().last(), Some(&1.0));
        let b = add(&from, 720, 30, |_| {}).unwrap();
        println!("lighter: {b:?}");
        assert_eq!((b.width, b.height, b.lighter, b.fps.round()), (1280, 720, true, 30.0));
        let made = MediaEncodingProfile::CreateFromFileAsync(&storage(&path(&b.id).unwrap()).unwrap()).unwrap().join().unwrap().Video().unwrap();
        assert_eq!((made.Width().unwrap(), made.Height().unwrap()), (1280, 720));
        let still = std::fs::read(thumbnail(&a.id).unwrap()).unwrap();
        assert!(crate::picture::from_png(&still).is_some_and(|p| p.w == 640), "a still of 640 px");
        assert_eq!(list().len(), 2);
        // Stopped half way: nothing stays.
        assert!(add(&from, 480, 0, |_| cancel()).is_err());
        assert_eq!(list().len(), 2);
        remove(&a.id).unwrap();
        assert!(path(&a.id).is_none() && remove(&a.id).is_err());
        assert_eq!(std::fs::read_dir(folder()).unwrap().count(), 1);
        // The original is as it was.
        assert_eq!(std::fs::read(&from).unwrap(), before);
        std::fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn bitrates_stay_sensible() {
        assert_eq!(bitrate(320, 180, 10.0), 2_000_000);
        assert_eq!(bitrate(7680, 4320, 60.0), 40_000_000);
        assert!((5_000_000..7_000_000).contains(&bitrate(1920, 1080, 30.0)));
    }
}
