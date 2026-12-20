# Feature ideas

Research of December 2026: what other Windows customisation projects and
macOS offer that UI does not have yet, ranked by value against effort. **Ideas
only.** No code, art, icons or text is taken from any project below; nothing
from GPL or AGPL projects is used in any form. Every module made from these
ideas is our own, is **Off by default**, and never touches the Windows
taskbar. Research was done with a web search only (no browser, so no browser
profile was used).

## Ranking

Value: how much it adds for someone who wants a Mac-like desktop (High,
Medium, Low). Effort: Small (a day or less), Medium, Large. Windows: whether
Windows lets an app do it properly (Possible, Partly, Not possible).

| # | Idea | Value | Effort | Windows | Notes | Plan |
|---|---|---|---|---|---|---|
| 1 | **Search launcher** (Spotlight-style): apps, UI settings, Windows settings pages, a calculator | High | Medium | Possible | Start-menu shortcuts and packaged apps are listed by the shell; a global hotkey is allowed (`RegisterHotKey`), but taking Alt+Space hides the window menu shortcut while UI is on, so the key is a choice | **Built** (Search launcher module, Off by default) |
| 2 | **Quick notes** in the right-edge panel | Medium | Small | Possible | Plain text kept in UI's own folder, never sent anywhere | **Built** (Off by default) |
| 3 | **System monitor** in the top bar (CPU, memory, network) | Medium | Small | Possible | Read with documented counters; cheap if sampled once a second only while shown | **Built** (Off by default) |
| 4 | **Shake to find the pointer** | Medium | Small | Partly | Windows will not let an app resize the cursor without changing a system setting; a drawn ring around the pointer does the job and touches nothing | Later |
| 5 | **App grid** (Launchpad-style) | Medium | Medium | Possible | Same app list as the launcher, shown as a full-screen grid | Later |
| 6 | **Clipboard history panel** | Medium | Medium | Partly | Windows keeps the history (Win+V) and lets apps read it only when the user turned it on; we would show it, never store our own copy | Later |
| 7 | **Weather** in the top bar or panel | Medium | Small | Possible | Needs the network and a place: only a city you type, never your location; the free Open-Meteo tier is for non-commercial use and its data needs credit (CC BY 4.0) | Later, opt-in |
| 8 | **Quick Look** (space bar preview of a selected file) | Medium | Large | Partly | Reading Explorer's selection is possible; previews need a viewer per file type; PowerToys Peek already covers it | Later, maybe |
| 9 | **Focus mode** (quiet the dock, top bar and our panels for a while) | Medium | Medium | Partly | Windows has no public way for an app to start its own Focus session or Do not disturb, so this would quiet only UI itself | Later |
| 10 | **Stage Manager** (recent apps strip at the side) | Medium | Large | Partly | Moving other apps' windows is possible but fragile; must never resize windows without being asked | Research |
| 11 | **Window layouts / tiling** | Low for UI | Large | Partly | Windows has Snap layouts, and PowerToys FancyZones exists; we would add little | Not planned |
| 12 | **Live wallpapers** | Low | Large | Possible | Costly in battery and GPU; against our idle-CPU target | Not planned |
| 13 | **Interface sounds** (soft clicks for the dock and panels) | Low | Small | Possible | Off by default; our own sounds only | Later, maybe |
| 14 | **AirDrop, Handoff, Universal Control** | High | Large | Not possible | Need Apple devices and services | No |

## Mac features we still lack

Spotlight (idea 1), Launchpad (5), Quick Look (8), Stage Manager (10),
Focus (9), notification widgets beyond the right-edge panel, and the
Continuity features (14, not possible). Mission Control is covered by our
Window overview and Desktop strip modules; Hot Corners are built.

## Credits: projects and pages that inspired the ideas

Named for the ideas they showed are wanted and possible on Windows. Licences
are as published by each project (checked by search, December 2026); none of
their code is used.

* [PowerToys](https://github.com/microsoft/PowerToys) (MIT): Command Palette and PowerToys Run (launcher), FancyZones (layouts), Peek (Quick Look-like preview).
* [Flow Launcher](https://github.com/Flow-Launcher/Flow.Launcher) (MIT): keyboard launcher with plugins.
* [Seelen UI](https://github.com/eythaann/Seelen-UI) (AGPL-3.0, so ideas only): dock, top bar, launcher and tiling in one shell.
* [GlazeWM](https://github.com/glzr-io/glazewm) (GPL-3.0, ideas only) and [komorebi](https://github.com/LGUG2Z/komorebi) (source-available, no work use without a licence): tiling window managers.
* [Ditto](https://github.com/sabrogden/Ditto) (GPL-3.0, ideas only) and CopyQ: clipboard history.
* [TrafficMonitor](https://github.com/zhongyang219/TrafficMonitor) (its own licence): network, CPU and memory at a glance.
* [Rainmeter](https://www.rainmeter.net/) (GPL, ideas only): desktop widgets and system monitors.
* [Lively Wallpaper](https://github.com/rocksdanister/lively) (GPL-3.0, ideas only): live wallpapers.
* [Open-Meteo](https://open-meteo.com/) (data CC BY 4.0; free API non-commercial): a weather source that needs no key.
* Articles: [Windows Central, best apps to customise Windows 11](https://www.windowscentral.com/best-apps-change-look-windows-11), [BGR, macOS features missing on Windows 11](https://bgr.com/2184679/macos-features-missing-windows-11/), [AlternativeTo, best features of macOS in Windows](https://alternativeto.net/lists/161/best-features-of-macos-in-windows), [Whim's comparison of Windows window managers](https://dalyisaac.github.io/Whim/intro/comparison.html).
