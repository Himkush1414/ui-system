# Notch and dock: what the reference shows, and what we build

Source: the owner's reference recording (133.1 s, 30 fps, 1900 x 944, not in
this repository). It has no sound (digital silence, -91 dB), so there was
nothing to transcribe. It shows the public page of an open source project
(docs/THIRD_PARTY.md), whose film and pictures are the sharper source for the
same frames; both were measured. Sizes are in px at 100 % scaling. Where the
recording and that project's code differ, the recording wins.

## 1. The notch in the recording

### 1.1 Shape

| State | Size | Corners |
|---|---|---|
| Closed, attached | body 148 x 30, shoulders 12 each side (172 wide) | bottom 17; the shoulders are quarter circles, hollow side out |
| Closed, with a song | about 150 wider | same |
| Thin line (over a maximized window) | 120 x 6 | 3 |
| Small message, one value (volume) | 230 x 38 | 17 |
| Small message, two lines | 380 x 60 | 22 |
| Open | 560 x 260 (never under 520 wide) | bottom 28 |
| Floating pill | the same sizes, 8 below the screen edge | all corners round |

### 1.2 Look

* Dark see-through glass over a blur of what is behind, slightly tinted, with a
  soft shadow. No border line; the shape reads from its shadow.
* Closed: the time in bold white, then weekday and date dimmed.
* Open: a row of icons on top. The current one is white with a small dot under
  it, the others are dim. Cards on the glass are `rgba(255,255,255,.08)`,
  radius 14.
* One accent colour (cyan in the recording) for today, progress, links and
  switches that are on.

### 1.3 Controls

* **Switch:** a pill; on = filled with the accent, dark knob on the right; off
  = translucent grey, knob on the left.
* **Quick control tile:** on = the whole tile filled with the accent and dark
  text, off = translucent; a chevron at its right end opens the details.
* **Slider:** a thin line, the filled part in the accent, a round white knob.
* **Song progress:** a gentle wave up to the handle, a straight line after it.
* Lists show a cross (remove) and a bell (mute) at the right of a row.

### 1.4 Motion (frame by frame, 40 ms per frame)

| Moment | Measured |
|---|---|
| Cursor rests on the closed notch before it opens | 250 ms |
| Opening, most of the movement | 160-200 ms |
| Opening, overshoot | about 1 % at 240 ms, settled by 400 ms |
| Clock fades out while opening | first 80 ms |
| Contents fade in | from 120 ms to 280 ms |
| Changing tab | old contents go at once, new ones fade in over 120-160 ms; the shape does not move |
| Closing | 120-160 ms, no overshoot; contents fade while the shape shrinks, then the clock returns |

The contents never scale. They are laid out at their final size and the growing
shape uncovers them. That is a spring with damping 0.82 and 22.9 rad/s for
opening (peak at `pi / (w * sqrt(1 - z^2))` = 240 ms) and a critically damped
one at 30 rad/s for closing.

### 1.5 Pages in the recording

Music, search, web links, calendar with reminders, notes, widgets (weather,
drives, timer), wallpapers, tools (screenshot, convert), file shelf, task
manager, screen time, clipboard, notifications, quick controls. Small messages
appear for volume, brightness and Caps Lock.

## 2. The dock in the recording

* A dark glass bar along the bottom, floating or attached to the edge; it can
  also sit at the top, left or right.
* From the left: start sign, search, the apps, a separator, tray arrow,
  microphone, battery with its percentage, the time over the date.
* App icons about 32 px. The app in front has a lighter tile behind it and a
  short accent line under it; other running apps a small grey dash; new
  messages a red number.
* Only the icon under the cursor grows, to about 1.2, with its neighbours a
  little. No wave along the whole dock.
* It slides out of the edge over about 200 ms.

Variants to offer (docs/FEATURES.md, Dock styles): the full Mac dock we have, a
slim flat one, this glass bar, and a compact one.

## 3. What we build

One module, **Notch**, Off by default, drawn in its own small window on each
monitor. Two shapes with the same behaviour:

* **Attached:** hangs from the screen edge; hollow curves flow into the edge.
* **Floating:** a pill 8 px below the edge.

### 3.1 States

| State | When | Shows |
|---|---|---|
| Hidden | idle behaviour says so, or a full-screen app is open | nothing; every click goes through |
| Closed | at rest | only the time (options: a small song sign, the two eyes) |
| Message | something of ours happened | one line for 4 s: a new song, a timer that ended, battery low, a notification |
| Open | the cursor rested on it, or a click | the pages |

