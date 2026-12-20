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
app bar registration, open overview or screen saver). UI System Off runs the
same path for every module. Tests: the matrix in `modules.rs` (all 2^14
combinations x the taskbar option, against a mock of Windows),
`scripts/test/modules.test.mjs` (the frontend side) and
`scripts/test/modules-live.ps1` (nine combinations in the running app, dry).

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
| Hang | the app writes a heartbeat every 2 s; 10 stale checks (20 s) while applied: the watchdog ends the app, restores, leaves UI System Off (done) |
| Sign-out / shutdown / reboot | `WM_ENDSESSION` in the app's hub and in the watchdog: quick restore (done); nothing persistent is left anyway |
| Power loss | `RunOnce` safety net runs `ui-system-watchdog --recover-if-dirty` at the next logon, and every app start checks too, even while Off (done) |
| Turning on | "Keep UI System on? Reverting in 15 s" (native dialog on its own thread): only Keep keeps it; timeout, Revert, Esc, close or a failed dialog turn it Off (done) |

While applied, the hub checks every 2 s that the taskbar is hidden and its space
released, and redoes whichever part Explorer undid (no half state: never the taskbar
beside the dock, never an empty strip where it was).

Crash restart test: `scripts\test\crash-recovery.ps1` (dry run; the restarted app gets
`--dev-dry-apply` too; in other dry tests a kill is never restarted unless the test sets
`UIS_TEST_CRASH_RESTART=1`).

Tests: `scripts\test\exit-paths.ps1 -Burst <name>` (debug builds; `--dev-dry-apply` runs
every safety step without touching the taskbar) and `scripts\test\taskbar-space.ps1`
(the real test: needs the user's go-ahead).

## Testing rules
* Bursts of at most 2 minutes. Afterwards turn UI System fully off and run the safety check.
* Never leave UI System running while idle or unattended.
* Stop only UI System processes, with `taskkill`. Never touch Chrome, Brave or Terminal. Use Notepad or your own test windows.
* Delete nothing. Never modify system files. Back up before changing any setting.
* Any test that hides the taskbar needs the user's go-ahead first.
