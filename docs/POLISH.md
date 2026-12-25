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

* 12-25, wide notch, box and rough curves (owner's report, all measured on the real notch):
  * the "box" was the shadow: 7 flat strokes in steps of 2 px, darkest at the screen's edge. Now 14 fine steps that
    fall off softly, and nearly nothing at the top edge where the notch hangs;
  * the edge light lay half inside and half outside the outline, so it smeared over two rows of pixels. It is drawn
    inside the glass now, clipped by the same path, exactly one pixel;
  * the page is clipped by that same path half a pixel further in, so glass and page no longer both paint the edge;
  * the window's own outline cut soft edge pixels in 71 of 72 cases (9 types, 4 scalings, open and closed). Now in 1,
    by 2 % strength.

  ![edge](images/polish/12-25-full-notch-edge.png)
* 12-25, small faces and eyes: one eye of each small face was sharp and the other soft, because a face was 15.6 px wide.
  Faces, the straight-edged eyes (Normal, Pixel, Robot, Visor), icons, bars and clock cards now lie on whole device
  pixels at every scaling (`lib/crisp.ts`, `crisp.test.mjs`: 100 to 200 %). All 16 pairs of eyes and all 9 types looked
  at, at 100, 125, 150 and 200 %. The round eyes were already true vectors and stay as they were.

  ![faces](images/polish/12-25-full-notch-faces.png)
  ![eyes](images/polish/12-25-eyes-125.png)
* 12-25, the "Orb" eyes are gone (kept in `app/src/archive`); who had them has Normal. The Drop's own orb stays. With
  them went the lids that floated over the Prism's small eyes.
* 12-25, top bar: a fine dark line close round white icons and words (and the reverse in light mode), so they can be
  read over a pale wallpaper. Light docks: icons that are nearly white get a grey line, and the glass bin is smoked.
* 12-25, Music page in two halves; seen in 5 types, one and two players, `pages.mjs music` and `layouts-*`.
* 12-25, dragging out of the notch shows a card under the cursor (Windows' own drag picture), the place dims and springs
  back when nothing took it. Over the notch the dragged picture no longer vanishes, and the drop zone lies over the
  cards instead of taking their place, so nothing jumps.
* 12-25, Aura Dock again: the first one was disliked for its metal. Now the glass, icons, spacing and
  magnification of the Mac x Window Dock, in two halves around a small clear orb (`lib/auraHalves.ts`).
  The first one is kept in `app/src/archive`, used nowhere.
* 12-24, Aura Dock: page tests at the bottom, left and right, light and dark. The first live check
  passed by its numbers, but its pictures showed three faults: no app icon was drawn in the real app
  (now they are, with a letter if one cannot be read, and the live test looks at the log), a hard line
  through the glass left by the dock style before it, and halves of unequal length. All corrected,
  and seen so in the real app over stripes and a white window, dark and light.
* 12-24, Pro Dock: seen at 100, 125, 150 and 200 %, light and dark. The quick and recent tiles stood off the
  middle of their slab and are in it now.
* 12-24, lyrics: white text on every mood ground has at least 7.5:1; between two lines the page does not change at all.
* 12-24, battery rings: they draw themselves when a device comes and close their gap when it goes; no two over each
  other, the page as wide as before (`pages.mjs rings`). Tested with invented devices only.
* 12-24, Drop, Prism, Orb eyes: `pages.mjs orbs` and all tests that go through every type and every pair of eyes.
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
* 12-24, lines: a "1 px" line was 1.25 or 1.5 pixels at 125 and 150 %, so it was soft.
  83 of them are whole pixels now at every scaling, also in a notch that is scaled itself
  (`--line`, `--hair`).
* 12-24, shadows: 52 one-off shadows are four steps now (`--lift-1` to `4`: a knob, a tile,
  something that floats, a window), each a close shadow and a wide soft one.
* 12-24, type: 31 sizes, five of them within 2 px, are a scale of ten. 193 texts changed
  by half a pixel to one; measured again at 100, 125, 150 and 200 %: nothing cut.
* 12-24, side by side with the reference recording (kept on this PC): the Home of the cut-out
  notch has its proportions, corners and rhythm; ours is a little brighter in the tiles.
* 12-24, eyes, looked at 4 times enlarged: the first Halo was thick metal, its rings all but touching; now a rim of
  0.85, clear in the middle, light at its foot, room between the two. The light of the normal eyes falls off in six
  steps, without a rim, and swells once after a blink; nothing runs while they rest.
* 12-24, frosted glass, looked at over pure white: the blue date did not read (about 2:1). Colours of their own now have
  the same rule as the text. The grain of the fog was too strong; it is one screen pixel at every scaling.
* 12-24, clear glass: its light was a grey band at first; a thin bright line, a breath of shadow inside it and an even
  distance to the rim make it thick. A picture was dimmed as a whole; now only what is too bright gives way.
