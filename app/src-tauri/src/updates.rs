//! Update check: reads the latest release of the public GitHub repository,
//! and nothing else. One HTTPS GET to api.github.com with a generic
//! User-Agent; no identifiers, no data about you or this PC is sent, and
//! nothing is downloaded or installed: Settings shows the news, a link, and
//! (updater.rs) a Download button that does nothing until it is pressed.
//! Runs only when "Check for updates" is on (at most once a day, a minute
//! after start) or when "Check now" is pressed. Uses Windows' own WinHTTP.
//!
//! The Microsoft Store flavour (feature `store`) has none of this: the Store
//! alone updates it, and the code that asks GitHub is not even built.

use serde::Serialize;
use std::sync::Mutex;

#[cfg(not(feature = "store"))]
const HOST: &str = "api.github.com";
#[cfg(not(feature = "store"))]
const PATH: &str = "/repos/Himkush1414/ui-system/releases/latest";
pub const CURRENT: &str = env!("CARGO_PKG_VERSION");
#[cfg(not(feature = "store"))]
const MAX_BYTES: usize = 1 << 20;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
    pub current: String,
    pub latest: Option<String>,
    pub newer: bool,
    /// This copy can fetch and install it (updater.rs).
    pub can_download: bool,
    /// The release page (github.com only).
    pub url: Option<String>,
    /// A plain-words message when the check could not finish.
    pub error: Option<String>,
    /// Seconds since 1970 of the last finished check.
    pub checked_at: u64,
}

static STATE: Mutex<Option<UpdateState>> = Mutex::new(None);

/// "v1.2.3" or "1.2.3" -> [1, 2, 3]; anything else -> None.
pub fn parse(v: &str) -> Option<[u64; 3]> {
    let v = v.trim().trim_start_matches(['v', 'V']);
    let core = v.split(['-', '+']).next()?;
    let mut it = core.split('.').map(|x| x.parse::<u64>().ok());
    let out = [it.next()??, it.next().unwrap_or(Some(0))?, it.next().unwrap_or(Some(0))?];
    if it.next().is_some() { None } else { Some(out) }
}

pub fn is_newer(latest: &str, current: &str) -> bool {
    matches!((parse(latest), parse(current)), (Some(l), Some(c)) if l > c)
}

/// What the release JSON says, checked: the tag, and a github.com page only.
pub fn read_release(json: &str) -> Result<(String, Option<String>), String> {
    let v: serde_json::Value = serde_json::from_str(json).map_err(|_| "GitHub sent something unexpected.".to_string())?;
    let tag = v["tag_name"].as_str().filter(|t| parse(t).is_some()).ok_or("The latest release has no version number.")?;
    let url = v["html_url"].as_str().filter(|u| u.starts_with("https://github.com/Himkush1414/ui-system/")).map(str::to_string);
    Ok((tag.trim_start_matches(['v', 'V']).to_string(), url))
}

#[cfg(feature = "store")]
fn get() -> Result<(u32, String), String> {
    Err("The Microsoft Store keeps this app up to date.".into())
}

#[cfg(not(feature = "store"))]
fn get() -> Result<(u32, String), String> {
    crate::http::get(HOST, PATH, "Accept: application/vnd.github+json\r\n", MAX_BYTES).ok_or_else(|| "Could not reach GitHub. Check the internet connection and try again.".to_string())
}

/// Check now (blocking: call off the main thread).
pub fn check() -> UpdateState {
    let mut st = UpdateState { current: CURRENT.into(), can_download: crate::updater::possible(), ..Default::default() };
    match get() {
        Ok((200, body)) => match read_release(&body) {
            Ok((tag, url)) => {
                st.newer = is_newer(&tag, CURRENT);
                st.latest = Some(tag);
                st.url = url;
            }
            Err(e) => st.error = Some(e),
        },
        Ok((404, _)) => st.error = Some("No release has been published yet.".into()),
        Ok((403 | 429, _)) => st.error = Some("GitHub asked to wait a while before checking again.".into()),
        Ok((code, _)) => st.error = Some(format!("GitHub answered with an error ({code}).")),
        Err(e) => st.error = Some(e),
    }
    st.checked_at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    uis_restore::log::line(
        "app",
        &format!("update check: current {CURRENT}, latest {}, newer {}{}", st.latest.as_deref().unwrap_or("-"), st.newer, st.error.as_deref().map(|e| format!(", {e}")).unwrap_or_default()),
    );
    *STATE.lock().unwrap() = Some(st.clone());
    st
}

