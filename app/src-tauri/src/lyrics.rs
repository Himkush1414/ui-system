//! Song texts from a folder someone chose: `.lrc` and `.txt` files of their own.
//! Nothing is fetched and nothing in the folder is changed. The page can only
//! ask for a song by its title and artist, never for a file; the folder's path
//! is sealed for this Windows account and is in no exported profile.

use std::path::{Path, PathBuf};
use tauri::Emitter;

const LARGEST: u64 = 256 * 1024;
const MOST_FILES: usize = 6000;
const DEEPEST: usize = 3;

fn kept() -> PathBuf {
    uis_restore::paths::config_dir().join("lyrics-folder.bin")
}
fn folder() -> Option<PathBuf> {
    let b = crate::seal::unwrap(std::fs::read(kept()).ok()?)?;
    let p = PathBuf::from(String::from_utf8(b).ok()?);
    p.is_dir().then_some(p)
}
fn allowed(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label().starts_with("notch-") || window.label() == "settings" { Ok(()) } else { Err("not the notch".into()) }
}

/// Only the folder's own name: it is shown, its path is nobody's business.
#[tauri::command]
pub async fn lyrics_folder(window: tauri::WebviewWindow) -> Result<Option<String>, String> {
    allowed(&window)?;
    Ok(folder().and_then(|p| p.file_name().map(|n| n.to_string_lossy().into_owned())))
}

