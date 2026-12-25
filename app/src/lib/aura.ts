// The Aura dock: one body of glass with a round space melted out of it for the
// orb. Everything it shows comes from one simulation with one clock (`step`):
// the orb, both halves, icons, magnification, marks and light can never drift
// apart. Pure, for scripts/test/aura.test.mjs. Along the dock ("main") in CSS
// px; across it from its middle line, away from the edge of the screen.

export type Side = "left" | "right";
export type AuraIcon = { key: string; /** Kept while it is closed: it does not count as one that comes and goes. */ stays: boolean };
/** One moving number: where it is and how fast. */
export type Glide = { x: number; v: number };
export const at = (x: number): Glide => ({ x, v: 0 });
/** A spring without overshoot (`w`: how quick, 1/s), exact for any `dt`. True:
 *  still on its way. */
export function glide(g: Glide, to: number, w: number, dt: number, near = 0.001): boolean {
  const c1 = g.x - to;
  const c2 = g.v + w * c1;
  const e = Math.exp(-w * dt);
  g.x = to + (c1 + c2 * dt) * e;
  g.v = (c2 - w * (c1 + c2 * dt)) * e;
  if (Math.abs(g.x - to) < near && Math.abs(g.v) < near * 40) return ((g.x = to), (g.v = 0), false);
  return true;
}

export type AuraMeasure = {
  /** An icon, the room between two, before the first and after the last. */
  s: number; gap: number; pad: number;
  /** The body's thickness, its corners, and its middle from the screen's edge. */
  high: number; radius: number; middle: number;
  /** The orb, and the space around it that the glass keeps free. */
  orb: number; ring: number;
  /** Magnification at its most, and how far it reaches in icons. */
  M: number; reach: number;
  /** Tips of the glass beside the orb are this round. */
  melt: number;
  /** From the orb's middle to the first icon's place (else worked out of `ring`). */
  inner?: number;
};
export type AuraWish = { iconVh: number; scale: number; orb: boolean; orbSize: number; magnify: boolean; range: number; marginVh: number; gap: number };

const snap = (v: number, dpr: number) => Math.round(v * dpr) / dpr;
/** Sizes for `count` icons, so that the dock with all it can grow fits. */
export function measure(w: AuraWish, mon: { long: number; height: number }, count: number, dpr: number): AuraMeasure {
  const M = w.magnify ? w.scale : 1;
  const reach = 2 * w.range;
  const parts = (count + (M - 1) * reach) * (1 + w.gap) + 1.5 + (w.orb ? 2.2 * w.orbSize : 0);
  const s = snap(Math.max(20, Math.min((w.iconVh / 100) * mon.height * 0.78, (mon.long - 24) / parts)), dpr);
  const high = snap(s * 1.56, dpr);
  const orb = w.orb ? snap((high / 2) * 0.84 * w.orbSize, dpr) : 0;
  return {
    s, high, orb, M, reach,
    gap: snap(s * w.gap, dpr),
    pad: snap(s * 0.42, dpr),
    radius: high / 2,
    middle: snap((w.marginVh / 100) * mon.height, dpr) + high / 2,
    ring: w.orb ? Math.max(orb + 0.1 * high, high * 0.522) : 0,
    melt: high * 0.05,
  };
}

/** On the way from one set of measures to another. */
export const between = (a: AuraMeasure, b: AuraMeasure, t: number): AuraMeasure => ({ ...b, ...Object.fromEntries((['s', 'gap', 'pad', 'high', 'radius', 'orb', 'ring', 'melt', 'inner'] as const).flatMap((k) => (a[k] === undefined || b[k] === undefined ? [] : [[k, a[k]! + (b[k]! - a[k]!) * t]]))) });

/** Half of a raised cosine's integral: how much the magnification has pushed
 *  aside up to `d` icons from the pointer. Odd, flat beyond the reach. */
const pushed = (d: number, reach: number) => {
  const a = Math.min(Math.abs(d), reach);
  return Math.sign(d) * (a / 2 + (reach / (2 * Math.PI)) * Math.sin((Math.PI * a) / reach));
};
const bump = (d: number, reach: number) => (Math.abs(d) >= reach ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / reach));

