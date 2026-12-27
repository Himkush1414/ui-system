# Features

<!-- Made by scripts/docs/features.mjs from app/src/lib/modules.ts. Edit there, then run it. -->

Every feature of Dream UI is a module with its own On/Off switch, a quick style
choice on its Home card, and its full options on its Settings page. Any
combination works. Only the Dock, and only with its own **Replace the
Windows taskbar** option, ever hides the Windows taskbar; with the Dock off
the taskbar is never touched. Turning a module off removes everything it
made (windows, hooks, watchers), and turning Dream UI off puts Windows back
exactly as it was.

| Module | Category | Status | Touches the taskbar |
|---|---|---|---|
| Dock | Dock | Built | Only with its option |
| Browser profile menu | Dock | Built | Never |
| Notch | Top Bar | Off by default | Never |
| Status wings | Top Bar | Built | Never |
| Clock and Time | Time and Clock | Built | Never |
| Screen saver | Time and Clock | Built | Never |
| Top Bar | Top Bar | Built | Never |
| Control Centre | Panels | Built | Never |
| Side panel | Panels | Built | Never |
| Right-edge panel | Panels | Built | Never |
| Hot Corners | Hot Corners and Gestures | Built | Never |
| Grab to switch desktops | Hot Corners and Gestures | Built | Never |
| Window overview | Windows and Desktops | Built | Never |
| Desktop strip | Windows and Desktops | Built | Never |
| Search launcher | Extras | Off by default | Never |
| App grid | Extras | Built | Never |
| Quick notes | Panels | Built | Never |
| System monitor | Top Bar | Built | Never |
| Live wallpaper | Look and Glass | Off by default | Never |
| Custom icons | Look and Glass | Coming later | Never |
| Custom cursor | Look and Glass | Coming later | Never |

## Presets

One click on Home (or in the first-run setup) sets every module; **Undo** puts the previous set back.

* **Full Mac:** Dock in place of the taskbar, top bar, Control Centre, hot corners and every panel. Modules on: Dock, Browser profile menu, Clock and Time, Screen saver, Top Bar, Control Centre, Right-edge panel, Hot Corners, Window overview, Desktop strip.
* **Mac top bar only:** The top bar with its clock, Control Centre and desktop strip. Your Windows taskbar stays. Modules on: Clock and Time, Top Bar, Control Centre, Desktop strip.
* **Mac dock only:** The dock in place of the taskbar, with the browser profile menu. No top bar. Modules on: Dock, Browser profile menu.
* **Windows plus extras:** Your Windows taskbar untouched, plus hot corners, window overview, screen saver and the right-edge panel. Modules on: Screen saver, Right-edge panel, Hot Corners, Window overview.
* **Minimal:** Just a quiet top bar with the clock. Nothing else changes. Modules on: Clock and Time, Top Bar.
* **Custom:** any other combination, chosen one by one.

## Dock

### Dock

Your apps in a glass dock with magnification, running dots and the Recycle Bin.

* **Status:** Built.
* **Touches the Windows taskbar:** Only with its own option, **Replace the Windows taskbar** (off for new installs).
* **Quick style on its card (Position):** Bottom, Left, Right.
* **Options:**
  * Style: glass, shelf, attached to the edge, full width, tiles, a line, or icons only
  * Position: bottom, left or right
  * Icon size, magnification on or off, its strength and reach
  * Auto-hide, and how soon it comes back
  * A dot or a line under open apps, separator, Recycle Bin and the app's own icon
  * Glass: blur, frost, edge light, reflection, shadow, corner curve and spacing
  * Bounce on open, per-app icon sizes, drag to reorder or remove
  * Replace the Windows taskbar: off for new installs, and only while the Dock is on

### Browser profile menu

Click a browser in the dock to pick a profile's window.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Shows inside:** Dock (it waits while that is off).
* **Options:**
  * On or off: with it off, clicking a browser just opens or switches to it

## Time and Clock

### Clock and Time

Day, date and time in the top bar; world clocks in the Notification Centre.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Shows inside:** Top Bar (it waits while that is off).
* **Quick style on its card (Shows):** Day, date, time, Day and time, Time only, With seconds.
* **Options:**
  * Day of the week, date and seconds

### Screen saver

A large clock over your wallpaper, from a hot corner; ends with Windows' own lock.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Shows inside:** Hot Corners (it waits while that is off).
* **Quick style on its card (Ends with):** Windows' lock, Just the clock.
* **Options:**
  * Ends with Windows' own lock, or just the clock
  * Started from a hot corner of your choice

## Top Bar

### Notch

A small clock at the top centre that opens into 15 pages: music, search, calendar, clipboard, notes, timers and more.

* **Status:** Off by default.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Shape):** Attached, Floating, Side rail, Deck, Bead, Mac Notch, Full Notch, Drop, Prism.
* **Options:**
  * Attached to the screen edge or a floating pill
  * Hides from windows, always there, now and then, or only when called
  * Width and height of each shape, closed and open, with presets and a live preview
  * Time and date: 12 or 24 h, date format, seconds
  * Eyes in six designs that blink, glance around, wave, follow the cursor, and nod in headphones while music plays
  * Colours for closed and open, gradients, glass or solid, and moving backgrounds
  * Which of its 15 pages it has, and their order
  * Clipboard history with drag and drop: off until switched on, in memory only unless you choose otherwise
  * Weather and screen time: off until switched on
  * Messages for songs, timers, reminders and battery; notifications of your apps (off until you allow it; never stored), or the app's name only

