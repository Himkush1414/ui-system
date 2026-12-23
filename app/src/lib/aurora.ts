// The aurora on the closed notch's bottom edge: soft curtains of light that
// reach as far as the song has played. Pure (no page, no clock of its own):
// tested in Node, painted by views/notch/SongLine.tsx.
import { hex, mix, readable, rgb, type Rgb } from "./colour.ts";
import { flatOf, type NotchShape } from "./notch.ts";

const { PI, abs, atan2, ceil, cos, exp, hypot, max, min, round, sin } = Math;
const smooth = (v: number) => {
  const t = min(1, max(0, v));
  return t * t * (3 - 2 * t);
};

/** How high it can reach at size 1 (CSS px): below the time and the date. */
export const HIGH = 11.5;
/** On a round notch it lies in the lower arc, this far to each side. */
const ARC = (64 * PI) / 180;
/** Its two ends, and its front, fade over this much (CSS px at size 1). */
const END = 13;
const FRONT = 26;

/** Where it is painted: a box in the notch, and for every pixel of it how far
 *  along the edge it is (a column of the sums below) and how far above it. */
export type Place = { left: number; top: number; w: number; h: number; high: number; length: number; columns: number; at: Uint16Array; up: Float32Array };

export function placeOf(sh: NotchShape, isRound: boolean, k: number): Place | null {
  const high = HIGH * k;
  const bottom = sh.y + sh.h;
  if (isRound) {
    const r = sh.h / 2;
    const [half, deep] = [r * sin(ARC), high + r * (1 - cos(ARC))];
    const [w, h] = [ceil(2 * half), ceil(deep)];
    const length = 2 * ARC * r;
    const columns = ceil(length * 2);
    const p: Place = { left: sh.cx - w / 2, top: bottom - h, w, h, high, length, columns, at: new Uint16Array(w * h), up: new Float32Array(w * h) };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        // From the middle of the circle to the middle of this pixel.
        const [dx, dy] = [x + 0.5 - w / 2, r - (h - y - 0.5)];
        const along = 0.5 + atan2(dx, max(0.001, dy)) / (2 * ARC);
        p.at[y * w + x] = round(min(1, max(0, along)) * (columns - 1));
        const up = r - hypot(dx, dy);
        // Past the rim, or beyond the arc: nothing (as high as it never gets).
        p.up[y * w + x] = dy <= 0 || along < 0 || along > 1 || up < -1 ? high : max(0, up);
      }
    return p;
  }
  const [x0, x1] = flatOf(sh);
  const [w, h] = [Math.floor(x1 - x0), ceil(high)];
  if (w < 12) return null;
  const p: Place = { left: (x0 + x1 - w) / 2, top: bottom - h, w, h, high, length: w, columns: w, at: new Uint16Array(w * h), up: new Float32Array(w * h) };
  for (let i = 0; i < w * h; i++) {
    p.at[i] = i % w;
    p.up[i] = h - Math.floor(i / w) - 0.5;
  }
  return p;
}

/** What the music does to it: `swell` 0 to 1, how high the waves stand; `kick`
 *  0 to 1, a beat just now. From the output's loudness alone. */
export type Heard = { env: number; low: number; high: number; alive: number; swell: number; kick: number; calm: number; begun: boolean };
export const silent = (): Heard => ({ env: 0, low: 0, high: 0, alive: 0, swell: 0.4, kick: 0, calm: 0, begun: false });
/** Below this much between loud and soft there is no beat to follow. */
const FLAT = 0.035;

/** One more reading of the loudness, `dt` ms after the last (null: none came). */
export function hear(h: Heard, peak: number | null, dt: number): void {
  const p = peak ?? h.env;
  // From where it is: starting in the middle of a loud song is no beat.
  if (!h.begun && peak !== null) [h.env, h.low, h.high, h.begun] = [p, p, p, true];
  const was = h.env;
  h.env += (p - h.env) * (1 - exp(-dt / (p > h.env ? 35 : 240)));
  // The loudest and the softest of the last seconds: quiet music moves as well.
  h.high = max(h.env, h.high + (h.env - h.high) * (1 - exp(-dt / 3500)));
  h.low = min(h.env, h.low + (h.env - h.low) * (1 - exp(-dt / 3500)));
  const span = h.high - h.low;
  h.alive += ((span > FLAT ? 1 : 0) - h.alive) * (1 - exp(-dt / 500));
  h.calm += dt / 1000;
  const calm = 0.42 + 0.14 * sin(h.calm * 0.9);
  const beat = span > FLAT ? (h.env - h.low) / span : calm;
  const goal = calm + (beat - calm) * h.alive;
  h.swell += (goal - h.swell) * (1 - exp(-dt / (goal > h.swell ? 60 : 260)));
  h.kick *= exp(-dt / 260);
  if (span > FLAT && p - was > 0.3 * span) h.kick = max(h.kick, h.alive);
}

/** The same told by beats: the loudness jumps on each and dies away. `since`: ms
 *  since the last one; a foretold beat (`period`) comes 90 ms early (beat.rs).
 *  None for a while: calm. */
