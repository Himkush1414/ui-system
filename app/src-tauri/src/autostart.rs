//! "Start with Windows": one value under HKCU\...\Run, pointing at this exe.
//! Per user, no admin, and removed by the uninstaller. From the Microsoft
//! Store it is the package's own start-up task, which Windows lists under
//! Settings > Apps > Startup and removes with the app.

use windows::core::{w, HSTRING};
use windows::Win32::System::Registry::*;

const RUN_KEY: windows::core::PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const VALUE: windows::core::PCWSTR = w!("UISystem");

pub fn set(on: bool) -> Result<(), String> {
    if uis_restore::paths::package_family().is_some() {
        return task(on);
    }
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

/// Is it set? None: the Store's task, which is asked when it is switched.
pub fn is_set() -> Option<bool> {
    if uis_restore::paths::package_family().is_some() {
        return None;
    }
    Some(unsafe { RegGetValueW(HKEY_CURRENT_USER, RUN_KEY, VALUE, RRF_RT_REG_SZ, None, None, None).is_ok() })
}

/// The same name as in packaging/store/AppxManifest.xml.
const TASK: windows::core::PCWSTR = w!("DreamUIStartup");

fn task(on: bool) -> Result<(), String> {
    use windows::ApplicationModel::{StartupTask, StartupTaskState};
    // Not on the page's thread: waiting for an answer there would block it.
    std::thread::spawn(move || {
        let plain = |e: windows::core::Error| e.message();
        let t = StartupTask::GetAsync(&unsafe { TASK.to_hstring() }).map_err(plain)?.join().map_err(plain)?;
        if !on {
            return t.Disable().map_err(plain);
        }
        match t.RequestEnableAsync().map_err(plain)?.join().map_err(plain)? {
            StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy => Ok(()),
            StartupTaskState::DisabledByUser => Err("It is switched off in Windows. Turn it on in Settings > Apps > Startup.".into()),
            _ => Err("Windows does not allow apps to start by themselves on this PC.".into()),
        }
    })
    .join()
    .unwrap_or_else(|_| Err("Windows did not answer.".into()))
}

/// Did Windows start us at sign-in through the package's task?
pub fn by_task() -> bool {
    use windows::ApplicationModel::{Activation::ActivationKind, AppInstance};
    uis_restore::paths::package_family().is_some()
        && AppInstance::GetActivatedEventArgs().and_then(|a| a.Kind()).is_ok_and(|k| k == ActivationKind::StartupTask)
}
