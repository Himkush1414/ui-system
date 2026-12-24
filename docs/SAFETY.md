# Safety

Windows must always come back exactly as it was. This file is the rulebook.

## What UI System changes
| Change | Kind | Restored by |
|---|---|---|
| Taskbar windows hidden (`SW_HIDE`) | runtime only | `restore_all`; Explorer also forgets it at sign-out and reboot |
| Taskbar space released (`SPI_SETWORKAREA`, not saved, no broadcast; maximized windows re-fitted) | runtime only | `restore_all` reserves it again and re-fits maximized windows; Explorer recomputes it at sign-in |
| Taskbar auto-hide (`StuckRects3`) | **no longer changed** (it was until Dec 2026) | `restore_all` still puts back the pinned original if it differs |
| Top-bar strip reserved (AppBar) | runtime only | removed on exit; Explorer drops it with the window |
| `HKCU\...\RunOnce\UISystemRecovery` (logon safety net) | ours, only while applied | every successful restore; Windows deletes it when it runs |
| `HKCU\...\Run\UISystem` (Start with Windows) | persistent, ours | Settings switch; uninstaller |

Wallpaper, desktop icons, theme and cursor are only read, never written.

## Modules
Every feature is a module (docs/FEATURES.md). Only the **Dock** module, with its
own "Replace the Windows taskbar" option, ever hides the taskbar; with the Dock
Off the taskbar is never touched, whatever else is on (a dock that keeps the
taskbar lays out in the work area, beside it). Switching modules goes through
`modules.rs` `reconcile()` in a fixed order: the taskbar comes back before the
dock goes, and the dock exists before the taskbar hides. Turning a module off
removes everything it added (windows, the grab hook, hot corners, watched edges,
app bar registration, the notch's window and its shadow, the media, timer and
notification watchers, open overview or screen saver). UI System Off runs the
same path for every module. Tests: the matrix in `modules.rs` (all 2^15
combinations x the taskbar option, against a mock of Windows),
`scripts/test/modules.test.mjs` (the frontend side) and
`scripts/test/modules-live.ps1` (eleven combinations in the running app, dry).
`scripts/test/notch-live.ps1` checks the notch alone: clicks beside its shape and
on its shadow reach the window below, it never takes the focus, and Off leaves
no window, shadow or watched edge.
`scripts/test/wallpaper-live.ps1` checks the live wallpaper behind the open
windows: below the icons, clicks pass, Windows' wallpaper setting the same byte
for byte, nothing left after Off or a sudden end. It only ever takes pictures of
our own window.

`scripts/test/clipboard.ps1` runs the clipboard history on a clipboard of the
test's own (a separate window station), never the person's.
`scripts/test/notch-drop.ps1` drags out of the notch: nothing is pressed or let
go unless a window of the test is under the cursor, with the test's own stage
behind everything, and only when the PC has rested for 20 seconds.

