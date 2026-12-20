//! Minimal local log (no telemetry: it never leaves the machine). Size-capped.
//! Only states and error messages are logged, never personal content.

use std::io::Write;

const MAX_BYTES: u64 = 512 * 1024;

/// Logs never hold personal data: the user's profile folder and user name
/// are replaced wherever a message would carry them (paths in errors, etc.).
pub fn scrub(msg: &str, profile: Option<&str>, user: Option<&str>) -> String {
    let mut out = msg.replace(['\r', '\n'], " ");
    if let Some(p) = profile.filter(|p| p.len() > 3) {
        out = replace_ci(&out, p, "%USERPROFILE%");
    }
    if let Some(u) = user.filter(|u| u.len() >= 3) {
        out = replace_ci(&out, u, "<user>");
    }
    out
}

/// Replace every `from` in `s`, ignoring ASCII case (Windows paths).
fn replace_ci(s: &str, from: &str, to: &str) -> String {
    let (ls, lf) = (s.to_ascii_lowercase(), from.to_ascii_lowercase());
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while let Some(j) = ls[i..].find(&lf) {
        out.push_str(&s[i..i + j]);
        out.push_str(to);
        i += j + from.len();
    }
    out.push_str(&s[i..]);
    out
}

pub fn line(component: &str, msg: &str) {
    let msg = scrub(msg, std::env::var("USERPROFILE").ok().as_deref(), std::env::var("USERNAME").ok().as_deref());
    let dir = crate::paths::log_dir();
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join(format!("{component}.log"));
    if std::fs::metadata(&path).map(|m| m.len() > MAX_BYTES).unwrap_or(false) {
        let _ = std::fs::rename(&path, path.with_extension("log.old"));
    }
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(f, "{secs} [{}] {msg}", std::process::id());
    }
}

#[cfg(test)]
mod tests {
    use super::scrub;

    #[test]
    fn no_personal_data_in_lines() {
        let p = Some(r"D:\Home\Ada Example");
        let u = Some("Ada Example");
        assert_eq!(scrub(r"cannot open d:\home\ada example\Pictures\a.jpg", p, u), r"cannot open %USERPROFILE%\Pictures\a.jpg");
        assert_eq!(scrub("hello Ada Example", p, u), "hello <user>");
        assert_eq!(scrub("two\nlines", p, u), "two lines");
        assert_eq!(scrub("nothing here", None, None), "nothing here");
    }
}
