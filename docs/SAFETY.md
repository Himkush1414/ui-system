# Safety

Windows must always come back exactly as it was. This file is the rulebook.

## What UI System changes
| Change | Kind | Restored by |
|---|---|---|
| Taskbar auto-hide (`StuckRects3`) | persistent | `restore_all` puts back the pinned original |
| Taskbar windows hidden (`SW_HIDE`) | runtime only | `restore_all`; Explorer also forgets it at sign-out and reboot |
| Top-bar strip reserved (AppBar) | runtime only | removed on exit; Explorer drops it with the window |
| `HKCU\...\Run\UISystem` (Start with Windows) | persistent, ours | Settings switch; uninstaller |

Wallpaper, desktop icons, theme and cursor are only read, never written.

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
with the same count, and the backup is not marked applied. The last line is
`Windows state: normal` only when every check passed. Run it at the start and
end of every session, and after every test burst.

## Exit paths
| Path | Status |
|---|---|
| Off switch, quit, Ctrl+Alt+Shift+R | restore via `restore_all` (done) |
| Crash / kill of the app | watchdog restores (done) |
| Kill of the watchdog | app restores, starts a new watchdog (done) |
| Hang | heartbeat file + watchdog: **in progress** (branch `wip/safety-exit-paths`) |
| Sign-out / shutdown / reboot | `WM_ENDSESSION` restore: **in progress**; hiding is forgotten anyway, auto-hide is not |
| Power loss | startup check + self-deleting RunOnce recovery: **in progress** |
| Turning on | "Keep UI System on? Reverting in 15 s": **in progress** |

## Testing rules
* Bursts of at most 2 minutes. Afterwards turn UI System fully off and run the safety check.
* Never leave UI System running while idle or unattended.
* Stop only UI System processes, with `taskkill`. Never touch Chrome, Brave or Terminal. Use Notepad or your own test windows.
* Delete nothing. Never modify system files. Back up before changing any setting.
* Any test that hides the taskbar needs the user's go-ahead first.
