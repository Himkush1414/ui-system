//! Human app names: the shell's AppsFolder name for an AppUserModelID, then the
//! executable's FileDescription, then the file name.

use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::UI::Shell::{IShellItem, SHCreateItemFromParsingName, SIGDN_NORMALDISPLAY};
use windows::core::{HSTRING, PCWSTR};

pub fn display_name(aumid: Option<&str>, exe: Option<&str>) -> String {
    if let Some(exe) = exe {
        let file = exe.rsplit(['\\', '/']).next().unwrap_or(exe);
        // Explorer hosts both the desktop and folder windows.
        if file.eq_ignore_ascii_case("explorer.exe") {
            return "File Explorer".into();
        }
    }
    if let Some(a) = aumid {
        if let Some(n) = shell_name(&format!("shell:AppsFolder\\{a}")) {
            return n;
        }
    }
    if let Some(exe) = exe {
        if let Some(d) = file_description(exe) {
            return d;
        }
        let stem = exe.rsplit(['\\', '/']).next().unwrap_or(exe).trim_end_matches(".exe");
        let mut c = stem.chars();
        return c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default();
    }
    aumid.unwrap_or("App").to_string()
}

pub fn shell_name(parsing: &str) -> Option<String> {
    unsafe {
        let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(parsing), None).ok()?;
        let p = item.GetDisplayName(SIGDN_NORMALDISPLAY).ok()?;
        let s = p.to_string().ok();
        CoTaskMemFree(Some(p.0 as *const _));
        s.filter(|s| !s.is_empty())
    }
}

pub fn file_description(path: &str) -> Option<String> {
    unsafe {
        let wpath = HSTRING::from(path);
        let size = GetFileVersionInfoSizeW(&wpath, None);
        if size == 0 {
            return None;
        }
        let mut data = vec![0u8; size as usize];
        GetFileVersionInfoW(&wpath, None, size, data.as_mut_ptr() as *mut _).ok()?;
        let mut ptr: *mut core::ffi::c_void = std::ptr::null_mut();
        let mut len = 0u32;
        let translations: Vec<(u16, u16)> =
            if VerQueryValueW(data.as_ptr() as *const _, &HSTRING::from("\\VarFileInfo\\Translation"), &mut ptr, &mut len).as_bool() && len >= 4 {
                std::slice::from_raw_parts(ptr as *const u16, (len / 2) as usize).chunks(2).map(|c| (c[0], c[1])).collect()
            } else {
                vec![(0x0409, 0x04B0)]
            };
        for (lang, cp) in translations {
            let key = HSTRING::from(format!("\\StringFileInfo\\{lang:04x}{cp:04x}\\FileDescription"));
            if VerQueryValueW(data.as_ptr() as *const _, &key, &mut ptr, &mut len).as_bool() && len > 1 {
                let s = PCWSTR(ptr as *const u16).to_string().ok()?.trim().to_string();
                if !s.is_empty() {
                    return Some(s);
                }
            }
        }
        None
    }
}
