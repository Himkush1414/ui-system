# UI System — Design Specification

Measured frame by frame from the reference recording (832 × 464, ≈53 fps variable
frame rate, 6 019 frames, 114 s) and redrawn crisp. Every number below was read
from gridded, nearest-neighbour zooms or computed from per-frame pixel analysis;
nothing is traced or copied. Compression blur, ringing and banding visible in the
recording are **not** part of the design.

## 0. Units

| Symbol | Meaning |
|---|---|
| `H`, `W` | height / width of the monitor's work area in physical px |
| `vh`, `vw` | 1 % of `H` / `W` |
| `s` | the dock's base icon size (see §1) — most dock metrics are multiples of `s` |
| `@1080` | value in logical px on a 1920 × 1080 monitor at 100 % scaling |

Conversion used throughout: 1 video px = 1080 / 464 = **2.328 px @1080**.
At runtime everything is computed in logical px from `vh`/`vw`/`s`, then
multiplied by the monitor's DPI scale (100 – 250 %). Nothing is a bitmap: icons are
SVG or the app's own largest icon (256 px, downsampled by the GPU), so the UI is
sharp at 4K and above.

## 1. Dock (Mac Classic)

### 1.1 Geometry at rest (frame 42, t = 1.0 s; frame 364, t = 7.2 s)

| Property | Video px | Relative | @1080 |
|---|---|---|---|
| Base icon size `s` | 30 | **6.4 vh** | 69 (Settings default 64, range 32 – 128) |
| Icon pitch | 39 | 1.30 `s` | 90 |
| Gap between icons | 9 | **0.30 `s`** | 21 |
| Padding left / right | 8 | 0.27 `s` | 19 |
| Padding top | 8 | 0.27 `s` | 19 |
| Padding bottom (dot lane) | 6 | 0.20 `s` | 14 |
| Dock height | 44 | **1.47 `s`** | 101 |
| Corner radius | 12 | **0.40 `s`** | 28 |
| Distance from screen bottom | 1 – 2 | 0.4 vh | 6 |
| Width | 767 for 19 apps + trash | content-sized, centred | — |

Icons are squircles (superellipse, n ≈ 5) supplied by the icon itself; the dock
never crops real app icons, it only adds a soft drop shadow
`0 1px 2px rgba(0,0,0,.25)`.

### 1.2 Material

Solving the two-backdrop equation (black wallpaper → L≈35, white wallpaper →
L≈160 inside the dock) gives an effective fill of **rgba(72, 72, 76, 0.40)** over a
blurred backdrop.

| Layer | Dark | Light |
|---|---|---|
| Backdrop | blur 24 px, saturate 160 % | same |
| Fill | `rgba(72,72,76,.40)` | `rgba(246,246,248,.45)` |
| Inner hairline (top edge brighter) | 1 px `rgba(255,255,255,.18)` | 1 px `rgba(255,255,255,.60)` |
| Outer stroke | 0.5 px `rgba(0,0,0,.25)` | 0.5 px `rgba(0,0,0,.08)` |
| Shadow | `0 10px 30px rgba(0,0,0,.25)` | `0 10px 30px rgba(0,0,0,.12)` |

Windows implementation: the dock window uses DWM backdrop blur where available
and a CSS `backdrop-filter` inside the WebView over the captured wallpaper, so the
blur stays consistent at all DPI.

### 1.3 Running indicator

* Diameter 2 video px → **0.07 `s`**, min 4 px @1080.
* Centred under the icon, centre **0.13 `s`** below the icon's bottom edge (inside the
  bottom padding).
* Colour dark: `rgba(255,255,255,.85)`; light: `rgba(0,0,0,.70)`.
* Appears with a 160 ms fade when the first window of the app appears; disappears
  with a 160 ms fade.

### 1.4 Separator and Recycle Bin

* Separator: 1 logical px wide, `1.0 s` tall, vertically centred on icons,
  `rgba(255,255,255,.22)` (light: `rgba(0,0,0,.15)`), margin **0.45 `s`** each side.
* Right of the separator: minimized-window thumbnails (if enabled), then the Recycle
  Bin (empty / full glyph, drawn as our own SVG).

### 1.5 Magnification (t = 8.2 – 12.6 s, 52.5 – 66.5 s, 70 – 98 s)

Measured scales with the pointer on an icon:

| Distance from pointer (pitches) | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| Measured scale | 1.33 | 1.27 | 1.15 | ≈1.05 |

Model (fits within 1 px): `scale(d) = 1 + (M − 1) · exp(−d² / (2σ²))`, cutoff at
`d = 3.5`, with **M = 1.33** and **σ = 1.5 pitches** for Mac Classic. `d` is continuous
(pointer x minus icon centre, in pitches), so the wave follows the pointer smoothly.

* Icons grow **upward** from a fixed baseline. The dock glass keeps its height
  but **widens horizontally** to fit the scaled icons (32 → 8 px left edge in the
  recording). Magnified icons overflow above the glass.
