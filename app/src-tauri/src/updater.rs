//! "Download", then "Restart to finish" (Settings > General > Updates). Only
//! when the person presses the button; nothing happens on its own.
//!
//! What a release carries besides the zip: `update.json` (version, file, size,
//! SHA-256) and `update.sig`, an ECDSA P-256 signature over that file. The
//! public key is built in (data/update-key.txt); the private one lives with the
//! owner, never in the repository. Without a built-in key there is no Download
//! button, only the link to the release page.
//!
//! Order: signature, then version (only a newer one), then the file against its
//! size and hash, then unpacked into a folder of our own. The installed files
//! are only touched by `swap`, which renames them aside, puts the new ones in
//! place, and puts everything back if any step fails. Never asks for more
//! rights: it is the person's own folder.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use uis_restore::paths;

const KEY: &str = include_str!("../data/update-key.txt");
const REPO: &str = "/Himkush1414/ui-system/releases/download";
const MOST: u64 = 200 << 20;
const EXE: &str = "ui-system.exe";
/// Files of the version before, until the new one has run for a minute.
const ASIDE: &str = ".before-update";

/// Where the files come from. Tests put their own on this PC here.
#[derive(Clone)]
pub struct Source {
    pub host: String,
    pub port: u16,
    pub tls: bool,
    pub key: [u8; 64],
}

#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Manifest {
    pub version: String,
    pub file: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    /// "", "downloading", "checking", "ready", "failed"
    pub stage: String,
    pub done: u64,
    pub size: u64,
    pub version: String,
    pub error: Option<String>,
}

static NOW: Mutex<Option<Progress>> = Mutex::new(None);
static BUSY: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);

fn hex(s: &str) -> Option<Vec<u8>> {
    let s = s.trim();
    (s.is_ascii() && s.len().is_multiple_of(2)).then(|| (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok()).collect::<Option<_>>())?
}

fn source() -> Option<Source> {
    let key = hex(KEY)?.try_into().ok()?;
    Some(Source { host: "github.com".into(), port: 443, tls: true, key })
}

/// Can this copy bring itself up to date? It needs a key, and an installed
/// folder (made by install.ps1) to put the files in.
pub fn possible() -> bool {
    !cfg!(feature = "store") && source().is_some() && installed().is_some()
}

fn installed() -> Option<PathBuf> {
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    dir.join("install.json").exists().then_some(dir)
}

/// ECDSA P-256 over SHA-256, by Windows' own crypto.
pub fn signed(data: &[u8], signature: &[u8], key: &[u8; 64]) -> bool {
    use windows::Win32::Security::Cryptography::*;
    if signature.len() != 64 {
        return false;
    }
    let mut blob = Vec::with_capacity(72);
    blob.extend_from_slice(&BCRYPT_ECDSA_PUBLIC_P256_MAGIC.to_le_bytes());
    blob.extend_from_slice(&32u32.to_le_bytes());
    blob.extend_from_slice(key);
    unsafe {
        let mut hash = [0u8; 32];
        let mut k = BCRYPT_KEY_HANDLE::default();
        if BCryptHash(BCRYPT_SHA256_ALG_HANDLE, None, data, &mut hash).is_err() || BCryptImportKeyPair(BCRYPT_ECDSA_P256_ALG_HANDLE, None, BCRYPT_ECCPUBLIC_BLOB, &mut k, &blob, 0).is_err() {
            return false;
        }
        let ok = BCryptVerifySignature(k, None, &hash, signature, BCRYPT_FLAGS(0)).is_ok();
        let _ = BCryptDestroyKey(k);
        ok
    }
}

