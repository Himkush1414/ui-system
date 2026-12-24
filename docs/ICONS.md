# Icons

<!-- Made by scripts/icons/build.mjs from scripts/icons/family.json and app/src/icons/own. Do not edit. -->

119 icons, 62 of them also filled for the active state.

* **Main family:** [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) 1.1.348,
  Microsoft Corporation, **MIT**, from the npm package `@fluentui/svg-icons` (exact version pinned, a build tool
  only; the notice is in THIRD_PARTY_NOTICES.txt). Every icon has an outline and a filled form of the same shape.
* **Ours**, where it has nothing: cpu, memory, mouse, network. Also drawn by us, in code: the song's
  wave, the notch's eyes, the battery with its charge, the Recycle Bin of the dock, the app's logo.

![The set in Dark](images/icons-dark.png)
![The set in Light](images/icons-light.png)

## How the family was chosen

![Candidates beside the reference](images/icons-comparison.png)

Judged at the size and weight of the reference for the notch's 14 tiles. Fluent has every meaning, in the same
rounded shapes and line weight, a filled form of each icon, and is what Windows 11 itself looks like. Phosphor (MIT),
Lucide (ISC), Tabler (MIT), Iconoir (MIT), Heroicons (MIT) and Material Symbols (Apache-2.0) were each good, but
heavier, sharper or without some of the shapes. Remix Icon was left out for its licence: since January 2026 its own
"Remix Icon License", although npm still says Apache-2.0. `morphicons` was not used: four months old, one
maintainer, and the two morphs we want are a few lines of our own.

## Rules

* One 24 x 24 grid, lines 1.5 px, round ends and corners.
* `currentColor` only, so an icon takes the colour of its text in Light, Dark and high contrast.
* The family's shapes are never optimised or redrawn, and no point is moved. Where one of its curves meets a line a few
  degrees off (seen from about 1000 px up), `smooth.mjs` turns the curve's handle so that it runs on. Ours keep three decimals.
* No icon fonts, raster pictures, scripts or links. Icons are inline SVG; only the ones listed here are in the app.
* `node scripts/icons/build.mjs` checks and rebuilds these pages; `npm test` fails when they are out of date.
* `scripts/icons/quality.py` draws every icon small and very large and looks for seams, gaps and rough edges.
* The preview page is [icons.html](icons.html) (16, 20, 24, 32 and 48 px).

