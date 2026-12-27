//! Launch, focus, minimize and close apps, and default dock pins.

use serde::Serialize;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, STGM_READ};
use windows::Win32::Storage::EnhancedStorage::PKEY_AppUserModel_ID;
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::UI::Input::KeyboardAndMouse::{keybd_event, KEYEVENTF_KEYUP, VK_MENU};
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
use windows::Win32::UI::Shell::{IShellLinkW, ShellExecuteExW, ShellLink, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, IsIconic, IsWindow, PostMessageW, SetForegroundWindow, ShowWindowAsync, SC_CLOSE, SC_MINIMIZE,
    SW_RESTORE, SW_SHOWNORMAL, WM_SYSCOMMAND,
};
use windows::core::{Interface, HSTRING, PCWSTR};

fn hwnd(h: isize) -> HWND {
    HWND(h as *mut _)
}

/// Open a target: an exe, a shortcut, a folder, an `ms-settings:` URI or a
/// packaged app's AUMID.
#[tauri::command(async)]
pub fn app_launch(target: String, args: Option<String>) -> Result<(), String> {
    let file = crate::icons::parsing_name(&target);
    let file = if target.contains(':') || target.contains('\\') { target.clone() } else { file };
    shell_open(&file, args.as_deref())
}

/// On a thread of its own: Windows may take seconds to find or start something,
/// asks shell extensions, and wants a single-threaded apartment for it.
pub fn shell_open(file: &str, args: Option<&str>) -> Result<(), String> {
    let (file, args) = (file.to_string(), args.map(str::to_string));
    std::thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        }
        execute(&file, args.as_deref())
    })
    .join()
    .unwrap_or_else(|_| Err("could not open it".into()))
}

fn execute(file: &str, args: Option<&str>) -> Result<(), String> {
    let file_w = HSTRING::from(file);
    let args_w = args.map(HSTRING::from);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC,
        lpVerb: windows::core::w!("open"),
        lpFile: PCWSTR(file_w.as_ptr()),
        lpParameters: args_w.as_ref().map(|a| PCWSTR(a.as_ptr())).unwrap_or(PCWSTR::null()),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    unsafe { ShellExecuteExW(&mut info).map_err(|e| format!("could not open {file}: {e}")) }
}

/// Bring a window to the front, restoring it if minimized.
#[tauri::command(async)]
pub fn window_activate(hwnd_value: isize) -> Result<(), String> {
    let h = hwnd(hwnd_value);
    unsafe {
        if !IsWindow(Some(h)).as_bool() {
            return Err("window is gone".into());
        }
        if IsIconic(h).as_bool() {
            // Not ShowWindow: it waits for an app that may not answer.
            let _ = ShowWindowAsync(h, SW_RESTORE);
        }
        if !SetForegroundWindow(h).as_bool() || GetForegroundWindow() != h {
            // Windows' foreground lock: a tap of Alt counts as fresh user input.
            keybd_event(VK_MENU.0 as u8, 0, Default::default(), 0);
            keybd_event(VK_MENU.0 as u8, 0, KEYEVENTF_KEYUP, 0);
            let _ = SetForegroundWindow(h);
        }
    }
    Ok(())
}

/// Minimize through the window's own system command (keeps native animation).
#[tauri::command]
pub fn window_minimize(hwnd_value: isize) -> Result<(), String> {
    unsafe { PostMessageW(Some(hwnd(hwnd_value)), WM_SYSCOMMAND, WPARAM(SC_MINIMIZE as usize), LPARAM(0)).map_err(|e| e.to_string()) }
}

/// Ask a window to close (the app may still ask to save changes).
#[tauri::command]
pub fn window_close(hwnd_value: isize) -> Result<(), String> {
    unsafe { PostMessageW(Some(hwnd(hwnd_value)), WM_SYSCOMMAND, WPARAM(SC_CLOSE as usize), LPARAM(0)).map_err(|e| e.to_string()) }
}

