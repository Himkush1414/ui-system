// The notch's quick actions: the fixed list someone may choose from. A button
// holds only the id of one of these; anything else read from the settings (an
// imported profile, a hand-edited file) is dropped. No commands, no paths.
// Pure: scripts/test/quick.test.mjs runs it in Node.
import type { IconName } from "./iconShapes";
import type { PowerId } from "./power";
import { MODULES } from "./modules.ts";

/** How it is done: a Windows action of ours by name (system/actions.rs), one of
 *  the app's own (quick.rs), or something the notch does itself. */
export type QuickWay = { sys: string } | { own: "desktop" | "overview" | "screensaver" | "restore" } | { notch: "off" | "focus" | "mic" | "play" } | { module: string } | { page: string } | /** After five seconds with a Cancel (power.ts). */ { power: PowerId };
export type Quick = { id: string; label: string; icon: IconName; group: "Dream UI" | "This PC" | "Modules" | "Settings pages"; way: QuickWay; /** Tapped twice before it happens. */ sure?: string };

const PAGES: [string, string, IconName][] = [
  ["home", "Home", "home"], ["features", "Modules", "app"], ["dock", "Dock", "dock"], ["topbar", "Top Bar", "topbar"], ["corners", "Hot Corners", "corners"], ["appearance", "Appearance", "appearance"], ["wallpaper", "Live Wallpaper", "image"],
];
const SIGNS: Record<string, IconName> = {
  dock: "dock", browserProfiles: "people", clock: "clock", screensaver: "moon", topBar: "topbar", controlCentre: "controls", rightPanel: "panel", hotCorners: "corners", grabDesktops: "swipe",
  windowOverview: "tiles", desktopStrip: "strip", launcher: "search", appGrid: "app", statusWings: "topbar", sidePanel: "panel", quickNotes: "notes", systemMonitor: "system", wallpaper: "image",
};

export const QUICK: Quick[] = [
  { id: "off", label: "Turn Dream UI Off", icon: "power", group: "Dream UI", way: { notch: "off" }, sure: "Turn it off?" },
  { id: "restore", label: "Restore Windows and quit", icon: "windows", group: "Dream UI", way: { own: "restore" }, sure: "Restore and quit?" },
  { id: "screensaver", label: "Screen saver", icon: "clock", group: "Dream UI", way: { own: "screensaver" } },
  { id: "overview", label: "Window overview", icon: "tiles", group: "Dream UI", way: { own: "overview" } },
  { id: "focus", label: "Focus", icon: "focus", group: "Dream UI", way: { notch: "focus" } },
  { id: "play", label: "Play or pause", icon: "play", group: "This PC", way: { notch: "play" } },
  { id: "mic", label: "Mute the microphone", icon: "mic-off", group: "This PC", way: { notch: "mic" } },
  { id: "snip", label: "Screenshot", icon: "screenshot", group: "This PC", way: { sys: "snip" } },
  { id: "record", label: "Record the screen", icon: "record", group: "This PC", way: { sys: "screen-record" } },
  { id: "desktop", label: "Show the desktop", icon: "screen", group: "This PC", way: { own: "desktop" } },
  { id: "task-view", label: "Task View", icon: "desktops", group: "This PC", way: { sys: "task-view" } },
  { id: "emoji", label: "Emoji", icon: "smile", group: "This PC", way: { sys: "emoji" } },
  { id: "captions", label: "Live captions", icon: "captions", group: "This PC", way: { sys: "live-captions" } },
  { id: "shutdown", label: "Shut down", icon: "power", group: "This PC", way: { power: "shutdown" } },
  { id: "restart", label: "Restart", icon: "refresh", group: "This PC", way: { power: "restart" } },
  { id: "sleep", label: "Sleep", icon: "moon", group: "This PC", way: { power: "sleep" } },
  { id: "signout", label: "Sign out", icon: "signout", group: "This PC", way: { power: "signout" } },
  { id: "lock", label: "Lock this PC", icon: "lock", group: "This PC", way: { sys: "lock" } },
  { id: "task-manager", label: "Task Manager", icon: "system", group: "This PC", way: { sys: "task-manager" } },
  // The notch cannot switch itself off here: its button would be gone with it.
  ...MODULES.filter((m) => m.built && m.id !== "notch").map((m): Quick => ({ id: `module:${m.id}`, label: `${m.name} on or off`, icon: SIGNS[m.id] ?? "app", group: "Modules", way: { module: m.id } })),
  ...PAGES.map(([id, label, icon]): Quick => ({ id: `page:${id}`, label: `${label} settings`, icon, group: "Settings pages", way: { page: id } })),
];
export const QUICK_GROUPS = ["Dream UI", "This PC", "Modules", "Settings pages"] as const;
/** Boxes in the notch. */
export const QUICK_MAX = 8;

const known = new Map(QUICK.map((q) => [q.id, q]));
export const quickOf = (id: unknown): Quick | undefined => (typeof id === "string" ? known.get(id) : undefined);
/** What is really in the list: known ones, each once, at most eight. */
export function quickList(ids: unknown): Quick[] {
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids)].map(quickOf).filter((q): q is Quick => !!q).slice(0, QUICK_MAX);
}
