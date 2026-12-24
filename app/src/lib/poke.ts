// What the eyes notice of the mouse: where it is, and clicks on the notch. They
// only look on: the click itself goes its own way, at once, whatever they do.
export type Spot = [x: number, y: number];
export type Poked = { /** Counts the clicks. */ id: number; at: Spot; /** Too many, too fast. */ dizzy: boolean; /** Dizzy until then (performance.now()), also in a notch that opens meanwhile. */ until: number };

const MANY = 6;
const WITHIN = 2200;
/** How long they are dizzy, and how close two reactions may come. */
export const DIZZY_MS = 3400;
export const REST_MS = 160;

/** Counts clicks: `now` in ms. Dizzy with the sixth in 2.2 s, then it counts anew. */
export function counter() {
  let times: number[] = [];
  let last = -Infinity;
  let until = -Infinity;
  return (now: number): { react: boolean; dizzy: boolean } => {
    if (now < until) return { react: false, dizzy: false };
    times = [...times.filter((t) => now - t < WITHIN), now];
    if (times.length >= MANY) {
      times = [];
      until = now + DIZZY_MS;
      return { react: true, dizzy: true };
    }
    const react = now - last >= REST_MS;
    if (react) last = now;
    return { react, dizzy: false };
  };
}

/** From the middle of the eyes towards a spot: -1 to 1 each way, in steps. */
export function toward([x, y]: Spot, box: { x: number; y: number; w: number; h: number }): Spot {
  const reach = Math.max(60, box.w * 1.6);
  const step = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 5) / 5 || 0;
  return [step((x - box.x - box.w / 2) / reach), step((y - box.y - box.h / 2) / (reach * 0.6))];
}

let poked: Poked | null = null;
let point: Spot | null = null;
const all = new Set<() => void>();
const count = counter();
const tell = () => all.forEach((f) => f());
export const listen = (f: () => void) => (all.add(f), () => void all.delete(f));
export const lastPoke = () => poked;
export const lastPoint = () => point;

/** A click on the notch. */
export function poke(at: Spot, now = performance.now()) {
  const { react, dizzy } = count(now);
  if (!react) return;
  poked = { id: (poked?.id ?? 0) + 1, at, dizzy, until: dizzy ? now + DIZZY_MS : 0 };
  tell();
}
let told = -Infinity;
/** The mouse is there (null: gone). At most eight times a second. */
export function pointAt(at: Spot | null, now = performance.now()) {
  if (at ? now - told < 120 : !point) return;
  told = at ? now : -Infinity;
  point = at;
  tell();
}

/** A spiral around (0, 0), `r` wide, as a path. */
export function spiral(r: number, turns = 1.7): string {
  const n = Math.round(turns * 10);
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / 10) * 2 * Math.PI;
    const d = (r * i) / n;
    return `${i ? "L" : "M"}${(d * Math.cos(a)).toFixed(2)} ${(d * Math.sin(a)).toFixed(2)}`;
  }).join("");
}
