//! Dragging something out of the notch into any app: text as text, pictures as
//! pictures (and as a file, for apps that only take files), files as files.
//! Windows' own drag and drop; we are only its source.
//!
//! Adapted from PixelPerch, src/clipboard/dragout.rs, Copyright (c) 2026
//! Rover1218, MIT licence (THIRD_PARTY_NOTICES.txt).

use crate::clip::{self, What};
use std::sync::atomic::{AtomicBool, Ordering};
use windows::core::{implement, BOOL, HRESULT};
use windows::Win32::Foundation::{DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, S_OK};
use windows::Win32::System::Com::{IDataObject, DVASPECT_CONTENT, FORMATETC, STGMEDIUM, STGMEDIUM_0, TYMED_HGLOBAL};
use windows::Win32::System::DataExchange::RegisterClipboardFormatW;
use windows::Win32::System::Ole::{DoDragDrop, IDropSource, IDropSource_Impl, OleInitialize, OleUninitialize, CF_HDROP, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_MOVE};
use windows::Win32::System::SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows::Win32::UI::Shell::{SHCreateDataObject, CFSTR_PREFERREDDROPEFFECT};
use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SWAPBUTTON};

#[implement(IDropSource)]
struct Source;

impl IDropSource_Impl for Source_Impl {
    fn QueryContinueDrag(&self, escape: BOOL, keys: MODIFIERKEYS_FLAGS) -> HRESULT {
        if escape.as_bool() {
            DRAGDROP_S_CANCEL
        } else if keys.0 & MK_LBUTTON.0 == 0 {
            DRAGDROP_S_DROP
        } else {
            S_OK
        }
    }
    fn GiveFeedback(&self, _: DROPEFFECT) -> HRESULT {
        DRAGDROP_S_USEDEFAULTCURSORS
    }
}

fn put(o: &IDataObject, format: u16, data: &[u8]) -> windows::core::Result<()> {
    let f = FORMATETC { cfFormat: format, ptd: std::ptr::null_mut(), dwAspect: DVASPECT_CONTENT.0, lindex: -1, tymed: TYMED_HGLOBAL.0 as u32 };
    let m = STGMEDIUM { tymed: TYMED_HGLOBAL.0 as u32, u: STGMEDIUM_0 { hGlobal: clip::global(data)? }, pUnkForRelease: std::mem::ManuallyDrop::new(None) };
    // true: the data object owns the memory from here on.
    unsafe { o.SetData(&f, &m, true) }
}

/// A picture that is dragged also exists as a file, for apps that only take
/// files: in our own folder, gone again after the next drag or with the notch.
fn folder() -> std::path::PathBuf {
    uis_restore::paths::local_dir().join("drag")
}

pub fn tidy() {
    if let Ok(all) = std::fs::read_dir(folder()) {
        for f in all.flatten() {
            let _ = std::fs::remove_file(f.path());
        }
        let _ = std::fs::remove_dir(folder());
    }
}

fn as_file(png: &[u8]) -> Option<String> {
    tidy();
    let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
    let path = folder().join(format!("Picture {ms}.png"));
    std::fs::create_dir_all(folder()).ok()?;
    std::fs::write(&path, png).ok()?;
    Some(path.to_string_lossy().into_owned())
}

fn data(what: &What, moves: bool) -> windows::core::Result<IDataObject> {
    unsafe {
        let o: IDataObject = SHCreateDataObject(None, None, None)?;
        for (f, bytes) in clip::offers(what) {
            put(&o, f as u16, &bytes)?;
        }
        if let What::Image(png) = what && let Some(file) = as_file(png) {
            put(&o, CF_HDROP.0, &clip::dropfiles(&[file]))?;
        }
        // Explorer decides by the drive unless it is told.
        let want = if moves { DROPEFFECT_MOVE } else { DROPEFFECT_COPY };
        put(&o, RegisterClipboardFormatW(CFSTR_PREFERREDDROPEFFECT) as u16, &want.0.to_le_bytes())?;
        Ok(o)
    }
}

/// The button that drags is still held (the page's message took a moment).
fn held() -> bool {
    unsafe {
        let button = if GetSystemMetrics(SM_SWAPBUTTON) != 0 { VK_RBUTTON } else { VK_LBUTTON };
        GetAsyncKeyState(button.0 as i32) < 0
    }
}

static OUT: AtomicBool = AtomicBool::new(false);
/// Is it we who drag something now?
pub fn out() -> bool {
    OUT.load(Ordering::SeqCst)
}

/// Runs until the drop or Esc. "copy", "move" or "none".
fn drag(what: &What, moves: bool) -> windows::core::Result<&'static str> {
    if !held() {
        return Ok("none");
    }
    unsafe {
        let ole = OleInitialize(None).is_ok();
        let done = data(what, moves).and_then(|o| {
            let source: IDropSource = Source.into();
            let allowed = DROPEFFECT(DROPEFFECT_COPY.0 | if moves { DROPEFFECT_MOVE.0 } else { 0 });
            let mut effect = DROPEFFECT(0);
            OUT.store(true, Ordering::SeqCst);
            let r = DoDragDrop(&o, &source, allowed, &mut effect);
            OUT.store(false, Ordering::SeqCst);
            r.ok()?;
            Ok(if r != DRAGDROP_S_DROP || effect.0 == 0 {
                "none"
            } else if effect.0 & DROPEFFECT_MOVE.0 != 0 {
                "move"
            } else {
                "copy"
            })
        });
        if ole {
            OleUninitialize();
        }
        done
    }
}

/// Drag a clipboard item (`clip`) or files (`paths`) out of the notch. Answers
/// when it is over. Files are copied unless `moves`; it is the app they are
/// dropped on that does it, never we.
#[tauri::command]
pub async fn drag_out(app: tauri::AppHandle, window: tauri::WebviewWindow, clip: Option<u32>, paths: Option<Vec<String>>, text: Option<String>, moves: bool) -> Result<String, String> {
    if !window.label().starts_with("notch-") {
        return Err("not the notch".into());
    }
    let what = match (clip, paths) {
        _ if text.is_some() => What::Text(text.unwrap_or_default()),
        (Some(id), _) => clip::content(id).ok_or("That is gone.")?,
        (None, Some(p)) if !p.is_empty() => What::Files(p.into_iter().filter(|p| std::path::Path::new(p).exists()).collect()),
        _ => return Err("nothing to drag".into()),
    };
    if matches!(&what, What::Files(f) if f.is_empty()) {
        return Err("Those files are not there any more.".into());
    }
    // Windows wants the thread that has the mouse: the one with the windows.
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _busy = crate::pulse::busy();
        let _ = tx.send(drag(&what, moves).map_err(|e| e.message()));
    })
    .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv().map_err(|e| e.to_string())).await.map_err(|e| e.to_string())??.map(str::to_string)
}
