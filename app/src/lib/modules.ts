// Modules: every feature is an independent module with its own switch, style
// choices and settings (docs/FEATURES.md). config.json keeps
// `modules.<id>.enabled`; Rust (modules.rs) creates and removes windows, hooks
// and the taskbar change from the same switches, and `applyModules` turns a
// module's settings off in the resolved settings, so every view follows.
//
// Type-only imports: scripts/test/modules.test.mjs runs this file in Node.
import type { HotCorner, StatusItem } from "./settings";

/** The Microsoft Store flavour (flavour.ts; not imported, Node reads this file). */
const STORE = import.meta.env?.VITE_FLAVOUR === "store";

export type ModuleId =
  | "dock" | "topBar" | "clock" | "controlCentre" | "hotCorners" | "desktopStrip" | "windowOverview"
  | "rightPanel" | "grabDesktops" | "screensaver" | "browserProfiles" | "launcher" | "appGrid" | "statusWings" | "sidePanel" | "quickNotes" | "systemMonitor" | "customIcons" | "customCursor" | "notch" | "wallpaper";

/** New modules start Off (a module saved before it existed stays off too). */
export const OFF_BY_DEFAULT: ModuleId[] = ["grabDesktops", "launcher", "appGrid", "statusWings", "sidePanel", "quickNotes", "systemMonitor", "notch", "wallpaper"];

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
  /** What can be set (docs/FEATURES.md and the README are made from this). */
  options: string[];
};

