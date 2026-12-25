// The notch's rules and geometry (docs/NOTCH_SPEC.md): sizes, when it shows,
// and the springs. Pure, so scripts/test/notch.test.mjs runs it in Node. The
// outline and the springs are the same as in Rust (notch.rs), which draws the
// glass; here they cut the page's contents to the moving shape.
import type { IconName } from "./iconShapes";
import { NAMES } from "./names.ts";

export type NotchShape = { cx: number; y: number; w: number; h: number; r: number; s: number };
export type NotchTile =
  | "music" | "search" | "calendar" | "notes" | "clipboard" | "shelf" | "timers" | "weather" | "system"
  | "screentime" | "launch" | "tools" | "desktops" | "alerts" | "controls" | "agents";
export type NotchIdle = "smart" | "always" | "sometimes" | "hover";
/** The eyes to choose from. "normal" are the ones it always had. */
export type EyesKind = "normal" | "wide" | "robot" | "cat" | "smiley" | "glasses" | "ghost" | "pixel" | "ninja" | "dragon" | "visor" | "astro" | "alien" | "fox" | "panda" | "halo";
export const EYES: { id: EyesKind; label: string }[] = [
  { id: "normal", label: "Normal" }, { id: "wide", label: "Wide" }, { id: "robot", label: "Robot" }, { id: "cat", label: "Cat" }, { id: "smiley", label: "Smiley" }, { id: "glasses", label: "Glasses" }, { id: "ghost", label: "Ghost" }, { id: "pixel", label: "Pixel" }, { id: "ninja", label: "Ninja" },
  { id: "dragon", label: "Dragon" }, { id: "visor", label: "Visor" }, { id: "astro", label: "Astro" }, { id: "alien", label: "Alien" }, { id: "fox", label: "Fox" }, { id: "panda", label: "Panda" }, { id: "halo", label: "Halo" },
];
/** The eyes a saved name means: a design that is gone (the owl) or not known
 *  yet is "normal". */
export const eyesOf = (kind: string): EyesKind => EYES.find((e) => e.id === kind)?.id ?? "normal";
/** badge: the closed notch with an app's small icon, before and after a message.
 *  compact: only the eyes, after nobody has used it for a while.
 *  greet and hello: once at the start (views/notch/Hello.tsx). */
export type NotchState = "hidden" | "closed" | "compact" | "badge" | "message" | "open" | "greet" | "hello";

const STORE = import.meta.env?.VITE_FLAVOUR === "store";
/** The pages of the open notch, in the order they come with. */
export const TILES: { id: NotchTile; label: string; icon: IconName }[] = [
  { id: "music", label: "Music", icon: "music" },
  { id: "search", label: "Search", icon: "search" },
  { id: "calendar", label: "Calendar and reminders", icon: "calendar" },
  { id: "notes", label: "Notes", icon: "notes" },
  { id: "clipboard", label: "Clipboard", icon: "clipboard" },
  { id: "shelf", label: "File shelf", icon: "shelf" },
  { id: "timers", label: "Timers and focus", icon: "timer" },
  { id: "weather", label: "Weather", icon: "weather" },
  { id: "system", label: "System monitor", icon: "system" },
  { id: "screentime", label: "Screen time", icon: "history" },
  { id: "launch", label: "Quick launch", icon: "launch" },
  { id: "tools", label: "Tools", icon: "tools" },
  { id: "desktops", label: "Desktops", icon: "desktops" },
  { id: "alerts", label: "Notifications", icon: "alerts" },
  { id: "controls", label: "Controls", icon: "controls" },
  // For developers, off by default, and not in the Store build at all.
  ...(STORE ? [] : [{ id: "agents" as const, label: "Agents", icon: "agents" as const }]),
];

/** The sizes someone can set, for each style on its own (CSS px). */
export type NotchSize = { w: number; h: number; openW: number; openH: number };
export const LIMITS: Record<keyof NotchSize, [number, number]> = { w: [96, 360], h: [24, 56], openW: [440, 900], openH: [210, 460] };
/** The wide one goes further. */
export const limitsOf = (id: NotchStyle): typeof LIMITS => (id === "full" ? { ...LIMITS, w: [240, 440], openW: [640, 1100] } : LIMITS);
export const PRESETS: { id: string; label: string; size: NotchSize }[] = [
  { id: "compact", label: "Compact", size: { w: 124, h: 26, openW: 500, openH: 232 } },
  { id: "normal", label: "Normal", size: { w: 148, h: 30, openW: 560, openH: 260 } },
  { id: "large", label: "Large", size: { w: 188, h: 38, openW: 700, openH: 325 } },
];

