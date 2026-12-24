# Polish

What has been checked per module, with the date. Empty: not yet. A module is
checked again when it changes. The bar: STANDING-RULES.md, section 4.

| Module | States of every control | Light and dark | 100 to 200 % | Keyboard | 60 fps | Idle cost | Words |
|---|---|---|---|---|---|---|---|
| Settings | | 12-22 | 12-22 | | | | |
| Notch | | 12-22 | 12-22 | | | | |
| Dock | | 12-22 | 12-22 | | | | |
| Top bar and Control Centre | | | 12-22 | | | | |
| Window overview | | | | | | | |
| Launcher | | 12-22 | 12-22 | | | | |
| Live wallpaper | | | | | | | |
| Hot corners, strip, right panel | | | | | | | |

## Log

* 12-22, notch, Home: "Hide" stood over the weather and the song title; it is
  beside the date now, and on a pill of its own in the corner of a scene.
* 12-22, notch, scenes: the rings were cut at the top and bottom; they fit now,
  with the day and the date beside them.
* 12-22, notch, clocks: a sliver of a number at the end of the dial; stacked dates
  stand to the left; the title of a song starts exactly under the time.
* 12-22, notch, weather: room for "-13°"; a dry day no longer has a rain sign.
* 12-22, notch, Home: the song took the place of the buttons; both are there now,
  the buttons above, in all five types (picture tests at 100, 125, 150, 200 %).
* 12-22, notch and Settings, every page: 5864 texts and controls measured at 100,
  125, 150 and 200 % (`pages.mjs pixels-*`): nothing cut, nothing over anything,
  no icon off the middle of its button. Icons laid out at half a pixel are drawn on
  whole ones: compared pixel by pixel at 100 %.
* 12-22, the ten small panels and menus and the top bar: measured the same way at
  100, 125 and 150 %, nothing found.
* 12-22, launcher: "=", a gear and a star out of a system font are icons of our own
  set now, a setting has the tile of its page; the answer to a sum no longer sticks
  to the line above it.
* 12-22, dock at 125 %: the middle of every icon and its dot lie on whole pixels.
* 12-22, window overview: not measured. It draws only the name of a window; the rest
  is pictures of real windows, drawn by Windows.
* 12-24, everything that moves: 20 one-off curves were 7 in truth. They have names now
  (`lib/motion.ts` EASES, `--ease-*` in the styles): out, move, spring, pop, land, dip, pen.
  A test refuses any other curve in the code.
* 12-24, every corner: circles met their straight sides with a small kink, and there were
  26 radii. One curve now (a superellipse, exponent 2.5) for the pages (`soft-<n>`), the
  notch and the native glass (`lib/shape.ts`, `shape.rs`), on one scale of 11 radii. A test
  holds the three to the same curve and refuses a radius of its own.
* 12-24, native glass: panes and the plates on them are placed on whole pixels.
* 12-24, measured in the running app at 100 %, 60 Hz (`frames-live.ps1`): 12 movements of
  the notch, dock, top bar, a panel and the overview, about 120 frames each. The usual
  frame 16.7 ms, 95 % under 16.8 ms, 4 late frames in all, the longest 34 ms.