#[tauri::command]
pub async fn update_check() -> UpdateState {
    tauri::async_runtime::spawn_blocking(check).await.unwrap_or_default()
}

#[tauri::command]
pub fn update_state() -> UpdateState {
    STATE.lock().unwrap().clone().unwrap_or(UpdateState { current: CURRENT.into(), ..Default::default() })
}

/// Open the release page the last check found. The page comes from that
/// check (github.com only), never from the caller.
#[tauri::command(async)]
pub fn update_open_release() -> Result<(), String> {
    if cfg!(feature = "store") {
        return crate::system::actions::open("ms-windows-store://downloadsandupdates");
    }
    let url = STATE.lock().unwrap().as_ref().and_then(|s| s.url.clone()).ok_or("No release page to open.")?;
    crate::system::actions::open(&url)
}

/// Is a scheduled check due? Never checked, or the last one a day ago.
pub fn due(last: u64, now: u64) -> bool {
    last == 0 || now.saturating_sub(last) >= 24 * 3600
}

/// While UI runs: if "Check for updates" is on, check a minute after start
/// and then once a day (looked at hourly, so turning it on takes effect
/// within the hour).
pub fn start(app: &tauri::AppHandle) {
    use tauri::Manager;
    if cfg!(feature = "store") {
        return;
    }
    let app = app.clone();
    std::thread::Builder::new()
        .name("uis-update-check".into())
        .spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(60));
            loop {
                let last = STATE.lock().unwrap().as_ref().map(|s| s.checked_at).unwrap_or(0);
                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
                if due(last, now) && app.state::<crate::config::Config>().general_bool("checkUpdates", false) {
                    let st = check();
                    let _ = tauri::Emitter::emit(&app, "update-state", &st);
                }
                std::thread::sleep(std::time::Duration::from_secs(3600));
            }
        })
        .ok();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_compare() {
        assert_eq!(parse("v1.2.3"), Some([1, 2, 3]));
        assert_eq!(parse("0.2"), Some([0, 2, 0]));
        assert_eq!(parse("1.0.0-beta.1"), Some([1, 0, 0]));
        assert_eq!(parse("latest"), None);
        assert_eq!(parse("1.2.3.4"), None);
        assert!(is_newer("v0.2.0", "0.1.0"));
        assert!(is_newer("1.0.0", "0.9.9"));
        assert!(!is_newer("0.1.0", "0.1.0"));
        assert!(!is_newer("0.0.9", "0.1.0"));
        assert!(!is_newer("nonsense", "0.1.0"));
    }

    #[test]
    fn daily() {
        assert!(due(0, 100));
        assert!(!due(1000, 1000 + 3600));
        assert!(due(1000, 1000 + 24 * 3600));
        assert!(!due(5000, 1000), "a clock going back never checks in a loop");
    }

    #[test]
    fn release_json_is_checked() {
        let ok = r#"{"tag_name":"v0.3.0","html_url":"https://github.com/Himkush1414/ui-system/releases/tag/v0.3.0"}"#;
        assert_eq!(read_release(ok).unwrap(), ("0.3.0".into(), Some("https://github.com/Himkush1414/ui-system/releases/tag/v0.3.0".into())));
        // A link anywhere else is never offered.
        let elsewhere = r#"{"tag_name":"v0.3.0","html_url":"https://example.com/x"}"#;
        assert_eq!(read_release(elsewhere).unwrap().1, None);
        assert!(read_release(r#"{"tag_name":"latest"}"#).is_err());
        assert!(read_release("<html>").is_err());
    }
}
