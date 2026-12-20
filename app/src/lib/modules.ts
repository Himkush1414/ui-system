// Modules: every feature is an independent module with its own switch, style
// choices and settings (docs/FEATURES.md). config.json keeps
// `modules.<id>.enabled`; Rust (modules.rs) creates and removes windows, hooks
// and the taskbar change from the same switches, and `applyModules` turns a
// module's settings off in the resolved settings, so every view follows.
//
// Type-only imports: scripts/test/modules.test.mjs runs this file in Node.
import type { HotCorner, StatusItem } from "./settings";

export type ModuleId =
  | "dock" | "topBar" | "clock" | "controlCentre" | "hotCorners" | "desktopStrip" | "windowOverview"
  | "rightPanel" | "grabDesktops" | "screensaver" | "browserProfiles" | "launcher" | "customIcons" | "customCursor";

export type Category = "Dock" | "Time and Clock" | "Top Bar" | "Panels" | "Hot Corners and Gestures" | "Windows and Desktops" | "Look and Glass" | "Extras";

export const CATEGORIES: Category[] = ["Dock", "Time and Clock", "Top Bar", "Panels", "Hot Corners and Gestures", "Windows and Desktops", "Look and Glass", "Extras"];

export type ModuleInfo = {
  id: ModuleId;
  name: string;
  category: Category;
  /** One line: what it does. */
  summary: string;
  /** "never", or "option" (only with its own explicit option). */
  taskbar: "never" | "option";
  /** Built in this version (others are listed as coming later and stay off). */
  built: boolean;
  /** Shows only while these are on (it lives inside them). */
  needs?: ModuleId[];
  /** The Settings page with its options. */
  page?: string;
};

export const MODULES: ModuleInfo[] = [
  { id: "dock", name: "Dock", category: "Dock", summary: "Your apps in a glass dock with magnification, running dots and the Recycle Bin.", taskbar: "option", built: true, page: "dock" },
  { id: "browserProfiles", name: "Browser profile menu", category: "Dock", summary: "Click a browser in the dock to pick a profile's window.", taskbar: "never", built: true, needs: ["dock"], page: "dock" },
  { id: "clock", name: "Clock and Time", category: "Time and Clock", summary: "Day, date and time in the top bar; world clocks in the Notification Centre.", taskbar: "never", built: true, needs: ["topBar"], page: "topbar" },
  { id: "screensaver", name: "Screen saver", category: "Time and Clock", summary: "A large clock over your wallpaper, from a hot corner; ends with Windows' own lock.", taskbar: "never", built: true, needs: ["hotCorners"], page: "corners" },
  { id: "topBar", name: "Top Bar", category: "Top Bar", summary: "The active app, status icons and menus across the top.", taskbar: "never", built: true, page: "topbar" },
  { id: "controlCentre", name: "Control Centre", category: "Panels", summary: "Floating controls: Wi-Fi, Bluetooth, sound, brightness, media and more.", taskbar: "never", built: true, needs: ["topBar"], page: "topright" },
  { id: "rightPanel", name: "Right-edge panel", category: "Panels", summary: "Rest at the right edge: notifications, calendar, world clocks, Now Playing.", taskbar: "never", built: true, page: "topbar" },
  { id: "hotCorners", name: "Hot Corners", category: "Hot Corners and Gestures", summary: "Rest the pointer in a screen corner to start an action.", taskbar: "never", built: true, page: "corners" },
  { id: "grabDesktops", name: "Grab to switch desktops", category: "Hot Corners and Gestures", summary: "Hold the empty desktop, then drag left or right to switch desktops.", taskbar: "never", built: true, page: "topbar" },
  { id: "windowOverview", name: "Window overview", category: "Windows and Desktops", summary: "Live pictures of this desktop's windows, from a hot corner.", taskbar: "never", built: true, needs: ["hotCorners"], page: "corners" },
  { id: "desktopStrip", name: "Desktop strip", category: "Windows and Desktops", summary: "Rest at the top centre: your desktops with their wallpapers drop down.", taskbar: "never", built: true, needs: ["topBar"], page: "topbar" },
  { id: "launcher", name: "Search launcher", category: "Extras", summary: "A Spotlight-style search for apps and settings (Alt+Space).", taskbar: "never", built: true, page: "launcher" },
  { id: "customIcons", name: "Custom icons", category: "Look and Glass", summary: "Your own picture for any app in the dock (never changes the app). Coming later.", taskbar: "never", built: false },
  { id: "customCursor", name: "Custom cursor", category: "Look and Glass", summary: "An optional cursor that Off restores. Coming later.", taskbar: "never", built: false },
];

export type ModuleState = { enabled: boolean; replaceTaskbar?: boolean };
export type Modules = Partial<Record<ModuleId, ModuleState>>;

/** Modules saved by an older version may be missing: built ones count as on. */
export function isOn(m: Modules | undefined, id: ModuleId): boolean {
  const info = MODULES.find((x) => x.id === id);
  if (!info?.built) return false;
  const v = m?.[id]?.enabled;
  return v === undefined ? id !== "launcher" : v;
}

