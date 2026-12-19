# UI System

A macOS-inspired desktop for Windows 11: a floating glass dock with
magnification, a transparent top bar with real status controls, a control
centre, and switchable UI packs. It runs on top of Windows and changes nothing
permanently. One switch turns it off and Windows is back exactly as it was.

## Install

Open **PowerShell** (no admin needed) and run:

```powershell
irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/install.ps1 | iex
```

This installs for your user only, to `%LOCALAPPDATA%\Programs\UISystem`, and
adds a **UI System** shortcut to the Start menu and the desktop. It needs the
Microsoft Edge WebView2 Runtime, which Windows 11 already has.

## Uninstall

```powershell
irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/uninstall.ps1 | iex
```

This puts Windows back exactly as it was, then removes everything UI System
added: its program folder, shortcuts, start-up entries, Apps & features entry,
settings and caches. You can also uninstall from **Settings → Apps → Installed
apps → UI System**.

## Using it

Open **UI System** from the Start menu or the desktop. The window has:

* **The On/Off switch** at the top. **Off** restores your normal Windows UI
  (taskbar and everything else UI System changed) and closes every overlay.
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
restored and UI System switches off, even if UI System has stopped responding.

## Known limitations

* **Unsigned app.** The program is not code-signed, so Microsoft Defender
  SmartScreen may show "Windows protected your PC" on first run, and some
  antivirus tools may flag or quarantine it. Click **More info > Run anyway**
  only if you installed it from this repository.
* **Tested on Windows 11 only** (24H2 and later Insider builds). Windows 10 may
  work but is untested, as are multi-user, tablet-mode and ARM64 PCs.
* **What Windows does not allow**, so UI System does not do it:
  * Mac-style title bars, traffic-light buttons or the "genie" minimize on other
    apps' windows: those apps draw their own frames.
  * Stage Manager, or moving other apps' windows between desktops from the
    overview: there is no safe public API for it.
  * Showing your notifications in our Notification Centre: Windows lets only
    packaged apps read them.
  * Trackpad gestures such as three-finger swipes: Windows keeps them.
  * Pinning UI System to the Windows taskbar: apps may not pin themselves. Use
    the Start menu entry, the desktop shortcut or the tray icon instead.
  * Apple's own fonts, icons and wallpapers: UI System uses its own art and the
    Inter font.

See [docs/ROADMAP.md](docs/ROADMAP.md) for what is possible, partly possible or
not possible.

## Safety

* Per user, no administrator rights, no drivers, no system files, no shell
  replacement.
* Before UI System changes a Windows setting it saves the original to
  `%APPDATA%\UISystem\backup.json`. Off, the hotkey, a crash, the logon check and
  uninstall all restore from that backup.
* Turning UI System off or uninstalling it never deletes or moves your own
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
