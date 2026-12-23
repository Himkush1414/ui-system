//! System monitor module: processor and memory use, read from documented,
//! cheap calls (GetSystemTimes, GlobalMemoryStatusEx). Asked for by the top
//! bar every 2 s only while that module is on; nothing runs otherwise.

use serde::Serialize;
use std::sync::Mutex;
use std::collections::HashMap;
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::FILETIME;
use windows::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhGetFormattedCounterValue, PdhOpenQueryW, PDH_FMT_COUNTERVALUE,
    PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY,
};
use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::Threading::GetSystemTimes;

#[derive(Serialize, Clone, Debug)]
pub struct Usage {
    /// 0-100, since the previous call (the first call reads 0).
    pub cpu: f32,
    /// 0-100.
    pub memory: f32,
    pub memory_used_gb: f32,
    pub memory_total_gb: f32,
}

static LAST: Mutex<Option<(u64, u64)>> = Mutex::new(None);

fn ticks(f: FILETIME) -> u64 {
    ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64
}

/// Busy share between two (idle, total) samples, 0-100.
pub fn busy(prev: (u64, u64), now: (u64, u64)) -> f32 {
    let (di, dt) = (now.0.saturating_sub(prev.0), now.1.saturating_sub(prev.1));
    if dt == 0 { 0.0 } else { (100.0 * (1.0 - di as f64 / dt as f64)).clamp(0.0, 100.0) as f32 }
}

/// The input language of the window in front, in three letters ("ENG"); None
/// when the user has only one. Read on demand, nothing is hooked.
#[tauri::command(async)]
pub fn input_language() -> Option<String> {
    use windows::Win32::Globalization::{GetLocaleInfoW, LOCALE_SABBREVLANGNAME};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetKeyboardLayout, GetKeyboardLayoutList};
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    unsafe {
        if GetKeyboardLayoutList(None) < 2 {
            return None;
        }
        let thread = GetWindowThreadProcessId(GetForegroundWindow(), None);
        let language = GetKeyboardLayout(thread).0 as usize as u32 & 0xffff;
        let mut name = [0u16; 9];
        let n = GetLocaleInfoW(language, LOCALE_SABBREVLANGNAME, Some(&mut name));
        short_name(&String::from_utf16_lossy(&name[..(n.max(1) - 1) as usize]))
    }
}

/// Windows adds a letter for the country ("ENU"); its taskbar shows "ENG".
fn short_name(abbreviated: &str) -> Option<String> {
    let s: String = abbreviated.chars().take(3).collect::<String>().to_uppercase();
    match s.as_str() {
        "" => None,
        x if x.starts_with("EN") => Some("ENG".into()),
        _ => Some(s),
    }
}

#[tauri::command(async)]
pub fn sys_usage() -> Usage {
    let (mut idle, mut kernel, mut user) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
    let cpu = unsafe {
        if GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)).is_ok() {
            // Kernel time includes idle time.
            let now = (ticks(idle), ticks(kernel) + ticks(user));
            let mut last = LAST.lock().unwrap();
            let v = last.map(|p| busy(p, now)).unwrap_or(0.0);
            *last = Some(now);
            v
        } else {
            0.0
        }
    };
    let mut m = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    let (memory, used, total) = unsafe {
        if GlobalMemoryStatusEx(&mut m).is_ok() {
            let gb = 1024.0 * 1024.0 * 1024.0;
            (m.dwMemoryLoad as f32, (m.ullTotalPhys - m.ullAvailPhys) as f32 / gb, m.ullTotalPhys as f32 / gb)
        } else {
            (0.0, 0.0, 0.0)
        }
    };
    Usage { cpu, memory, memory_used_gb: used, memory_total_gb: total }
}

// ------------------------------------------------------------ the notch's page

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    pub letter: String,
    pub name: String,
    pub free: u64,
    pub total: u64,
}

/// One program: its processes together.
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppLoad {
    pub exe: String,
    pub name: String,
    pub cpu: f32,
    /// Bytes of memory it has to itself.
    pub memory: u64,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    /// 0-100; None: this PC does not say.
    pub gpu: Option<f32>,
    pub disk: Option<f32>,
    /// Bytes a second since the last call.
    pub down: u64,
    pub up: u64,
    pub drives: Vec<Drive>,
    pub apps: Vec<AppLoad>,
}

/// What the last call saw, to tell rates; dropped when the page closes.
struct Before {
    at: std::time::Instant,
    net: (u64, u64),
    cpu: HashMap<u32, u64>,
    counters: Counters,
}
static BEFORE: Mutex<Option<Before>> = Mutex::new(None);

