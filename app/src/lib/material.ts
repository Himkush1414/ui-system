// The see-through materials of the notch. What lies behind them is not known
// (the screen is never looked at), so text is made to read over the worst there
// can be: pure white under white text, pure black under black. Open, the glass
// itself becomes thick enough; closed, it stays clear and the letters get a soft
// rim of their own. Pure sums (scripts/test/material.test.mjs).
import { contrast, mix, rgb, type Rgb } from "./colour.ts";
import type { BackId } from "./backgrounds.ts";

export type GlassId = "frost" | "fog";
export const glassOf = (back: string): GlassId | null => (back === "frost" || back === "fog" ? back : null);
/** Tints to choose from; any other colour works too. "" is the glass itself. */
export const TINTS: { id: string; label: string }[] = [
  { id: "", label: "None" }, { id: "#4a86f0", label: "Sky" }, { id: "#22b8b0", label: "Lagoon" }, { id: "#4fae5c", label: "Leaf" },
  { id: "#e0a13a", label: "Amber" }, { id: "#e0607e", label: "Rose" }, { id: "#8a63e8", label: "Violet" }, { id: "#8f97a8", label: "Smoke" },
];
export const LEAST = 4.5;
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** The smallest amount of `over` on `under` that `ink` reads on. */
export function amount(under: Rgb, over: Rgb, ink: Rgb, least = LEAST): number {
  if (contrast(under, ink) >= least) return 0;
  if (contrast(over, ink) < least) return 1;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const m = (lo + hi) / 2;
    if (contrast(mix(under, over, m), ink) >= least) hi = m;
    else lo = m;
  }
  return Math.min(1, Math.ceil(hi * 100) / 100);
}

/** The colour of the glass itself. */
export function groundOf(hue: string, light: boolean): Rgb {
  const base: Rgb = light ? [248, 249, 252] : [15, 16, 21];
  const c = rgb(hue);
  if (!c) return base;
  const ink = light ? BLACK : WHITE;
  // As much of the colour as leaves room for text on it.
  for (let t = light ? 0.5 : 0.62; t > 0; t -= 0.04) {
    const v = mix(base, c, t);
    if (contrast(v, ink) >= 7) return v;
  }
  return base;
}

export type Material = {
  tint: Rgb;
  alpha: number;
  blur: number;
  /** How strong its edge is. */
  edge: number;
  /** How dark (light) the rim around the closed notch's letters is; 0: none needed. */
  halo: number;
  grain: number;
  /** What colours of their own (the date, the highlights) are made to read on:
   *  closed, the worst there can be; open, half way there, as they lie on tiles. */
  under: Rgb;
};
/** `haze` 0 to 1: how foggy someone wants it. */
export function materialOf(id: GlassId, { open, light, hue, haze }: { open: boolean; light: boolean; hue: string; haze: number }): Material {
  const h = Math.min(1, Math.max(0, haze));
  const [ink, worst] = light ? [BLACK, BLACK] : [WHITE, WHITE];
  const tint = groundOf(hue, light);
  // A tint is seen from a third on; clear glass is nearly nothing.
  const base = id === "frost" ? (hue ? 0.24 : 0.08) + 0.5 * h : 0.34 + 0.44 * h;
  const need = amount(worst, tint, ink);
  const alpha = +(open ? Math.max(base, need) : base).toFixed(3);
  const thin = mix(worst, tint, alpha);
  const halo = open ? 0 : amount(thin, light ? WHITE : BLACK, ink);
  return {
    tint,
    alpha,
    blur: id === "frost" ? 26 : 44,
    edge: id === "frost" ? 0.4 : 0.24,
    halo,
    grain: id === "fog" ? 0.07 : 0,
    under: open ? mix(thin, tint, 0.5) : mix(thin, light ? WHITE : BLACK, halo),
  };
}
export const isGlass = (back: BackId | string) => back === "glass" || !!glassOf(back);
