# Security notes

What Dream UI asks of Windows, and why. For anyone who wants to check the app
before running it, and for us: a new Windows function gets a line here. Taken
from the source on 2026-12-27 (every `use windows::` in `app/src-tauri/src` and
`crates/`).

## In short

* **No administrator rights.** The installer and the app run as the person who
  starts them. Nothing is written outside their own profile.
* **No injection.** No code is put into another program, no other program's
  memory is read or written (`CreateRemoteThread`, `WriteProcessMemory`,
  `ReadProcessMemory`, `VirtualAllocEx` are not used anywhere), and no DLL of
  ours is loaded by others.
* **One hook, in one module, off until you switch it on.** "Grab to switch
  desktops" needs a low-level mouse hook; more below. There is no keyboard hook.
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

## What a virus scanner may look at twice

Everything here that also occurs in bad programs, what it is for, and what we did.

| What | Why it looks suspicious | What it is, and what we did |
|---|---|---|
| Not signed | Nobody vouches for the file | True, and only a signature or the Store changes it: [SIGNING-PLAN.md](SIGNING-PLAN.md) |
| Low-level mouse hook (`SetWindowsHookEx`, `WH_MOUSE_LL`; `grab.rs`) | Spyware listens like this | Only for "Grab to switch desktops". **Since 27 December 2026 no preset switches it on and it is off at first**; its card and its switch say in plain words what it does. Off, or Dream UI Off: no hook. It looks at buttons over the empty desktop, never at the keyboard, and records nothing. The Store build has no such code (`grab_none.rs`) |
| `SendInput` (`grab.rs`, `actions.rs`) | Can work a PC by itself | Gives back a click the grab held for a moment, and presses Windows' own shortcuts when you click their button |
| Start with Windows (`HKCU\...\Run`) | Bad programs want to stay | Off at first, a switch in Settings, for this person only, listed by Windows. The installer does not even offer it |
| `RunOnce` entry | The same | Only while the taskbar is hidden, so that a power cut cannot leave the PC without one |
| Hiding the taskbar | Screen lockers do that | Only when you chose it, with "Keep it?" for 15 seconds, a second program that brings it back, and Ctrl+Alt+Shift+R |
| Two programs that watch each other | Some bad ones do, so as not to be ended | Only one way: the watchdog puts Windows back, and starts the app again **once** when it ended unexpectedly (also from Task Manager). A second time within 10 minutes it stays Off. Quit or Off: nothing is started |
| Clipboard history, screen time | Private things | Off until switched on, sealed for this Windows user, never sent |
| Scripts piped from the internet (`irm ... \| iex`) | How most malware arrives today | **Was in the README and as a text inside the app. Out of the app since 27 December 2026; the README follows when its owner agrees.** The installer is an ordinary program now |
| Packing | Hides what is inside | None: the installer is not even compressed, and the programs are ordinary Rust release builds |

### Is there a safer way than the mouse hook?

Not for the same thing. Looked at:

* **Raw input** (`RegisterRawInputDevices`) and **asking for the button's state**
  (`GetAsyncKeyState`) tell us about a press without a hook, but only tell: the
  desktop gets the press too. It would draw its selection frame under the hand,
  and open its menu when the right button is let go.
* **A window of our own over the desktop** gets clicks without a hook, but then
  icons, the desktop's own menu and dropped files no longer work as always.
* **A touchpad gesture of Windows** (three or four fingers) does it without us.

So the hook stays, for those who want this one gesture, and nobody else has it.
Corners, edges, the notch and the dock work without any hook.

### Everything that starts another program

There is no `cmd`, no PowerShell and no script anywhere in the program or its installer.

| Where | What starts | When |
|---|---|---|
| `safety.rs` | Our `ui-system-watchdog.exe` | With the app |
| Watchdog | Our `ui-system.exe` | After an unexpected end, once in 10 minutes |
| `updater.rs` | Windows' `tar.exe`, by its full path, to unpack an update whose signature was right; then the new `ui-system.exe` | "Restart to finish" |
| `agents.rs` | Windows' `wsl.exe --list --running`, by its full path | Only with the "Agents" page on |
| `apps.rs`, `launcher.rs` | What you click in the dock, the launcher or the app grid, opened by Windows (`ShellExecuteEx`) as if you had double-clicked it. Never "as administrator" | Your click |
| The installer | Our two programs: to put Windows back (when removing) and to open the app (when you tick that) | - |

## The installer

`DreamUI-<version>-setup.exe`, made with NSIS (open source) from
[`packaging/windows/installer.nsi`](../packaging/windows/installer.nsi).

* For one person, no administrator rights. It writes to `%LOCALAPPDATA%\Programs\UISystem`,
  one or two shortcuts, and the entry in Windows' app list. Nothing that starts with Windows.
* It downloads nothing and starts no shell. Name, maker, version and icon are in the
  installer, the uninstaller and both programs.
* An update asks the running app to close with the message Windows itself uses, and
  the app puts Windows back first. It is never ended by force; still open, the installer stops.
* The uninstaller puts Windows back, takes away our files by name, and leaves every
  file it does not know. Settings go too, unless you untick that; notes always stay.
* Its SHA-256 is published beside it.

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

An app that is not signed gets "Windows protected your PC" (SmartScreen), and no
change to the code can prevent that. A certificate helps only with time, as its
reputation grows; the Microsoft Store, which signs the app itself, has no warning at
all. Which way, what it costs, and how to report a false virus alarm to Microsoft:
[SIGNING-PLAN.md](SIGNING-PLAN.md).
