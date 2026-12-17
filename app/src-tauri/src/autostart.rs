//! "Start with Windows": one value under HKCU\...\Run, pointing at this exe.
//! Per user, no admin, and removed by the uninstaller.

use windows::core::{w, HSTRING};
use windows::Win32::System::Registry::*;

const RUN_KEY: windows::core::PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const VALUE: windows::core::PCWSTR = w!("UISystem");

pub fn set(on: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    unsafe {
        let mut key = HKEY::default();
        RegCreateKeyExW(HKEY_CURRENT_USER, RUN_KEY, None, None, REG_OPTION_NON_VOLATILE, KEY_SET_VALUE, None, &mut key, None)
            .ok()
            .map_err(|e| e.to_string())?;
        let r = if on {
            let cmd = HSTRING::from(format!("\"{}\" --autostart", exe.display()));
            let bytes = std::slice::from_raw_parts(cmd.as_ptr() as *const u8, (cmd.len() + 1) * 2);
            RegSetValueExW(key, VALUE, None, REG_SZ, Some(bytes)).ok().map_err(|e| e.to_string())
        } else {
            match RegDeleteValueW(key, VALUE) {
                e if e.is_ok() || e == windows::Win32::Foundation::ERROR_FILE_NOT_FOUND => Ok(()),
                e => Err(e.to_hresult().message()),
            }
        };
        let _ = RegCloseKey(key);
        uis_restore::log::line("app", &format!("start with Windows: {on}"));
        r
    }
}
