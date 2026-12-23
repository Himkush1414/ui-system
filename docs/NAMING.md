# Name and logo

**Product name:** Dream UI. Its one home is `productName` in
`app/src-tauri/tauri.conf.json`. Folders, registry values, process names, the
install path, the safety backups and the repository address keep the old
technical name (`UISystem`, `ui-system`): restoring Windows depends on them.

## Is the name free? (web search, 2026-12-21)

This was a web search, not a legal clearance. The trademark registers
themselves (USPTO, EUIPO, UK IPO, IP India) were not searched directly.

| Where | Found |
|---|---|
| Desktop apps, Microsoft Store | No product called "Dream UI" turned up |
| Code libraries | Small web component libraries with close names: `dreamui-react` (GitHub), `dream-vue-ui` (npm, registers itself as `DreamUI`), DreamTec UI, Dreamtree UI, Dreamer UI |
| Close product names | "DreamOS Modern OS UI" (a Unity asset), DreamCoder UI and similar |
| Trademarks | No "DREAM UI" record turned up. "DREAM" and names beginning with it exist for software (class 9): for example US application 97863571 "DREAM", UK00004331724 "DREAM STORE" (no-code software) |

**Reading:** usable for a free beta. "Dream" alone is crowded in software
classes, and "UI" only describes, so the name is weak to protect and a
conflict is possible. Before selling it or publishing it in the Microsoft
Store, have the registers searched for the countries you sell in.

## The logo

The logo since 23 December 2026 is the owner's picture: night waves in a rounded
tile, a notch with a clock, "Dream UI" between the waves.

* The original (1254 x 1254) is kept out of the repository. `scripts/brand/make_brand.py`
  cuts its tile out along its own rim (1112 x 1104, not stretched, not redrawn) into
  `logo-master.png` and makes everything else from that.
* **Small sizes are a drawing.** Below 64 px the words, the clock and the fine waves run
  together, so up to 48 px the icon is a small drawing of the same tile, notch, waves
  and light (`drawing` in that script, `logo-small.svg`). Its notch and rim sit on
  whole pixels at every size.
* It is a tile, so light and dark use the same file.
* **Rights not confirmed.** Before a commercial release: confirm the right to use the
  picture, and have it looked at together with the names. A notch, a clock at "9:41"
  and a home line are things people know from Apple's own pictures; a Store reviewer or
  a lawyer may want another time there and no home line.
* The logo before it (blue folded "UI") is in `assets/brand/previous/ribbon/`, with the
  script that made it. The README header and the social preview still show it: the
  README gets its own redesign.

| File | Use |
|---|---|
| `logo-master.png` | 1024 px, transparent corners |
| `logo.png` | 512 px: Settings, About, the welcome, the dock and the menus |
| `logo-small.svg` | Settings below 50 px |
| `app/src-tauri/icons/icon.ico` | The app, its windows and shortcuts, 16 to 256 px |
| `app/src-tauri/icons/tray.png` | Notification area, light and dark |
| `installer.ico` | Installer |
| `packaging/store/Assets/` | Store tiles (`scripts/store/assets.py`) |
| `readme-header-*.svg` | README header, moving and still |
| `social-preview.png` | 1280 x 640, for the repository's social preview |
