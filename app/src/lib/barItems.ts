// The signs of the top bar: their names, for Settings and for the bar itself
// while it is being arranged. Which are there and in what order: settings.ts
// (`topbar.items`); those at the left in the Window Bar: `topbar.window.left`.
import type { IconName } from "./iconShapes";
import type { Settings, StatusItem } from "./settings";

export const BAR_ITEMS: { id: StatusItem; label: string; name: string; icon: IconName; /** Only in the Window Bar. */ own?: boolean }[] = [
  { id: "privacy", label: "Privacy indicator (an app is using the microphone, camera or location)", name: "Privacy indicator", icon: "mic" },
  { id: "tray", label: "Hidden icons (tray)", name: "Hidden icons", icon: "down" },
  { id: "notifications", label: "Notifications", name: "Notifications", icon: "alerts" },
  { id: "controls", label: "Controls (captions, voice typing, screenshot, media and more)", name: "Controls", icon: "tiles" },
  { id: "bluetooth", label: "Bluetooth", name: "Bluetooth", icon: "bluetooth" },
  { id: "volume", label: "Volume", name: "Volume", icon: "volume" },
  { id: "wifi", label: "Network", name: "Network", icon: "wifi" },
  { id: "battery", label: "Battery", name: "Battery", icon: "battery" },
  { id: "controlCenter", label: "Control Center", name: "Control Center", icon: "controls" },
  { id: "search", label: "Search (the launcher)", name: "Search", icon: "search", own: true },
  { id: "language", label: "Input language, when you use more than one", name: "Input language", icon: "globe", own: true },
  { id: "clock", label: "Clock", name: "Date and time", icon: "clock" },
];
const OWN = new Set(BAR_ITEMS.filter((x) => x.own).map((x) => x.id));

export const windowBar = (s: Pick<Settings, "topbar">) => s.topbar.look === "window";
/** The signs this look of the bar can show, in order. The Window Bar has its
 *  own two in front of the others until someone arranges it. */
export function barItems(b: Settings["topbar"]): StatusItem[] {
  if (b.look !== "window") return b.items.filter((i) => !OWN.has(i));
  return b.window.items ?? ["search", "battery", ...b.items.filter((i) => i !== "battery" && !OWN.has(i))].flatMap((i): StatusItem[] => (i === "tray" ? ["tray", "language"] : [i as StatusItem]));
}

/** `id` taken out of a row and put at place `to` of what is left. */
export function put<T>(row: T[], id: T, to: number): T[] {
  const rest = row.filter((x) => x !== id);
  return [...rest.slice(0, to), id, ...rest.slice(to)];
}
/** What someone chose first, then the others as they come. */
export const inOrder = (all: string[], first: string[]): string[] => [...first.filter((k) => all.includes(k)), ...all.filter((k) => !first.includes(k))];

/** How the tabs of `n` open apps fit into `room` px: all with a name, only the
 *  one in front, or the first ones and a sign for the others. */
export function tabRoom(n: number, room: number): { names: "all" | "front"; shown: number; width: number } {
  const [sign, more] = [34, 34];
  if (n * 118 <= room) return { names: "all", shown: n, width: Math.min(168, Math.floor(room / Math.max(1, n))) };
  if (n * sign + 110 <= room) return { names: "front", shown: n, width: Math.min(168, room - (n - 1) * sign) };
  return { names: "front", shown: Math.max(0, Math.min(n, Math.floor((room - 110 - more) / sign))), width: 144 };
}
