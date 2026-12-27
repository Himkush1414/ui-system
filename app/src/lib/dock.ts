// The dock's measures: icons, glass, and the marks under open apps. Pure, for
// scripts/test/dock.test.mjs. All in CSS px; "from the edge" is the distance
// from the edge of the screen the dock is at.
import type { IconName } from "./iconShapes";
import { NAMES } from "./names.ts";
import type { Settings } from "./settings";
import { widgetsAs } from "./reorder.ts";

/** What the icons stand in. Only the glass differs; the icons, their order and
 *  the magnification are the same in all of them. */
export type DockStyle = "aura" | "pro" | "window" | "glass" | "shelf" | "attached" | "bar" | "tiles" | "line" | "bare";
/** The one switch of the Aura dock: off, it is offered nowhere, and who chose it
 *  has the floating dock (settings.ts, resolve) until it is on again. The owner
 *  sends a picture of how it shall look first. `&aura=1`: its page tests. */
const AURA_OFFERED = false;
export const auraOffered = AURA_OFFERED || (typeof location !== "undefined" && /[?&]demo=1(&|$)/.test(location.search) && /[?&]aura=1(&|$)/.test(location.search));
const ALL_STYLES: { id: DockStyle; label: string; hint: string }[] = [
  { id: "glass", label: "Glass", hint: "Icons inside a floating slab of glass." },
  { id: "shelf", label: "Shelf", hint: "Icons stand on a low glass shelf that mirrors them." },
  { id: "attached", label: "Attached", hint: "Glass that grows out of the screen edge." },
  { id: "bar", label: "Full width", hint: "One band of glass along the whole edge." },
  { id: "tiles", label: "Tiles", hint: "Every icon on a small tile of its own." },
  { id: "line", label: "Line", hint: "Icons above a thin line in your accent colour." },
  { id: "bare", label: "Icons only", hint: "No glass, only your icons." },
  { id: "window", label: NAMES.macDock, hint: "Floats with smaller icons, and widgets at its left." },
  { id: "pro", label: NAMES.proDock, hint: "Clock, player, quick tiles, recent apps, and its own settings." },
  { id: "aura", label: NAMES.auraDock, hint: "Two halves of the same glass, curved around a small orb." },
];
export const DOCK_STYLES = ALL_STYLES.filter((x) => x.id !== "aura" || auraOffered);
export type DockMark = "dot" | "line";

/** The floating dock's own parts, in this order at its left. */
export type DockWidget = "launcher" | "clock" | "music" | "quick" | "recent" | "battery" | "folder";
export const DOCK_WIDGETS: { id: DockWidget; label: string; hint: string; icon: IconName }[] = [
  { id: "launcher", label: "Start button", hint: "Search and start apps, + and i", icon: "tiles" },
  { id: "clock", label: "Clock", hint: "Digital, or with hands", icon: "clock" },
  { id: "music", label: "Music", hint: "The song, and its buttons", icon: "music" },
  { id: "battery", label: "Battery", hint: "On laptops only", icon: "battery" },
  { id: "folder", label: "Folder", hint: "Drop apps on it", icon: "folder" },
];
/** The Pro dock has two more, and a start button of its own. */
export const PRO_WIDGETS: typeof DOCK_WIDGETS = [
  { id: "launcher", label: "Buttons of the dock", hint: "Its settings, search, i", icon: "tiles" },
  { id: "clock", label: "Clock", hint: "Digital with the date, or with hands", icon: "clock" },
  { id: "music", label: "Player", hint: "The song, where it is, and its buttons", icon: "music" },
  { id: "quick", label: "Quick tiles", hint: "Apps, desktop, sound, snip", icon: "tiles" },
  { id: "recent", label: "Recent apps", hint: "Closed a moment ago; one click brings one back", icon: "history" },
  { id: "battery", label: "Battery", hint: "On laptops only", icon: "battery" },
  { id: "folder", label: "Folder", hint: "Drop apps on it", icon: "folder" },
];
/** Docks that float, with smaller icons and widgets at their left. */
export const floats = (s: DockStyle) => s === "window" || s === "pro";
/** Docks of one family: the same slab, icon size and room below the icons. The
 *  Aura dock is one of them, without widgets. */
export const family = (s: DockStyle) => floats(s) || s === "aura";
/** The widgets and folder of the dock there is: the Pro dock has its own. */
export const partsOf = (d: Pick<Settings["dock"], "style" | "window" | "pro">) => (d.style === "pro" ? d.pro : d.window);
/** Parts of the slab's height: above and below a widget, between two of them,
 *  and before the first icon. */