| Icon | Source | Filled | Licence |
|---|---|---|---|
| about | Fluent `info` | yes | MIT |
| accessibility | Fluent `accessibility` | yes | MIT |
| agents | Fluent `bot` | yes | MIT |
| airplane | Fluent `airplane` | yes | MIT |
| alerts | Fluent `alert` | yes | MIT |
| alerts-off | Fluent `alert_off` |  | MIT |
| app | Fluent `app_generic` | yes | MIT |
| appearance | Fluent `dark_theme` | yes | MIT |
| balance | Fluent `device_eq` |  | MIT |
| battery | Fluent `battery_5` |  | MIT |
| bluetooth | Fluent `bluetooth` |  | MIT |
| bluetooth-off | Fluent `bluetooth_disabled` |  | MIT |
| bolt | Fluent `flash` | yes | MIT |
| brightness | Fluent `weather_sunny` | yes | MIT |
| calculator | Fluent `calculator` |  | MIT |
| calendar | Fluent `calendar_ltr` | yes | MIT |
| captions | Fluent `closed_caption` |  | MIT |
| cast | Fluent `cast` |  | MIT |
| check | Fluent `checkmark` | yes | MIT |
| clipboard | Fluent `clipboard_paste` | yes | MIT |
| clock | Fluent `clock` | yes | MIT |
| close | Fluent `dismiss` | yes | MIT |
| cloud | Fluent `cloud` | yes | MIT |
| controls | Fluent `options` | yes | MIT |
| copy | Fluent `copy` |  | MIT |
| corners | Fluent `scan_dash` | yes | MIT |
| cpu | ours |  | ours |
| cursor | Fluent `cursor` | yes | MIT |
| desktops | Fluent `square_multiple` | yes | MIT |
| dock | Fluent `table_bottom_row` | yes | MIT |
| down | Fluent `chevron_down` | yes | MIT |
| drive | Fluent `hard_drive` |  | MIT |
| drop | Fluent `drop` | yes | MIT |
| edit | Fluent `edit` |  | MIT |
| external | Fluent `open` |  | MIT |
| eye | Fluent `eye` |  | MIT |
| eye-off | Fluent `eye_off` |  | MIT |
| file | Fluent `document` |  | MIT |
| filters | Fluent `circle_half_fill` |  | MIT |
| focus | Fluent `target_arrow` |  | MIT |
| fog | Fluent `weather_fog` |  | MIT |
| folder | Fluent `folder` | yes | MIT |
| gamepad | Fluent `xbox_controller` |  | MIT |
| globe | Fluent `globe` |  | MIT |
| grip | Fluent `re_order_dots_vertical` |  | MIT |
| headphones | Fluent `headphones` |  | MIT |
| history | Fluent `history` |  | MIT |
| home | Fluent `home` | yes | MIT |
| image | Fluent `image` | yes | MIT |
| keyboard | Fluent `keyboard` |  | MIT |
| laptop | Fluent `laptop` |  | MIT |
| launch | Fluent `rocket` | yes | MIT |
| leaf | Fluent `leaf_two` | yes | MIT |
| left | Fluent `chevron_left` | yes | MIT |
| link | Fluent `link` |  | MIT |
| lock | Fluent `lock_closed` | yes | MIT |
| memory | ours |  | ours |
| mic | Fluent `mic` | yes | MIT |
| mic-off | Fluent `mic_off` |  | MIT |
| minus | Fluent `subtract` | yes | MIT |
| moon | Fluent `weather_moon` | yes | MIT |
| more | Fluent `more_horizontal` |  | MIT |
| motion | Fluent `fast_acceleration` | yes | MIT |
| mouse | ours |  | ours |
| music | Fluent `music_note_2` | yes | MIT |
| mute | Fluent `speaker_mute` |  | MIT |
| network | ours |  | ours |
| next | Fluent `fast_forward` | only | MIT |
| nightlight | Fluent `weather_sunny_low` | yes | MIT |
| notes | Fluent `note` | yes | MIT |
| packs | Fluent `color` | yes | MIT |
| panel | Fluent `panel_right` | yes | MIT |
| pause | Fluent `pause` | only | MIT |
| people | Fluent `people` | yes | MIT |
| phone | Fluent `phone` |  | MIT |
| pin | Fluent `pin` | yes | MIT |
| play | Fluent `play` | only | MIT |
| plus | Fluent `add` | yes | MIT |
| power | Fluent `power` |  | MIT |
| previous | Fluent `rewind` | only | MIT |
| rain | Fluent `weather_rain` |  | MIT |
| record | Fluent `record` |  | MIT |
| refresh | Fluent `arrow_clockwise` |  | MIT |
| repeat | Fluent `arrow_repeat_all` |  | MIT |
| repeat-one | Fluent `arrow_repeat_1` |  | MIT |
| right | Fluent `chevron_right` | yes | MIT |
| screen | Fluent `desktop` | yes | MIT |
| screenshot | Fluent `screenshot` |  | MIT |
| search | Fluent `search` | yes | MIT |
| settings | Fluent `settings` | yes | MIT |
| shelf | Fluent `archive` | yes | MIT |
| shuffle | Fluent `arrow_shuffle` |  | MIT |
| signout | Fluent `sign_out` |  | MIT |
| smile | Fluent `emoji` |  | MIT |
| snippet | Fluent `text_quote` |  | MIT |
| snow | Fluent `weather_snow` |  | MIT |
| storm | Fluent `weather_thunderstorm` |  | MIT |
| strip | Fluent `panel_top_gallery` | yes | MIT |
| swipe | Fluent `hand_draw` | yes | MIT |
| system | Fluent `pulse_square` | yes | MIT |
| text | Fluent `text_description` |  | MIT |
| tiles | Fluent `grid_circles` |  | MIT |
| timer | Fluent `timer` | yes | MIT |
| tools | Fluent `wrench` | yes | MIT |
| topbar | Fluent `window` | yes | MIT |
| trash | Fluent `delete` |  | MIT |
| up | Fluent `chevron_up` | yes | MIT |
| volume | Fluent `speaker_2` | yes | MIT |
| volume0 | Fluent `speaker_0` | yes | MIT |
| volume1 | Fluent `speaker_1` | yes | MIT |
| weather | Fluent `weather_partly_cloudy_day` | yes | MIT |
| wifi | Fluent `wifi_1` | yes | MIT |
| wifi-off | Fluent `wifi_off` |  | MIT |
| wifi1 | Fluent `wifi_4` | yes | MIT |
| wifi2 | Fluent `wifi_3` | yes | MIT |
| wifi3 | Fluent `wifi_2` | yes | MIT |
| wind | Fluent `weather_squalls` |  | MIT |
| windows | Fluent `window_multiple` | yes | MIT |
| zoom | Fluent `zoom_in` |  | MIT |
