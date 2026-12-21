// The notch's rules and geometry (docs/NOTCH_SPEC.md): sizes, when it shows,
// and the springs. Pure, so scripts/test/notch.test.mjs runs it in Node. The
// outline and the springs are the same as in Rust (notch.rs), which draws the
// glass; here they cut the page's contents to the moving shape.

export type NotchShape = { cx: number; y: number; w: number; h: number; r: number; s: number };
export type NotchTile = "now" | "controls" | "desktops" | "timers" | "alerts";
export type NotchIdle = "smart" | "always" | "sometimes" | "hover";
export type NotchState = "hidden" | "closed" | "message" | "open";

export const TILES: { id: NotchTile; label: string }[] = [
  { id: "now", label: "Now (song and clock)" },
  { id: "controls", label: "Controls (volume, brightness, switches, battery)" },
  { id: "desktops", label: "Desktops" },
  { id: "timers", label: "Timers" },
  { id: "alerts", label: "Alerts" },
];

/** Sizes at 100 % (docs/NOTCH_SPEC.md, 1.1). */
export const SIZE = {
  closed: { w: 148, h: 30, r: 17 },
  /** Added to the closed width for each extra (song sign, eyes). */
  extra: 30,
  message: { w: 380, h: 56, r: 22 },
  open: { w: 560, h: 260, r: 28 },
  /** Below the screen edge when floating. */
  gap: 8,
  shoulder: 12,
  /** Room around the open shape for its shadow. */
  margin: 44,
};

/** Springs, rad/s and damping (docs/NOTCH_SPEC.md, 1.4). */
export const OPENING = { w: 22.9, z: 0.82 };
export const CLOSING = { w: 30, z: 1 };

/** Message time, and how often "Now and then" shows itself (ms). */
export const MESSAGE_MS = 4000;
export const PEEK_MS = 6000;
export const PEEK_EVERY_MIN = 15;

export type NotchLayout = {
  style: "attached" | "floating";
  size: number;
  /** 0 square .. 1 as designed .. 1.4 very round. */
  curves: number;
  /** Extras in the closed notch. */
  extras: number;
};

/** The window: wide and deep enough for the open shape and its shadow, never
 *  wider than the monitor. */
export function windowSize(l: NotchLayout, monitorWidth: number): { w: number; h: number; open: number; k: number } {
  // A narrow (portrait, or strongly scaled) screen gets a smaller notch.
  const k = Math.min(l.size, (monitorWidth - 24) / SIZE.open.w);
  const open = Math.round(SIZE.open.w * k);
  const w = Math.min(Math.ceil(monitorWidth), open + 2 * SIZE.margin);
  return { w, h: Math.ceil(SIZE.open.h * k + SIZE.gap + SIZE.margin), open, k };
}

export function shapeFor(state: NotchState, l: NotchLayout, monitorWidth: number): NotchShape {
  const win = windowSize(l, monitorWidth);
  const k = win.k;
  const hangs = l.style === "attached";
  const base = state === "open" ? SIZE.open : state === "message" ? SIZE.message : SIZE.closed;
  const w = Math.round((base.w + (state === "closed" || state === "hidden" ? l.extras * SIZE.extra : 0)) * k);
  const h = Math.round(base.h * k);
  // Floating and closed is a pill: round ends, whatever the curves are.
  const r = !hangs && state !== "open" ? h / 2 : base.r * k * l.curves;
  const y = state === "hidden" ? -(h + 14) : hangs ? 0 : SIZE.gap;
  const s = hangs ? Math.min(SIZE.shoulder * k * l.curves, h * 0.45) : 0;
  return { cx: win.w / 2, y, w: Math.min(w, win.w - 2 * s - 8), h, r, s };
}

const STEPS = 14;
/** The outline's points (notch.rs `outline`). */
export function outline(sh: NotchShape): [number, number][] {
  const x0 = sh.cx - sh.w / 2;
  const x1 = sh.cx + sh.w / 2;
  const bottom = sh.y + sh.h;
  const hangs = sh.s > 0.01;
  const s = hangs ? Math.min(sh.s, sh.h) : 0;
  const room = Math.max(0, Math.min(sh.w / 2, hangs ? sh.h - s : sh.h / 2));
  const r = Math.min(sh.r, room);
  const reach = Math.min(r * 1.2, room);
  const n = r > 0 ? 2 + (0.5 * (reach / r - 1)) / 0.2 : 2;
  const corner = (i: number): [number, number] => {
    const a = ((Math.PI / 2) * i) / STEPS;
    return [1 - Math.max(0, Math.sin(a)) ** (2 / n), 1 - Math.max(0, Math.cos(a)) ** (2 / n)];
  };
  const left: [number, number][] = [];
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

/** The moving outline as key frames for the contents' clip. */
export function clipFrames(m: Move, frames = 30): string[] {
  const length = moveLength(m);
  return Array.from({ length: frames + 1 }, (_, i) => `path("${pathOf(shapeOf(i === frames ? m.to : moveAt(m, m.since + (length * i) / frames).at))}")`);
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
  /** Something to say right now. */
  message: boolean;
  /** "Now and then": out for a moment. */
  peek: boolean;
};

export function stateFor(f: NotchFacts): NotchState {
  if (f.fullscreen) return "hidden";
  if (f.open) return "open";
  if (f.message) return "message";
  if (f.called) return "closed";
  if (f.idle === "always") return "closed";
  if (f.idle === "smart") return f.covered ? "hidden" : "closed";
  if (f.idle === "sometimes") return f.peek ? "closed" : "hidden";
  return "hidden";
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

export const clock = (d: Date, seconds = false) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}) });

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
