// What the closed notch does while nobody touches it: the time is gone for a
// moment, or the date, or the time is small and to one side, and the eyes have
// the room. Pure sums; views/notch/Closed.tsx draws it and undoes it at once
// when the cursor comes.

export type Activity = "off" | "calm" | "normal" | "lively";
export const ACTIVITIES: [Activity, string][] = [["off", "Off"], ["calm", "Calm"], ["normal", "Normal"], ["lively", "Lively"]];
/** "eyes": the time, the date and all else are away; only the eyes, in the middle. */
export type IdleScene = "" | "time" | "date" | "left" | "right" | "eyes";

/** Seconds of rest between two, from and to. */
const REST: Record<Exclude<Activity, "off">, [number, number]> = { calm: [120, 260], normal: [45, 110], lively: [14, 36] };

export type Has = { eyes: boolean; date: boolean; /** The time can move to a side (not on Bead). */ sides: boolean; /** Nothing but "eyes" can be done here (Bead, the Full Notch). */ only?: boolean };

/** What there is to choose from: the notch is never left empty. */
export function choices({ eyes, date, sides, only }: Has): IdleScene[] {
  if (only) return eyes ? ["eyes"] : [];
  return [...(eyes ? (["eyes"] as const) : []), ...(date ? (["time"] as const) : []), ...(date ? (["date"] as const) : []), ...(sides && eyes ? (["left", "right"] as const) : [])];
}

/** The next scene: how long until it, what, and for how long (ms). */
export function next(level: Activity, has: Has, last: IdleScene, lot = Math.random): { wait: number; scene: IdleScene; ms: number } | null {
  if (level === "off") return null;
  const all = choices(has);
  if (!all.length) return null;
  const fresh = all.filter((s) => s !== last);
  const from = fresh.length ? fresh : all;
  const scene = from[Math.min(from.length - 1, Math.floor(lot() * from.length))];
  const [a, b] = REST[level];
  // Two to three seconds, now and then five to ten; only the eyes: three to ten.
  const long = lot() < 0.3;
  const ms = scene === "eyes" ? 3000 + 7000 * lot() : long ? 5000 + 5000 * lot() : 2000 + 1000 * lot();
  return { wait: Math.round((a + (b - a) * lot()) * 1000), scene, ms: Math.round(ms) };
}

/** A mark of the closed notch: where it is and how wide, in the row's px. */
export type Box = { id: "eyes" | "time" | "date" | "bars"; x: number; w: number };
export type Move = { dx: number; scale: number; shown: boolean };
const SMALL = 0.7;
const LARGE = 1.18;

/** Where each mark goes in a scene. Only moves and sizes that need no new
 *  layout: the row keeps its width, so the notch does too. */
export function lay(scene: IdleScene, boxes: Box[], width: number, gap: number, big = LARGE): Record<string, Move> {
  const out: Record<string, Move> = {};
  const put = (b: Box, left: number, scale: number) => (out[b.id] = { dx: left + (b.w * scale) / 2 - (b.x + b.w / 2), scale, shown: true });
  for (const b of boxes) out[b.id] = { dx: 0, scale: 1, shown: true };
  if (!scene) return out;
  const eyes = boxes.find((b) => b.id === "eyes");
  const time = boxes.find((b) => b.id === "time");
  if (scene === "eyes" && eyes) {
    for (const b of boxes) if (b !== eyes) out[b.id].shown = false;
    put(eyes, (width - eyes.w * big) / 2, big);
    return out;
  }
  if ((scene === "left" || scene === "right") && eyes && time) {
    for (const b of boxes) if (b.id === "date") out[b.id].shown = false;
    const small = time.w * SMALL;
    put(time, scene === "left" ? 0 : width - small, SMALL);
    // The eyes have the middle of what is left.
    const [from, to] = scene === "left" ? [small + gap, width] : [0, width - small - gap];
    const scale = Math.max(1, Math.min(LARGE, (to - from) / eyes.w));
    put(eyes, (from + to - eyes.w * scale) / 2, scale);
    return out;
  }
  // One is away: the rest closes up around the middle.
  const rest = boxes.filter((b) => b.id !== scene);
  for (const b of boxes) if (b.id === scene) out[b.id].shown = false;
  const size = (b: Box) => (b.id === "eyes" ? LARGE : 1);
  let left = (width - rest.reduce((s, b) => s + b.w * size(b), 0) - gap * Math.max(0, rest.length - 1)) / 2;
  for (const b of [...rest].sort((a, z) => a.x - z.x)) {
    put(b, left, size(b));
    left += b.w * size(b) + gap;
  }
  return out;
}