/** Sizes the contents are drawn for (docs/NOTCH_SPEC.md, 1.1). */
export const SIZE = {
  closed: { h: 30, r: 17 },
  message: { w: 380, h: 56, r: 22 },
  open: { w: 560, h: 260, r: 28 },
  /** Below the screen edge when floating. */
  gap: 8,
  shoulder: 12,
  /** Room around the open shape for its shadow. */
  margin: 44,
  /** "hello" at the start (width, height, corner), for the types without one of
   *  their own, and how much of the closed height is left when it shrinks. */
  hello: [132, 44, 17] as [number, number, number],
  compact: 0.74,
  /** An attached notch goes on this far above the screen's edge, so no line
   *  of the desktop can show between the two. */
  over: 2,
};

/** Home with its buttons above a song: one row more, and the players' dots. */
export const ROW = 42;
export const DOTS = 14;
const TALLER = ROW + DOTS;

export { CLOSING, OPENING } from "./motion.ts";

/** A message: the app's small icon, the words, the icon again, then as before.
 *  And how often "Now and then" shows itself (ms). */
export const BADGE_MS = 520;
export const MESSAGE_MS = 4000;
export const PEEK_MS = 6000;
export const PEEK_EVERY_MIN = 15;

/** The types of notch. Each is a shape, a way to be closed, and a place for the
 *  icons of its pages; the pages themselves are the same in all of them. */
export type NotchStyle = "attached" | "floating" | "side" | "deck" | "bead" | "mac" | "full" | "drop" | "prism";
/** What the cut-out notch shows open: each has a size of its own. */
export type NotchView = "home" | "page" | "edit";
/** Where the icons of the pages are: along the top, two columns at the side, a
 *  dock below, a title with a board of all pages behind it, arrows and a Home of
 *  tiles, a list with names, a grid of tiles that opens first, or one bar of
 *  buttons with a line that says what goes on. */
