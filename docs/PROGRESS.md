# Progress

Where work stands, so it can resume after a pause ("continue").

## Current round

1. **Top bar hides with the dock.** Done (this PR). Nothing reserves space (D-022);
   both bars slide away when a window touches them and come out from the screen edges;
   resting longer at the top centre drops the desktops strip; delays in Settings >
   Top Bar > "Showing and hiding".
   * Tested: top edge (0.4 s and a 1 s setting), top centre strip with native glass,
     bottom edge brings out dock and top bar together, both hide after the cursor
     leaves, an open popup keeps the bar out, full-screen apps still hide the bars,
     work area is the full screen. Motion: bar show/hide and strip drop at 60 fps,
     0 frames over 25 ms.
   * Not tested on this PC: clicking a desktop in the strip (it would switch the
     user's desktop: ask first); the empty-desktop case (needs no window over the bars).
   * Island mode has no view yet: the bar and the strip are off in that mode.
2. **Chrome/Brave profiles in the dock popup.** Done. `profiles.rs` reads only each
   window's shell properties (what the browser tells the taskbar: profile folder,
   "Name - Chrome", the profile picture's .ico); no browser file is opened except that
   picture. The popup shows one card per profile (picture, name, window count) with its
   windows inside, each with the picture beside the title.
   * Tested: real Chrome (7 windows, 7 profiles, 7 pictures) and Brave (1/1/1) by
     counts only; the layout with made-up profiles via the debug-only `--dev-popup` hook.
3. **Top bar extras.** Done. The four-circles icon (t = 46.9 s) opens a Controls panel:
   recreated with real Windows actions (spec §3.2). From the macOS 27.3 research: the
   privacy indicator (apps using microphone, camera, location). Settings > Top Bar lists
   both items.
   * Tested: icon in the bar, panel layout, On-screen keyboard opens (closed again),
     Screenshot shortcut opens the snipping overlay (cancelled). Name parsing unit-tested.
   * Not tested: the live privacy indicator (it would mean turning on the user's
     microphone or camera: ask first); Now Playing was not looked at (it can show a
     browser tab's title).
4. **Glass and Settings.** Done (first pass). Dock glass is a slab: bright inner rim
   (strongest at the top), sheen across the top, faint caustic along the bottom.
   Settings > Dock: Glass (Ultraclear-Tinted), Frost, Edge light, Reflection. Settings
   window: Windows' acrylic (real DWM blur) under the dock's tint (at least 62 %) and
   the same edge light; radii unified to 12 (cards, sidebar), 8 (fields).
   * Found: the dock's host-backdrop blur is weak (text behind stays almost readable).
     To fix in the next round's dock item.
5. Any screen: superseded by the next round's quality item (sharp up to 8K).
6. Superseded by the next round.

## Next round (from the user, 17 Dec)

0. Research macOS 27.3 Control Center, Dock, Liquid Glass (values into DESIGN_SPEC).
1. Four-circles panel: floating glass circles/tiles (Wi-Fi, Bluetooth, sound,
   brightness, now playing, more), no panel box, soft blur fading out with no edge;
   Glass/Normal style switch; plus circle to add; remove and rearrange.
2. Network, sound, notifications popups: same blurred background and glass icons.
3. Dock: real blur, reflections, bright edges, soft shadow; same visual size for all
   icons; icon size slider and per-app size; glass trash (empty/full), click opens the
   Recycle Bin only, never empties it.
4. Desktop strip: no app logos; preview of the current app window over that desktop's
   wallpaper (in memory only); empty desktop shows only the wallpaper.
5. Settings redesign: correct curves, glass sidebar and cards, more icons, settings
   for all of the above.
6. Quality: sharp up to 8K, smooth at the refresh rate; screenshot every screen,
   compare with research, fix; say what Windows cannot do.

Still owed from the previous round: the mouse-button drag gesture to switch desktops
(default middle button; left = empty desktop only, right, side button, off; Off removes
the hook; normal clicks unchanged), and the quality pass at 100-200 % scaling.

## Testing notes

* The user is active on this PC: test scripts wait for 3 s of no input, hold the cursor
  only during the test, restore it, and click only when the window under the cursor is
  UI System's own (root window owner check).
* Never switch, create, close or rearrange the user's virtual desktops in tests.
* Config changes for tests go through the debug-only `--dev-config-patch` and are
  reverted afterwards. Layout checks that would show the user's own data (browser
  profiles, window titles) use made-up data through the debug-only `--dev-popup`.
* PowerShell variable names ignore case: never use `$y` and `$Y` in the same script.
