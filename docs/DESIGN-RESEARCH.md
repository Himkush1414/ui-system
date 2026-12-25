# Glass, orbs, notches and docks: what others found out

Read on 2026-12-24 for the liquid glass docks and notches. Principles only: no
code, picture or asset of anybody here is used. Our shaders, art and motion are
our own (`app/src/lib/liquid`, `app/src/lib/aura.ts`).

## Checked and not used: ReactDrops

`liquid-glass-logo` and `liquid-glass-orb` (reactdrops.dev). Both files and what
they need were read, nothing was installed. They hold no install scripts, no
network calls and no tracking. Their licence ("ReactDrops Component License
1.0") allows finished products, also closed ones, but not passing the components
on as source. This repository is public, so keeping them here would do just
that. Only the idea was taken, a ball of glass with slow smoke in it and a few
states, and the measures the owner chose for it (`ORB` in `lib/liquid/orb.ts`)
mean in our shader what their names say.

## What good glass does

| Principle | Seen in | How it is here |
|---|---|---|
| A sheet of glass is flat in the middle and bends only at its rim | Infinite Liquid Glass Grid (Codrops), Building Glass for the Web (Aave) | The distance to the edge gives the height; past the rim nothing bends, so text over it stays straight |
| Red and blue bend by different amounts, by very little | WebGL2 glass write-ups (Plain English, dev.to) | Seven samples along the bend, only where it is steep |
| Clear glass is hard to read over | Critiques at uxdesign.cc and Infinum | Text decides: the glass thickens, or bright places give way, until 4.5:1 is there |
| Glass is a layer for controls, not for content, and never glass on glass | Apple's session 219 of 2025 | One body of glass; the icons are its content and are more solid |
| Light says it is glass, more than blur does | All of them | A thin bright line, a breath of shadow inside it, light from the upper left and its echo below |
| SVG filters cost a repaint of everything under them | Smashing Magazine on displacement filters | One WebGL context for a window, drawn only when something changed |

## What good orbs do

Looked at: the state models of orb-ui and the Orb of assistant-ui (names of
states only).

* A state is a change of movement first and of colour second. Success and error
  are the only two with a colour of their own.
* From any state into any other without a cut: measures are mixed, not films.
* At rest it is nearly still. Something that always moves is soon in the way.
* Loudness moves its body by a few per cent. More looks like a toy.

## What makes a dock feel right

* What is under the pointer stays under it. Everything else makes room.
* The end of the dock moves with the icons, or it looks torn: one clock.
* Things come from somewhere and go somewhere. Here: out of the orb and into it.
* It can be turned round in the middle of any movement.
* Restraint: one surprise (how it forms), and all else is calm.

## What was left out on purpose

* Bending the live desktop behind a window. Windows gives an app that picture
  only through screen capture, and this app does not look at the screen. Behind
  the glass Windows itself blurs, and we never see it.
* Glass that wobbles with every movement of the pointer; bounces past the end by
  more than a hair; rainbow rims.

# Second round, 25 December 2026: why the first Aura Dock was wrong

The owner disliked it: silver, heavy, another world than the Mac x Window Dock.
So: what do docks that look expensive do? Read again, principles only; no code,
art or asset was taken. Design showcases (Dribbble, Behance) gave no page that
could be read, so this rests on articles, component pages and dock projects.

| What makes it look premium | Where it was seen | What the new Aura Dock does |
|---|---|---|
| Colour belongs to the icons, the glass stays quiet. All-clear icons are "too much glass" | TechRadar on macOS Tahoe; BGR on Janum Trivedi's dock concept | Real icons in full colour; glass icons are an option |
| Few effects. Many at once were called "gaudy" and "glitchy" | OMG! Ubuntu on Dhruva Dock | No metal, no colour splitting, no swelling surface. One signature: the orb |
| Depth from one thin light line and one soft shadow | Glass docks on 21st.dev and Framer; OMG! Ubuntu on Liquid Glass for GNOME | The very hairline, rim, sheen and shadow of the Mac x Window Dock |
| Glass needs a real blur of what is behind it | Framer's Refraction Dock; kwin-effects-glass | Windows' own blur, in the outline of each half |
| Magnification is a bell curve and pushes the neighbours aside, never in steps | flutter_mac_dock, Magic UI, Framer docks | A raised cosine, a spring that can turn round at any moment, one clock for icons and ends |
| Icons stay sharp when they grow: drawn at their full size | Windhawk's macOS dock mod; complaints about soft icons on MacRumors | Drawn at the largest size and made smaller, on whole pixels at rest |
| The dock does not change its length for nothing | Plank's bug list (it shrank while an icon was only moved) | It changes length only when an app comes or goes |
| Movement must say something. "Motion for motion's sake is not usability" | Nielsen Norman Group on Liquid Glass | A breath of glass around an icon that comes or goes, then nothing |
| A shader that always runs costs battery | OMG! Ubuntu (59 to 38 % in one test) | Only the orb is a shader, and it rests after 9 seconds |

Measures kept from the Mac x Window Dock, not invented anew: icon size, padding,
space between icons, corner, distance to the screen edge, tint and blur. The orb
is one icon wide, with a quarter of an icon of free space around it.

Pages: [BGR](https://bgr.com/tech/this-mac-dynamic-dock-concept-is-everything-we-want-for-the-next-macos-update),
[Refraction Dock](https://www.framer.com/community/marketplace/components/refraction-dock/),
[Glass Dock](https://www.framer.com/community/marketplace/components/glass-dock/),
[21st.dev](https://21st.dev/@ruixen.ui/components/dock),
[Magic UI](https://magicui.design/docs/components/dock),
[flutter_mac_dock](https://pub.dev/packages/flutter_mac_dock),
[Windhawk](https://windhawk.net/mods/macos-style-dock),
[Plank](https://bugs.launchpad.net/bugs/1492943),
[MacRumors](https://forums.macrumors.com/threads/im-sorry-but-liquid-glass-looks-cheap.2466055/page-2);
TechRadar, OMG! Ubuntu, Nielsen Norman Group and kwin-effects-glass by name.