* Entering the dock: magnification ramps in over **110 ms**, ease-out
  `cubic-bezier(.25,.8,.25,1)` (40 → 37 → 32 → 26 → 22 → 18 → 16 px, frames 2843–2849).
* Leaving the dock: ramps out over **110 ms**, ease-in-out `cubic-bezier(.4,0,.2,1)`
  (16 → 18 → 20 → 27 → 33 → 39 → 40 px, frames 3609–3615).
* While inside: no smoothing. Scale follows the pointer every frame
  (requestAnimationFrame at the monitor's refresh rate).
* Settings: strength (M, 1.0 – 2.0), range (σ, 0.8 – 3.0 pitches), off.
* Re-measured 19 Dec over 143 frames (§13.1): peak 1.33 confirmed; the curve reaches
  1.0 at 3.4 pitches. UI System draws a raised cosine with `R = 2 × range`; default
  range **1.7**.

### 1.6 Tooltip

* Pill above the hovered (magnified) icon, horizontally centred on it.
* Height 12 video px → **2.6 vh** (28 px @1080), radius = height / 2.
* Horizontal padding 10 px @1080. Text: Inter 13 px, weight 500, `rgba(255,255,255,.92)`.
* Fill `rgba(30,30,32,.82)` with blur 20 px, 1 px border `rgba(255,255,255,.12)`.
* Gap between tooltip bottom and magnified icon top: **0.30 `s`**.
* Appears without delay when hovering; 120 ms fade in, 80 ms fade out.

### 1.7 Launch bounce (t = 54.44 – 62.87 s)

* Period **700 ms**. Amplitude **0.40 `s`** (12 video px on a magnified icon).
* Profile measured: rise 330 ms (decelerating), hang ~100 ms, fall 270 ms
  (accelerating). Modelled as `y(t) = −A · sin(π · t / T)`, which is flat at the top
  and fastest at the baseline.
* Repeats until the app's first top-level window appears, max **12 bounces**
  (8.4 s), then settles. A single bounce plays on "attention" (taskbar flash).

### 1.8 Context menu (t = 81.6 s)

* Opens above the icon, left edge aligned to the icon, gap **0.40 `s`** above the
  magnified icon. Uses the menu material in §3.3.
* Items: window list (titles), New window, Keep in Dock / Remove from Dock,
  Open file location, Show all windows, Hide (minimize all), Quit (close all windows).
* While the menu is open the pressed icon dims to 60 % brightness.

### 1.9 Drag to reorder

Not shown in the recording. Our design (`lib/reorder.ts`, `views/Dock.tsx`), the
same in every style and at every edge:

* Everything moves: pinned apps, apps that only run, single windows of a browser,
  our own sign, the Recycle Bin (its line goes with it), and the widgets among
  themselves.
* A press is a drag after 6 px (Low 11, High 3; a finger 1.7 times that) once it
  was held for 80 ms, or at once after three times the distance. Else it is a click.
* What is carried follows the pointer at scale 1.12 with a larger shadow. The others
  slide apart in about 220 ms, and a soft tile shows where it will land. Nothing
  goes behind a Recycle Bin that stands last.
* Off the dock: a pinned app or a widget goes, with a puff (opacity and scale 1 → 0.6
  over 200 ms) and "Undo" for 7 s. Anything else slides back.
* Esc, a lost pointer or a button let go elsewhere: it slides back (`carry.rs`).
* The order is `dock.order`: app keys, the window's handle while it is open and the
  id of its browser profile; never a title. It stays on this PC. An app that is not
  pinned is not pinned by moving it, and has its place again when it is opened.
* Dropped from another program (`drops.rs`): the same soft tile shows the place, up to
  twelve apps, files or folders are pinned there, with "Undo". A shortcut is pinned as
  what it opens. Nothing is moved, copied or opened.

## 2. Window animations

| Event | Recording | Duration | Easing | Notes |
|---|---|---|---|---|
| App opens | t = 64.925 s | ≤ 1 frame | — | window appears at full size; content paints ~200 ms later |
| Minimize (genie) | 68.457 – 68.910 s | **450 ms** | ease-in-out | bottom edge pinches toward the minimized slot first, then the whole window funnels in |
| Restore from dock | 71.015 – 71.548 s | **530 ms** | ease-in-out | reverse genie |
| Maximize (full screen) | 74.05 – 74.30 s | **250 ms** + 100 ms crossfade | ease-out | window scales to fill; desktop and dock slide left as a new space |

On Windows, the windows belong to other processes, so UI System does not draw
over them. Native minimize, maximize and restore animations stay in place.
Genie-style minimize from the dock, and round caption buttons on the left, belong to
the optional **Advanced module** (Windhawk, off by default, separate consent).

## 3. Top bar

### 3.1 Geometry (frame 810, t = 15.2 s)

| Property | Video px | Relative | @1080 |
|---|---|---|---|
| Height | 11 | **2.4 vh** | 26 |
| Text cap height | 4 – 5 | — | Inter 13.5 px |
| Left inset to logo | 8 | 1.0 vw | 19 |
| Logo glyph | 6 | — | 14 |
| Logo → app name | 9 | — | 20 |
| Between items | 8 – 9 | — | 20 |
| Status-item pitch | 17 | **2.0 vw** | 39 |
| Status glyph | 7 – 8 | — | 16 – 18 |
| Battery pill | 13 × 6 | — | 30 × 14, radius 4.5 |
| Right inset after clock | 6 | 0.7 vw | 14 |

### 3.2 Look

* **No background.** White text and glyphs, `text-shadow: 0 1px 3px rgba(0,0,0,.45),
  0 0 1px rgba(0,0,0,.30)` so they read on any wallpaper. An optional "light
  wallpaper" mode flips to `rgba(0,0,0,.85)` with a white glow.
* Left: our four-square **UI** glyph, then the **bold** (700) active-app name. No fake
  File/Edit menus.
* Right (default order): privacy indicator (only while in use), tray access ˄,
  notifications, Controls (four circles), Bluetooth, volume, brightness, Wi-Fi, battery
  pill, control centre, then `Wed 16 Dec 1:55 PM` (`ddd D MMM h:mm A`, follows the
  Windows 12/24-hour setting).
* **Controls** (four circles; recording t = 46.9-51 s): controls float on their own,
  no panel box: each is its own native glass (circle 52 px, 2x1 capsule, 2x2 tile with
  radius 24; gap 12), over a light blur of what is behind that fades out over 30 px
  with no edge (8 nested backdrop layers). Style switch: Glass (rim and sheen) or
  Normal (plain, denser). The plus circle edits: minus badges remove, press and release
  over another control to move, a gallery adds. Wi-Fi, Bluetooth, sound, brightness
  (DDC/CI; hidden when the display does not offer it), Now Playing. Ours: live captions, voice typing, screenshot, screen recording,
  emoji, clipboard history, on-screen keyboard, magnifier, timer, cast, project,
  colour filters, left/right balance, do not disturb (Windows' own shortcuts, tools or
  Settings pages). The recording's Apple-only items (Recognise Music, Home scenes,
  hearing) have no Windows equivalent and are left out.
