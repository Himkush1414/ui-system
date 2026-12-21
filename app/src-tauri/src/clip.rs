//! Clipboard history for the notch. Off until the person switches it on.
//!
//! * Only what is copied from then on; what was there before is never read.
//! * What password managers and private apps mark as not for history is never
//!   recorded: ExcludeClipboardContentFromMonitorProcessing, Clipboard Viewer
//!   Ignore, CanIncludeInClipboardHistory = 0.
//! * In memory. A file is written only with "Keep after a restart", sealed
//!   with Windows' DPAPI for this account; the person's own snippets are
//!   always kept that way.
//! * Contents are never logged; only errors are, without any content.
//!
//! The clipboard formats (reading, DROPFILES, the exclusion rule) are adapted
//! from PixelPerch, src/clipboard/watch.rs and secret.rs, Copyright (c) 2026
//! Rover1218, MIT licence (THIRD_PARTY_NOTICES.txt).

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;
use windows::core::{w, HSTRING};
use windows::Win32::Foundation::{HANDLE, HGLOBAL, HLOCAL, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};
use windows::Win32::System::DataExchange::*;
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::System::Ole::{CF_DIB, CF_HDROP, CF_UNICODETEXT};
use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows::Win32::UI::WindowsAndMessaging::*;

use crate::picture;

/// On what we put there ourselves, so it is not recorded again.
const OURS: &str = "DreamUiInternal";
const PRIVATE: [&str; 2] = ["ExcludeClipboardContentFromMonitorProcessing", "Clipboard Viewer Ignore"];
/// All pictures together, whatever the number of items allows.
const MOST_TOGETHER: usize = 96 * 1024 * 1024;
const MOST_OWN: usize = 50;
const PREVIEW: usize = 600;

#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    pub on: bool,
    pub keep: usize,
    pub remember: bool,
    pub clear_on_lock: bool,
    pub max_mb: f64,
}

impl Default for Options {
    fn default() -> Self {
        Options { on: false, keep: 15, remember: false, clear_on_lock: false, max_mb: 5.0 }
    }
}

impl Options {
    fn tidy(mut self) -> Self {
        self.keep = self.keep.clamp(5, 50);
        self.max_mb = if self.max_mb.is_finite() { self.max_mb.clamp(0.1, 20.0) } else { 5.0 };
        self
    }
}