## Originals
`%APPDATA%\UISystem-Originals\` was written once on 2026-12-18 by
`scripts\safety-check.ps1 -CreateOriginals`, while Windows matched the
pre-UI System baseline byte for byte. It holds `originals.json` and `.reg`
exports of every key we touch or read. The files are read-only and are never
overwritten, and the uninstaller never touches this folder. Original auto-hide:
**off**.

## Safety check
`powershell -ExecutionPolicy Bypass -File scripts\safety-check.ps1` (use `-Start` at session start).
Read-only. It passes only if: no UI System process is running, the taskbar is
visible, auto-hide (live and registry) equals the original, every work area is
the monitor minus the taskbar, desktop icons are shown or hidden as originally
with the same count, the backup is not marked applied, and the logon safety net
is not left armed. The last line is
`Windows state: normal` only when every check passed. Run it at the start and
end of every session, and after every test burst.

## Exit paths
| Path | Status |
|---|---|
| Off switch, quit, Ctrl+Alt+Shift+R | restore via `restore_all` (done) |
| Crash / kill of the app | watchdog restores (done); the crash is logged (panic hook, no personal data); an unexpected end while On (non-zero exit, no Off marker) starts UI again once (`--autostart --after-crash`); a second one within 10 minutes leaves UI Off with marker `crashed`, and Settings says why (`crashes.json` holds the times; done) |
| Kill of the watchdog | app restores, starts a new watchdog (done) |
| Hang | the app writes a heartbeat every 2 s, but only while its main thread and every page answer; more than 5 s without one while UI is On: the watchdog ends the app, restores, leaves UI System Off and logs why (25 s while starting and after sleep). Live: `self-click.ps1 -Stuck`, 8 s |
| Sign-out / shutdown / reboot | `WM_ENDSESSION` in the app's hub and in the watchdog: quick restore (done); nothing persistent is left anyway |
| Power loss | `RunOnce` safety net runs `ui-system-watchdog --recover-if-dirty` at the next logon, and every app start checks too, even while Off (done) |
| Turning on by hand | "Keep UI System on? Reverting in 15 s" (native dialog on its own thread): only Keep keeps it; timeout, Revert, Esc, close or a failed dialog turn it Off (done) |

While applied, the hub checks every 2 s that the taskbar is hidden and its space
released, and redoes whichever part Explorer undid (no half state: never the taskbar
beside the dock, never an empty strip where it was).

## Starting (starts.rs)
What was On when Windows was last shut down is On again after sign-in, without a
question. Off stays Off. Starting with Windows is a choice of the user, off at first.
* **Never by themselves:** the Dock in the taskbar's place, and the Top Bar (it reserves
  a strip of the screen). They are held back, the dock itself stands beside the taskbar,
  and one dialog asks for them: no answer in 15 s and they stay away. "Always bring it
  back" (Settings > General, "Bring everything back at the start") is the user's own
  permission; after a crash it asks all the same. Home shows what still waits.
* **Loop guard:** a start that neither runs for 2 minutes nor ends properly is a bad one.
  After two in a row the next is Off (marker `starts`), with Settings open to say so.
  The same when the watchdog ended it (`hung`, `crashed`): said once, then nothing starts.
* Tests: `starts.rs` plays restarts; `scripts/test/starts-live.ps1` does it with the app.

Crash restart test: `scripts\test\crash-recovery.ps1` (dry run; the restarted app gets
`--dev-dry-apply` too; in other dry tests a kill is never restarted unless the test sets
`UIS_TEST_CRASH_RESTART=1`).

Tests: `scripts\test\exit-paths.ps1 -Burst <name>` (debug builds; `--dev-dry-apply` runs
every safety step without touching the taskbar) and `scripts\test\taskbar-space.ps1`
(the real test: needs the user's go-ahead).

## Shell edge cases

No half state, no stuck pointer. Tested by `scripts/test/shell-events.ps1`,
which sends the real messages to UI's own hub window only, and by unit tests.

| Event | What UI does | Tested |
|---|---|---|
| Explorer restarts | Taskbar hidden again (if the Dock replaces it), app bars registered again | live message |
| Monitor added/removed, resolution or DPI change | Bars made or removed per monitor, positions redone | live message (no real hot-plug) |
| Lock, switch user, remote desktop disconnect, sleep | Away: hot corners pause, a desktop grab in progress is dropped (the held press was never delivered, so no button stays down; the hand window hides) | unit + live message |
| Unlock, switch back, reconnect, wake | Back once every reason has cleared (waking on the lock screen is still away); taskbar, hook, app bars and monitors checked again | unit + live message |
| Sign out, restart, shut down | Windows restored first (WM_ENDSESSION) | exit-path tests |
| High contrast | Native glass solid in the system colours, no blur/sheen/shadow/haze; pages drop blur and shadows; the look comes back when it goes off | unit + debug stand-in |
| Full-screen app | Bars hide on that monitor, corners quiet; if the shell's "closed" notice never comes, the 2 s heartbeat finds no covering window and brings them back | unit + debug mark |
| Remote desktop session | Logged at start; reconnects re-check monitors | live message |

The pointer is never confined (`ClipCursor` is not used) and no system cursor
is replaced: the grab hand belongs to UI's own window and goes with it.

## Testing rules
* Bursts of at most 2 minutes. Afterwards turn UI System fully off and run the safety check.
* Never leave UI System running while idle or unattended.
* Stop only UI System processes, with `taskkill`. Never touch Chrome, Brave or Terminal. Use Notepad or your own test windows.
* Delete nothing. Never modify system files. Back up before changing any setting.
* Any test that hides the taskbar needs the user's go-ahead first.
