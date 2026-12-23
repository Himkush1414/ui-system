//! How much memory and disk space the app itself takes (Settings > General),
//! and "Clear caches". Read-only: only our own processes and our own folders
//! are looked at, and only while that page is open.
//!
//! The total is exact: the private memory Task Manager shows, of the program,
//! its watchdog and its web view. What one part (the notch, the dock) takes is
//! approximate: each has a page process of its own, but the main program, the
//! graphics and the web view's own processes work for all of them.

use serde::Serialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Sender};
use std::time::Duration;
use uis_restore::paths;
use webview_core::Interface;

/// At a start, the web view's cache is emptied when it is larger than this.
const WEB_CACHE_MOST: u64 = 80 << 20;
/// The oldest icon pictures go when the folder is larger than this.
const ICONS_MOST: u64 = 20 << 20;

#[derive(Serialize, Default, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Footprint {
    /// Bytes of memory by page ("notch", "dock", "topbar", "settings" ...).
    pub pages: BTreeMap<String, u64>,
    /// The program, the watchdog, the web view's own processes.
    pub shared: u64,
    pub memory: u64,
    /// Bytes on the disk: "app", "icons", "web", "webCache", "logs", "videos", "notch", "yours", "other".
    pub disk: BTreeMap<String, u64>,
    pub disk_total: u64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Proc {
    pub pid: u32,
    pub parent: u32,
    pub exe: String,
    /// When it started: a child is never older than its parent (ids are used again).
    pub born: u64,
}

/// The program's own processes: `me`, and what it started that is ours.
pub fn family(all: &[Proc], me: u32) -> Vec<u32> {
    let mut out = vec![me];
    let mut i = 0;
    while i < out.len() {
        let born = all.iter().find(|p| p.pid == out[i]).map_or(0, |p| p.born);
        for p in all {
            let ours = p.exe.eq_ignore_ascii_case("msedgewebview2.exe") || p.exe.eq_ignore_ascii_case("ui-system-watchdog.exe");
            if p.parent == out[i] && ours && p.born >= born && !out.contains(&p.pid) {
                out.push(p.pid);
            }
        }
        i += 1;
    }
    out
}

fn processes() -> Vec<Proc> {
    use windows::Win32::Foundation::{CloseHandle, FILETIME};
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows::Win32::System::Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    let mut all = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return all };
        let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snap, &mut e).is_ok();
        while more {
            let end = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            let exe = String::from_utf16_lossy(&e.szExeFile[..end]);
            let lower = exe.to_ascii_lowercase();
            // Nothing is asked about any other program.
            if (lower.starts_with("ui-system") || lower == "msedgewebview2.exe")
                && let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, e.th32ProcessID)
            {
                let [mut born, mut a, mut b, mut c] = [FILETIME::default(); 4];
                let _ = GetProcessTimes(h, &mut born, &mut a, &mut b, &mut c);
                all.push(Proc { pid: e.th32ProcessID, parent: e.th32ParentProcessID, exe, born: ((born.dwHighDateTime as u64) << 32) | born.dwLowDateTime as u64 });
                let _ = CloseHandle(h);
            }
            more = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    all
}

/// Its private memory in use, as Task Manager counts it.
fn memory(pid: u32) -> u64 {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX, PROCESS_MEMORY_COUNTERS_EX2};
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return 0 };
        let mut m = PROCESS_MEMORY_COUNTERS_EX2 { cb: size_of::<PROCESS_MEMORY_COUNTERS_EX2>() as u32, ..Default::default() };
        let mut bytes = 0;
        if K32GetProcessMemoryInfo(h, &mut m as *mut _ as *mut PROCESS_MEMORY_COUNTERS, m.cb).as_bool() {
            bytes = m.PrivateWorkingSetSize as u64;
        } else {
            // An older Windows: what the process asked for.
            let mut m = PROCESS_MEMORY_COUNTERS_EX { cb: size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32, ..Default::default() };
            if K32GetProcessMemoryInfo(h, &mut m as *mut _ as *mut PROCESS_MEMORY_COUNTERS, m.cb).as_bool() {
                bytes = m.PrivateUsage as u64;
            }
        }
        let _ = CloseHandle(h);
        bytes
    }
}