/** On and everything it lives inside is on too. */
export function isActive(m: Modules | undefined, id: ModuleId): boolean {
  const info = MODULES.find((x) => x.id === id);
  return isOn(m, id) && (info?.needs ?? []).every((n) => isOn(m, n));
}

export type Active = Record<ModuleId, boolean>;

export function activeMap(m: Modules | undefined): Active {
  return Object.fromEntries(MODULES.map((x) => [x.id, isActive(m, x.id)])) as Active;
}

/** Which corner actions belong to which module (others are Windows' own). */
const CORNER_NEEDS: Partial<Record<HotCorner, ModuleId>> = {
  overview: "windowOverview",
  screensaver: "screensaver",
  strip: "desktopStrip",
  controls: "controlCentre",
  notifications: "rightPanel",
};
const ITEM_NEEDS: Partial<Record<StatusItem, ModuleId>> = {
  clock: "clock",
  controlCenter: "controlCentre",
  controls: "controlCentre",
};

type Gateable = {
  dock: { enabled: boolean };
  topbar: { mode: string; items: StatusItem[] };
  hotCorners: { tl: HotCorner; tr: HotCorner; bl: HotCorner; br: HotCorner };
  reveal: { rightEdge: boolean };
  gestures: { grabDesktop: boolean };
  active: Active;
};

/** Resolved settings with every module that is off switched off in them. */
export function applyModules<T extends Gateable>(s: T, m: Modules | undefined): T {
  const a = activeMap(m);
  const out = structuredClone(s);
  out.active = a;
  if (!a.dock) out.dock.enabled = false;
  if (!a.topBar) out.topbar.mode = "hidden";
  out.topbar.items = out.topbar.items.filter((it) => {
    const need = ITEM_NEEDS[it];
    return !need || a[need];
  });
  for (const k of ["tl", "tr", "bl", "br"] as const) {
    const need = CORNER_NEEDS[out.hotCorners[k]];
    if (!a.hotCorners || (need && !a[need])) out.hotCorners[k] = "none";
  }
  if (!a.rightPanel) out.reveal.rightEdge = false;
  if (!a.grabDesktops) out.gestures.grabDesktop = false;
  return out;
}

// ------------------------------------------------------------------ presets

export type PresetId = "full-mac" | "mac-top-bar" | "mac-dock" | "windows-extras" | "minimal";

export const PRESETS: { id: PresetId; name: string; summary: string; on: ModuleId[]; replaceTaskbar: boolean }[] = [
  {
    id: "full-mac",
    name: "Full Mac",
    summary: "Dock in place of the taskbar, top bar, Control Centre, hot corners and every panel.",
    on: ["dock", "browserProfiles", "topBar", "clock", "controlCentre", "rightPanel", "hotCorners", "grabDesktops", "windowOverview", "desktopStrip", "screensaver"],
    replaceTaskbar: true,
  },
  {
    id: "mac-top-bar",
    name: "Mac top bar only",
    summary: "The top bar with its clock, Control Centre and desktop strip. Your Windows taskbar stays.",
    on: ["topBar", "clock", "controlCentre", "desktopStrip"],
    replaceTaskbar: false,
  },
  {
    id: "mac-dock",
    name: "Mac dock only",
    summary: "The dock in place of the taskbar, with the browser profile menu. No top bar.",
    on: ["dock", "browserProfiles"],
    replaceTaskbar: true,
  },
  {
    id: "windows-extras",
    name: "Windows plus extras",
    summary: "Your Windows taskbar untouched, plus hot corners, window overview, screen saver and the right-edge panel.",
    on: ["hotCorners", "windowOverview", "screensaver", "rightPanel", "grabDesktops"],
    replaceTaskbar: false,
  },
  {
    id: "minimal",
    name: "Minimal",
    summary: "Just a quiet top bar with the clock. Nothing else changes.",
    on: ["topBar", "clock"],
    replaceTaskbar: false,
  },
];

/** The `modules` patch for a preset: every module set, so it is exact. */
export function presetModules(id: PresetId): Modules {
  const p = PRESETS.find((x) => x.id === id)!;
  const out: Modules = {};
  for (const x of MODULES) out[x.id] = { enabled: x.built && p.on.includes(x.id) };
  out.dock = { enabled: p.on.includes("dock"), replaceTaskbar: p.replaceTaskbar };
  return out;
}

/** The preset these modules match exactly, or "custom". */
export function matchPreset(m: Modules | undefined): PresetId | "custom" {
  for (const p of PRESETS) {
    const want = presetModules(p.id);
    const same = MODULES.every((x) => isOn(m, x.id) === !!want[x.id]?.enabled) && (!isOn(m, "dock") || !!m?.dock?.replaceTaskbar === p.replaceTaskbar);
    if (same) return p.id;
  }
  return "custom";
}

/** Does this set of modules hide the Windows taskbar? (Only the Dock can.) */
export function hidesTaskbar(m: Modules | undefined): boolean {
  return isOn(m, "dock") && !!m?.dock?.replaceTaskbar;
}