/// SHA-256 of a file, piece by piece.
fn sha256(path: &Path) -> Option<String> {
    use std::io::Read;
    use windows::Win32::Security::Cryptography::*;
    let mut f = std::fs::File::open(path).ok()?;
    unsafe {
        let mut h = BCRYPT_HASH_HANDLE::default();
        BCryptCreateHash(BCRYPT_SHA256_ALG_HANDLE, &mut h, None, None, 0).ok().ok()?;
        let mut buf = vec![0u8; 1 << 18];
        let mut good = true;
        loop {
            match f.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => good &= BCryptHashData(h, &buf[..n], 0).is_ok(),
                Err(_) => good = false,
            }
            if !good {
                break;
            }
        }
        let mut out = [0u8; 32];
        good &= BCryptFinishHash(h, &mut out, 0).is_ok();
        let _ = BCryptDestroyHash(h);
        good.then(|| out.iter().map(|b| format!("{b:02x}")).collect())
    }
}

/// The signed manifest, for exactly this version and newer than `current`.
pub fn read_manifest(json: &[u8], sig: &str, key: &[u8; 64], want: &str, current: &str) -> Result<Manifest, String> {
    let wrong = || "The update is not signed by this app's maker. Nothing was changed.".to_string();
    if !signed(json, &hex(sig).ok_or_else(wrong)?, key) {
        return Err(wrong());
    }
    let m: Manifest = serde_json::from_slice(json).map_err(|_| "The update's description could not be read.".to_string())?;
    if m.version != want || !crate::updates::is_newer(&m.version, current) {
        return Err("The update is not newer than this version. Nothing was changed.".into());
    }
    let hash_ok = m.sha256.len() == 64 && m.sha256.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    if m.file != format!("UISystem-{want}-x64.zip") || !hash_ok || m.size == 0 || m.size > MOST {
        return Err("The update's description is not as expected. Nothing was changed.".into());
    }
    Ok(m)
}

/// Every step up to "Restart to finish". Leaves the new files in `dir/files`.
pub fn fetch(from: &Source, want: &str, current: &str, dir: &Path, stop: &AtomicBool, mut tell: impl FnMut(&str, u64, u64)) -> Result<Manifest, String> {
    if crate::updates::parse(want).is_none() || want.contains(['/', '\\']) {
        return Err("That version has no number.".into());
    }
    let offline = || "The download did not finish. Check the internet connection and try again.".to_string();
    // Only this folder of ours, and it starts empty.
    let _ = std::fs::remove_dir_all(dir);
    std::fs::create_dir_all(dir).map_err(|_| "There is no room to download the update.".to_string())?;
    let small = |name: &str| {
        let mut out = Vec::new();
        crate::http::download(&from.host, from.port, from.tls, &format!("{REPO}/v{want}/{name}"), 64 << 10, stop, |b| {
            out.extend_from_slice(b);
            true
        })
        .map(|()| out)
        .ok_or_else(offline)
    };
    tell("downloading", 0, 0);
    let (json, sig) = (small("update.json")?, small("update.sig")?);
    let m = read_manifest(&json, &String::from_utf8_lossy(&sig), &from.key, want, current)?;
    let zip = dir.join("update.zip");
    {
        use std::io::Write;
        let mut f = std::fs::File::create(&zip).map_err(|e| e.to_string())?;
        let mut done = 0;
        let got = crate::http::download(&from.host, from.port, from.tls, &format!("{REPO}/v{want}/{}", m.file), m.size, stop, |b| {
            done += b.len() as u64;
            tell("downloading", done, m.size);
            f.write_all(b).is_ok()
        });
        if stop.load(Ordering::SeqCst) {
            return Err(String::new());
        }
        got.ok_or_else(offline)?;
        f.sync_all().map_err(|_| "There is no room to download the update.".to_string())?;
    }
    tell("checking", m.size, m.size);
    if zip.metadata().map(|x| x.len()).ok() != Some(m.size) || sha256(&zip).as_deref() != Some(&m.sha256) {
        return Err("The download is damaged. Nothing was changed; try again.".into());
    }
    unpack(&zip, &dir.join("files"))?;
    let _ = std::fs::remove_file(&zip);
    Ok(m)
}