type One = { grow: Glide; off: Glide; lift: Glide; press: Glide; side: Side; rest: number; gone: boolean; born: number };
export type Drawn = { key: string; /** Its middle, and how large it is, CSS px. */ x: number; size: number; /** Above the middle line. */ up: number; /** 0: not there. */ there: number; /** How much of a mark under it. */ mark: number; /** How far it has come (1) or gone (0), as itself. */ grow: number };
export type Shape = {
  /** The body from end to end; the space for the orb; how much of it all is there. */
  from: number; to: number; orb: { x: number; r: number; ring: number }; high: number; radius: number; melt: number; there: number;
  /** Where the surface swells under the pointer, and how much. */
  swell: { x: number; h: number; w: number };
};
export type AuraIn = {
  m: AuraMeasure; middle: number; orbAt: "centre" | "left" | "none";
  left: string[]; right: string[]; running: Set<string>;
  /** The pointer along the dock while it is on it. */
  pointer: number | null;
  /** Out (1) or away (0). */
  shown: boolean;
  /** The orb a little larger (1.04) or smaller: its state. */
  orbScale: number;
  drag?: { key: string; x: number; up: number } | null;
  press?: string | null;
  /** Being started: it breathes until its window is there. */
  starting?: Set<string>;
  speed: number; still: boolean;
  /** How quick icons grow under the pointer, 1/s. */
  quick?: number;
};

export class Aura {
  private all = new Map<string, One>();
  form: Glide = at(0);
  private amount: Glide = at(0);
  private orbR: Glide = at(1);
  /** The pointer's place, followed a breath behind: light and swell float. */
  private light: Glide = at(0);
  private lit: Glide = at(0);
  private q = 0;
  private clock = 0;
  private first = true;
  /** How far the ends still are from where they belong, after a jump of that. */
  private ends: [Glide, Glide] = [at(0), at(0)];
  /** The marks under running apps, in the same time as all else. */
  private marks = new Map<string, Glide>();

  /** One step for everything. True: something is still on its way. */
  step(i: AuraIn, dt: number): boolean {
    const w = i.speed;
    const { m } = i;
    this.clock += dt;
    let moves = false;
    const go = (g: Glide, to: number, rate: number, near?: number) => {
      if (i.still) return void ((g.x = to), (g.v = 0));
      if (glide(g, to, rate * w, dt, near)) moves = true;
    };
    go(this.form, i.shown ? 1 : 0, 13);
    go(this.amount, i.pointer !== null && !i.drag && i.shown ? 1 : 0, i.quick ?? 26);
    go(this.orbR, i.orbScale, 11);
    if (i.pointer !== null) {
      if (this.lit.x < 0.02) this.light = at(i.pointer);
      go(this.light, i.pointer, 24, 0.05);
    }
    go(this.lit, i.pointer !== null ? 1 : 0, 11);

    const order: [Side, string[]][] = [["left", i.left], ["right", i.right]];
    const here = new Set([...i.left, ...i.right]);
    for (const [side, keys] of order)
      for (const key of keys) {
        const o = this.all.get(key);
        // What is there when the dock comes does not pop in one by one.
        if (!o) this.all.set(key, { grow: at(this.first || i.still ? 1 : 0), off: at(0), lift: at(0), press: at(0), side, rest: NaN, gone: false, born: this.clock });
        else [o.side, o.gone] = [side, false];
      }
    for (const [key, o] of this.all) {
      if (!here.has(key)) o.gone = true;
      go(o.grow, o.gone ? 0 : 1, o.gone ? 17 : 14);
      go(o.press, i.press === key ? 1 : 0, 34);
      const mark = this.marks.get(key) ?? this.marks.set(key, at(this.first && i.running.has(key) ? 1 : 0)).get(key)!;
      go(mark, i.running.has(key) && !o.gone ? 1 : 0, 15);
      const dragged = i.drag?.key === key;
      if (!dragged) go(o.off, 0, 17, 0.05);
      const breath = i.starting?.has(key) && !i.still ? 0.5 - 0.5 * Math.cos((this.clock - o.born) * 7.4) : 0;
      if (i.starting?.has(key)) moves = true;
      if (!dragged) go(o.lift, breath * m.s * 0.12, 22, 0.05);
      if (o.gone && o.grow.x <= 0.002) this.all.delete(key), this.marks.delete(key);
    }
    this.place(i);
    for (const e of this.ends) go(e, 0, 17, 0.05);
    this.first = false;
    return moves;
  }

