# Decisions

A running log of the choices made while building UI System, and why. Newest at the
bottom of each section.

## Repository and workflow

* **D-001 · One public repository.** `Himkush1414/ui-system` holds source,
  branches, pull requests and releases. The source is published under a
  proprietary licence (see LICENSE). `.env`, `reference/`, extracted frames,
  personal paths and personal screenshots never enter git (`.gitignore` plus a
  pre-push scan).
* **D-002 · One change = one PR.** `scripts/dev/ship.sh` commits a single change on
  a fresh branch, runs `scripts/dev/secret-scan.sh`, pushes, opens a PR and
  squash-merges it. Remote branches are kept as history.
* **D-003 · Token handling.** The GitHub token is read from `.env` into the process
  environment at call time. git receives it through an inline credential helper
  that reads the environment, and curl reads the auth header from stdin. It never
  appears in a remote URL, git config, a command line, code or logs.
* **D-004 · Commit identity.** Commits use the account's GitHub *noreply* address, so
  no personal email reaches public history.

## Stack (versions checked 2026-12-16)

* **D-010 · Tauri 2.13 + Rust (stable, MSVC) + `windows` crate 0.101.** React 19.3,
  TypeScript 7.0, Vite 8.4, Tailwind CSS 4.3, Inter via `@fontsource-variable/inter`
  (SIL OFL 1.1). No code from Seelen UI or any GPL/AGPL project.
* **D-011 · Toolchain from official sources via winget.** Rustlang.Rustup,
  Microsoft.VisualStudio.BuildTools (VC tools workload only), Gyan.FFmpeg (used only
  to study the reference recording).

## Architecture

* **D-020 · One app process, one tiny watchdog process.**
  `ui-system.exe` (Tauri) draws the dock, top bar, popups and Settings.
  `ui-system-watchdog.exe` (plain Rust, no WebView, ~1 MB RAM) waits on the app's
  process handle. It brings the taskbar back if the app exits without a clean
  shutdown, and it owns the global **Ctrl+Alt+Shift+R** restore hotkey, so the hotkey
  still works if the app hangs.
* **D-021 · One SPA, one bundle, several windows.** Each window loads the same
  `index.html` with `?view=dock|topbar|popup|settings&monitor=<id>`. Windows per
  monitor: top bar, dock, and one reusable popup window for menus and control
  centre. Settings is created on demand and destroyed on close, which keeps idle RAM
  low.
* **D-022 · Nothing reserves screen space.** The top bar and the dock float over
  windows: on an empty desktop they show; when a window touches their area (maximized
  ones included) they slide away, so showing or hiding never resizes or moves a
  window. The cursor resting at a screen edge brings them out over the window
  (`edges.rs`: a `GetCursorPos` check at 60 Hz, only while a bar is covered; hidden
  bars have an empty window region and catch no clicks). The top bar stays registered
  as a zero-thickness AppBar only so `ABN_FULLSCREENAPP` still hides the bars in
  full-screen apps. (Superseded: the top bar and dock reserved space as AppBars.)
* **D-023 · Hiding the taskbar.** `Shell_TrayWnd` / `Shell_SecondaryTrayWnd` are
  hidden with `SW_HIDE`, and the space the hidden taskbar still reserves is given to
  windows with `SPI_SETWORKAREA` without `SPIF_UPDATEINIFILE` (runtime only) and
  without `SPIF_SENDCHANGE` (with another app bar registered, Explorer answers the
  broadcast by reserving the space again); maximized windows are re-fitted by us. A
  WinEvent hook re-hides the taskbar if Explorer shows it; the hub releases the space
  again when Explorer recomputes it (at most 6 times in 30 s, then it stops). Nothing
  of this survives sign-out, an Explorer restart or a reboot, so the worst failure is
  "the taskbar is visible again", never "the taskbar is gone". (Superseded Dec 2026:
  turning on the persistent auto-hide setting, which once replaced the user's original;
  see SAFETY.md.)