export type NotchIcons = "top" | "side" | "below" | "board" | "arrows" | "list" | "tiles" | "bar";
/** How the content is arranged: as the shape came with it, or one of these. */
export type NotchArrange = "own" | Exclude<NotchIcons, "arrows" | "bar">;
export const ARRANGE: { id: NotchArrange; label: string; hint: string }[] = [
  { id: "own", label: "Its own", hint: "The way this shape was designed." },
  { id: "top", label: "Icon row", hint: "All icons along the top." },
  { id: "side", label: "Icon rail", hint: "Two columns of icons at the side." },
  { id: "below", label: "Dock", hint: "A small dock under the page." },
  { id: "board", label: "Title", hint: "A title. Click it to see all pages." },
  { id: "list", label: "Named list", hint: "Icons with their names, down the side." },
  { id: "tiles", label: "Tile grid", hint: "Opens on a grid of all pages." },
];
/** What each needs beyond the size someone set (CSS px at size 1). */
const MORE: Record<NotchIcons, [number, number]> = { top: [0, 0], side: [84, 0], below: [0, 14], board: [0, 6], arrows: [0, 0], list: [144, 0], tiles: [0, 0], bar: [0, 0] };
export type NotchLook = {
  id: NotchStyle;
  label: string;
  hint: string;
  /** Hangs from the screen's edge, or floats below it. */
  hangs: boolean;
  icons: NotchIcons;
  /** Closed: a line, spread out with the eyes in the middle, the time on a
   *  chip, a small round clock, like a camera's cut-out, wide with the four
   *  faces, around a glass orb, or in three facets. */
  closed: "line" | "spread" | "chip" | "bead" | "camera" | "wide" | "orb" | "facets";
  /** Closed: so much higher than the size someone set. */
  tall?: number;
  /** Closed and floating: its corner, as a part of its height; without, round. */
  edge?: number;
  /** The material it comes with, while nobody chose one (`dressed`). */
  wears?: { back: string; shut: string; hue?: string; haze?: number; lens?: boolean };
  shoulder: number;
  openR: number;
  /** What its icons need beyond the size someone set (CSS px at size 1). */
  more: [number, number];
  /** Drawn for sizes of its own: closed height and corner, the open sizes, the
   *  open shoulder, and "hello" (width, height, corner). */
  own?: { h: number; r: number; views: Record<NotchView, [number, number]>; shoulder: number; hello: [number, number, number] };
};
export const NOTCH_STYLES: NotchLook[] = [
  { id: "attached", label: "Attached", hint: "Hangs from the screen edge and flows into it.", hangs: true, icons: "top", closed: "line", shoulder: SIZE.shoulder, openR: SIZE.open.r, more: [0, 0] },
  { id: "floating", label: "Floating", hint: "A pill just below the screen edge.", hangs: false, icons: "top", closed: "line", shoulder: 0, openR: SIZE.open.r, more: [0, 0] },
  { id: "side", label: "Side rail", hint: "Wide shoulders, and its pages down the side.", hangs: true, icons: "side", closed: "spread", shoulder: 22, openR: 24, more: [84, 0] },
  { id: "deck", label: "Deck", hint: "Floats, with its pages in a small dock below.", hangs: false, icons: "below", closed: "chip", shoulder: 0, openR: 34, more: [0, 14] },
  { id: "bead", label: "Bead", hint: "A tiny round clock that opens into a soft card.", hangs: false, icons: "board", closed: "bead", shoulder: 0, openR: 44, more: [0, 6], tall: 1.12 },
  // The proportions of a camera's cut-out: a very small curve at the screen's
  // edge, straight sides, and a corner of about a quarter of its height.
  { id: "mac", label: NAMES.macNotch, hint: "Cut into the screen edge like a camera, and taller. A Home of your own tiles.", hangs: true, icons: "arrows", closed: "camera", shoulder: 4, openR: 31, more: [0, 0], own: { h: 40, r: 10.8, views: { home: [760, 224], page: [680, 282], edit: [760, 604] }, shoulder: 10, hello: [174, 58, 17] } },
  { id: "full", label: NAMES.fullNotch, hint: "Short and very wide: a row of buttons, what is going on, and four small faces that open.", hangs: true, icons: "bar", closed: "wide", shoulder: 6, openR: 30, more: [0, 0], own: { h: 30, r: 13, views: { home: [900, 210], page: [760, 292], edit: [900, 210] }, shoulder: 11, hello: [144, 48, 18] } },
  { id: "drop", label: NAMES.dropNotch, hint: "A drop of frosted glass that hangs from the edge around a small orb. Opens on a grid of pages.", hangs: true, icons: "tiles", closed: "orb", shoulder: 26, openR: 34, more: [0, 0], tall: 1.2, wears: { back: "frost", shut: "same", haze: 0.35 } },
  { id: "prism", label: NAMES.prismNotch, hint: "A cut piece of clear glass in three facets. Its pages are a list with names.", hangs: false, icons: "list", closed: "facets", shoulder: 0, openR: 20, more: [144, 0], edge: 0.3, wears: { back: "aurora", shut: "same", lens: true } },
];
/** What changes in the colours when someone picks a type: one that comes with a
 *  material brings it, but only while nobody chose one, and takes it away again
 *  when it goes. Null: nothing. */
type Dress = { back: string; shut: string; hue: string; haze: number; lens: boolean; solid: boolean; gradient: string; open: string; closed: string };
const BARE = { back: "none", shut: "", hue: "", haze: 0.2, lens: false };
export function dressed(paint: Dress, from: NotchStyle, to: NotchStyle): Partial<Dress> | null {
  const wears = (id: NotchStyle) => { const w = NOTCH_STYLES.find((s) => s.id === id)?.wears; return w ? { ...BARE, ...w } : BARE; };
  const [had, next] = [wears(from), wears(to)];
  const own = paint.solid || paint.gradient !== "none" || !!paint.open || !!paint.closed || (Object.keys(BARE) as (keyof typeof BARE)[]).some((k) => paint[k] !== had[k]);
  return own || had === next ? null : next;
}
/** The three sizes to pick from, for a type. */
export const presetsOf = (id: NotchStyle): typeof PRESETS =>
  id === "mac"
    ? [
        { id: "compact", label: "Compact", size: { w: 100, h: 34, openW: 660, openH: 210 } },
        { id: "normal", label: "Normal", size: { w: 104, h: 40, openW: 760, openH: 224 } },
        { id: "large", label: "Large", size: { w: 124, h: 48, openW: 900, openH: 266 } },
      ]
    : id === "full"
      ? [
          { id: "compact", label: "Compact", size: { w: 300, h: 26, openW: 800, openH: 210 } },
          { id: "normal", label: "Normal", size: { w: 340, h: 30, openW: 900, openH: 210 } },
          { id: "large", label: "Large", size: { w: 400, h: 36, openW: 1080, openH: 252 } },
        ]
      : PRESETS;
