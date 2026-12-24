//! For developers, off by default: which Claude Code projects changed lately.
//! Looked at from outside and nothing more (docs/AGENTS-PLAN.md): the names of
//! its session folders, when the files in them last changed, and whether a
//! program of its name runs. No file is opened, nothing is written, no program
//! is touched, and no name reaches a log or a file: it goes to the notch only.

use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use tauri::{AppHandle, Manager};

/// Longer ago than this a project is not "open" any more.
const LAST_S: u64 = 12 * 3600;
const MOST: usize = 24;
const PROGRAM: &str = "claude.exe";

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Project {
    pub name: String,
    /// Seconds since something in its folder changed.
    pub ago: u64,
    /// "" on Windows, else the Linux it is in.
    pub place: String,
}
#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct Agents {
    /// A program called claude.exe runs in Windows.
    pub running: bool,
    pub projects: Vec<Project>,
}

/// The folder's name says where the project is, with a dash for every sign
/// that is no letter or number: "D--Work-My-app". What comes before the
/// project itself, a person's name among it, is left out.
fn name_of(folder: &str, user: &str) -> String {
    let user: String = user.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect();
    let mut rest = folder.trim_start_matches('-');
    let b = rest.as_bytes();
    if b.len() > 3 && b[0].is_ascii_alphabetic() && &rest[1..3] == "--" {
        rest = &rest[3..];
    } else if let Some(r) = rest.strip_prefix("mnt-").filter(|r| r.as_bytes().get(1) == Some(&b'-')) {
        rest = &r[2..];
    }
    let cut = |s: &str, head: &str| s.get(..head.len()).filter(|h| h.eq_ignore_ascii_case(head)).map(|_| s[head.len()..].to_string());
    let mut rest = rest.to_string();
    for home in ["Users-", "home-"] {
        if let Some(r) = cut(&rest, home) {
            // Whoever it is: this person (their name may hold a space), or another.
            let mine = !user.is_empty() && format!("{r}-").eq_ignore_ascii_case(&format!("{user}-"));
            rest = if mine { String::new() } else { cut(&r, &format!("{user}-")).filter(|_| !user.is_empty()).unwrap_or_else(|| r.split_once('-').map_or(String::new(), |(_, x)| x.to_string())) };
        }
    }
    for shelf in ["Documents-", "Desktop-", "source-repos-", "Projects-", "repos-", "GitHub-"] {
        if let Some(r) = cut(&rest, shelf) {
            rest = r;
        }
    }
    let words = rest.split('-').filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
    if words.is_empty() { "Home folder".into() } else { words.chars().take(60).collect() }
}

/// The projects under one ".claude\projects": names and times, no contents.
fn look(root: &Path, user: &str, place: &str, now: SystemTime) -> Vec<Project> {
    let ago = |m: std::fs::Metadata| m.modified().ok().map(|t| now.duration_since(t).map_or(0, |d| d.as_secs()));
    let Ok(dirs) = std::fs::read_dir(root) else { return Vec::new() };
    dirs.flatten()
        .filter(|d| d.file_type().is_ok_and(|t| t.is_dir()))
        .filter_map(|d| {
            let own = d.metadata().ok().and_then(ago);
            let inside = std::fs::read_dir(d.path()).ok()?.flatten().filter_map(|f| f.metadata().ok().and_then(ago)).min();
            let ago = own.into_iter().chain(inside).min().filter(|a| *a <= LAST_S)?;
            Some(Project { name: name_of(&d.file_name().to_string_lossy(), user), ago, place: place.into() })
        })
        .collect()
}
fn sorted(mut all: Vec<Project>) -> Vec<Project> {
    all.sort_by(|a, b| a.ago.cmp(&b.ago).then_with(|| a.name.cmp(&b.name)));
    all.truncate(MOST);
    all
}
fn any_claude(names: impl IntoIterator<Item = String>) -> bool {
    names.into_iter().any(|n| n.eq_ignore_ascii_case(PROGRAM))
}
/// The names of the programs that run. None of them is opened.
fn programs() -> Vec<String> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    let mut all = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return all };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snap, &mut e).is_ok();
        while more {
            let end = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            all.push(String::from_utf16_lossy(&e.szExeFile[..end]));
            more = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    all
}

