<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="assets/brand/readme-header-dark-still.svg">
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/brand/readme-header-light-still.svg">
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/readme-header-dark.svg">
    <img src="assets/brand/readme-header-light.svg" alt="Dream UI: your desktop, one module at a time" width="760">
  </picture>
</p>

<p align="center">
  <img alt="Windows 11" src="https://img.shields.io/badge/Windows-11-0078D4">
  <img alt="Status: beta" src="https://img.shields.io/badge/status-beta-F59E0B">
  <img alt="Licence: proprietary" src="https://img.shields.io/badge/licence-proprietary-6B7280">
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.webp">
  <img src="assets/readme/hero-light.webp" alt="The top bar and glass dock over our own wallpaper, with a demo notes window" width="100%">
</picture>

<p align="center"><b>Take all of it, a few pieces, or one.</b> One switch gives Windows back exactly as it was.</p>

## Top bar and dock

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/topbar-dark.webp">
  <img src="assets/readme/topbar-light.webp" alt="Top bar: app name, status icons and clock" width="100%">
</picture>

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/dock-dark.webp">
  <img src="assets/readme/dock-light.webp" alt="Glass dock with magnification" width="90%">
</picture></p>

<table>
<tr>
<td width="50%" align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/control-dark.webp">
  <img src="assets/readme/control-light.webp" alt="Control Centre" width="100%">
</picture><br><b>Control Centre</b></td>
<td width="50%" align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/corners-dark.webp">
  <img src="assets/readme/corners-light.webp" alt="Hot corners settings" width="100%">
</picture><br><b>Hot corners</b></td>
</tr>
<tr>
<td colspan="2" align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/notch-dark.webp">
  <img src="assets/readme/notch-light.webp" alt="The notch, open: now playing, the time and a timer" width="86%">
</picture><br><b>Notch</b></td>
</tr>
<tr>
<td colspan="2" align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/strip-dark.webp">
  <img src="assets/readme/strip-light.webp" alt="Desktop strip" width="70%">
</picture><br><b>Desktop strip</b></td>
</tr>
<tr>
<td align="center"><img src="assets/readme/settings-light.webp" alt="Settings, Light" width="100%"><br><b>Settings · Light</b></td>
<td align="center"><img src="assets/readme/settings-dark.webp" alt="Settings, Dark" width="100%"><br><b>Settings · Dark</b></td>
</tr>
</table>

## Pick what you want

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/presets-dark.webp">
  <img src="assets/readme/presets-light.webp" alt="Presets: Full Mac, Mac top bar only, Mac dock only, Windows plus extras, Minimal" width="100%">
</picture>

Every module has its own switch. With the Dock off, the Windows taskbar is never touched.

<!-- modules:start (made by scripts/docs/features.mjs; details in docs/FEATURES.md) -->

| Module | What it does | Touches the taskbar |
|---|---|---|
| **Dock** | Your apps in a glass dock with magnification, running dots and the Recycle Bin. | Only with its own option |
| **Browser profile menu** | Click a browser in the dock to pick a profile's window. | Never |
| **Notch** | A small clock at the top centre that opens into 15 pages: music, search, calendar, clipboard, notes, timers and more. | Never |
| **Status wings** | Two slim glass pills beside the notch: microphone, sound, battery, network and more, each one a click away. | Never |
| **Clock and Time** | Day, date and time in the top bar; world clocks in the Notification Centre. | Never |
| **Screen saver** | A large clock over your wallpaper, from a hot corner; ends with Windows' own lock. | Never |
| **Top Bar** | The active app, status icons and menus across the top. | Never |
| **Control Centre** | Floating controls: Wi-Fi, Bluetooth, sound, brightness, media and more. | Never |
| **Side panel** | A small dot in the middle of the left or right screen edge that opens a panel: sound, light, quick actions and your own app shortcuts. | Never |
| **Right-edge panel** | Rest at the right edge: notifications, calendar, world clocks, Now Playing. | Never |
| **Hot Corners** | Rest the pointer in a screen corner to start an action. | Never |
| **Grab to switch desktops** | Hold the empty desktop, then drag left or right to switch desktops. | Never |
| **Window overview** | Live pictures of this desktop's windows, from a hot corner. | Never |
| **Desktop strip** | Rest at the top centre: your desktops with their wallpapers drop down. | Never |
| **Search launcher** | A Spotlight-style search: apps, this app's settings, Windows settings and sums, from a hotkey. | Never |
| **App grid** | Every app of your Start menu on pages of large icons, in a box or over the whole screen. | Never |
| **Quick notes** | A plain-text note in the right-edge panel, saved as you type, kept only on this PC. | Never |
| **System monitor** | Processor and memory use in the top bar; click for Task Manager. | Never |
| **Live wallpaper** | A moving background behind your desktop icons: five of our own, or your own video. | Never |
| **Custom icons** | Your own picture for any app in the dock (never changes the app). *(coming later)* | Never |
| **Custom cursor** | An optional cursor that Off restores. *(coming later)* | Never |

<!-- modules:end -->

## Install in one command (PowerShell, no admin)

```powershell
irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/install.ps1 | iex
```

Uninstall (Windows comes back exactly as it was):

```powershell
irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/uninstall.ps1 | iex
```

**Emergency restore:** <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>R</kbd>, even if Dream UI stops responding.

<details>
<summary><b>Known limitations</b></summary>

* **Beta, and no release yet.** Until the first one is published, the install command says so and changes nothing.
* **Unsigned.** SmartScreen may warn on first run.
* **Windows 11 only** (24H2 and later). Windows 10, ARM64 and tablet mode are untested.
* **Windows does not allow:** Mac-style title bars on other apps, side stacks of window groups, trackpad gestures, or pinning Dream UI to the taskbar.
* **Privacy** ([PRIVACY.md](PRIVACY.md)): no telemetry. The only network calls are the optional update check (GitHub releases only) and the notch's weather page, Off by default, which sends the position of the city you picked to MET Norway. Everything else stays on your PC:
  * *Notifications* of other apps: Off until you allow it, in memory only, never stored or sent.
  * *Clipboard history:* Off until you switch it on, in memory only. "Keep across restarts" is a separate choice and encrypts the file for your Windows account. What password managers mark as private is never recorded.
  * *Screen time:* Off until you switch it on; names of apps and minutes for seven days, no window titles.
* Not affiliated with Apple. No Apple fonts, icons or wallpapers: the art is our own.

More: [ROADMAP](docs/ROADMAP.md) · [SAFETY](docs/SAFETY.md) · [Building](docs/BUILDING.md) · [Help](SUPPORT.md)

</details>

## Licence

Proprietary; free to install and use. See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.txt). Every module, option and setting: [docs/FEATURES.md](docs/FEATURES.md).

<sub>Pictures show demo content only: invented apps, our own wallpaper and logo.</sub>
