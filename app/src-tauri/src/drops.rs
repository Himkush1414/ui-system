//! Dropping something on the notch, or an app or a file on the dock (it is
//! pinned there; only what it is and where it is gets read).
//!
//! The notch's page lives in windows of the web view, partly of another
//! process, and a drop on those did not reach us. So while something is dragged
//! near the notch, and only then, a window of our own lies over the place the
//! notch opens to: nothing to see, nothing in it, one ordinary drop target of
//! Windows. It is there from the moment edges.rs notices a drag until the mouse
//! button is let go, so it never takes a click.
//!
//! Taken: files; files that exist only inside an app (an attachment, a picture
//! of a web page), kept in our own folder while they are on the shelf; a
//! picture; text. Always as a copy: what is dragged stays where it is.
//! Windows itself keeps apps that run as administrator from dropping on us.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::Instant;

use tauri::Emitter;
use windows::core::{implement, w, Ref, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, POINT, POINTL, RECT, S_OK};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER, IDataObject, DVASPECT_CONTENT, FORMATETC, TYMED_HGLOBAL, TYMED_ISTREAM};
use windows::Win32::System::DataExchange::RegisterClipboardFormatW;
use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
use windows::Win32::System::Ole::{
    IDropTarget, IDropTarget_Impl, RegisterDragDrop, ReleaseStgMedium, RevokeDragDrop, CF_DIB, CF_HDROP, CF_UNICODETEXT, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_NONE,
};
use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
use windows::Win32::UI::Shell::{CLSID_DragDropHelper, IDropTargetHelper, CFSTR_DROPDESCRIPTION, DROPIMAGE_COPY, DROPIMAGE_INVALID, DROPIMAGE_LINK};
use windows::Win32::UI::WindowsAndMessaging::*;

/// All files of one drop out of an app together.
const MOST_BYTES: usize = 200 * 1024 * 1024;
const MOST_FILES: usize = 50;
const MOST_TEXT: usize = 100_000;
/// Pinned by one drop at most.
const MOST_PINS: u32 = 12;

// -------------------------------------------------------------------- what

#[derive(serde::Serialize, Clone, Debug, PartialEq, Default)]
pub struct Got {
    pub files: Vec<String>,
    pub text: Option<String>,
}

#[derive(Debug, PartialEq, Clone)]
enum Told {
    Over(bool),
    Got(Got),
    /// The dock: where it is held, in screen pixels.
    At(i32, i32),
    /// The dock: the names and shell names of what was let go.
    Things(Vec<(String, String)>),
}

/// Who takes the drop: the notch reads what is in it, the dock only what it is.
#[derive(Debug, PartialEq, Clone, Copy)]
enum For {
    Notch,
    Dock,
}

fn named(name: PCWSTR) -> u16 {
    unsafe { RegisterClipboardFormatW(name) as u16 }
}
fn descriptors() -> u16 {
    named(w!("FileGroupDescriptorW"))
}
fn contents() -> u16 {
    named(w!("FileContents"))
}
fn png() -> u16 {
    named(w!("PNG"))
}

fn ask(format: u16, index: i32) -> FORMATETC {
    FORMATETC { cfFormat: format, ptd: std::ptr::null_mut(), dwAspect: DVASPECT_CONTENT.0, lindex: index, tymed: (TYMED_HGLOBAL.0 | TYMED_ISTREAM.0) as u32 }
}

fn has(d: &IDataObject, format: u16) -> bool {
    // Not is_ok(): "no such kind" may be S_FALSE, which counts as a success.
    let there = unsafe { d.QueryGetData(&ask(format, -1)) };
    there == S_OK
}

/// Is there anything in it we can take? Only the kinds are looked at.
fn takes(d: &IDataObject) -> bool {
    [CF_HDROP.0, descriptors(), png(), CF_DIB.0, CF_UNICODETEXT.0].into_iter().any(|f| has(d, f))
}

/// Files, folders and apps: things with a place in the shell.
fn is_things(d: &IDataObject) -> bool {
    has(d, CF_HDROP.0) || has(d, named(w!("Shell IDList Array")))
}

/// The apps and files in it, by their names in the shell. Nothing is opened.
fn things(d: &IDataObject) -> Vec<(String, String)> {
    use windows::Win32::UI::Shell::{IShellItemArray, SHCreateShellItemArrayFromDataObject, SIGDN, SIGDN_DESKTOPABSOLUTEPARSING, SIGDN_NORMALDISPLAY};
    let each = || -> windows::core::Result<Vec<(String, String)>> {
        unsafe {
            let all: IShellItemArray = SHCreateShellItemArrayFromDataObject(d)?;
            let mut out = Vec::new();
            for i in 0..all.GetCount()?.min(MOST_PINS) {
                let it = all.GetItemAt(i)?;
                let name = |what: SIGDN| {
                    let p = it.GetDisplayName(what)?;
                    let s = p.to_string().unwrap_or_default();
                    windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as *const _));
                    windows::core::Result::Ok(s)
                };
                out.push((name(SIGDN_NORMALDISPLAY)?, name(SIGDN_DESKTOPABSOLUTEPARSING)?));
            }
            Ok(out)
        }
    };
    match each() {
        Ok(all) if !all.is_empty() => all,
        // Not from Explorer: many programs hand over a plain list of files only.
        _ => bytes(d, CF_HDROP.0, -1, 8 * 1024 * 1024).map(|b| paths(&b)).unwrap_or_default().into_iter().take(MOST_PINS as usize).map(|p| (String::new(), p)).collect(),
    }
}

