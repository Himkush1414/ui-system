// What a press on a sideways list means, and how the list glides on after it.
// Pure (scripts/test/strip.test.mjs); the pointer events are in notch/ui.tsx.

/** Moved less than this (px): still a click. */
export const SLOP = 6;
/** Held this long (ms) without moving: the item itself is picked up. */
export const HOLD_MS = 320;

export type Intent = "wait" | "scroll" | "item";

/** `dx`, `dy`: how far from the press; `held`: ms since it, up to the first
 *  move past the slop. `scrolls`: the list has more than fits; `items`: what
 *  is pressed can be dragged out. */
export function intent(p: { dx: number; dy: number; held: number; scrolls: boolean; items: boolean }): Intent {
  if (Math.hypot(p.dx, p.dy) < SLOP) return "wait";
  if (!p.items) return p.scrolls ? "scroll" : "wait";
  // Held first, pulled up or down out of the list, or nothing to scroll.
  if (p.held >= HOLD_MS || !p.scrolls || Math.abs(p.dy) > Math.abs(p.dx) * 1.2) return "item";
  return "scroll";
}

/** Speed (px/ms) at the end of a drag, from the last 90 ms of it: a pause
 *  before letting go means stop. */
export function letGo(track: { x: number; t: number }[], now: number): number {
  const near = track.filter((p) => now - p.t <= 90);
  if (near.length < 2) return 0;
  const [a, b] = [near[0], near[near.length - 1]];
  const v = (b.x - a.x) / Math.max(8, b.t - a.t);
  return Math.abs(v) < 0.08 ? 0 : Math.max(-3.2, Math.min(3.2, v));
}

const TAU = 210;
/** The glide after it: how far it went in `dt` ms, and the speed left. */
export function glide(v: number, dt: number): { dx: number; v: number } {
  const k = Math.exp(-dt / TAU);
  const left = v * k;
  return { dx: v * TAU * (1 - k), v: Math.abs(left) < 0.02 ? 0 : left };
}

/** How far a wheel event moves the list: sideways as it is, up and down (and
 *  Shift with it) along the list. Lines and pages count as pixels too. */
export function wheelBy(e: { deltaX: number; deltaY: number; deltaMode: number }, page: number): number {
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  return d * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? page : 1);
}
