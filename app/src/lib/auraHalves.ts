// The Aura dock's body: the slab of the floating docks (lib/dock.ts), cut in
// two, with inner ends that curve around the orb and never touch it. Outlines
// only, and how they are painted: the very measures Windows' slab has
// (glass.rs `place` and `paint`), so that both docks are of one glass. Pure, for
// scripts/test/aura.test.mjs. Points are (along the dock, up from its middle).
import type { AuraMeasure, Shape } from "./aura";
import type { Geo } from "./dock";
import { ORB_MARGIN } from "./liquid/orb.ts";
import { REACH } from "./shape.ts";

export type Point = [number, number];

/** The orb's radius and the free space beside it, in icon sizes. */
const ORB = 0.5;
const ROOM = 0.24;
/** The curve of the inner ends is part of an ellipse this much taller than the
 *  slab: it follows the orb without closing over it. */
const TALL = 1.3;
/** How round the tips are, in icon sizes. */
const TIP = 0.24;

/** The measures of the floating dock's slab, and the orb's. */
export function measureHalves(g: Geo, orbSize: number, orb: boolean, dpr: number): AuraMeasure {
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const r = orb ? snap(ORB * g.s * orbSize) : 0;
  const ring = orb ? snap(r + ROOM * g.s) : 0;
  return {
    s: g.s, gap: g.pitchGap, pad: g.pad, high: g.dockH, radius: g.radius, middle: g.margin + g.dockH / 2,
    M: g.M, reach: g.reach, orb: r, ring, melt: TIP * g.s, inner: ring + g.pad * 0.85,
  };
}

/** One corner of the app's own curve (shape.rs `corner_of`, `corner_at`): how
 *  far each point still is from the two sides. */
export function softCorner(r: number, room: number, steps = 9): Point[] {
  const c = Math.min(r, room);
  if (c <= 0.05) return [[0, 0]];
  const reach = Math.min(c * REACH, room);
  const n = 2 + (0.5 * (reach / c - 1)) / (REACH - 1);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (Math.PI / 2) * (i / steps);
    return [reach * (1 - Math.max(0, Math.sin(a)) ** (2 / n)), reach * (1 - Math.max(0, Math.cos(a)) ** (2 / n))];
  });
}

const ends = new Map<string, Point[]>();
/** The inner end from the top edge to the bottom one, measured from the orb's
 *  middle: `half` the slab's height, `ring` the space at the middle. `inset`:
 *  the same line that much inside the glass. */
export function innerEnd(half: number, ring: number, tip: number, inset = 0): Point[] {
  const key = [half, ring, tip, inset].map((v) => v.toFixed(2)).join();
  const known = ends.get(key);
  if (known) return known;
  const b = half * TALL;
  const near = (y: number) => ring * Math.sqrt(Math.max(0, 1 - (y / b) ** 2));
  // The curve itself, pushed into the glass by `inset` along its normal.
  const curve: Point[] = Array.from({ length: 121 }, (_, i) => {
    const y = half * (1 - i / 60);
    const [nx, ny] = [near(y) / ring ** 2, y / b ** 2];
    const l = Math.hypot(nx, ny) || 1;
    return [near(y) + (nx / l) * inset, y + (ny / l) * inset];
  });
  const h = half - inset;
  const t = Math.max(0.5, Math.min(tip, half * 0.8) - inset);
  // A circle that touches the edge above and the curve: the tip.
  const far = (x: number): [number, Point] => curve.reduce<[number, Point]>((m, p) => {
    const d = Math.hypot(p[0] - x, p[1] - (h - t));
    return d < m[0] ? [d, p] : m;
  }, [Infinity, [0, 0]]);
  let [lo, hi] = [near(0) * 0.3, ring + inset + 3 * t];
  for (let i = 0; i < 30; i++) {
    const x = (lo + hi) / 2;
    // Left of the curve is no glass: the circle has to go further in.
    const [d, p] = far(x);
    if (x < p[0] || d < t) lo = x;
    else hi = x;
  }
  const cx = hi;
  const [, touch] = far(cx);
  const from = Math.atan2(touch[1] - (h - t), touch[0] - cx);
  const top: Point[] = Array.from({ length: 8 }, (_, i) => {
    const a = Math.PI / 2 + ((from < 0 ? from + 2 * Math.PI : from) - Math.PI / 2) * (i / 7);
    return [cx + t * Math.cos(a), h - t + t * Math.sin(a)];
  });
  const inner = curve.filter((p) => Math.abs(p[1]) < touch[1] - 0.2).filter((_, i) => i % 5 === 0);
  const line: Point[] = [...top, ...inner, ...[...top].reverse().map(([x, y]): Point => [x, -y])];
  if (ends.size > 60) ends.clear();
  ends.set(key, line);
  return line;
}

/** The halves (or the one body without an orb) as closed outlines; `there`: how
 *  much of each, for one that has just begun to form. */