// No Debug outside tests: contents can never slip into a log.
#[derive(Serialize, Deserialize, Clone, PartialEq)]
#[cfg_attr(test, derive(Debug))]
#[serde(rename_all = "camelCase")]
pub enum What {
    Text(String),
    Files(Vec<String>),
    /// PNG bytes, as base64 in the sealed file.
    Image(#[serde(with = "b64")] Vec<u8>),
}

mod b64 {
    use super::{Engine, STANDARD};
    use serde::{Deserialize, Deserializer, Serializer};
    pub fn serialize<S: Serializer>(b: &[u8], s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&STANDARD.encode(b))
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<u8>, D::Error> {
        STANDARD.decode(String::deserialize(d)?).map_err(serde::de::Error::custom)
    }
}

impl What {
    fn size(&self) -> usize {
        match self {
            What::Text(t) => t.len(),
            What::Files(f) => f.iter().map(String::len).sum(),
            What::Image(b) => b.len(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Item {
    pub id: u32,
    pub what: What,
    pub at: i64,
    pub pinned: bool,
    /// Written by the person in the notch.
    pub own: bool,
    #[serde(skip)]
    thumb: Option<(String, u32, u32)>,
}

/// What a page gets: enough to show, never a whole large text.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    id: u32,
    kind: &'static str,
    text: String,
    /// Characters, or files.
    count: usize,
    files: Vec<String>,
    thumb: Option<String>,
    width: u32,
    height: u32,
    at: i64,
    pinned: bool,
    own: bool,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub on: bool,
    pub paused: bool,
    pub items: Vec<Card>,
}

#[derive(Default)]
pub struct History {
    next: u32,
    pub items: Vec<Item>,
}

impl History {
    /// A new copy goes first; the same content again only moves up.
    pub fn add(&mut self, what: What, now: i64, o: &Options) -> bool {
        let empty = matches!(&what, What::Text(t) if t.trim().is_empty()) || matches!(&what, What::Files(f) if f.is_empty());
        if empty || what.size() as f64 > o.max_mb * 1024.0 * 1024.0 {
            return false;
        }
        let item = match self.items.iter().position(|i| i.what == what) {
            Some(i) => Item { at: now, ..self.items.remove(i) },
            None => {
                self.next += 1;
                Item { id: self.next, what, at: now, pinned: false, own: false, thumb: None }
            }
        };
        self.items.insert(0, item);
        self.trim(o);
        true
    }

    pub fn add_own(&mut self, text: &str, now: i64) -> Result<(), String> {
        if text.trim().is_empty() {
            return Err("Write something first.".into());
        }
        if text.len() > 100_000 {
            return Err("A snippet holds up to 100,000 characters.".into());
        }
        if self.items.iter().filter(|i| i.own).count() >= MOST_OWN {
            return Err(format!("{MOST_OWN} snippets at most."));
        }
        self.next += 1;
        self.items.insert(0, Item { id: self.next, what: What::Text(text.into()), at: now, pinned: true, own: true, thumb: None });
        Ok(())
    }

    /// Pinned items and own snippets do not count and never fall out.
    pub fn trim(&mut self, o: &Options) {
        let (mut left, mut bytes) = (o.keep, 0);
        self.items.retain(|i| {
            if i.pinned || i.own {
                return true;
            }
            bytes += i.what.size();
            let stays = left > 0 && bytes <= MOST_TOGETHER;
            left = left.saturating_sub(1);
            stays
        });
    }

    pub fn clear(&mut self) {
        self.items.retain(|i| i.own);
    }
}

struct State {
    options: Options,
    paused: bool,
    history: History,
    window: isize,
    loaded: bool,
}

static STATE: Mutex<State> =
    Mutex::new(State { options: Options { on: false, keep: 15, remember: false, clear_on_lock: false, max_mb: 5.0 }, paused: false, history: History { next: 0, items: Vec::new() }, window: 0, loaded: false });

fn lock() -> MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(|e| e.into_inner())
}

fn now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

// ------------------------------------------------------------------- views

fn card(i: &mut Item) -> Card {
    let mut c = Card { id: i.id, kind: "text", text: String::new(), count: 0, files: vec![], thumb: None, width: 0, height: 0, at: i.at, pinned: i.pinned, own: i.own };
    match &i.what {
        What::Text(t) => {
            c.kind = if picture::is_link(t) { "link" } else { "text" };
            c.count = t.chars().count();
            c.text = t.chars().take(PREVIEW).collect();
        }
        What::Files(f) => {
            c.kind = "files";
            c.count = f.len();
            c.files = f.iter().take(20).cloned().collect();
        }
        What::Image(png) => {
            c.kind = "image";
            if i.thumb.is_none() {
                i.thumb = picture::from_png(png).map(|p| {
                    let (w, h) = (p.w, p.h);
                    let small = picture::to_png(&picture::shrink(&p, 360)).unwrap_or_default();
                    (format!("data:image/png;base64,{}", STANDARD.encode(small)), w, h)
                });
            }
            if let Some((url, w, h)) = &i.thumb {
                (c.thumb, c.width, c.height) = (Some(url.clone()), *w, *h);
            }
        }
    }
    c
}

fn view(s: &mut State) -> View {
    let mut items: Vec<Card> = s.history.items.iter_mut().map(card).collect();
    items.sort_by_key(|c| !c.pinned); // Stable: newest first within each.
    View { on: s.options.on, paused: s.paused, items }
}

fn tell(s: &mut State) {
    if let Some(app) = crate::hub::app() {
        let v = view(s);
        for (label, w) in tauri::Manager::webview_windows(app) {
            // Only the notch: no other window has any use for it.
            if label.starts_with("notch-") {
                let _ = tauri::Emitter::emit_to(&w, tauri::EventTarget::webview_window(&label), "clip-changed", &v);
            }
        }
    }
}

// -------------------------------------------------------------------- disk

fn file(name: &str) -> std::path::PathBuf {
    uis_restore::paths::config_dir().join("notch").join(name)
}

/// Seal (`on`) or open bytes for this Windows account.
pub fn protect(bytes: &[u8], on: bool) -> Option<Vec<u8>> {
    let input = CRYPT_INTEGER_BLOB { cbData: bytes.len() as u32, pbData: bytes.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if on {
            CryptProtectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        } else {
            CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        }
        .ok()?;
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = windows::Win32::Foundation::LocalFree(Some(HLOCAL(out.pbData as *mut _)));
        Some(v)
    }
}

fn read_sealed(name: &str) -> Vec<Item> {
    std::fs::read(file(name)).ok().and_then(|b| protect(&b, false)).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write_sealed(name: &str, items: &[&Item]) {
    let path = file(name);
    if items.is_empty() {
        let _ = std::fs::remove_file(path);
        return;
    }
    let done = serde_json::to_vec(items).ok().and_then(|b| protect(&b, true)).map(|b| uis_restore::paths::write_atomic(&path, &b));
    if !matches!(done, Some(Ok(()))) {
        uis_restore::log::line("app", "clipboard: could not save the sealed file");
    }
}

/// Snippets always, the history only when it is to be kept.
fn save(s: &State) {
    write_sealed("snippets.bin", &s.history.items.iter().filter(|i| i.own).collect::<Vec<_>>());
    let rest: Vec<&Item> = if s.options.remember { s.history.items.iter().filter(|i| !i.own).collect() } else { vec![] };
    write_sealed("clipboard.bin", &rest);
}

fn load(s: &mut State) {
    if std::mem::replace(&mut s.loaded, true) {
        return;
    }
    let mut items = read_sealed("snippets.bin");
    if s.options.remember {
        items.extend(read_sealed("clipboard.bin"));
    }
    for i in &mut items {
        s.history.next += 1;
        i.id = s.history.next;
    }
    s.history.items = items;
}

// ----------------------------------------------------------- the clipboard

/// Is a copy with these registered formats recorded? `can_include`: what
/// CanIncludeInClipboardHistory says, if it is there.
pub fn recorded(names: &[String], can_include: Option<u32>) -> bool {
    can_include != Some(0) && !names.iter().any(|n| n == OURS || PRIVATE.contains(&n.as_str()))
}

fn format(name: &str) -> u32 {
    unsafe { RegisterClipboardFormatW(&HSTRING::from(name)) }
}

struct Open;
impl Open {
    /// Another app may hold it for a moment.
    fn new(owner: HWND) -> Option<Open> {
        for _ in 0..5 {
            if unsafe { OpenClipboard(Some(owner)) }.is_ok() {
                return Some(Open);
            }
            std::thread::sleep(Duration::from_millis(30));
        }
        None
    }
}
impl Drop for Open {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseClipboard();
        }
    }
}

fn bytes_of(f: u32, most: usize) -> Option<Vec<u8>> {
    unsafe {
        let g = HGLOBAL(GetClipboardData(f).ok()?.0);
        let size = GlobalSize(g);
        if size == 0 || size > most {
            return None;
        }
        let p = GlobalLock(g) as *const u8;
        if p.is_null() {
            return None;
        }
        let out = std::slice::from_raw_parts(p, size).to_vec();
        let _ = GlobalUnlock(g);
        Some(out)
    }
}

fn format_names() -> Vec<String> {
    let (mut names, mut f) = (Vec::new(), 0);
    loop {
        f = unsafe { EnumClipboardFormats(f) };
        if f == 0 {
            return names;
        }
        let mut buf = [0u16; 128];
        let n = unsafe { GetClipboardFormatNameW(f, &mut buf) };
        if n > 0 {
            names.push(String::from_utf16_lossy(&buf[..n as usize]));
        }
    }
}

fn files() -> Vec<String> {
    let Ok(h) = (unsafe { GetClipboardData(CF_HDROP.0 as u32) }) else { return vec![] };
    let drop = HDROP(h.0);
    unsafe {
        (0..DragQueryFileW(drop, u32::MAX, None).min(500))
            .map(|i| {
                let len = DragQueryFileW(drop, i, None) as usize;
                let mut buf = vec![0u16; len + 1];
                DragQueryFileW(drop, i, Some(&mut buf));
                String::from_utf16_lossy(&buf[..len])
            })
            .collect()
    }
}

/// What was just copied, unless it is private or too large. The formats'
/// names are looked at first; only then the content.
fn read(owner: HWND, most: usize) -> Option<What> {
    let _open = Open::new(owner)?;
    let can = format("CanIncludeInClipboardHistory");
    let has = |f: u32| unsafe { IsClipboardFormatAvailable(f) }.is_ok();
    let can_include = if has(can) { bytes_of(can, 64).and_then(|b| Some(u32::from_le_bytes(b.get(..4)?.try_into().ok()?))) } else { None };
    if !recorded(&format_names(), can_include) {
        return None;
    }
    let png = format("PNG");
    if has(CF_HDROP.0 as u32) {
        return Some(What::Files(files()));
    }
    // Before pictures: spreadsheets and documents add a picture of the text.
    if has(CF_UNICODETEXT.0 as u32) {
        let b = bytes_of(CF_UNICODETEXT.0 as u32, most.saturating_mul(2) + 2)?;
        let wide: Vec<u16> = b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|&u| u != 0).collect();
        return Some(What::Text(String::from_utf16_lossy(&wide)));
    }
    if has(png) {
        let b = bytes_of(png, most)?;
        return picture::is_png(&b).then_some(What::Image(b));
    }
    if has(CF_DIB.0 as u32) {
        // Bare pixels are larger than the PNG made of them.
        return picture::to_png(&picture::from_dib(&bytes_of(CF_DIB.0 as u32, 256 * 1024 * 1024)?)?).map(What::Image);
    }
    None
}

/// A CF_HDROP payload: a DROPFILES header, the paths, an empty one at the end.
pub fn dropfiles(paths: &[String]) -> Vec<u8> {
    let mut b = Vec::new();
    b.extend_from_slice(&20u32.to_le_bytes()); // where the paths begin
    b.extend_from_slice(&[0; 12]); // no point
    b.extend_from_slice(&1u32.to_le_bytes()); // wide characters
    for p in paths {
        b.extend(p.encode_utf16().chain([0]).flat_map(u16::to_le_bytes));
    }
    b.extend_from_slice(&[0, 0]);
    b
}

pub fn wide(t: &str) -> Vec<u8> {
    t.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect()
}

/// Memory Windows takes over.
pub fn global(data: &[u8]) -> windows::core::Result<HGLOBAL> {
    unsafe {
        let g = GlobalAlloc(GMEM_MOVEABLE, data.len().max(1))?;
        let p = GlobalLock(g) as *mut u8;
        if !p.is_null() {
            std::ptr::copy_nonoverlapping(data.as_ptr(), p, data.len());
            let _ = GlobalUnlock(g);
        }
        Ok(g)
    }
}

/// The formats an item is offered in, on the clipboard and in a drag.
pub fn offers(what: &What) -> Vec<(u32, Vec<u8>)> {
    match what {
        What::Text(t) => vec![(CF_UNICODETEXT.0 as u32, wide(t))],
        What::Files(f) => vec![(CF_HDROP.0 as u32, dropfiles(f))],
        What::Image(png) => {
            let mut v = vec![(format("PNG"), png.clone())];
            v.extend(picture::from_png(png).map(|p| (CF_DIB.0 as u32, picture::to_dib(&p))));
            v
        }
    }
}

fn write(owner: HWND, what: &What) -> windows::core::Result<()> {
    let _open = Open::new(owner).ok_or_else(windows::core::Error::from_thread)?;
    unsafe {
        EmptyClipboard()?;
        for (f, data) in offers(what) {
            SetClipboardData(f, Some(HANDLE(global(&data)?.0)))?;
        }
        SetClipboardData(format(OURS), Some(HANDLE(global(&[1])?.0)))?;
    }
    Ok(())
}

// ------------------------------------------------------------------ thread

const COPY: u32 = WM_APP + 1;
const QUIT: u32 = WM_APP + 2;
const SAVE_TIMER: usize = 1;

unsafe extern "system" fn proc(h: HWND, m: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match m {
        WM_CLIPBOARDUPDATE => {
            let (listening, most) = {
                let s = lock();
                (s.options.on && !s.paused, (s.options.max_mb * 1024.0 * 1024.0) as usize)
            };
            if listening && let Some(what) = read(h, most) {
                let mut s = lock();
                let o = s.options.clone();
                if s.history.add(what, now(), &o) {
                    tell(&mut s);
                    later(h);
                }
            }
            LRESULT(0)
        }
        COPY => {
            let what = lock().history.items.iter().find(|i| i.id == wp.0 as u32).map(|i| i.what.clone());
            LRESULT(what.is_some_and(|w| write(h, &w).is_ok()) as isize)
        }
        WM_TIMER if wp.0 == SAVE_TIMER => {
            unsafe {
                let _ = KillTimer(Some(h), SAVE_TIMER);
            }
            save(&lock());
            LRESULT(0)
        }
        QUIT => {
            unsafe {
                let _ = DestroyWindow(h);
            }
            LRESULT(0)
        }
        WM_DESTROY => {
            unsafe {
                let _ = RemoveClipboardFormatListener(h);
                PostQuitMessage(0);
            }
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(h, m, wp, lp) },
    }
}

/// Written a little later: copies often come several at once.
fn later(h: HWND) {
    unsafe {
        SetTimer(Some(h), SAVE_TIMER, 2500, None);
    }
}

fn thread() -> windows::core::Result<()> {
    unsafe {
        let class = WNDCLASSW { lpfnWndProc: Some(proc), lpszClassName: w!("DreamUiClipboard"), ..Default::default() };
        RegisterClassW(&class); // Again: refused, and the first one is used.
        let h = CreateWindowExW(Default::default(), w!("DreamUiClipboard"), w!(""), Default::default(), 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None)?;
        AddClipboardFormatListener(h)?;
        {
            let mut s = lock();
            if !s.options.on {
                drop(s);
                let _ = DestroyWindow(h);
            } else {
                s.window = h.0 as isize;
            }
        }
        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            DispatchMessageW(&m);
        }
    }
    Ok(())
}