* **Every other popup** (network, sound, Bluetooth, notifications, menus, control
  centre): one native glass box (same material as the dock): radius 16 (Corner
  curve 6-26), blur inside the box only, tint 32,32,36 at 0.55 (dark), rim and sheen
  (Edge shine 0.8, Reflections 0.6), soft shadow (0.7) in an 18 px margin. Rows inside
  use radius - 6 (concentric). 10 px clear gap below the bar and from screen edges.
  Icons are small glass lenses (light from above, accent when on).
* **Privacy indicator** (macOS 27.3): coloured dots while an app uses the microphone
  (orange), camera (green) or location (violet), read from Windows' capability
  consent store; click lists the apps and links to the privacy pages.
* Battery pill: rounded rect with the % inside (Inter 9 px bold). White when on
  battery, green `#30D158` while charging, yellow `#FFD60A` with dark text in
  battery saver (as in the recording), red `#FF453A` below 15 %.
* Hover and pressed: pill highlight `rgba(255,255,255,.20)`, radius 6 px, height
  22 px @1080, 100 ms fade.

### 3.3 Menus (top-left menu, frame 1473, t = 27.6 s)

| Property | Video px | @1080 |
|---|---|---|
| Width | 107 | **12.9 vw** ≈ 247 |
| Top | 12 | bar height + 2 |
| Row height | 10.5 | 24 |
| Corner radius | 6 | 14 |
| Content padding | 3 | 6 |
| Separator | 1 | 1 px `rgba(255,255,255,.12)`, inset 10 px |
| Highlight | blue pill inset 3, radius 4 | accent, inset 5 px, radius 6 px |
| Shortcut column | right-aligned, 50 % alpha | same |

Material: `rgba(40,40,42,.55)` + blur 40 px saturate 180 %, 1 px border
`rgba(255,255,255,.12)`, shadow `0 12px 40px rgba(0,0,0,.35)`. While open, the logo
carries the pill highlight. Opens in ≤ 1 frame (60 ms fade) and closes with a 180 ms
fade.

**Our menu content.** Left click on the logo opens the real Windows Start menu.
Right click shows: About this PC · UI System Settings · Windows Settings · Task
Manager · — · Sleep · Restart · Shut down · — · Lock · Sign out. Each item calls the
real Windows action.

### 3.4 Control centre (frame 1198, t = 22.5 s)

* Anchored under the top bar at the right: 6 px below the bar, 10 px from the
  screen edge.
* **4-column grid**, unit **29 video px** (64 px @1080), gap **4 video px** (10 px)
  → width ≈ 286 px @1080 (15 vw).
* Tile shapes: 1×1 = circle; 2×1 = pill (radius = h / 2); 2×2 = squircle (radius 26 px);
  4×1 sliders = pill.