/// One kind of the data, as plain bytes. None: not there, or larger than `most`.
fn bytes(d: &IDataObject, format: u16, index: i32, most: usize) -> Option<Vec<u8>> {
    unsafe {
        let mut m = d.GetData(&ask(format, index)).ok()?;
        let out = if m.tymed == TYMED_HGLOBAL.0 as u32 {
            let g = m.u.hGlobal;
            let len = GlobalSize(g);
            let p = GlobalLock(g) as *const u8;
            let v = (!p.is_null() && len <= most).then(|| std::slice::from_raw_parts(p, len).to_vec());
            let _ = GlobalUnlock(g);
            v
        } else if m.tymed == TYMED_ISTREAM.0 as u32 {
            (*m.u.pstm).as_ref().and_then(|s| {
                let mut v = Vec::new();
                let mut part = vec![0u8; 1 << 16];
                loop {
                    let mut n = 0u32;
                    if s.Read(part.as_mut_ptr() as *mut _, part.len() as u32, Some(&mut n)).is_err() {
                        return None;
                    }
                    if n == 0 {
                        return Some(v);
                    }
                    v.extend_from_slice(&part[..n as usize]);
                    if v.len() > most {
                        return None;
                    }
                }
            })
        } else {
            None
        };
        ReleaseStgMedium(&mut m);
        out
    }
}

fn utf16(b: &[u8]) -> String {
    let u: Vec<u16> = b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|c| *c != 0).collect();
    String::from_utf16_lossy(&u)
}

/// The paths in a DROPFILES block (wide or not).
fn paths(b: &[u8]) -> Vec<String> {
    let int = |at: usize| b.get(at..at + 4).and_then(|x| x.try_into().ok()).map(u32::from_le_bytes);
    let (Some(from), Some(wide)) = (int(0), int(16)) else { return Vec::new() };
    let Some(b) = b.get(from as usize..) else { return Vec::new() };
    if wide == 0 {
        return b.split(|c| *c == 0).take_while(|p| !p.is_empty()).map(|p| String::from_utf8_lossy(p).into_owned()).collect();
    }
    let u: Vec<u16> = b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    u.split(|c| *c == 0).take_while(|p| !p.is_empty()).map(String::from_utf16_lossy).collect()
}

/// The files a FILEGROUPDESCRIPTORW tells of: their place in it and their name.
fn inside(b: &[u8]) -> Vec<(i32, String)> {
    const EACH: usize = 592;
    const ATTRIBUTES: u32 = 4; // FD_ATTRIBUTES
    const FOLDER: u32 = 0x10;
    let Some(n) = b.get(..4).and_then(|x| x.try_into().ok()).map(u32::from_le_bytes) else { return Vec::new() };
    let int = |d: &[u8], at: usize| u32::from_le_bytes([d[at], d[at + 1], d[at + 2], d[at + 3]]);
    b[4..]
        .chunks_exact(EACH)
        .take(n as usize)
        .enumerate()
        .filter(|(_, d)| int(d, 0) & ATTRIBUTES == 0 || int(d, 36) & FOLDER == 0)
        .map(|(i, d)| (i as i32, utf16(&d[72..])))
        .collect()
}

/// A name another app gave, made safe: no folders, no signs Windows keeps for
/// itself, no device names.
fn safe_name(name: &str) -> String {
    let last = name.rsplit(['\\', '/']).next().unwrap_or_default();
    let clean: String = last.chars().map(|c| if c.is_control() || "<>:\"|?*".contains(c) { '_' } else { c }).collect();
    let clean = clean.trim_matches([' ', '.']);
    let (stem, end) = match clean.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() && e.len() <= 12 => (s, format!(".{e}")),
        _ => (clean, String::new()),
    };
    let stem: String = stem.trim().chars().take(100).collect();
    let first = stem.split('.').next().unwrap_or_default().trim().to_ascii_uppercase();
    let device = matches!(first.as_str(), "CON" | "PRN" | "AUX" | "NUL") || (first.len() == 4 && (first.starts_with("COM") || first.starts_with("LPT")) && first.ends_with(|c: char| c.is_ascii_digit()));
    match (stem.is_empty(), device) {
        (true, _) => format!("File{end}"),
        (_, true) => format!("_{stem}{end}"),
        _ => format!("{stem}{end}"),
    }
}