/** A type, with its content arranged as someone chose (unknown: its own way). */
export function styleOf(id: NotchStyle, arrange: string = "own"): NotchLook {
  const look = NOTCH_STYLES.find((s) => s.id === id) ?? NOTCH_STYLES[0];
  const icons = ARRANGE.find((a) => a.id === arrange)?.id ?? "own";
  if (icons === "own" || icons === look.icons) return look;
  // Very round corners leave no room for icons beside them.
  return { ...look, icons, more: MORE[icons], openR: icons === "board" ? look.openR : Math.min(look.openR, 34) };
}

export type NotchLayout = {
  style: NotchStyle;
  /** How the content is arranged; none: the type's own way. */
  arrange?: string;
  size: NotchSize;
  /** Text and icons grow and shrink with the shape. */
  fit: boolean;
  /** 0 square .. 1 as designed .. 1.4 very round. */
  curves: number;
  /** What the closed contents need (CSS px); it is never narrower. */
  need: number;
  /** Home needs this much more while it has both its buttons and a song (CSS px
   *  at size 1); at most TALLER. */
  extra?: number;
  /** The cut-out notch: what is open, and the width its first words need. */
  view?: NotchView;
  greet?: number;
  /** The monitor's scaling: every edge lies on a whole physical pixel. */
  scale: number;
};
export type Room = { width: number; height: number };

const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));
/** A whole number of physical px, or an even one (so half of it is whole). */
const whole = (v: number, scale: number) => Math.round(v * scale) / scale;
const even = (v: number, scale: number) => (2 * Math.round((v * scale) / 2)) / scale;

export type NotchWindow = { w: number; h: number; openW: number; openH: number; k: number; kc: number };

/** A page of the cut-out notch: never wider than its Home, nor too deep. */
const viewSize = ([w, h]: [number, number], [mw, mh]: [number, number], k: number, openW: number, mon: Room): [number, number] => [Math.min((w + mw) * k, openW), Math.min((h + mh) * k, mon.height * 0.84)];

/** The window: wide and deep enough for the open shape and its shadow, never
 *  larger than the monitor. `k` scales the open contents, `kc` the closed. */
export function windowSize(l: NotchLayout, mon: Room): NotchWindow {
  const { more, own, icons } = styleOf(l.style, l.arrange);
  const [baseW, baseH] = own?.views.home ?? [SIZE.open.w, SIZE.open.h];
  const [leastW, leastH] = own ? [baseW * 0.94, baseH * 0.94] : [480, 220];
  const grow = Math.min(1.6, l.fit ? clamp(l.size.openW, limitsOf(l.style).openW) / baseW : 1);
  const openW = even(Math.min(clamp(l.size.openW, limitsOf(l.style).openW) + more[0] * grow, mon.width - 40), l.scale);
  const openH = whole(Math.min(clamp(l.size.openH, LIMITS.openH) + more[1] * grow, mon.height * 0.8), l.scale);
  // The pages need 480 x 220; less than that and they shrink, whatever `fit` says.
  const k = l.fit ? Math.min(openW / (baseW + more[0]), openH / (baseH + more[1])) : Math.min(1, openW / (leastW + more[0]), openH / (leastH + more[1]));
  const h = clamp(l.size.h, LIMITS.h);
  const kc = l.fit ? h / (own?.h ?? SIZE.closed.h) : Math.min(1, h / (own ? own.h * 0.87 : 26));
  const views = own ? Object.values(own.views).map((v) => viewSize(v, more, k, openW, mon)) : [];
  const w = even(Math.min(Math.floor(mon.width) - 1, openW + 2 * SIZE.margin), l.scale);
  const tallest = own ? Math.max(openH, ...views.map((v) => v[1])) + (icons === "arrows" ? 0 : TALLER * k) : openH + TALLER * k;
  // Always with room for the taller Home: the window itself never changes for it.
  return { w, h: Math.min(Math.ceil(tallest + SIZE.gap + SIZE.margin), Math.floor(mon.height)), openW, openH, k, kc };
}

