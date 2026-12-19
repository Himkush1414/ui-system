# UI System roadmap: Mac features we do not have yet

Queued item H (17 Dec). A list only: nothing here is being built from this page.
Ordered by how useful each would be day to day. "Possible" means it can be done
safely with Windows' public APIs and the project's rules (never change the user's
Windows settings without a restore, never touch other apps' files or windows in
ways they did not ask for). Items already queued in PROGRESS.md are marked so.

| # | Mac feature | Windows | How, or why not |
|---|---|---|---|
| 1 | Hot corners (screen corners start an action) | possible | queued E: the edge watcher already keeps corners free; actions: Start, lock, sleep (with a cancel), overview, show desktop, notifications, any app |
| 2 | Mission Control: overview of this desktop's windows | possible | queued F: DWM thumbnails of each window (live, read-only); click to bring forward. No moving or resizing other apps' windows |
| 3 | Screen saver with a large clock | possible | queued G: our own full-screen view on every monitor; leaving it with "Require password" uses the real Windows lock (never our own password box); never blocks auto-lock or sleep |
| 4 | Spotlight (search apps, files, settings) | partly | apps and Start menu shortcuts: yes (our own index of shortcuts); files: Windows Search's index through its public API; web results: no |
| 5 | Recent and suggested apps in the Dock | possible | Windows' own recent list (jump lists / UserAssist are private data: only with the user's say-so, shown locally, never stored) |
| 6 | Stacks (a folder in the Dock that fans out) | possible | a dock item for a folder (Downloads, Documents) that lists its newest files in a popup; opening only, never moving files |
| 7 | Launchpad / Apps grid | possible | a full-screen grid of Start menu shortcuts, with search |
| 8 | Quick Look (space bar preview) | partly | only for files selected in File Explorer through its public shell interfaces; previews from Windows' own preview handlers |
| 9 | Desktop widgets (clock, weather, calendar) | possible | our own small glass views on the desktop layer; weather needs a network source the user chooses |
| 10 | Dynamic wallpaper (changes with the time of day) | partly | would change the Windows wallpaper: only if the user turns it on, with the original saved and restored |
| 11 | Window snapping like Stage Manager | not possible safely | grouping and staging other apps' windows means moving them; Windows Snap Layouts already cover snapping |
| 12 | Traffic-light buttons and rounded corners on every window | not possible | other apps draw their own title bars; changing them needs code injection (not done) |
| 13 | Minimize "genie" effect | not possible | Windows draws minimize animations for other apps' windows |
| 14 | Creating and moving windows between desktops from the overview | not possible | no public Windows API for other apps' windows, and the user's rule forbids rearranging desktops |
| 15 | Notification cards in our Notification Centre | not possible | Windows lets only packaged apps read notifications (UserNotificationListener) |
| 16 | Trackpad gestures (three-finger swipes) | not possible | Windows owns them (Settings > Bluetooth & devices > Touchpad) |
| 17 | System-wide font and icons (SF Pro, SF Symbols) | not allowed | Apple's fonts and symbols may not be copied (user's rule): our own icons and Inter |

Already done (for reference): Dock with magnification, launch bounce, browser
profile menus and Trash; top bar with the app menu, status icons, Control
Centre-style Controls and a Notification Centre edge panel; desktops strip;
Light/Dark/Auto and accessibility switches; Settings.