/// Writes one file into `folder` under a free name, marked as coming from
/// elsewhere, as a browser marks a download: Windows then asks before a
/// program in it runs.
fn keep(folder: &Path, name: &str, data: &[u8]) -> Option<String> {
    use std::io::Write;
    std::fs::create_dir_all(folder).ok()?;
    let name = safe_name(name);
    let (stem, end) = name.rsplit_once('.').map(|(s, e)| (s.to_string(), format!(".{e}"))).unwrap_or((name.clone(), String::new()));
    for i in 1..1000 {
        let path = folder.join(if i == 1 { name.clone() } else { format!("{stem} ({i}){end}") });
        // Never over a file that is there.
        let Ok(mut f) = std::fs::File::options().write(true).create_new(true).open(&path) else { continue };
        f.write_all(data).ok()?;
        drop(f);
        let _ = std::fs::write(format!("{}:Zone.Identifier", path.display()), "[ZoneTransfer]\r\nZoneId=3\r\n");
        return Some(path.to_string_lossy().into_owned());
    }
    None
}

/// The best of what is offered: real files, files inside an app, a picture, text.
fn read(d: &IDataObject, folder: &Path) -> Option<Got> {
    if let Some(files) = bytes(d, CF_HDROP.0, -1, 8 * 1024 * 1024).map(|b| paths(&b)).filter(|p| !p.is_empty()) {
        return Some(Got { files, text: None });
    }
    if let Some(list) = bytes(d, descriptors(), -1, 8 * 1024 * 1024) {
        let mut left = MOST_BYTES;
        let files: Vec<String> = inside(&list)
            .into_iter()
            .take(MOST_FILES)
            .filter_map(|(i, name)| {
                let b = bytes(d, contents(), i, left)?;
                left -= b.len();
                keep(folder, &name, &b)
            })
            .collect();
        if !files.is_empty() {
            return Some(Got { files, text: None });
        }
    }
    let picture = bytes(d, png(), -1, MOST_BYTES)
        .filter(|b| crate::picture::is_png(b))
        .or_else(|| crate::picture::to_png(&crate::picture::from_dib(&bytes(d, CF_DIB.0, -1, MOST_BYTES)?)?));
    if let Some(file) = picture.and_then(|p| keep(folder, "Dropped picture.png", &p)) {
        return Some(Got { files: vec![file], text: None });
    }
    let text = utf16(&bytes(d, CF_UNICODETEXT.0, -1, 4 * MOST_TEXT)?);
    (!text.trim().is_empty()).then(|| Got { files: Vec::new(), text: Some(text.chars().take(MOST_TEXT).collect()) })
}

// ------------------------------------------------------------------ target

/// A copy, or a link if the app allows only that. Never "moved": that would
/// tell the app to remove its own file.
fn effect(allowed: DROPEFFECT) -> DROPEFFECT {
    [DROPEFFECT_COPY, DROPEFFECT_LINK].into_iter().find(|e| allowed.0 & e.0 != 0).unwrap_or(DROPEFFECT_NONE)
}

fn told(e: *mut DROPEFFECT) -> DROPEFFECT {
    if e.is_null() { DROPEFFECT_NONE } else { unsafe { *e } }
}

/// Windows' helper that draws the dragged picture, and the window it is over.
struct Seen(IDropTargetHelper, HWND);
// SAFETY: made and used only on the thread that registers the drop target: OLE
// calls a target there and nowhere else (RegisterDragDrop).
unsafe impl Send for Seen {}
unsafe impl Sync for Seen {}

/// What is dragged, while it is over us: it is told what a drop here does.
#[derive(Default)]
struct Held(RefCell<Option<IDataObject>>);
// SAFETY: as Seen: touched only on the thread that OLE calls the target on.
unsafe impl Send for Held {}
unsafe impl Sync for Held {}

/// The words Windows shows beside the cursor (DROPDESCRIPTION: a small sign, then
/// two texts of 260 letters). None: its own again. Its own say "Copy", but
/// nothing is copied: the dock pins, the notch keeps it on the shelf.
fn words(whose: Option<For>) -> Vec<u8> {
    let (sign, text) = match whose {
        Some(For::Dock) => (DROPIMAGE_LINK, "Pin to the dock"),
        Some(For::Notch) => (DROPIMAGE_COPY, "Keep on the shelf"),
        None => (DROPIMAGE_INVALID, ""),
    };
    let mut b = sign.0.to_le_bytes().to_vec();
    b.extend(text.encode_utf16().flat_map(u16::to_le_bytes));
    b.resize(4 + 2 * 2 * 260, 0);
    b
}

#[implement(IDropTarget)]
struct Target {
    whose: For,
    folder: PathBuf,
    tell: Box<dyn Fn(Told) + Send + Sync>,
    good: AtomicBool,
    /// Where it was held last.
    last: AtomicI64,
    /// Shows the picture of what is dragged while it is over us: Windows draws
    /// it only over windows that ask for it.
    seen: Option<Seen>,
    held: Held,
}