/// Windows' own tar.exe reads zip files, and never writes outside `to`.
fn unpack(zip: &Path, to: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let bad = || "The update could not be unpacked. Nothing was changed.".to_string();
    std::fs::create_dir_all(to).map_err(|_| bad())?;
    let tar = PathBuf::from(std::env::var_os("SystemRoot").ok_or_else(bad)?).join("System32").join("tar.exe");
    let done = std::process::Command::new(tar).arg("-xf").arg(zip).arg("-C").arg(to).creation_flags(0x0800_0000).status().map_err(|_| bad())?;
    let whole = [EXE, "ui-system-watchdog.exe"].iter().all(|f| to.join(f).metadata().is_ok_and(|m| m.len() > 0));
    if done.success() && whole { Ok(()) } else { Err(bad()) }
}

fn files(dir: &Path, under: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
    for e in std::fs::read_dir(dir)? {
        let e = e?;
        let (kind, rel) = (e.file_type()?, under.join(e.file_name()));
        if kind.is_dir() {
            files(&e.path(), &rel, out)?;
        } else if kind.is_file() {
            out.push(rel);
        }
    }
    Ok(())
}

/// The new files in place of the installed ones. A running program may be
/// renamed, not overwritten: the old ones go to `ASIDE` first. If anything
/// fails, all of it is undone and the version from before is whole again.
pub fn swap(app: &Path, new: &Path, version: &str) -> Result<(), String> {
    let aside = app.join(ASIDE);
    let _ = std::fs::remove_dir_all(&aside);
    let mut list = Vec::new();
    files(new, Path::new(""), &mut list).map_err(|e| e.to_string())?;
    let (mut moved, mut put): (Vec<PathBuf>, Vec<PathBuf>) = Default::default();
    let mut go = || -> std::io::Result<()> {
        for f in &list {
            let (here, keep) = (app.join(f), aside.join(f));
            std::fs::create_dir_all(keep.parent().unwrap_or(&aside))?;
            if here.exists() {
                std::fs::rename(&here, &keep)?;
                moved.push(f.clone());
            }
            std::fs::create_dir_all(here.parent().unwrap_or(app))?;
            put.push(f.clone());
            std::fs::copy(new.join(f), &here)?;
        }
        note_version(app, &list, version)
    };
    let done = go();
    if done.is_ok() {
        return Ok(());
    }
    for f in &put {
        let _ = std::fs::remove_file(app.join(f));
    }
    let back = moved.iter().all(|f| std::fs::rename(aside.join(f), app.join(f)).is_ok());
    if back {
        let _ = std::fs::remove_dir_all(&aside);
    }
    Err(if back { "The new files could not be put in place. This version stays as it was.".into() } else { "The new files could not be put in place. Run the installer again to repair the app; your settings are kept.".into() })
}

/// install.json lists the files for the uninstaller: the new ones are added.
fn note_version(app: &Path, new: &[PathBuf], version: &str) -> std::io::Result<()> {
    let path = app.join("install.json");
    let bytes = std::fs::read(&path)?;
    let text = String::from_utf8_lossy(&bytes);
    let mut v: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(std::io::Error::other)?;
    let mut all: std::collections::BTreeSet<String> = v["files"].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()).unwrap_or_default();
    all.extend(new.iter().map(|f| f.to_string_lossy().replace('/', "\\")));
    v["files"] = all.into_iter().collect();
    v["version"] = version.into();
    paths::write_atomic(&path, &serde_json::to_vec_pretty(&v)?)
}

/// Back to the version from before (the new one did not start).
fn swap_back(app: &Path) {
    let aside = app.join(ASIDE);
    let mut list = Vec::new();
    if files(&aside, Path::new(""), &mut list).is_ok() {
        for f in list {
            // The new program may be running: aside it goes, never deleted here.
            let _ = std::fs::remove_file(app.join(&f));
            let _ = std::fs::rename(aside.join(&f), app.join(&f));
        }
    }
}