fn set(options: Options) {
    let options = options.tidy();
    let mut s = lock();
    if s.options == options && s.loaded == options.on {
        return;
    }
    let was = std::mem::replace(&mut s.options, options.clone());
    if options.on {
        load(&mut s);
        s.history.trim(&options);
        save(&s);
        if !was.on {
            let started = std::thread::Builder::new().name("clipboard".into()).spawn(|| {
                if let Err(e) = thread() {
                    uis_restore::log::line("app", &format!("clipboard: {e}"));
                }
            });
            if started.is_err() {
                s.options.on = false;
            }
        }
    } else if was.on {
        save(&s);
        // Out of memory too: what is to be kept is in its sealed file.
        s.history = History::default();
        (s.loaded, s.paused) = (false, false);
        let h = std::mem::take(&mut s.window);
        if h != 0 {
            unsafe {
                let _ = PostMessageW(Some(HWND(h as *mut _)), QUIT, WPARAM(0), LPARAM(0));
            }
        }
    }
    tell(&mut s);
}

/// The notch turned off, or the app ends.
pub fn stop() {
    let o = Options { on: false, ..lock().options.clone() };
    set(o);
    crate::drag::tidy();
}

/// Windows was locked: "Clear when I lock the PC".
pub fn locked() {
    let mut s = lock();
    if s.options.on && s.options.clear_on_lock {
        s.history.items.retain(|i| i.pinned || i.own);
        save(&s);
        tell(&mut s);
    }
}