export const WIDGET_INSET = 0.1;
export const WIDGET_GAP = 0.1;
const WIDGET_END = 0.16;
/** An icon's size, of the slab's height. */
const ICON_PART = 0.54;
export const widgetWidth = (id: DockWidget, d: Pick<Settings["dock"], "style" | "window" | "pro">): number => ({ launcher: 0.58, clock: partsOf(d).clock === "analog" ? 0.8 : d.style === "pro" ? 1.62 : 1.42, music: 3.4, quick: 0.8, recent: 0.8, battery: 0.8, folder: 0.8 })[id];
/** The ones that are there: chosen, at the bottom of the screen, and a battery
 *  only where there is one. */
export function widgetsOf(d: Settings["dock"], battery: boolean): DockWidget[] {
  if (!floats(d.style) || d.position !== "bottom") return [];
  const all = (d.style === "pro" ? PRO_WIDGETS : DOCK_WIDGETS).map((x) => x.id);
  return widgetsAs(all, partsOf(d).widgetOrder).filter((id) => (partsOf(d).widgets as DockWidget[]).includes(id) && (id !== "battery" || battery));
}
/** How much of the slab they take, in parts of its height. */
export const leadOf = (d: Settings["dock"], battery: boolean): number => {
  const w = widgetsOf(d, battery);
  return w.length ? w.reduce((sum, id) => sum + widgetWidth(id, d), 0) + (w.length - 1) * WIDGET_GAP + WIDGET_END : 0;
};

/** The same on whole pixels of the display: `long` for each, and where the
 *  icons' part begins. The glass, the tiles and the icons all go by it. */
export function widgetRow(d: Settings["dock"], battery: boolean, height: number, dpr: number): { long: number[]; high: number; inset: number; gap: number; lead: number } {
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const ids = widgetsOf(d, battery);
  const inset = snap(WIDGET_INSET * height);
  const gap = snap(WIDGET_GAP * height);
  const long = ids.map((id) => snap(widgetWidth(id, d) * height));
  return { long, high: height - 2 * inset, inset, gap, lead: ids.length ? long.reduce((a, b) => a + b, 0) + (ids.length - 1) * gap + snap(WIDGET_END * height) : 0 };
}

/** How the icons themselves look. All "own": exactly as Windows gives them. */
export type IconShape = "own" | "rounded" | "squircle" | "circle" | "leaf";
export type IconLook = { look: "own" | "soft" | "vivid" | "mono" | "tint" | "glass"; shape: IconShape; depth: "own" | "flat" | "lifted" | "glow"; appear: "none" | "rise" | "drop" | "pop" | "fade" };
export const ICON_LOOKS: [IconLook["look"], string][] = [["own", "Original"], ["soft", "Soft"], ["vivid", "Vivid"], ["mono", "Mono"], ["tint", "Accent"], ["glass", "Glass"]];
export const ICON_SHAPES: [IconShape, string][] = [["own", "Original"], ["rounded", "Rounded"], ["squircle", "Smooth"], ["circle", "Round"], ["leaf", "Leaf"]];
export const ICON_DEPTHS: [IconLook["depth"], string][] = [["own", "Original"], ["flat", "Flat"], ["lifted", "Lifted"], ["glow", "Glow"]];
export const ICON_APPEAR: [IconLook["appear"], string][] = [["none", "At once"], ["rise", "Rise"], ["drop", "Drop"], ["pop", "Pop"], ["fade", "Fade"]];
/** Nothing chosen (the way they appear aside): drawn the way they always were. */
export const plainIcons = (i: IconLook) => i.look === "own" && i.shape === "own" && i.depth === "own";
/** A smooth square: |x|^5 + |y|^5 = 1, as an SVG path of `size` px. */
export function superellipse(size: number, n = 5): string {
  const h = size / 2;
  const at = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * 2 * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return `${(h + h * Math.sign(c) * Math.abs(c) ** (2 / n)).toFixed(2)} ${(h + h * Math.sign(s) * Math.abs(s) ** (2 / n)).toFixed(2)}`;
  });
  return `M${at.join("L")}Z`;
}

export type Geo = {
  s: number; pitchGap: number; pad: number; padBottom: number; dockH: number; margin: number;
  radius: number; M: number; reach: number; zoneH: number; hoverH: number; sepW: number; tipH: number;
  /** Where the glass begins and ends, from the edge. */
  slab: [number, number];
  /** The mark: its thickness, and its middle from the edge of the dock. */
  mark: { size: number; at: number };
  /** The line before the Recycle Bin: its length, and its middle from the dock's edge. */
  line: { long: number; at: number };
  /** The widgets' part of the slab, from its left padding on. */
  lead: number;
};

/** Styles without glass of their own under the marks: these are drawn light. */
export const onWallpaper = (s: DockStyle) => s === "bare" || s === "tiles" || s === "line";
/** How much of its tile an icon fills ("Tiles"). */
export const ON_TILE = 0.76;

/** Widest tooltip; longer names end in an ellipsis. */
export const TIP_MAX_W = 220;