/// Windows' own performance counters for the disk and the graphics card.
struct Counters {
    query: PDH_HQUERY,
    disk: Option<PDH_HCOUNTER>,
    gpu: Option<PDH_HCOUNTER>,
}
// A query is only used under BEFORE's lock.
unsafe impl Send for Counters {}

impl Counters {
    fn new() -> Counters {
        let mut c = Counters { query: PDH_HQUERY::default(), disk: None, gpu: None };
        unsafe {
            if PdhOpenQueryW(None, 0, &mut c.query) != 0 {
                return c;
            }
            let add = |path: PCWSTR| {
                let mut k = PDH_HCOUNTER::default();
                (PdhAddEnglishCounterW(c.query, path, 0, &mut k) == 0).then_some(k)
            };
            c.disk = add(w!("\\PhysicalDisk(_Total)\\% Idle Time"));
            c.gpu = add(w!("\\GPU Engine(*engtype_3D)\\Utilization Percentage"));
            PdhCollectQueryData(c.query);
        }
        c
    }

    fn read(&self) -> (Option<f32>, Option<f32>) {
        unsafe {
            if PdhCollectQueryData(self.query) != 0 {
                return (None, None);
            }
            let disk = self.disk.and_then(|k| {
                let mut v = PDH_FMT_COUNTERVALUE::default();
                (PdhGetFormattedCounterValue(k, PDH_FMT_DOUBLE, None, &mut v) == 0).then(|| (100.0 - v.Anonymous.doubleValue).clamp(0.0, 100.0) as f32)
            });
            // One row per program and engine: the 3D engine's load is their sum.
            let gpu = self.gpu.and_then(|k| {
                let (mut size, mut count) = (0u32, 0u32);
                PdhGetFormattedCounterArrayW(k, PDH_FMT_DOUBLE, &mut size, &mut count, None);
                if size == 0 {
                    return None;
                }
                let mut buf = vec![0u64; (size as usize).div_ceil(8)];
                if PdhGetFormattedCounterArrayW(k, PDH_FMT_DOUBLE, &mut size, &mut count, Some(buf.as_mut_ptr() as *mut _)) != 0 {
                    return None;
                }
                let rows = std::slice::from_raw_parts(buf.as_ptr() as *const PDH_FMT_COUNTERVALUE_ITEM_W, count as usize);
                Some(rows.iter().map(|r| r.FmtValue.Anonymous.doubleValue).sum::<f64>().clamp(0.0, 100.0) as f32)
            });
            (disk, gpu)
        }
    }
}

impl Drop for Counters {
    fn drop(&mut self) {
        if !self.query.is_invalid() {
            unsafe {
                PdhCloseQuery(self.query);
            }
        }
    }
}

/// Bytes received and sent by the real network adapters since they came up.
fn net_bytes() -> (u64, u64) {
    use windows::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_TABLE2};
    let mut sum = (0, 0);
    unsafe {
        let mut t: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        if GetIfTable2(&mut t).is_ok() && !t.is_null() {
            let rows = std::slice::from_raw_parts((*t).Table.as_ptr(), (*t).NumEntries as usize);
            for r in rows {
                // Hardware adapters only (bit 0), or filters would count twice.
                if r.InterfaceAndOperStatusFlags._bitfield & 1 != 0 {
                    sum = (sum.0 + r.InOctets, sum.1 + r.OutOctets);
                }
            }
            FreeMibTable(t as *const _);
        }
    }
    sum
}

fn drives() -> Vec<Drive> {
    use windows::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW};
    const FIXED: u32 = 3;
    let mask = unsafe { GetLogicalDrives() };
    (0..26u32)
        .filter(|i| mask & (1 << i) != 0)
        .filter_map(|i| {
            let letter = format!("{}:", (b'A' + i as u8) as char);
            let root = HSTRING::from(format!("{letter}\\"));
            unsafe {
                if GetDriveTypeW(&root) != FIXED {
                    return None;
                }
                let (mut free, mut total) = (0u64, 0u64);
                GetDiskFreeSpaceExW(&root, Some(&mut free), Some(&mut total), None).ok()?;
                let mut name = [0u16; 64];
                let _ = GetVolumeInformationW(&root, Some(&mut name), None, None, None, None);
                let end = name.iter().position(|&c| c == 0).unwrap_or(name.len());
                Some(Drive { letter, name: String::from_utf16_lossy(&name[..end]), free, total })
            }
        })
        .collect()
}