### 3.2 Idle behaviour

| Choice | Meaning |
|---|---|
| Smart (default) | on the empty desktop; hides when a window reaches it; rest at the top centre to bring it back |
| Always visible | over windows too. Settings warns that it covers the middle of title bars and browser tabs |
| Now and then | hidden, comes out for 6 s with something new and every quarter of an hour |
| Until hover | hidden until the cursor rests at the top centre |

Reveal zone: 8 physical px deep at the top centre, as wide as the closed notch,
after 400 ms, with no mouse button held, so dragging a window to the top edge
never opens it.

### 3.3 Clicks

The window's region is the shape itself, so nothing outside the shape is ever
blocked, also while it is open. The soft shadow outside the shape is drawn in a
separate window that ignores the mouse. The notch never takes the focus.

### 3.4 Pages

Now (song, clock), Controls (volume, brightness, mute, battery, real
switches), Desktops, Timers, Alerts. Each can be left out in Settings. The song
is there only while something has a media session.

### 3.5 Better than the reference

* The outline is one curve (glass, edge light and shadow all follow it), so
  there is no seam between the shoulders and the body while it moves.
* The bottom corners are continuous curves, not circle quarters.
* A movement that is interrupted goes on from where it is with its speed.
* The reduced motion, contrast and transparency settings are followed.
* It works with the Windows taskbar untouched and without administrator rights.

## 4. Coverage: everything in the recording

The recording was studied again on 2026-12-21: all 3993 frames as sheets, and
every one of its 134 still moments one by one. Each thing it shows, and where
ours stands. *Improved* means it is there and does more.

| In the recording | Ours |
|---|---|
| **Shape**: hanging from the edge with hollow shoulders | improved: whole pixels at every scaling, no seam, own sizes for each style and state |
| **Closed**: bold time, dimmed date (`6:44 PM  Mon 7 Dec`) | improved: 12/24 h, seconds, five date formats, a face with moods |
| **Opening and closing springs** | done (measured, tested) |
| **Row of 14 tabs**, dim, the active one white with a dot | improved: 15 pages, chosen and ordered in Settings, filled active icons, wheel and touchpad |
| Music: art, app badge, title, artist in the art's colour | done |
| Music: previous, pause, next, volume | improved: shuffle and repeat where the player has them |
| Music: wavy line, taper before a pill handle, flat when paused | done: 17 px waves, measured against the recording,, drawn every frame from the player's clock; click or drag to seek |
| Music: two lyric lines | not planned: an online service would learn every song played (D-086) |
| Search: field, recent files, clear | improved: apps, settings and sums too, nothing online |
| AI: grid of web services | done as your own web links in Quick launch; no brands of others |
| Calendar: day, week number, month grid, dots, reminders in plain words | done; reminders also come as a message |
| Notes: list, editor, saved sign, delete | done, asks before deleting |
| Widgets: weather, drives, timer presets | done, spread over Weather, System and Timers |
| Wallpapers: online picture categories, daily | not planned: changes a Windows setting and fetches pictures (D-086) |
| Tools: screenshot area or screen, converter | done with 12 tools; no file converter |
| File shelf: drop, drag all, copy or move | done; also takes attachments, pictures and text; files stay where they are (D-100) |
| Task manager: graphs, app list, end task | done, without ending tasks (D-086) |
| Screen time | done, off until switched on |
| Clipboard: cards, filters, search, pause, pin, delete | improved: own snippets, drag into any app, private copies left out |
| Notifications: list by app, clear, mute | done; mute opens Windows' page |
| Quick controls: volume, brightness, battery, Wi-Fi, Bluetooth | done |
| Quick controls: airplane, energy saver, captions, accessibility | opens the Windows page: no public way to switch them (D-087) |
| Notification banner sequence | done: icon, message, icon, closed; waits while the cursor is on it |
| Setup window: switches, accent colour, live choice | improved: gradients, moving backgrounds, live preview |

## 5. Other sources

* Apple's Live Activities guidance: the open view is an enlarged version of the
  closed one, so nothing jumps; closed contents fit a 28 pt circle.
  https://developer.apple.com/design/human-interface-guidelines/live-activities
* Animate with springs (WWDC23, session 10158): keep the speed when a movement
  is interrupted. https://developer.apple.com/videos/play/wwdc2023/10158/