// ---------------------------------------------------------------- commands

fn only_notch(w: &tauri::WebviewWindow) -> Result<(), String> {
    if w.label().starts_with("notch-") { Ok(()) } else { Err("not the notch".into()) }
}

#[tauri::command]
pub fn clip_set(window: tauri::WebviewWindow, options: Options) -> Result<(), String> {
    only_notch(&window)?;
    set(options);
    Ok(())
}

#[tauri::command]
pub fn clip_state(window: tauri::WebviewWindow) -> Result<View, String> {
    only_notch(&window)?;
    Ok(view(&mut lock()))
}

/// "copy" | "pin" | "delete" on one item; "pause" | "clear" on all.
#[tauri::command]
pub async fn clip_do(window: tauri::WebviewWindow, action: String, id: Option<u32>) -> Result<(), String> {
    only_notch(&window)?;
    if action == "copy" {
        let h = HWND(lock().window as *mut _);
        // To the thread that owns the window; the lock is free meanwhile.
        let done = unsafe { SendMessageW(h, COPY, Some(WPARAM(id.unwrap_or(0) as usize)), None) };
        return if done.0 == 1 { Ok(()) } else { Err("Another app is using the clipboard. Try again.".into()) };
    }
    let mut s = lock();
    match (action.as_str(), id) {
        ("pin", Some(id)) => {
            if let Some(i) = s.history.items.iter_mut().find(|i| i.id == id && !i.own) {
                i.pinned = !i.pinned;
            }
        }
        ("delete", Some(id)) => s.history.items.retain(|i| i.id != id),
        ("pause", _) => s.paused = !s.paused,
        ("clear", _) => s.history.clear(),
        _ => return Err("unknown clipboard action".into()),
    }
    save(&s);
    tell(&mut s);
    Ok(())
}