/// "…/index.html?view=notch&mon=0" -> "notch". No view: these Settings.
pub fn page_of(url: &str) -> String {
    let q = url.split_once('?').map_or("", |(_, q)| q);
    let v = q.split('&').find_map(|kv| kv.strip_prefix("view=")).unwrap_or("settings");
    v.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(24).collect()
}

/// Which pages each of the web view's processes draws.
fn pages(window: &tauri::WebviewWindow) -> Vec<(u32, Vec<String>)> {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    let (tx, rx) = channel();
    let asked = window.with_webview(move |w| {
        let fail: Sender<_> = tx.clone();
        let ask = || -> webview_core::Result<()> {
            unsafe {
                let env: ICoreWebView2Environment13 = w.environment().cast()?;
                env.GetProcessExtendedInfos(&webview2_com::GetProcessExtendedInfosCompletedHandler::create(Box::new(move |_, list| {
                    let _ = tx.send(list.and_then(|l| read_pages(&l).ok()).unwrap_or_default());
                    Ok(())
                })))
            }
        };
        if ask().is_err() {
            let _ = fail.send(Vec::new());
        }
    });
    if asked.is_err() { Vec::new() } else { rx.recv_timeout(Duration::from_secs(2)).unwrap_or_default() }
}

fn read_pages(list: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2ProcessExtendedInfoCollection) -> webview_core::Result<Vec<(u32, Vec<String>)>> {
    let mut out = Vec::new();
    unsafe {
        let mut n = 0;
        list.Count(&mut n)?;
        for i in 0..n {
            let one = list.GetValueAtIndex(i)?;
            let mut pid = 0;
            one.ProcessInfo()?.ProcessId(&mut pid)?;
            let frames = one.AssociatedFrameInfos()?.GetIterator()?;
            let mut views = Vec::new();
            let mut more = webview_core::BOOL(0);
            frames.HasCurrent(&mut more)?;
            while more.as_bool() {
                let mut url = webview_core::PWSTR::null();
                frames.GetCurrent()?.Source(&mut url)?;
                views.push(page_of(&webview2_com::take_pwstr(url)));
                frames.MoveNext(&mut more)?;
            }
            out.push((pid as u32, views));
        }
    }
    Ok(out)
}

/// The memory of every process given to the pages it draws, the rest shared.
pub fn share_out(bytes: &[(u32, u64)], pages: &[(u32, Vec<String>)]) -> (BTreeMap<String, u64>, u64, u64) {
    let (mut by, mut shared, mut all) = (BTreeMap::new(), 0, 0);
    for (pid, b) in bytes {
        all += b;
        match pages.iter().find(|(p, v)| p == pid && !v.is_empty()) {
            Some((_, v)) => {
                for page in v {
                    *by.entry(page.clone()).or_insert(0) += b / v.len() as u64;
                }
                shared += b % v.len() as u64;
            }
            None => shared += b,
        }
    }
    (by, shared, all)
}

/// Bytes in a folder. Links are not followed.
fn size(dir: &Path) -> u64 {
    let Ok(list) = std::fs::read_dir(dir) else { return 0 };
    list.flatten()
        .map(|e| match e.metadata() {
            Ok(m) if m.is_dir() => size(&e.path()),
            Ok(m) => m.len(),
            Err(_) => 0,
        })
        .sum()
}

fn web_dir() -> PathBuf {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_default().join("app.uisystem.desktop").join("EBWebView")
}

fn web_cache() -> u64 {
    let d = web_dir().join("Default");
    size(&d.join("Cache")) + size(&d.join("Code Cache"))
}

