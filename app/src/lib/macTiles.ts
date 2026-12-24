// The tiles on the Home of the cut-out notch: which there are, how wide each is
// (of CELLS), and what fits. Pure, for scripts/test/mac.test.mjs.
import { TILES, type NotchTile } from "./notch.ts";
import type { IconName } from "./iconShapes";

/** The row is this many cells wide. */
export const CELLS = 29;
export type MacTile = "music" | "weather" | "calendar" | "timer" | "notes" | "system" | "volume" | "clock" | "eyes" | "quick" | `page:${NotchTile}`;
export type TileKind = "media" | "time" | "system" | "files" | "info";
export const KINDS: { id: "all" | TileKind; label: string }[] = [
  { id: "all", label: "All" }, { id: "media", label: "Media" }, { id: "time", label: "Time" }, { id: "info", label: "Info" }, { id: "files", label: "Files" }, { id: "system", label: "System" },
];
export type TileInfo = { id: MacTile; label: string; hint: string; icon: IconName; cells: number; color: string; kind: TileKind };

const OWN: TileInfo[] = [
  { id: "music", label: "Music", hint: "What plays now", icon: "music", cells: 9, color: "#f2a13c", kind: "media" },
  { id: "weather", label: "Weather", hint: "Now, at home", icon: "weather", cells: 5, color: "#79c4e8", kind: "info" },
  { id: "calendar", label: "Date", hint: "And reminders", icon: "calendar", cells: 7, color: "#4f8df0", kind: "time" },
  { id: "timer", label: "Focus", hint: "25 minutes", icon: "timer", cells: 5, color: "#f0803c", kind: "time" },
  { id: "notes", label: "Note", hint: "Your newest note", icon: "notes", cells: 6, color: "#e8c04a", kind: "files" },
  { id: "system", label: "System", hint: "How busy it is", icon: "system", cells: 6, color: "#47c98a", kind: "system" },
  { id: "volume", label: "Volume", hint: "How loud it is", icon: "volume", cells: 6, color: "#b08cf0", kind: "media" },
  { id: "clock", label: "Clock", hint: "With hands", icon: "clock", cells: 5, color: "#e8e8ee", kind: "time" },
  { id: "eyes", label: "Eyes", hint: "Good company", icon: "smile", cells: 5, color: "#f08cc0", kind: "info" },
  { id: "quick", label: "Buttons", hint: "Quick actions", icon: "bolt", cells: 6, color: "#f07a6a", kind: "system" },
];
/** Pages that have no tile of their own above: a sign that opens them. */
const SIGNS: [NotchTile, string, string, TileKind, string][] = [
  ["shelf", "Shelf", "#9b7bf0", "files", "Files at hand"], ["clipboard", "Clipboard", "#5b8def", "files", "What you copied"], ["search", "Search", "#7fa8ff", "info", "Apps and files"], ["launch", "Launch", "#d46be0", "files", "Apps you like"],
  ["tools", "Tools", "#9aa4ba", "system", "Small helpers"], ["controls", "Controls", "#6d86f0", "system", "Sound, light, Wi-Fi"], ["alerts", "Messages", "#ef6480", "info", "News of your apps"], ["desktops", "Desktops", "#4fb5d4", "system", "Switch them"], ["screentime", "Usage", "#a68bf5", "time", "Time in each app"], ["agents", "Agents", "#4fb39a", "info", "Projects at work"],
];
export const MAC_TILES: TileInfo[] = [
  ...OWN,
  ...SIGNS.filter(([id]) => TILES.some((t) => t.id === id)).map(([id, label, color, kind, hint]): TileInfo => ({ id: `page:${id}`, label, hint, icon: TILES.find((t) => t.id === id)!.icon, cells: 4, color, kind })),
];
export const infoOf = (id: string): TileInfo | undefined => MAC_TILES.find((t) => t.id === id);

export type Board = { name: string; tiles: string[] };
export const BOARDS: Board[] = [
  { name: "Daily", tiles: ["music", "weather", "calendar", "page:shelf", "page:search"] },
  { name: "Work", tiles: ["timer", "system", "notes", "page:clipboard", "page:launch", "page:tools"] },
];
export const usedBy = (tiles: string[]) => tiles.reduce((sum, id) => sum + (infoOf(id)?.cells ?? 0), 0);

/** The tiles that are really there: known ones, each once, as many as fit. */
export function fitting(tiles: string[]): TileInfo[] {
  const out: TileInfo[] = [];
  let used = 0;
  for (const id of tiles) {
    const t = infoOf(id);
    if (!t || out.includes(t) || used + t.cells > CELLS) continue;
    out.push(t);
    used += t.cells;
  }
  return out;
}
/** Where each begins, in cells; room left over goes between them. */
export function places(tiles: TileInfo[]): number[] {
  const used = tiles.reduce((s, t) => s + t.cells, 0);
  const gap = tiles.length > 1 ? Math.min(1.4, (CELLS - used) / (tiles.length - 1)) : 0;
  let at = 0;
  return tiles.map((t) => {
    const x = at;
    at += t.cells + gap;
    return x;
  });
}
/** Tile `from` dropped with its middle at `mid` (cells): the new order. */
export function moved(tiles: TileInfo[], from: number, mid: number): TileInfo[] {
  const rest = tiles.filter((_, i) => i !== from);
  const at = places(rest);
  const to = rest.filter((t, i) => at[i] + t.cells / 2 < mid).length;
  return [...rest.slice(0, to), tiles[from], ...rest.slice(to)];
}