  private aim: [number, number] = [0, 0];
  private seat = new Map<string, number>();
  private orbX = 0;
  /** Where each icon rests, from the orb outwards; what comes and goes takes
   *  as much room as there is of it. */
  private place(i: AuraIn) {
    const { m } = i;
    const list = (side: Side) => {
      const keys = [...(side === "left" ? i.left : i.right)];
      // Those on their way out keep the place they had.
      const outs = [...this.all].filter(([, o]) => o.gone && o.side === side).sort((a, b) => a[1].rest - b[1].rest);
      for (const [key, o] of outs) {
        const n = keys.findIndex((k) => (this.all.get(k)?.rest ?? Infinity) > o.rest);
        keys.splice(n < 0 ? keys.length : n, 0, key);
      }
      return keys;
    };
    const room = (key: string) => (m.s + m.gap) * this.all.get(key)!.grow.x;
    const long = (keys: string[]) => keys.reduce((a, k) => a + room(k), 0);
    const [L, R] = [list("left"), list("right")];
    const inner = i.orbAt === "none" ? 0 : (m.inner ?? m.ring * 0.86 + m.pad * 0.5);
    const [ll, rl] = [long(L), long(R)];
    // The orb is the anchor in the middle of the screen; without it, or with it
    // at the left, the whole is centred.
    if (i.orbAt === "centre") this.orbX = i.middle;
    else if (i.orbAt === "left") this.orbX = i.middle - (rl + inner + m.pad - m.gap - m.orb) / 2;
    else this.orbX = i.middle;
    const seats = new Map<string, number>();
    const had = this.aim;
    const anew = !this.first && (i.left.join("\n") !== this.was[0] || i.right.join("\n") !== this.was[1]);
    if (i.orbAt === "none") {
      let x = i.middle - (ll + rl - m.gap) / 2;
      for (const k of [...L, ...R]) seats.set(k, x + m.s / 2 * this.all.get(k)!.grow.x), (x += room(k));
      this.aim = [i.middle - (ll + rl - m.gap) / 2 - m.pad, i.middle + (ll + rl - m.gap) / 2 + m.pad];
    } else {
      let x = this.orbX + inner;
      for (const k of R) seats.set(k, x + (m.s / 2) * this.all.get(k)!.grow.x), (x += room(k));
      this.aim[1] = x - m.gap + m.pad;
      x = this.orbX - inner;
      for (const k of [...L].reverse()) seats.set(k, x - (m.s / 2) * this.all.get(k)!.grow.x), (x -= room(k));
      this.aim[0] = i.orbAt === "left" ? this.orbX : x + m.gap - m.pad;
    }
    if (anew) this.ends.forEach((e, k) => (e.x += had[k] - this.aim[k]));
    for (const [key, o] of this.all) {
      const to = seats.get(key);
      if (to === undefined) continue;
      // Another order: from where it was, it slides to its new place. What only
      // makes room for a newcomer moves with it already.
      if (!Number.isNaN(o.rest) && this.changed(i, key)) o.off.x += o.rest - to;
      o.rest = to;
    }
    this.was = [i.left.join("\n"), i.right.join("\n")];
    this.seat = seats;
  }
  private was: [string, string] = ["", ""];
  /** Whether this one's place among those that were there has changed. */
  private changed(i: AuraIn, key: string): boolean {
    const now = [i.left.join("\n"), i.right.join("\n")];
    if (now[0] === this.was[0] && now[1] === this.was[1]) return false;
    const before = [...this.was[0].split("\n"), "|", ...this.was[1].split("\n")];
    const after = [...i.left, "|", ...i.right];
    if (!before.includes(key)) return false;
    const both = new Set(before.filter((k) => after.includes(k)));
    return before.filter((k) => both.has(k)).join("\n") !== after.filter((k) => both.has(k)).join("\n");
  }