/** The mark and the room it needs below the icons: always more space towards
 *  the dock's edge line than towards the icon it belongs to, and never less
 *  than 5 px of it. On whole pixels of the display. */
export function markRoom(s: number, dpr: number): { size: number; at: number; room: number } {
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const size = Math.max(snap(Math.max(4, 0.07 * s)), 1 / dpr);
  const below = snap(Math.max(5, 0.1 * s));
  const above = snap(Math.max(3, 0.05 * s));
  return { size, at: below + size / 2, room: below + size + above };
}

export function geometry(st: Settings, mon: { width: number; height: number }, icons: number, separators: number, dpr = 1, battery = false): Geo {
  const d = st.dock;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const M = d.magnification.enabled ? d.magnification.scale : 1;
  const mainLen = d.position === "bottom" ? mon.width : mon.height;
  // Too many icons for the screen: shrink them so the dock, fully magnified,
  // still fits with a small margin at both ends (side docks also clear the top bar).
  // The Pro dock has more tiles, each rounded to whole pixels: more to spare.
  const avail = mainLen - (d.style === "pro" ? 40 : 16) - (d.position === "bottom" ? 0 : 2 * 32);
  // Half-width of the magnification bump, in pitches: "range" 1.5 → 3, so the
  // hovered icon and two neighbours each side grow. Full magnification adds
  // (M - 1) · reach pitches to the dock's length.
  const reach = 2 * d.magnification.range;
  const perS = (icons + (M - 1) * reach) * (1 + d.gap) - d.gap + 2 * d.padding + separators * 0.9;
  const own = family(d.style);
  const units = leadOf(d, battery);
  const each = perS + units / ICON_PART;
  const fit = each > 0 ? Math.floor(avail / each) : 160;
  // Whole pixels of the screen, so that both edges of an icon are sharp.
  const s = snap(Math.min(160, fit, Math.max(24, (own ? 0.74 : 1) * (d.iconSizeVh / 100) * mon.height)));
  const pad = own && units ? snap(0.14 * (s / ICON_PART)) : d.padding * s;
  const { size, at: low, room } = markRoom(s, dpr);
  const line = d.style === "line" ? snap(Math.max(2, 0.05 * s)) : 0;
  const foot = d.showRunningDots ? room : snap(Math.max(0.2 * s, 8));
  // The shelf is deep enough for what it mirrors; its marks stay by the icons.
  const padBottom = d.style === "shelf" ? Math.max(foot, snap(0.36 * s)) : own ? Math.max(foot, snap(0.5 * s * (1 / ICON_PART - 1) * 1.08)) : foot + line;
  const at = low + padBottom - foot;
  const attached = d.style === "attached" || d.style === "bar";
  const margin = attached ? 0 : snap((d.edgeMarginVh / 100) * mon.height);
  // On a shelf, or without glass, nothing is above the icons.
  const dockH = own ? Math.max(snap(s / ICON_PART), snap(padBottom + s + 0.1 * s)) : snap(padBottom + s + (d.style === "glass" || attached ? pad : 0));
  const radius = d.radius * s;
  const slab: [number, number] =
    d.style === "bare" ? [margin, margin]
    : d.style === "tiles" ? [margin, margin]
    : d.style === "line" ? [margin, margin + line]
    // The icons stand a little behind its front edge.
    : d.style === "shelf" ? [margin, margin + padBottom + snap(0.1 * s)]
    // Its lower corners are past the edge of the screen.
    : attached ? [-Math.ceil(radius) - 8, dockH]
    : [margin, margin + dockH];
  const tipH = 28;
  // Above the glass: magnified (or bouncing) icons rise out of it with the
  // tooltip above them; a dragged icon needs room for its "Remove" label.
  // Beside a side dock the tooltip's width counts, not its height.
  const tipRoom = d.position === "bottom" ? tipH : TIP_MAX_W;
  const hoverH = padBottom + Math.max(M * s, d.bounce ? 1.42 * s : s) + 0.15 * s + tipRoom + 4;
  const head = Math.max(hoverH - dockH, 2.2 * s + tipH);
  return {
    lead: own ? widgetRow(d, battery, dockH, dpr).lead : 0,
    s, pad, padBottom, dockH, margin, M, slab,
    pitchGap: d.gap * s * (d.style === "tiles" ? 0.6 : 1),
    radius: d.style === "bar" ? 0 : d.style === "shelf" || d.style === "line" ? Math.min(radius, (slab[1] - slab[0]) / 2) : radius,
    reach,
    hoverH,
    zoneH: Math.ceil((margin + dockH + head) * dpr) / dpr,
    sepW: Math.max(1, 0.45 * s * 2 + 1),
    tipH,
    mark: { size, at },
    line: d.style === "shelf" ? { long: 0.24 * s, at: (slab[1] - slab[0]) / 2 } : { long: s - 2 * snap(0.05 * s), at: padBottom + s / 2 },
  };
}