#[tauri::command]
pub fn clip_add(window: tauri::WebviewWindow, text: String) -> Result<(), String> {
    only_notch(&window)?;
    let mut s = lock();
    s.history.add_own(&text, now())?;
    save(&s);
    tell(&mut s);
    Ok(())
}

/// Test items made here, straight into the memory (debug builds): the live
/// tests never touch the person's clipboard.
#[cfg(debug_assertions)]
pub fn dev_items(file: &str) {
    let mut s = lock();
    let o = s.options.clone();
    let px = (0..160 * 100).flat_map(|i| if (i % 160) < 80 { [230, 60, 60, 255] } else { [40, 90, 220, 255] }).collect();
    if let Some(png) = picture::to_png(&picture::Rgba { w: 160, h: 100, px }) {
        s.history.add(What::Image(png), now(), &o);
    }
    s.history.add(What::Files(vec![file.into()]), now(), &o);
    s.history.add(What::Text("Dropped by the Dream UI test \u{2013} \u{e9}\u{20ac}".into()), now(), &o);
    tell(&mut s);
}

/// An item's content, for a drag.
pub fn content(id: u32) -> Option<What> {
    lock().history.items.iter().find(|i| i.id == id).map(|i| i.what.clone())
}


#[cfg(test)]
mod tests {
    use super::*;