const EVERY: ModuleInfo[] = [
  { id: "dock", name: "Dock", category: "Dock", summary: "Your apps in a glass dock with magnification, running dots and the Recycle Bin.", taskbar: "option", built: true, page: "dock", options: ["Style: glass, shelf, attached to the edge, full width, tiles, a line, or icons only", "Position: bottom, left or right", "Icon size, magnification on or off, its strength and reach", "Auto-hide, and how soon it comes back", "A dot or a line under open apps, separator, Recycle Bin and the app's own icon", "Glass: blur, frost, edge light, reflection, shadow, corner curve and spacing", "Bounce on open, per-app icon sizes, drag to reorder or remove", "Replace the Windows taskbar: off for new installs, and only while the Dock is on"] },
  { id: "browserProfiles", name: "Browser profile menu", category: "Dock", summary: "Click a browser in the dock to pick a profile's window.", taskbar: "never", built: true, needs: ["dock"], page: "dock", options: ["On or off: with it off, clicking a browser just opens or switches to it"] },
  { id: "notch", name: "Notch", category: "Top Bar", summary: "A small clock at the top centre that opens into 15 pages: music, search, calendar, clipboard, notes, timers and more.", taskbar: "never", built: true, page: "notch", options: ["Attached to the screen edge or a floating pill", "Hides from windows, always there, now and then, or only when called", "Width and height of each shape, closed and open, with presets and a live preview", "Time and date: 12 or 24 h, date format, seconds", "Eyes in six designs that blink, glance around, wave, follow the cursor, and nod in headphones while music plays", "Colours for closed and open, gradients, glass or solid, and moving backgrounds", "Which of its 15 pages it has, and their order", "Clipboard history with drag and drop: off until switched on, in memory only unless you choose otherwise", "Weather and screen time: off until switched on", "Messages for songs, timers, reminders and battery; notifications of your apps (off until you allow it; never stored), or the app's name only"] },
  { id: "statusWings", name: "Status wings", category: "Top Bar", summary: "Two slim glass pills beside the notch: microphone, sound, battery, network and more, each one a click away.", taskbar: "never", built: true, page: "wings", options: ["Works beside every type of notch, and without one", "Eight signs to choose from: microphone, sound, battery, network, Bluetooth, song, time and controls", "Which side each sign is on", "Goes with the notch, always there, or only at the top edge", "Size, and the gap to the notch"] },
  { id: "clock", name: "Clock and Time", category: "Time and Clock", summary: "Day, date and time in the top bar; world clocks in the Notification Centre.", taskbar: "never", built: true, needs: ["topBar"], page: "topbar", options: ["Day of the week, date and seconds"] },
  { id: "screensaver", name: "Screen saver", category: "Time and Clock", summary: "A large clock over your wallpaper, from a hot corner; ends with Windows' own lock.", taskbar: "never", built: true, needs: ["hotCorners"], page: "corners", options: ["Ends with Windows' own lock, or just the clock", "Started from a hot corner of your choice"] },
  { id: "topBar", name: "Top Bar", category: "Top Bar", summary: "The active app, status icons and menus across the top.", taskbar: "never", built: true, page: "topbar", options: ["Shape: full width, left or right", "Height, text size, app name, text shadow, background", "Status icons, their order, and the app's own icon", "Reveal and hide delays"] },
  { id: "controlCentre", name: "Control Centre", category: "Panels", summary: "Floating controls: Wi-Fi, Bluetooth, sound, brightness, media and more.", taskbar: "never", built: true, needs: ["topBar"], page: "topright", options: ["Glass or plain look", "Which controls show, and their order", "Drop-down size, gap, blur, transparency, edge, reflections, corner curve and shadow"] },
  { id: "sidePanel", name: "Side panel", category: "Panels", summary: "A small dot in the middle of the left or right screen edge that opens a panel: sound, light, quick actions and your own app shortcuts.", taskbar: "never", built: true, page: "side", options: ["Left or right edge, and how wide", "Always there, or only when the pointer rests at the edge", "Up to eight quick actions", "App shortcuts of your own", "Takes no room on the screen; everything around it lets clicks through"] },
  { id: "rightPanel", name: "Right-edge panel", category: "Panels", summary: "Rest at the right edge: notifications, calendar, world clocks, Now Playing.", taskbar: "never", built: true, page: "topbar", options: ["Wait before it opens"] },
  { id: "hotCorners", name: "Hot Corners", category: "Hot Corners and Gestures", summary: "Rest the pointer in a screen corner to start an action.", taskbar: "never", built: true, page: "corners", options: ["An action per corner: screen saver, Start, lock, sleep (asks first), show desktop, window overview, Task View, notifications, controls or the desktop strip", "Wait before a corner acts"] },
  { id: "grabDesktops", name: "Grab to switch desktops", category: "Hot Corners and Gestures", summary: "Hold the empty desktop, then drag left or right to switch desktops.", taskbar: "never", built: true, page: "topbar", options: ["Hold time before the hand appears", "Off until you switch it on: it has to see mouse clicks before the desktop does (a mouse hook), which some virus scanners do not like", "While it is on, it looks at mouse buttons over the empty desktop and at nothing else; it never sees the keyboard and records nothing", "Off: the hook is gone"] },
  { id: "windowOverview", name: "Window overview", category: "Windows and Desktops", summary: "Live pictures of this desktop's windows, from a hot corner.", taskbar: "never", built: true, needs: ["hotCorners"], page: "corners", options: ["Started from a hot corner of your choice"] },
  { id: "desktopStrip", name: "Desktop strip", category: "Windows and Desktops", summary: "Rest at the top centre: your desktops with their wallpapers drop down.", taskbar: "never", built: true, needs: ["topBar"], page: "topbar", options: ["Wait at the top centre before it drops down"] },
  { id: "launcher", name: "Search launcher", category: "Extras", summary: "A Spotlight-style search: apps, this app's settings, Windows settings and sums, from a hotkey.", taskbar: "never", built: true, page: "launcher", options: ["Hotkey: Alt+Space (then Windows' window menu is on Alt+Space only while this module is on), Ctrl+Space, Ctrl+Alt+Space or Ctrl+Shift+Space", "Finds apps from Start, this app's own settings, Windows Settings pages, and works out sums", "Up and Down to choose, Enter to open, Esc to close; a sum's Enter copies the answer"] },
  { id: "appGrid", name: "App grid", category: "Extras", summary: "Every app of your Start menu on pages of large icons, in a box or over the whole screen.", taskbar: "never", built: true, page: "grid", options: ["Opens from the dock's nine dots, the top bar's Windows sign, a hot corner or a shortcut you choose", "In a box or over the whole screen, and how large the icons are", "Swipe, scroll or use the arrow keys between pages; type to search", "The Windows key, the Start button and the Start menu stay as they are"] },
  { id: "quickNotes", name: "Quick notes", category: "Panels", summary: "A plain-text note in the right-edge panel, saved as you type, kept only on this PC.", taskbar: "never", built: true, needs: ["rightPanel"], page: "topbar", options: ["Saved to this app's own folder as you type; never sent anywhere; the uninstaller keeps it"] },
  { id: "systemMonitor", name: "System monitor", category: "Top Bar", summary: "Processor and memory use in the top bar; click for Task Manager.", taskbar: "never", built: true, needs: ["topBar"], page: "topbar", options: ["Show processor and memory, or one of them", "Read every 2 s, only while it is on"] },
  { id: "wallpaper", name: "Live wallpaper", category: "Look and Glass", summary: "A moving background behind your desktop icons: five of our own, or your own video.", taskbar: "never", built: true, page: "wallpaper", options: ["Five moving backgrounds of our own, in your colours", "Your own videos: a copy is kept, the original is only read", "On the desktop, in the screen saver, or a still picture on the lock screen", "Rests while windows cover it, on battery and while the screen is off", "Smoothness, detail and speed; all displays or the main one"] },
  { id: "customIcons", name: "Custom icons", category: "Look and Glass", summary: "Your own picture for any app in the dock (never changes the app). Coming later.", taskbar: "never", built: false, options: ["Coming later"] },
  { id: "customCursor", name: "Custom cursor", category: "Look and Glass", summary: "An optional cursor that Off restores. Coming later.", taskbar: "never", built: false, options: ["Coming later"] },
];

