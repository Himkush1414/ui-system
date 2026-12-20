//! System monitor module: processor and memory use, read from documented,
//! cheap calls (GetSystemTimes, GlobalMemoryStatusEx). Asked for by the top
//! bar every 2 s only while that module is on; nothing runs otherwise.

use serde::Serialize;
use std::sync::Mutex;
use windows::Win32::Foundation::FILETIME;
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

#[tauri::command]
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

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn busy_share() {
        assert_eq!(busy((0, 0), (50, 100)), 50.0);
        assert_eq!(busy((10, 100), (10, 200)), 100.0);
        assert_eq!(busy((10, 100), (10, 100)), 0.0);
        assert_eq!(busy((90, 100), (10, 50)), 0.0, "counters going back never give nonsense");
    }
}