  /** What is to be drawn now. */
  draw(i: AuraIn): { icons: Drawn[]; shape: Shape; light: { x: number; on: number }; clock: number } {
    const { m } = i;
    const pitch = m.s + m.gap;
    const A = i.still ? 0 : (m.M - 1) * this.amount.x;
    // What is under the pointer stays there; all else, the orb too, parts.
    if (i.pointer !== null) this.q = i.pointer;
    const { q } = this;
    const map = (u: number) => u + A * pitch * pushed((u - q) / pitch, m.reach);
    const orbX = i.orbAt === "none" ? this.orbX : map(this.orbX);
    // Forming: the orb comes first, then the glass flows out of it, and each
    // icon surfaces as the glass gets to it.
    const f = Math.min(1, Math.max(0, this.form.x));
    const flow = i.still ? 1 : smooth(0.18, 0.95, f);
    const ends = [this.aim[0] + this.ends[0].x, this.aim[1] + this.ends[1].x];
    const reachOut = (x: number) => orbX + (x - orbX) * flow;
    const span = Math.max(1, ...ends.map((e) => Math.abs(e - orbX)));
    const icons: Drawn[] = [];
    for (const [key, o] of this.all) {
      const dragged = i.drag?.key === key ? i.drag : null;
      const u = (this.seat.get(key) ?? o.rest) + o.off.x;
      const size = m.s * (1 + A * bump((u - q) / pitch, m.reach));
      let x = map(u);
      const far = Math.abs(x - orbX);
      const surfaced = i.still ? 1 : smooth(0.45 + 0.4 * (far / span), 0.62 + 0.4 * (far / span), f * 1.05);
      x = reachOut(x);
      // Through the orb: into it on one side, out of it on the other.
      const inOrb = i.orbAt === "none" || dragged ? 1 : smooth(m.ring * 0.72 + m.s * 0.22, m.ring * 0.86 + m.s * 0.48, Math.abs(x - orbX));
      // An icon of the halves (`inner`) grows evenly with its place in the glass;
      // the first design's swung past the end.
      const pop = o.gone || m.inner !== undefined ? o.grow.x : back(o.grow.x);
      const there = Math.max(0, Math.min(1, o.grow.x * 1.4)) * surfaced * inOrb;
      icons.push({
        key,
        x: dragged ? dragged.x : x,
        size: Math.max(0, (dragged ? m.s * 1.1 : size) * pop * (dragged ? 1 : flow) * (0.55 + 0.45 * surfaced) * (0.4 + 0.6 * inOrb) * (1 - 0.1 * o.press.x)),
        // Its foot stays: what grows rises out of the glass.
        up: dragged ? dragged.up : (size - m.s) / 2 + o.lift.x,
        there,
        mark: (this.marks.get(key)?.x ?? 0) * there * (dragged ? 0 : 1),
        grow: o.grow.x,
      });
    }
    this.drawnAt = new Map(icons.map((d) => [d.key, d.x]));
    const orbR = m.orb * this.orbR.x * back(smooth(0, 0.5, f));
    const [from, to] = [reachOut(i.orbAt === "left" ? orbX : map(ends[0])), reachOut(map(ends[1]))];
    return {
      icons,
      shape: {
        from, to, high: m.high, radius: m.radius, melt: m.melt,
        orb: { x: orbX, r: orbR, ring: i.orbAt === "none" ? 0 : m.ring + m.orb * (this.orbR.x - 1) },
        there: i.still ? f : smooth(0.05, 0.42, f),
        swell: { x: this.light.x, h: i.still ? 0 : m.high * 0.085 * this.amount.x * (i.orbAt === "none" ? 1 : smooth(m.ring * 0.9, m.ring * 1.5, Math.abs(this.light.x - orbX))), w: pitch * 1.7 },
      },
      light: { x: this.light.x, on: this.lit.x },
      clock: this.clock,
    };
  }
  /** The icon a point is on; null between the dock's ends and the first one. */
  hit(i: AuraIn, x: number): string | null {
    const near = this.draw(i).icons.filter((d) => !this.all.get(d.key)!.gone && d.there > 0.5).map((d) => [Math.abs(d.x - x) - d.size / 2, d.key] as const).sort((a, b) => a[0] - b[0])[0];
    return near && near[0] <= (i.m.gap * i.m.M) / 2 + 1 ? near[1] : null;
  }
  /** Where one was last drawn (the orb without a name), or `or`. */
  at(or: number, key?: string): number {
    return key === undefined ? this.orbX || or : (this.drawnAt.get(key) ?? or);
  }
  private drawnAt = new Map<string, number>();
  /** It was held there: from there it slides to its place. */
  letGo(key: string, x: number, up: number) {
    const o = this.all.get(key);
    if (!o) return;
    o.off = { x: x - (this.seat.get(key) ?? x), v: 0 };
    o.lift = { x: up, v: 0 };
  }
  /** From end to end at rest: where it takes clicks, and what windows may cover. */
  rest(): [number, number] {
    return [this.aim[0], this.aim[1]];
  }
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Past the end by a little and back: how glass that was let go settles. */
export const back = (t: number) => (t >= 1 ? 1 : t <= 0 ? 0 : 1 + 1.9 * (t - 1) ** 3 + 0.9 * (t - 1) ** 2);

/** The outlines of the halves for the blur behind them (native), a hair inside
 *  what the shader draws: `rows` places across each. Points are (main, up). */
export function outlines(s: Shape, inset = 1, rows = 18): [number, number][][] {
  const h = s.high / 2 - inset;
  const r = Math.min(s.radius - inset, h);
  const ring = s.orb.ring + inset;
  const end = (y: number) => {
    const d = Math.max(0, Math.abs(y) - (h - r));
    return r - Math.sqrt(Math.max(0, r * r - d * d));
  };
  // Where the tip begins: the melted edge keeps a little back from the ring.
  const start = (y: number) => {
    if (!s.orb.ring) return 0;
    const near = Math.max(0, Math.abs(y) - (h - s.melt * 1.6)) / (s.melt * 1.6);
    return Math.sqrt(Math.max(0, ring * ring - y * y)) + near * near * s.melt * 1.2;
  };
  const lift = (x: number) => (s.swell.h ? s.swell.h * bump((x - s.swell.x) / s.swell.w, 1) : 0);
  const out: [number, number][][] = [];
  const half = (dir: 1 | -1, far: number, near: (y: number) => number) => {
    if (dir * (far - s.orb.x) - near(0) < 4) return;
    const pts: [number, number][] = [];
    const ys = Array.from({ length: rows + 1 }, (_, k) => h * Math.cos((Math.PI * k) / rows));
    for (const y of ys) pts.push([s.orb.x + dir * near(y), y]);
    for (const y of [...ys].reverse()) pts.push([far - dir * end(y), y]);
    // Along the top, where it swells.
    const [a, b] = [pts.at(-1)![0], pts[0][0]];
    for (let k = 1; k < 24; k++) pts.push([a + ((b - a) * k) / 24, h]);
    out.push(pts.map(([x, y]) => [x, y + lift(x) * Math.max(0, y / h)]));
  };
  if (!s.orb.ring) {
    const mid = (s.from + s.to) / 2;
    const [ox, far] = [s.orb.x, s.to];
    // One body: from its own left end.
    const pts: [number, number][] = [];
    const ys = Array.from({ length: rows + 1 }, (_, k) => h * Math.cos((Math.PI * k) / rows));
    for (const y of ys) pts.push([s.from + end(y), y]);
    for (const y of [...ys].reverse()) pts.push([far - end(y), y]);
    void ox, void mid;
    out.push(pts.map(([x, y]) => [x, y + lift(x) * Math.max(0, y / h)]));
    return out;
  }
  half(1, s.to, start);
  if (s.from < s.orb.x - ring) half(-1, s.from, start);
  return out;
}

/** Which half each is in: as many here as there. While apps come and go the
 *  split stays where it was (`was`: how many were at the left), until one half
 *  has more than two tiles over the other. */
export function sides(items: AuraIcon[], orbAt: "centre" | "left" | "none", was?: number): { left: string[]; right: string[] } {
  if (orbAt !== "centre") return { left: [], right: items.map((x) => x.key) };
  const even = Math.ceil(items.length / 2);
  const k = was !== undefined && was > 0 && was < items.length && Math.abs(items.length - 2 * was) <= 2 ? was : even;
  return { left: items.slice(0, k).map((x) => x.key), right: items.slice(k).map((x) => x.key) };
}