impl Target {
    /// Says what a drop here does. An app that does not take the words keeps Windows' own.
    fn say(&self, whose: Option<For>) {
        if let Some(d) = self.held.0.borrow().as_ref() {
            let _ = crate::drag::put(d, unsafe { RegisterClipboardFormatW(CFSTR_DROPDESCRIPTION) } as u16, &words(whose));
        }
    }
    /// Tells the dock where it is held, when that has changed.
    fn at(&self, at: &POINTL) {
        if self.whose == For::Dock && self.good.load(Relaxed) && self.last.swap((at.x as i64) << 32 | (at.y as u32 as i64), Relaxed) != ((at.x as i64) << 32 | (at.y as u32 as i64)) {
            (self.tell)(Told::At(at.x, at.y));
        }
    }
    fn answer(&self, e: *mut DROPEFFECT) {
        if !e.is_null() {
            unsafe { *e = if self.good.load(Relaxed) { effect(*e) } else { DROPEFFECT_NONE } };
        }
    }
}

#[allow(non_snake_case)]
impl IDropTarget_Impl for Target_Impl {
    fn DragEnter(&self, d: Ref<IDataObject>, _: MODIFIERKEYS_FLAGS, at: &POINTL, e: *mut DROPEFFECT) -> windows::core::Result<()> {
        self.good.store(d.as_ref().is_some_and(if self.whose == For::Dock { is_things } else { takes }), Relaxed);
        self.answer(e);
        *self.held.0.borrow_mut() = d.as_ref().filter(|_| self.good.load(Relaxed)).cloned();
        self.say(Some(self.whose));
        if let (Some(Seen(s, h)), Some(d)) = (&self.seen, d.as_ref()) {
            let _ = unsafe { s.DragEnter(*h, d, &POINT { x: at.x, y: at.y }, told(e)) };
        }
        if self.good.load(Relaxed) {
            (self.tell)(Told::Over(true));
            self.last.store(i64::MIN, Relaxed);
            self.at(at);
        }
        Ok(())
    }
    fn DragOver(&self, _: MODIFIERKEYS_FLAGS, at: &POINTL, e: *mut DROPEFFECT) -> windows::core::Result<()> {
        self.answer(e);
        if let Some(Seen(s, _)) = &self.seen {
            let _ = unsafe { s.DragOver(&POINT { x: at.x, y: at.y }, told(e)) };
        }
        self.at(at);
        Ok(())
    }
    fn DragLeave(&self) -> windows::core::Result<()> {
        // Over the next window it says what that one does.
        self.say(None);
        self.held.0.take();
        if let Some(Seen(s, _)) = &self.seen {
            let _ = unsafe { s.DragLeave() };
        }
        if self.good.swap(false, Relaxed) {
            (self.tell)(Told::Over(false));
        }
        Ok(())
    }
    fn Drop(&self, d: Ref<IDataObject>, _: MODIFIERKEYS_FLAGS, at: &POINTL, e: *mut DROPEFFECT) -> windows::core::Result<()> {
        self.answer(e);
        self.held.0.take();
        if let (Some(Seen(s, _)), Some(d)) = (&self.seen, d.as_ref()) {
            let _ = unsafe { s.Drop(d, &POINT { x: at.x, y: at.y }, told(e)) };
        }
        if !self.good.swap(false, Relaxed) {
            return Ok(());
        }
        let _busy = crate::pulse::busy();
        if self.whose == For::Dock {
            self.at(at);
            let all = d.as_ref().map(things).unwrap_or_default();
            if all.is_empty() && !e.is_null() {
                unsafe { *e = DROPEFFECT_NONE };
            }
            // Always told, also when there is nothing in it: it says that the drag is over.
            (self.tell)(Told::Things(all));
            return Ok(());
        }
        let got = d.as_ref().and_then(|d| read(d, &self.folder));
        // What came is said first: the zone goes when it is already in its place.
        let nothing = got.is_none();
        if let Some(g) = got {
            (self.tell)(Told::Got(g));
        }
        (self.tell)(Told::Over(false));
        if nothing && !e.is_null() {
            unsafe { *e = DROPEFFECT_NONE };
        }
        Ok(())
    }
}

// ------------------------------------------------------------------ window

/// Where each notch opens to, and where each dock is, in screen pixels.
static PLACES: Mutex<Option<HashMap<String, [i32; 4]>>> = Mutex::new(None);

struct Area {
    window: HWND,
    /// Kept alive here; Windows holds it too.
    _target: IDropTarget,
}
thread_local! {
    static AREAS: RefCell<HashMap<String, Area>> = RefCell::new(HashMap::new());
    /// Since when the button is up, and since when the cursor is elsewhere.
    static QUIET: Cell<(Option<Instant>, Option<Instant>)> = const { Cell::new((None, None)) };
}

/// The page says where the notch opens to (CSS px relative to its monitor);
/// None: it takes nothing now.
#[tauri::command]
pub fn drop_area(app: tauri::AppHandle, window: tauri::WebviewWindow, rect: Option<[f64; 4]>) -> Result<(), String> {
    let label = window.label().to_string();
    if whose(&label).is_none() {
        return Err("takes no drops".into());
    }
    let mut g = PLACES.lock().unwrap();
    let map = g.get_or_insert_with(HashMap::new);
    let Some([x, y, w, h]) = rect else {
        map.remove(&label);
        drop(g);
        let _ = app.run_on_main_thread(move || hide(&label));
        return Ok(());
    };
    let m = crate::shell::view_monitor(&label).ok_or("monitor gone")?;
    let px = |v: f64| (v * m.scale).round() as i32;
    map.insert(label, [m.x + px(x), m.y + px(y), m.x + px(x + w), m.y + px(y + h)]);
    Ok(())
}

