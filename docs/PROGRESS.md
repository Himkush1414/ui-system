# Progress

Where work stands, so it can resume after a pause ("continue").

## At work on 2026-12-27 (order: `reference/work-orders/24-today-27-dec.md`, local)

* Part 1, drag to reorder: DONE in code and in page tests (`reorder-*`: all nine styles, both sides, 150 %, a finger,
  24 quick drags, Esc, a lost pointer). OWED: the live check with Notepad, when Dream UI is Off. Merged as #265.
* Dropping a file or an app onto the dock to pin it: #266 (`pin-*`, `drops.rs`). OWED: `dock-drag.ps1`, live, with
  Notepad, and one real drop from Explorer.
* Found by the full check: a change of dock style let the icons slide for a moment; all is in place at once now.
* Part 2, an installer of our own and what scanners look at: #267. `scripts/dev/installer.sh` makes
  `DreamUI-<version>-setup.exe` (NSIS, per person, not compressed, with an entry in Installed apps); `release.sh` makes it
  and its SHA-256 with the zip. `fresh-install.ps1 -Setup` PASS: first install, update
  over old settings, update while the app runs, remove; the owner's own files the same before and after. Defender, custom
  scan of `release-out` and `target\release` (definitions of 27 Dec): nothing found.
  Nothing is published. The README's install part is #269: OPEN, only the owner says when it is merged.