export function shapeFor(state: NotchState, l: NotchLayout, mon: Room): NotchShape {
  const win = windowSize(l, mon);
  const look = styleOf(l.style, l.arrange);
  const { hangs, own } = look;
  const bead = look.closed === "bead";
  const small = clamp(l.size.h, LIMITS.h) * (look.tall ?? 1);
  // A bead is as wide as it is high.
  const closedW = bead ? small : Math.max(clamp(l.size.w, limitsOf(l.style).w), l.need);
  const view = own && l.view && l.view !== "home" ? viewSize(own.views[l.view], look.more, win.k, win.openW, mon) : null;
  const [bw, bh, br] =
    state === "open" && view ? [view[0], Math.min(view[1] + Math.min(l.extra ?? 0, TALLER) * win.k, mon.height - 2 * SIZE.gap), look.openR * win.k]
    : state === "hello" ? (own?.hello ?? SIZE.hello).map((v) => v * win.kc * Math.max(1, (look.tall ?? 1) / 1.12))
    : state === "compact" ? [small * SIZE.compact * (bead ? 1 : 2.4), small * SIZE.compact, (own?.r ?? SIZE.closed.r) * (small / (own?.h ?? SIZE.closed.h)) * SIZE.compact]
    : state === "greet" ? [Math.max(closedW, l.greet ?? 0), small, (own?.r ?? SIZE.closed.r) * (small / (own?.h ?? SIZE.closed.h))]
    : state === "open" ? [win.openW, Math.min(win.openH + Math.min(l.extra ?? 0, TALLER) * win.k, mon.height - 2 * SIZE.gap), look.openR * win.k]
    : state === "message" ? [SIZE.message.w * win.k, SIZE.message.h * win.k, SIZE.message.r * win.k]
    : [closedW + (state === "badge" ? small + 6 * win.kc : 0), small, (own?.r ?? SIZE.closed.r) * (small / (own?.h ?? SIZE.closed.h))];
  const h = whole(bh, l.scale);
  const s = hangs ? whole(Math.min((state === "open" ? (own?.shoulder ?? look.shoulder) * win.k : look.shoulder * win.kc) * l.curves, h * 0.45), l.scale) : 0;
  const w = even(Math.min(bw, win.w - 2 * s - 8), l.scale);
  // Floating and closed is a pill: round ends, whatever the curves are.
  const r = !hangs && state !== "open" ? h * Math.min(0.5, (look.edge ?? 0.5) * (look.edge ? l.curves : 1)) : br * l.curves;
  const gap = whole(SIZE.gap, l.scale);
  const y = state === "hidden" ? -(h + gap + 8) : hangs ? 0 : gap;
  return { cx: win.w / 2, y, w, h, r, s };
}

const STEPS = 14;
/** The corner's radius, and how far along the edge it goes (it bends softly). */
function cornerOf(sh: NotchShape): [number, number] {
  const s = sh.s > 0.01 ? Math.min(sh.s, sh.h) : 0;
  const room = Math.max(0, Math.min(sh.w / 2, s ? sh.h - s : sh.h / 2));
  const r = Math.min(sh.r, room);
  return [r, Math.min(r * 1.2, room)];
}
/** The outline's points (notch.rs `outline`). */
export function outline(sh: NotchShape): [number, number][] {
  const x0 = sh.cx - sh.w / 2;
  const x1 = sh.cx + sh.w / 2;
  const bottom = sh.y + sh.h;
  const hangs = sh.s > 0.01;
  const s = hangs ? Math.min(sh.s, sh.h) : 0;
  const [r, reach] = cornerOf(sh);
  const n = r > 0 ? 2 + (0.5 * (reach / r - 1)) / 0.2 : 2;
  const corner = (i: number): [number, number] => {
    const a = ((Math.PI / 2) * i) / STEPS;
    return [1 - Math.max(0, Math.sin(a)) ** (2 / n), 1 - Math.max(0, Math.cos(a)) ** (2 / n)];
  };
  // The first point carries an attached shape over the screen's edge.
  const left: [number, number][] = [hangs ? [x0 - s, sh.y - SIZE.over] : [x0 + reach, sh.y]];
  for (let i = 0; i <= STEPS; i++) {
    if (hangs) {
      const a = ((Math.PI / 2) * i) / STEPS;
      left.push([x0 - s + s * Math.sin(a), sh.y + s - s * Math.cos(a)]);
    } else {
      const [along, down] = corner(i);
      left.push([x0 + reach * along, sh.y + reach * down]);
    }
  }
  for (let i = 0; i <= STEPS; i++) {
    const [up, along] = corner(i);
    left.push([x0 + reach * along, bottom - reach * up]);
  }
  return [...left, ...left.toReversed().map(([x, y]): [number, number] => [x0 + x1 - x, y])];
}