/// Windows' own dialog. False: nothing was chosen, all is as it was.
#[tauri::command]
pub async fn lyrics_choose(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<bool, String> {
    allowed(&window)?;
    let Some(p) = crate::uiprofile::pick_folder(&app, "Folder with your lyrics").await? else { return Ok(false) };
    let sealed = crate::seal::always(p.to_string_lossy().as_bytes()).ok_or("Windows could not protect the setting.")?;
    uis_restore::paths::write_atomic(&kept(), &sealed).map_err(|_| "It could not be saved.".to_string())?;
    let _ = app.emit("lyrics-folder", ());
    Ok(true)
}

#[tauri::command]
pub async fn lyrics_forget(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<(), String> {
    allowed(&window)?;
    let _ = std::fs::remove_file(kept());
    let _ = app.emit("lyrics-folder", ());
    Ok(())
}

/// The text of the song, if the folder has it.
#[tauri::command]
pub async fn lyrics_find(window: tauri::WebviewWindow, title: String, artist: String) -> Result<Option<String>, String> {
    allowed(&window)?;
    let found = tauri::async_runtime::spawn_blocking(move || find_in(&folder()?, &title, &artist)).await;
    found.map_err(|e| e.to_string())
}

/// Letters and digits alone, small: "Morning Light (Live)" is "morning light
/// live". What players add to a title is dropped by `core`.
fn plain(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars() {
        if c.is_alphanumeric() {
            out.extend(c.to_lowercase());
        } else if !matches!(c, '\'' | '\u{2019}') && !out.ends_with(' ') && !out.is_empty() {
            out.push(' ');
        }
    }
    out.trim_end().to_string()
}
fn core(title: &str) -> String {
    let cut = title.find(['(', '[']).filter(|&n| n > 0).unwrap_or(title.len());
    let cut = title.find(" - ").filter(|&n| n > 0).map_or(cut, |n| cut.min(n));
    plain(&title[..cut])
}

/// How well a file's name fits: 0 is not at all. A name with the artist wins
/// over one with the title alone; another artist's song of that name is no fit.
fn fits(stem: &str, title: &str, artist: &str) -> u32 {
    let (whole, short, by) = (plain(title), core(title), plain(artist));
    if whole.is_empty() {
        return 0;
    }
    // "03. Artist - Title": the number in front tells nothing.
    let bare = stem.trim_start_matches(|c: char| c.is_ascii_digit()).trim_start_matches(['.', '-', ' ', '_']);
    let mut best = 0;
    for s in [stem, bare] {
        if plain(s) == whole {
            best = best.max(60);
        } else if !short.is_empty() && plain(s) == short {
            best = best.max(50);
        }
        for (a, b) in s.match_indices('-').map(|(n, _)| (&s[..n], &s[n + 1..])) {
            for (who, what) in [(a, b), (b, a)] {
                let (who, what) = (plain(who), plain(what));
                let same = !by.is_empty() && !who.is_empty() && (who == by || by.starts_with(&format!("{who} ")) || who.starts_with(&format!("{by} ")));
                if same && what == whole {
                    best = best.max(100);
                } else if same && !short.is_empty() && (what == short || core(&what) == short) {
                    best = best.max(90);
                }
            }
        }
    }
    best
}

fn find_in(dir: &Path, title: &str, artist: &str) -> Option<String> {
    let mut todo = vec![(dir.to_path_buf(), 0)];
    let mut best: Option<(u32, PathBuf)> = None;
    let mut seen = 0;
    while let Some((d, deep)) = todo.pop() {
        for f in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            seen += 1;
            if seen > MOST_FILES {
                break;
            }
            let Ok(kind) = f.file_type() else { continue };
            // A link could lead anywhere: only what lies in the folder itself.
            if kind.is_symlink() {
                continue;
            }
            let p = f.path();
            if kind.is_dir() {
                if deep < DEEPEST {
                    todo.push((p, deep + 1));
                }
                continue;
            }
            let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            if !matches!(ext.as_str(), "lrc" | "txt") {
                continue;
            }
            let Some(stem) = p.file_stem().map(|s| s.to_string_lossy().into_owned()) else { continue };
            // With the times is better than without.
            let score = match fits(&stem, title, artist) {
                0 => continue,
                n => n * 2 + u32::from(ext == "lrc"),
            };
            if best.as_ref().is_none_or(|(b, at)| score > *b || (score == *b && p < *at)) {
                best = Some((score, p));
            }
        }
    }
    let (_, p) = best?;
    if std::fs::metadata(&p).ok()?.len() > LARGEST {
        return None;
    }
    Some(text_of(&std::fs::read(p).ok()?)).filter(|t| !t.trim().is_empty())
}

/// UTF-8, UTF-16 with its mark, or the old Western one.
fn text_of(b: &[u8]) -> String {
    let wide = |b: &[u8], big: bool| String::from_utf16_lossy(&b.chunks_exact(2).map(|c| if big { u16::from_be_bytes([c[0], c[1]]) } else { u16::from_le_bytes([c[0], c[1]]) }).collect::<Vec<_>>());
    match b {
        [0xef, 0xbb, 0xbf, rest @ ..] => String::from_utf8_lossy(rest).into_owned(),
        [0xff, 0xfe, rest @ ..] => wide(rest, false),
        [0xfe, 0xff, rest @ ..] => wide(rest, true),
        _ => String::from_utf8(b.to_vec()).unwrap_or_else(|_| b.iter().map(|&c| c as char).collect()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_of_files_that_fit_a_song() {
        let of = |stem: &str| fits(stem, "Morning Light (Live)", "Demo Artist");
        assert!(of("Demo Artist - Morning Light (Live)") > of("Demo Artist - Morning Light"));
        assert!(of("Demo Artist - Morning Light") > of("Morning Light (Live)"));
        assert!(of("03. Demo Artist - morning light") > of("Morning Light"));
        assert!(of("Morning Light - Demo Artist") >= 90);
        for no in ["Other Singer - Morning Light", "Morning", "Demo Artist", "Morning Lights", ""] {
            assert_eq!(of(no), 0, "{no}");
        }
        assert_eq!(fits("x", "", "x"), 0);
        assert!(fits("Don\u{2019}t Go", "Don't Go", "") > 0);
        // A title in another script, and one that begins with a bracket.
        assert!(fits("夜に", "夜に", "だれか") > 0 && fits("(Intro)", "(Intro)", "") > 0);
    }

    #[test]
    fn the_best_file_wins_and_big_ones_and_links_do_not() {
        let at = std::env::temp_dir().join(format!("uis-lyrics-{}", std::process::id()));
        let sub = at.join("Demo Artist");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(at.join("Song.txt"), "title alone").unwrap();
        std::fs::write(sub.join("Demo Artist - Song.txt"), "both").unwrap();
        std::fs::write(sub.join("Demo Artist - Song.lrc"), b"\xef\xbb\xbf[00:01.00]timed").unwrap();
        std::fs::write(at.join("Demo Artist - Song.mp3"), "sound").unwrap();
        assert_eq!(find_in(&at, "Song", "Demo Artist").as_deref(), Some("[00:01.00]timed"));
        assert_eq!(find_in(&at, "Song", "Nobody").as_deref(), Some("title alone"));
        assert_eq!(find_in(&at, "..\\Song", "x\\..").as_deref(), Some("title alone"));
        std::fs::write(at.join("Long.lrc"), vec![b'a'; LARGEST as usize + 1]).unwrap();
        assert_eq!(find_in(&at, "Long", ""), None);
        std::fs::remove_dir_all(&at).unwrap();
    }

    #[test]
    fn text_in_its_three_forms() {
        assert_eq!(text_of(b"\xff\xfeh\0i\0"), "hi");
        assert_eq!(text_of(b"\xfe\xff\0h\0i"), "hi");
        assert_eq!(text_of(b"caf\xe9"), "caf\u{e9}");
        assert_eq!(text_of("夜に".as_bytes()), "夜に");
    }
}
