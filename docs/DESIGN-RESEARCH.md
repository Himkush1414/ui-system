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