fn disk() -> BTreeMap<String, u64> {
    let (local, config) = (paths::local_dir(), paths::config_dir());
    // The installed folder; run from a build folder, only the program's own files.
    let app = std::env::current_exe().ok().and_then(|exe| {
        let dir = exe.parent()?.to_path_buf();
        if dir.join("install.json").exists() || cfg!(feature = "store") {
            return Some(size(&dir));
        }
        Some(["ui-system.exe", "ui-system-watchdog.exe", "ui-system-restore.exe"].iter().filter_map(|f| dir.join(f).metadata().ok()).map(|m| m.len()).sum::<u64>() + size(&dir.join("themes")))
    });
    let (icons, logs, videos) = (size(&local.join("icons")), size(&local.join("logs")), size(&local.join("wallpapers")));
    let (web_cache, web) = (web_cache(), size(&web_dir()));
    let notch = size(&config.join("notch"));
    [
        ("app", app.unwrap_or(0)),
        ("icons", icons),
        ("logs", logs),
        ("videos", videos),
        ("webCache", web_cache),
        ("web", web.saturating_sub(web_cache)),
        ("notch", notch),
        ("yours", size(&config).saturating_sub(notch)),
        ("other", size(&local).saturating_sub(icons + logs + videos)),
    ]
    .map(|(k, v)| (k.to_string(), v))
    .into()
}

#[tauri::command]
pub async fn footprint(window: tauri::WebviewWindow) -> Footprint {
    tauri::async_runtime::spawn_blocking(move || {
        let bytes: Vec<_> = family(&processes(), std::process::id()).into_iter().map(|p| (p, memory(p))).collect();
        let (pages, shared, memory) = share_out(&bytes, &pages(&window));
        let disk = disk();
        Footprint { pages, shared, memory, disk_total: disk.values().sum(), disk }
    })
    .await
    .unwrap_or_default()
}

/// Icon pictures, oldest first, until at most `most` bytes are left. They are
/// made again from the apps when they are needed.
pub fn trim_icons(dir: &Path, most: u64) -> u64 {
    let Ok(list) = std::fs::read_dir(dir) else { return 0 };
    // Only the pictures the app made: sixteen hex digits, ".png".
    let ours = |p: &Path| p.extension().is_some_and(|x| x == "png") && p.file_stem().and_then(|s| s.to_str()).is_some_and(|s| s.len() == 16 && s.bytes().all(|b| b.is_ascii_hexdigit()));
    let mut all: Vec<_> = list.flatten().filter(|e| ours(&e.path())).filter_map(|e| e.metadata().ok().filter(|m| m.is_file()).map(|m| (m.modified().unwrap_or(std::time::UNIX_EPOCH), m.len(), e.path()))).collect();
    all.sort();
    let mut left: u64 = all.iter().map(|a| a.1).sum();
    let mut freed = 0;
    for (_, len, path) in all {
        if left <= most {
            break;
        }
        if crate::icons::is_shown(&path) {
            continue;
        }
        if std::fs::remove_file(path).is_ok() {
            left -= len;
            freed += len;
        }
    }
    freed
}

/// The web view's copies of the app's own pages: Windows' web view empties
/// them itself, nothing it stores for the person is touched.
fn clear_web(window: &tauri::WebviewWindow) -> bool {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    let (tx, rx) = channel();
    let asked = window.with_webview(move |w| {
        let fail: Sender<bool> = tx.clone();
        let ask = || -> webview_core::Result<()> {
            unsafe {
                let page: ICoreWebView2_13 = w.controller().CoreWebView2()?.cast()?;
                let profile: ICoreWebView2Profile2 = page.Profile()?.cast()?;
                profile.ClearBrowsingData(COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE, &webview2_com::ClearBrowsingDataCompletedHandler::create(Box::new(move |r| {
                    let _ = tx.send(r.is_ok());
                    Ok(())
                })))
            }
        };
        if ask().is_err() {
            let _ = fail.send(false);
        }
    });
    asked.is_ok() && rx.recv_timeout(Duration::from_secs(20)).unwrap_or(false)
}

