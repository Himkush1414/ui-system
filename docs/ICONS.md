# Icons

<!-- Made by scripts/icons/build.mjs from app/src/icons. Do not edit. -->

82 icons, 24 of them also filled for the active state. All drawn by us for this app;
none is taken from another set. The preview page is [icons.html](icons.html) (16, 20, 24, 32 and 48 px).

![The set in Dark](images/icons-dark.png)
![The set in Light](images/icons-light.png)

## Rules

* One 24 x 24 grid. Round shapes reach 17.5 px across, square ones 17, so they look the same size.
* Lines 1.75 px, round ends and corners. A dot is a 2.1 px line of no length.
* `currentColor` only, so an icon takes the colour of its text in Light, Dark and high contrast.
* The filled form keeps the outline; what is inside is cut out, never drawn in a second colour.
* No raster pictures, fonts, scripts or links in a file. SVGO keeps two decimals.
* `node scripts/icons/build.mjs` optimises, checks and rebuilds these pages; `npm test` fails when they are out of date.

| Icon | Filled | Icon | Filled | Icon | Filled |
|---|---|---|---|---|---|
| airplane |  | alerts-off |  | alerts | yes |
| app |  | battery |  | bluetooth-off |  |
| bluetooth |  | bolt | yes | brightness | yes |
| calculator |  | calendar | yes | captions |  |
| check |  | clipboard | yes | close |  |
| cloud | yes | controls | yes | copy |  |
| cpu |  | desktops | yes | down |  |
| drive |  | drop | yes | edit |  |
| external |  | file |  | focus |  |
| fog |  | folder | yes | globe |  |
| grip |  | history |  | image |  |
| launch | yes | left |  | link |  |
| lock | yes | memory |  | mic-off |  |
| mic | yes | minus |  | moon | yes |
| music | yes | mute |  | network |  |
| next |  | nightlight |  | notes | yes |
| pause |  | people |  | pin | yes |
| play |  | plus |  | power |  |
| previous |  | rain |  | record |  |
| refresh |  | repeat-one |  | repeat |  |
| right |  | screenshot |  | search | yes |
| settings | yes | shelf | yes | shuffle |  |
| smile |  | snippet |  | snow |  |
| storm |  | system | yes | text |  |
| timer | yes | tools | yes | trash |  |
| volume |  | volume0 |  | volume1 |  |
| weather | yes | wifi-off |  | wifi |  |
| wind |  |  |  |  |  |
