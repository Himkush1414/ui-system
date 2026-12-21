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

* `assets/brand/logo-original.png` is the owner's file, unchanged. Everything
  else is made from it by `scripts/brand/make_brand.py`.
* **Rights not confirmed.** The owner has not yet confirmed the right to use
  the logo commercially. The file's own content credentials say it was made
  with ChatGPT (`gpt-image`, 2026-12-21). OpenAI's terms generally give the
  user the output, but pictures made by AI alone may get no copyright
  protection in some countries, and nobody has checked it against existing
  marks. **To do before a commercial release:** confirm the rights, and
  consider having a designer redraw the final version.
* The original already had a transparent background. The cut removes only
  faint noise and hidden glow colour outside the letters.
* No SVG in full colour: the blue folds are soft gradients that a trace would
  flatten. `logo-mono.svg` is a one-colour trace (99.7 % overlap).
* On dark surfaces and at small sizes the darkest navy is lifted so the left
  leg of the U stays visible. The shape never changes.

| File | Use |
|---|---|
| `logo-master.png` | 1024 px, transparent |
| `logo.png`, `logo-dark.png` | Settings sidebar and About, light and dark |
| `logo-tile.png` | Dock and menus |
| `app/src-tauri/icons/icon.ico` | The app, 16 to 256 px |
| `app/src-tauri/icons/tray.png` | Notification area, light and dark |
| `installer.ico` | Installer |
| `readme-header-*.svg` | README header, moving and still |
| `social-preview.png` | 1280 x 640, for the repository's social preview |
