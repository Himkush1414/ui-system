# Progress: where work stopped

Paused 2026-12-17 at the user's request (usage limit). On "continue", resume here.

## State of the repo

* `main` holds everything up to PR #41 (dock native frosted glass, 300 ms eased
  hide/show, magnification glass tracked natively, live dock settings).
* Branch `wip/topbar-smart-hide` (pushed, **not merged**) holds step 1 of the
  current round, partly tested. See below.
* User config was restored to its original state; no test instance is running;
  the Windows taskbar is back.

## Current round (user's message "Next round")

1. **Top bar hides with the dock.** *In progress, on the WIP branch.*
2. Chrome/Brave profile cards in the dock popup (only profile name and picture; never
   cookies, passwords, history; never in the repo or screenshots).
3. Top bar extras: study the four-circles icon in the video and recreate what it opens
   (say so if the video doesn't show it); research macOS 27.3 and add useful items
   with real Windows actions. Our own artwork only.
4. Glass and Settings: thick glass slab (bright edges, reflections, subtle refraction,
   blur); slider from ultraclear to fully tinted, plus edge and reflection strength;
   Settings window gets the same glass and consistent curves, readable text.
5. Any screen: sizes for any resolution, aspect ratio, scaling, multiple monitors;
   test sizes without changing Windows display settings.
6. Measure motion; commit, push, PR and merge each step; report what couldn't be tested.

Still owed from the previous round: the mouse-button drag gesture to switch desktops
(default middle button; left = empty desktop only, right, side button, off; Off removes
the hook; normal clicks unchanged), and the quality pass at 100-200 % scaling.

## Step 1: what is on the WIP branch

* `appbar.rs`: the top bar no longer reserves space. It stays registered with zero
  thickness, only to get full-screen notices. **Tested:** the work area became the full
  screen (1920x1080) and maximized windows filled it once. A borderless full-screen
  window still hides the bars ("fullscreen app opened/closed" logged).
* `edges.rs` (new): hidden bars catch no clicks (empty window region). A light loop
  (`GetCursorPos`, 60 Hz, only while a bar is covered) reports `edge-hit` / `edge-left`
  for named strips after a rest delay.
* `dockcover.rs`: used for the top bar's area too. Keeps the last answer while the area
  is re-sent (fixes a show/hide flash at load).
* **Events bug fixed:** `emit` on a window reaches every window in Tauri 2, and JS
  `listen` hears every target. `dock-covered`, `edge-*` and `popup-*` now use `emit_to`
  and `onOwn` (window-scoped listen). Before this, the dock and top bar heard each
  other's covered state.
* `glass.rs`: several glass panels per window (`panel` id), a fixed clip per panel, and
  `from` on `glass_slide` (one call, so it can't race; separate async commands can
  run out of order).
* `system/desktops.rs` (new): reads the virtual desktop list, names and current desktop
  from Explorer's registry key (read only) and watches it. It switches with Ctrl+Win+arrow
  (`desktops_switch`, `desktops_step`) and reports each window's desktop via the public
  `IVirtualDesktopManager`.
* `TopBar.tsx`: smart hide like the dock (300 ms eased slide). Over a window the bar
  gets its own frosted glass. Holds come from: top edge (0.4 s), bottom edge (with the
  dock), the dock being out (`dock-hold` broadcast), hover and open popups. Resting
  0.6 s longer at the top centre drops the desktops strip (`parts/DesktopStrip.tsx`):
  native glass, current desktop ringed, app icons per desktop, click to switch.
* `Dock.tsx`: empty region when hidden, `edgeWatch("dock")`, `dock-hold` broadcast,
  hide delay from settings.
* Settings: `reveal` section (top bar delay, desktops strip delay, dock delay, hide
  delay) with sliders in Top Bar > "Showing and hiding".

### Tested on the WIP branch

* Top edge: hidden at 250 and 450 ms, edge hit at ~400 ms, shown by 750 ms, slides away
  after the cursor leaves.
* Top centre: strip drops with glass at ~1 s, then slides away after leaving.
* Bottom edge: dock and top bar come out together; both slide away after leaving.
* Bar glass over a window: text readable.
* Delay setting at 1 s: edge hit logged after 1 s (screenshot check was not finished).

### Next steps for step 1

1. Finish the delay test (the screenshots `td_*`). Test scripts now wait for 3 s of user
   idle and hold the cursor during the test, because the user is active on the PC.
2. Test: the strip click switching desktops. **Do not** switch the user's desktops
   without asking. Ask first, or report it as untested. Never create, close or rearrange
   desktops.
3. Test a popup (Control Center) opened from a revealed bar keeps it shown.
4. Measure the bar slide and strip drop frame rate (rAF probe, as done for the dock).
5. Empty-desktop case (both visible) can't be produced without touching the user's
   windows. Report it as untested, or test it with the user's permission.
6. Island mode: the bar and strip are off (no Island view exists yet); say so.
7. Update docs/DECISIONS.md (D-022: nothing reserves space now) and DESIGN_SPEC if needed;
   then PR and merge the branch, then step 2.

## Things to tell the user (not yet reported)

* Cause of the earlier lag and measurements (PR #40): per-frame `SetWindowRgn` calls;
  now 60 fps, 0 dropped, 0.2 ms per frame, 2 native calls per hover.
* Virtual desktops: 3 exist (2 empty, unknown origin, possibly from early test
  keystrokes); nothing was closed or changed since; virtual-desktop keys were removed from
  all test scripts.
* A mis-aimed slider drag landed on a Brave tab once (no navigation, same URL and tabs).
* Desktop icons hidden (HideIcons=1) was not set by UI System; left unchanged.
* A custom Direct2D blur crashed `wuceffects.dll`, so the Blur slider fades DWM's frosted
  backdrop instead. Glass needs Windows 11 with transparency effects on.
* The top bar's reserved space was released once (maximized windows grew 26 px), as
  asked.
