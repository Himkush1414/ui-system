# Security notes

What Dream UI asks of Windows, and why. For anyone who wants to check the app
before running it, and for us: a new Windows function gets a line here. Taken
from the source on 2026-12-25 (every `use windows::` in `app/src-tauri/src` and
`crates/`).

## In short

* **No administrator rights.** The installer and the app run as the person who
  starts them. Nothing is written outside their own profile.
* **No injection.** No code is put into another program, no other program's
  memory is read or written (`CreateRemoteThread`, `WriteProcessMemory`,
  `ReadProcessMemory`, `VirtualAllocEx` are not used anywhere), and no DLL of
  ours is loaded by others.
* **One hook, in one module.** "Grab the desktop" needs a low-level mouse hook
  (`SetWindowsHookEx`, `WH_MOUSE_LL`). It exists only while that module is on,
  looks at mouse buttons over the empty desktop, never sees the keyboard, and
  records nothing. Module off, or Dream UI Off: no hook. The Store build has no
  such code at all (`grab_none.rs`). There is no keyboard hook.
* **Nothing hidden.** Two processes, both named after the app: `ui-system.exe`,
  and `ui-system-watchdog.exe`, which gives Windows back if the first one dies.
  No service, no scheduled task, no driver.
* **No obfuscation, no packer.** The code is public, and the program is built
  from it with Rust's and Vite's ordinary release settings.

## Starting with Windows

* **`HKCU\...\Run\UISystem`**: only if the person switches "Start with Windows"
  on. It is theirs alone, Windows lists it under Settings > Apps > Startup, and
  the uninstaller removes it.
* **`HKCU\...\RunOnce\UISystemRecovery`**: only while Dream UI has changed
  something (the taskbar is hidden). It runs once at the next sign-in if the PC
  lost power meanwhile, puts Windows back and is gone. Every normal "Off"
  removes it.
* Versions up to 25 December 2026 also added `Run\UISystemRecover`, which let the
  watchdog look at every sign-in. The `RunOnce` value above covers that case, so
  the installer no longer adds it and removes the old one.

## What a page may do

The windows are drawn by WebView2 from files inside the program, never from the
internet. A page may send and hear events between our own windows
(`core:event:default`); only Settings may also move, size and close itself.
There is no permission for files, shell or network: those are commands of ours,
which check who asks. The content policy allows scripts from the program only.

## Network

Windows' own WinHTTP, HTTPS only, no cookies and no identifier. Three uses: the
update check (GitHub), an update the person asks for (its signature is checked
before anything runs), and the weather page, if switched on. The clipboard, the
notes, the lyrics and the browser profiles never leave the PC.

## Which Windows functions, and why

| Windows | For | Where |
|---|---|---|
| `SetWinEventHook`, out of context | To hear that a window opened, closed or moved: the dock's icons, hiding for full-screen apps. Windows tells us; nothing is loaded into other programs. | `tracker`, `hub` |
| `EnumWindows`, `GetWindowRect`, `GetForegroundWindow`, `DwmGetWindowAttribute` | Which windows are there and where | `tracker`, `dockcover`, `popup`, `overview` |
| `OpenProcess` with "limited information" or "wait" only, `QueryFullProcessImageName`, `GetProcessTimes`, `CreateToolhelp32Snapshot` | The name and icon of the program a window belongs to; memory and processor use; waiting for our own other process | `tracker`, `usage`, `footprint`, `safety`, `recovery`, `updater`, `agents` |
| `SHGetPropertyStoreForWindow` | The app id of a window, and which browser profile it belongs to (its start command and icon). Read only. | `tracker`, `apps`, `profiles` |
| `ShellExecuteEx`, `SetForegroundWindow`, `ShowWindowAsync`, `PostMessage` with minimise or close | Open, show, minimise or close what the person clicks in the dock | `apps`, `launcher` |
| `SHAppBarMessage`, `SetWindowPos` on the taskbar | Hide the taskbar while the dock replaces it, keep room for the bar, and give both back | `uis-restore/taskbar`, `appbar` |
| Windows.UI.Composition, DirectComposition, Direct3D 11, `SetWindowRgn` | Our glass, light and shadow, and the moving wallpaper; a window takes clicks only where something is drawn | `glass`, `notch`, `shape`, `host`, `scene` |
| `DwmRegisterThumbnail` | Live previews of windows, drawn by Windows; we never get the picture | `overview`, `desktops` |
| `SendInput` | Windows' own shortcuts (switch desktop, Quick Settings, media), and giving back a click the desktop grab held for a moment | `actions`, `grab` |
| `RegisterHotKey` | The shortcuts the person chose for the launcher and the app grid; Esc, only while something is dragged along the dock | `launcher`, `grid`, `carry` |
| `GetAsyncKeyState`, for the mouse buttons only | No corner or notch opens while something is dragged | `corners`, `edges`, `drag` |
| `GetLastInputInfo` | How long nobody touched the PC: screen saver, screen time. A time, not what was typed. | `saver`, `screentime` |
| Clipboard listener, `OpenClipboard` | Clipboard history, only if switched on. What a password manager marks as private is not kept. | `clip` |
| `DoDragDrop`, `RegisterDragDrop`, `IDragSourceHelper`, `IDropTargetHelper` | Dragging in and out of the notch, with Windows' own picture under the cursor; an app or a file dropped on the dock is pinned (its name and place are read, never what is in it) | `drag`, `drops` |
| Core Audio (`IAudioEndpointVolume`, `IAudioMeterInformation`) | Volume, and how loud the output is now (one number). No sound is recorded, and the microphone is only muted or unmuted. | `audio`, `mic` |
| Media sessions (`GlobalSystemMediaTransportControls`) | Song, cover and buttons of whatever plays | `media` |
| `UserNotificationListener` | Notifications in the notch, only after Windows asked the person for permission | `notices` |
| Wi-Fi, IP Helper, radios, device enumeration | Network and Bluetooth state, batteries of wireless devices | `net`, `wireless`, `usage` |
| WMI, DDC/CI | Screen brightness | `brightness` |
| PDH counters, `GlobalMemoryStatusEx`, `GetDiskFreeSpaceEx` | The system page | `usage` |
| `LockWorkStation`, `SetSuspendState`, `ExitWindowsEx` (with the shutdown privilege) | The power menu, only when clicked and confirmed | `actions` |
| `CryptProtectData` | What the notch keeps (notes, shelf, clipboard) is sealed for this Windows user | `seal` |
| CNG (`BCrypt...`) | Checking an update's signature | `updater` |
| Registry, `HKCU` only: read | Theme, desktops, microphone and camera use, lock screen | `desktops`, `privacy`, `lock`, `popup`, `notices` |
| Registry, `HKCU` only: write | The two values under "Starting with Windows", nothing else | `autostart`, `recovery` |
| Shell links, `IFileOpenDialog`, `IShellItemImageFactory` | Our own shortcuts, choosing files, icons | `shortcuts`, `launcher`, `icons`, `kept` |

Other programs we start: our own watchdog, Windows' `tar.exe` to unpack an
update, and, only with the "Agents" page on, `wsl.exe --list --running`.

## Windows' warning on the first start

An app that is not signed gets "Windows protected your PC" (SmartScreen), and
no change to the code can prevent that. Two things do: a code-signing
certificate, whose reputation still has to grow for some time, or the Microsoft
Store, which signs the app itself. Being clean helps against false virus
alarms, not against this message.