fn work_dir() -> PathBuf {
    paths::local_dir().join("update")
}

fn tell(app: &tauri::AppHandle, p: Progress) {
    use tauri::Emitter;
    *NOW.lock().unwrap_or_else(|e| e.into_inner()) = Some(p.clone());
    let _ = app.emit("update-progress", p);
}

#[tauri::command]
pub fn update_progress() -> Progress {
    NOW.lock().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_default()
}

/// The Download button. The version is the one the last check found, never
/// one from the caller.
#[tauri::command]
pub async fn update_download(app: tauri::AppHandle) -> Result<(), String> {
    let (Some(from), true) = (source(), possible()) else { return Err("This copy cannot update itself. Open the release page instead.".into()) };
    let want = crate::updates::update_state().latest.filter(|v| crate::updates::is_newer(v, crate::updates::CURRENT)).ok_or("There is no newer version.")?;
    if BUSY.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    STOP.store(false, Ordering::SeqCst);
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let mut last = std::time::Instant::now();
        let r = fetch(&from, &want, crate::updates::CURRENT, &work_dir(), &STOP, |stage, done, size| {
            // Ten times a second is plenty for a bar.
            if done == 0 || done == size || last.elapsed().as_millis() > 100 {
                last = std::time::Instant::now();
                tell(&app, Progress { stage: stage.into(), done, size, version: want.clone(), error: None });
            }
        });
        let end = match &r {
            Ok(_) => Progress { stage: "ready".into(), version: want.clone(), ..Default::default() },
            Err(e) if e.is_empty() => Progress::default(),
            Err(e) => Progress { stage: "failed".into(), version: want.clone(), error: Some(e.clone()), ..Default::default() },
        };
        if r.is_err() {
            let _ = std::fs::remove_dir_all(work_dir());
        }
        uis_restore::log::line("app", &format!("update {want}: {}", r.as_ref().err().map_or("downloaded and checked", |e| if e.is_empty() { "stopped" } else { e })));
        tell(&app, end);
        BUSY.store(false, Ordering::SeqCst);
    })
    .await;
    Ok(())
}

#[tauri::command]
pub fn update_stop() {
    STOP.store(true, Ordering::SeqCst);
}