/** Where its bottom edge is flat: from the end of one lower corner to the start
 *  of the other, left and right. */
export function flatOf(sh: NotchShape): [number, number] {
  const [, reach] = cornerOf(sh);
  return [sh.cx - sh.w / 2 + reach, sh.cx + sh.w / 2 - reach];
}

/** The outline as a CSS or SVG path. */
export const pathOf = (sh: NotchShape) => `M${outline(sh).map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;

/** Position and speed of a spring `t` seconds after leaving `from` (notch.rs). */
export function spring(from: number, v0: number, to: number, t: number, w: number, z: number): [number, number] {
  const x0 = from - to;
  if (z >= 0.999) {
    const b = v0 + w * x0;
    const e = Math.exp(-w * t);
    return [to + (x0 + b * t) * e, (b - w * (x0 + b * t)) * e];
  }
  const wd = w * Math.sqrt(1 - z * z);
  const b = (v0 + z * w * x0) / wd;
  const [sin, cos] = [Math.sin(wd * t), Math.cos(wd * t)];
  const e = Math.exp(-z * w * t);
  return [to + e * (x0 * cos + b * sin), e * ((b * wd - z * w * x0) * cos - (x0 * wd + z * w * b) * sin)];
}

type Values = [number, number, number, number, number, number];
const values = (s: NotchShape): Values => [s.cx, s.y, s.w, s.h, s.r, s.s];
const shapeOf = ([cx, y, w, h, r, s]: Values): NotchShape => ({ cx, y, w: Math.max(0, w), h: Math.max(0, h), r: Math.max(0, r), s: Math.max(0, s) });

/** A movement in progress; a new one carries on from its place and speed. */
export type Move = { from: Values; speed: Values; to: Values; since: number; w: number; z: number };

export function moveAt(m: Move, now: number): { at: Values; speed: Values } {
  const t = Math.max(0, now - m.since) / 1000;
  const both = m.from.map((f, i) => spring(f, m.speed[i], m.to[i], t, m.w, m.z));
  return { at: both.map((b) => b[0]) as Values, speed: both.map((b) => b[1]) as Values };
}

export function startMove(prev: Move | null, to: NotchShape, w: number, z: number, now: number): Move {
  const target = values(to);
  if (!prev) return { from: target, speed: [0, 0, 0, 0, 0, 0], to: target, since: now, w, z };
  const { at, speed } = moveAt(prev, now);
  return { from: at, speed, to: target, since: now, w, z };
}

/** How long it takes to be within a quarter pixel (ms). */
export function moveLength(m: Move): number {
  const far = Math.max(...m.from.map((f, i) => Math.abs(f - m.to[i]) + Math.abs(m.speed[i]) / m.w));
  const slow = m.z >= 0.999 ? 0.7 : m.z;
  return 1000 * Math.min(1.5, Math.max(0.05, Math.log(Math.max(1, far / 0.25)) / (slow * m.w)));
}

/** The same outline `by` px further in, everywhere: also around the hollow
 *  curves, whose middle stays where it is. */
export const inset = (sh: NotchShape, by: number): NotchShape =>
  sh.s > 0.01 ? { ...sh, y: sh.y - by, w: Math.max(0, sh.w - 2 * by), r: Math.max(0, sh.r - by), s: sh.s + by } : { ...sh, y: sh.y + by, w: Math.max(0, sh.w - 2 * by), h: Math.max(0, sh.h - 2 * by), r: Math.max(0, sh.r - by) };
/** What the page may paint on: half a screen pixel inside the glass. The glass
 *  alone makes the edge; with both on the same line every soft pixel of a curve
 *  was painted twice, and the light along the edge lay under the page. */
export const clipOf = (sh: NotchShape, scale: number) => `path("${pathOf(inset(sh, 0.5 / scale))}")`;

/** The moving outline as key frames for the contents' clip. */
export function clipFrames(m: Move, scale = 1, frames = 30): string[] {
  const length = moveLength(m);
  return Array.from({ length: frames + 1 }, (_, i) => clipOf(shapeOf(i === frames ? m.to : moveAt(m, m.since + (length * i) / frames).at), scale));
}

/** The same movement up and down, for what lies on the glass; `rest`: its place. */
export function rideFrames(m: Move, rest: number, frames = 30): string[] {
  const length = moveLength(m);
  return Array.from({ length: frames + 1 }, (_, i) => `translateY(${((i === frames ? m.to : moveAt(m, m.since + (length * i) / frames).at)[1] - rest).toFixed(2)}px)`);
}

// ------------------------------------------------------------------- when

export type NotchFacts = {
  idle: NotchIdle;
  /** A window reaches the closed notch's place. */
  covered: boolean;
  fullscreen: boolean;
  /** The cursor rests at the top centre, or is on the notch. */
  called: boolean;
  /** Opened by resting on it, a click or the shortcut. */
  open: boolean;
  /** Something to say right now, and how far that has come. */
  message: false | "badge" | "message";
  /** "Now and then": out for a moment. */
  peek: boolean;
  /** Hidden by the button on Home, until it is shown again. */
  away?: boolean;
  /** Saying hello at the start. */
  hello?: false | "greet" | "hello";
  /** Nobody has used it for a while, and it may shrink then. */
  compact?: boolean;
};

export function stateFor(f: NotchFacts): NotchState {
  if (f.fullscreen) return "hidden";
  if (f.open) return "open";
  if (f.hello) return f.hello;
  // "Hide": only the cursor at the edge, a file, or the shortcut bring it.
  if (f.away && !f.called) return "hidden";
  if (f.message) return f.message;
  if (f.called) return "closed";
  const rest = f.compact ? "compact" : "closed";
  if (f.idle === "always") return rest;
  if (f.idle === "smart") return f.covered ? "hidden" : rest;
  if (f.idle === "sometimes") return f.peek ? "closed" : "hidden";
  return "hidden";
}

/**
 * What may be drawn. The window's region cuts the picture as well as the
 * clicks, so something bigger is drawn only once Windows has made the room for
 * it; until then the notch stays as it is, contents and all. Something smaller
 * is drawn at once. So its size and its contents can never disagree, however
 * long Windows or our own main thread takes to answer.
 */
export type Look = { state: NotchState; shape: NotchShape };
export type Stage = {
  /** On the screen now: the glass, the clip and the contents all follow it. */
  shown: Look;
  /** What the window's region has room for: width, and height from the top. */
  room: [number, number];
  /** Waiting for room for this. */
  asked: (Look & { id: number }) | null;
  ids: number;
};
export type StageEvent = ({ type: "want" } & Look) | { type: "granted" | "refused"; id: number } | { type: "trimmed" };
/** The room something needs. Hidden needs none. */
export const roomFor = ({ state, shape: s }: Look): [number, number] => (state === "hidden" ? [0, 0] : [s.w + 2 * s.s, s.y + s.h]);
const same = (a: Look, b: Look) => a.state === b.state && JSON.stringify(a.shape) === JSON.stringify(b.shape);
export const firstStage = (shown: Look): Stage => ({ shown, room: [0, 0], asked: null, ids: 0 });
export function stage(s: Stage, e: StageEvent): Stage {
  switch (e.type) {
    case "want": {
      const look = { state: e.state, shape: e.shape };
      const [w, h] = roomFor(look);
      if (w <= s.room[0] && h <= s.room[1]) return same(s.shown, look) && !s.asked ? s : { ...s, shown: look, asked: null };
      if (s.asked && same(s.asked, look)) return s;
      return { ...s, asked: { ...look, id: s.ids + 1 }, ids: s.ids + 1 };
    }
    case "granted":
      // An answer to an older question: something else is wanted by now.
      if (s.asked?.id !== e.id) return s;
      return { ...s, shown: { state: s.asked.state, shape: s.asked.shape }, room: roomFor(s.asked), asked: null };
    case "refused":
      return s.asked?.id === e.id ? { ...s, asked: null } : s;
    // The movement is over: the region is cut down to what is there.
    case "trimmed":
      return { ...s, room: roomFor(s.shown) };
  }
}

/** The reveal zone is watched only while the notch is away. */
export const watchesEdge = (s: NotchState, f: NotchFacts) => s === "hidden" && !f.fullscreen;

/** The same, and for the floating style also the gap between it and the edge:
 *  the cursor that called it rests up there. */
export const under = (sh: NotchShape, x: number, y: number, slack = 4) =>
  onShape(sh, x, y, slack) || (sh.s === 0 && y < sh.y && onShape(sh, x, sh.y + sh.h / 2, slack));

/** Is the point on the shape (with a little slack)? */
export function onShape(sh: NotchShape, x: number, y: number, slack = 4): boolean {
  return y >= sh.y - slack && y <= sh.y + sh.h + slack && Math.abs(x - sh.cx) <= sh.w / 2 + slack;
}

// ----------------------------------------------------------------- wording

/** `color` of the date: "accent", "" (as the time, softer) or a colour. */
export type ClockLook = { hours: "auto" | "12" | "24"; seconds: boolean; date: DateLook; face: ClockFace; color: string };
export type ClockFace = "text" | "big" | "analog" | "compass" | "tape" | "ring" | "flip" | "minimal";
export const CLOCKS: { id: ClockFace; label: string }[] = [
  { id: "text", label: "Classic" }, { id: "big", label: "Big" }, { id: "analog", label: "Hands" }, { id: "compass", label: "Compass" }, { id: "tape", label: "Dial" }, { id: "ring", label: "Ring" }, { id: "flip", label: "Flip" }, { id: "minimal", label: "Minimal" },
];
/** What the idle Home can show behind and around the time. */
export type SceneId = "drift" | "orbit" | "dots" | "waves" | "song" | "buddy" | "sky";
export const SCENES: { id: SceneId; label: string }[] = [
  { id: "drift", label: "Gliding time" }, { id: "orbit", label: "Rings" }, { id: "dots", label: "Lights" }, { id: "waves", label: "Music waves" }, { id: "song", label: "The song" }, { id: "buddy", label: "The eyes" }, { id: "sky", label: "The sky" },
];
export type DateLook = "none" | "short" | "weekday" | "long" | "numeric";

export const clock = (d: Date, look: Partial<ClockLook> = {}, locale?: string) =>
  d.toLocaleTimeString(locale ?? [], {
    hour: look.hours === "24" ? "2-digit" : "numeric",
    minute: "2-digit",
    ...(look.seconds ? { second: "2-digit" } : {}),
    ...(look.hours && look.hours !== "auto" ? { hourCycle: look.hours === "24" ? ("h23" as const) : ("h12" as const) } : {}),
  });

const DATES: Record<Exclude<DateLook, "none">, Intl.DateTimeFormatOptions> = {
  short: { weekday: "short", day: "numeric", month: "short" },
  weekday: { weekday: "long" },
  long: { weekday: "long", day: "numeric", month: "long" },
  numeric: { day: "2-digit", month: "2-digit", year: "numeric" },
};
/** "Mon 7 Dec": the words and their order as this PC's language has them. */
export const dateText = (d: Date, look: DateLook, locale?: string) => (look === "none" ? "" : d.toLocaleDateString(locale ?? [], DATES[look]).replace(/,/g, ""));

/** 65000 -> "1:05", 3700000 -> "1:01:40". */
export function span(ms: number): string {
  const t = Math.max(0, Math.round(ms / 1000));
  const [h, m, s] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60];
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function age(at: number, now: number): string {
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`;
}

/** The page the notch opens on when nobody asked for one: the last, or Home
 *  when it has not been used for `after` minutes. */
export function pageFor<T extends string>(tab: T, home: { on: boolean; after: number }, usedAt: number, now: number): T | "home" {
  const minutes = Math.min(60, Math.max(0.5, home.after || 2.5));
  // A clock set back is a while too.
  return home.on && (now - usedAt >= minutes * 60_000 || now < usedAt) ? "home" : tab;
}
