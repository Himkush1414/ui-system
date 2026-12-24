// Which part of a picture lies behind the notch. One frame, in the shape of the
// open notch; the closed notch shows the middle strip of that frame, over its
// whole width, so it is a small view of the same place. Pure sums.

/** `x`, `y`: the middle of the frame, 0 to 1 of the picture; `zoom`: 1 is the
 *  largest frame that fits. */
export type Crop = { x: number; y: number; zoom: number };
export const ZOOM = [1, 6] as const;
const between = (v: number, a: number, b: number) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : a);

/** The frame in the picture's pixels, always inside it. `ratio`: width by height. */
export function frameOf(c: Crop, w: number, h: number, ratio: number): { x: number; y: number; w: number; h: number } {
  const zoom = between(c.zoom, ...ZOOM);
  const fw = Math.min(w, h * ratio) / zoom;
  const fh = fw / ratio;
  return { x: between(c.x * w - fw / 2, 0, w - fw), y: between(c.y * h - fh / 2, 0, h - fh), w: fw, h: fh };
}
/** The strip of the frame a shape of another ratio shows: as wide, or as high, as the frame. */
export function stripOf(f: { x: number; y: number; w: number; h: number }, ratio: number) {
  const w = Math.min(f.w, f.h * ratio);
  const h = w / ratio;
  return { x: f.x + (f.w - w) / 2, y: f.y + (f.h - h) / 2, w, h };
}
/** After a move or a zoom: kept so that the frame stays in the picture. */
export function settle(c: Crop, w: number, h: number, ratio: number): Crop {
  const zoom = between(c.zoom, ...ZOOM);
  const f = frameOf({ ...c, zoom }, w, h, ratio);
  return { x: +((f.x + f.w / 2) / w).toFixed(4), y: +((f.y + f.h / 2) / h).toFixed(4), zoom: +zoom.toFixed(3) };
}

/** Calms a picture so that text reads anywhere on it, in place (RGBA). Only
 *  what is too bright gives way, softly, and keeps its hue: a sunset stays one.
 *  Under dark text it is the dark places that are lifted. */
export function calm(px: Uint8ClampedArray, light: boolean) {
  // White reads (4.5:1) on a luminance up to 0.183; black from 0.175 on.
  const [cap, knee] = [0.178, 0.07];
  const inv = 1 / 2.4;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const [r, g, b] = [LIN[px[i]], LIN[px[i + 1]], LIN[px[i + 2]]];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (light) {
      const least = 0.3;
      if (l >= least) continue;
      // Towards white as far as it must, the darkest the most.
      const t = (least + (l / least) * 0.02 - l) / (1 - l);
      [px[i], px[i + 1], px[i + 2]] = [r, g, b].map((v) => 255 * srgb(v + (1 - v) * t, inv));
    } else if (l > knee) {
      const to = knee + (cap - knee) * (1 - Math.exp(-(l - knee) / (cap - knee)));
      const k = to / l;
      px[i] = 255 * srgb(r * k, inv);
      px[i + 1] = 255 * srgb(g * k, inv);
      px[i + 2] = 255 * srgb(b * k, inv);
    }
  }
}
const srgb = (v: number, inv: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** inv - 0.055);
const LIN = Float64Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