* Found on the way and corrected: an exported UI profile carried the apps in the dock's folder.
* Page tests: up to three at a time while there is memory (the owner's limit today is 3 browsers). In the run of #266
  the PC went down to 0.5 GB free, other projects beside it: a second and a third need 1.5 GB more each now, and under
  2 GB the youngest is ended and runs again later.
* REINSTALLED twice after the owner had switched Dream UI Off: at noon with #267, at 13:49 with #268, so all of today is in
  the installed app. All 14 settings files the same before and after, both times; Defender: nothing found in either build.
  Installer 13.1 MB (not compressed on purpose), zip 6.1 MB (5.8 MB before today). OWED: memory at rest after.
* Part 4, A to D and one of G: #268. A: nine docks, one per row, photographs (`scripts/readme/dock-pictures.sh`).
  B: the box was what a window cut to the pills leaves of their shadow. C: the same fault as #262, now checked at
  100 to 200 % (`centre-*`). D: two different "Off"; two more dead switches on that page; the bar is always below the
  notch and the wings (`shell.rs`), and signs that have no room beside it go to the left. G: panels measured their
  glass while they slid in.
* OWED, live, when the PC rests and Dream UI is Off: `dock-drag.ps1`, the wings on the screen, E (late frames), F (a file
  into the notch; the owner empties the shelf first). A debug build of #268 for it: `target\live`.
* Before (build of #262): zip 5.6 MB, program 11.1 MB; at rest, On, 11 processes, 102 MB of memory of their own.

## START HERE: 2026-12-28

**Paused on 28 December, about 14:10, for want of memory** (the other project's own checks, twice critically low; our full check was
ended by that). Everything on `main` is merged and checked; Windows normal, Dream UI Off. Next, in this order:

1. #277, OPEN, not merged (branch `change/drop-words-20261228083629`): the words of a drop, the new `dock-drag.ps1`, page tests that
   give way earlier, an emptied shelf in `file-drag.ps1`. Passed on it: types, small tests, clippy, the drag tests in Rust. OWED: the
   full check, and first one live run: `dock-drag.ps1 -Styles window,glass -Explorer -Bin target\live` (the build there has the
   words; look at `.tmp/dock-drag/explorer-over.png` for "Pin to the dock"). Then main merged in and `RESUME_PR=277 scripts/dev/ship.sh`.
2. Memory at rest with Dream UI On (only looked at).
3. The next install brings the words of #277; the installed build has everything else but #276, which nobody can see.
4. The queue: reordering is done on every dock; #269 waits for the owner; then G, and what is on hold stays so.

INSTALLED on 28 December, 11:22, while Off: the build of #274 (with #271, #272 and the bar's fit beside the notch). All 15 settings
files the same before and after; both programs are the build; Defender (definitions of 28 Dec): nothing found. Installer 13.1 MB,
zip 6.1 MB. A debug build of the same for the live tests is in `target\live`.

* #272 was merged before its full check had run to the end (`ship.sh` took the merged notes for the whole change; corrected in
  #274). The check on the same files, right after: all passed but `bar-notch-1280`, a fault of the top bar older than #271
  (BUGS.md), corrected in #274, whose full check passed in every part (27 minutes).
* In both runs the PC went under 1 GB free for moments, in the first with one browser of ours open: the rest was other programs.
* ON THE REAL SCREEN, 28 December, the build of #274, Windows normal after each:
  * `dock-drag.ps1`, written anew (in #277; every style in one run, the icons' places from the page itself, Esc over a stage of our own):
    moved and saved, Esc with the button still down, off the dock. PASS on all nine styles, and at the left and right edge.
    Its first runs stopped twice for "somebody" who was not there: Windows was one step late with the pointer. Corrected.
  * `styles-live.ps1 -Part wings`: PASS on seven notch types, no box behind them. `frames-live.ps1 -Notch full`: 8 openings and
    closings, 0 late frames, 17.0 ms at most: the three late ones of 25 December did not come back.
  * `file-drag.ps1`: PASS, the first time it could run: a file into the notch that is there and into a hidden one, open 61 to
    85 ms after it comes near. An emptied shelf (a file that says "[]") counts as empty now, and is put back as it was (#277).
  * `dock-drag.ps1 -Explorer`, a file out of a real Explorer window onto the dock: pinned, and the file stayed as it was. OWED: once
    more, because that run also said "Notepad was touched" (probably its title, read too early).
* Another project here works in bursts (Python in WSL, Godot): 3 to 6 GB for half a minute, down to 0.1 GB free. Page tests give
  way earlier for that (#277): a second browser only with 5.5 GB free, a third with 8, and under 3 GB the youngest is ended.
* While something is held over the dock Windows said "Copy" beside it, over the notch too. In #277 "Pin to the dock" and "Keep on
  the shelf" (`words` in `drops.rs`), not seen on the real screen yet.
* Code polish, looked through: licences, types with unused things refused, clippy and the dependencies are clean. Taken out: one
  animation, one style variable and one type that nothing used. A new advisory for `zbus` (28 Dec) does not concern us: it is not
  in the Windows build (`accepted.json` says why, and `osv.mjs` checks that it stays so).

**First, the dock's layout** (urgent order of the owner, 27 December; `reference/work-orders/25-…`). #271 gives every dock one
layout (`geometry` in `app/src/lib/dock.ts`): size, spacing, padding, magnification and edge go in, all else is computed.
Causes and proofs are in BUGS.md. Its safety net: `docklayout.test.mjs` (every step), `dock-sweep-*`, `dock-open-*`,
`dock-resize-*`, `dock-scroll-*`, `dock-live-*`, and on the real screen `dock-size.ps1` (Off, PC at rest; pictures stay in
`.tmp`). The Aura Dock is hidden and on hold: it shares the layout's measures but is not in the sweep.

On the real screen, 27 December: `dock-size.ps1` 90 pictures, 9 docks, 0 wrong; `dock-drag.ps1 -Style pro` PASS on the new
layout (Esc not tried: another window had the keyboard). Beware: `app-safety.ps1` is not the safety check. It runs the app
with the owner's settings and hides the taskbar; it was started by mistake that day (settings unharmed, Off marker put
back) and needs `-RealTaskbar` since #272. The check is `scripts/safety-check.ps1`.

What is left of the first order of 27 December, all of it on the real screen, with Dream UI
Off and nobody at the PC: `dock-drag.ps1 -Bin target\live` (`-Style pro`, then `glass`), `styles-live.ps1 -Part wings`,
`frames-live.ps1 -Notch full`, `file-drag.ps1` (the owner empties the shelf first), one real drop from Explorer onto the
dock, and memory at rest. #269 (README) waits for the owner. The lists below are of 25 December: A to D are done.

### Tell the owner first

* A test of ours overwrote part of the owner's Dream UI settings on 25 December; they were put together again from readings.
  Exact: the notch, the modules, the dock's style. As of 23 December, so please CHECK: pinned apps, dock size and icons, hot
  corners, animation speed, top bar (and the options under General).
* C: is low: 6.6 GB free at the lowest on 25 December (the rule is to stop under 5 GB). The 2.6 GB of WSL crash files in
  `%TEMP%\wsl-crashes` and WSL's swap file of 2 GB are not ours: nothing of them was touched.

### Done on 25 December, all merged

* #256 rules for light testing, `docs/WSL-PLAN.md`.
* #254 the dock fixes of 24 December, the light check tools, the second Aura Dock (merged before the word to stop came).
* #258 the Aura Dock hidden by one flag (`AURA_OFFERED`, `app/src/lib/dock.ts`); who chose it has the Mac x Window Dock.
* #259 the click grid asks again when an Explorer window comes and goes; pictures are saved where they are asked for.
* #260 the owner's feedback: crisp wide notch and faces, "Orb" eyes out of the picker (archived), profile pictures on every
  browser window, the Music page in halves, drags that are seen, Settings fades in, three polish points, no second start-up
  entry, `docs/SECURITY-NOTES.md`, `fresh-install.ps1`. Built and INSTALLED while Off; Defender: no threats in our build.
* #261 live tests keep a copy of the settings on disk first (`scripts/test/keep.ps1`, in `reference/kept-settings`).
* #262 Control Centre: the glass on its tiles, icons in the middle, lower tiles, an even bottom row. Installed on 27 December.
* #263 the README the owner approved, with its pictures; seen on GitHub, all of them render.

### The list of 25 December (A to D done in #268; E to H: see above)

* A. Settings, Dock page: instead of the style picker one dock per row, all nine docks, each with a real picture of how it
  looks (from the demo window) and its name.
* B. Status wings: a blurred box is still behind the two curved wings. Take it away, only the curved shapes remain, and make
  them better.
* C. Status icons at the right (the four-dot group that opens network, sound, brightness and others): centre every icon in
  its tab, checked at all scalings.
* D. Top bar page: the on/off switch does not work. And the top bar must never cover the notch: it goes around or behind it,
  and the notch stays seen and clickable.
* E. Wide notch: 3 late frames (50 ms at most) in ten openings and closings; look into them. They did not come back at the
  same movement, other programs ran beside it (`frames-live.ps1 -Notch full`, `docs/PERFORMANCE.md`).
* F. A file dragged INTO the notch is still not tested live: `file-drag.ps1` does not run while something is on the owner's
  shelf. Ask the owner to empty it. (Dragging out: all PASS.)
* G. Brave has no profile badge: Windows gives neither name nor picture for it. Keep the diagnostic (Settings > Dock >
  Browser profiles).
* H. Other polish found. One to look at: the other panels of the top bar measure their glass in the window too
  (`syncGlass` in `Popup.tsx`), the way that put the Control Centre's glass 7 px off (not seen wrong yet).

### On hold, waiting for the owner's reference

* Aura Dock: hidden, not to be worked on. PR #257 is parked, not merged, branch
  `change/aura-waits-for-reference-20261225055523`. The orb (`lib/liquid/orb.ts`) is as it was given; its values stay.
* New notch types.

### Waiting for the owner's decisions

Sarah's voice (`docs/SARAH-PLAN.md`), online lyrics, agent status, notch services (`docs/FULL-NOTCH-SERVICES.md`), update key,
weather contact, currency widget, name changes, the memory cap for WSL (`docs/WSL-PLAN.md`: the owner applies it when all
projects are idle), and whether `target\debug` may be cleared (over 8 GB on D:).

### Good to know

* Checks run one part after the other, one page test at a time, each with 3 GB of memory free before it starts (during a test
  it went down to 0.8 GB); run `scripts/dev/check.sh` again to go on after "STOPPED". A full run after a change in `app/`:
  about 35 minutes.
* Never cut a live test short (STANDING-RULES, 7). The dead place above the taskbar is gone (`scripts/test/click-grid.ps1`).
* README pictures: `reference/readme-draft` (local), `make-evening.py`; the token may not change the repository's About box.

## Before: stopped on 2026-12-24, 18:20, at the owner's word

**First, before any test:** ask whether Windows Explorer was restarted, then look (read only) whether an
`XamlExplorerHostIslandWindow` still lies above the taskbar. While it is there, no click check of a dock can pass.

* MERGED: Parts A, B, C and all of Part E (#230 to #253). `main` is #253 and these notes.
* PARKED, PR #254 (branch `change/docks-at-rest-20261224124651`), NOT merged: its full check was stopped on the way.
  Passed: types, all 40 quick tests, page tests of the Aura and Pro Dock. In it: the orb comes to rest 9 s after the last
  thing that happened; empty tiles of the Pro Dock show what belongs there; a value of the wrong kind in config.json
  leaves the defaults instead of breaking the page; `frames-live.ps1` fails when a page broke; `styles-live.ps1` names
  what covers a dock. To go on: switch to that branch, then `RESUME_PR=254 scripts/dev/ship.sh "..."` or a full check first.
* NEXT, in this order: (0) make the page tests lighter, see the diagnosis; (1) finish #254; (2) the last live check: all docks'
  clicks, the Pro Dock for the first time, the Aura Dock at rest; (3) release build and reinstall while Off, then tell the
  owner to open it (the installed app is still the one of 24 Dec, 06:35); (4) README pictures from the real app; (5) show
  the README to the owner BEFORE any push. Its draft and the picture list: `reference/readme-draft/` (local only).

DIAGNOSIS of 24 December, 18:15 (the owner saw lag and dead places for clicks):
* Lag: ours, for the most part. While a full check ran, `pages.mjs` had 97 Edge processes open, about 6 GB of the 15.7 GB
  in this PC, beside Chrome, WSL (1.5 GB) and 1.5 GB of compressed memory: 2.5 GB free, processor 23 %. After closing ours
  (112 processes, by their ids): 5.6 GB free, processor 5 %. Up to 7 browsers at a time are too many here: at most 2 to 3,
  and fewer when under 5 GB are free.
* Stopping a run from Linux left its Windows half alive (node and Edge). A stop must close those by their ids too.
* Dead places: not a window of ours. Dream UI was Off, nothing of ours ran. A grid of 3600 points: 75.6 % Chrome,
  4.4 % the taskbar, 20 % `XamlExplorerHostIslandWindow` of explorer.exe (0,804, 1920 x 228, topmost, nothing to be seen in it).
  A small window of ours under it got no click. It was not there at 16:40 and was at 17:51, so one of our live tests
  may have set it off; that is not proven. Explorer also used one whole core with nothing going on.
  Resting the pointer on the taskbar did not clear it. The owner restarts Explorer personally; we do not.
* VOID: the Aura Dock's movement figures of the first live run (its page had broken because the script sent a wrong
  value). Measured again: 4 x 120 frames, median 16.7 ms, longest 16.8, none late; with the orb drifting 9.9 % of one core
  (0.35 % of the PC), graphics 1.8 %. At rest with #254: not measured live yet.
* Live, new types Drop and Prism: PASS. Clicks on the docks in the last build: NOT checked (covered); nine styles passed at 16:40.

## At work on 2026-12-24

Order of today (local: `reference/work-orders/16-today-24-dec.md`): finish #230, Part A from
A3, Part B, Part C (side panel last), `docs/SARAH-PLAN.md` (a plan only), and Part D, the
README, last and shown to the owner before the push.

* #230 (A1) DONE: full checks, and live: `notch-live.ps1 -Layout list`, `-Style mac -Layout tiles`,
  `styles-live.ps1`, all PASS; Windows normal after it.
* The two videos were the right ones: "side section.mp4" is the side strip, "top bar section.mp4"
  the Full Notch and the status wings. What they show: `reference/video-spec-2.md` (local).
* A3 and A4 DONE: "Shrink when nobody uses it" (off at first; 1, 1½ or 2 minutes) and "Say hello
  at the start" (on at first) for every notch type, both under the gear, "When it shows".
  Page tests `rest-<type>`: the word fits, the eyes fit, the cursor brings all back at once.
* Checked in the real app: hello grows and closes, the notch shrinks after its wait, back 68 ms
  after the cursor touches it (`notch-live.ps1 -Rest`); styles-live and notch-live (Bead, Deck) PASS.
  notch-live had wrong sizes for Side, Deck and Bead ("beside it" was on the Bead): corrected.
* E1, a fault the owner saw, DONE: after an icon was dragged (a press that slips 4 px is enough)
  every icon had a dot, also Settings and the Recycle Bin, in every dock style and until the dock
  was drawn again. Dots stand under running apps only. Page tests `dots-<style>`: they fail in all
  eight styles without the correction and pass with it.
* New order of 24 December (local: `reference/work-orders/17-part-e-24-dec.md`): Part E, after
  Part C and before the README: E2 eyes, E3 frosted glass, E4 lyrics from the person's own files,
  E5 battery rings, E6 two dock styles, E7 a tab for coding projects (names and times only);
  `docs/LYRICS-PLAN.md` and `docs/AGENTS-PLAN.md` are plans only.
* A5 DONE: what was on at the last exit is on again after sign-in, the notch included, with no
  question. Two things wait for one yes, because they change where windows fit: the Dock in the
  taskbar's place, and the Top Bar (`starts.rs`). Two bad starts in a row: the next one is Off and
  says so. Start with Windows is off for new installs, and an update leaves it as it is.
* A6 DONE: the floating dock ("Mac x Window") shows whose each browser window is: the profile's
  picture and name, matched by the name the browser itself puts in the window's title (`who.ts`);
  no match, the plain icon; a profile without a picture has its first letter. The "i" at its left end: pinned or
  smart hide, remembered, always pinned again after a recovery. Added on our own: a light plate
  behind the window in use, the music tile in the colours of the cover, tiles on whole pixels.
* A7 DONE: Settings has six places instead of thirteen (Home, Notch, Dock, Top Bar, Modules,
  General), their pages as tabs; plain names; "Reset this page" with an exact Undo
  (`pageReset.ts`; what someone made or allowed is never reset). No page for Voice: there is none yet.
* Part A is merged and installed (24 Dec, 06:35; both exe files the same as the build, switched Off).
* B1 DONE: one set of motion curves for the whole app, by name; a test refuses others.
* B2 DONE: one corner for everything (pages, notch, native glass), glass on whole pixels. Live check of six
  notch types and eight dock styles PASS (also the one owed for #235), 4 late frames in 12 movements.
* B3 DONE: lines on whole pixels at every scaling, four shadows, one type scale; `shape.test.mjs` refuses strays.
  Part B is complete (#239).
* C1 DONE: module "App grid" (`grid.rs`, `AppGrid.tsx`, off by default): box or whole screen, pages, search,
  hot corner, dock dots, the bar's Windows sign, a shortcut of one's choice. The Windows key and the real Start
  button are left alone: Windows has no supported way for an app to take them. Folders and moving icons: not built.
  Live check PASS. Small icons no longer come in Windows' empty frame (`icons.rs`, everywhere). The test of all
  module combinations takes 3 s instead of 83. (#240)
* C2 DONE: notch type "Full Notch" (`lib/full.ts`, `notch/Full.tsx`): short and wide, a row of buttons (Home,
  Messages, Plus, Settings, microphone, sound), lines about what goes on, four small faces that grow into tiles.
  Only what this PC knows already, no network. The microphone button mutes: there is no voice assistant. The
  services and a Claude/terminal view are not built (`FULL-NOTCH-SERVICES.md`, `AGENTS-PLAN.md`). Live check PASS.
  (#241)
* C3 DONE: module "Status wings" (`Wings.tsx`, `lib/wings.ts`, off by default): two glass pills beside the notch, eight
  signs to choose from, a side for each; with the notch, always, or only at the top edge. There is no voice sign: no
  assistant exists; the microphone sign mutes. Live check PASS on three types. The test of module combinations: 4 s, was 68.
  (#242)
* C4 DONE: module "Side panel" (`SidePanel.tsx`, `lib/side.ts`, off by default): a dot of 7 px in the middle of the left or
  right edge; it grows into a panel with sound, brightness, quick actions and the owner's apps, and its own settings. It
  reserves no room and takes no click beside itself. Live check PASS; now also in `dead-zone.ps1`. PART C IS DONE.
  (#243)
* NEW ORDERS (local: work-orders 18 and 19, liquid glass): they replace the Aura Dock of E6, extend E3, add E8 (a picture
  of one's own behind the notch), E9 (new notch types, orb eyes) and an animated logo (with the README, last).
  The two sample components are NOT used: their licence forbids passing the source on as components, and this
  repository is public. Our own shader instead, same look and the same default values.
* E2 DONE: eyes "Halo", softer light and lids for the normal eyes, idle scene "Only the eyes" (3 to 10 s, every type),
  playful reactions (`lib/poke.ts`, `Reactive.tsx`): they look at a click, give, blink; six fast clicks make them dizzy for
  3.4 s. The click is only watched, never held. (#244)
* E3 part 1 DONE: notch backgrounds "Frosted" and "Matte fog", eight tints or a colour of one's own, "Fog"
  (`lib/material.ts`). What lies behind is never looked at, so text is made for the worst case: open, the glass thickens
  until white on it has 4.5:1 over pure white; closed, it stays clear and the letters get a rim. Live check PASS over
  stripes and a white window. (#245)
* E3 part 2 and E8 DONE: clear glass (`lib/liquid`: one WebGL context for all our glass, distance field, lens) bends our
  own background at its rim, never the screen; a picture of one's own (`backs.rs`: a smaller copy, sealed, at most four,
  3 MB each; uninstall removes them) with a frame in the notch's outline. One crop for both: the closed notch shows the
  middle strip of the same frame over its whole width. Bright places are calmed pixel by pixel, so that text always has
  4.5:1 and colours keep their hue. Without a graphics card: a plain rim. Page tests `own`, `own-plain`; live PASS.
  The ReactDrops code is not used: its licence forbids passing its parts on, and this repository is public.
* E6, Aura Dock DONE in code and page tests: two halves of glass around an orb, one timeline for everything,
  groups, an edit mode, its own settings on its nine dots; all shaders are our own (the ReactDrops licence
  forbids passing its components on, and this repository is public). Its movement
  figures: see the diagnosis above. Live check of all ten dock styles PASS at 16:40. Owed: its cost at rest.
* E6, Pro Dock DONE: the floating dock's parts and more (`DOCK_WIDGETS`, `PRO_WIDGETS`); the nine dots open its own
  settings there and then (`DockOwn.tsx`), never the Settings app. The Mac x Window Dock is as it was. No badges:
  Windows gives them to nobody but the taskbar. Page tests at 100, 125, 150 and 200 %. Owed: its live check.
* E4 DONE: lyrics (`lyrics.rs`, `Lyrics.tsx`, `lib/lyrics.ts`): only from a folder of one's own; Windows' media sessions
  have no field for lyrics, so there is no other source without the network. The page asks by title and artist and
  never sees a path; the folder's path is sealed, and removing the app removes it. The ground moves in the cover's
  colours at 10 pictures a second, 48 x 27 px, only while seen. Online lyrics: a plan only (`LYRICS-PLAN.md`).
* E5 DONE: battery rings (`wireless.rs`, `Rings.tsx`, `lib/batteries.ts`). Only devices already paired are listened to
  (asking for those starts no search); nothing is connected or changed, no name is logged. The charge is the documented
  property System.Devices.BatteryLife; many headphones tell Windows none, then the ring has their sign only. No
  battery, no device: no ring and no gap. THIS PC HAS NO BATTERY: all tests use invented devices.
* E7 DONE, the safe part: tab "Agents" (`agents.rs`, `Agents.tsx`), off by default, not in the Store build. Names of the
  session folders and times of change only; a test keeps every file locked while it looks, and another refuses any
  opening, writing or logging in that module. A running WSL is looked into as well, a sleeping one is left asleep. "Waits
  for you" cannot be seen from outside: `AGENTS-PLAN.md` waits for the owner's decision.
* E9 DONE: notch types "Drop" (frosted, hangs around a small orb, opens on a grid of pages) and "Prism" (clear glass in
  three facets, pages as a named list), and eyes "Orb" (`GlassBead.tsx`, `OrbEyes.tsx`). A type may bring a material
  (`dressed` in notch.ts), only while nobody chose one, and takes it away again; black stays what every other type has.
  The orbs draw only while there is a reason: a look, a beat, new colours; a blink is no reason. Names: `lib/names.ts`.
* Logo, alive: `assets/brand/logo-alive.webp` (874 KB, 100 pictures, 5 s, no seam), made by
  `scripts/readme/living-logo.py` from the logo, which is only read. On the About page, for the README, and as an
  option in the greeting. Our own maths; no outside code.
* The installer wrote "UISystemRecover" as the app's name in Windows' app list (`$name` and
  `$Name` are one variable in PowerShell). Fixed; the next install puts it right.
* `pages.mjs` runs its long tests apart, the longest first, in 3 browsers and up to 7 while
  2 GB of memory stay free; a name takes its whole group (`pages.mjs layouts`). Nothing was left out.

## Stopped on 2026-12-23, evening

DONE TODAY, all on `main`: #210 shared movement, #211 Hot Corners, #212 new logo (small
drawing below 64 px; the owner said yes), #213 to #225 the day's order (aurora on the
closed notch, Settings, eyes, dock types, Mac Notch, Mac x Window Dock and Bar, window
overview; each is described further down), #226 pixel pass on dock, launcher and
overview, #227 dead zone, #228 the program's icon, #229 moving skies behind the whole
notch (A2).

PARKED:
* PR #170, `change/brightness-draft-wip-20261222045628`: old brightness draft, untouched.

DEAD ZONE (no clicks from the middle to the left): FOUND AND FIXED (#227). It was ours:
the hidden top bar's window came back, unseen, after a full-screen app or the window
overview. `scripts/test/dead-zone.ps1`, all modules on, a grid over the whole screen: the
old build fails (206 dead points), the fixed one passes in all six states with 0. The
installed copy has the fix; #229 and #230 are NOT in the installed copy yet.

LEFT, in this order (full text: `reference/work-orders/14-organise-then-new.md`, local):
1. Finish A1: on its branch, merge `main` in, then
   `RESUME_PR=230 scripts/dev/ship.sh "Notch: shape and content layout, checked"` with the
   status here brought up to date (ship.sh needs a change to commit).
2. Part A: A3 idle shrink, A4 hello in every notch type, A5 state after a restart (list
   the modules that touch the taskbar for the owner), A6 dock upgrades, A7 simpler
   Settings. Then a live check, a release build and an install, only while Off.
3. Part B: one shape engine, motion, side by side with the video, docs/POLISH.md.
4. Part C: C1 app grid, C2 Full Notch (phase 1), C3 status wings, C4 side panel.
5. Part D: README, last, shown to the owner before the push.

WAITING FOR THE OWNER: the update key, the weather contact, the currency widget, the
names, and the path of the side strip video (it is in neither of the two videos; the wide
Full Notch is not either. Downloads has "side section.mp4" and "top bar section.mp4",
not opened: are they these?). The logo's small icons are answered. To tell the owner:
voice control ("Sarah") does not exist in the app yet, though A7, C2 and C3 speak of it.

## Session 2026-12-23

Order (kept locally, `reference/work-orders/10-today-23-dec.md`): START (install a
release copy, live check of #210), A1 smooth movement, A2 Settings app, A3 eyes,
A4 notch and dock, A5 disk rule, B designs from the owner's new reference video.

* Start: `Windows state` NOT normal only because the owner's Dream UI was running
  (everything else PASS); C: 22.6 GB, D: 13.2 GB free. The app is the owner's: the
  install and the live checks wait until it is closed.
* B0 DONE: video studied (40 key frames and a spec, local only).
* A2.1 DONE: Hot Corners. Choices were saved but the page showed what happens NOW, so
  with the module off every corner said "Nothing". It shows what was picked; picking
  an action turns on what it needs. `pages.mjs corners`: all 11 actions in all 4
  corners; Rust: every action fires once a visit with a pretend pointer.

* Logo DONE (#212), the owner said yes on 2026-12-23: the new picture from 64 px up, below that
  a small wave drawing of it, in the program, windows, tray, installer, Store tiles, Settings, Home and
  About. The old logo is kept in `assets/brand/previous/ribbon`. README header and social preview
  still have the old one (README is for later, on order). One function decides: `logoAt(px)` in
  `lib/brand.ts`.
* Aurora DONE (`lib/aurora.ts`, `notch/SongLine.tsx`): it replaces Edge glow; saved "edge"
  is read as "aurora". A canvas of 1 px a CSS px on the flat bottom edge only (Bead: its
  lower arc), two curtains, the album's two or three tones, 30 frames a second, the
  output's loudness asked 15 times a second. At rest while paused, hidden, locked, or when
  nobody has used the PC for two minutes; Reduce motion and battery saver: a still glow.
  Measured: 0.07 ms of sums a frame, 30.3 frames a second, gaps 31 ms (at most 48);
  7 to 12 % of ONE core in a browser without a graphics card (off: 1.6 %). OWED: the
  same in the real app, and a real song.
* Hide / Show DONE for the dock and the top bar (`dock.away`, `topbar.away`): treated as
  "a window covers it", so the same slide, edges and click-through are used. The strips are
  watched by `edges.rs`, which is quiet over full-screen apps; no reserved screen space
  changes. With the notch on, the top centre (30 to 70 %) stays the notch's. After a crash,
  the emergency keys and every "On" all three are shown again (`config.rs show_all`).
* Top bar: layout "Right" is gone (it drew the Windows sign at the right); saved "right" is
  read as "Full width" in `resolve()`; "Hidden" is now called "Off".
* Home DONE: profile (`me.rs`, `%APPDATA%\UISystem\profile.json`, only on this PC), About with
  "Made by" (the name comes from the git-ignored `.maker` at build time: `vite.config.ts`), setup and the emergency keys. The module cards are
  on their own page, Features; Presets are on General and in the first setup.
* General, memory and storage DONE (`footprint.rs`): the web view says which page each of its
  processes draws, so a part's memory is its page process ("approx."); the total is the
  private memory of our own processes. Clear caches: the web view's disk cache (by its own
  call) and icon pictures nobody shows. Caps (A5): web cache 80 MB, icons 20 MB, looked at
  a minute after a start; logs already rotate at 512 KB. Not ours to clear: an old
  `%LOCALAPPDATA%\UISystem\cache\wallpaper` (12 MB, 17 Dec); no code makes it, so it stays.
* In-app updates BUILT, off until there is a key (`updater.rs`, `http::download`,
  `scripts/release/sign.py`, `make-key.sh`): always user-started; signed manifest (ECDSA
  P-256, Windows' own crypto), newer versions only, size and hash, then files are renamed
  aside and put back if a step fails. Tested against a made-up GitHub on this PC with a key
  that lives in the test's memory. OWED BY THE OWNER: run `make-key.sh` once (the key stays
  outside the repository), then releases are signed with `UIS_UPDATE_KEY=<path>`.
* Two headless browsers taking pictures at the same time: the second gets no answer.
  Take pictures one browser at a time (`web-shots.mjs`).
* A3 eyes (#217): Smiley, Glasses, Ghost and Ninja drawn anew, the owl gone (saved
  owls are Normal), six new ones; hands with fingers that are away at rest; nine
  small skies behind the eyes (15 pictures a second, none while nobody looks);
  "Activity": the time or the date steps aside for a moment, never both, and is
  back at once when the cursor comes. The closed notch never changes its size.
* A4 dock (#218). "How icons arrive" did nothing because it began with the page,
  before the pictures had come and before the dock could be seen. It now starts
  when both are there, for every new app, and at once when another way is picked.
  The Shelf is a mirror now; new types: Full width, Tiles, Line.
* A4 notch (#218): "While it is closed" (Gear > Colour and glass) has the same
  backgrounds and gradients as the open notch; black stays the default, and the
  old switch "On the closed notch too" is read as "As open". Side rail, Deck and
  Bead were drawn anew.
* B1 and B4 (#219): the notch type "Mac Notch" (lib/notch.ts `own`, views/notch/Mac.tsx,
  Hello.tsx, lib/macTiles.ts). Proportions as measured in the reference: closed
  2.6 : 1, hello 3 : 1, Home 3.4 : 1, arranging 1.25 : 1 (mac.test.mjs). Its own
  setting group `notch.mac`. Left out on order: the AI button and lyrics (Windows'
  media session gives none); left out by us: the camera mirror.
* B1 and B4 DONE (#219): "Mac Notch" (`views/notch/Mac.tsx`, `Hello.tsx`, `lib/macTiles.ts`); every
  working name is in `lib/names.ts`.
* B2 DONE (#220): "Mac x Window Dock" is the dock style `window` (`lib/dock.ts`: icons 0.54 of
  the slab, widgets in parts of its height). The widgets are one rigid piece at the left
  of the same glass (`g.lead`), so magnification, dots, hiding, dragging and the native glass are
  the dock's own; over the widgets nothing grows. `parts/DockWidgets.tsx`: start button
  (our launcher, or Settings while that feature is off) and "+", clock (flaps or hands), the song,
  battery (only where there is one), folder. `parts/DockPanels.tsx`: "+" and the open folder.
  An app in the folder stays among the pinned ones, so another style shows it again. A
  browser has one icon for each WINDOW, named by its title; single tabs are not possible
  without reading a browser, which this app never does. The currency widget is NOT built: it
  needs a new network call and waits for the owner's approval. At a side of the screen the
  dock has no widgets. OWED: a look at it in the real app.
* B3 DONE (#221): "Mac x Window Bar" is `topbar.look = "window"`; the plain bar is as it was.
  `parts/BarWindow.tsx`: open apps as tabs beside the Windows sign (icons only when there
  is little room, "+N" when there is none; they end before the notch), signs at the
  right, no bar behind them, 3 % of the screen high. "Arrange" (right-click the bar, or
  Settings) lets tabs and signs be dragged along it, from one side to the other too, and
  taken away; "Signs" brings one back. Two new signs: search, and the input language
  (`input_language`, asked every 2 s only while it is shown and only with two or more).
  The video shows no tabs and no dragging in the bar: both are ours. OWED: the real app.
* A2 reports DONE: what each UI pack changes is in its text on the page; names that lean on
  Apple's are listed in STORE-READINESS.md with neutral ones; none renamed.
* Disk: D: fell to 9.8 GB free, so `target\debug\incremental` (1.6 GB, ours, made again by the next
  build) was deleted on 2026-12-23. Nothing else.
* A1, frame times in our test browser at 60 Hz (`pages/frames.js`, `pages/motion.js`; 12 times each):
  dock, top bar, Control Centre 16.8 ms a frame, 1 to 3 late frames of 290; notch opening 16.7
  to 17.2 ms (Home's first frame may be late once), closing 16.7 ms, none late; no moment without a background.
  The window overview had 43 late frames of 246 when it opened (up to 100 ms): the page
  blurred the whole wallpaper itself. Now it is blurred once, 192 px wide, and stretched:
  1 to 4 late, the picture the same to 3 of 255 steps (#222). The same in the real app: OWED.
* A5: size of `target` on 2026-12-23: 8.6 GB (debug 4.0, Store build 3.1, release 1.6). The release
  profile has thin LTO, one codegen unit, strip and abort; `ui-system.exe` of 17 December is
  5.6 MB, its watchdog 0.3 MB. A new measurement comes with the next release build.
* INSTALLED (START 2): the release build runs from `%LOCALAPPDATA%\Programs\UISystem` (10.1 MB; package
  4.6 MB; `ui-system.exe` 9.9 MB, watchdog 0.4). The desktop and Start shortcuts and the start with
  Windows point there, no longer to `target\debug`; the old ones and the settings are kept in
  `reference\before-install-20261223`. The owner's settings were not changed.
* A1 DONE (#210), checked live in the real app over our own stage (`frames-live.ps1`, 60 Hz): notch
  (Attached, Mac Notch), dock, top bar, popup and window overview, in and out: 12 movements, 16.7 ms a
  frame, longest 17.1 ms, no late frame (one of 34 ms in the run before). 96 pictures of a LIGHT notch
  opening: not one black pixel. One set of movement values, `lib/motion.ts`; a popup fades with its glass.
* Live, all PASS: `notch-live` (Attached, Mac Notch), `styles-live` (six notch types, eight dock
  styles). `file-drag` did not run: the owner has something on the shelf. The closed notch at
  rest: 1.6 to 4.6 % of ONE core with eyes, 0.4 % without; memory 150 to 160 MB (debug build).
* `--dev-frames <ms>` never reached the pages (an older command of the same name took it): mended.
  `ship.sh` refuses a commit made under any other name than the project's.
* Aurora, measured in the real app (`scripts/perf/song-live.ps1`): it cost 20.6 % of ONE core, more than half
  of that for asking the loudness 15 times a second across the web view. Now it moves on the beats that
  `beat.rs` already finds for the eyes (2 or 3 messages a second, still only Windows' output meter;
  `lib/beat.ts`): 14.8 %, with listening eyes 20.8 % instead of 30.5 %; 0.5 to 0.7 % of this PC. What
  is left is showing 30 pictures a second (a plain fading box costs 7 %). Seen with a real song too.
* Live, all PASS: `exit-paths` hang (ended 6 s after it stopped answering), keep, watchdog, startup. The test
  now has settings of its own: with the owner's (the dock off) there was nothing to restore.
* Builds of 2026-12-23: Store package 5.5 MB, read back, all hashes right (identity still a placeholder);
  release 4.6 MB, `ui-system.exe` 9.9 MB. Installed again after #224: the newest is what the shortcuts open.
* Disk: D: had 8.2 GB free, so `target\debug` (ours, made again by the next build) was deleted. Nothing
  outside this folder.
* WHERE IT STANDS: the order of 23 December is built, merged and checked live. OWED: `file-drag` when
  the shelf is empty. Seen in the real app: the Mac x Window Bar (its white signs are hard to read on
  pure white, for it has no bar behind them, as in the video) and the hello start. Waiting for
  the owner: the currency
  widget, `make-key.sh`, the weather contact (`app/src-tauri/data/weather-contact.txt`), names to change.
* Pixel pass on the dock, the launcher and the overview, the last three (order of 23 December, evening;
  `pages/align.js`: 100, 125, 150 and 200 %, 12 runs, light and dark). Mended:
  dock: at 125 and 150 % every icon lay a quarter or half a pixel off, now both edges and the
  separator are on whole pixels; our own icon was 8 % larger than the others and, being chosen by its
  magnified size, the blurred picture; launcher: the search sign, headings, icons and names stand on two lines,
  the chosen row's corners follow the card's, the shadow no longer ends at the window's edge, the
  faint words in the empty field can be read, an app's first letter no longer flashes before its
  picture; overview: the room between windows is the same everywhere (some were 1 px wider).
* Dead zone in the middle-left of the screen (23 December, urgent): ours. With the top bar hidden its host
  window has no place; when a full-screen app or the window overview closed, `appbar.rs` showed all three
  shell windows again, so that one lay at 208,208, 800 x 600, unseen, and took every click there.
  Now `shell.rs` remembers where each page wants its window and only that comes back (unit test).
  New `scripts/test/dead-zone.ps1`: all modules on, a grid over the whole screen, no window of ours may
  take a click where nothing of ours is seen. NOT YET RUN live, and the fix is not installed yet: both
  wait until Dream UI is Off.
* A live test and the owner's own app met on 23 December: the test looked for a running app only before it
  waited for a quiet PC. It switched the owner's app On and left an "Off" marker behind; the dock closed
  and the taskbar stayed hidden. Now all seven live tests look again after the wait, and `safety::sync`
  brings the taskbar back whenever the marker says Off. `dead-zone.ps1` found the old bug in a build
  that still had it (206 dead points); its run on the mended build is still to do.
* Wrap-up of 23 December (evening): the release copy is installed with the dead zone mend (#227), the new
  logo and the pixel pass. Live, all PASS on the mended build: `dead-zone.ps1` (six states, no dead point),
  `styles-live.ps1` (six notch types, eight dock styles).
  Found while checking the installed exe: it still had the OLD logo, because the build did not notice a
  changed icon. Now `build.rs` watches `icons` and `release.sh` stops when a size of icon.ico is not in
  the exe. Seen with the new logo: exe (nine sizes), desktop and Start shortcuts, window icons, Home,
  About, dock. Not looked at: the tray icon in the running app. No icon cache cleared, Explorer not restarted.
  `target\debug` cleaned afterwards (D: was under 10 GB).
* A1 DONE: the notch's two first choices, in Settings > Notch and at the top of the
  notch's own settings ("Shape and layout"): SHAPE (the six) and CONTENT LAYOUT
  (`notch.layout`, `lib/notch.ts` ARRANGE): Its own (default, so nothing changed for
  anybody), Icon row, Icon rail, Dock, Title, and two new ones: Named list and Tile grid
  (`notch/Grid.tsx`). Every shape takes every layout; the Mac Notch keeps its Home of
  tiles with "Its own". `pages.mjs layouts-*`: 6 shapes x 7 layouts.

## Session 2026-12-23, evening: organise what exists, then new things

Order (kept locally, `reference/work-orders/14-organise-then-new.md`): A1 to A7, then B
(shape and motion), then C1 to C4, then D (README, shown to the owner before the push).
Two of the owner's videos studied (`reference/video-spec-2.md`, local only).

* START DONE: dead zone fixed and covered by `scripts/test/dead-zone.ps1` (#227, #228).
* A2 DONE: the nine moving skies are backgrounds of the whole notch (Gear > Colour and
  glass > Moving sky; `notch.paint.back` = "sky:..."; `notch/SkyBack.tsx`). Off by
  default. A sky someone had behind the eyes is taken over once. 15 pictures a second
  while the notch is seen, none while hidden, idle or with Reduce motion. Half of the
  ground's colour lies over it: white text has 4.5:1 or more on the brightest 1 %
  (`pages.mjs sky`: closed, open and Mac Notch).

## Session 2026-12-22, afternoon (after the pause)

Order (kept locally, `reference/work-orders/6-after-the-pause.md`): P0-A blank
notch, P0-B file drop, P1 power buttons, P2 weather, P3 eyes, P4 clocks and idle
scenes, P4-B Hide / Show, P4-C song line, P5 backgrounds, P6 brightness, P7 dock
icons, P8 notifications (only if clean), P9 polish, P10 pixel pass. What the
owner likes stays as it is; new looks are added beside it.

* P0-A DONE: the blank notch (BUGS.md, first line), with a guard around every
  view. The demo pages are a test bench now: settings really change in them and
  a test can send any event (`window.uisDemo`).
* P0-B DONE in code: a drop window of our own (D-100). One real Windows drag from
  another program was taken (`drop-window.ps1`); its second round (a drag without
  a picture) and the whole way with the app (`file-drag.ps1`) are owed: the owner
  was using the app and the PC.
* The parked PR #190 is finished: names and contrast of all pages, a drag is also
  noticed by its cursor. `scripts/test/pages.mjs` runs all page tests (20 s),
  `npm test` runs side by side (15 s).
* P1 DONE: Power on the Controls page (shut down, restart, sleep, lock, sign out)
  and in the quick actions, each after five seconds with a Cancel (D-101).
  `pages/power.js` goes through all of it; nothing real was ever called.
* P2 DONE: several places (home first, dots, pull, arrow keys, sideways wheel), rain
  by the hour and day, a drawn sky that moves, "Offline. As of 11:20". MET Norway
  tells a rain CHANCE for the Nordic countries only; elsewhere the page shows the
  expected amount and when it starts, never an invented percentage. The owner's own
  places go into their local settings, not here (needs the app Off).
* P3 DONE: Cat, Smiley and Glasses drawn anew; Owl, Ghost, Pixel and Ninja added
  (Normal, Wide and Robot untouched); headphones of their own for each; with music
  they close their eyes, hold a headphone, let notes rise, and nod in three ways.
  `beat.rs` finds the tempo from the output level alone and nods ON the next beat.
  Made-up songs (72 to 174 a minute, 19 of them): 18 with 98 to 100 % of the nods
  within 70 ms of a beat; one (slow, loud half beats, much noise) also nods on the
  half beat. It needs about 4 s to settle. Not measured with real music: songs
  without a clear beat, or changing tempo, will be followed less well.
  The time that goes for a moment on a new song is meant: the app's icon (half a
  second), then the title (4 s), then the time again.
* P4 DONE: eight clock styles for the closed notch (Classic is the default) and a
  colour for the date (accent by default, "as the time" is the old look); seven
  scenes for Home ("Surprise me" changes every 14 s), Classic stays the default.
  Every movement is one CSS transform of a layer; nothing of it exists while the
  notch is closed. Found on the way: a notch type unknown to this version left the
  notch empty; it is "Attached" now.
* P4-B DONE: Hide and Show on Home (and in the notch's settings, with both times).
  Hidden: no window region at all, so clicks go through; the top centre brings it
  after 150 ms, it goes 600 ms after the cursor; a dragged file opens the shelf;
  never over a full-screen app. Remembered; after Ctrl+Alt+Shift+R, a hang or a
  crash it is pinned and visible (`config.rs`, `pin_notch`).
* P4-C DONE: a quiet line under the closed notch's time shows how much of the song
  has played (on "Bead" its ring); line, dots or soft glow, or off. One step a
  second, eased by CSS; no timer while paused, hidden, locked or asleep. A stream,
  or a player that tells no position, has no line. Tint: the album art's colour.
* P5 DONE: nine backgrounds beside Black (the default): Soft glass, Graphite, Aurora
  (moves only while seen), Album (the song's colour while it plays), Stars, Lagoon,
  Ember, Plum, Moss; a soft light per page on them; also on the closed notch when
  asked for. Every colour in them carries white text at 5.2:1 or more (tested).
* P6 DONE: the brightness slider. Cause of the lag: during a slow monitor write the
  moves queued up and the oldest was written next. Now the first goes out at once
  and then only the newest (100 ms apart; laptop panels 50 ms). A monitor's own
  delay over its cable (often 50 to 200 ms) cannot be removed by any app.
* P7 DONE: how dock icons look (Dock page, Advanced, Icons): colours (Original, Soft,
  Vivid, Mono, Accent, Glass), shape (Original, Rounded, Smooth, Round, Leaf), shadow
  (Original, Flat, Lifted, Glow) and arrival (At once, Rise, Pop, Fade). All
  "Original": drawn by the same code as before.
* P8: nothing to add. Notifications in the notch exist: opt-in, Off, official
  listener with Windows' own question, never saved; Store: likely fine, justified.
* N0 DONE: docs/WHERE-TO-FIND.md. N1 DONE: Home keeps its buttons in one row above
  the song, with Shut down (five seconds, Cancel); the notch is a row taller then.
  N2 DONE: Home's song has the dots and can be pulled aside too (before: only the
  Music page). N3: cause was #192's (an effect's promise called as its clean-up on
  leaving a settings page); now tested by 516 changes of page, and each page has a
  guard of its own with "Reload this tab".
* P10: every page of the notch and of Settings, the small panels, the top bar and
  the launcher are measured (`pages.mjs pixels-*`, clean); the launcher got icons of
  our own set. Left: the window overview, seen live.
* Punch list: the keyboard shortcuts are in Settings > General. Next: signed updates
  for the direct flavour, then what's new, diagnostics, translation.
* ORDER 8 (22 Dec, evening): Q0 smooth movement, Q1 Settings app, Q2 eyes, Q3 song
  progress, Q4 notch, Q5 dock (reference/work-orders/8). Q0: the black flash of the
  notch is found, fixed and tested (`pages.mjs motion`, docs/PERFORMANCE.md); next
  the dock, top bar, popups, Control Centre, overview, shared motion values, then
  the real screen.
* Drive C: was found full (22 Dec). 555 MB were our own test profiles, removed;
  temporary files of our tools go to target\tmp now.
* Q3 DONE, tested in every type: the edge of the closed notch glows as far as the song
  has played, in the cover's colour; nothing without a song, gone 2 s after a pause;
  "Wave" gives the player's line flowing colours; Edge glow / Wave / Off.
* PARKED, not merged: the open pull request "PARKED: Q0 shared movement values": Q0's shared movement values
  for dock, top bar, menus and panels, with tests. Its glass part (`glass_fade`) was
  never tried in the real app: do that first. On it too, as `docs/parked/`: the ready
  fix for the Hot Corners page. CAUSE FOUND: choices are saved, but with the Hot
  Corners module off `applyModules` shows every corner as "Nothing".
* NEXT, in this order: Q0 (finish the parked branch, measure, real screen), Q1, Q2,
  Q4, Q5.
* NEW RULE (22 Dec, evening): disk and memory discipline, STANDING-RULES.md 6. Done:
  `check-disk.ps1` for both drives, 8 Cargo jobs, Below Normal priority, one heavy
  build at a time, one `.tmp`. To do with Q1's General page: "Clear caches", size
  caps and log rotation checked; then the compact build, measured (installer,
  installed, memory at rest). C: had 0.5 GB free, 10.3 GB a little later.
  Sizes: target 8.1 GB, node_modules 136 MB, reference 467 MB, .git 17 MB, the app's
  own data 180 MB. Deleted by us, all made by our tests: 33 browser profiles in the
  user's temporary folder (555 MB, before this rule), `target\tmp` (51 MB).
* OWED live, when the app is Off and the PC rests: `file-drag.ps1`,
  `styles-live.ps1` (notch types, dock styles, brightness), `notch-live.ps1`,
  quick settings, `exit-paths.ps1 -Burst hang`, the whole Store package build.


## Session 2026-12-22 (feedback from real use, 10 parts)

Order: 1 freeze (P0), 2 simpler Settings, 3 eyes, 4 notch home screen, 5 music
tile, 6 drag to scroll, 7 dragging a file to the notch, 8 more notch types,
9 dock, 10 the queue below. Rules as always; no real taskbar test without the
owner at the PC.

* 0 DONE: nothing of ours running, `Windows state: normal`, D: 11 GB free.
  Yesterday ended in the middle of the brightness module; the draft is parked:
  PR #170, branch `change/brightness-draft-wip-20261222045628` (written, never
  built). Older branches: `change/fullscreen-stale-…` and
  `change/least-privilege-…` hold nothing that is not in main;
  `change/appearance-20261217110855` is an old draft, left alone.
* Standing rules of 22 Dec: `docs/STANDING-RULES.md` (read it first in every
  session), `POLISH.md`, `scripts/dev/check.sh` (run by ship.sh). The plan for
  selling moved out of the public repository. Store verdict: leave "Replace the
  taskbar" and "Grab the desktop" out of the Store flavour (DONE: a compile
  switch, checked by the package build), see STORE-READINESS.md.
* 1 DONE: the freeze, reproduced and fixed (D-095, D-096). Our dock icon made a
  window inside the web view's callback: a deadlock. Live tests: `self-click.ps1`
  (3 clicks, 40 at once, a second start) and `-Stuck` (the freeze on purpose:
  ended after 8 s, all Off, logged).
* 2 a DONE: the notch's settings moved into the notch (D-097), with quick
  actions. The Settings page is one screen: on or off, type, size, a hint.
* 2 b DONE: every other page keeps its basics, the rest is folded under
  Advanced (a search result inside opens it). Right-click on an empty part of
  the dock or the top bar opens its quick settings. Owed: a live look at both.
* 3 DONE: six eyes (Normal is the old drawing, unchanged), five of them with
  small hands. With music they wear headphones and nod on beats found from the
  output level meter (`system/beat.rs`, tested on made-up levels); 100 a minute
  when nothing is heard. Owed: a live look with real music and its processor use.
* 4 DONE: a Home page (large time, weather, the song in a curved card, else the
  quick buttons), opened when the notch was not used for 2.5 minutes (1 to 10,
  or off, in the notch's settings, "When it shows"). Weather: MET Norway, licence
  allows commercial use; the city is picked from a list in the app (GeoNames).
  Owed: one real answer from the service (tests use invented ones). The
  contact MET asks for is a PLACEHOLDER (`app/src-tauri/data/weather-contact.txt`)
  that only the owner can fill in; `scripts/release/checklist.mjs` blocks every
  release until then.
* 5 DONE: the song's picture, blurred, fills the music tile. Several players:
  dots under it, a drag or two fingers sideways change the player; the pick is
  kept until that player closes, or another starts while it is silent. All
  buttons, also the Control Centre's, act on the session shown. Owed: live with
  two real players (needs the owner's browsers, which tests never touch).
* 6 DONE: every sideways list (clipboard, desktops, the row of pages) is pulled
  with the mouse, glides a little, takes the wheel and Shift + wheel. An item is
  dragged out after a short hold, or by pulling it up or down (`lib/strip.ts`,
  `strip.test.mjs`; tried with made pointer events in the real page).
* 7 DONE: files dragged near the notch open it on the shelf's drop zone, also
  when it is hidden (D-099, with what Windows does and does not allow). The
  shelf also takes Choose files, Paste and Add text. Filters Photos, Videos,
  Docs, Text (Links, Other when there are any) on the shelf and the clipboard,
  one classifier for both (`lib/kinds.ts`, `kinds.test.mjs`). NOT DONE after all,
  found by the first live drag on 22 Dec: (1) it opened only for drags with a
  picture under the cursor; a fix is PARKED in PR #190, not merged (the cursor
  itself is a sign too: opened in 50 to 67 ms, live); (2) the drop itself never arrives in the notch, while the same
  drag into an ordinary window does. Being worked on (`file-drag.ps1`).
* 8 DONE: three more notch types next to the two old ones, which are unchanged:
  Side rail (wide shoulders, eyes in the middle, pages in two columns at the
  side), Deck (floats, pages in a dock below with the name of the one you are
  on) and Bead (a tiny round clock that opens into a soft card with a board of
  all pages). One table in `lib/notch.ts` (`NOTCH_STYLES`); each has its own size.
* 9 DONE: the marks under open apps were 1.4 px (small icons) to 3 px from the
  dock's edge line; now at least 5 px, and always nearer to their icon, on whole
  pixels at 100 to 200 % and the same at every magnification (`lib/dock.ts`,
  `dock.test.mjs`, 2160 docks). A thin rim keeps them visible on any wallpaper.
  Dot or line (longer under the app in front). Three more dock styles: Shelf,
  Attached and Icons only; Glass is as it was, 2 to 4 px higher for the marks.
* 10, part 1 DONE: brightness (the draft of PR #170, finished and merged as
  #184; the old PR can be closed): tested with a made-up display, and once on the
  real one, 85 to 83 and back to 85 %. Not tested on a laptop panel. Controls
  audited: volume, mute, Wi-Fi, Bluetooth, microphone, power; what was found is
  in BUGS.md.
* Disk, 22 Dec: `target\debug` had grown to 19.6 GB and left 4.9 GB free.
  Cleared once with the owner's word (24 GB free after). Cause: each program had
  its own list of Windows features, and Cargo keeps a copy of that library for
  every list it meets; now there is one list (`Cargo.toml`, `cargo.test.mjs`).
  `scripts/check-disk.ps1` warns; the rule is in STANDING-RULES.md, 5.
* Live check of 22 Dec: `self-click.ps1` PASS (3 clicks, 40 at once, a second
  start), `-Stuck` PASS (ended after 8.8 s, all Off, logged), `file-drag.ps1` see
  7. Not yet run: `styles-live.ps1` (types, dock styles, brightness): the owner
  was using the app; tests wait until it is Off and the PC rests.
* Completion audit DONE again (COMPLETION.md): about 62 %; its punch list is the
  queue from here. Store switch DONE (#188): the Store flavour has no taskbar
  replacement, no grab gesture and no mouse hook.

## Session 2026-12-21 (work order of 12 items)

Order: 1 leftovers, 2 branding, 4 notch, 5 dock styles, 6 keyboard shortcuts,
7 signed updates, 8 voice control, 9 more modules, 10 polish gate, 11 release
preparation, 12 the real taskbar test (ask first).

* Start: safety check `Windows state: normal`, D: 23 GB free.
* 1 DONE: #150 (the three D-Bus crates are Linux only, checked with cargo tree
  on every run), #152 (licence notices of all 235 packages, shipped).
* 2 DONE: #153 logo cut out, icons, tray, installer, social preview; #154 README
  header; #155 the name Dream UI from one constant, no splash. Left for the
  owner: upload `assets/brand/social-preview.png` in the repository settings,
  and confirm the right to use the logo commercially (docs/NAMING.md).
* 4 notch: built from docs/NOTCH_SPEC.md (#156). Attached and floating styles,
  five pages, timers, now playing from Windows' events, other apps' notifications
  behind a consent screen (D-083), Settings page with a preview. Live test:
  `scripts/test/notch-live.ps1` (both styles), taskbar untouched.

* Notch round 2 (the owner's list of 21 Dec): built. 15 pages, own icons (#159),
  sizes per style and state, date and time, face with moods, clipboard history
  with drag out, song line drawn every frame, message sequence, gradients and
  moving backgrounds, whole-pixel shape. Coverage table: NOTCH_SPEC.md, section
  4. Tests: `notch.test.mjs`, `notch-pages.test.mjs`, `clipboard.ps1` (its own
  clipboard), `notch-drop.ps1`, `notch-live.ps1`. Pictures without touching the
  screen: `scripts/readme/web-shots.mjs`.
* Commercial direction, DONE: 1 audit (#164); 2 Store flavour and package (#165,
  #166; left: screenshots, a build on a clean PC); 3 live wallpaper: five own
  scenes, own videos, screen saver, lock screen still, resting (D-090 to D-093),
  tests `wallpaper.ps1`, `wallpaper-live.ps1`. Owed for the owner's PC: several
  screens, sleep, Explorer restart, and the lock screen still (this PC has
  Windows Spotlight on, so the app rightly refuses). 4 icons: one
  family (D-094), quality check `scripts/icons/quality.py`. NEXT: the logo as a
  vector, then 5.
* The commercial direction of 21 Dec, in its order: 1 completion audit
  (COMPLETION.md, IMPOSSIBLES.md), 2 Microsoft Store readiness, 3 live wallpaper,
  4 icons and vectors, 5 notch against the recording once more, 6 polish, 7
  licence audit, 8 the one question about the real taskbar test. The audit takes
  in what is left of the 12 items below: dock styles, keyboard shortcuts, signed
  updates, voice, more modules.
* 5 designed, not started: `themes/dock-styles/<id>.json` (mac, minimal, glass,
  compact), read by themes.rs; `dock.style` picks one; each style keeps its own
  options in `overrides.dockStyles.<id>` (mac: `overrides.dock`); shared by all:
  appScale, showTrash, showUiSystem. New options: labels, indicator dot or dash,
  tile behind the front app, start, search, battery and time in the dock.

## Stopped 2026-12-20

State at the stop: UI Off (marker "off"), no UI or test process running,
everything pushed. Merged today up to PR #149. Details of each item further down.

Done:
* Items 1-6 of the session plan (incl. item 6: update check + Settings
  controls #122-#125, crash recovery #126-#128, PERFORMANCE.md #129-#131).
* A. Visual README (#132-#139).
* B1 behaviour tests (#141, #142), B2 shell edge cases (#143-#146).
* B3 security, part: least-privilege window permissions + stricter CSP, which
  also fixed the screen saver being refused events (#147); installer fails
  safe (#149); npm audit 0 vulnerabilities; ship.sh survives GitHub API 503s (#148).

Half-done (own branch, PR open, not merged):
* PR #150, branch change/audit-osv-wip-20261220113357: scripts/audit/osv.mjs
  (OSV check of all 424 crates + 121 npm packages: 0 vulnerabilities; 3
  "unmaintained" notices for D-Bus crates zvariant, zvariant_derive,
  zbus_names). To finish: confirm with `cargo tree -i zvariant --target
  x86_64-pc-windows-msvc` that they are not built for Windows (they look
  Linux-only), write scripts/audit/accepted.json with the reason, merge.

Queue for next session, in this order (as the user gave it):
1. Item 6 (update check controls, crash recovery, performance): DONE today
   (see above). Left: measure the Dock/top bar/hosted modules and the release
   build, which needs the real taskbar test (PERFORMANCE.md "Not measured yet").
2. README: DONE today (#132-#139).
3. Foundation review: B1 and B2 done. B3 left: finish PR #150, then complete
   third-party licence notices (Rust crates and npm packages in the shipped
   app). B4: no release build until the user approves the real taskbar test.
4. Notch module (extend Island mode; styles A attached / B floating pill).
5. Keyboard shortcuts page (RegisterHotKey only; conflicts; cheat sheet).
6. Updates with signing: Tauri updater, signing key made OUTSIDE the repo
   (path + password in .env, never committed/printed/logged; tell the user to
   back it up), public key in the app, mock update server + tampered package
   test, pre-release publishing step.
7. Voice control "Sarah", phases a-e (orb UI, command engine dry-run, offline
   recognition, typing mode, settings/docs).
8. The real taskbar test (user present): steps in the final report of
   2026-12-20; includes `scripts\perf\measure.ps1 -AppPid <pid> -Seconds 60
   -Label "full set"`.
9. The Gmail history decision: the public history has 83 author/committer
   fields with a gmail.com address (2 different addresses; 225 use the noreply
   address). Nothing rewritten. User decides: leave as is, or rewrite history
   (force-push, breaks existing clones/PR refs).
10. Anything else asked earlier and not done: Settings controls are tested by
   wiring checks, not by clicking each rendered control (no DOM in tests);
   real monitor hot-plug / remote session / real high-contrast setting not
   testable here; Custom icons and Custom cursor modules (marked "later").

## Session 2026-12-20 (plan: items 1-6 from the user, many small PRs)

Start: safety check `Windows state: normal`; UI System Off (`suspended` marker);
SAFETY, DECISIONS, DESIGN_SPEC read. Rules: real on-screen tests only for features
that never touch the taskbar or reserved space (bursts <= 2 min); anything touching
the taskbar is dry-run only, the real test waits for the user at the end.

1. Hot Corners page fit + no horizontal scrolling anywhere: DONE (PRs #80-#84).
   * Hot Corners: a small screen picture that scales with the window, the four
     menus in its corners (each at most half its width).
   * Every page: rows wrap (control under its label), sliders and segmented
     controls shrink, packs grid wraps, the uninstall command wraps; below 680 px
     the sidebar is a rail of icons (Search opens the full sidebar over the page).
   * Window: minimum 560 x 440 logical (fits 1080p at 200 %, 1366 x 768 at 150 %);
     first size shrinks to the work area (unit test for 100/150/200 %).
   * Tested: `scripts/test/layout.ps1` (debug `--dev-layout`: every page, 8 cases:
     minimum at 100/150/200 % via WebView zoom, largest text 1.3, 700 px, default,
     1600 px): all fit. The check was shown to catch a deliberately too-wide
     element (negative control; it first missed content clipped by a card, fixed).
     Scaling is emulated with WebView zoom, not by changing Windows' display
     setting (that would resize the user's windows).
   * Shots (`scripts/test/settings-shots.ps1`, privacy-guarded): Hot Corners and
     General in Dark and Light at 560 x 440 and 796 x 796: fit, readable.
2. Modular architecture: DONE (PRs #86-#91). D-070..D-074, SAFETY "Modules".
   * 14 modules (12 built; Custom icons and Custom cursor listed as "later").
     Only the Dock with "Replace the Windows taskbar" hides it; Dock Off = taskbar
     never touched; a dock that keeps the taskbar sits in the work area above it.
   * Settings v2 + migration (the user's v1 file becomes exactly "Full Mac").
   * Tested: Rust matrix 2^14 x 2 on and off + switching pairs, mocked Windows
     (a wrong order is caught: mutation test); frontend matrix 32768 + presets
     (mutation caught); live dry run `modules-live.ps1`: 9 combinations x 6
     checks all PASS, the real taskbar visible throughout.
   * Found by the live test and fixed: switching the dock back on hung the app
     (window created inside a synchronous call; D-074).
   * Home page (presets, module cards, Undo): shots Dark/Light at 560x440 and
     796x796; layout check 10 pages x 8 cases fit.
   * On screen (`scripts/test/dock-beside-taskbar.ps1`, 15 s): Dock On, taskbar
     kept: the dock sits ~14 px above the real taskbar's top edge, taskbar visible.
3. First run + Settings redesign, app named "UI", logo: DONE.
   * Done: new original logo (scripts/brand/make_logo.py: aurora tile, glass pane,
     white U, amber I, spark), icon.ico 16-256, README banner (#94). Name "UI" with
     "System" as subtitle everywhere; UI.lnk, our old "UI System.lnk" renamed only
     if it points at our exe (#95). "Keep these changes?" (15 s) also when a module
     change makes the Dock replace the taskbar; revert restores the old modules
     (#96, modules-live.ps1 PASS). Drawn screen previews (#97). First run: welcome,
     presets with previews or modules one by one, summary, Turn on -> 15 s confirm
     (#98; shots Light/Dark at 560x440 and 796x796 checked). Settings v3: upgrades
     skip the welcome (#99). Splash (#100, splash.ps1 PASS).
   * Style picker on each Home card (#102, styles.test.mjs 78 switches PASS).
     Search across every row, section and card, index read from the Settings
     source (#103, search.test.mjs PASS). Profiles export/import with Windows'
     dialogs, nothing personal, Undo, 15 s confirm (#104-105, profile-live.ps1
     16 checks PASS incl. the real dialog). Keyboard: Ctrl+F/K, arrows (#106,
     keys.ps1 PASS). Light/Dark shots at 560x440 and 796x796 reviewed for every
     new screen; layout.ps1 8/8 PASS after each change.
4. docs/FEATURES.md + README module list: DONE. Both are made from the app's module
   list (app/src/lib/modules.ts, now with each module's options) by
   scripts/docs/features.mjs; `--check` fails when either is stale (mutation
   caught). README: banner, name UI / System, first-run, Modules section (#108-109).
   scripts/test/pure.ps1 runs every Windows-free test in one go: all PASS.
5. Research (docs/FEATURE_IDEAS.md) + new modules, Spotlight-style launcher first: DONE.
   * Research by web search only (no browser, no profile): docs/FEATURE_IDEAS.md,
     14 ideas ranked, possible/partly/not, credits, GPL/AGPL ideas only (#111).
   * Search launcher module built, Off by default (#112-114): Alt+Space (or 3
     other keys), apps, UI settings, Windows Settings pages, calculator.
     launcher.test.mjs PASS; launcher-live.ps1 14 checks PASS (only launcher on,
     dry apply, hotkey freed when off). Dark shots checked; the Light shot was
     skipped by the privacy guard (a browser window was above our stage): retry.
   * Quick notes (right-edge panel) and System monitor (top bar) modules, Off by
     default (#117-118): notes-usage.ps1 6 checks PASS (reading, round trip, 64 KB
     cap, text never logged). They live in the top bar / right panel, which
     reserves screen space, so they were not shown live: part of the final
     real test. Uninstall keeps notes.txt and removes our backups (#116).
6. Production polish + docs/PERFORMANCE.md: DONE (see below).
   * Logs scrubbed of the profile folder and user name; no network use
     anywhere except the update check (#120).
   * Update check, GitHub releases only (#122): unit tests; live check
     logged "No release has been published yet." Settings UI for it: next.
   * Disk incident (2026-12-20): D: filled up (target\debug 29 GB). With
     approval only target\debug was deleted (release build kept). Checked
     after: git fsck no errors, today's files whole (no NULs), AppData JSON
     all parse, uncommitted diff as intended. Dev profile now line numbers
     only, no debug info for dependencies (#121): a fresh debug build is
     about 2 GB; D: 24 GB free. Rule: if D: drops below 5 GB, stop and tell
     the user.
   * Settings > General > Updates: switch, Check now, result, release page
     link (#124-125).
   * Crash recovery (#126-128): panic logged; the watchdog restores, restarts
     UI once, and a second crash within 10 min leaves it Off ("crashed",
     explained in Settings). crash-recovery.ps1 15 PASS; exit-paths
     keep/watchdog/hang PASS.
   * docs/PERFORMANCE.md: all measured states under 1 % of the PC; 60 fps at
     60 Hz with 0 long frames. Debug build (no release before the real test).
     Dock, top bar and hosted modules: measured at the real taskbar test.
   Item 6: DONE (apart from those real-test measurements).

A. Visual README: DONE (#132-139). Demo mode (?demo=1: invented data, never
   calls Rust) + debug-only showcase window drawing the real views over our
   wallpaper with CSS glass; shots copied from that window only (PrintWindow);
   16 WebP images, 0.29 MB, each checked by eye for personal data; README 120
   lines with <picture> light/dark, verified on GitHub (render keeps 8
   pictures, details, tables; raw files and badges 200). Installer says
   "no release has been published yet" and changes nothing (tested).
B. Foundation review:
   1. Behaviour tests: DONE (#141, #142). actions.rs split into plan/perform
      (every action name tested; dry run logs actions and radio toggles).
      scripts/test/behaviour.test.mjs bundles the real views (rolldown) with a
      mocked Tauri bridge: 18 Control Centre tiles, 45 menu rows, 10 hot
      corners, 79 commands wired; restart/shut down/sign out only via a card;
      nothing empties the Recycle Bin. `npm test` (scripts/test/all.mjs) and
      `cargo test --workspace`; pure.ps1 runs both. Gap: Settings controls
      are covered by the wiring check and the styles test (103 switches),
      not by clicking each rendered control (no DOM in the tests).
   2. Shell edge cases: DONE (#143-145). Session/power reasons tracked apart
      (wake on the lock screen stays away); corners pause and grabs drop while
      away; re-check on return; stale full-screen mark cleared by heartbeat;
      high contrast paints glass solid. shell-events.ps1 10 PASS. Table in
      SAFETY.md. Not possible here: a real monitor hot-plug, a real remote
      session, the real high-contrast setting (never changed on this PC).
   3. Security: in progress (#147-#149 merged, PR #150 open). See the top.

Queued (user, 2026-12-20): A. visual README (<=120 lines, <picture>
light/dark, image budget <500 KB PNG/WebP, <4 MB GIF, 8 MB total, demo content
only, every image checked for personal info). B. foundation review:
behaviour tests with mocked calls (one npm test / cargo test), shell edge
cases, security (capabilities, CSP, installer SHA-256, audits, licences). No
release until the real taskbar test is approved.

Queued after A and B (user, 2026-12-20): new modules, each Off by default,
researched first (numbers in DESIGN_SPEC.md), no Apple artwork or Apple
product names in public files:
  1. Notch (extend the existing Island mode): attached notch or floating pill;
     idle time only (always, now and then, hidden until hover; optional
     original mascot eyes); spring morph on hover; now playing from the media
     session (only while playing), volume, brightness, battery, desktops,
     timers, UI's own alerts (Windows does not share other apps'
     notifications: say so); smart-hide like the dock; never blocks clicks
     outside its shape; Settings page; conflicts in DECISIONS.md.
  2. Keyboard shortcuts page: RegisterHotKey only, conflicts warned, reset,
     per-shortcut on/off, Mac-to-Windows cheat sheet.
  3. Updates: Update available card (Settings, tray, notch/top bar), Later
     (daily/weekly/never); Update now = download, verify signature and
     SHA-256, UI Off cleanly, install, restart, restore; roll back on failure;
     signing key outside the repo (path and password in .env, never printed);
     release step (pre-release); mock server test with a tampered package.
  4. Voice control "Sarah": offline only, consent screen, listening
     indicator, memory-only audio, no network, no transcripts; offline engine
     with a permissive licence (model downloaded on enable, checksum); orb in
     our own design (never steals focus); data-driven commands, dictation mode,
     risky commands confirmed (10 s auto-cancel), never deletes files, never
     types into password fields; tests with generated audio and mocks, typing
     only into our own Notepad; phases a-e, each with its own PRs.

## Session 2026-12-19 (safety first; plan: phases 1-5 from the user)

Phase 1, protections: DONE (merged).
* Exit paths wired and burst-tested in dry mode (`--dev-dry-apply`: every safety step,
  taskbar untouched), each < 30 s with a normal safety check after it: confirm
  "Keep UI System on?" (revert, keep), crash, watchdog killed, hang (caught after
  20 s), sign-out to the app and to the watchdog, power loss (RunOnce command
  restores), startup check (restores even while Off). `scripts\test\exit-paths.ps1`.
* A3: the taskbar's space is released with `SPI_SETWORKAREA` (runtime, never saved,
  and without the change broadcast: with our top bar's app bar registered, Explorer
  answers the broadcast by reserving the space again before the call returns,
  measured), maximized windows re-fitted by us; auto-hide is no longer changed.
* Real test approved by the user (`scripts\test\taskbar-space.ps1`, ~100 s total in
  three runs): run 1-2 found the release undone at once (fixed as above); crash ->
  watchdog restore and no-answer -> Off passed in both; run 3 (-Quick) all PASS.
  Safety check normal after each.
* Not tested on screen: re-fitting a maximized window (unit-tested only; the real-test
  budget was used up).
User observations (19 Dec, mid-session), checked in this order:
1. "Taskbar shows with our dock" / "empty strip where the taskbar was": real half
   states of the old auto-hide method (auto-hide applied late or not at all -> hidden
   taskbar still reserving space; Explorer re-showing the taskbar, e.g. the tray item's
   Win+B, before the hook hid it). Fixed: runtime release (PR #62) plus an invariant
   enforced every 2 s while applied (hidden AND released; whichever Explorer undid is
   redone and logged). Real test `taskbar-space.ps1 -Quick -Heal`: PASS (Explorer's show
   and recompute both undone within 3 s). Real-taskbar time used today: ~113 s of 120.
2. Ways to reach Settings and the switch with the taskbar hidden: DONE. Start menu and
   desktop shortcuts ("UI System.lnk", created only if missing, removed only if they
   point at our exe; Settings > General > "Opening UI System"; `--add-shortcuts`), a
   tray icon (left click: Settings; menu: Settings, Turn UI System Off), a UI System
   icon in the dock (before the separator) and a power icon in the top bar (menu:
   Settings, Turn UI System Off). Both bar icons can be hidden in Settings.
3. Browser left click -> profile menu: DONE. With two or more windows in two or more
   profiles, a left click on Chrome/Brave/Edge/Vivaldi/Opera shows one row per profile
   (picture + short name, no titles; "(…)" parts and e-mails dropped); a click brings
   that profile's window forward, again for its next window. Tested on screen with
   made-up profiles only.
   * Found on screen and fixed: every dock menu was limited to the room BELOW the
     dock (~36 px) and showed one row with a scroll bar; now the room above it.
4. Dock pops out too early (19 Dec, 2nd message): DONE. Reveal only within N physical
   px of the edge (default 8, Settings > Top Bar > Reveal zone, 2-20), dwell 0.15 s
   (both delay sliders), corners (max(16, 2N) px) left for hot corners, same for the
   top bar and left/right docks; the dock stays out while the cursor is on it.
   * Root cause of the stray pop-outs found by the new test: a slid-away dock never
     sent its empty window region (the "unchanged" check compared against "", which IS
     the empty region's key), so an invisible rectangle stayed clickable over the
     windows below and pointer moves there brought the dock back. Fixed.
   * `scripts\test\reveal.ps1` (dry, own covering window, moves only the cursor,
     stops if the user moves the mouse): 6/6 PASS.
5. Scroll bars (19 Dec, 3rd message): DONE. None anywhere (global CSS); lists still
   scroll by wheel, touch, trackpad and keys; long lists fade softly at an edge with
   more beyond it (`.uis-scroll`, CSS scroll timeline: no fade when it all fits).
   Checked on screen: Settings pages, dock menus.
Screen-test tooling (debug builds only): `scripts\test\stage.ps1` (busy backdrop with a
drawn Notepad, raised once without focus), `scripts\test\shot.ps1`, `--dev-uncover on`
(bars ignore covering windows and full-screen reports), `--dev-page <id>` (Settings
page). The screenshot session only shoots when sampled points show the stage or UI
System (never the user's windows). Debug builds are now GUI programs too: as console
programs Windows Terminal opened a window for every launch.
* Phase 2 (Light/Dark/Auto): DONE, PR #65 (it holds all of #59; closing #59 itself
  was not allowed from here: the user can close it).
* Phase 3 (research): DONE, DESIGN_SPEC §13. Magnification curve fitted from 143 video
  frames (peak 1.33, reaches 1.0 at 3.4 pitches -> default range 1.5 -> 1.7); Apple's
  spring formula verified from its own example; sizes, menu bar, Liquid Glass facts
  with sources, each marked verified or estimated. Apple's HIG pages render in the
  browser and could not be read by the fetcher (no image search was needed: the
  numbers came from text pages and the video).
* Phase 4 item 1, dock magnification: DONE. Grow/shrink on a critically damped
  spring (w = 42 /s, fitted to the video) in the page and the native glass tracker
  alike, velocity kept when leaving and re-entering; default range 1.7 (§13.1).
  `scripts\test\magnify.ps1` (dry, over the backdrop, cursor only): sweep 541 frames,
  median 16.70 ms, worst 16.8 ms, 0 slow; both end icons magnify fully with their
  tooltips, nothing clipped, thickness constant; after leaving the region and the
  picture are back to rest exactly (difference 0.0). The `--dev-frames` timing now
  works in `tauri build --debug` builds (it was gated on Vite's dev mode).
* Phase 4 item 2, glass: DONE (this pass).
  * Found: the screenshot backdrop was a tool window, which DWM's backdrop (what the
    glass blurs) leaves out, so shots showed the glass clear and sharp. Checked over
    an ordinary window: the blur works (an orange disc behind the dock is smeared;
    the faint stripes left are the user's Blur 22 of 24, which lets ~8 % of the
    sharp view through by design). The backdrop is now an ordinary window; shots in
    Dark and Light show the dock, menus and Settings blurring it properly.
  * New: Top Bar > "Show top bar background" (macOS 26's "Show menu bar
    background"): frosted glass behind the bar on the desktop too. Default off (clear
    over the desktop, frosted over windows, as before). Light over the stripes: the
    app name, status icons and clock read clearly with it on.
  * Every diagnostic shot now goes through a privacy check first (one diagnostic
    without it caught the user's terminal: deleted at once, never viewed further).
* H (roadmap): DONE, docs/ROADMAP.md (17 Mac features, possible / partly / not
  possible, ordered by use).
* Scaling pass: not done on screen on purpose: it means changing the Windows display
  scaling, which resizes the user's open Chrome/Brave/Terminal windows. Geometry that
  depends on scaling is unit-tested instead (edges.rs zone at 100-200 %).
* E (hot corners): DONE. corners.rs watches the cursor; each top bar registers
  its monitor's corners. Rest 0.5 s (Settings > Hot Corners: 0.2-1.5 s) within 3 px
  of the exact corner. Quiet while a mouse button is held, under a full-screen app,
  and where two monitors meet; once per visit. Sleep shows "Going to sleep - move
  the pointer away to cancel" and waits 1 s more. Defaults: TL Nothing (the
  screensaver, G, is not built yet), TR Start, BL Sleep, BR Window overview
  (Windows' Task View until F). Also: Show desktop, Notification Centre, Controls,
  Desktops strip, Lock. Corners beat the dock and edges (reveal zones keep 16 px
  corners free). Test: scripts/test/corners.ps1 (7/7; under --dev-dry-apply the
  corners only log, so nothing ever really sleeps or opens). Screen-checked:
  Settings page in Light and Dark, sleep note.
* F (window overview): DONE. Hot corner bottom right (default) opens it on that
  monitor: this desktop's windows there, live (DWM thumbnails), shrunk by one
  factor into rows (lib/overviewLayout.ts), flown in and out on a critically
  damped spring (w = 18/s x speed); blurred, dimmed wallpaper behind; shadows;
  accent ring + app name on hover. Click a picture: that window comes forward.
  Empty click, Esc, or a 1 s rest on empty space: closes. Windows themselves are
  never moved, resized or minimized. Thumbnails sit in a see-through native
  window above the page (DWM draws thumbnails under WebView2 content), which lets
  clicks through. Found while testing: the page laid out against its hidden
  10x10 size -> now the monitor's size. Tests list only "UI System" windows (no
  user windows in shots). Checked: open, mid-flight, hover, empty, rest-close,
  close, in Light and Dark; corners 7/7.
* G (screen saver): DONE. Hot corner top left (default) shows the wallpaper with
  the date and a large clock on every monitor (saver.rs + views/Saver.tsx). Any
  key, click or pointer move (after 0.7 s) ends it; Settings > Hot Corners >
  "Screen saver: require password" (default on) then locks with Windows' own lock
  screen (LockWorkStation), never a password box of ours. No
  SetThreadExecutionState: Windows' screen-off, auto-lock and sleep timers run as
  usual. Tests (--dev-dry-apply) log "would lock" instead. Checked on screen; log:
  on -> off, would lock (dry run). Corner test now 7/7 with TL = screen saver.
* Item 4 (Settings), first pass: DONE. Screenshot review of all 9 pages in Light
  and Dark found: (1) the big "UI System is On" card repeated on every page,
  taking a fifth of the view -> full card on General only, a compact On/Off
  switch at the foot of the sidebar everywhere else; (2) a page opened at the
  previous page's scroll position (titles cut off) -> each page opens at its
  top; (3) Hot Corners' right-hand menus clipped -> menus shrink with their
  column. Re-shot: fixed in both modes.
* Phase 5 quality gate (19 Dec): shots in Light and Dark over the busy backdrop +
  test Notepad, compared with the video's crops (reference/zoom):
  * Dock: glass 110 px, visible icon 70 px -> 0.64 of the height; video 30/44 =
    0.68 (DESIGN_SPEC 1.1). Matches. Glass colour differs only by the user's own
    overrides (blur 22, opacity 0.32).
  * Dock menu, system menu, battery, Trash, profiles: same structure as the
    video (dark translucent glass, inset hairline separators, rounded, shortcuts
    right-aligned, dimmed info rows); backdrop fully blurred inside the boxes.
    Light mode equally clean.
  * Settings: all 9 pages; 3 defects found and fixed (PR #73).
  * Overview and screen saver checked on screen (PRs #71, #72).
  * Every burst under 2 minutes; safety check "Windows state: normal" after each;
    UI System left Off.
* D (polish): DONE.
  * Settings icons (#75): our own glyphs (no Apple assets), one PageTile for the
    sidebar and the page headers. Checked at 20 and 44 px in Light and Dark; two
    thin outline glyphs (Top Bar, Top Right) made solid after the first look.
  * Control Centre vs the video (reference/zoom/ccopen.png, macOS 26): ours was
    the older one-box design. Now: no box, every control its own floating glass
    (the same frame as the Controls); capsules with a round disc (white with the
    accent glyph when on, clear glass when off) and two-line labels; a wide Sound
    tile with a thinner slider; round buttons (name on hover). Content stays
    Windows' own. "Notifications" was cut off -> columns 64 -> 70 px. Checked in
    Light and Dark.
  * Deliberate differences: no "Edit Controls" pill (nothing to edit in this
    panel; the Controls popup has its own editing), no Now Playing / AirDrop /
    Focus / keyboard brightness (no Windows equivalent here), no privacy pill on
    top (UI System's privacy indicator lives in the top bar).
* Owed: the real taskbar test (maximized windows refit) - needs the user's OK; not
  run on 19 Dec by request. Remind the user.
* Housekeeping (19 Dec, late):
  * PR #59 was already closed; a "superseded by #65" note added. Local branch
    `change/appearance-20261217110855` kept: safe `git branch -d` refused (not
    fully merged; no -D by rule).
  * Privacy check of current files (no history rewrite): no tokens or keys, no
    personal email, no Windows user name, computer name or real name, no
    user-folder or local project paths, no company names. The only
    secret-like hits are the scripts that read GITHUB_TOKEN from the ignored
    `.env`. `.env`, `reference/` and videos are gitignored and untracked.
  * Commit authors in history: 1 commit with the noreply address, 75 with a
    personal Gmail address. GitHub wrote that address itself when
    `ship.sh` squash-merged (squash commits take the token owner's primary email).
    A rebase merge (#77) kept the noreply author, but GitHub then put that
    address in the committer field. Fixed going forward: `ship.sh` fast-forwards
    main to the PR's own commit (no force), and GitHub marks the PR merged by
    itself, so author and committer are both noreply. The API merge is only a
    fallback. The old commits stay; changing them needs a history rewrite the
    user ruled out. The user can also turn on GitHub's "Keep my email addresses
    private" setting.
  * README: "Known limitations" (unsigned, so SmartScreen and antivirus may
    warn; tested on Windows 11 only; what Windows does not allow).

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

0. Research: done (DESIGN_SPEC §11).
1. Four-circles panel: done. Tested: floating pieces and haze (screenshots), remove,
   add, rearrange, Glass/Normal, brightness reads the display. Wi-Fi and Bluetooth hide
   on this PC (no adapters), so their switches are untested here.
   (was:) Four-circles panel: floating glass circles/tiles (Wi-Fi, Bluetooth, sound,
   brightness, now playing, more), no panel box, soft blur fading out with no edge;
   Glass/Normal style switch; plus circle to add; remove and rearrange.
2. Corrected by the user: only the four-circles panel is box-less. Network, sound,
   notifications and every other popup are a rounded glass box (system blur inside the
   box only, sheen and bright inner edge) with glass icons. Screenshots over open
   windows confirmed all four. The bell opens our box with Windows' notification
   center and settings (only packaged apps with that permission can read
   notifications, so we do not list them).
3. Dock: done. Measured over our own striped window: Frost 0 leaves stripe contrast
   63, Frost 22 6.5, 24 none (below 24 a little of the sharp view shows through; that
   is the Clear-Frosted slider). Soft native shadow (Shadow slider; at 1, white below
   the dock darkens 255 -> 195 fading over 12 px). Icons evened out (visible part 86 %
   of the tile), per-app size from the icon's menu (tested Larger Icon, then reset).
   New glass trash drawing (empty/full). Its menu only opens the Recycle Bin: the
   Empty option and its native command are removed.
3b. Top-bar drop-downs: done. Every popup except the Controls is one native glass box
   (glass.rs: any corner radius, anti-aliased, blur inside the box only, rim, sheen,
   soft shadow); rows and cards inside follow the box's curve. Clear gap below the bar
   (10 px default, measured from the bar's bottom edge; the desktops strip too) and
   from the screen edges; the cursor crosses it freely (popups close on focus loss
   only). Size zooms all drop-downs and the Controls; small screens: boxes never
   taller than the room below the bar (they scroll). Settings > Top Right: live
   preview, size presets + slider, gap, blur, transparency, edge shine, reflections,
   shadow, corner curve, Controls style, top bar icons and panel controls (show, hide,
   reorder), Reset to Default.
   * Tested: screenshots at Small, Medium, Large over an open window (boxes and the
     Controls), strip gap. Fixed on the way: glass box re-measured when panels load
     data later; the Controls measured with zoom.
   * Not screenshotted: the Top Right page itself (the user was using the Settings
     window at the time; not disturbed).
   * Fix to #50: the dock's icon measuring could not read the pictures (asset
     protocol = other origin), so icons were not evened out until now (CORS load).
4. Desktop strip: done. Each card shows that desktop's wallpaper (its own picture
   from Windows' per-desktop setting, else the shared one, else the solid colour;
   shrunk in memory with WIC, kept only in this process) and, once the strip has
   dropped, a live DWM thumbnail of the window in front on that desktop (Windows draws
   it into our window; no pixels are copied or saved). Minimized windows don't count;
   an empty desktop shows only its wallpaper. No app logos.
   * Tested: 4 desktops, per-desktop wallpapers; preview of Brave on another (cloaked)
     desktop; my own Notepad on the current desktop appears when restored and not when
     minimized; previews gone when the strip closes.
   * Windows can't: round the corners of a DWM thumbnail or move it with a CSS
     animation, so previews appear after the drop and leave before the lift, square.
5. Settings redesign: done. The window is our native glass (real blur, tint, edge
   light, reflection, soft shadow) with a 22 px curve in a clear margin that resizes
   it (Windows' acrylic is off: it caps corners at 8 px); maximized = square. Inset
   glass sidebar (concentric 13 px) with a search field (page names + keywords);
   44 px page icons in every header; cards and segmented controls with sheen, bright
   top edge and concentric curves. Settings for the round's features: Dock (glass,
   shadow, icon size), Top Right (drop-downs, controls, icons).
   * Tested: screenshots of General and Top Right over the desktop.
   * Not tested by click: the search field (you were using the PC; the test's safety
     check refused to type), resizing from the margin.
6. Quality: done (as far as this PC allows).
   * Motion, measured: debug builds take `--dev-frames <ms>`; every window times its
     frames and logs median / p95 / worst / frames over 1.5 refreshes. On this 60 Hz
     screen: idle, dock reveal + magnification sweep, and desktops strip drop all
     ran at 16.7 ms median, worst 16.9 ms, 0 slow frames in every window (dock,
     top bar, popup, Settings).
   * Sharpness to 8K: all drawing is CSS/SVG or native glass (scaled by the window's
     DPI); wallpapers in the strip are shrunk to card width x device pixel ratio; DWM
     previews are native. Limit Windows sets: most apps' icons exist only up to
     256 px, so dock icons larger than 256 physical px (e.g. 8K at 300 %) are
     slightly upscaled.
   * Not tested: 100-200 % display scaling (needs a change to your display setting
     while you work; ask first) and refresh rates above 60 Hz (this screen is 60 Hz).

## Queued after the next round (from the user, 17 Dec), in this order

A. Chrome/Brave dock popup: done. For browsers (Chrome, Brave, Edge, Chromium,
   Vivaldi, Opera) the dock menu lists one row per profile: its picture and a short
   name (no "(...)" parts or e-mail, at most 18 letters); never window or tab titles,
   even when the profile lookup is slow (then one row with the browser's name). The
   row with the window in front is ticked. Click brings the profile's most recent
   window forward; when one of its windows is already in front, the next one (fixed
   order), round and round. Other apps' window rows: the title without the app's
   name after it, at most 40 letters.
   * Tested: menu with made-up profiles (Work, Personal, Other Windows) on screen, no
     titles; cycling logic (src/lib/cycle.ts) visits every window and comes back.
   * Not tested by click on real browser windows (you were using Brave; real profile
     names may not go into screenshots).
B. Right edge panel (Notification Center): done. Rest 0.4 s (Settings > Top Bar:
   on/off and 0.1-1.5 s) on the right edge, between the bar and 56 px above the bottom
   (corners left free for hot corners) -> a glass box against the edge below the bar:
   time and date with London / New York / Tokyo, Notifications (Windows' own list and
   its settings: unpackaged apps cannot read notifications), a month calendar (locale's
   first weekday, today marked, previous / next / Today), Now Playing. It comes out
   without taking the keyboard from the app in front; moving away closes it (0.28 s
   grace). Not while a mouse button is held (edges.rs `free_hands`), not over a
   fullscreen app, off when the dock is on the right.
   * Tested: rest at the edge opens it (screenshot); moving away closes it.
   * Not tested: holding a mouse button at the edge and a fullscreen app (both would
     need input into your own windows).
C. Grab to switch desktops: done (grab.rs). On the empty desktop (wallpaper; not an
   icon: checked with UI Automation off the hook thread, unsure = leave it alone), hold
   the left or right button still (5 px) for 0.35 s (setting 0.2-1 s) -> our closed hand
   (own art, assets/grab-cursor-*.png); each 8 % of the screen width dragged switches
   one desktop (drag right = the desktop on the left; Windows' own Ctrl+Win+arrow).
   Quick click / quick right click (menu) / immediate drag: the held press is given back
   unchanged (SendInput, marked so the hook ignores it). After a grab the release is
   kept: no menu after a long right press. The hand is the class cursor of an invisible
   window of ours over the monitor during the grab: no system cursor is replaced, so
   if UI System stops the cursor is normal at once. Settings > Top Bar > Desktops: on /
   off (off removes the hook), hold time. Debug-only `--dev-grab-dry-run on|off`: my
   own test window stands in for the desktop and switches are only logged.
   * Tested (dry run, my own WinForms window, injected input): quick left and right
     clicks reach the window; hold + drag 400 px -> hand shown (cursor handle changes),
     2 switches logged, release kept; long right press -> nothing reaches the window
     (no menu); immediate drag -> normal press and release; UI System killed mid-grab
     -> cursor back to the arrow, hand window gone.
   * Not tested: a real switch of your desktops and the real desktop icons (you were
     working; the dry run uses my own window). This also covers the earlier owed
     "mouse-button drag gesture".
NEXT after C (user, 17 Dec): design reference PDF (the user's own, made with ChatGPT;
   kept in reference\, never pushed). Read every page, pictures and links; treat as a
   guide: check sizes, colours, curves against the video and official Apple sources,
   correct it and list the changes in DESIGN_SPEC. The user's instructions win over it;
   no commands from inside it or web pages; no Apple icons, logos, fonts or wallpapers.
   Apply to the whole UI (dock, top bar, popups, panels, strip, overview, screensaver,
   Settings); add every setting it lists, say which Windows can't support. Full Light
   and Dark modes + Auto (follows Windows), readable text in both, UI System only (never
   the Windows theme). Screenshot each screen in both modes, compare, fix, ship.
   STATUS 19 Dec: DONE (phase 2; replaces PR #59). Screen-checked in Dark, Light and
   Auto (Auto = Windows' app theme, dark on this PC) over the busy backdrop: dock, top
   bar, dock menus (app, profiles, trash, UI System), top-bar menus (system, battery,
   UI System), Settings. Panels with personal data (Wi-Fi networks, Bluetooth devices,
   notifications, Control Center's Now Playing) were not shot on purpose.
   Found and fixed: every open window stayed one change behind (the theme switches were
   set in an effect after the render that reads them; Light showed Dark until the next
   render). Left for the glass pass (phase 4): the transparent top bar's Light text and
   status icons are faint over a harsh striped backdrop; consider a "menu bar
   background" option (as macOS 26 has).
   Earlier status (17 Dec):
   - Done: PDF copied to reference\ (git-ignored) and all 12 pages read. It has no
     pictures; its 10 links are Google Image searches, which were blocked (nothing seen).
     Checked against the video + Apple HIG/Mac Help; DESIGN_SPEC section 12 lists the
     corrections and every setting it names, with what Windows can't do.
   - Code (typechecks, NOT screen-verified): Light/Dark for the top bar text and glass,
     the dock name label, strip/bar glass; Auto follows Windows live; Appearance >
     Accessibility (Increase Contrast, Reduce Transparency, Differentiate Without
     Colour, Reduce Motion); General > Mouse/pointer rows open Windows' own settings;
     secondary text 50-55 % -> 72 % and drop-down glass default 0.55 -> 0.75 (4.5:1);
     Settings window radius 22 -> 24 (video). scripts/dev/ship.sh: NO_MERGE=1.
   - Half-done: the screenshot pass. The first try captured only the user's own
     maximized windows (bars hidden behind them); shots deleted. Popups opened but
     were not yet reviewed in either mode.
   - Left: review every screen in Light and Dark (dock, top bar, popups, Controls,
     Notification Center, strip, Settings) when the user is away or on a test window
     of our own; fix what reads badly; then merge the PR. Overview and screensaver
     follow the same theme when built (F, G).
   NEXT STEP: check out the "appearance" branch, restart the app, then screenshot it in
   both modes (devpatch appearance.mode), then fix and merge.
D. Polish: research macOS icons, menus, panels; make ours consistent (own art).

## Queued after that (from the user, 17 Dec)

E. Hot corners (new Settings page). Defaults: TL screensaver, TR Start, BL sleep, BR
   window overview. Each changeable/off: Start, screensaver, sleep, lock, overview,
   show desktop, control center, notifications, desktop strip, any app. Rest in the
   exact corner ~0.5 s (1 s for sleep with a visible cancel); never while clicking,
   dragging or fullscreen. Corners win over edge panels and the dock.
F. Window overview: live thumbnails of this desktop's windows (no minimizing/moving);
   click opens; empty click / Esc / 1 s rest on empty space closes.
G. Screensaver: large clock and date over the wallpaper on all monitors; "Require
   password" on by default = real Windows lock on exit (never our own password box);
   never block auto-lock or sleep.
H. docs/ROADMAP.md: Mac features we lack, marked possible / partly / not possible,
   ordered by usefulness. Do not build.
Testing: never actually sleep or lock; use a dry-run mode.

Still owed from the previous round: the quality pass at 100-200 % scaling (the drag
gesture is item C).

## Testing notes

* The user is active on this PC: test scripts wait for 3 s of no input, hold the cursor
  only during the test, restore it, and click only when the window under the cursor is
  UI System's own (root window owner check).
* Never switch, create, close or rearrange the user's virtual desktops in tests.
* Config changes for tests go through the debug-only `--dev-config-patch` and are
  reverted afterwards. Layout checks that would show the user's own data (browser
  profiles, window titles) use made-up data through the debug-only `--dev-popup`.
* PowerShell variable names ignore case: never use `$y` and `$Y` in the same script.

## 2026-12-18: taskbar incident and safety setup
* Incident: the saved auto-hide "original" was replaced by UI System's own state (re-captured after each restore while Explorer still reported ON), and the Run entry restarted UI System at logon. Fixed in #60: the original is pinned. Windows was restored, and the originals were recorded in `%APPDATA%\UISystem-Originals`.
* Added `docs/SAFETY.md` and `scripts/safety-check.ps1`. The check passed at the start and end of the session.
* UI System is switched **Off** (suspended marker). Its Run entry stays but exits at once while Off.

### Left to do (in order)
1. Finish the branch `wip/safety-exit-paths` (local only, untested). Wire `confirm.rs` (mod + `Win32_UI_Controls` feature), call `ask_to_keep` at start and in `turn_on`, and pass the watchdog path to `mark_applied`. Add the startup `recover_if_dirty` at the top of `lib.rs` run and `safety::end_session()`. Then build, run the unit tests and do the exit-path bursts (taskkill only, at most 2 min, safety check after each).
2. Optional (A3): release the work area without the persistent auto-hide (`SPI_SETWORKAREA` without saving). The burst test was blocked; it needs the user's go-ahead.
3. Then part B: PR #59, queued requests D-H, the scaling pass, design/glass/Settings polish.
