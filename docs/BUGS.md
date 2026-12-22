# Bugs found and fixed

What was wrong, why, and what keeps it from coming back. Newest first.

| Found | What happened | Why | Fixed by | Kept fixed by |
|---|---|---|---|---|
| 22 Dec 2026, found while looking | Opened by something other than the cursor, the notch would close again after a third of a second | It closes when the cursor is not on it, and the cursor never was | It waits up to 12 s for the cursor, or until Esc | the code in `Notch.tsx` (`visit`) |
| 21 Dec 2026, real use | Clicking our own icon in the dock did nothing; after a few clicks everything froze | The Settings window was made inside the web view's own callback, which then waited for itself for ever | Settings opens through one queued, merged request (D-095) | `self-click.ps1`; `behaviour.test.mjs` reads every synchronous command for window making and waiting |
| 21 Dec 2026, real use | The notch drew its open pages in its closed size | The window's region was asked for without waiting for the answer, and the main thread was stuck | The page draws only what its window has room for (D-096) | `notch.test.mjs`, 20,000 random orders of events |
| 21 Dec 2026, real use | Photos, videos and documents all landed only in "All" | The clipboard knew just "Files"; the shelf had no filters | One classifier for both, by ending, then by Windows' type | `kinds.test.mjs` |
| 20 Dec 2026, real use | Brightness changed oddly, also without using our slider | Three faults: a drag that began elsewhere, or the wheel, moved a slider it passed over; the notch sent every step at once, side by side, so an old one could arrive last; every monitor got the value | One worker thread, a write only from a press on the slider or its keys, at most one each 150 ms and then the last, read back; only the display the slider is on; at least 10 %; a clear word where a display does not allow it | `brightness.rs` tests (a made-up display that records writes), `sliders.test.mjs` |
| 22 Dec 2026, found while looking | Laptop panels had no brightness slider | Only the monitor cable's way (DDC/CI) was built | Windows' own way for panels (WMI) too. Not tested on a laptop | none: needs a laptop |
| 21 Dec 2026, real use | The dock's running dots nearly touched its edge line | Placed at a share of the foot's height, whatever the dot's size: 1.4 px left with small icons | Room for the mark is measured first, then the foot | `dock.test.mjs` |
| 21 Dec 2026, real use | Lists in the notch did not scroll by pulling them | There was only the wheel; a press always meant dragging the item out | `useStrip`: distance, direction and time decide | `strip.test.mjs` |
| 22 Dec 2026, found while looking | The Control Centre's play button could reach another player than the one it showed | It sent the global media key | It asks the shown session itself | `media.rs` tests |
| 22 Dec 2026, found while looking | A frozen app was not noticed by the watchdog | The heartbeat went on: a stuck main thread still handles window messages | A beat needs an answer from every page (`pulse.rs`); 5 to 7 s without one turns everything Off | `self-click.ps1 -Stuck`, unit tests |
