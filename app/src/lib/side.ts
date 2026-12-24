// The side panel: its two shapes on the left or right edge of the screen. They
// are the notch's own outline turned by 90 degrees (lib/notch.ts), so corners,
// springs and the clip are the same. Pure, for scripts/test/side.test.mjs.
import { moveAt, moveLength, outline, type Move, type NotchShape } from "./notch.ts";
import type { Quick } from "./quick";

export type Edge = "left" | "right";
export type SideApp = { name: string; target: string };
/** At rest: how long it is, how far it comes out; and the room around for clicks. */
export const REST = { long: 46, deep: 7, r: 6, s: 9, room: 5 };
export const OPEN = { r: 28, s: 18 };
/** The window around it, beyond the open panel. */
export const PAD = 24;
export const APPS_MAX = 24;

/** On the edge's own axes: `cx` along the edge, `h` out of it. */
export const restShape = (middle: number): NotchShape => ({ cx: middle, y: 0, w: REST.long, h: REST.deep, r: REST.r, s: REST.s });
/** Gone behind the edge. */
export const awayShape = (middle: number): NotchShape => ({ ...restShape(middle), y: -REST.deep - 2, s: 0 });
export const openShape = (middle: number, width: number, height: number): NotchShape => ({ cx: middle, y: 0, w: height, h: width, r: OPEN.r, s: OPEN.s });

/** How high the panel may be: never into the corners, the top or the bottom. */
export const mostHigh = (screen: number) => Math.round(Math.max(240, screen * 0.76));

/** The outline in the window (`w` wide), against its left or its right side. */
export function sidePath(sh: NotchShape, edge: Edge, w: number): string {
  return `M${outline(sh).map(([along, out]) => `${(edge === "right" ? w - out : out).toFixed(2)} ${along.toFixed(2)}`).join("L")}Z`;
}
export function sideFrames(m: Move, edge: Edge, w: number, frames = 30): string[] {
  const length = moveLength(m);
  return Array.from({ length: frames + 1 }, (_, i) => {
    const [cx, y, sw, h, r, s] = i === frames ? m.to : moveAt(m, m.since + (length * i) / frames).at;
    const [a, b] = [Math.max(0, sw), Math.max(0, h)];
    return `path("${sidePath({ cx, y, w: a, h: b, r: Math.max(0, r), s: Math.max(0, s) }, edge, w)}")`;
  });
}

/** What takes clicks: the bump with a little room, or the open panel. */
export function sideHit(sh: NotchShape, edge: Edge, w: number, open: boolean): [number, number, number, number] {
  const deep = open ? sh.h : sh.h + REST.room;
  const long = open ? sh.w : sh.w + 2 * REST.s;
  return [edge === "right" ? w - deep : 0, sh.cx - long / 2, deep, long];
}

/** The same for the window: what is outside of it is not drawn either, so the
 *  open panel's two curves into the edge are in it as well. */
export function sideRegion(sh: NotchShape, edge: Edge, w: number, open: boolean): [number, number, number, number][] {
  const it = sideHit(sh, edge, w, open);
  if (!open) return [it];
  const [x, s] = [edge === "right" ? w - sh.s : 0, sh.s];
  return [it, [x, it[1] - s, s, s], [x, it[1] + it[3], s, s]];
}

/** The quick actions that make sense here: without what only the notch has. */
export const forSide = (q: Quick) => !("power" in q.way) && !("notch" in q.way && q.way.notch === "focus") && q.id !== "module:sidePanel";

/** App shortcuts as they may be in the settings: known shape, each once. */
export function sideApps(v: unknown): SideApp[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  return v.filter((a): a is SideApp => !!a && typeof a.name === "string" && typeof a.target === "string" && a.target !== "" && !seen.has(a.target) && !!seen.add(a.target)).slice(0, APPS_MAX);
}
