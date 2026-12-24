// Every battery there is to show: this PC's own (if it has one) and those of
// connected devices. Pure: tested in Node.
import type { IconName } from "./iconShapes";
import type { PowerState, Wireless } from "./ipc";

export type Cell = { id: string; name: string; icon: IconName; percent: number | null; charging: boolean; /** Plugged in, or full of power: green. */ good: boolean; low: boolean };
const ICONS: Record<Wireless["kind"], IconName> = { headphones: "headphones", speaker: "volume", mouse: "mouse", keyboard: "keyboard", gamepad: "gamepad", phone: "phone", other: "bluetooth" };

export function cellsOf(power: PowerState | null, wireless: Wireless[]): Cell[] {
  const own: Cell[] = power?.hasBattery && power.percent !== null
    ? [{ id: "pc", name: "This PC", icon: "laptop", percent: power.percent, charging: power.charging, good: power.charging || power.pluggedIn, low: power.percent <= 20 && !power.charging && !power.pluggedIn }]
    : [];
  return [...own, ...wireless.map((w): Cell => ({ id: w.id, name: w.name, icon: ICONS[w.kind] ?? "bluetooth", percent: w.percent, charging: false, good: false, low: w.percent !== null && w.percent <= 20 }))];
}
export const saysOf = (c: Cell): string => `${c.name}${c.percent === null ? ", connected" : `, ${c.percent} %`}${c.charging ? ", charging" : c.low ? ", low" : ""}`;

/** Those on show, and for a moment those that just left (`gone`), at the place
 *  they had: a ring that goes can fade where it was. */
export type Shown = Cell & { gone: boolean };
export function shownNow(before: Shown[], now: Cell[]): Shown[] {
  const out: Shown[] = now.map((c) => ({ ...c, gone: false }));
  before.forEach((c, i) => {
    if (now.some((x) => x.id === c.id)) return;
    out.splice(Math.min(i, out.length), 0, { ...c, gone: true });
  });
  return out;
}
/** What to say in the notch: which devices came, which left. The first look
 *  says nothing (they were there before). */
export function news(before: Wireless[] | null, now: Wireless[]): { came: Wireless[]; left: Wireless[] } {
  if (!before) return { came: [], left: [] };
  return { came: now.filter((w) => !before.some((x) => x.id === w.id)), left: before.filter((w) => !now.some((x) => x.id === w.id)) };
}
