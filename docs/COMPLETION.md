# Completion

An honest audit of every module and foundation, 2026-12-22 (the change since
2026-12-21 in brackets). "Done" means built, tested, smooth, polished **and**
documented; a thing that only works is not done.

Points: built 40, tested 20, smooth and measured 15, polished 15, documented 10.
"Tested" and "smooth" stay low for everything that has never run for real next to
a hidden taskbar: those tests wait for the owner (they are marked *real test*).
A picture or a unit test is not a live run: files dropped on the notch were called
done on 21 December from pictures, and the first live run showed that they never
arrive.

## Modules

| Module | Built /40 | Tested /20 | Smooth /15 | Polished /15 | Documented /10 | Total | What is missing |
|---|---|---|---|---|---|---|---|
| Notch | 36 | 16 | 11 | 13 | 9 | **85 %** (-3) | **Dropping a file on it does not arrive (found live, 22 Dec)**; five types, live look at three; eyes' processor use with music; one real weather answer |
| Settings and first run | 38 | 17 | 13 | 13 | 9 | **90 %** (+3) | What's new, strings ready for translation, screen-reader pass |
| Search launcher | 30 | 16 | 11 | 10 | 9 | **76 %** | Files, light picture check |
| Hot Corners | 38 | 15 | 8 | 12 | 9 | **82 %** | Measured idle cost |
| Dock | 36 | 13 | 6 | 12 | 9 | **76 %** (+7) | *Real test*; new styles live; jump lists; folders |
| Browser profile menu | 34 | 12 | 8 | 11 | 8 | **73 %** | *Real test* |
| Top Bar, Clock | 34 | 11 | 6 | 12 | 9 | **72 %** (+2) | *Real test*; idle cost |
| Control Centre | 35 | 15 | 7 | 12 | 8 | **77 %** (+5) | *Real test*; a laptop's own panel; a real change of sound device |
| Right-edge panel, Quick notes | 32 | 12 | 6 | 10 | 8 | **68 %** | *Real test*; other apps' notifications here too |
| Desktop strip, grab, overview | 32 | 11 | 7 | 10 | 8 | **68 %** | *Real test* on a PC in use |
| Screen saver | 31 | 12 | 9 | 11 | 8 | **71 %** (+4) | Live look with a moving background on several screens |
| System monitor | 32 | 14 | 8 | 10 | 8 | **72 %** | *Real test* |
| Live wallpaper | 36 | 14 | 14 | 13 | 9 | **86 %** | On the owner's PC: several screens, sleep, a real Explorer restart, the lock screen still |
| Keyboard shortcuts page | 0 | 0 | 0 | 0 | 1 | **1 %** | All of it |
| Voice control | 0 | 0 | 0 | 0 | 2 | **2 %** | All of it |
| Custom icons, custom cursor | 0 | 0 | 0 | 0 | 2 | **2 %** | All of it, last by the owner's wish |

## Foundations

| Part | State | What is missing |
|---|---|---|
| Safety: Off restores everything, watchdog, recovery | **94 %** (+2) | One long real test. New: a frozen app is noticed and ended (live, twice) |
| Updates | **40 %** | Only a check today: signing, download, install, roll back |
| Microsoft Store flavour | **75 %** (+75) | Name and identity from Partner Center, pictures, an install on a clean PC, the certification kit. Taskbar replacement and the mouse hook are out of it |
| Icons and vectors | **85 %** (+25) | Vector logo |
| Licences and notices | **90 %** (+5) | The logo's rights, the name search (owner) |
| Accessibility | **75 %** | All pages by keyboard, checked by a test (names and contrast are) |
| Performance gates | **40 %** (+5) | Measured by hand; dock and top bar never; only the build folder's size is watched |
| Release | **25 %** (+10) | The weather contact (blocks every release), signing, an installer run by anyone but us |

**Overall: about 62 %** of everything planned, counting the parts not begun. What
exists averages about 77 %.

## Punch list, most valuable first

1. The notch takes a dropped file (found 22 Dec), with the live test that proves it.
2. Live look at what was only seen in pictures: three notch types, three dock
   styles, both quick settings, brightness (`styles-live.ps1`, `file-drag.ps1`).
3. ~~Contrast and names of every control, by a test that fails the build.~~ Done: `scripts/test/pages.mjs`.
4. Signed updates for the direct flavour.
5. ~~Keyboard shortcuts page.~~ Done: Settings > General > Keyboard shortcuts.
6. The real taskbar test, with the owner's yes. Unlocks about 8 % on six modules.
7. What's new, diagnostics export, strings ready for translation.
8. Jump lists and folders in the dock.
9. Voice control.
10. Vector logo; the logo's rights and the name search (owner).