* **D-024 · Restore, three ways plus a crash path.** (1) the Settings button, (2)
  `uninstall.ps1`, (3) Ctrl+Alt+Shift+R (watchdog), plus (4) the watchdog's automatic
  restore when the app dies, and (5) a logon check (`--recover-if-dirty`) for the
  case where both processes died, e.g. power loss. All paths run the same restore
  routine from `backup.json`.
* **D-025 · The taskbar is hidden only after the watchdog is proven running.**
  Also: every turn-on asks "Keep UI System on?" and reverts after 15 s without an
  answer; the watchdog also restores on a 20 s heartbeat stall (hang) and at
  sign-out; a RunOnce value and a startup check cover power loss (docs/SAFETY.md). On
  start, the app launches the watchdog and waits for its ready handshake (a named
  event). Without it, the taskbar is never hidden.
* **D-026 · Glass.** CSS `backdrop-filter` cannot see the desktop behind a
  transparent WebView. The dock's glass is therefore native: Windows.UI.Composition
  on the dock window (`glass.rs`), under the WebView: DWM's host backdrop (the real
  desktop *and windows* behind, blurred by DWM), a tint and a hairline, clipped to an
  anti-aliased rounded rectangle at any radius. The Blur setting fades the frosted
  backdrop in over the clear view (apps never get sharp pixels of other windows, and
  a custom Direct2D blur effect crashed `wuceffects.dll`, so there is no extra blur).
  While magnifying, a native loop paced by `DwmFlush` moves the glass ends from the
  cursor with the page's own formula: the page sends the layout on enter/leave only.
  (Superseded: wallpaper-sampled glass, which could not blur windows.)
* **D-027 · Hit-testing transparent areas.** WebView windows capture clicks even
  where they are transparent. The dock window therefore carries a window region
  (`SetWindowRgn`) equal to the visible dock, and the region grows upward only while
  the pointer is on the dock (magnification plus tooltip headroom). Windows behind
  the dock's empty area stay clickable.
* **D-028 · Event-driven system state.** Foreground/window tracking uses
  `SetWinEventHook`; audio uses `IAudioEndpointVolumeCallback`; power uses
  `RegisterPowerSettingNotification`; Wi-Fi uses `WlanRegisterNotification`; virtual
  desktops use `RegNotifyChangeKeyValue` on Explorer's `VirtualDesktops` key; the
  Recycle Bin uses `SHChangeNotifyRegister`; media uses the WinRT media-session
  events. The only timer is the clock, aligned to the next minute boundary.
* **D-029 · Virtual desktops stay native.** The public `IVirtualDesktopManager` cannot
  switch or create desktops, and the internal COM interfaces change between Windows
  builds. So we *read* the desktop list and names from Explorer's registry key
  (read-only), and *act* by sending Windows' own shortcuts (Ctrl+Win+←/→, Ctrl+Win+D,
  Ctrl+Win+F4). Windows draws its own switch animation.
* **D-030 · Desktop folders use the real desktop icons.** The icons are moved to a
  right-hand column through the documented `IFolderView` / `IFolderView2` COM API
  (`SelectAndPositionItems`, auto-arrange off). Original positions and folder flags
  are saved to `backup.json` first and put back on restore. Double-click, drag and
  drop, and shell context menus remain Explorer's own. Trade-off: Explorer draws its
  own labels, so the recording's per-folder *item count* line cannot be shown under
  native icons. It is shown in the item's hover card instead.
* **D-031 · Icons.** Real high-resolution icons come from `IShellItemImageFactory`
  (256 px, icon only) for executables, shortcuts and packaged apps
  (`shell:AppsFolder\<AUMID>`). They are cached as PNG under
  `%LOCALAPPDATA%\UISystem\icons`.