* Tiles float on an almost invisible panel. Each tile: fill `rgba(255,255,255,.10)`,
  blur 30 px, 1 px border `rgba(255,255,255,.16)`, top highlight.
* Active toggle: a white circle with the glyph in accent blue. Inactive:
  `rgba(255,255,255,.14)` circle with a white glyph.
* Layout: Wi-Fi · Bluetooth · Airplane mode (pills, left column) | Now Playing 2×2
  (media controls) | Focus / Do not disturb · Night light · Battery saver |
  Display brightness slider | Volume slider | Mute · Screen snip · Project | "Edit
  controls" pill → our Settings.
* Open: **230 ms**, ease-out `cubic-bezier(.2,.8,.2,1)`, opacity 0 → 1 with scale
  0.96 → 1 from the top-right. Close: 160 ms fade.

### 3.5 Widgets / notifications panel (t = 16.86 – 17.03 s)

Slides in from the right edge, **180 ms** ease-out; closes in **150 ms**. Widgets are
squircles, radius 22 px @1080, and use the tile material from §3.4. We show
Windows notifications through the real Windows Notification Center
(`ms-actioncenter:`) and never copy notification content.

### 3.6 Confirmation card (password-prompt style, t = 40.2 s)

The recording shows a locked-app prompt. **UI System never shows a password field,
and never captures or stores passwords.** Lock calls `LockWorkStation`, and Windows'
own secure sign-in screen handles credentials. We reuse only the card *style* for
our own confirmations (for example "Restore Windows?"): width 17 vw (≈330 px), radius
16 px, centred 56 px icon, title Inter 16 px/700, body 13 px/400 at 75 %, full-width
pill buttons 30 px tall.

## 4. Notch (was: Island mode)

The first idea (a 200 x 32 pill opening to 440 x 156) was never built. The notch
follows docs/NOTCH_SPEC.md:

| | Value |
|---|---|
| Closed body, shoulders | 148 x 30, 12 each side |
| Open | 560 x 260 |
| Corner radius closed / open | 17 / 28 (continuous curve) |
| Floating gap | 8 |
| Opening spring | damping 0.82, 22.9 rad/s (peak at 240 ms, 1 % over) |
| Closing spring | damping 1, 30 rad/s |
| Clock out / contents in | 0-80 ms / 120-280 ms |
| Rest before opening / reveal zone and rest | 250 ms / 8 physical px, 400 ms |

## 5. Desktops

### 5.1 Switching (t = 13.235 – 13.80 s, 83.8 – 84.4 s)

* **560 ms** total, fastest at the start: critically damped spring, response ≈ 0.35 s
  (≈90 % complete at 350 ms).
* The whole space (wallpaper, desktop icons, top bar) slides; **the dock stays
  fixed**. A dark gap of 1.5 vw separates spaces.
* On Windows, switching uses the native virtual-desktop switch, so Windows draws its
  own slide. Our dock and top bar stay fixed and update the active desktop name.

### 5.2 Overview (t = 85.8 – 91.5 s)

* A spaces bar across the top. Collapsed: one row of name pills. On hover it expands
  in **130 ms** to 16:9 thumbnails, **7.8 vw** wide, radius 7 px @1080, pitch 9.4 vw,
  names (11 px) below.
* The current desktop has a 2 px light accent ring. A "+" button at the far right
  adds a desktop.
* The empty centre reads "No Available Windows". Ours shows the windows on the
  current desktop as cards, and a button that opens Windows Task View for the full
  window grid.
* Thumbnails show each desktop's wallpaper plus the icons of its windows. Windows on
  other desktops are cloaked by Windows and cannot be captured live.

## 6. Desktop folders (frame 5467, t = 101 s)

| Property | Video px | Relative | @1080 |
|---|---|---|---|
| Folder icon | 25 wide | 5.4 vh | 58 |
| Column pitch | 51 | **11 vh** | 119 |
| First icon top | 20 | 4.3 vh | 46 |
| Right margin (icon edge) | 3 | 0.4 vw | 8 |
| Label | 4.5 cap | — | Inter 11 px/600, max 2 lines, centred, white with shadow |
| Item count | — | — | Inter 10 px/500, 75 % alpha, e.g. "4 items" |

Folders stack in a column down the right edge, then wrap into a second column to
the left. Our folder glyph is our own SVG (rounded folder with a soft vertical
gradient, tinted by the accent colour).

## 7. Settings window (frame 5467, t = 101 s)

