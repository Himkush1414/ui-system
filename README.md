<p align="center"><img src="assets/brand/readme-banner.svg" alt="UI - System" width="760"></p>

# UI

*System*: a macOS-inspired desktop for Windows 11, one module at a time. A
floating glass dock with magnification, a transparent top bar with real status
controls, a control centre, hot corners, panels and switchable UI packs. Take
all of them, a few, or one. It runs on top of Windows and changes nothing
permanently. One switch turns it off and Windows is back exactly as it was.

## Install

Open **PowerShell** (no admin needed) and run:

```powershell
irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/install.ps1 | iex
```

This installs for your user only, to `%LOCALAPPDATA%\Programs\UISystem`, and
adds a **UI** shortcut to the Start menu and the desktop. It needs the
Microsoft Edge WebView2 Runtime, which Windows 11 already has.

## Uninstall

```powershell
irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/uninstall.ps1 | iex
```

This puts Windows back exactly as it was, then removes everything UI
added: its program folder, shortcuts, start-up entries, Apps & features entry,
settings and caches. You can also uninstall from **Settings → Apps → Installed
apps → UI**.

## Using it

Open **UI** from the Start menu or the desktop. The first time, a short setup
lets you pick a preset (Full Mac, Mac top bar only, Mac dock only, Windows plus
extras, Minimal) or choose modules one by one, with a live picture of each.
Nothing changes until you press **Turn on**, and then you have 15 seconds to
keep the change; with no answer Windows goes back as it was. The window has:

* **The On/Off switch** at the top. **Off** restores your normal Windows UI
  (taskbar and everything else UI changed) and closes every overlay.
  **On** brings back your last UI pack and settings. No restart needed, and the
  choice is remembered after a restart.
* **UI Packs:** Mac Classic, Island and Minimal ship built in. Packs are folders
  of JSON and SVG; add your own with **Open Packs Folder**.
* **Customisation** without code: dock size, position (left, bottom, right),
  magnification strength and reach, glass, corner curve, spacing, top-bar layout
  and status icons, clock, light/dark, accent colour, text size, animation speed
  and reduced motion.

In the dock, click an app to open or switch to it, right-click for its windows
and options, drag icons to reorder them, and drag one off the dock to remove it.

**Emergency restore:** press **Ctrl + Alt + Shift + R** at any time. Windows is
restored and UI switches off, even if UI has stopped responding.

## Modules

Every feature is a module with its own switch, a quick style choice and its own
settings. Any combination works: a Mac top bar with the real Windows taskbar,
the dock with no top bar, or just hot corners. With the Dock off, the Windows
taskbar is never touched. Full details: [docs/FEATURES.md](docs/FEATURES.md).

<!-- modules:start (made by scripts/docs/features.mjs; details in docs/FEATURES.md) -->

| Module | What it does | Touches the taskbar |
|---|---|---|
| **Dock** | Your apps in a glass dock with magnification, running dots and the Recycle Bin. | Only with its own option |
| **Browser profile menu** | Click a browser in the dock to pick a profile's window. | Never |
| **Clock and Time** | Day, date and time in the top bar; world clocks in the Notification Centre. | Never |
| **Screen saver** | A large clock over your wallpaper, from a hot corner; ends with Windows' own lock. | Never |
| **Top Bar** | The active app, status icons and menus across the top. | Never |
| **Control Centre** | Floating controls: Wi-Fi, Bluetooth, sound, brightness, media and more. | Never |
| **Right-edge panel** | Rest at the right edge: notifications, calendar, world clocks, Now Playing. | Never |
| **Hot Corners** | Rest the pointer in a screen corner to start an action. | Never |
| **Grab to switch desktops** | Hold the empty desktop, then drag left or right to switch desktops. | Never |
| **Window overview** | Live pictures of this desktop's windows, from a hot corner. | Never |
| **Desktop strip** | Rest at the top centre: your desktops with their wallpapers drop down. | Never |
| **Search launcher** | A Spotlight-style search: apps, UI and Windows settings, and sums, from a hotkey. | Never |
| **Quick notes** | A plain-text note in the right-edge panel, saved as you type, kept only on this PC. | Never |
| **System monitor** | Processor and memory use in the top bar; click for Task Manager. | Never |
| **Custom icons** | Your own picture for any app in the dock (never changes the app). *(coming later)* | Never |
| **Custom cursor** | An optional cursor that Off restores. *(coming later)* | Never |

<!-- modules:end -->

## Known limitations

* **Unsigned app.** The program is not code-signed, so Microsoft Defender
  SmartScreen may show "Windows protected your PC" on first run, and some
  antivirus tools may flag or quarantine it. Click **More info > Run anyway**
  only if you installed it from this repository.
* **Tested on Windows 11 only** (24H2 and later Insider builds). Windows 10 may
  work but is untested, as are multi-user, tablet-mode and ARM64 PCs.
* **What Windows does not allow**, so UI does not do it:
  * Mac-style title bars, traffic-light buttons or the "genie" minimize on other
    apps' windows: those apps draw their own frames.
  * Stage Manager, or moving other apps' windows between desktops from the
    overview: there is no safe public API for it.
  * Showing your notifications in our Notification Centre: Windows lets only
    packaged apps read them.
  * Trackpad gestures such as three-finger swipes: Windows keeps them.
  * Pinning UI to the Windows taskbar: apps may not pin themselves. Use
    the Start menu entry, the desktop shortcut or the tray icon instead.
  * Apple's own fonts, icons and wallpapers: UI uses its own art and the
    Inter font.

See [docs/ROADMAP.md](docs/ROADMAP.md) for what is possible, partly possible or
not possible.

## Safety

* Per user, no administrator rights, no drivers, no system files, no shell
  replacement.
* Before UI changes a Windows setting it saves the original to
  `%APPDATA%\UISystem\backup.json`. Off, the hotkey, a crash, the logon check and
  uninstall all restore from that backup.
* Turning UI off or uninstalling it never deletes or moves your own
  files or apps.
* No telemetry. The app makes no network calls.

## Building from source

Requirements: Windows 10/11 x64, Rust (stable, MSVC), Visual Studio Build Tools
(C++), Node.js 22+.

```powershell
cd app
npm ci
npx tauri build            # target\release\ui-system.exe
cargo build --release -p ui-system-watchdog
```

Design notes: [docs/DESIGN_SPEC.md](docs/DESIGN_SPEC.md) ·
decisions: [docs/DECISIONS.md](docs/DECISIONS.md).

## Licence

Proprietary; free to install and use. See [LICENSE](LICENSE).