* **D-032 · Every control does the real thing.** Wi-Fi and Bluetooth toggles use
  `Windows.Devices.Radios`; volume uses Core Audio; brightness uses WMI on laptop
  panels and DDC/CI on external monitors; media uses the system media session;
  power uses `LockWorkStation`, `SetSuspendState` and `ExitWindowsEx`. Where Windows
  offers no public API (battery saver, Night light, Focus, notification count) the
  control opens the matching `ms-settings:` page and says so. Nothing is a fake
  toggle.
* **D-033 · Tray access.** Other apps' tray icons belong to Explorer's taskbar. The
  tray button temporarily shows the real taskbar and focuses its notification area
  (Win+B), then hides it again when it loses focus.
* **D-034 · Start menu.** The four-square glyph opens the real Start menu by sending
  the Windows key. Right-click shows our power menu, which calls the real actions.

## Themes ("UI packs")

* **D-040 · Packs are data, not code.** A pack is `themes/<id>/theme.json` plus
  assets (SVG wallpapers, optional logo variant), validated against
  `themes/schema.json`. The app discovers packs from its install folder and from
  `%APPDATA%\UISystem\themes`, so adding one needs no core code change.
* **D-041 · Three packs ship:** `mac-classic` (matches the recording), `island`,
  `minimal`.

## Safety

* **D-050 · No admin for the core app.** It installs per user to
  `%LOCALAPPDATA%\Programs\UISystem`, starts with a `HKCU\…\Run` entry, and
  registers its uninstaller under `HKCU`.
* **D-051 · Nothing system-wide is modified.** No system files, no shell
  replacement, no login, boot or UAC changes. All changes are per-user, reversible
  and backed up in `%APPDATA%\UISystem\backup.json` before they happen.
* **D-052 · No passwords, no telemetry.** The recording's password prompt is a
  locked-app dialog. We reproduce only its card style for our own confirmations.
  Locking uses Windows' secure screen. The app makes no network calls except the
  update check, which is off by default; when turned on it calls the GitHub releases
  API.
* **D-053 · Advanced module (Windhawk) is opt-in.** It is off by default and has a
  separate consent screen. It creates a System Restore point first (an elevated step,
  shown as a UAC prompt) and installs Windhawk from winget
  (`RamenSoftware.Windhawk`); nothing is bundled. It checks Windhawk's supported
  Windows builds, and installs the Caption Buttons Customizer mod through
  `windhawk-cli` where available. Otherwise it shows exact manual steps.

## Modules

* **D-070 · Every feature is a module.** `config.json` holds `modules.<id>.enabled`
  (settings version 2; version 1 is migrated once, keeping what the user had,
  with a copy kept as `config.v1.json`). Rust's `modules::plan()` decides which
  windows, hooks and watchers exist and whether the taskbar is replaced; the
  frontend's `applyModules()` switches a module's settings off in the resolved
  settings so every view follows without its own checks.
* **D-071 · Only the Dock replaces the taskbar**, and only with its explicit
  option (`modules.dock.replaceTaskbar`; supersedes `general.hideTaskbar`). New
  installs default to keeping the taskbar.
* **D-072 · The top bar window is the monitor's host.** Hot corners, the
  right-edge panel and the grab gesture live in it whether or not the bar is
  shown, so any combination works (a Mac dock with no top bar keeps its corners).
  Modules that are drawn inside the bar (clock, Control Centre, desktop strip)
  say so ("Inside Top Bar").
* **D-073 · Presets set every module exactly** (Full Mac, Mac top bar only, Mac
  dock only, Windows plus extras, Minimal); anything else shows as Custom. Undo
  in Settings puts the previous modules back.
* **D-074 · Window work never runs inside a synchronous call.** Creating a
  WebView window while a synchronous command or the single-instance callback
  holds the event loop deadlocks on Windows, and `run_on_main_thread` called on
  the main thread runs at once; so it is queued from a helper thread
  (`config::later_on_main`).

## Name

* **D-075 · The product name is one constant** (`productName`, "Dream UI").
  Folders, registry keys, process names, the install path, the backups and the
  repository keep "UISystem"/"ui-system", because restoring Windows depends on
  them. There is no splash: opening the app goes straight to Settings.

