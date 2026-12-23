//! The little profile on Settings > Home: a name and a small picture, chosen by
//! the person. One file on this PC (%APPDATA%\UISystem\profile.json), written
//! whole or not at all; never sent, never logged, never part of an exported
//! profile. The picture arrives already made small again by the page, so
//! nothing else that was in the file (a place, a camera) is kept.

use serde::{Deserialize, Serialize};

const NAME_MOST: usize = 40;
const PICTURE_MOST: usize = 200 * 1024;
const PICTURE_KIND: &str = "data:image/jpeg;base64,";

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Me {
    pub name: String,
    pub picture: String,
}

impl Me {
    /// What may be kept: one line of name, and a small JPEG or nothing.
    fn checked(self) -> Result<Me, String> {
        let name: String = self.name.chars().filter(|c| !c.is_control()).take(NAME_MOST).collect();
        let data = self.picture.strip_prefix(PICTURE_KIND);
        if !self.picture.is_empty() && !data.is_some_and(|d| d.bytes().all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b))) {
            return Err("That is not a picture.".into());
        }
        if self.picture.len() > PICTURE_MOST {
            return Err("That picture is too large.".into());
        }
        Ok(Me { name: name.trim().into(), picture: self.picture })
    }
}

fn path() -> std::path::PathBuf {
    uis_restore::paths::config_dir().join("profile.json")
}

#[tauri::command]
pub fn me_read() -> Me {
    let read = || serde_json::from_slice::<Me>(&crate::seal::unwrap(std::fs::read(path()).ok()?)?).ok()?.checked().ok();
    read().unwrap_or_default()
}

#[tauri::command]
pub fn me_write(me: Me) -> Result<Me, String> {
    let me = me.checked()?;
    let bytes = serde_json::to_vec(&me).map_err(|e| e.to_string())?;
    let bytes = crate::seal::wrap(&bytes).ok_or("Windows could not protect the file.")?;
    uis_restore::paths::write_atomic(&path(), &bytes).map_err(|_| "The profile could not be saved.".to_string())?;
    Ok(me)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_short_name_and_a_small_jpeg_are_kept() {
        let me = |name: &str, picture: &str| Me { name: name.into(), picture: picture.into() }.checked();
        assert_eq!(me("  A\nB  ", "").unwrap().name, "AB");
        assert_eq!(me(&"é".repeat(90), "").unwrap().name.chars().count(), NAME_MOST);
        assert!(me("", "data:image/jpeg;base64,/9j/4AA=").is_ok());
        for bad in ["http://example.com/a.jpg", "data:image/svg+xml;base64,AA", "data:image/jpeg;base64,\"><b>", "x"] {
            assert!(me("", bad).is_err(), "{bad}");
        }
        assert!(me("", &format!("{PICTURE_KIND}{}", "A".repeat(PICTURE_MOST))).is_err());
        // An older or a broken file is a profile with nothing in it.
        assert_eq!(serde_json::from_str::<Me>("{}").unwrap(), Me::default());
    }
}
