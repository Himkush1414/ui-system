<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/brand/logo.png">
    <img src="assets/brand/logo-alive.webp" alt="Dream UI: night-blue dunes behind glass, flowing slowly" width="200">
  </picture>
</p>

<h1 align="center">Dream UI</h1>

<p align="center"><b>A calmer, more beautiful Windows desktop.</b><br>
A notch, docks, a top bar and more, each with its own switch.<br>
One click gives you your normal Windows back, exactly as it was.</p>

<p align="center">
  <img alt="Windows 11" src="https://img.shields.io/badge/Windows-11-0078D4">
  <img alt="Status: beta" src="https://img.shields.io/badge/status-beta-F59E0B">
  <img alt="Licence: proprietary" src="https://img.shields.io/badge/licence-proprietary-6B7280">
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.webp">
  <img src="assets/readme/hero-light.webp" alt="A desktop with the top bar, the notch and a glass dock over our own wallpaper" width="100%">
</picture>

## The notch

It rests at the top of the screen and opens into music, calendar, notes, timers, weather, files at hand and more.
Nine shapes, seven ways to arrange what is in it, glass that is clear, frosted or foggy, a picture of your own
behind it, and little eyes that listen to your music with you.

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/notch-dark.webp">
  <img src="assets/readme/notch-light.webp" alt="The notch, open, with a song playing" width="86%">
</picture></p>

<table>
<tr>
<td width="50%" align="center"><img src="assets/readme/lyrics.webp" alt="The words of a song beside its cover" width="100%"><br><b>Lyrics</b>, from your own files</td>
<td width="50%" align="center"><img src="assets/readme/shapes.webp" alt="Three closed notches: attached with eyes at its left, wide with four small faces, and like a camera notch with a song" width="100%"><br><b>Shapes</b>: Attached, Full Notch, Mac Notch</td>
</tr>
</table>

## The docks

Nine styles. The **Mac x Window Dock** floats, with your clock, your music and a folder beside your apps.
The **Pro Dock** adds quick tiles, the apps you closed last and settings of its own, right there on the dock.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/dock-dark.webp">
  <img src="assets/readme/dock-light.webp" alt="The Mac x Window Dock: clock, song, battery, folder and apps on floating glass" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/pro-dark.webp">
  <img src="assets/readme/pro-light.webp" alt="The Pro Dock: clock, song, quick tiles, batteries and apps" width="100%">
</picture>

## And the rest

<table>
<tr>
<td width="50%" align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/control-dark.webp">
  <img src="assets/readme/control-light.webp" alt="Control Centre" width="100%">
</picture><br><b>Control Centre</b></td>
<td width="50%" align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/settings-dark.webp">
  <img src="assets/readme/settings-light.webp" alt="Settings" width="100%">
</picture><br><b>Settings</b>, in six places</td>
</tr>
</table>

Take all of it, a few pieces, or one. With the Dock off, the Windows taskbar is never touched.

<details>
<summary><b>Every module</b></summary>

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

</details>

## Install

1. Download **DreamUI-…-setup.exe** from the [latest release](https://github.com/Himkush1414/ui-system/releases/latest).
2. Open it. It installs for you only, without administrator rights, and changes nothing in Windows until you choose it.

**Windows will warn you.** Dream UI is not signed yet, so Windows says "Windows protected your PC" for a file it does not
know. To see that it is really our file, compare its SHA-256 with the `.sha256` file beside the download:

```powershell
Get-FileHash .\DreamUI-0.1.0-setup.exe
```

**Remove it** in Windows under Settings > Apps > Installed apps > Dream UI. Windows is as it was.

**If anything ever looks wrong:** <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>R</kbd> turns it all off, even if Dream UI does not answer.

## Private by design

No account, no telemetry, nothing uploaded. The only calls to the network are the optional check for updates and
the weather page, which is off until you pick a city. Clipboard history, screen time and notifications are off until
you switch them on, and stay on this PC. The app never takes a picture of your screen and never listens to your
microphone. More in [PRIVACY.md](PRIVACY.md).

<details>
<summary><b>Known limitations</b></summary>

* **Beta, and no release yet.** Until there is one, the link above shows an empty page.
* **Not signed.** Windows warns at the first start; [why, and what we plan](docs/SIGNING-PLAN.md).
* **Windows 11 only**, 24H2 and later. ARM64 and tablet mode are untested.
* **The Windows key and the real Start button stay Windows' own.** There is no supported way for an app to take them.
* **The Top Bar, and the Dock in the taskbar's place, ask once after a restart** before they come back, because they change where windows fit.
* **Lyrics come from your own files.** Windows passes none on, and nothing is fetched.
* **Many headphones do not tell Windows their charge.** Then you see that they are connected, without a number.
* **Clear glass bends our own backgrounds only,** not the windows behind it: that would need a look at your screen.
* **The app grid has no folders yet,** and its icons cannot be moved.

</details>

## More

[Every option](docs/FEATURES.md) · [Where to find what](docs/WHERE-TO-FIND.md) · [Safety](docs/SAFETY.md) · [Roadmap](docs/ROADMAP.md) · [Building it](docs/BUILDING.md) · [Help](SUPPORT.md)

Proprietary; free to install and use. See [LICENSE](LICENSE) and the [third-party notices](THIRD_PARTY_NOTICES.txt).

<sub>All pictures show invented demo content. Dream UI is an independent product; all of its art is its own.</sub>