/// Every process this user may ask about: pid, program, processor ticks, memory.
fn processes() -> Vec<(u32, String, u64, u64)> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX};
    use windows::Win32::System::Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    let mut all = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return all };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snap, &mut e).is_ok();
        while more {
            if let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, e.th32ProcessID) {
                let (mut a, mut b, mut kernel, mut user) = Default::default();
                let _ = GetProcessTimes(h, &mut a, &mut b, &mut kernel, &mut user);
                let mut m = PROCESS_MEMORY_COUNTERS_EX { cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32, ..Default::default() };
                let _ = K32GetProcessMemoryInfo(h, &mut m as *mut _ as *mut PROCESS_MEMORY_COUNTERS, m.cb);
                let end = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
                all.push((e.th32ProcessID, String::from_utf16_lossy(&e.szExeFile[..end]), ticks(kernel) + ticks(user), m.PrivateUsage as u64));
                let _ = CloseHandle(h);
            }
            more = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    all
}

/// Programs, the busiest first: `share` of a process is its ticks since the
/// last call over all ticks there were.
pub fn by_app(now: &[(u32, String, u64, u64)], before: &HashMap<u32, u64>, all_ticks: f64) -> Vec<AppLoad> {
    let mut apps: HashMap<String, AppLoad> = HashMap::new();
    for (pid, exe, t, memory) in now {
        let used = before.get(pid).map_or(0, |b| t.saturating_sub(*b));
        let a = apps.entry(exe.to_ascii_lowercase()).or_insert_with(|| AppLoad { exe: exe.clone(), name: exe.trim_end_matches(".exe").to_string(), ..Default::default() });
        a.cpu += if all_ticks > 0.0 { (100.0 * used as f64 / all_ticks) as f32 } else { 0.0 };
        a.memory += memory;
    }
    let mut v: Vec<AppLoad> = apps.into_values().collect();
    v.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then(b.memory.cmp(&a.memory)));
    v
}

fn detail() -> Detail {
    let mut g = BEFORE.lock().unwrap_or_else(|e| e.into_inner());
    let (net, list, at) = (net_bytes(), processes(), std::time::Instant::now());
    let cpu: HashMap<u32, u64> = list.iter().map(|p| (p.0, p.2)).collect();
    let mut d = Detail { drives: drives(), ..Default::default() };
    match g.as_mut() {
        Some(b) => {
            let s = at.duration_since(b.at).as_secs_f64().max(0.1);
            d.down = (net.0.saturating_sub(b.net.0) as f64 / s) as u64;
            d.up = (net.1.saturating_sub(b.net.1) as f64 / s) as u64;
            let cores = std::thread::available_parallelism().map_or(1, |n| n.get()) as f64;
            let all = by_app(&list, &b.cpu, s * 1e7 * cores);
            // The busiest ones and the largest ones: the page sorts them.
            let mut large = all.clone();
            large.sort_by_key(|a| std::cmp::Reverse(a.memory));
            d.apps = all.into_iter().take(8).collect();
            for a in large.into_iter().take(8) {
                if !d.apps.iter().any(|x| x.exe == a.exe) {
                    d.apps.push(a);
                }
            }
            (d.disk, d.gpu) = b.counters.read();
            (b.at, b.net, b.cpu) = (at, net, cpu);
        }
        None => *g = Some(Before { at, net, cpu, counters: Counters::new() }),
    }
    d
}

/// Asked every 2 s only while the notch's system page is open.
#[tauri::command]
pub async fn sys_detail() -> Detail {
    tauri::async_runtime::spawn_blocking(detail).await.unwrap_or_default()
}

/// The page closed: nothing is kept open.
#[tauri::command]
pub fn sys_detail_stop() {
    *BEFORE.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn processes_of_one_program_count_together() {
        let now = vec![(1, "Edit.exe".to_string(), 300, 10), (2, "edit.exe".to_string(), 100, 5), (3, "other.exe".to_string(), 50, 900)];
        let before = HashMap::from([(1, 100), (2, 100)]);
        let v = by_app(&now, &before, 1000.0);
        assert_eq!((v[0].name.as_str(), v[0].cpu, v[0].memory), ("Edit", 20.0, 15));
        assert_eq!(v[1].cpu, 0.0, "a new process has no share yet");
    }

    #[test]
    fn busy_share() {
        assert_eq!(busy((0, 0), (50, 100)), 50.0);
        assert_eq!(busy((10, 100), (10, 200)), 100.0);
        assert_eq!(busy((10, 100), (10, 100)), 0.0);
        assert_eq!(busy((90, 100), (10, 50)), 0.0, "counters going back never give nonsense");
    }
}