| Property | Video px | Relative | @1080 |
|---|---|---|---|
| Window | 323 × 326 | 39 vw × 70 vh | 760 × 760 (min 720 × 560) |
| Outer radius | 10 | — | 24 (our native glass; Windows' acrylic would cap it at 8) |
| Frame | — | — | clear 18 px margin holds the glass's soft shadow and resizes the window; maximized: square, no margin |
| Sidebar | 98 wide, inset 3 | 30 % of window | 228, inset 9, radius 15 (concentric), glass: top sheen, bright top edge, hairline, soft shadow |
| Search | — | — | 28 high, radius 8, under the traffic lights; filters pages by name and keywords, Enter opens the first |
| Sidebar row | 14 | — | 32 |
| Sidebar icon | 7 | — | 20 squircle, colour-coded |
| Selection | blue pill | — | accent, radius 8 |
| Content card | radius 6 | — | radius 13, rows 48, inset dividers, top sheen, bright top edge, hairline |
| Header | centred icon + bold title + description | — | 44 px page icon (radius 11, sheen, shadow) beside a 22 px/700 title |
| Segmented | — | — | radius 9 outside, 7 inside (2 px padding) |
| Traffic lights | 6 diameter at (12, 10) | — | ours: round close / minimize / maximize, 12 px, top-left |

Dark surfaces: window `#1E1E20`, sidebar `#2A2A2D` at 92 %, cards `#2C2C2E`,
dividers `rgba(255,255,255,.08)`. Light: `#F5F5F7`, `#FFFFFF` at 80 %, `#FFFFFF`,
`rgba(0,0,0,.08)`.

## 8. Colour and type

| Token | Dark | Light |
|---|---|---|
| accent (default) | `#0A84FF` | `#007AFF` |
| destructive | `#FF453A` | `#FF3B30` |
| success | `#30D158` | `#34C759` |
| warning / saver | `#FFD60A` | `#FFCC00` |
| text primary | `rgba(255,255,255,.92)` | `rgba(0,0,0,.88)` |
| text secondary | `rgba(255,255,255,.55)` | `rgba(0,0,0,.50)` |

Typeface: **Inter** (SIL OFL 1.1), bundled. Weights 400, 500, 600, 700, with
`font-feature-settings: "cv11", "ss01"` and tabular numbers for the clock and
battery. Text-size setting: 90 – 130 %.

## 9. Motion summary

| Token | Value |
|---|---|
| `dock.magnify.in` | 110 ms `cubic-bezier(.25,.8,.25,1)` |
| `dock.magnify.out` | 110 ms `cubic-bezier(.4,0,.2,1)` |
| `dock.bounce` | 700 ms period, `sin`, amplitude 0.40 s, ≤ 12 repeats |
| `dock.tooltip` | 120 ms in / 80 ms out |
| `dock.dot` | 160 ms fade |
| `menu.open` / `menu.close` | 60 ms / 180 ms fade |
| `cc.open` / `cc.close` | 230 ms `cubic-bezier(.2,.8,.2,1)` scale .96 → 1 / 160 ms |
| `widgets.open` / `close` | 180 ms slide / 150 ms |
| `overview.expand` | 130 ms |
| `desktop.switch` | 560 ms critically damped spring (native on Windows) |
| `notch.open` / `close` | spring 22.9 rad/s, damping 0.82 (peak at 240 ms, 1 % over) / spring 30 rad/s, critically damped |
| `window.minimize` / `restore` | 450 ms / 530 ms genie (Advanced module only) |

The animation-speed setting multiplies every duration (0.5× – 2×). "Reduce motion"
replaces movement and scaling with 120 ms opacity fades and turns magnification and
bounce off. All animation runs on `requestAnimationFrame` at the monitor's refresh
rate, and only while something is moving. There are no idle timers.

## 10. Wallpapers

Apple wallpapers are not used. UI System ships its own procedurally drawn vector
wallpapers (SVG with gradients and blur), inspired only by the general mood of the
recording: **Dune** (warm sand and slate folds), **Graphite** (dark looping
ribbons), **Frost** (cool vertical light streaks). Users can pick any image.

## 11. Glass (research, macOS 27.3 Golden Gate, Dec 2026)

Public sources only (Apple's WWDC25 sessions "Meet Liquid Glass" and "Get to know the
new design system", Apple newsroom, 9to5Mac, MacRumors, Macworld). No Apple assets:
values and rules, drawn again by us.

**Material.** Glass shows the content behind it blurred, under a tint; it defines
its shape by *lensing* (light bent at the edges), *specular highlights* (light from
the environment catching the rim) and an adaptive *shadow* (stronger over busy
content such as text, weaker over plain light backgrounds). Bigger shapes read as
thicker glass: deeper shadow, stronger edge light, softer scatter. Golden Gate adds a
darker outer edge and brighter highlights for depth.

**Variants.** *Regular* (default) adapts its tint to what is behind. *Clear* is
permanently more transparent and needs a dimming layer for legibility. Never mix the two in one group.

**Transparency slider** (System Settings > Appearance): one control for all glass,
three notches (clearest, medium = default, most opaque) with values between them.
The Dock changes most along it, from wallpaper clearly visible to an opaque, defined
material. Ours: Settings > Dock > Glass (0 ultraclear .. 1 tinted, default 0.4).

**Curves.** Windows share one radius, 20 pt (Tahoe used 26, earlier macOS 10).
Concentric rule: a nested shape's radius = its container's radius minus the inset
(never larger than the container's). Large controls are capsules (radius = height/2);
small and medium controls are rounded rectangles.

**Control Center.** Controls in three tile sizes: small 1x1 (a circle with an
icon), medium 2x1, large 2x2 (Now Playing, sliders). *Edit Controls* opens a
gallery to add any control (search, categories), drag to rearrange, remove without
losing it; a plus button adds controls.

**Our numbers** (Windows, CSS px at 100 %; scale with the display):

| Part | Value |
|---|---|
| Backdrop blur | Windows' host backdrop (DWM's own strong blur; measured: 8 px stripes behind the dock fade from 127 to under 5 levels of contrast) |
| Tint, dark / light | 72,72,76 / 246,246,248 at the Glass setting (0.4) |
| Edge light | inner rim 1.25 px, 1.6 px inside the hairline; white 0.70 x Edge at the top, 0.10 at the middle, 0.32 at the bottom |
| Reflection | sheen white 0.30 x Reflection at the top, 0.07 at 22 %, 0 at 62 %, 0.10 at the bottom edge |
| Hairline | white 0.10 + 0.14 x Edge (dark), black 0.10 (light) |
| Radii | window 8 (Windows' own rounding, which keeps the system shadow); sidebar and cards 12; fields 8; controls capsule |
| Control Center unit | 52 px circle, gap 10, medium 2x1, large 2x2 |

**What Windows cannot do.** Real refraction (bending the picture behind the glass)
needs a displacement effect on the backdrop. Windows gives apps the blurred backdrop
but no way to distort it: the effects pipeline is not available outside Win2D, and it
crashed the compositor process in our test. So our glass blurs, tints and lights its
edges, but does not refract. The bright rim and the bottom caustic are lighting, not
lensing.

## Desktops strip cards

* Card = the desktop's wallpaper (cover), radius 0.047 x card width; current card
  ringed white 2 px. No app logos.
* The front window on that desktop (top of the z-order, not minimized, not a tool
  window) as a live DWM thumbnail, fitted inside 80 % x 78 % of the card, centred.
  Shown after the drop, removed before the lift (DWM thumbnails cannot follow CSS
  motion or be clipped to a rounded rect).

## Notification Center (right edge)

* Trigger: cursor still on the right edge for 0.4 s (setting), from the bar's bottom
  + 8 px to 56 px above the screen bottom; no mouse button held; no fullscreen app;
  never when the dock is on the right.
* Panel: one native glass box, 340 px wide (x Size), 10 px from the right edge and
  below the bar; widgets are cards (radius = box radius - 6) with a top sheen and a
  bright top edge: clock + 3 cities, Notifications, month calendar, Now Playing.
* Shown without activation (SWP_NOACTIVATE); closes 0.28 s after the cursor leaves
  the window, on Escape (once clicked) or when something else is clicked.

## 12. Design reference PDF, checked (17 Dec 2026)

Source: the user's "macOS UI System Design Settings" PDF (12 pages, made with
ChatGPT; kept in reference\, not in the repo). It holds no pictures; its ten links
are Google Image searches, which returned only a block page, so they showed nothing.
It was treated as a guide. Every number was checked against the user's video (this
spec, sections 1-11) and Apple's own pages: Human Interface Guidelines (typography,
materials, the menu bar, dark mode, accessibility) and Mac Help (Desktop & Dock
settings, Hot Corners). Where they differ: the user's instructions, then the video,
then Apple, then the PDF.