/// The Linux systems that run already, by Windows' own list. Asking starts
/// none; one that sleeps is left asleep.
fn linuxes(names: &[String]) -> Vec<String> {
    use std::os::windows::process::CommandExt;
    if !names.iter().any(|n| n.to_ascii_lowercase().starts_with("vmmem")) {
        return Vec::new();
    }
    let Some(root) = std::env::var_os("SystemRoot") else { return Vec::new() };
    let Ok(out) = std::process::Command::new(PathBuf::from(root).join("System32").join("wsl.exe")).args(["--list", "--running", "--quiet"]).creation_flags(0x0800_0000).output() else { return Vec::new() };
    if out.status.success() { running(&out.stdout) } else { Vec::new() }
}
fn running(utf16: &[u8]) -> Vec<String> {
    let wide: Vec<u16> = utf16.as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes(*c)).collect();
    let named = |l: &&str| !l.is_empty() && !l.starts_with("docker-desktop") && l.chars().all(|c| c.is_ascii_alphanumeric() || "-_. ".contains(c));
    String::from_utf16_lossy(&wide).lines().map(|l| l.trim_matches(|c: char| c.is_whitespace() || c == '\0' || c == '\u{feff}')).filter(named).map(String::from).take(4).collect()
}

fn wanted(cfg: &Value) -> bool {
    cfg["overrides"]["notch"]["agents"]["on"] == true
}

/// Asked by the notch only while its page is on screen. Off: nothing is looked at.
#[tauri::command(async)]
pub fn agents_look(app: AppHandle) -> Agents {
    if !wanted(&app.state::<crate::config::Config>().get()) {
        return Agents::default();
    }
    let now = SystemTime::now();
    let names = programs();
    let mut all = Vec::new();
    if let Some(home) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        let user = home.file_name().unwrap_or_default().to_string_lossy().to_string();
        all.extend(look(&home.join(".claude").join("projects"), &user, "", now));
    }
    for linux in linuxes(&names) {
        let Ok(homes) = std::fs::read_dir(format!(r"\\wsl.localhost\{linux}\home")) else { continue };
        for h in homes.flatten().take(4) {
            all.extend(look(&h.path().join(".claude").join("projects"), &h.file_name().to_string_lossy(), &linux, now));
        }
    }
    Agents { running: any_claude(names), projects: sorted(all) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn a_name_without_the_person_or_the_drive() {
        for (folder, name) in [
            ("D--Work-My-app", "Work My app"),
            ("-mnt-d-Garden", "Garden"),
            ("C--Users-Jo-Doe-Documents-Boat", "Boat"),
            ("C--Users-other-source-repos-Kite", "Kite"),
            ("-home-jo-tree-house", "tree house"),
            ("-home-jo", "Home folder"),
            ("C--Users-Jo-Doe", "Home folder"),
            ("", "Home folder"),
        ] {
            assert_eq!(name_of(folder, "Jo Doe"), name, "{folder}");
        }
    }

    // Made-up folders with invented times. The real ones are not looked at, and
    // a file that cannot be opened shows that none is.
    #[test]
    fn times_only_newest_first() {
        use std::os::windows::fs::OpenOptionsExt;
        let at = std::env::temp_dir().join(format!("dream-agents-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&at);
        let now = SystemTime::now() + Duration::from_secs(100_000);
        let mut held = Vec::new();
        for (dir, ago) in [("D--Alpha", 30), ("D--Beta", 900), ("D--Old", 13 * 3600)] {
            std::fs::create_dir_all(at.join(dir)).unwrap();
            let f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).share_mode(0).open(at.join(dir).join("s.jsonl")).unwrap();
            f.set_modified(now - Duration::from_secs(ago)).unwrap();
            held.push(f);
        }
        std::fs::write(at.join("a-file"), b"x").unwrap();
        let got = sorted(look(&at, "", "", now));
        drop(held);
        std::fs::remove_dir_all(&at).unwrap();
        assert_eq!(got.iter().map(|p| (p.name.as_str(), p.ago)).collect::<Vec<_>>(), [("Alpha", 30), ("Beta", 900)]);
        assert!(look(&at, "", "", now).is_empty(), "no folder, no fault");
    }

    #[test]
    fn programs_and_linuxes_by_name() {
        assert!(any_claude(["explorer.exe".into(), "Claude.EXE".into()]));
        assert!(!any_claude(["claude-notes.exe".into()]));
        let text: Vec<u8> = "Ubuntu\r\ndocker-desktop\r\n\r\n..\\evil\r\nDebian-12\r\n".encode_utf16().flat_map(u16::to_le_bytes).collect();
        assert_eq!(running(&text), ["Ubuntu", "Debian-12"]);
        assert!(linuxes(&["explorer.exe".into()]).is_empty());
    }

    #[test]
    fn off_unless_someone_wants_it() {
        assert!(!wanted(&serde_json::json!({})));
        assert!(!wanted(&serde_json::json!({ "overrides": { "notch": { "agents": { "on": "yes" } } } })));
        assert!(wanted(&serde_json::json!({ "overrides": { "notch": { "agents": { "on": true } } } })));
    }
}
