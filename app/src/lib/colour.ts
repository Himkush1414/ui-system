// Colours someone picks, and the text that stays readable on them. Pure.
export type Rgb = [number, number, number];

export function rgb(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}
export const hex = (c: Rgb) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb;

export function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** White text on it, or black: whichever reads better. */
export const wantsWhite = (c: Rgb) => contrast(c, [255, 255, 255]) >= contrast(c, [0, 0, 0]);

/** The same colour, moved towards white (or black) until it reads on `on`. */
export function readable(c: Rgb, on: Rgb, least = 4.5): Rgb {
  const to: Rgb = wantsWhite(on) ? [255, 255, 255] : [0, 0, 0];
  for (let t = 0; t <= 1; t += 0.05) {
    const v = mix(c, to, t);
    if (contrast(v, on) >= least) return v;
  }
  return to;
}

/** The liveliest colour of a small picture (RGBA bytes): greys, near-black
 *  and near-white count little. Null when it has none. */
export function lively(px: ArrayLike<number>): Rgb | null {
  const bins = new Map<number, [number, number, number, number]>();
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
    // How far from grey, as seen: a large dark patch does not win over a
    // smaller bright one.
    const chroma = (hi - lo) / 255;
    const weight = chroma * chroma * (hi / 255) ** 2;
    if (weight < 0.02) continue;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    bins.set(key, [bin[0] + r * weight, bin[1] + g * weight, bin[2] + b * weight, bin[3] + weight]);
  }
  let best: [number, number, number, number] | null = null;
  for (const b of bins.values()) if (!best || b[3] > best[3]) best = b;
  return best && best[3] > 1 ? [best[0] / best[3], best[1] / best[3], best[2] / best[3]] : null;
}

/** Ready-made gradients for the notch. */
export const GRADIENTS: { id: string; label: string; from: string; to: string }[] = [
  { id: "violet", label: "Violet", from: "#3b1f9e", to: "#a02f8f" },
  { id: "ocean", label: "Ocean", from: "#0b2a5b", to: "#0f7f8f" },
  { id: "dusk", label: "Dusk", from: "#40205f", to: "#b2472f" },
  { id: "forest", label: "Forest", from: "#0c3b34", to: "#3f7a2c" },
  { id: "rose", label: "Rose", from: "#6d1b45", to: "#c2466b" },
  { id: "night", label: "Night", from: "#0c0e1c", to: "#2b2f58" },
];