export function halves(s: Shape, inset = 0): { points: Point[]; there: number }[] {
  const h = s.high / 2 - inset;
  const outer = (x: number, dir: 1 | -1, room: number): Point[] => {
    // From the bottom edge up to the top one, around the outer end.
    const c = softCorner(Math.max(0, s.radius - inset), Math.min(h, room));
    const low = [...c].reverse().map(([a, b]): Point => [x - dir * b, -h + a]);
    return [...low, ...c.map(([a, b]): Point => [x - dir * b, h - a])];
  };
  if (!s.orb.ring) {
    const [a, b] = [s.from + inset, s.to - inset];
    if (b - a < 4) return [];
    const room = (b - a) / 2;
    return [{ points: [...outer(b, 1, room), ...outer(a, -1, room).reverse()], there: 1 }];
  }
  const inner = innerEnd(s.high / 2, s.orb.ring, s.melt, inset);
  const most = Math.max(...inner.map((p) => p[0]));
  const out: { points: Point[]; there: number }[] = [];
  for (const dir of [1, -1] as const) {
    const end = (dir > 0 ? s.to : s.from) - dir * inset;
    const long = dir * (end - s.orb.x) - most;
    if (long < 2) continue;
    out.push({ points: [...inner.map(([x, y]): Point => [s.orb.x + dir * x, y]), ...outer(end, dir, long)], there: Math.min(1, long / (s.high * 0.6)) });
  }
  return out;
}

/** The orb as an outline, for the blur behind it. */
export const ball = (s: Shape, inset: number): Point[] => (s.orb.ring && s.orb.r > 2 ? Array.from({ length: 48 }, (_, i): Point => [s.orb.x + (s.orb.r - inset) * Math.cos((i * Math.PI) / 24), (s.orb.r - inset) * Math.sin((i * Math.PI) / 24)]) : []);

export type GlassLook = { tint: [number, number, number, number]; stroke: [number, number, number, number]; edge: number; reflection: number; shadow: number };
const css = ([r, g, b, a]: number[], k = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${(a * k).toFixed(4)})`;
const white = (a: number) => `rgba(255,255,255,${Math.max(0, Math.min(1, a)).toFixed(4)})`;

/** Paints them as Windows paints the slab of the other docks: tint, light from
 *  above, a hairline, a fine inner rim, and a soft shadow outside only. The
 *  context is in CSS px of the window; `top` and `bottom`: the slab's box. */
export function paintHalves(c: CanvasRenderingContext2D, s: Shape, xy: (x: number, up: number) => Point, look: GlassLook, dpr: number, box: { top: number; bottom: number; all: [number, number, number, number] }) {
  const path = (points: Point[]) => {
    const p = new Path2D();
    points.forEach(([x, y], i) => p[i ? "lineTo" : "moveTo"](...xy(x, y)));
    p.closePath();
    return p;
  };
  const down = (stops: [number, number][]) => {
    const g = c.createLinearGradient(0, box.top, 0, box.bottom);
    for (const [at, a] of stops) g.addColorStop(at, white(a));
    return g;
  };
  const px = 1 / dpr;
  /** A soft shadow around a shape, and nothing under it: it is glass. */
  const shade = (p: Path2D, strength: number) => {
    if (look.shadow <= 0) return;
    c.save();
    const outside = new Path2D();
    outside.rect(...box.all);
    outside.addPath(p);
    c.clip(outside, "evenodd");
    c.shadowColor = `rgba(0,0,0,${(strength * look.shadow).toFixed(3)})`;
    // (A shadow's measures are in pixels of the canvas, whatever the scale.)
    [c.shadowBlur, c.shadowOffsetY] = [9, 3.4].map((v) => v * Math.max(1, dpr));
    c.fillStyle = "#000";
    c.fill(p);
    c.restore();
  };
  if (s.orb.ring && s.orb.r > 1) {
    const p = new Path2D();
    p.arc(...xy(s.orb.x, 0), Math.max(0, s.orb.r - ORB_MARGIN / dpr), 0, 7);
    c.globalAlpha = s.there;
    shade(p, 0.3);
  }
  const [body, rims] = [halves(s), halves(s, 1.6 * px)];
  const sheen = down([[0, 0.3 * look.reflection], [0.22, 0.07 * look.reflection], [0.62, 0], [1, 0.1 * look.reflection]]);
  const rim = down([[0, 0.7 * look.edge], [0.5, 0.1 * look.edge], [1, 0.32 * look.edge]]);
  body.forEach(({ points, there }, i) => {
    const p = path(points);
    c.globalAlpha = there * s.there;
    shade(p, 0.36);
    c.fillStyle = css(look.tint);
    c.fill(p);
    c.fillStyle = sheen;
    c.fill(p);
    c.save();
    c.clip(p);
    c.strokeStyle = css(look.stroke);
    c.lineWidth = 2 * px;
    c.stroke(p);
    c.restore();
    if (rims[i]) {
      c.strokeStyle = rim;
      c.lineWidth = 1.25 * px;
      c.stroke(path(rims[i].points));
    }
  });
  c.globalAlpha = 1;
}