    fn text(t: &str) -> What {
        What::Text(t.into())
    }

    #[test]
    fn what_password_managers_mark_is_never_recorded() {
        let names = |n: &[&str]| n.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert!(recorded(&names(&["HTML Format", "Rich Text Format"]), None));
        assert!(recorded(&names(&["CanIncludeInClipboardHistory"]), Some(1)));
        assert!(!recorded(&names(&["CanIncludeInClipboardHistory"]), Some(0)));
        for n in PRIVATE.iter().chain([&OURS]) {
            assert!(!recorded(&names(&["HTML Format", n]), None), "{n}");
        }
    }

    #[test]
    fn the_oldest_falls_out_but_never_a_pinned_one_or_a_snippet() {
        let (mut h, o) = (History::default(), Options { keep: 5, ..Default::default() });
        h.add_own("my address", 0).unwrap();
        h.add(text("first"), 1, &o);
        h.items[0].pinned = true;
        for i in 0..20 {
            assert!(h.add(text(&format!("copy {i}")), 2 + i, &o));
        }
        assert_eq!(h.items.len(), 7);
        assert!(h.items.iter().any(|i| i.what == text("first")) && h.items.iter().any(|i| i.own));
        assert!(h.items[0].what == text("copy 19"));
        // The same again moves up, with its place in the list, not twice.
        let id = h.items.iter().find(|i| i.what == text("copy 17")).unwrap().id;
        h.add(text("copy 17"), 99, &o);
        assert_eq!((h.items.len(), h.items[0].id, h.items[0].at), (7, id, 99));
        h.clear();
        assert!(h.items.len() == 1 && h.items[0].own, "clearing keeps what was written by hand");
    }

