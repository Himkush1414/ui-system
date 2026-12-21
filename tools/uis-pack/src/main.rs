//! uis-pack pack <folder> <file.msix>   folder with AppxManifest.xml -> package
//! uis-pack check <file.msix>           read it back with Windows' own reader
//! uis-pack manifest <AppxManifest.xml> check a manifest alone
//!
//! Uses the packaging library that is part of Windows, so no Windows SDK is
//! needed. The library itself refuses a manifest that breaks its rules. The
//! package is unsigned (the Store signs it) and nothing is ever installed.

use std::path::{Path, PathBuf};
use windows::Win32::Storage::Packaging::Appx::*;
use windows::Win32::System::Com::*;
use windows::Win32::UI::Shell::SHCreateStreamOnFileEx;
use windows::core::{HSTRING, PCWSTR, PWSTR, Result, w};

fn text(p: PWSTR) -> String {
    unsafe {
        let s = p.to_string().unwrap_or_default();
        CoTaskMemFree(Some(p.0 as *const _));
        s
    }
}

fn open(path: &Path) -> Result<IStream> {
    unsafe { SHCreateStreamOnFileEx(&HSTRING::from(path), (STGM_READ | STGM_SHARE_DENY_WRITE).0, 0, false, None) }
}

fn files(dir: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
    for e in std::fs::read_dir(dir)? {
        let p = e?.path();
        if p.is_dir() { files(&p, out)? } else { out.push(p) }
    }
    Ok(())
}

fn content_type(p: &Path) -> (PCWSTR, APPX_COMPRESSION_OPTION) {
    let dense = APPX_COMPRESSION_OPTION_NONE; // already compressed
    match p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "exe" | "dll" => (w!("application/x-msdownload"), APPX_COMPRESSION_OPTION_MAXIMUM),
        "png" => (w!("image/png"), dense),
        "jpg" | "jpeg" => (w!("image/jpeg"), dense),
        "webp" => (w!("image/webp"), dense),
        "json" => (w!("application/json"), APPX_COMPRESSION_OPTION_MAXIMUM),
        "xml" => (w!("application/xml"), APPX_COMPRESSION_OPTION_MAXIMUM),
        "txt" => (w!("text/plain"), APPX_COMPRESSION_OPTION_MAXIMUM),
        _ => (w!("application/octet-stream"), APPX_COMPRESSION_OPTION_MAXIMUM),
    }
}

fn factory() -> Result<IAppxFactory> {
    unsafe { CoCreateInstance(&AppxFactory, None, CLSCTX_INPROC_SERVER) }
}

fn pack(dir: &Path, out: &Path) -> std::result::Result<usize, Box<dyn std::error::Error>> {
    let mut list = Vec::new();
    files(dir, &mut list)?;
    list.sort();
    let manifest = dir.join("AppxManifest.xml");
    unsafe {
        let stream = SHCreateStreamOnFileEx(&HSTRING::from(out), (STGM_CREATE | STGM_WRITE | STGM_SHARE_EXCLUSIVE).0, 0x80, true, None)?;
        let settings = APPX_PACKAGE_SETTINGS {
            forceZip32: false.into(),
            hashMethod: std::mem::ManuallyDrop::new(Some(CreateUri(w!("http://www.w3.org/2001/04/xmlenc#sha256"), URI_CREATE_FLAGS(0), None)?)),
        };
        let writer = factory()?.CreatePackageWriter(&stream, &settings)?;
        let mut n = 0;
        for f in list.iter().filter(|f| **f != manifest) {
            let name = f.strip_prefix(dir)?.to_string_lossy().replace('/', "\\");
            let (kind, how) = content_type(f);
            writer.AddPayloadFile(&HSTRING::from(&name), kind, how, &open(f)?).map_err(|e| format!("{name}: {}", e.message()))?;
            n += 1;
        }
        writer.Close(&open(&manifest)?).map_err(|e| format!("Windows refuses the manifest: {}", e.message()))?;
        Ok(n)
    }
}

fn describe(m: &IAppxManifestReader) -> Result<()> {
    unsafe {
        let id = m.GetPackageId()?;
        let v = id.GetVersion()?;
        println!("identity   {}", text(id.GetName()?));
        println!("publisher  {}", text(id.GetPublisher()?));
        println!("version    {}.{}.{}.{}", v >> 48, (v >> 32) & 0xffff, (v >> 16) & 0xffff, v & 0xffff);
        let p = m.GetProperties()?;
        println!("name       {}", text(p.GetStringValue(w!("DisplayName"))?));
        let apps = m.GetApplications()?;
        while apps.GetHasCurrent()?.as_bool() {
            let a = apps.GetCurrent()?;
            println!("app        {} -> {}", text(a.GetStringValue(w!("Id"))?), text(a.GetStringValue(w!("Executable"))?));
            let _ = apps.MoveNext()?;
        }
    }
    Ok(())
}

fn check(file: &Path) -> std::result::Result<(), Box<dyn std::error::Error>> {
    unsafe {
        let reader = factory()?.CreatePackageReader(&open(file)?)?;
        describe(&reader.GetManifest()?)?;
        let it = reader.GetPayloadFiles()?;
        let (mut n, mut bytes) = (0, 0u64);
        while it.GetHasCurrent()?.as_bool() {
            let f = it.GetCurrent()?;
            let (name, size) = (text(f.GetName()?), f.GetSize()?);
            // Reading it to the end makes Windows compare every block's hash.
            let s = f.GetStream()?;
            let mut buf = vec![0u8; 1 << 16];
            let mut read = 0u64;
            loop {
                let mut got = 0;
                s.Read(buf.as_mut_ptr() as *mut _, buf.len() as u32, Some(&mut got)).ok()?;
                read += got as u64;
                if got == 0 { break; }
            }
            if read != size { return Err(format!("{name}: {read} of {size} bytes").into()); }
            println!("file       {name} {size}");
            n += 1;
            bytes += size;
            let _ = it.MoveNext()?;
        }
        println!("files      {n}, {bytes} bytes unpacked, all hashes right");
    }
    Ok(())
}

fn run() -> std::result::Result<(), Box<dyn std::error::Error>> {
    let a: Vec<PathBuf> = std::env::args_os().skip(1).map(PathBuf::from).collect();
    unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok()? };
    match (a.first().and_then(|c| c.to_str()), a.len()) {
        (Some("pack"), 3) => {
            let n = pack(&a[1], &a[2])?;
            println!("packed     {n} files, {} bytes", std::fs::metadata(&a[2])?.len());
        }
        (Some("check"), 2) => check(&a[1])?,
        (Some("manifest"), 2) => describe(&unsafe { factory()?.CreateManifestReader(&open(&a[1])?)? })?,
        _ => return Err("usage: uis-pack pack <folder> <file.msix> | check <file.msix> | manifest <AppxManifest.xml>".into()),
    }
    Ok(())
}

fn main() {
    if let Err(e) = run() {
        eprintln!("uis-pack: {e}");
        std::process::exit(1);
    }
}