### Status wings

Two slim glass pills beside the notch: microphone, sound, battery, network and more, each one a click away.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Shown):** With the notch, Always, At the top edge.
* **Options:**
  * Works beside every type of notch, and without one
  * Eight signs to choose from: microphone, sound, battery, network, Bluetooth, song, time and controls
  * Which side each sign is on
  * Goes with the notch, always there, or only at the top edge
  * Size, and the gap to the notch

### Top Bar

The active app, status icons and menus across the top.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Shape):** Full width, Left.
* **Options:**
  * Shape: full width, left or right
  * Height, text size, app name, text shadow, background
  * Status icons, their order, and the app's own icon
  * Reveal and hide delays

### System monitor

Processor and memory use in the top bar; click for Task Manager.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Shows inside:** Top Bar (it waits while that is off).
* **Quick style on its card (Shows):** Processor and memory, Processor, Memory.
* **Options:**
  * Show processor and memory, or one of them
  * Read every 2 s, only while it is on

## Panels

### Control Centre

Floating controls: Wi-Fi, Bluetooth, sound, brightness, media and more.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Shows inside:** Top Bar (it waits while that is off).
* **Quick style on its card (Look):** Glass, Plain.
* **Options:**
  * Glass or plain look
  * Which controls show, and their order
  * Drop-down size, gap, blur, transparency, edge, reflections, corner curve and shadow

### Side panel

A small dot in the middle of the left or right screen edge that opens a panel: sound, light, quick actions and your own app shortcuts.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Edge):** Left, Right.
* **Options:**
  * Left or right edge, and how wide
  * Always there, or only when the pointer rests at the edge
  * Up to eight quick actions
  * App shortcuts of your own
  * Takes no room on the screen; everything around it lets clicks through

### Right-edge panel

Rest at the right edge: notifications, calendar, world clocks, Now Playing.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Opens after):** A moment, Normal, A rest.
* **Options:**
  * Wait before it opens

### Quick notes

A plain-text note in the right-edge panel, saved as you type, kept only on this PC.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Shows inside:** Right-edge panel (it waits while that is off).
* **Options:**
  * Saved to this app's own folder as you type; never sent anywhere; the uninstaller keeps it

## Hot Corners and Gestures

### Hot Corners

Rest the pointer in a screen corner to start an action.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Wait):** Quick, Normal, Careful.
* **Options:**
  * An action per corner: screen saver, Start, lock, sleep (asks first), show desktop, window overview, Task View, notifications, controls or the desktop strip
  * Wait before a corner acts

### Grab to switch desktops

Hold the empty desktop, then drag left or right to switch desktops.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Hold for):** Short, Normal, Long.
* **Options:**
  * Hold time before the hand appears
  * Off until you switch it on: it has to see mouse clicks before the desktop does (a mouse hook), which some virus scanners do not like
  * While it is on, it looks at mouse buttons over the empty desktop and at nothing else; it never sees the keyboard and records nothing
  * Off: the hook is gone

## Windows and Desktops

### Window overview

Live pictures of this desktop's windows, from a hot corner.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Shows inside:** Hot Corners (it waits while that is off).
* **Options:**
  * Started from a hot corner of your choice

### Desktop strip

Rest at the top centre: your desktops with their wallpapers drop down.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Shows inside:** Top Bar (it waits while that is off).
* **Quick style on its card (Opens after):** A moment, Normal, A rest.
* **Options:**
  * Wait at the top centre before it drops down

## Look and Glass

### Live wallpaper

A moving background behind your desktop icons: five of our own, or your own video.

* **Status:** Off by default.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Background):** Aurora, Silk, Dunes, Drift, Mist.
* **Options:**
  * Five moving backgrounds of our own, in your colours
  * Your own videos: a copy is kept, the original is only read
  * On the desktop, in the screen saver, or a still picture on the lock screen
  * Rests while windows cover it, on battery and while the screen is off
  * Smoothness, detail and speed; all displays or the main one

### Custom icons

Your own picture for any app in the dock (never changes the app). Coming later.

* **Status:** Coming later.
* **Touches the Windows taskbar:** Never.
* **Options:**
  * Coming later

### Custom cursor

An optional cursor that Off restores. Coming later.

* **Status:** Coming later.
* **Touches the Windows taskbar:** Never.
* **Options:**
  * Coming later

## Extras

### Search launcher

A Spotlight-style search: apps, this app's settings, Windows settings and sums, from a hotkey.

* **Status:** Off by default.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Hotkey):** Alt+Space, Ctrl+Space, Ctrl+Alt+Space, Ctrl+Shift+Space.
* **Options:**
  * Hotkey: Alt+Space (then Windows' window menu is on Alt+Space only while this module is on), Ctrl+Space, Ctrl+Alt+Space or Ctrl+Shift+Space
  * Finds apps from Start, this app's own settings, Windows Settings pages, and works out sums
  * Up and Down to choose, Enter to open, Esc to close; a sum's Enter copies the answer

### App grid

Every app of your Start menu on pages of large icons, in a box or over the whole screen.

* **Status:** Built.
* **Touches the Windows taskbar:** Never.
* **Quick style on its card (Layout):** In a box, Whole screen.
* **Options:**
  * Opens from the dock's nine dots, the top bar's Windows sign, a hot corner or a shortcut you choose
  * In a box or over the whole screen, and how large the icons are
  * Swipe, scroll or use the arrow keys between pages; type to search
  * The Windows key, the Start button and the Start menu stay as they are

