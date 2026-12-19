// Effective settings = built-in defaults ← active UI pack ← user overrides.
// Packs and overrides may leave anything out; the defaults always fill the gaps.
import { useEffect, useState } from "react";
import { ipc, on, type Config, type PackInfo } from "./ipc";

export type StatusItem =
  | "privacy" | "tray" | "notifications" | "controls" | "bluetooth" | "volume" | "brightness" | "wifi" | "battery" | "controlCenter" | "clock" | "desktops";

export const DEFAULTS = {
  appearance: { mode: "auto" as "auto" | "light" | "dark", accent: "#0A84FF", textScale: 1, wallpaper: null as string | null },
  dock: {
    enabled: true,
    position: "bottom" as "bottom" | "left" | "right",
    iconSizeVh: 6.0,
    magnification: { enabled: true, scale: 1.33, range: 1.5 },
    autoHide: false,
    showRunningDots: true,
    showSeparator: true,
    showTrash: true,
    /** UI System's own icon (Settings, On/Off) in the dock. */
    showUiSystem: true,
    blur: 24,
    /** Glass: 0 ultraclear .. 1 fully tinted (the tint's opacity). */
    opacity: 0.4,
    /** Light caught by the slab's edges, 0-1. */
    edge: 0.6,
    /** Reflection across the glass, 0-1. */
    reflection: 0.55,
    /** Soft shadow under the dock, 0-1. */
    shadow: 0.6,
    /** All icons drawn at the same visual size (their margins evened out). */
    evenIcons: true,
    /** Per-app icon size, by dock key: 0.7-1.3 (1 = as the others). */
    appScale: {} as Record<string, number>,
    radius: 0.4,
    gap: 0.3,
    padding: 0.27,
    edgeMarginVh: 0.85,
    tintDark: "72, 72, 76",
    tintLight: "246, 246, 248",
    bounce: true,
  },
  topbar: {
    mode: "macbook" as "macbook" | "left" | "right" | "island" | "hidden",
    heightVh: 2.4,
    fontSize: 13.5,
    showAppName: true,
    textShadow: true,
    /** UI System's own icon (Settings, On/Off) at the right of the top bar. */
    showUiSystem: true,
    items: ["privacy", "tray", "notifications", "controls", "bluetooth", "volume", "brightness", "wifi", "battery", "controlCenter", "clock"] as StatusItem[],
    clock: { showWeekday: true, showDate: true, showSeconds: false },
    /** Everything that drops down from the top bar (and the dock's menus):
     *  glass boxes. Size scales the contents; gap is the clear space below the
     *  bar (and from screen edges); radius the box's corner curve, rows inside
     *  follow it (concentric). */
    dropdown: { size: 1, gap: 10, blur: 24, opacity: 0.55, edge: 0.8, reflection: 0.6, radius: 16, shadow: 0.7 },
    /** The four-circles Controls: which controls, in order, and their look. */
    controls: {
      style: "glass" as "glass" | "normal",
      items: [
        "now-playing", "wifi", "bluetooth", "dnd", "sound", "brightness",
        "snip", "screen-record", "live-captions", "voice-typing", "emoji", "clipboard", "magnifier", "cast",
      ],
    },
  },
  /** Hidden bars: how long the cursor rests at a screen edge before they come out. */
  /** Bringing hidden bars out: the cursor must rest within `zonePx` physical
   *  pixels of the screen edge (any display scaling; corners excluded, they are
   *  for hot corners) for the delay, so a quick pass near a window's bottom or
   *  top does nothing. */
  reveal: { zonePx: 8, dockDelayMs: 150, topbarDelayMs: 150, desktopsDelayMs: 600, hideDelayMs: 350, rightEdge: true, rightEdgeMs: 400 },
  island: { width: 200, height: 32, expandedWidth: 440, expandedHeight: 156 },
  animations: { style: "spring" as "spring" | "smooth" | "snappy", speed: 1, reduceMotion: false },
  surfaces: { radius: 14, opacity: 0.78, blur: 40 },
  folders: { enabled: true, side: "right" as "right" | "left" },
  gestures: { grabDesktop: true, holdMs: 350 },
};

export type Settings = typeof DEFAULTS;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Deep merge: arrays and scalars replace, objects merge, null deletes. */
export function merge<T>(base: T, patch: unknown): T {
  if (!isObj(base) || !isObj(patch)) return (patch === undefined ? base : (patch as T));
  const out: Json = { ...(base as Json) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else out[k] = isObj(out[k]) && isObj(v) ? merge(out[k], v) : v;
  }
  return out as T;
}

/** Only the keys that DEFAULTS knows about survive (packs cannot inject junk). */
function pick(defaults: unknown, value: unknown): unknown {
  if (!isObj(defaults)) return value;
  if (!isObj(value)) return undefined;
  const out: Json = {};
  for (const k of Object.keys(defaults)) if (k in value) out[k] = pick(defaults[k], value[k]);
  return out;
}

export function resolve(config: Config, packs: PackInfo[]): { settings: Settings; pack: PackInfo | undefined } {
  const pack = packs.find((p) => p.id === config.theme) ?? packs.find((p) => p.id === "mac-classic");
  let s = merge(DEFAULTS, pick(DEFAULTS, pack?.theme ?? {}));
  s = merge(s, pick(DEFAULTS, config.overrides ?? {}));
  return { settings: s, pack };
}

export type Live = { config: Config; packs: PackInfo[]; settings: Settings; pack: PackInfo | undefined };

/** Settings that follow every change made in Settings, live. */
export function useLive(): Live | null {
  const [live, setLive] = useState<Live | null>(null);
  useEffect(() => {
    let packs: PackInfo[] = [];
    let alive = true;
    const apply = (config: Config) => alive && setLive({ config, packs, ...resolve(config, packs) });
    Promise.all([ipc.config(), ipc.packs()]).then(([c, p]) => {
      packs = p;
      apply(c);
    });
    const un = on<Config>("config-changed", async (c) => {
      packs = await ipc.packs();
      apply(c);
    });
    return () => {
      alive = false;
      un.then((f) => f());
    };
  }, []);
  return live;
}

/** Accent, text scale and motion speed as CSS variables on :root. */
export function applyCssVars(s: Settings) {
  const r = document.documentElement.style;
  r.setProperty("--uis-accent", s.appearance.accent);
  r.setProperty("--uis-text-scale", String(s.appearance.textScale));
  r.setProperty("--uis-speed", String(s.animations.reduceMotion ? 0 : 1 / s.animations.speed));
  const dark = s.appearance.mode === "dark" || (s.appearance.mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