/// Show a file in File Explorer.
#[tauri::command(async)]
pub fn app_reveal(path: String) -> Result<(), String> {
    shell_open("explorer.exe", Some(&format!("/select,\"{path}\"")))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pin {
    /// Same grouping key the tracker uses (AUMID for packaged/web apps, else exe path).
    pub key: String,
    pub name: String,
    /// What to open.
    pub target: String,
    /// Icon source (exe, lnk or AUMID).
    pub icon: String,
}

/// Seed pins from the user's own taskbar pins (File Explorer first).
#[tauri::command(async)]
pub fn pinned_defaults() -> Vec<Pin> {
    let explorer = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".into()) + "\\explorer.exe";
    let mut pins = vec![Pin { key: explorer.to_lowercase(), name: "File Explorer".into(), target: explorer.clone(), icon: explorer }];
    let dir = std::env::var("APPDATA").map(|a| std::path::PathBuf::from(a).join("Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar"));
    if let Ok(dir) = dir {
        let mut lnks: Vec<_> = std::fs::read_dir(&dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk"))).collect();
        lnks.sort();
        for lnk in lnks {
            if let Some(pin) = pin_from_shortcut(&lnk) {
                // Windows' own "File Explorer" pin is a shell link with no path;
                // dedupe by name as well as key.
                if !pins.iter().any(|p| p.key == pin.key || p.name.eq_ignore_ascii_case(&pin.name)) {
                    pins.push(pin);
                }
            }
        }
    }
    pins
}

/// An app of the shell's Apps list as a pin: by the program it starts, as it is
/// known once it runs, else by its own id.
#[tauri::command(async)]
pub fn pin_for(name: String, target: String) -> Option<Pin> {
    use windows::Win32::Storage::EnhancedStorage::PKEY_Link_TargetParsingPath;
    use windows::Win32::UI::Shell::{IShellItem2, SHCreateItemFromParsingName};
    let id = target.strip_prefix("shell:AppsFolder\\")?.to_string();
    let exe = unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let item: IShellItem2 = SHCreateItemFromParsingName(&HSTRING::from(target.as_str()), None).ok()?;
        item.GetString(&PKEY_Link_TargetParsingPath).ok().and_then(|p| {
            let s = p.to_string().ok();
            windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as *const _));
            s
        })
    };
    Some(pin_of(name, target, &id, exe))
}
fn pin_of(name: String, target: String, id: &str, exe: Option<String>) -> Pin {
    let distinct = id.contains('!') || id.contains("_crx_");
    let key = match exe {
        Some(e) if !distinct && e.to_lowercase().ends_with(".exe") => e.to_lowercase(),
        _ => id.to_string(),
    };
    Pin { key, name, icon: target.clone(), target }
}

/// Something dropped on the dock: an app of the Apps list, a shortcut, a program,
/// or a file or folder. None: nothing that can be opened from here (the Recycle
/// Bin, a file inside a zip).
pub fn pin_dropped(name: String, path: String) -> Option<Pin> {
    // How the shell names the Apps list itself.
    const APPS: &str = "::{4234d49b-0245-4df3-b780-3893943456e1}\\";
    if path.get(..APPS.len()).is_some_and(|p| p.eq_ignore_ascii_case(APPS)) {
        return pin_for(name, format!("shell:AppsFolder\\{}", &path[APPS.len()..]));
    }
    let file = std::path::Path::new(&path);
    if !file.is_absolute() || !file.exists() {
        return None;
    }
    let ends = |x: &str| file.extension().is_some_and(|e| e.eq_ignore_ascii_case(x));
    if ends("lnk") {
        return pin_from_shortcut(file);
    }
    let name = match () {
        _ if ends("exe") => program_name(&path).or_else(|| file.file_stem().map(|s| s.to_string_lossy().into_owned())).unwrap_or(name),
        _ if name.is_empty() => file.file_name()?.to_string_lossy().into_owned(),
        _ => name,
    };
    Some(Pin { key: path.to_lowercase(), name, icon: path.clone(), target: path })
}