    #[test]
    fn empty_and_too_large_copies_are_left_out() {
        let (mut h, o) = (History::default(), Options { max_mb: 0.1, ..Default::default() }.tidy());
        assert!(!h.add(text("  \r\n "), 0, &o) && !h.add(What::Files(vec![]), 0, &o));
        assert!(!h.add(text(&"x".repeat(200_000)), 0, &o) && !h.add(What::Image(vec![0; 200_000]), 0, &o));
        assert!(h.add(text(&"x".repeat(50_000)), 0, &o));
        assert!(h.add_own(" ", 0).is_err());
        assert_eq!(Options { keep: 900, max_mb: f64::NAN, ..Default::default() }.tidy(), Options { keep: 50, max_mb: 5.0, ..Default::default() });
    }

    #[test]
    fn the_file_is_sealed_and_comes_back_whole() {
        let items = vec![
            Item { id: 1, what: text("top secret"), at: 5, pinned: true, own: true, thumb: None },
            Item { id: 2, what: What::Image(vec![1, 2, 3]), at: 6, pinned: false, own: false, thumb: None },
        ];
        let sealed = protect(&serde_json::to_vec(&items).unwrap(), true).unwrap();
        assert!(!sealed.windows(6).any(|w| w == b"secret"));
        let back: Vec<Item> = serde_json::from_slice(&protect(&sealed, false).unwrap()).unwrap();
        assert!(back.len() == 2 && back[0].what == items[0].what && back[1].what == items[1].what && back[0].own);
        let mut bad = sealed.clone();
        let n = bad.len() - 1;
        bad[n] ^= 1;
        assert!(protect(&bad, false).is_none(), "a changed file is refused");
    }

    #[test]
    fn dropfiles_has_its_header_and_two_ends() {
        let b = dropfiles(&["C:\\a.txt".into(), "D:\\ü".into()]);
        assert_eq!((b[0], b[16], b.len()), (20, 1, 20 + 2 * (9 + 5) + 2));
        assert_eq!(&b[b.len() - 4..], [0; 4]);
    }

