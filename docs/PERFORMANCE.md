# Performance

Targets: smooth at the display's refresh rate, idle processor use under 1 %,
little memory. Measured on 2026-12-20 with `scripts\perf\run.ps1` (each
scenario is one short burst; UI is Off before and after).

**What is counted:** UI's own process tree only: `ui-system.exe`, its watchdog
and its WebView2 processes, found by parent process id. Processor use is a
share of the whole PC, as Task Manager shows it. "One core" is the same time
as a share of a single core, the stricter number for small laptops. Memory is
Task Manager's "Memory" column (private working set), summed over the tree.

**Test PC:** 28 logical processors, 60 Hz display.

**Build:** the debug build of today's code. Its Rust process is unoptimized,
so these numbers are an upper bound. The WebView2 processes, which use most
of the time, are the same in both builds. Release numbers come after the real
taskbar test, because no release is built before it is approved.

## Results

| State | Processor, whole PC (avg / busiest second) | One core (avg) | Memory |
|---|---|---|---|
| UI Off, Settings closed | nothing runs (the app quits) | 0 % | 0 MB |
| UI On: launcher, screensaver and browser profiles, idle | **0.03 %** / 0.63 % | 0.8 % | 95 MB |
| Launcher open, idle | 0.18 % / 0.66 % | 5.1 % | 159 MB |
| Notch closed, idle (2026-12-21, blinking eyes on) | 0.04 to 0.05 % / 0.55 % | 1.1 to 1.5 % | 143 MB |
| Notch closed, idle (2026-12-21, round 2: date, face, 15 pages) | **0.03 %** / 0.28 % | 0.7 % | 161 MB |
| Everything a person had on, untouched and still (2026-12-22, 8 s) | **0.05 %** | 1.35 % | 156 MB |
| Notch closed at rest (2026-12-23, new eyes) | **0.06 to 0.17 %** | 1.6 to 4.6 %, without eyes 0.4 % | 150 to 160 MB |
| Notch closed, a song plays: aurora (2026-12-23, `song-live.ps1`) | 0.53 % | 14.8 %, before 20.6 % | 176 MB |
| Notch closed, a song plays: aurora and eyes | 0.74 % | 20.8 %, before 30.5 % | 214 MB |
| The same in busier stretches (moving, or music with nodding eyes) | 0.1 to 1 % / 5.6 % | 3 to 27 % | 57 to 205 MB |
| Settings open, idle | 0.14 to 0.27 % / 1.47 % | 3.8 to 7.6 % | 166 to 212 MB |

All states are well under the 1 % target. Of the Settings idle time, UI's own
process used 0.36 % of one core. The rest was WebView2: renderer 3.3 %,
GPU 1.9 %, browser 1.8 %.

### Frames

Settings, timed with `requestAnimationFrame` for 1 s idle, then for 4 s while
it switches page every 0.4 s and scrolls smoothly:

| | Frames per second | Median | 95th percentile | Worst | Long frames |
|---|---|---|---|---|---|
| Idle | 60 | 16.7 ms | 16.8 ms | 16.9 ms | 0 |
| Switching and scrolling | 60 | 16.7 ms | 16.8 ms | 16.9 ms | 0 |

A "long frame" is a gap over 1.5 times the usual one, that is, a frame the
display showed without a new picture. None were seen at 60 Hz.

### The notch opening and closing (22 Dec 2026)

`scripts/test/pages/motion.js` in the test browser, 1920 x 1080, 12 openings of 8
pages each way, background Aurora. "Bare": how much of the moving glass has no
background over it, so that Windows' black shows.

| | Before | After |
|---|---|---|
| Bare while opening, after 50 / 100 ms | 80 % / 46 % | 0 % / 0 % |
| Bare while closing | 84 to 100 % | 0 % |
| Opening: average / 95 % / 99 % of the frames | 16.8 / 17.4 / 28 ms | 16.7 / 16.8 / 16.9 ms |
| Opening: worst frame, dropped frames | 141 ms, 11 of 280 | 17 to 50 ms, 0 to 2 of 275 |
| Closing: 99 %, dropped | 18.3 ms, 0 | 16.8 ms, 0 |

The cause: the background's box took the size of the new state at once (closing)
and faded in for 320 ms (opening), while the glass was on its way on its own
clock. Now it lies still at both sizes and only the outline moves over it; the page
is built and painted before anything moves. The one slow frame left is the first
picture of a song's cover. Not yet measured: the glass itself, on a real screen.

### Everything that moves (25 Dec 2026)

`frames-live.ps1`, the real app (debug build) over our own stage, 60 Hz: 2 seconds from the start of each movement.

| Movement | Late frames | Longest between two |
|---|---|---|
| Notch at rest; Attached and Mac Notch open and close | 0 | 17.2 ms |
| Full Notch opens and closes, five times each | 3 of 1,204 | 50.0 ms |
| Music page in use (sound bars moving), Music to shelf | 0 | 16.9 ms |
| Dock and top bar hide and show | 0 | 16.8 ms |
| Control Centre, window overview | 0 | 16.9 ms |

The Full Notch's late frames did not come back at the same movement when it was measured four times more (7 of 8 without
any), so they are the PC's (other work ran beside it), not a step of ours that takes too long.

Settings (`settings-open.ps1`): first seen 0.64 to 0.85 s after the click (debug build; most of it is the web view
starting), no black frame. There was empty glass for 50 to 340 ms and then the whole page at once; now the page paints
first, unseen, and is there 80 ms after its glass, in a soft fade (one opening measured).

## Live wallpaper (21 Dec 2026)

`scripts\test\wallpaper-live.ps1 -Measure 15`, debug build, one 1920 x 1080
screen at 60 Hz, 28 threads. Processor use of the whole app, web views included:

| | Of the whole processor | Of one core | Memory (private) |
|---|---|---|---|
| Aurora, 30 pictures a second | 0.07 % | 2.1 % | 109 MB |
| Own video, 1080p at 60 | 0.26 % | 7.3 % | 242 MB |
| Resting (windows cover the screen) | 0.004 % | 0.1 % | 111 MB |

About 90 MB of the memory is Settings' and the web view's, there without the
wallpaper too. The desktop's own window answered within the limit of 100 ms in
40 of 40 tries while it played. Not measured: what the graphics chip uses.

## Not measured yet

These are measured during the real taskbar test, which needs approval:
- The Dock and the top bar. They are always on screen, so their idle cost
  matters most.
- Hot corners and the right-edge panel (hosted with the top bar).
- A release build.

Command, while UI runs with them on (the app's process id from Task Manager):

    powershell -ExecutionPolicy Bypass -File scripts\perf\measure.ps1 -AppPid <pid> -Seconds 60 -Label "full set"

## Follow-ups
- Settings idle: WebView2 still uses 4 to 8 % of one core with nothing
  moving. Find out what it repaints.

## How to run

    powershell -ExecutionPolicy Bypass -File scripts\perf\run.ps1 -Scenario settings|tray|frames|on

`frames` and `on` use debug-build test hooks; `on` runs dry (the taskbar is
never touched) with only modules that show nothing until used.
