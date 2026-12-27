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
/** Parts of the slab's thickness: beside a widget, between two of them, and
 *  before the first icon. */
const WIDGET_INSET = 0.1;
const WIDGET_GAP = 0.1;
const WIDGET_END = 0.16;
/** A dock along the left or right edge: its things are under one another. */
export const isUpright = (d: Pick<Settings["dock"], "position">) => d.position !== "bottom";
/** How long a widget is, of the slab's thickness. Upright they are tiles as
 *  long as they are wide, the player with a row of buttons more. */
const widgetLong = (id: DockWidget, d: Pick<Settings["dock"], "style" | "window" | "pro" | "position">): number =>
  isUpright(d) ? (id === "music" ? 1.2 : 0.8)
  : ({ launcher: 0.58, clock: partsOf(d).clock === "analog" ? 0.8 : d.style === "pro" ? 1.62 : 1.42, music: 3.4, quick: 0.8, recent: 0.8, battery: 0.8, folder: 0.8 })[id];
/** The player gives way before the icons do: at the least it is its cover. */
const MUSIC_LEAST = 0.8;
/** The ones that are there: chosen, and a battery only where there is one. The
 *  same at every edge of the screen. */
export function widgetsOf(d: Settings["dock"], battery: boolean): DockWidget[] {
  if (!floats(d.style)) return [];
  const all = (d.style === "pro" ? PRO_WIDGETS : DOCK_WIDGETS).map((x) => x.id);
  return widgetsAs(all, partsOf(d).widgetOrder).filter((id) => (partsOf(d).widgets as DockWidget[]).includes(id) && (id !== "battery" || battery));
}

/** The widgets on whole pixels of the display: `long` for each along the dock,
 *  `high` across it, and where the icons' part begins (`lead`). */
