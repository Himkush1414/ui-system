# Where to find it

Every finished feature of the 22 December feedback, and the way to it. "Gear" is
the gear at the end of the notch's icons (Notch > Settings). All of it is on
`main`.

**Newest installed copy (2026-12-25):** everything up to #260. Not in it yet: the Control Centre
fix (#262); it comes with the next build. What is left, and in which order: the top of `docs/PROGRESS.md`.

**Is it in the build I am running?** Every part is in a build made after its
merge. To get the newest: right-click the Dream UI icon near the clock > Quit,
then in PowerShell, in the project's `app` folder:

```powershell
npx tauri build --debug --no-bundle
```

and open **Dream UI** from the desktop or the Start menu as always.

| Part | What | Click path | Merged |
|---|---|---|---|
| 27-12 dock | Icon size, Space between icons and Padding together, under a small picture of your own dock on your screen that follows the sliders. It says so when the dock is as long as the screen allows | Settings > Dock > Size; for the Pro Dock also its nine dots > Look | #271 |
| 27-12 dock | Widgets, "i", "+" and the nine dots at the left and right edge too | Settings > Dock > Position on screen | #271 |
| 27-12 dock | More things than fit: the icons get smaller, and after that the dock scrolls | The dock itself: turn the wheel over it | #271 |
| 27-12 1 | Move anything along the dock, in every dock style: apps, single browser windows, the Recycle Bin, widgets. Off the dock removes a pinned app (Undo shows); Esc stops a drag | The dock itself; on/off, sensitivity, speed and "Reset order": Settings > Dock > Moving things | #265 |
| 27-12 1 | Drop an app or a file from Explorer, the desktop or Start onto the dock: it is pinned where you let go (Undo shows) | The dock itself; on/off: Settings > Dock > Moving things > Drop to pin | #266 |
| 27-12 2 | "Grab to switch desktops" says in plain words what it needs (a mouse hook) and is off until you switch it on; if it was on for you, it stays on | Settings > Modules; its switch: Settings > Top Bar > Advanced > Desktops | #267 |
| 27-12 4A | All nine docks, one per row, each with a photograph of the real one | Settings > Dock > Style | #268 |
| 27-12 4B | Status wings without the box behind them; they fade when they go | Settings > Modules > Status wings | #268 |
| 27-12 4D | One switch for the top bar; its signs stand beside the notch, never under it | Settings > Top Bar > Use the top bar | #268 |
| 27-12 2 | How to sign the app, what it costs, and how to report a false virus alarm | `docs/SIGNING-PLAN.md` | #267 |
| 27-12 2 | What virus scanners may look at twice, and what starts other programs | `docs/SECURITY-NOTES.md` | #267 |
| C4 | Side panel: a small dot at the left or right edge opens quick settings and your apps | Settings > Modules > Side Panel (off at first); its own settings: the gear in the panel | #243 |
| E6 | Aura Dock: the glass and icons of the Mac x Window Dock in two halves, curved around a small orb, with its own settings, groups and an edit mode | Hidden for now, waits for the owner's reference (one flag, `AURA_OFFERED` in `app/src/lib/dock.ts`) | #247 |
| E6 | Pro Dock: everything the Mac x Window Dock has, and more: day, quick tiles, recent apps, battery rings, a light that passes over it | Settings > Dock > Style > Pro Dock; its nine dots open its own settings | #248 |
| 25-12 1 | Music page in two halves: words, sound, or players beside the song; "Full width" is the old one | Notch > gear > Music > Beside the song | #260 |
| 25-12 2 | Which browser windows have a profile picture, and why one has not | Settings > Dock (Mac x Window or Pro) > Browser profiles | #260 |
| 25-12 3 | Control Centre: icons in the middle of their tiles, lower tiles, the round buttons close together | The Control Centre sign at the right of the top bar | #262 |
| E4 | Lyrics: the song at the left, its words at the right, from your own .lrc or text files | Notch > Music > the CC button; the folder: gear > Music | #249 |
| E5 | Battery rings: this PC and connected Bluetooth devices, in the notch, docks with tiles, top bar and Settings > Home | By themselves when there is something to show; General > Batteries of connected devices; Notch > gear > Messages | #250 |
| E7 | Agents, for developers: which Claude Code projects changed lately | Notch > gear > Weather and screen time > Agents, for developers (off at first; not in the Store build) | #251 |
| E9 | Two new notch types, Drop and Prism (the "Orb" eyes that came with them are out of the picker since #260) | Notch > gear > Shape | #252 |
| 19 | The living logo: dunes that flow behind glass | Settings > General > About; at the start: Notch > gear > When it shows > The logo says hello too (off at first) | after #252 |
| E2 | Eyes: Halo (two rings of glass that fill with light), softer light, only the eyes for a moment, reactions to clicks | Notch > gear > Eyes; Activity; Playful reactions | #244 |
| E3 | See-through notch: Frosted and Matte fog, tints, fog | Notch > gear > Colour and glass > Background | #245 |
| E3, E8 | Clear glass that bends our own background; a picture of yours behind the notch, with a frame to place it | Notch > gear > Colour and glass > Material, and Background > Picture | #246 |
| C3 | Status wings: two glass pills beside the notch with the signs you choose | Settings > Notch > Status Wings (off at first) | #242 |
| C2 | Full Notch: short and very wide, a row of buttons, what goes on, four small faces that open | Settings > Notch > Shape > Full Notch; which faces: Gear > The four faces | #241 |
| C1 | App grid: every app of the Start menu on pages of icons, in a box or over the screen | Settings > Modules > App Grid (off at first); then the dock's nine dots, the top bar's Windows sign, a hot corner or a shortcut | #240 |
| P0-A | The notch no longer goes blank | Gear > Eyes > any design | #192 |
| P0-B | Files dropped on the notch | Drag a file to the top centre > Drop here | #190 |
| P1 | Shut down, restart, sleep, lock, sign out | Notch > Controls > Power | #193 |
| P2 | Weather for several places | Notch > Weather; cities: Gear > Weather, screen time | #194 |
| P3 | Ten kinds of eyes, headphones, nodding | Gear > Eyes; headphones show while music plays | #195 |
| P4 | Eight clock styles, colour of the date | Gear > Time and date | #196 |
| P4 | Seven scenes for Home | Gear > When it shows > What Home shows | #196 |
| P4-B | Hide and Show | Notch > Home, beside the date; also Gear > When it shows > Keep it hidden | #197, #198 |
| P4-C, Q3 | Song progress: a small aurora along the closed notch's bottom edge, moving with the music (or a colourful Wave, or Off) | Closed notch while music plays; choice: Notch > Gear > Time and date > Song progress; Wave: Notch > Music | #213 |
| P5 | Nine backgrounds beside black | Gear > Colour and glass, at the top | #200 |
| P6 | Brightness that follows at once | Notch > Controls > Brightness | #200 |
| P7 | Looks of the dock's icons | Settings > Dock > Advanced > Icons | #201 |
| P8 | Notifications of your apps (Off until you say yes) | Gear > Messages > Notifications of your apps; read them: Notch > bell | earlier |
| N1 | Buttons above the song, and Shut down | Notch > Home; choose the buttons: Gear > Quick actions | #202 |
| N2 | Two players: dots, pull the song aside | Notch > Home or Music, while two apps play | Music: earlier; Home: #202 |
| N3 | Every settings page opens at the first click | Gear > any page | #192, #202 |
| Q1 | Hot Corners: every action can be picked, also while they are off | Settings > Modules > Hot Corners | #211 |
| Q4 | Updates: Check for updates, the banner "New version ... available. Download?", progress, "Restart to finish", and a badge. The Download button appears once the owner has made the update key | Settings > General; the banner also on Home | #216 |
| Q3 | Memory and disk space by part, with an exact total; Clear caches | Settings > General, "Memory and storage" | #216 |
| Q5, A4 | How icons arrive: At once, Rise, Drop, Pop, Fade; now seen at the start, when an app opens and when you pick one | Settings > Dock > Advanced > Icons (click the picture to see it again) | #218 |
| Q5, A4 | Dock types: the Shelf mirrors its icons; new Full width, Tiles and Line | Settings > Dock > Style | #218 |
| Q3, A3 | Fifteen kinds of eyes: Smiley, Glasses, Ghost and Ninja are new drawings; Dragon, Visor, Astro, Alien, Fox and Panda came; the Owl went (it is Normal now) | Gear > Eyes | #217 |
| Q3, A3 | Hands with fingers, only while they do something | They come by themselves | #217 |
| Q3, A2 | A moving sky behind the WHOLE notch and all its pages: None and nine more. It was behind the eyes only; what you had chosen moved along | Gear > Colour and glass > Moving sky | #217, #229 |
| Q3, A3 | The time or the date steps aside for a moment | Gear > Eyes > Activity: Off, Calm, Normal, Lively | #217 |
| Q4, A4 | A background for the closed notch of its own: black (as before), as open, any background or gradient | Gear > Colour and glass > While it is closed | #218 |
| Q4, A4 | Side rail, Deck and Bead look better: the minutes run round the Bead's rim, the open page is lit in the accent | Settings > Notch, pick the type | #218 |
| 24-12 A3 | The closed notch shrinks to its eyes when nobody uses it (1, 1½ or 2 minutes); the cursor brings it back at once. Off at first | Gear > When it shows | #232 |
| 24-12 A4 | "Hello" at the start in every notch type; on or off | Gear > When it shows | #232 |
| 24-12 A5 | After a restart everything you had on is on again; the Top Bar and the Dock in the taskbar's place ask once, or never with "Bring everything back at the start" | Settings > General, "Start with Windows" and the row under it | #234 |
| 24-12 A6 | Dock "Mac x Window": every browser window with the picture and name of its profile | Settings > Dock > Style: Mac x Window, then point at a browser window | #235 |
| 24-12 A6 | The "i" on the left of that dock: always there, or it goes when a window needs its place (smart hide) | The dock itself, its left end | #235 |
| 24-12 A7 | Settings in six places: Home, Notch, Dock, Top Bar, Modules, General. A place with several pages has them as tabs on top; nothing was removed | Settings, the sidebar | #236 |
| 24-12 A7 | "Reset this page": asks once, and Undo brings back exactly what was there | The foot of a Settings page | #236 |
| B1 | New notch type "Mac Notch": a camera cut-out, hello at the start, a Home of tiles you choose (pencil), arrows between pages | Settings > Notch > Type; then the pencil on its Home | #219 |
| B1 | Hello on or off, "Play it now", the song or the time while closed, the battery ring | Gear in the notch > Mac Notch | #219 |
| B4 | Working names in one file | app/src/lib/names.ts | #219 |
| B2 | Mac x Window Dock: floating, small icons, widgets at the left | Settings > Dock > Style; or right-click the dock | #220 |
| B2 | Its widgets, and the clock with hands | "+" in the dock; or Settings > Dock > Widgets | #220 |
| B2 | Its folder: drag an app onto it; click opens it; x or dragging out takes it back | The dock itself | #220 |
| B2 | One icon for each browser window | Settings > Dock > Widgets (on in this style) | #220 |
| B3 | Mac x Window Bar: tabs of the open apps, signs at the right | Settings > Top Bar > Top bar style; or right-click the bar | #221 |
| B3 | Drag tabs and signs, take them away, bring them back | Right-click the bar > Arrange; or Settings > Top Bar > Arrange the bar | #221 |
| A1 | The window overview opens without a stutter | Hot corner "Window overview" | #222 |
| A1 | Notch, dock, top bar, pop-ups and overview move alike, and pop-ups fade with their glass | Everywhere | #210 |
| Logo | The new logo: the picture from 64 px up, a small wave drawing below | The program, tray and shortcuts, Settings (Home, About), the dock, the installer | #212 |
| Polish | Dock, launcher and window overview, sharp and in line at 100 to 200 % | Everywhere | the polish PR after #212 |
| Fix | Clicks work again in the middle-left of the screen when the top bar is hidden | Everywhere | the dead zone PR after #226 |
| Logo | The new logo in the program itself, its shortcuts and its windows | Desktop, Start, taskbar | the wrap-up PR after #227 |
| A1 | Shape and content layout of the notch, two choices with live pictures; two new layouts: Named list and Tile grid | Settings > Notch, or Gear > Shape and layout | #230 |
| Q2 | Home: your name and picture (only on this PC), About with "Made by", setup, the emergency keys | Settings > Home | #215 |
| Q2 | Every feature with its switch: a page of its own | Settings > Modules | #215 |
| Q2 | Presets | Settings > General; Settings > Home, "Run setup again" | #215 |
| Q7, P4-B | Hide or Show the dock: it slides away and comes from its screen edge | Settings > Dock, "Dock on the screen"; or right-click the dock | #214 |
| Q7, P4-B | Hide or Show the top bar: it comes from the top edge | Settings > Top Bar, "Top bar on the screen"; or right-click the bar | #214 |
| Q6 | Small live preview strips in place of the big picture; the Windows sign is always at the left | Settings > Top Bar; Settings > Top Bar > Drop-downs | #214 |
| | Every keyboard shortcut (new) | Settings > General > Keyboard shortcuts | #206 |
| | Icons in the search launcher (new) | Switch on Home > Extras > Search launcher, then Alt+Space | #205 |
| | Types of notch | Settings > Notch | earlier |
| | Styles of the dock | Settings > Dock > Style, or right-click an empty part of the dock | earlier |

Partial: P9 (polish) and P10 (pixel pass) go on; see [POLISH.md](POLISH.md).
