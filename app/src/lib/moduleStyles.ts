// One quick style choice per module, shown on its Home card. Each option is a
// small `overrides` patch; the full options stay on the module's own page.
// Type-only imports: scripts/test/modules.test.mjs may run this in Node.
import { NAMES } from "./names.ts";
import type { ModuleId } from "./modules";
import type { Settings } from "./settings";

export type StyleOption = { id: string; name: string; patch: Record<string, unknown> };
export type ModuleStyle = { label: string; options: StyleOption[]; current: (s: Settings) => string };

const pos = (p: string) => ({ dock: { position: p } });

const key = (k: string) => ({ launcher: { hotkey: k } });

export const STYLES: Partial<Record<ModuleId, ModuleStyle>> = {
  systemMonitor: {
    label: "Shows",
    options: [
      { id: "both", name: "Processor and memory", patch: { monitor: { show: "both" } } },
      { id: "cpu", name: "Processor", patch: { monitor: { show: "cpu" } } },
      { id: "memory", name: "Memory", patch: { monitor: { show: "memory" } } },
    ],
    current: (s) => s.monitor.show,
  },
  notch: {
    label: "Shape",
    options: [
      { id: "attached", name: "Attached", patch: { notch: { style: "attached" } } },
      { id: "floating", name: "Floating", patch: { notch: { style: "floating" } } },
      { id: "side", name: "Side rail", patch: { notch: { style: "side" } } },
      { id: "deck", name: "Deck", patch: { notch: { style: "deck" } } },
      { id: "bead", name: "Bead", patch: { notch: { style: "bead" } } },
      { id: "mac", name: NAMES.macNotch, patch: { notch: { style: "mac" } } },
      { id: "full", name: NAMES.fullNotch, patch: { notch: { style: "full" } } },
      { id: "drop", name: NAMES.dropNotch, patch: { notch: { style: "drop" } } },
      { id: "prism", name: NAMES.prismNotch, patch: { notch: { style: "prism" } } },
    ],
    current: (s) => s.notch.style,
  },
  wallpaper: {
    label: "Background",
    options: [
      { id: "aurora", name: "Aurora", patch: { wallpaper: { source: "aurora", colors: [] } } },
      { id: "silk", name: "Silk", patch: { wallpaper: { source: "silk", colors: [] } } },
      { id: "waves", name: "Dunes", patch: { wallpaper: { source: "waves", colors: [] } } },
      { id: "drift", name: "Drift", patch: { wallpaper: { source: "drift", colors: [] } } },
      { id: "mist", name: "Mist", patch: { wallpaper: { source: "mist", colors: [] } } },
    ],
    current: (s) => s.wallpaper.source,
  },
  appGrid: {
    label: "Layout",
    options: [
      { id: "box", name: "In a box", patch: { appGrid: { mode: "box" } } },
      { id: "full", name: "Whole screen", patch: { appGrid: { mode: "full" } } },
    ],
    current: (s) => s.appGrid.mode,
  },
  statusWings: {
    label: "Shown",
    options: [
      { id: "auto", name: "With the notch", patch: { wings: { show: "auto" } } },
      { id: "always", name: "Always", patch: { wings: { show: "always" } } },
      { id: "hide", name: "At the top edge", patch: { wings: { show: "hide" } } },
    ],
    current: (s) => s.wings.show,
  },
  sidePanel: {
    label: "Edge",
    options: [
      { id: "left", name: "Left", patch: { side: { edge: "left" } } },
      { id: "right", name: "Right", patch: { side: { edge: "right" } } },
    ],
    current: (s) => s.side.edge,
  },
  launcher: {
    label: "Hotkey",
    options: [
      { id: "alt+space", name: "Alt+Space", patch: key("alt+space") },
      { id: "ctrl+space", name: "Ctrl+Space", patch: key("ctrl+space") },
      { id: "ctrl+alt+space", name: "Ctrl+Alt+Space", patch: key("ctrl+alt+space") },
      { id: "ctrl+shift+space", name: "Ctrl+Shift+Space", patch: key("ctrl+shift+space") },
    ],
    current: (s) => s.launcher.hotkey,
  },
  dock: {
    label: "Position",
    options: [
      { id: "bottom", name: "Bottom", patch: pos("bottom") },
      { id: "left", name: "Left", patch: pos("left") },
      { id: "right", name: "Right", patch: pos("right") },
    ],
    current: (s) => s.dock.position,
  },
  topBar: {
    label: "Shape",
    options: [
      { id: "macbook", name: "Full width", patch: { topbar: { mode: "macbook" } } },
      { id: "left", name: "Left", patch: { topbar: { mode: "left" } } },
    ],
    // "hidden" is the module being off: show the shape it comes back as.
    current: (s) => (s.topbar.mode === "hidden" || s.topbar.mode === "island" ? "macbook" : s.topbar.mode),
  },
  clock: {
    label: "Shows",
    options: [
      { id: "full", name: "Day, date, time", patch: { topbar: { clock: { showWeekday: true, showDate: true, showSeconds: false } } } },
      { id: "short", name: "Day and time", patch: { topbar: { clock: { showWeekday: true, showDate: false, showSeconds: false } } } },
      { id: "time", name: "Time only", patch: { topbar: { clock: { showWeekday: false, showDate: false, showSeconds: false } } } },
      { id: "seconds", name: "With seconds", patch: { topbar: { clock: { showWeekday: true, showDate: true, showSeconds: true } } } },
    ],
    current: (s) => {
      const c = s.topbar.clock;
      if (c.showSeconds) return "seconds";
      if (c.showDate) return "full";
      return c.showWeekday ? "short" : "time";
    },
  },
  controlCentre: {
    label: "Look",
    options: [
      { id: "glass", name: "Glass", patch: { topbar: { controls: { style: "glass" } } } },
      { id: "normal", name: "Plain", patch: { topbar: { controls: { style: "normal" } } } },
    ],
    current: (s) => s.topbar.controls.style,
  },
  hotCorners: {
    label: "Wait",
    options: [
      { id: "250", name: "Quick", patch: { hotCorners: { delayMs: 250 } } },
      { id: "500", name: "Normal", patch: { hotCorners: { delayMs: 500 } } },
      { id: "900", name: "Careful", patch: { hotCorners: { delayMs: 900 } } },
    ],
    current: (s) => (s.hotCorners.delayMs <= 350 ? "250" : s.hotCorners.delayMs >= 700 ? "900" : "500"),
  },
  screensaver: {
    label: "Ends with",
    options: [
      { id: "lock", name: "Windows' lock", patch: { hotCorners: { lockSaver: true } } },
      { id: "clock", name: "Just the clock", patch: { hotCorners: { lockSaver: false } } },
    ],
    current: (s) => (s.hotCorners.lockSaver ? "lock" : "clock"),
  },
  rightPanel: {
    label: "Opens after",
    options: [
      { id: "200", name: "A moment", patch: { reveal: { rightEdgeMs: 200 } } },
      { id: "400", name: "Normal", patch: { reveal: { rightEdgeMs: 400 } } },
      { id: "800", name: "A rest", patch: { reveal: { rightEdgeMs: 800 } } },
    ],
    current: (s) => (s.reveal.rightEdgeMs <= 300 ? "200" : s.reveal.rightEdgeMs >= 600 ? "800" : "400"),
  },
  grabDesktops: {
    label: "Hold for",
    options: [
      { id: "250", name: "Short", patch: { gestures: { holdMs: 250 } } },
      { id: "350", name: "Normal", patch: { gestures: { holdMs: 350 } } },
      { id: "600", name: "Long", patch: { gestures: { holdMs: 600 } } },
    ],
    current: (s) => (s.gestures.holdMs <= 300 ? "250" : s.gestures.holdMs >= 500 ? "600" : "350"),
  },
  desktopStrip: {
    label: "Opens after",
    options: [
      { id: "300", name: "A moment", patch: { reveal: { desktopsDelayMs: 300 } } },
      { id: "600", name: "Normal", patch: { reveal: { desktopsDelayMs: 600 } } },
      { id: "1000", name: "A rest", patch: { reveal: { desktopsDelayMs: 1000 } } },
    ],
    current: (s) => (s.reveal.desktopsDelayMs <= 450 ? "300" : s.reveal.desktopsDelayMs >= 800 ? "1000" : "600"),
  },
};