/// "Clear caches": bytes that are free now. Settings, notes, the clipboard,
/// videos and everything else of the person stay.
#[tauri::command]
pub async fn caches_clear(window: tauri::WebviewWindow) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let before = web_cache();
        let done = clear_web(&window);
        let freed = trim_icons(&paths::local_dir().join("icons"), 0) + before.saturating_sub(web_cache());
        uis_restore::log::line("app", &format!("caches cleared: {} KB, web view {}", freed / 1024, if done { "done" } else { "not possible now" }));
        if done { Ok(freed) } else { Err("The web view could not be emptied now. Try again in a moment.".into()) }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Once, a minute after a start: the caches kept under their size.
pub fn start(app: &tauri::AppHandle) {
    use tauri::Manager;
    let app = app.clone();
    let _ = std::thread::Builder::new().name("uis-cache-cap".into()).spawn(move || {
        std::thread::sleep(Duration::from_secs(60));
        trim_icons(&paths::local_dir().join("icons"), ICONS_MOST);
        if web_cache() > WEB_CACHE_MOST
            && let Some(w) = app.webview_windows().into_values().next()
        {
            uis_restore::log::line("app", &format!("web view cache over its limit, emptied: {}", clear_web(&w)));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_our_own_processes_are_family() {
        let p = |pid, parent, exe: &str, born| Proc { pid, parent, exe: exe.into(), born };
        let all = [
            p(10, 1, "ui-system.exe", 100),
            p(11, 10, "msedgewebview2.exe", 110),
            p(12, 11, "msedgewebview2.exe", 111),
            p(13, 10, "ui-system-watchdog.exe", 101),
            // Another app's web view, one with a reused parent id, and an app that was opened from the dock.
            p(20, 2, "msedgewebview2.exe", 120),
            p(21, 10, "msedgewebview2.exe", 50),
            p(22, 10, "notepad.exe", 130),
            p(23, 22, "msedgewebview2.exe", 140),
        ];
        assert_eq!(family(&all, 10), [10, 11, 13, 12]);
    }

    #[test]
    fn the_total_is_exact_and_pages_share_a_process() {
        let bytes = [(1, 1000), (2, 501), (3, 300), (4, 7)];
        let pages = [(2, vec!["notch".to_string(), "dock".into()]), (3, vec!["notch".into()]), (4, vec![])];
        let (by, shared, all) = share_out(&bytes, &pages);
        assert_eq!((by["notch"], by["dock"], shared, all), (550, 250, 1008, 1808));
        assert_eq!(by.values().sum::<u64>() + shared, all);
        assert_eq!(page_of("http://tauri.localhost/index.html?view=topbar&mon=0"), "topbar");
        assert_eq!(page_of("http://tauri.localhost/index.html"), "settings");
    }

    #[test]
    fn icons_go_oldest_first_and_nothing_else_goes() {
        let dir = std::env::temp_dir().join(format!("uis-icons-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        let file = |n: &str, age: u64| {
            let f = std::fs::File::create(dir.join(n)).unwrap();
            f.set_len(1000).unwrap();
            f.set_modified(std::time::SystemTime::now() - Duration::from_secs(age)).unwrap();
        };
        let name = |i: u32| format!("{i:016x}.png");
        (0..5).for_each(|i| file(&name(i), 100 - i as u64));
        file("mine.png", 9999);
        file("sub/0000000000000001.png", 9999);
        assert_eq!(trim_icons(&dir, 2500), 3000);
        assert!(!dir.join(name(2)).exists() && dir.join(name(3)).exists());
        assert_eq!(trim_icons(&dir, 0), 2000);
        assert!(dir.join("mine.png").exists() && dir.join("sub/0000000000000001.png").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn folders_are_measured() {
        assert_eq!(size(Path::new("no such folder")), 0);
        assert!(disk().contains_key("webCache"));
    }
}