export type WidgetRow = { long: number[]; high: number; inset: number; gap: number; lead: number };
/** `music`: how much of the player's length there is room for, 0 to 1. */
export function widgetRow(d: Settings["dock"], ids: DockWidget[], thick: number, dpr: number, music = 1): WidgetRow {
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const inset = snap(WIDGET_INSET * thick);
  const gap = snap(WIDGET_GAP * thick);
  const long = ids.map((id) => {
    const full = widgetLong(id, d);
    return snap((id === "music" ? MUSIC_LEAST + (full - MUSIC_LEAST) * music : full) * thick);
  });
  return { long, high: thick - 2 * inset, inset, gap, lead: ids.length ? long.reduce((a, b) => a + b, 0) + (ids.length - 1) * gap + snap(WIDGET_END * thick) : 0 };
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

/** One thing on the dock: an icon, with its own size (1: as the others), or the
 *  line before the Recycle Bin. */
export type Thing = { line?: boolean; scale?: number };

export type Geo = {
  s: number; pitchGap: number; pad: number; padBottom: number; dockH: number; margin: number;
  radius: number; M: number; reach: number; zoneH: number; hoverH: number; sepW: number; tipH: number;
  /** Where the glass begins and ends, from the edge. */
  slab: [number, number];
  /** The mark: its thickness, and its middle from the edge of the dock. */
  mark: { size: number; at: number };
  /** The line before the Recycle Bin: its length, and its middle from the dock's edge. */
  line: { long: number; at: number };
  /** The widgets, and their part of the dock, from its first padding on. */
  row: WidgetRow; lead: number;
  /** Each thing's length along the dock, and the longest and thickest of them. */
  sizes: number[]; lines: boolean[]; most: number;
  /** All things and the gaps between them; how much of it can be seen; and the
   *  whole dock. The first is longer than the second: it is scrolled. */
  content: number; view: number; long: number;
  /** The most the things may take along the dock (for one more, while dragging). */
  viewMost: number;
  /** The dock is as long as the screen allows: larger is not possible. */
  full: boolean;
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

/** Icons are never made smaller than this to fit; from there on they scroll. */
export const LEAST = 24;
/** Room kept free at both ends of the dock; beside the top bar and a notch, too. */
const END = 8;
const BAR = 32;

/** The one layout of every dock, at every edge of the screen. What goes in: the
 *  size, spacing, padding and magnification that were chosen, the edge, and what
 *  is on the dock. Everything else follows from it here and nowhere else: the
 *  dock's length and thickness, its glass, its window, and every place in it.
 *  Dock.tsx draws it, Settings draws its preview from it, and
 *  scripts/test/docklayout.test.mjs tries every combination. */
export function geometry(st: Settings, mon: { width: number; height: number }, things: Thing[], dpr = 1, battery = false): Geo {
  const d = st.dock;
  const upright = isUpright(d);
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const own = family(d.style);
  const ids = widgetsOf(d, battery);
  const attached = d.style === "attached" || d.style === "bar";
  const margin = attached ? 0 : snap((d.edgeMarginVh / 100) * mon.height);
  const avail = (upright ? mon.height - 2 * BAR : mon.width) - 2 * END;
  const M0 = d.magnification.enabled ? d.magnification.scale : 1;
  // Half-width of the magnification bump, in pitches: "range" 1.5 → 3, so the
  // hovered icon and two neighbours each side grow. Full magnification adds
  // (M - 1) · reach pitches to the dock's length.
  const reach = 2 * d.magnification.range;
  const largest = Math.max(1, ...things.map((t) => (t.line ? 1 : (t.scale ?? 1))));
  // The floating docks have room for widgets around smaller icons. (The Aura
  // dock's measures are its own.)
  const room = d.style === "aura" ? 1 : d.padding / 0.27;

  /** Every measure there is, for icons of `s`. `music`: of the player's length. */
  const at = (s: number, music: number) => {
    const { size, at: low, room: marks } = markRoom(s, dpr);
    const line = d.style === "line" ? snap(Math.max(2, 0.05 * s)) : 0;
    const foot = d.showRunningDots ? marks : snap(Math.max(0.2 * s, 8));
    // The shelf is deep enough for what it mirrors; its marks stay by the icons.
    const padBottom = d.style === "shelf" ? Math.max(foot, snap(0.36 * s)) : own ? Math.max(foot, snap(0.46 * s * room)) : foot + line;
    const pad = snap(d.padding * s);
    const most = snap(s * largest);
    // On a shelf, or without glass, nothing is above the icons.
    const dockH = snap(padBottom + most + (own ? 0.392 * s * room : d.style === "glass" || attached ? pad : 0));
    const row = widgetRow(d, ids, dockH, dpr, music);
    const pitchGap = d.gap * s * (d.style === "tiles" ? 0.6 : 1);
    const sepW = Math.max(1, 0.45 * s * 2 + 1);
    const sizes = things.map((t) => (t.line ? sepW : snap(s * (t.scale ?? 1))));
    // No gap beside the line: its width carries its own room.
    const gaps = things.filter((t, i) => i + 1 < things.length && !t.line && !things[i + 1].line).length;
    const content = sizes.reduce((a, b) => a + b, 0) + gaps * pitchGap;
    return { s, size, low, line, foot, padBottom, pad, most, dockH, row, pitchGap, sepW, sizes, gaps, content, total: 2 * pad + row.lead + content };
  };
  // Some of the screen stays free for magnification. It goes by the size alone:
  // were it to grow with the spacing, more spacing would make the dock shorter.
  const aura = d.style === "aura";
  const spare = (s: number) => (aura ? (M0 - 1) * (1 + d.gap) : Math.min(M0 - 1, 0.4)) * reach * s;
  const fits = (s: number) => at(s, 0).total + spare(s) <= avail;

  // Whole pixels of the screen, so that both edges of an icon are sharp.
  const want = snap(Math.min(160, Math.max(LEAST, (own ? 0.74 : 1) * (d.iconSizeVh / 100) * mon.height)));
  let s = want;
  if (!fits(s)) {
    let [lo, hi] = [Math.ceil(LEAST * dpr), Math.round(want * dpr)];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (fits(mid / dpr)) lo = mid;
      else hi = mid;
    }
    s = lo / dpr;
  }
  // The player has what is left, up to all of its length.
  const [least, all] = [at(s, 0), at(s, 1)];
  const left = avail - spare(s) - least.total;
  let m = all.total <= least.total + left ? all : at(s, Math.max(0, Math.min(1, left / Math.max(1, all.total - least.total))));
  if (m.total > avail && m !== least) m = least;
  // Made smaller to fit, by whole pixels each: what is over goes between them, so
  // that the dock is as long as it can be and does not jump from size to size.
  if (s < want && m.gaps && !aura) {
    const over = Math.min(Math.max(0, avail - spare(s) - m.total) / m.gaps, 0.15 * s);
    m = { ...m, pitchGap: m.pitchGap + over, content: m.content + over * m.gaps, total: m.total + over * m.gaps };
  }
  const viewMost = Math.max(0, avail - 2 * m.pad - m.row.lead);
  const view = Math.min(m.content, viewMost);
  const long = 2 * m.pad + m.row.lead + view;
  // Never so large that the dock would leave the screen; not at all when it scrolls.
  const most = view < m.content - 0.5 ? 1 : 1 + Math.max(0, avail - long) / ((s + m.pitchGap) * reach);
  const M = Math.min(M0, most < 1.03 ? 1 : most);

  const { padBottom, pad, dockH, pitchGap } = m;
  const radius = d.radius * s;
  const slab: [number, number] =
    d.style === "bare" ? [margin, margin]
    : d.style === "tiles" ? [margin, margin]
    : d.style === "line" ? [margin, margin + m.line]
    // The icons stand a little behind its front edge.
    : d.style === "shelf" ? [margin, margin + padBottom + snap(0.1 * s)]
    // Its lower corners are past the edge of the screen.
    : attached ? [-Math.ceil(radius) - 8, dockH]
    : [margin, margin + dockH];
  const tipH = 28;
  // Above the glass: magnified (or bouncing) icons rise out of it with the
  // tooltip above them; a dragged icon needs room for its "Remove" label.
  // Beside a side dock the tooltip's width counts, not its height.
  const tipRoom = upright ? TIP_MAX_W : tipH;
  const hoverH = padBottom + Math.max(M * m.most, d.bounce ? m.most + 0.42 * s : m.most) + 0.15 * s + tipRoom + 4;
  const head = Math.max(hoverH - dockH, 1.2 * s + m.most + tipH);
  return {
    s, pad, padBottom, dockH, margin, M, slab, pitchGap, reach, hoverH, tipH, view, long, viewMost,
    row: m.row, lead: m.row.lead, sizes: m.sizes, lines: things.map((t) => !!t.line), most: m.most, content: m.content, sepW: m.sepW,
    full: s < want || view < m.content - 0.5,
    radius: d.style === "bar" ? 0 : d.style === "shelf" || d.style === "line" ? Math.min(radius, (slab[1] - slab[0]) / 2) : radius,
    zoneH: Math.min(Math.ceil((margin + dockH + head) * dpr) / dpr, upright ? mon.width : mon.height),
    mark: { size: m.size, at: m.low + padBottom - m.foot },
    line: d.style === "shelf" ? { long: 0.24 * s, at: (slab[1] - slab[0]) / 2 } : { long: s - 2 * snap(0.05 * s), at: padBottom + s / 2 },
  };
}

/** A dock on its way from one layout to another: every measure the same part of
 *  the way, so that at each moment it is a layout too, with all of it inside. */
export type Drawn = Pick<Geo, "s" | "pitchGap" | "pad" | "padBottom" | "dockH" | "margin" | "radius" | "lead" | "M" | "sepW" | "viewMost"> & { slab: [number, number]; mark: number; line: number };
export const drawnOf = (g: Geo): Drawn => ({ s: g.s, pitchGap: g.pitchGap, pad: g.pad, padBottom: g.padBottom, dockH: g.dockH, margin: g.margin, radius: g.radius, lead: g.lead, M: g.M, sepW: g.sepW, viewMost: g.viewMost, slab: g.slab, mark: g.mark.at, line: g.line.at });
/** `k` of the way from `a` to `b`; `b` itself once nothing is a tenth of a pixel off. */
export function toward(a: Drawn, b: Drawn, k: number): Drawn {
  let far = 0;
  const go = (x: number, y: number, unit = 1) => ((far = Math.max(far, Math.abs(y - x) * unit)), x + (y - x) * k);
  const next: Drawn = {
    s: go(a.s, b.s), pitchGap: go(a.pitchGap, b.pitchGap, 10), pad: go(a.pad, b.pad), padBottom: go(a.padBottom, b.padBottom), dockH: go(a.dockH, b.dockH),
    margin: go(a.margin, b.margin), radius: go(a.radius, b.radius), lead: go(a.lead, b.lead), M: go(a.M, b.M, 20), sepW: go(a.sepW, b.sepW), viewMost: go(a.viewMost, b.viewMost, 0),
    slab: [go(a.slab[0], b.slab[0]), go(a.slab[1], b.slab[1])], mark: go(a.mark, b.mark), line: go(a.line, b.line),
  };
  return far * (1 - k) < 0.1 ? b : next;
}

/** Where everything of a dock at rest is along it, from the start of the screen:
 *  the dock, its widgets, and its things (null: scrolled out of sight). */
export function placesOf(g: Geo, mainLen: number, scroll = 0): { dock: [number, number]; widgets: [number, number][]; things: ([number, number] | null)[] } {
  const start = (mainLen - g.long) / 2;
  let x = start + g.row.inset;
  const widgets = g.row.long.map((w): [number, number] => ((x += w + g.row.gap), [x - w - g.row.gap, x - g.row.gap]));
  const from = start + g.pad + g.lead;
  let u = from - scroll;
  const gaps = g.sizes.length - 1;
  const things = g.sizes.map((w, i): [number, number] | null => {
    const [l, r] = [Math.max(u, from), Math.min(u + w, from + g.view)];
    const joined = i >= gaps || g.lines[i] || g.lines[i + 1];
    u += w + (joined ? 0 : g.pitchGap);
    return g.view < g.content - 0.5 && r - l < 0.3 * w ? null : g.view < g.content - 0.5 ? [l, r] : [u - w - (joined ? 0 : g.pitchGap), u - (joined ? 0 : g.pitchGap)];
  });
  return { dock: [start, start + g.long], widgets, things };
}
