// The notch's backgrounds: drawings of our own over its black, chosen as one.
// Every colour in them is dark enough for white text by itself, so any mix of
// them is too (scripts/test/notch-pages.test.mjs).
import { contrast, hex, mix, rgb, type Rgb } from "./colour.ts";
import { GROUND, SKY_KINDS, type SkyId } from "./skies.ts";

type MovingSky = Exclude<SkyId, "none">;
/** One of BACKS, or a moving sky (lib/skies.ts). */
export type BackId = "none" | "glass" | "frost" | "fog" | "picture" | "graphite" | "aurora" | "album" | "stars" | "lagoon" | "ember" | "plum" | "moss" | `sky:${MovingSky}`;
/** `ground` first, then the lights on it. */
export const BACKS: { id: BackId; label: string; hint: string; colors: string[] }[] = [
  { id: "none", label: "Black", hint: "The look it comes with.", colors: [] },
  { id: "glass", label: "Soft glass", hint: "Clearer glass with a light from above.", colors: ["#0e0e12", "#3a3c46"] },
  { id: "frost", label: "Frosted", hint: "Nearly nothing: blurred, with a fine bright edge.", colors: ["#0f1015", "#3c414d"] },
  { id: "fog", label: "Matte fog", hint: "Thicker and quiet, with a fine grain.", colors: ["#16181e", "#343944"] },
  { id: "picture", label: "Your picture", hint: "A picture you choose. It stays on this PC.", colors: ["#0e0e12", "#2a2d36"] },
  { id: "graphite", label: "Graphite", hint: "Black that is a little lighter at the top.", colors: ["#0b0c0f", "#2a2d36"] },
  { id: "aurora", label: "Aurora", hint: "Northern lights that drift while you look.", colors: ["#060a14", "#0c5f58", "#3d2f8f", "#124a86"] },
  { id: "album", label: "Album", hint: "The colour of the song's picture while music plays; black without.", colors: [] },
  { id: "stars", label: "Stars", hint: "A clear night.", colors: ["#070a18", "#1b2350", "#2f2a63"] },
  { id: "lagoon", label: "Lagoon", hint: "Deep water, green to blue.", colors: ["#05161c", "#0b4f5c", "#124a7a"] },
  { id: "ember", label: "Ember", hint: "Warm light from below.", colors: ["#140a08", "#7a2f16", "#5e1f2e"] },
  { id: "plum", label: "Plum", hint: "Violet and rose.", colors: ["#120a1c", "#54236e", "#6e2350"] },
  { id: "moss", label: "Moss", hint: "A quiet forest.", colors: ["#08120d", "#1f5138", "#3f4f1c"] },
];

/** The moving skies to choose from, as backgrounds. */
export const SKIES = SKY_KINDS.filter((s) => s.id !== "none").map((s) => ({ id: `sky:${s.id}` as BackId, sky: s.id as MovingSky, label: s.label }));
/** The sky a background is, or null. */
export const skyOf = (id: string): MovingSky | null => SKIES.find((s) => s.id === id)?.sky ?? null;
/** The background a saved name means; one this version does not know is none. */
export const backOf = (id: string): BackId => BACKS.find((b) => b.id === id)?.id ?? SKIES.find((s) => s.id === id)?.id ?? "none";

/** A colour made dark enough for white text, its hue kept. */
export function deepen(c: Rgb, least = 6.5): Rgb {
  for (let t = 0; t < 1; t += 0.04) {
    const v = mix(c, [8, 8, 12], t);
    if (contrast(v, [255, 255, 255]) >= least) return v;
  }
  return [8, 8, 12];
}

/** The colours to draw, or null: nothing to draw. `art`: the song's colour,
 *  only while one plays. */
export function backColors(id: BackId, art: string | null): Rgb[] | null {
  if (id === "album") {
    const c = art && rgb(art);
    if (!c) return null;
    const deep = deepen(c);
    return [mix([10, 10, 14], deep, 0.22), deep, mix(deep, [18, 20, 38], 0.45)];
  }
  const sky = skyOf(id);
  if (sky) return [rgb(GROUND[sky][1])!, rgb(GROUND[sky][0])!, rgb(GROUND[sky][0])!];
  const b = BACKS.find((x) => x.id === id);
  return b?.colors.length ? b.colors.map((x) => rgb(x)!) : null;
}

/** The colour under the text, for choosing its own. */
export const backGround = (c: Rgb[]): Rgb => mix(c[0], c[1], 0.35);

const light = (at: string, c: Rgb, size: string) => `radial-gradient(${size} at ${at}, ${hex(c)}, transparent)`;
/** Still layers, on top first, then the ground. "aurora" moves its own lights. */
export function backPaint(id: BackId, c: Rgb[]): string {
  const [g, a, b = c[1]] = c;
  const base = hex(g);
  switch (id) {
    case "glass":
      return `linear-gradient(180deg, rgba(255,255,255,.13), rgba(255,255,255,.03) 34%, transparent 62%, rgba(255,255,255,.05))`;
    case "frost":
      return `linear-gradient(180deg, rgba(255,255,255,.2), rgba(255,255,255,.05) 22%, transparent 55%, rgba(255,255,255,.08))`;
    case "fog":
      return `linear-gradient(180deg, rgba(255,255,255,.09), rgba(255,255,255,.03) 60%, rgba(255,255,255,.06))`;
    case "graphite":
      return `linear-gradient(180deg, ${hex(a)}, ${base} 78%)`;
    case "aurora":
      return base;
    case "stars":
      return `${light("78% 0%", b, "70% 90%")}, linear-gradient(180deg, ${base}, ${hex(a)})`;
    case "ember":
      return `${light("22% 108%", a, "62% 86%")}, ${light("84% 112%", b, "58% 80%")}, ${base}`;
    default:
      return `${light("6% 0%", a, "68% 105%")}, ${light("100% 100%", b, "72% 110%")}, ${base}`;
  }
}

/** A soft light of its own for a page, in the corner farthest from its text. */
export const PAGE_LIGHT: Partial<Record<string, string>> = {
  weather: "#3f8fe0", calendar: "#e0584f", notes: "#d9a531", clipboard: "#5b8def", shelf: "#5b8def", timers: "#e98b2f",
  system: "#2fae7f", screentime: "#8a6bf0", launch: "#c25bd6", tools: "#7f8aa3", desktops: "#3fa6c4", alerts: "#e0586f", controls: "#5c74e8", agents: "#4fb39a",
};