/** Two things the Store build does not have at all (docs/STORE-READINESS.md):
 *  the dock in place of the taskbar, and the grab gesture with its mouse hook. */
export function forStore(modules: ModuleInfo[]): ModuleInfo[] {
  return modules.filter((m) => m.id !== "grabDesktops").map((m) => (m.taskbar === "option" ? { ...m, taskbar: "never", options: m.options.filter((o) => !o.includes("taskbar")) } : m));
}

export const MODULES: ModuleInfo[] = STORE ? forStore(EVERY) : EVERY;

export type ModuleState = { enabled: boolean; replaceTaskbar?: boolean };
export type Modules = Partial<Record<ModuleId, ModuleState>>;

/** After sign-in the Top Bar and the Dock in the taskbar's place wait for a yes. */
export type Held = { taskbar: boolean; bar: boolean };
/** The switches as they are, and what is really there. */
export function present(m: Modules | undefined, held?: Held): Modules | undefined {
  if (!held?.taskbar && !held?.bar) return m;
  return {
    ...m,
    ...(held.bar ? { topBar: { ...m?.topBar, enabled: false } } : {}),
    ...(held.taskbar ? { dock: { enabled: isOn(m, "dock"), ...m?.dock, replaceTaskbar: false } } : {}),
  };
}
export const heldText = (h: Held) => [h.bar && "the Top Bar", h.taskbar && "the Dock in place of the Windows taskbar"].filter(Boolean).join(", and ");

/** Modules saved by an older version may be missing: built ones count as on. */
export function isOn(m: Modules | undefined, id: ModuleId): boolean {
  const info = MODULES.find((x) => x.id === id);
  if (!info?.built) return false;
  const v = m?.[id]?.enabled;
  return v === undefined ? !OFF_BY_DEFAULT.includes(id) : v;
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
export const CORNER_NEEDS: Partial<Record<HotCorner, ModuleId>> = {
  overview: "windowOverview",
  screensaver: "screensaver",
  strip: "desktopStrip",
  controls: "controlCentre",
  notifications: "rightPanel",
  "app-grid": "appGrid",
};
/** What has to be switched on before this corner action can happen. */
export function cornerMissing(action: HotCorner, m: Modules | undefined): ModuleInfo[] {
  const need = CORNER_NEEDS[action];
  if (!need) return [];
  const info = MODULES.find((x) => x.id === need);
  return [need, ...(info?.needs ?? [])].filter((id) => !isOn(m, id)).flatMap((id) => MODULES.filter((x) => x.id === id));
}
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

export type Preset = { id: PresetId; name: string; summary: string; on: ModuleId[]; replaceTaskbar: boolean };

const SETS: Preset[] = [
  {
    id: "full-mac",
    name: "Full Mac",
    summary: "Dock in place of the taskbar, top bar, Control Centre, hot corners and every panel.",
    on: ["dock", "browserProfiles", "topBar", "clock", "controlCentre", "rightPanel", "hotCorners", "windowOverview", "desktopStrip", "screensaver"],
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
    on: ["hotCorners", "windowOverview", "screensaver", "rightPanel"],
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

export function presetsForStore(sets: Preset[]): Preset[] {
  return sets.map((p) => ({ ...p, replaceTaskbar: false, on: p.on.filter((id) => id !== "grabDesktops"), summary: p.summary.replace(/ in place of the taskbar/, " above the taskbar") }));
}

export const PRESETS: Preset[] = STORE ? presetsForStore(SETS) : SETS;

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
  return !STORE && isOn(m, "dock") && !!m?.dock?.replaceTaskbar;
}