/// "Restart to finish": files in place, the new version started (it waits for
/// this one), and this one leaves the way it always does: Windows restored.
#[tauri::command]
pub async fn update_finish(app: tauri::AppHandle) -> Result<(), String> {
    let ready = update_progress();
    let dir = installed().filter(|_| ready.stage == "ready").ok_or("Nothing is ready to install.")?;
    let (new, version) = (work_dir().join("files"), ready.version);
    let started = tauri::async_runtime::spawn_blocking(move || {
        swap(&dir, &new, &version)?;
        let ok = std::process::Command::new(dir.join(EXE)).arg("--after-update").arg(std::process::id().to_string()).current_dir(&dir).spawn();
        if ok.is_err() {
            swap_back(&dir);
            return Err("The new version did not start. This version stays as it was.".to_string());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?;
    match started {
        Ok(()) => {
            app.exit(0);
            Ok(())
        }
        Err(e) => {
            tell(&app, Progress { stage: "failed".into(), error: Some(e.clone()), ..Default::default() });
            Err(e)
        }
    }
}

/// `--after-update <pid>`: wait for the version before to be gone (20 s).
pub fn wait_for_the_one_before() {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE};
    let mut args = std::env::args().skip_while(|a| a != "--after-update").skip(1);
    if let Some(pid) = args.next().and_then(|p| p.parse::<u32>().ok()) {
        unsafe {
            if let Ok(h) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
                WaitForSingleObject(h, 20_000);
                let _ = CloseHandle(h);
            }
        }
    }
}

/// A minute after a start the version before is no longer needed.
pub fn start() {
    let Some(dir) = installed() else { return };
    let (aside, work) = (dir.join(ASIDE), work_dir());
    if !aside.exists() && !work.exists() {
        return;
    }
    let _ = std::thread::Builder::new().name("uis-update-tidy".into()).spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(60));
        if !BUSY.load(Ordering::SeqCst) && update_progress().stage.is_empty() {
            let _ = std::fs::remove_dir_all(aside);
            let _ = std::fs::remove_dir_all(work);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::io::{Read, Write};
    use windows::Win32::Security::Cryptography::*;

    /// A key pair that lives in this test's memory only.
    struct Throwaway(BCRYPT_KEY_HANDLE, [u8; 64]);
    impl Throwaway {
        fn new() -> Self {
            unsafe {
                let mut k = BCRYPT_KEY_HANDLE::default();
                BCryptGenerateKeyPair(BCRYPT_ECDSA_P256_ALG_HANDLE, &mut k, 256, 0).ok().unwrap();
                BCryptFinalizeKeyPair(k, 0).ok().unwrap();
                let (mut blob, mut n) = ([0u8; 72], 0);
                BCryptExportKey(k, None, BCRYPT_ECCPUBLIC_BLOB, Some(&mut blob), &mut n, 0).ok().unwrap();
                Self(k, blob[8..].try_into().unwrap())
            }
        }
        fn sign(&self, data: &[u8]) -> String {
            unsafe {
                let (mut hash, mut sig, mut n) = ([0u8; 32], [0u8; 64], 0);
                BCryptHash(BCRYPT_SHA256_ALG_HANDLE, None, data, &mut hash).ok().unwrap();
                BCryptSignHash(self.0, None, &hash, Some(&mut sig), &mut n, BCRYPT_FLAGS(0)).ok().unwrap();
                sig.iter().map(|b| format!("{b:02x}")).collect()
            }
        }
    }

    struct Dir(PathBuf);
    impl Dir {
        fn new(name: &str) -> Self {
            let d = std::env::temp_dir().join(format!("uis-update-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&d);
            std::fs::create_dir_all(&d).unwrap();
            Self(d)
        }
        fn put(&self, f: &str, text: &str) -> PathBuf {
            let p = self.0.join(f);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, text).unwrap();
            p
        }
        fn read(&self, f: &str) -> String {
            std::fs::read_to_string(self.0.join(f)).unwrap_or_default()
        }
    }
    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// A made-up GitHub on this PC: path -> (status, body, bytes really sent).
    fn server(files: HashMap<String, (u16, Vec<u8>, usize)>) -> u16 {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for s in l.incoming() {
                let mut s = s.unwrap();
                let mut got = Vec::new();
                let mut b = [0u8; 1024];
                while !got.windows(4).any(|w| w == b"\r\n\r\n") {
                    let Ok(n @ 1..) = s.read(&mut b) else { break };
                    got.extend_from_slice(&b[..n]);
                }
                let path = String::from_utf8_lossy(&got).split(' ').nth(1).unwrap_or("").to_string();
                let (status, body, sent) = files.get(&path).cloned().unwrap_or((404, b"no".to_vec(), 2));
                let _ = write!(s, "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                let _ = s.write_all(&body[..sent.min(body.len())]);
            }
        });
        port
    }

    fn package(at: &Dir) -> Vec<u8> {
        at.put("p/ui-system.exe", "new program");
        at.put("p/ui-system-watchdog.exe", "new watchdog");
        at.put("p/themes/a/theme.json", "{}");
        let zip = at.0.join("p.zip");
        let tar = PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32").join("tar.exe");
        assert!(std::process::Command::new(tar).arg("-a").arg("-cf").arg(&zip).arg("-C").arg(at.0.join("p")).arg(".").status().unwrap().success());
        std::fs::read(zip).unwrap()
    }

    #[test]
    fn a_signed_newer_version_and_nothing_else() {
        let (tmp, key) = (Dir::new("fetch"), Throwaway::new());
        let zip = package(&tmp);
        let hash = sha256(&tmp.0.join("p.zip")).unwrap();
        let name = "UISystem-9.0.0-x64.zip";
        let json = |v: &str, size: usize, hash: &str| format!(r#"{{"version":"{v}","file":"{name}","size":{size},"sha256":"{hash}"}}"#).into_bytes();
        let good = json("9.0.0", zip.len(), &hash);
        // What the server offers, and what comes of it.
        let try_it = |case: &str, manifest: Vec<u8>, sig: String, zip: (u16, Vec<u8>, usize), current: &str, stop: bool| {
            let whole = |b: Vec<u8>| (200, b.clone(), b.len());
            let at = |f: &str| format!("{REPO}/v9.0.0/{f}");
            let port = server([(at("update.json"), whole(manifest)), (at("update.sig"), whole(sig.into_bytes())), (at(name), zip)].into());
            let from = Source { host: "127.0.0.1".into(), port, tls: false, key: key.1 };
            let (dir, flag) = (tmp.0.join("w").join(case), AtomicBool::new(false));
            let mut seen = Vec::new();
            let r = fetch(&from, "9.0.0", current, &dir, &flag, |s, d, _| {
                seen.push((s.to_string(), d));
                flag.store(stop && d > 0, Ordering::SeqCst);
            });
            (r.map(|m| m.version), seen, dir)
        };
        let full = || (200, zip.clone(), zip.len());
        let (r, seen, dir) = try_it("good", good.clone(), key.sign(&good), full(), "0.1.0", false);
        assert_eq!(r, Ok("9.0.0".into()));
        assert_eq!(std::fs::read_to_string(dir.join("files").join(EXE)).unwrap(), "new program");
        assert!(seen.iter().any(|s| s == &("downloading".into(), zip.len() as u64)) && seen.last().unwrap().0 == "checking");
        assert!(!dir.join("update.zip").exists());

        let fails = |case: &str, words: &str, r: (Result<String, String>, Vec<(String, u64)>, PathBuf)| {
            assert!(r.0.as_ref().is_err_and(|e| e.contains(words)), "{case}: {:?}", r.0);
            assert!(!r.2.join("files").join(EXE).exists(), "{case}: unpacked anyway");
        };
        let stranger = Throwaway::new();
        fails("another key", "not signed", try_it("a", good.clone(), stranger.sign(&good), full(), "0.1.0", false));
        fails("no signature", "not signed", try_it("b", good.clone(), "zz".into(), full(), "0.1.0", false));
        let changed = json("9.0.0", zip.len(), &"0".repeat(64));
        fails("changed after signing", "not signed", try_it("c", changed.clone(), key.sign(&good), full(), "0.1.0", false));
        fails("another file", "damaged", try_it("d", changed.clone(), key.sign(&changed), full(), "0.1.0", false));
        fails("not newer", "not newer", try_it("e", good.clone(), key.sign(&good), full(), "9.0.0", false));
        let old = json("8.0.0", zip.len(), &hash);
        fails("an old one offered as new", "not newer", try_it("f", old.clone(), key.sign(&old), full(), "0.1.0", false));
        fails("cut off", "did not finish", try_it("g", good.clone(), key.sign(&good), (200, zip.clone(), zip.len() / 2), "0.1.0", false));
        fails("gone", "did not finish", try_it("h", good.clone(), key.sign(&good), (404, zip.clone(), 3), "0.1.0", false));
        let small = json("9.0.0", zip.len() - 1, &hash);
        fails("larger than it says", "did not finish", try_it("i", small.clone(), key.sign(&small), full(), "0.1.0", false));
        fails("stopped", "", try_it("j", good.clone(), key.sign(&good), full(), "0.1.0", true));
        let from = Source { host: "127.0.0.1".into(), port: 1, tls: false, key: key.1 };
        assert!(fetch(&from, "9.0.0", "0.1.0", &tmp.0.join("w/off"), &AtomicBool::new(false), |_, _, _| {}).unwrap_err().contains("internet"));
        assert!(fetch(&from, "../9", "0.1.0", &tmp.0.join("w/off"), &AtomicBool::new(false), |_, _, _| {}).is_err());
    }

    fn installed_copy(d: &Dir) {
        d.put("app/ui-system.exe", "old program");
        d.put("app/themes/a/theme.json", "old theme");
        d.put("app/mine.txt", "not ours");
        d.put("app/install.json", "\u{feff}{\"version\":\"0.1.0\",\"files\":[\"ui-system.exe\",\"themes\\\\a\\\\theme.json\"],\"shortcuts\":[\"x\"]}");
        d.put("new/ui-system.exe", "new program");
        d.put("new/themes/a/theme.json", "new theme");
        d.put("new/themes/b/theme.json", "one more");
    }

    #[test]
    fn files_change_places_and_can_go_back() {
        let d = Dir::new("swap");
        installed_copy(&d);
        let app = d.0.join("app");
        // The program is running: it can be renamed, not written to.
        swap(&app, &d.0.join("new"), "9.0.0").unwrap();
        assert_eq!((d.read("app/ui-system.exe"), d.read("app/themes/b/theme.json"), d.read("app/mine.txt")), ("new program".into(), "one more".into(), "not ours".into()));
        assert_eq!(d.read(&format!("app/{ASIDE}/ui-system.exe")), "old program");
        let v: serde_json::Value = serde_json::from_str(&d.read("app/install.json")).unwrap();
        assert_eq!((v["version"].as_str(), v["files"].as_array().map(Vec::len), v["shortcuts"][0].as_str()), (Some("9.0.0"), Some(3), Some("x")));
        swap_back(&app);
        assert_eq!((d.read("app/ui-system.exe"), d.read("app/themes/a/theme.json")), ("old program".into(), "old theme".into()));
    }

    #[test]
    fn a_failure_half_way_leaves_the_old_version_whole() {
        let d = Dir::new("fail");
        installed_copy(&d);
        let app = d.0.join("app");
        // A folder where a file has to go, then a broken list of files.
        std::fs::create_dir_all(app.join("themes/b/theme.json/x")).unwrap();
        std::fs::write(app.join("install.json"), "not a list").unwrap();
        assert!(swap(&app, &d.0.join("new"), "9.0.0").unwrap_err().contains("stays as it was"));
        assert_eq!((d.read("app/ui-system.exe"), d.read("app/themes/a/theme.json"), d.read("app/mine.txt")), ("old program".into(), "old theme".into(), "not ours".into()));
        assert!(!app.join(ASIDE).exists());
    }

    /// Made by scripts/release/sign.py (openssl) with a key that was thrown away.
    #[test]
    fn what_the_release_script_signs_is_accepted() {
        let key: [u8; 64] = hex("09bb76e1c1e95cb0c6b1c19ef7d380a0d67121525301c3bb96374b5550fa49789a7d1c97883b450ff70866a57fd2d66e32105f8aee4f250fc8a7d1b0346d4011").unwrap().try_into().unwrap();
        let sig = hex("056690376b255df3b0c86e2e4cef79d2a67d3223dd32f81e7fd81c14f0e1b8f72c166dfd897a387022d35527272996df0ced9af63f56b463a02fbbcc56389528").unwrap();
        assert!(signed(br#"{"version":"1.2.3"}"#, &sig, &key));
        assert!(!signed(br#"{"version":"1.2.4"}"#, &sig, &key));
    }

    #[test]
    fn the_built_in_key_is_a_key_or_nothing() {
        assert!(KEY.trim().is_empty() || source().is_some(), "data/update-key.txt is not 128 hex digits");
    }
}