## Notch

* **D-080 · At the top centre the notch wins.** With the Notch on, the desktop
  strip no longer drops down there: the notch has a Desktops page, and the strip
  still opens from a hot corner. Hot corners end 16 px from the corners, so they
  never meet the notch. The top bar and the notch may be on together; both come
  out at the top edge. The notch replaces the old, never finished `island` bar.
* **D-081 · One outline for everything.** The glass, its edge light, the shadow,
  the clip of the contents and the area that takes clicks are all made from the
  same outline and the same spring, so they cannot drift apart. Windows'
  compositor runs the movement; the page does no work per frame.
* **D-082 · The shadow is its own window** that clicks pass through. A window's
  region cuts what it draws as well as what it catches, so a shadow inside the
  notch's window would either be cut off or block clicks.
* **D-083 · Reading other apps' notifications is opt-in.** An app like ours can
  read them on this version of Windows, so the earlier note that it cannot was
  wrong. It needs our consent screen and Windows' own permission. Apps muted in
  Windows and Do Not Disturb are respected; the texts stay in memory, go only to
  the notch, and are never logged, stored or sent. "Clear" empties our list, not
  Windows'. A settings profile from someone else cannot switch it on.
* **D-084 · Always visible is a choice, not the default.** It covers the middle
  of title bars and browser tabs, and Settings says so. The default steps aside
  for windows. A full-screen app always hides it.
* **D-085 · Clipboard history has its own switch**, is in memory, and starts
  with the next copy: what is on the clipboard already is never read. Copies
  marked private (ExcludeClipboardContentFromMonitorProcessing, Clipboard
  Viewer Ignore, CanIncludeInClipboardHistory = 0) are never read past their
  mark. Keeping it across restarts is a second switch and seals the file with
  DPAPI. Text goes before pictures, because spreadsheets offer both.
* **D-086 · No lyrics, no online wallpapers, no "end task".** Lyrics would tell a
  service every song played; wallpapers would change a Windows setting; ending
  other apps can lose work, and Task Manager is one click away.
* **D-087 · Switches Windows gives no public way to** (airplane mode, energy
  saver, night light, Do Not Disturb) open their Windows page and carry a small
  arrow, instead of pretending to be switches or writing undocumented values.
* **D-088 · The notch never takes the keyboard by itself.** A click into a field
  asks for it, and leaving gives it back to the window it came from.
* **D-089 · Every edge on a whole physical pixel, and 2 px above the screen.**
  Sizes are snapped at every scaling, the centre too, so nothing shimmers; the
  attached outline begins above the screen's edge, so no seam can show.
* **D-090 · The live wallpaper is a window, not a setting.** Ours is a child of
  the desktop's own window, right below the icons (Windows 11 24H2 and later
  build the desktop in layers, so it fits between them). Windows removes it with
  our process, however that ends, and the person's wallpaper is there again: it
  was never changed. On an older arrangement we say so instead of trying tricks.
* **D-091 · The desktop never waits for us.** A child shares its parent's input
  queue, so our window's thread only answers messages. Drawing has a thread of
  its own, which sleeps while nothing moves; videos are played by Windows' media
  engine straight into the picture, on the graphics chip.
* **D-092 · Scenes are drawn at about half the pixels, 30 times a second.** They
  are soft and slow: more cannot be seen, and it costs a quarter. Both can be
  raised. Our own shaders, compiled ahead of time; nothing is downloaded and no
  video of anyone else's is shipped.
* **D-093 · Videos are copies, and the lock screen is a loan.** A video is copied
  into our folder, the original only read. The still on the lock screen is off
  until asked for; the picture from before is saved first and put back by Off
  and before an uninstall. With Windows Spotlight on we change nothing, because
  no app can switch Spotlight on again.