fn whose(label: &str) -> Option<For> {
    [("notch-", For::Notch), ("dock-", For::Dock)].into_iter().find(|(p, _)| label.starts_with(p)).map(|(_, w)| w)
}

/// Something is dragged close to this notch or over this dock (edges.rs, on its
/// own thread).
pub fn begin(app: &tauri::AppHandle, label: &str) {
    let (a, label) = (app.clone(), label.to_string());
    let _ = app.run_on_main_thread(move || {
        if let Err(e) = show(&a, &label) {
            uis_restore::log::line("app", &format!("drops: no place to drop on {label}: {e}"));
        }
    });
}

fn make(whose: For, owner: Option<HWND>, folder: PathBuf, tell: Box<dyn Fn(Told) + Send + Sync>) -> windows::core::Result<Area> {
    unsafe extern "system" fn proc(h: HWND, m: u32, w: windows::Win32::Foundation::WPARAM, l: windows::Win32::Foundation::LPARAM) -> windows::Win32::Foundation::LRESULT {
        match m {
            WM_MOUSEACTIVATE => windows::Win32::Foundation::LRESULT(MA_NOACTIVATE as isize),
            _ => unsafe { DefWindowProcW(h, m, w, l) },
        }
    }
    unsafe {
        let class = WNDCLASSW { lpfnWndProc: Some(proc), lpszClassName: w!("DreamUiDrop"), ..Default::default() };
        RegisterClassW(&class); // Again: refused, and the first one is used.
        // Owned by the notch, so it is always above it.
        let window = CreateWindowExW(WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST, w!("DreamUiDrop"), w!(""), WS_POPUP, 0, 0, 1, 1, owner, None, None, None)?;
        // 1 of 255: not to be seen, but there for the mouse.
        SetLayeredWindowAttributes(window, COLORREF(0), 1, LWA_ALPHA)?;
        let target: IDropTarget = Target { whose, folder, good: AtomicBool::new(false), last: AtomicI64::new(i64::MIN), tell, seen: CoCreateInstance(&CLSID_DragDropHelper, None, CLSCTX_INPROC_SERVER).ok().map(|s| Seen(s, window)), held: Held::default() }.into();
        if let Err(e) = RegisterDragDrop(window, &target) {
            let _ = DestroyWindow(window);
            return Err(e);
        }
        Ok(Area { window, _target: target })
    }
}

fn show(app: &tauri::AppHandle, label: &str) -> Result<(), String> {
    use tauri::Manager;
    let Some([l, t, r, b]) = PLACES.lock().unwrap().as_ref().and_then(|m| m.get(label).copied()) else { return Ok(()) };
    if !crate::edges::buttons_held() {
        return Ok(());
    }
    let owner = app.get_webview_window(label).and_then(|w| crate::shell::hwnd(&w)).ok_or("its window is gone")?;
    let who = whose(label).ok_or("takes no drops")?;
    AREAS.with_borrow_mut(|all| {
        if !all.contains_key(label) {
            let (app, to) = (app.clone(), label.to_string());
            let tell = move |t| {
                let name = to.clone();
                let to = tauri::EventTarget::webview_window(&to);
                let _ = match t {
                    // Relative to its monitor, as the page counts.
                    Told::At(x, y) => match crate::shell::view_monitor(&name) {
                        Some(m) => app.emit_to(to, "drop-at", [(x - m.x) as f64 / m.scale, (y - m.y) as f64 / m.scale]),
                        None => Ok(()),
                    },
                    Told::Things(all) => {
                        // The shell may take its time over a shortcut.
                        let (app, name) = (app.clone(), name.clone());
                        std::thread::spawn(move || {
                            let pins: Vec<crate::apps::Pin> = all.into_iter().filter_map(|(n, p)| crate::apps::pin_dropped(n, p)).collect();
                            uis_restore::log::line("app", &format!("drops: {} thing(s) for the dock", pins.len()));
                            let _ = app.emit_to(tauri::EventTarget::webview_window(&name), "drop-pins", pins);
                        });
                        Ok(())
                    }
                    Told::Over(on) => app.emit_to(to, "drop-over", on),
                    Told::Got(g) => {
                        uis_restore::log::line("app", &format!("drops: took {} file(s){}", g.files.len(), if g.text.is_some() { " and a text" } else { "" }));
                        app.emit_to(to, "drop-got", g)
                    }
                };
            };
            all.insert(label.to_string(), make(who, Some(owner), crate::kept::pasted(), Box::new(tell)).map_err(|e| e.message())?);
        }
        lay(all[label].window, [l, t, r, b]).map_err(|e| e.message())
    })
}

/// There from now on, until `look` finds that the drag is over.
fn lay(h: HWND, [l, t, r, b]: [i32; 4]) -> windows::core::Result<()> {
    QUIET.set((None, None));
    unsafe {
        SetWindowPos(h, Some(HWND_TOPMOST), l, t, r - l, b - t, SWP_NOACTIVATE | SWP_SHOWWINDOW)?;
        SetTimer(Some(h), 1, 50, Some(look));
    }
    Ok(())
}

