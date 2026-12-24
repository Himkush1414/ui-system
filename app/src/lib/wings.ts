// The two pills beside the notch: what can be on them, where they stand, and
// when they are there. Pure, for scripts/test/wings.test.mjs.
import type { IconName } from "./iconShapes";

export type WingSign = "mic" | "sound" | "battery" | "network" | "bluetooth" | "media" | "clock" | "controls";
export const SIGNS: { id: WingSign; label: string; icon: IconName; hint: string }[] = [
  { id: "mic", label: "Microphone", icon: "mic", hint: "Click mutes it for every app" },
  { id: "sound", label: "Sound", icon: "volume", hint: "Click opens the panel, the wheel turns it" },
  { id: "battery", label: "Battery", icon: "bolt", hint: "On laptops only" },
  { id: "network", label: "Network", icon: "network", hint: "Click opens the panel" },
  { id: "bluetooth", label: "Bluetooth", icon: "bluetooth", hint: "Click opens the panel" },
  { id: "media", label: "Song", icon: "music", hint: "Click plays and pauses" },
  { id: "clock", label: "Time", icon: "clock", hint: "Click opens notifications and the calendar" },
  { id: "controls", label: "Controls", icon: "controls", hint: "Click opens the controls" },
];
export type Wings = { show: "auto" | "always" | "hide"; left: string[]; right: string[]; size: number; gap: number };
/** What one pill may hold. */
export const MOST = 5;

/** Known signs, each once on either side (the left one counts), and not more
 *  than there is room for. */
export function sides(w: Pick<Wings, "left" | "right">): [WingSign[], WingSign[]] {
  const known = (l: string[]) => [...new Set(l)].filter((x): x is WingSign => SIGNS.some((s) => s.id === x));
  const left = known(w.left).slice(0, MOST);
  return [left, known(w.right).filter((x) => !left.includes(x)).slice(0, MOST)];
}
/** Put a sign on a side, or take it away (null). */
export function put(w: Pick<Wings, "left" | "right">, id: WingSign, side: "left" | "right" | null): { left: string[]; right: string[] } {
  const [left, right] = sides(w).map((l) => l.filter((x) => x !== id));
  if (side === "left" && left.length < MOST) left.push(id);
  if (side === "right" && right.length < MOST) right.push(id);
  return { left, right };
}

/** What the notch's page tells (views/Notch.tsx): where it is on its monitor. */
export type NotchNow = { monitor: number; state: string; cx: number; w: number; y: number; h: number };
export type Pill = { x: number; y: number; w: number; h: number };
/** Closed, it is this high at least when nothing is known about a notch. */
const ALONE = { w: 0, y: 6, h: 26 };

/** The two pills (CSS px on the monitor), on whole pixels. A pill with nothing
 *  on it, or without room, is not there. */
export function pills(at: NotchNow | null, widths: [number, number], w: Pick<Wings, "size" | "gap">, mon: { width: number; scale: number }): [Pill | null, Pill | null] {
  const px = (v: number) => Math.round(v * mon.scale) / mon.scale;
  const n = at ?? { ...ALONE, cx: mon.width / 2 };
  const h = px(26 * w.size);
  const y = px(Math.max(4, n.y + (Math.min(n.h, 44) - h) / 2));
  // Alone they meet in the middle, a gap between them.
  const half = n.w / 2 + (at ? w.gap : w.gap / 2);
  const [left, right] = widths;
  const l = { x: px(n.cx - half - left), y, w: px(left), h };
  const r = { x: px(n.cx + half), y, w: px(right), h };
  return [left > 0 && l.x >= 4 ? l : null, right > 0 && r.x + r.w <= mon.width - 4 ? r : null];
}

export type WingFacts = { show: Wings["show"]; notch: NotchNow | null; /** There is a notch at all. */ has: boolean; covered: boolean; fullscreen: boolean; called: boolean };
/** Are they there now? Never over the open notch, nor over a full-screen app. */
export function there(f: WingFacts): boolean {
  if (f.fullscreen || f.notch?.state === "open") return false;
  if (f.called || f.show === "always") return true;
  if (f.show === "hide") return false;
  // With the notch; without one, away from windows like the dock.
  return f.has ? !!f.notch && f.notch.state !== "hidden" : !f.covered;
}