    /// The whole way with a real clipboard, but one of its own: a window
    /// station made for this test, in a process of its own. The person's
    /// clipboard and settings folder are never touched.
    ///   cargo test -p ui-system private_clipboard -- --ignored
    #[test]
    #[ignore = "needs a process of its own (scripts/test/clipboard.ps1)"]
    fn private_clipboard_end_to_end() {
        use windows::Win32::System::StationsAndDesktops::*;
        let dir = std::env::temp_dir().join(format!("dream-ui-clip-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        unsafe {
            std::env::set_var("APPDATA", &dir);
            std::env::set_var("LOCALAPPDATA", &dir);
        }
        assert!(file("x").starts_with(&dir), "the test keeps to its own folder");
        unsafe {
            let station = CreateWindowStationW(None, 0, 0x37F, None).expect("a window station of its own");
            SetProcessWindowStation(station).expect("move to it");
            let desk = CreateDesktopW(w!("test"), None, None, Default::default(), 0x1FF, None).expect("a desktop on it");
            SetThreadDesktop(desk).expect("use it");
            let mut name = [0u16; 64];
            GetUserObjectInformationW(HANDLE(GetProcessWindowStation().unwrap().0), UOI_NAME, Some(name.as_mut_ptr() as *mut _), 128, None).unwrap();
            assert!(!String::from_utf16_lossy(&name).starts_with("WinSta0"), "never on the person's window station");
        }
        // Another app, as far as our own code can tell.
        let put = |items: &[(u32, Vec<u8>)]| {
            let _open = Open::new(HWND::default()).expect("open");
            unsafe {
                EmptyClipboard().unwrap();
                for (f, b) in items {
                    SetClipboardData(*f, Some(HANDLE(global(b).unwrap().0))).unwrap();
                }
            }
        };
        let text = |t: &str| (CF_UNICODETEXT.0 as u32, wide(t));
        let wait = |n: usize| {
            for _ in 0..60 {
                if lock().history.items.len() == n {
                    break;
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            std::thread::sleep(Duration::from_millis(60));
            let s = lock();
            assert_eq!(s.history.items.len(), n);
            s.history.items.first().map(|i| i.what.clone())
        };
        put(&[text("there before")]);
        // The listener's thread must be on this desktop too: run it here.
        set(Options { on: true, keep: 5, ..Default::default() });
        for _ in 0..80 {
            if lock().window != 0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        assert!(lock().window != 0, "it listens");
        assert_eq!(wait(0), None, "what was there before is not read");
        put(&[text("one")]);
        assert_eq!(wait(1), Some(What::Text("one".into())));
        for hide in PRIVATE {
            put(&[text("pa55word"), (format(hide), vec![1])]);
            wait(1);
        }
        put(&[text("pa55word"), (format("CanIncludeInClipboardHistory"), vec![0; 4])]);
        wait(1);
        // Cells of a spreadsheet: text with a picture of it.
        let picture = picture::Rgba { w: 2, h: 2, px: [200, 10, 20, 255].repeat(4) };
        put(&[(CF_DIB.0 as u32, picture::to_dib(&picture)), text("cells")]);
        assert_eq!(wait(2), Some(What::Text("cells".into())));
        put(&[(CF_DIB.0 as u32, picture::to_dib(&picture))]);
        let Some(What::Image(png)) = wait(3) else { panic!("a picture") };
        assert_eq!(picture::from_png(&png).unwrap().px, picture.px);
        put(&[(CF_HDROP.0 as u32, dropfiles(&["C:\\a.txt".into(), "C:\\b c.txt".into()]))]);
        assert_eq!(wait(4), Some(What::Files(vec!["C:\\a.txt".into(), "C:\\b c.txt".into()])));
        // Copied back: there for others, and not recorded a second time.
        let id = lock().history.items.iter().find(|i| i.what == What::Text("one".into())).unwrap().id;
        let h = lock().window;
        assert_eq!(unsafe { SendMessageW(HWND(h as *mut _), COPY, Some(WPARAM(id as usize)), None) }.0, 1);
        wait(4);
        {
            let _open = Open::new(HWND::default()).unwrap();
            assert_eq!(bytes_of(CF_UNICODETEXT.0 as u32, 1000).unwrap(), wide("one"));
        }
        lock().paused = true;
        put(&[text("while paused")]);
        wait(4);
        lock().paused = false;
        // Nothing on disk unless it is to be kept; then sealed; then gone.
        save(&lock());
        assert!(!file("clipboard.bin").exists() && !file("snippets.bin").exists());
        set(Options { on: true, keep: 5, remember: true, ..Default::default() });
        let kept = std::fs::read(file("clipboard.bin")).unwrap();
        assert!(!kept.windows(5).any(|w| w == b"cells"));
        set(Options { on: false, keep: 5, remember: true, ..Default::default() });
        assert!(lock().history.items.is_empty(), "off: out of memory");
        std::thread::sleep(Duration::from_millis(200));
        set(Options { on: true, keep: 5, remember: true, clear_on_lock: true, ..Default::default() });
        assert_eq!(lock().history.items.len(), 4, "it comes back after a restart");
        lock().history.add_own("my snippet", 1).unwrap();
        locked();
        assert_eq!(lock().history.items.len(), 1, "locked: only what was written by hand stays");
        assert!(!file("clipboard.bin").exists() && file("snippets.bin").exists());
        stop();
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