fn hide(label: &str) {
    AREAS.with_borrow(|all| {
        if let Some(a) = all.get(label) {
            put_away(a.window);
        }
    });
}

fn put_away(h: HWND) {
    unsafe {
        let _ = KillTimer(Some(h), 1);
        let _ = ShowWindow(h, SW_HIDE);
    }
}

/// How long it may stay after the button is let go (the drop itself takes a
/// moment), and with the cursor elsewhere.
fn over(up_ms: Option<u128>, away_ms: Option<u128>) -> bool {
    up_ms.is_some_and(|m| m >= 200) || away_ms.is_some_and(|m| m >= 700)
}

/// Twenty times a second while it is there.
unsafe extern "system" fn look(h: HWND, _: u32, _: usize, _: u32) {
    let mut p = POINT::default();
    let mut r = RECT::default();
    let inside = unsafe { GetCursorPos(&mut p).is_ok() && GetWindowRect(h, &mut r).is_ok() } && p.x >= r.left && p.x < r.right && p.y >= r.top && p.y < r.bottom;
    let now = Instant::now();
    let (up, away) = QUIET.get();
    let up = (!crate::edges::buttons_held()).then(|| up.unwrap_or(now));
    let away = (!inside).then(|| away.unwrap_or(now));
    QUIET.set((up, away));
    let ms = |t: Option<Instant>| t.map(|t| (now - t).as_millis());
    if over(ms(up), ms(away)) {
        put_away(h);
    }
}

