// Small things drawn on the real pixels of the screen. A face 15.6 px wide with
// its eyes at 4.3 and 10.7 has one sharp eye and one soft one; so sizes are a
// whole number of pixels here, and what stands left and right mirrors exactly.
// `px`: how many screen pixels one unit is (the scaling times any zoom). Pure.

/** The nearest size on whole pixels, at least one of them. */
export const whole = (v: number, px: number, least = 1) => Math.max(least, Math.round(v * px)) / px;
/** The same, and odd or even as `like` is: centred in it, it lies on whole pixels too. */
export function within(v: number, like: number, px: number): number {
  const [n, of] = [Math.max(1, Math.round(v * px)), Math.round(like * px)];
  return ((n - of) % 2 ? n + (v * px > n || n < 2 ? 1 : -1) : n) / px;
}

/** A drawing `w` x `h` units with its middle at `mid`, shown about `high` CSS px high. */
export type Grid = {
  /** The size of its svg, CSS px: whole pixels both ways. */
  width: number;
  height: number;
  /** Pixels per unit. */
  u: number;
  /** A length, at least `least` pixels. */
  len: (v: number, least?: number) => number;
  /** A place from above. */
  y: (v: number) => number;
  /** Where something `wide` begins whose middle is `half` from the drawing's, on side `s`. */
  side: (s: number, half: number, wide: number) => number;
};
export function gridOf({ w, h, mid, top = 0 }: { w: number; h: number; mid: number; top?: number }, high: number, px: number): Grid {
  const wide = Math.max(1, Math.round((high * px * w) / h));
  const u = wide / w;
  return { width: wide / px, /* Never less than it needs, or the browser makes the whole drawing a little smaller. */ height: Math.ceil(h * u - 1e-6) / px, ...linesOf(u, wide, mid, top) };
}
function linesOf(u: number, wide: number, mid: number, top: number) {
  const len = (v: number, least = 1) => Math.max(least, Math.round(v * u)) / u;
  return {
    u,
    len,
    y: (v: number) => Math.round((v - top) * u) / u + top,
    side: (s: number, half: number, w: number) => {
      const across = Math.round(w * u);
      const left = Math.round(wide / 2 - half * u - across / 2);
      return mid + ((s < 0 ? left : wide - left - across) - wide / 2) / u;
    },
  };
}