/// The name a program gives itself.
fn program_name(path: &str) -> Option<String> {
    use windows::Win32::Storage::EnhancedStorage::PKEY_FileDescription;
    use windows::Win32::UI::Shell::{IShellItem2, SHCreateItemFromParsingName};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let item: IShellItem2 = SHCreateItemFromParsingName(&HSTRING::from(path), None).ok()?;
        let p = item.GetString(&PKEY_FileDescription).ok()?;
        let s = p.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as *const _));
        s.map(|s| s.trim().to_string()).filter(|s| !s.is_empty() && s.chars().count() <= 60)
    }
}

fn pin_from_shortcut(lnk: &std::path::Path) -> Option<Pin> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        link.cast::<IPersistFile>().ok()?.Load(&HSTRING::from(lnk.as_os_str()), STGM_READ).ok()?;
        let mut buf = [0u16; 1024];
        let _ = link.GetPath(&mut buf, std::ptr::null_mut(), 0);
        let n = buf.iter().position(|&c| c == 0).unwrap_or(0);
        let target = String::from_utf16_lossy(&buf[..n]);
        let aumid = link.cast::<IPropertyStore>().ok().and_then(|s| {
            let v = s.GetValue(&PKEY_AppUserModel_ID).ok()?;
            let p = PropVariantToStringAlloc(&v).ok()?;
            let out = p.to_string().ok();
            windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as *const _));
            out.filter(|s| !s.is_empty())
        });
        let name = lnk.file_stem()?.to_string_lossy().into_owned();
        let distinct = aumid.as_deref().is_some_and(|a| a.contains('!') || a.contains("_crx_"));
        let key = if distinct { aumid.clone()? } else if !target.is_empty() { target.to_lowercase() } else { aumid.clone()? };
        let icon = if !target.is_empty() && std::path::Path::new(&target).exists() && !distinct { target.clone() } else { lnk.to_string_lossy().into_owned() };
        Some(Pin { key, name, target: lnk.to_string_lossy().into_owned(), icon })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn what_is_dropped_on_the_dock_becomes_a_pin() {
        let dir = std::env::temp_dir().join(format!("dream-ui-pins-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("Plan.txt");
        std::fs::write(&file, "x").unwrap();
        let of = |p: &std::path::Path| pin_dropped("Shown name".into(), p.to_string_lossy().into_owned());
        let pin = of(&file).unwrap();
        assert_eq!((pin.key, pin.name, pin.target == file.to_string_lossy()), (file.to_string_lossy().to_lowercase(), "Shown name".into(), true));
        assert!(of(&dir).is_some(), "a folder");
        let exe = std::path::PathBuf::from(std::env::var("WINDIR").unwrap()).join("explorer.exe");
        let pin = of(&exe).unwrap();
        assert_eq!(pin.key, exe.to_string_lossy().to_lowercase());
        assert!(!pin.name.is_empty() && pin.name != "Shown name");
        // Not there, not a place, nothing.
        for p in ["C:\\no such\\thing.txt", "::{645FF040-5081-101B-9F08-00AA002F954E}", "", "notes.txt", "https://example.org/"] {
            assert!(pin_dropped("x".into(), p.into()).is_none(), "{p}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// A new pin has the key the app has once it runs, or it would show twice.
    #[test]
    fn a_pin_is_known_by_what_it_starts() {
        let of = |id: &str, exe: Option<&str>| pin_of("App".into(), format!("shell:AppsFolder\\{id}"), id, exe.map(Into::into)).key;
        assert_eq!(of("{1AC14E77}\\notepad.exe", Some("C:\\Windows\\System32\\Notepad.exe")), "c:\\windows\\system32\\notepad.exe");
        assert_eq!(of("Maker.App_8wekyb!App", None), "Maker.App_8wekyb!App");
        assert_eq!(of("Site_crx_abc", Some("C:\\b\\browser_proxy.exe")), "Site_crx_abc");
        assert_eq!(of("Some.Id", Some("C:\\b\\open.msc")), "Some.Id");
    }
}