/// The notch or the dock goes away (main thread).
pub fn forget(label: &str) {
    if let Some(m) = PLACES.lock().unwrap().as_mut() {
        m.remove(label);
    }
    if let Some(a) = AREAS.with_borrow_mut(|all| all.remove(label)) {
        unsafe {
            put_away(a.window);
            let _ = RevokeDragDrop(a.window);
            let _ = DestroyWindow(a.window);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clip::{dropfiles, global, wide};
    use std::sync::Arc;
    use windows::Win32::System::Com::{STGMEDIUM, STGMEDIUM_0};
    use windows::Win32::System::Ole::{OleInitialize, DROPEFFECT_MOVE};
    use windows::Win32::UI::Shell::SHCreateDataObject;

    #[test]
    fn it_is_said_what_a_drop_does_and_taken_back_after() {
        let o = object(&[(CF_HDROP.0, -1, dropfiles(&["C:\\a.txt".into()]))]);
        let said = || {
            let b = bytes(&o, unsafe { RegisterClipboardFormatW(CFSTR_DROPDESCRIPTION) } as u16, -1, 4096).unwrap();
            // Windows may give a little more than was put in, never less.
            assert!(b.len() >= 1044);
            (i32::from_le_bytes(b[..4].try_into().unwrap()), utf16(&b[4..524]))
        };
        for (whose, sign, text) in [(For::Dock, DROPIMAGE_LINK, "Pin to the dock"), (For::Notch, DROPIMAGE_COPY, "Keep on the shelf")] {
            let t: IDropTarget = Target { whose, folder: folder("words"), good: AtomicBool::new(false), last: AtomicI64::new(i64::MIN), seen: None, held: Held::default(), tell: Box::new(|_| ()) }.into();
            let mut e = DROPEFFECT_COPY;
            unsafe { t.DragEnter(&o, MODIFIERKEYS_FLAGS(1), POINTL { x: 1, y: 1 }, &mut e).unwrap() };
            assert_eq!(said(), (sign.0, text.to_string()));
            unsafe { t.DragLeave().unwrap() };
            assert_eq!(said(), (DROPIMAGE_INVALID.0, String::new()));
        }
    }

    fn object(all: &[(u16, i32, Vec<u8>)]) -> IDataObject {
        unsafe {
            let _ = OleInitialize(None);
            let o: IDataObject = SHCreateDataObject(None, None, None).unwrap();
            for (f, i, b) in all {
                let m = STGMEDIUM { tymed: TYMED_HGLOBAL.0 as u32, u: STGMEDIUM_0 { hGlobal: global(b).unwrap() }, pUnkForRelease: std::mem::ManuallyDrop::new(None) };
                let mut what = ask(*f, *i);
                what.tymed = TYMED_HGLOBAL.0 as u32;
                o.SetData(&what, &m, true).unwrap();
            }
            o
        }
    }
    fn folder(name: &str) -> PathBuf {
        let f = std::env::temp_dir().join(format!("dream-ui-drops-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&f);
        f
    }
    /// A whole drag: in, over, let go. What the notch hears, and what the app is told.
    fn drag(o: &IDataObject, folder: &Path, allowed: DROPEFFECT) -> (Vec<Told>, DROPEFFECT) {
        drag_to(For::Notch, o, folder, allowed)
    }
    fn drag_to(whose: For, o: &IDataObject, folder: &Path, allowed: DROPEFFECT) -> (Vec<Told>, DROPEFFECT) {
        let heard = Arc::new(Mutex::new(Vec::new()));
        let h = heard.clone();
        let t: IDropTarget = Target { whose, folder: folder.into(), good: AtomicBool::new(false), last: AtomicI64::new(i64::MIN), seen: None, held: Held::default(), tell: Box::new(move |t| h.lock().unwrap().push(t)) }.into();
        let at = POINTL { x: 1, y: 1 };
        let mut e = allowed;
        unsafe {
            t.DragEnter(o, MODIFIERKEYS_FLAGS(1), at, &mut e).unwrap();
            e = allowed;
            t.DragOver(MODIFIERKEYS_FLAGS(1), at, &mut e).unwrap();
            if e == DROPEFFECT_NONE {
                // Windows does the same: no drop where nothing is taken.
                t.DragLeave().unwrap();
            } else {
                e = allowed;
                t.Drop(o, MODIFIERKEYS_FLAGS(0), at, &mut e).unwrap();
            }
        }
        let heard = std::mem::take(&mut *heard.lock().unwrap());
        (heard, e)
    }
    fn descriptor(files: &[(&str, bool)]) -> Vec<u8> {
        let mut b = (files.len() as u32).to_le_bytes().to_vec();
        for (name, is_folder) in files {
            let mut d = vec![0u8; 592];
            d[0] = 4;
            d[36] = if *is_folder { 0x10 } else { 0x20 };
            let n = wide(name);
            d[72..72 + n.len()].copy_from_slice(&n);
            b.extend(d);
        }
        b
    }

    #[test]
    fn files_are_taken_as_a_copy_and_only_named() {
        let list = vec![r"C:\Test\Lake at dawn.jpg".to_string(), r"C:\Test\Größe 測試.txt".to_string()];
        let o = object(&[(CF_HDROP.0, -1, dropfiles(&list))]);
        let (heard, e) = drag(&o, &folder("files"), DROPEFFECT(7));
        assert_eq!(heard, [Told::Over(true), Told::Got(Got { files: list, text: None }), Told::Over(false)]);
        assert_eq!(e, DROPEFFECT_COPY);
    }

    #[test]
    fn the_dock_hears_where_and_what_but_never_what_is_inside() {
        let f = folder("dock");
        std::fs::create_dir_all(&f).unwrap();
        let file = f.join("A plan.txt");
        std::fs::write(&file, "x").unwrap();
        let path = file.to_string_lossy().into_owned();
        let o = object(&[(CF_HDROP.0, -1, dropfiles(std::slice::from_ref(&path)))]);
        let (heard, e) = drag_to(For::Dock, &o, &f, DROPEFFECT(7));
        assert_eq!(e, DROPEFFECT_COPY);
        assert_eq!((&heard[0], &heard[1], heard.len()), (&Told::Over(true), &Told::At(1, 1), 3));
        let Some(Told::Things(all)) = heard.iter().find(|t| matches!(t, Told::Things(_))) else { panic!("{heard:?}") };
        assert_eq!(all.len(), 1);
        // A plain list of files has no names; the pin takes the file's own.
        assert!(all[0].0.is_empty() && all[0].1.eq_ignore_ascii_case(&path), "{all:?}");
        assert_eq!(crate::apps::pin_dropped(String::new(), path.clone()).unwrap().name, "A plan.txt");
        // As Explorer hands it over.
        let real: IDataObject = unsafe {
            use windows::Win32::UI::Shell::{BHID_DataObject, IShellItem, SHCreateItemFromParsingName};
            let it: IShellItem = SHCreateItemFromParsingName(&windows::core::HSTRING::from(&path), None).unwrap();
            it.BindToHandler(None, &BHID_DataObject).unwrap()
        };
        let all = things(&real);
        assert!(all.len() == 1 && all[0].0.starts_with("A plan") && all[0].1.eq_ignore_ascii_case(&path), "{all:?}");
        // Never moved, and a text or a picture is nothing for the dock.
        assert_eq!(drag_to(For::Dock, &o, &f, DROPEFFECT_MOVE).1, DROPEFFECT_NONE);
        assert_eq!(drag_to(For::Dock, &object(&[(CF_UNICODETEXT.0, -1, wide("text"))]), &f, DROPEFFECT_COPY), (vec![], DROPEFFECT_NONE));
        assert!(file.exists());
        std::fs::remove_dir_all(&f).unwrap();
        assert_eq!([whose("notch-0"), whose("dock-1"), whose("popup-0")], [Some(For::Notch), Some(For::Dock), None]);
    }

    #[test]
    fn it_never_says_moved() {
        let o = object(&[(CF_HDROP.0, -1, dropfiles(&[r"C:\Test\a.txt".into()]))]);
        assert_eq!(drag(&o, &folder("move"), DROPEFFECT_MOVE), (vec![Told::Over(true), Told::Over(false)], DROPEFFECT_NONE));
        assert_eq!(effect(DROPEFFECT(DROPEFFECT_MOVE.0 | DROPEFFECT_LINK.0)), DROPEFFECT_LINK);
    }

    #[test]
    fn files_inside_an_app_get_a_safe_place_and_the_mark_of_a_download() {
        let f = folder("inside");
        let o = object(&[(descriptors(), -1, descriptor(&[(r"..\..\evil.txt", false), ("Folder", true)])), (contents(), 0, b"hello".to_vec())]);
        let (heard, e) = drag(&o, &f, DROPEFFECT_COPY);
        let path = f.join("evil.txt");
        assert_eq!(heard.get(1), Some(&Told::Got(Got { files: vec![path.to_string_lossy().into_owned()], text: None })));
        assert_eq!((std::fs::read(&path).unwrap(), e), (b"hello".to_vec(), DROPEFFECT_COPY));
        assert!(std::fs::read_to_string(format!("{}:Zone.Identifier", path.display())).unwrap().contains("ZoneId=3"));
        // The same name again: beside the first one, never over it.
        assert!(keep(&f, "evil.txt", b"two").unwrap().ends_with("evil (2).txt"));
        std::fs::remove_dir_all(f).unwrap();
    }

    #[test]
    fn a_picture_and_a_text_are_taken_too() {
        let f = folder("picture");
        let red = crate::picture::to_png(&crate::picture::Rgba { w: 1, h: 1, px: vec![255, 0, 0, 255] }).unwrap();
        let (heard, _) = drag(&object(&[(png(), -1, red.clone())]), &f, DROPEFFECT_COPY);
        assert_eq!(std::fs::read(f.join("Dropped picture.png")).unwrap(), red);
        assert_eq!(heard.len(), 3);
        std::fs::remove_dir_all(&f).unwrap();
        let (heard, _) = drag(&object(&[(CF_UNICODETEXT.0, -1, wide("A line\nand another"))]), &f, DROPEFFECT_COPY);
        assert_eq!(heard.get(1), Some(&Told::Got(Got { files: vec![], text: Some("A line\nand another".into()) })));
        assert!(!f.exists(), "a text makes no file");
    }

    #[test]
    fn something_unknown_is_refused_and_the_next_drag_starts_afresh() {
        let odd = object(&[(named(w!("Dream UI test format")), -1, vec![1, 2, 3])]);
        assert_eq!(drag(&odd, &folder("odd"), DROPEFFECT_COPY), (vec![], DROPEFFECT_NONE));
    }

    #[test]
    fn broken_data_is_no_trouble() {
        for b in [vec![], vec![1, 2, 3], vec![255; 20], vec![255; 700]] {
            assert!(paths(&b).is_empty());
            let _ = inside(&b);
        }
        // An old list, not in wide characters.
        let mut old = dropfiles(&[]);
        old.truncate(20);
        old[16] = 0;
        old.extend(b"C:\\a.txt\0C:\\b.txt\0\0");
        assert_eq!(paths(&old), [r"C:\a.txt", r"C:\b.txt"]);
    }

    #[test]
    fn names_from_other_apps_are_made_safe() {
        for (from, to) in [("a.txt", "a.txt"), (r"C:\x\..\b.png", "b.png"), ("a/b/c", "c"), ("what?.jpg", "what_.jpg"), ("con.txt", "_con.txt"), ("COM1", "_COM1"), ("..", "File"), ("", "File"), ("a:stream.txt", "a_stream.txt"), ("name. ", "name")] {
            assert_eq!(safe_name(from), to, "{from:?}");
        }
        assert!(safe_name(&format!("{}.jpeg", "x".repeat(400))).len() <= 105);
    }

    /// For scripts/test/drop-window.ps1: the real window at DREAM_UI_DROP
    /// (l,t,r,b in screen pixels), laid there when a drag begins as the app does.
    #[test]
    #[ignore = "needs a mouse: drop-window.ps1"]
    fn a_real_window_for_a_real_drag() {
        let place: Vec<i32> = std::env::var("DREAM_UI_DROP").unwrap().split(',').map(|v| v.parse().unwrap()).collect();
        let place: [i32; 4] = place.try_into().unwrap();
        unsafe {
            let _ = windows::Win32::UI::HiDpi::SetProcessDpiAwarenessContext(windows::Win32::UI::HiDpi::DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            OleInitialize(None).unwrap();
            let a = make(For::Notch, None, folder("real"), Box::new(|t| println!("told {t:?}"))).unwrap();
            println!("ready");
            let (start, mut there) = (Instant::now(), false);
            while start.elapsed().as_secs() < 15 {
                let mut m = MSG::default();
                while PeekMessageW(&mut m, None, 0, 0, PM_REMOVE).as_bool() {
                    DispatchMessageW(&m);
                }
                let now = IsWindowVisible(a.window).as_bool();
                if there && !now {
                    println!("gone");
                }
                there = now;
                if !now && crate::edges::buttons_held() && crate::edges::dragging() {
                    println!("laid");
                    lay(a.window, place).unwrap();
                }
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            RevokeDragDrop(a.window).unwrap();
            DestroyWindow(a.window).unwrap();
        }
    }

    #[test]
    fn it_goes_when_the_button_is_up_or_the_cursor_elsewhere() {
        assert!(!over(None, None) && !over(Some(100), None) && !over(None, Some(600)));
        assert!(over(Some(200), None) && over(None, Some(700)));
    }
}
