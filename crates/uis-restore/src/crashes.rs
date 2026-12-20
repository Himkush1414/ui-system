//! Crash recovery (docs/SAFETY.md): after UI ends unexpectedly the watchdog
//! restores Windows, then starts UI again once. A second unexpected end
//! within 10 minutes leaves UI Off (marker "crashed") so it can never loop;
//! Settings says so in plain words. The times are kept in crashes.json in
//! UI's own folder (numbers only).

use crate::paths;

/// Crashes this close together mean "stop trying".
pub const WINDOW_SECS: u64 = 10 * 60;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum After {
    Restart,
    StayOff,
}

/// The crash times worth keeping (with `now`), and what to do.
pub fn decide(prev: &[u64], now: u64) -> (Vec<u64>, After) {
    let mut recent: Vec<u64> = prev.iter().copied().filter(|&t| t <= now && now - t < WINDOW_SECS).collect();
    let after = if recent.is_empty() { After::Restart } else { After::StayOff };
    recent.push(now);
    (recent, after)
}

fn file() -> std::path::PathBuf {
    paths::config_dir().join("crashes.json")
}

/// Record a crash now and say what to do.
pub fn record() -> After {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let prev: Vec<u64> = std::fs::read_to_string(file()).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
    let (keep, after) = decide(&prev, now);
    let _ = paths::write_atomic(&file(), serde_json::to_string(&keep).unwrap_or_default().as_bytes());
    after
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restart_once_then_stay_off() {
        let (k, a) = decide(&[], 1000);
        assert_eq!((k.clone(), a), (vec![1000], After::Restart));
        let (k, a) = decide(&k, 1000 + 120);
        assert_eq!(a, After::StayOff, "a second crash within 10 minutes stays off");
        assert_eq!(k, vec![1000, 1120]);
        // Long after: a fresh start.
        assert_eq!(decide(&k, 1120 + WINDOW_SECS).1, After::Restart);
        // A clock that went back never counts old times as recent.
        assert_eq!(decide(&[5000], 1000).1, After::Restart);
    }
}