export function drum(h: Heard, strength: number, period: number, since: number, dt: number): void {
  const t = since - (period > 0 ? 90 : 0);
  if (t > 2500) h.high = h.low = h.env;
  hear(h, t < 0 || t > 2500 ? 0.1 : 0.1 + 0.55 * strength * exp(-t / 150), dt);
}

export type Look = { /** Its own time, in seconds. */ t: number; /** Played, 0 to 1. */ share: number; swell: number; kick: number; tones: Rgb[] };

/** Room for the sums of one frame, kept between frames. */
export type Sums = { reach: Float32Array; strong: Float32Array; tint: Float32Array };
export const sumsFor = (p: Place): Sums => ({ reach: new Float32Array(2 * p.columns), strong: new Float32Array(2 * p.columns), tint: new Float32Array(3 * p.columns) });

/** One frame, as RGBA bytes. Two curtains, one behind the other. */
export function paint(out: Uint8ClampedArray, p: Place, s: Sums, look: Look, k = 1): void {
  const { t, share, swell, kick, tones } = look;
  const n = p.columns;
  const long = p.length / k;
  // Its front fades over some px; half way through that is exactly where the song is.
  const front = min(FRONT, long * 0.3);
  const head = share * (long + front);
  for (let c = 0; c < n; c++) {
    const x = ((c + 0.5) / n) * long;
    const seen = share <= 0 ? 0 : smooth((head - x) / front) * smooth(x / END) * smooth((long - x) / END);
    const ripple = 0.5 + 0.5 * sin(x * 0.21 - t * 4.1);
    for (let i = 0; i < 2; i++) {
      const [f, v] = i ? [0.83, -0.7] : [1, 1];
      const wave = 0.5 + 0.28 * sin(x * 0.085 * f + t * 0.95 * v + i * 2.6) + 0.22 * sin(x * 0.16 * f - t * 0.62 * v + i * 4.4);
      const stands = (0.3 + 0.75 * wave) * (0.62 + 0.42 * swell) + 0.18 * ripple * kick;
      s.reach[2 * c + i] = max(0.5, p.high * min(1, stands));
      s.strong[2 * c + i] = seen * min(0.62, (0.22 + 0.34 * wave) * (0.85 + 0.25 * swell) + 0.1 * ripple * kick);
    }
    // To and fro between the tones, slowly, along the edge and in time.
    const at = (tones.length - 1) * (0.5 - 0.5 * cos(PI * ((x / long) * 1.15 + t * 0.045 + 0.08 * sin(t * 0.3 + x * 0.03))));
    const a = min(tones.length - 1, Math.floor(at));
    const [from, to] = [tones[a], tones[min(tones.length - 1, a + 1)]];
    for (let j = 0; j < 3; j++) s.tint[3 * c + j] = from[j] + (to[j] - from[j]) * smooth(at - a);
  }
  for (let i = 0; i < p.at.length; i++) {
    const c = p.at[i];
    let clear = 1;
    for (let j = 0; j < 2; j++) {
      const v = p.up[i] / s.reach[2 * c + j];
      // Full above the edge, then softly away to nothing: a cloud, not a line.
      if (v < 1) clear *= 1 - s.strong[2 * c + j] * (1 - v * v) * (1 - v * v) * (0.8 + 0.5 * v);
    }
    out[4 * i] = s.tint[3 * c];
    out[4 * i + 1] = s.tint[3 * c + 1];
    out[4 * i + 2] = s.tint[3 * c + 2];
    out[4 * i + 3] = 255 * (1 - clear);
  }
}

/** The same colour, `by` of a turn further round. */
export function turned([r, g, b]: Rgb, by: number): Rgb {
  // Round the grey axis (YIQ): keeps how light it is.
  const [y, i, q] = [0.299 * r + 0.587 * g + 0.114 * b, 0.596 * r - 0.274 * g - 0.322 * b, 0.211 * r - 0.523 * g + 0.312 * b];
  const [c, s] = [cos(by * 2 * PI), sin(by * 2 * PI)];
  const [i2, q2] = [i * c - q * s, i * s + q * c];
  return [y + 0.956 * i2 + 0.621 * q2, y - 0.272 * i2 - 0.647 * q2, y - 1.106 * i2 + 1.703 * q2].map((v) => min(255, max(0, v))) as Rgb;
}

/** Two or three tones that go together, seen on `on`: the picture's own, drawn
 *  a little towards the first, and neighbours of that one if it has no more. */
export function tonesFor(found: Rgb[], accent: string, on: Rgb): Rgb[] {
  const first = found[0] ?? rgb(accent) ?? [125, 92, 245];
  const own = found.slice(1, 3).map((c) => mix(c, first, 0.3));
  const all = [first, ...own, turned(first, 0.07), turned(first, -0.08)].slice(0, 3);
  return all.map((c) => readable(c, on, 4));
}
export const toneKey = (t: Rgb[]) => t.map(hex).join(",");
export const farApart = (a: Rgb, b: Rgb) => abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2]);