| Item | PDF says | Checked against | UI System uses |
|---|---|---|---|
| Typeface | SF Pro / SF Mono / SF Symbols | Apple's fonts and symbols may not be copied (user's rule) | Inter (OFL) and our own icons, unchanged |
| Body text | 13-15 pt | HIG: macOS default 13 pt, minimum 10 pt | 13 px body, nothing under 10 px |
| Large title | 28-34 pt | HIG macOS table: Large Title 26 pt (read from a summary of the page, not verbatim) | 22 px page titles (video) |
| Menu bar height | 24-30 pt | HIG: "The menu bar's height is 24 pt"; video: 2.4 % of screen height | 2.4 vh (26 px at 1080), from the video |
| Menu bar text / icons | 12-14 pt / 13-17 pt | video | 13.5 px text, 16 px icons, unchanged |
| Dock icon size | 32-48 pt | video shows larger; Mac Help: Size is a free slider | 6 vh default (65 px at 1080), slider |
| Dock magnification | 1.2-1.7x | Mac Help: a slider, no limit given; video ~1.33 | 1.33 default, slider |
| Dock radius / padding / gap | 16-24 / 8-14 / 5-12 pt | video | from the video (sections 1.x), unchanged |
| Control Centre / panels radius | 16-24 pt | video and section 11 | 16 px, Corner curve 6-26 |
| Notification cards radius | 12-18 pt | concentric rule (PDF section 13, HIG) | box radius - 6 (10 at the default 16) |
| Settings sidebar / rows / padding | 210-270 / 30-40 / 24-36 pt | video | 228 / 32 / 28 px, all inside the PDF's ranges |
| Settings groups radius / row height | 10-16 / 42-58 pt | video | 13 / 48 px |
| Window radius | 10-18 pt | video: 24 px at 1080 for the Settings window | 24 px (corrected back from 22) |
| Traffic lights | 11-13 pt, gap 6-9 | video | 12 px, gap 8 |
| Glass opacity | 65-90 % | HIG: regular Liquid Glass is translucent; clear glass needs a 35 % dimming layer over bright content; video: clear dock | dock stays clear (user's setting); glass behind text at least 75 % by default (contrast, below) |
| Glass edge / shadow / highlight | 8-20 / 8-18 / 5-15 % | section 11 measurements | inside those ranges |
| Contrast | "sufficient" | HIG: at least 4.5:1, aim for 7:1 for small text | secondary text raised from 50-55 % to 72 % strength; worst case over any wallpaper 4.7:1 (was 2.8:1) |
| Control size | none | HIG macOS: 28 x 28 pt default, 20 x 20 minimum | switches 38 x 22, buttons 24-28 high; kept |
| Motion | hover 100-180, panels 180-300 ms | section 9 | tooltips 120 ms, strip 220 ms; unchanged |

Corrections made to the PDF: large-title size (26, not 28-34); menu bar 24 pt per
Apple (its upper bound 30 is not in the HIG); dock icon size and magnification are
free sliders on macOS, not fixed ranges; window radius from the video, not 10-18; Apple
fonts and symbols replaced by our own; a 4.5:1 contrast floor added (the PDF gives
none).

### Light, Dark and Auto
Appearance > Auto / Light / Dark changes UI System only (never the Windows theme).
Auto follows Windows' app mode live. Light: light glass (246, 246, 248) with dark
text (88 %) and a white halo on the top bar; Dark: dark glass with white text and a
dark halo. Dock name labels, menus, popups, the strip, the Notification Center, the
Controls and Settings all follow it.

### Settings the PDF lists
| Setting | Where | Status |
|---|---|---|
| Appearance Light / Dark / Auto, accent, text size | Appearance | done |
| Increase Contrast, Reduce Transparency, Differentiate Without Colour | Appearance > Accessibility | new |
| Reduce Motion, animation speed and style | Animations (also Accessibility) | done |
| Dock position, size, magnification, auto-hide, open-app indicators, separator, Trash, bounce, glass | Dock | done |
| Show suggested and recent apps in the Dock | - | possible, not built (ROADMAP) |
| Minimize effect, title-bar double-click, minimize into app icon | - | Windows can't: other apps' windows are drawn by Windows / the apps |
| Menu bar status items and order, clock format, app name | Top Bar, Top Right | done |
| Control Centre modules (add, remove, reorder) | Top Right | done (Wi-Fi / Bluetooth hide when the PC has none) |
| Notification Centre | Top Bar (right edge) | done; notification cards can't be shown: Windows lets only packaged apps read notifications |
| Hot Corners (four corners, actions, delay, modifier key) | - | queued (E) |
| Mission Control: overview of windows and desktops | - | queued (F); creating desktops or moving other apps' windows between them: not with Windows' public API, and the user's rule forbids rearranging desktops |
| Stage Manager | - | Windows can't: no way to group and stage other apps' windows safely |
| Screensaver | - | queued (G) |
| Mouse tracking speed, scroll speed, natural scrolling, secondary click, acceleration; pointer size | General > Mouse, trackpad and pointer | opens Windows' own settings; UI System never changes them |
| Trackpad gestures | - | Windows owns them (Settings > Bluetooth & devices > Touchpad) |
| Traffic lights and rounded corners on other apps' windows | - | Windows can't without injecting into other apps (not done) |
| Desktop widgets, dynamic wallpaper | - | possible later (ROADMAP); UI System never changes the Windows wallpaper |

## 13. Research, 19 Dec 2026: measured and sourced numbers

Each number is marked **verified** (read from an Apple page, or measured from the
user's video with the method given) or **estimated** (a common value not confirmed
from a primary source, or a judgement where Apple publishes nothing).

### 13.1 Dock magnification curve (measured from the video)
Method: the six leftmost dock icons were found by colour along the rest icons'
middle row (y = 436 of 464) in every frame of t = 0-15 s; frames where all six
segmented cleanly were kept (559), and the 143 where an icon was 37 px or wider
(hovered) were fitted. Rest width 31-33 px (std < 1 px over 137 rest frames), pitch
39.5 px, icon = 0.81 pitch. Scale = width / that icon's rest width; distance = rest
centre minus pointer, in pitches; the pointer of each frame is a free parameter of
the fit (it is not read from the cursor). Scripts: kept outside the repo (they read
the user's video).

| Distance (pitches) | 0-0.5 | 0.5-1 | 1-1.5 | 1.5-2 | 2-2.5 | 2.5-3 | 3+ |
|---|---|---|---|---|---|---|---|
| Scale, median | 1.31 | 1.28 | 1.22 | 1.13 | 1.09 | 1.00 | 1.00 |

| Shape (pointer at d = 0) | Fit | RMS error |
|---|---|---|
| Raised cosine `1 + A(1 + cos(pi d / R)) / 2`, 0 past R | A = 0.33, **R = 3.4** | 0.97 px |
| Gaussian `1 + A exp(-d^2 / 2 sigma^2)` | A = 0.34, sigma = 1.30 | 1.00 px |
| Linear cone `1 + A max(0, 1 - |d| / R)` | A = 0.38, R = 3.0 | 0.98 px |

**verified (measured)**: peak 1.33 (unchanged); the curve reaches 1.0 at about 3.4
pitches from the pointer. The three shapes differ by less than the video's
resolution (~1 px), so the shape itself is not decidable from it; the raised cosine is
kept (smooth everywhere, exactly zero past R: icons beyond do not move at all).
Change: our default range 1.5 -> **1.7** (`R = 2 x range = 3.4`). Distances are in
rest positions, as in our map (the point under the pointer stays fixed).
Not measurable here: the curve of the very last icon at a dock end (none hovered in
clean frames); grow/shrink timing stays as in 1.5 (110 ms, frame-counted).

### 13.2 Spring motion
* **verified** (Apple, SwiftUI `Spring` documentation, example "Spring(duration: 0.5,
  bounce: 0.3) // (1.0, 157.9, 17.6)" for mass, stiffness, damping): with mass 1,
  `stiffness = (2 pi / duration)^2` and `damping = 4 pi (1 - bounce) / duration`
  (both reproduce Apple's 157.9 and 17.6). This is the formula UI System uses to turn
  a (duration, bounce) pair into a spring.
* **estimated** (SwiftUI presets as commonly cited; Apple's pages say only "predefined
  duration"): smooth = 0.5 s, bounce 0; snappy = 0.5 s, bounce 0.15; bouncy = 0.5 s,
  bounce 0.3. The legacy `.spring()` default is response 0.55, damping fraction 0.825
  (tutorial source, not Apple's page).
* Use in UI System: magnification grows and shrinks on a critically damped spring,
  `x(t) = target + (c1 + c2 t) e^(-w t)`, **w = 42 /s** (duration 2 pi / w = 0.15 s):
  **verified (fitted)** against the frame-counted grow in §1.5 (62 % at 50 ms, 77 % at
  67 ms; the video: 58 % and 75 %). The velocity carries over when the target flips
  (leave and re-enter: no jump). The page and the native glass tracker run the same
  formula (Dock.tsx `spring`, glass.rs `spring`, unit-tested). Popups and panels:
  snappy 0.3 s, **estimated**; the launch bounce stays the measured 700 ms period.

### 13.3 Dock and menu bar sizes
* **verified** (Apple MDM Dock payload reference): `tilesize` default 64, `largesize`
  default 128 (pixels, the largest magnified tile); the System Settings slider spans
  16-128. Mac Help: size and magnification are free sliders, no numbers given.
* **verified** (§12, HIG): menu bar 24 pt. On macOS 26 the menu bar is fully
  transparent by default (Apple newsroom, June 2025: "a completely transparent menu
  bar"); "Show menu bar background" brings the material back. UI System: Top Bar >
  "Show top bar background" (default off: clear over the desktop, frosted over
  windows).
* Video (§1): our defaults stay as measured there (dock 6 vh icons, 1.33 peak).

### 13.4 Liquid Glass (Apple newsroom June 2025 and WWDC25 session 310)
* **verified**: Dock and app icons are "crafted from multiple layers of Liquid Glass"
  with "specular highlights"; the material is adaptive: it changes with the
  brightness of what is behind it; the Dock has light, dark, tinted and clear looks
  (macOS 26); non-interactive items (titles, status indicators) should not sit on
  glass; window corners grow so they stay concentric with glass toolbars.
* **estimated** (HIG pages render in the browser and could not be read here): layer
  order used by UI System, back to front: blurred backdrop (refraction stand-in) ->
  tint (light/dark/tinted/clear) -> soft inner shadow at the bottom edge -> top
  specular rim (1 px, brighter at the top) -> reflection gradient -> content. Numbers
  stay those measured in §11 until checked on screen against the video in phase 5.
* **verified** (§12, HIG): clear glass over bright content needs a dimming layer
  (35 %) for legibility; small text needs 4.5:1.

### 13.5 Sources
Apple: SwiftUI `Spring` and `Animation` documentation (developer.apple.com, .md
pages); Mac Help "Change Desktop & Dock settings on Mac"; Apple Platform Deployment /
Device Management "Dock" payload; Apple Newsroom "Apple introduces a delightful and
elegant new software design" (June 2025); WWDC25 session 310. Community (marked
estimated where used): SwiftUI tutorials for preset values. The user's reference
video (frames, `reference\`, not in the repo).