* **D-094 · One icon family: Fluent UI System Icons (MIT).** Seven sets were drawn
  beside the reference (docs/ICONS.md). Fluent has the same shapes and weight, an
  outline and a filled form of every icon, and is what Windows 11 looks like. It
  replaces the 82 we had drawn; three of ours stay where it has none. The npm
  package is pinned and only a build tool: the app contains the icons it uses and
  Microsoft's notice. Remix Icon was refused: npm says Apache-2.0, its licence
  file does not.

* **D-095 · A heartbeat that proves the pages work.** On 21 Dec our own icon in
  the dock made the Settings window inside a web view's callback, which waits for
  itself for ever (D-074 again, by another door). The stuck main thread still
  handled window messages and still wrote the heartbeat, so the watchdog saw
  nothing. Now: Settings opens only through `open_settings`, which queues it and
  merges repeated clicks; a beat is written only when every page has answered a
  question (`pulse.rs`); 5 to 7 s without one and the watchdog turns everything
  Off. A test reads every synchronous command for window making and waiting.
* **D-096 · The notch draws nothing bigger than its window has room for.** Its
  region was asked for and forgotten, so a late answer left an open page in a
  closed notch. Now the page asks, waits, then draws (`stage` in lib/notch.ts).
* **D-097 · The notch's settings are in the notch.** Settings keeps on or off, the
  type, the size and how to control it; the other rows are in views/notch/Setup.tsx
  behind the gear, and search opens them there. Quick actions are ids from one
  fixed list (`lib/quick.ts`); anything else in the settings is dropped, and Rust
  knows only its own four names (`quick.rs`). No commands, no paths. A test
  checks that every option can still be set from one of the two places.
* **D-098 · Weather from MET Norway, cities from a list in the app.** Open-Meteo
  is free only for non-commercial use. MET's licence (NLOD 2.0, CC BY 4.0) allows
  selling. Looking a city up sends nothing any more; only the picked city's
  position (2 decimals) goes out. The list adds 1.4 MB to the app.
* **D-099 · A file dragged to the notch opens it, without a hook.** Windows tells
  a window about a drag only when the cursor is over it (OLE drop target: the
  notch's window is one; how the drop is taken: D-100). Nothing tells an app that a drag
  began elsewhere. So `edges.rs` looks, only while a button is held inside a zone
  around the notch, whether the picture Windows draws under a drag is on the
  screen (window class `SysDragImage`), and opens the notch, which then gets the
  real drop. A drag without a picture is known by its
  cursor. Limits: an app run as administrator cannot drop on us (Windows forbids
  it); Windows 11's own tray at the top edge while dragging may cover the
  notch and can only be switched off by the person, in Windows' settings.
* **D-100 · What is dropped on the notch is taken by a window of our own.** The
  notch's page lies in windows of the web view, partly of another process, and
  drops on them never reached us. So while something is dragged near the notch,
  and only then, an invisible window of ours lies over the place the notch opens
  to: one ordinary drop target of Windows (`drops.rs`). It goes 0.2 s after the
  button is let go, so it takes no click, and it reserves no space. It takes
  files; files that exist only inside an app (an attachment, a picture of a web
  page), which get a copy in our own folder with the mark Windows gives
  downloads; pictures; text. It never answers "moved", which would tell the
  other app to delete its own. What Windows does not allow: apps that run as
  administrator cannot drop on us, whatever we do.
* **D-101 · Shut down, restart, sleep, lock and sign out wait five seconds, in
  sight.** The countdown runs only while it can be seen: Cancel, Esc, a notch that
  closes, an error, or a PC that slept in between all call it off. Then the
  ordinary calls of the person's own session, never by force, so an app with
  unsaved work can ask. The real calls are not even in a test build
  (`actions.rs`, `trait Machine`).

## Window animations

* **D-060 · We do not animate other apps' windows.** Genie minimize and round
  left-side caption buttons are only possible by hooking other processes, which is
  what Windhawk does. They therefore live only in the opt-in Advanced module. Native
  Windows animations otherwise stay unchanged.
