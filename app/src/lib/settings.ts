// Effective settings = built-in defaults ← active UI pack ← user overrides.
// Packs and overrides may leave anything out; the defaults always fill the gaps.
import { hairlines } from "./shape.ts";
import { NO_CITY, type City, type Units } from "./weather";
import { useEffect, useState } from "react";
import { ipc, on, type Config, type PackInfo, type Pin } from "./ipc";
import { activeMap, applyModules, present } from "./modules";
import { hex, readable, rgb } from "./colour";
import type { AuraGroup } from "./auraGroups";
import { auraOffered, type DockMark, type DockWidget, type DockStyle, type IconLook } from "./dock";
import type { OrbLook } from "./liquid/orb";
import type { DragFeel, Place } from "./reorder";
import { besideOf, type Beside } from "./beside.ts";
import { eyesOf, styleOf, type NotchStyle, type ClockLook, type EyesKind, type NotchArrange, type NotchIdle, type NotchSize, type NotchTile, type SceneId } from "./notch";
import type { SkyId } from "./skies";
import { BOARDS } from "./macTiles";
import type { Activity } from "./idle";
import { skyOf, type BackId } from "./backgrounds";

export type StatusItem =
  | "privacy" | "tray" | "notifications" | "controls" | "bluetooth" | "volume" | "brightness" | "wifi" | "battery" | "controlCenter" | "clock" | "desktops" | "search" | "language";

export type HotCorner = "none" | "screensaver" | "start" | "lock" | "sleep" | "desktop" | "overview" | "task-view" | "notifications" | "controls" | "strip" | "app-grid";

export const DEFAULTS = {
  appearance: {
    /** UI System's own look only; never the Windows theme. Auto follows Windows. */
    mode: "auto" as "auto" | "light" | "dark",
    accent: "#0A84FF",
    textScale: 1,
    wallpaper: null as string | null,
    /** Accessibility (as macOS): stronger edges and text, glass nearly solid,
     *  states shown by shape as well as colour. */
    increaseContrast: false,
    reduceTransparency: false,
    differentiateWithoutColor: false,
  },
  dock: {
    /** Always to be seen, also over windows; else it goes from under them. */
    stay: false,
    enabled: true,
    /** What the icons stand in (lib/dock.ts). */
    style: "glass" as DockStyle,
    position: "bottom" as "bottom" | "left" | "right",
    away: { on: false, leave: 600 },
    iconSizeVh: 6.0,
    magnification: { enabled: true, scale: 1.33, range: 1.7 },
    autoHide: false,
    showRunningDots: true,
    /** The mark under open apps: a dot, or a line that is longer for the app in front. */
    mark: "dot" as DockMark,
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
    /** Colours, shape, shadow and arrival of the icons (lib/dock.ts). */
    icons: { look: "own", shape: "own", depth: "own", appear: "none" } as IconLook,
    radius: 0.4,
    gap: 0.3,
    padding: 0.27,
    edgeMarginVh: 0.85,
    /** Dragging things to another place (lib/reorder.ts): whether it can be done,
     *  how soon a press is a drag, and how fast the others step aside. */
    reorder: { on: true, feel: "normal" as DragFeel, speed: 1, /** An app or a file dropped on the dock is pinned. */ pin: true },
    /** The order someone made, of all docks but the Aura Dock; empty: as it comes. */
    order: [] as Place[],
    /** The floating dock alone (lib/names.ts, macDock): its widgets, their order
     *  (empty: as they come), its folder, and one icon for each window of a browser. */
    window: { widgets: ["launcher", "clock", "music", "battery", "folder"] as DockWidget[], widgetOrder: [] as DockWidget[], clock: "flip" as "flip" | "analog", folder: [] as Pin[], folderName: "Apps", perWindow: true },
    /** The Pro dock's own parts, as `window` has them, and what it does at rest. */
    pro: { widgets: ["launcher", "clock", "music", "quick", "recent", "battery", "folder"] as DockWidget[], widgetOrder: [] as DockWidget[], clock: "flip" as "flip" | "analog", folder: [] as Pin[], folderName: "Apps", perWindow: true, /** Light goes across the glass now and then while nobody touches it. */ glint: true },
    /** Two halves of glass around an orb (lib/aura.ts, lib/auraHalves.ts); the
     *  glass is that of all docks (`opacity`, `blur`, `edge`, ...). `orb.look`:
     *  only what was changed from ORB (lib/liquid/orb.ts). Its first design had
     *  `coloured`, `glass` and `light` here: such values are left behind. */
    aura: {
      orb: { on: true, at: "centre" as "centre" | "left", size: 1, preset: "smoke", look: {} as Partial<OrbLook> },
      /** Only what runs, and what the dock itself has. */
      runningOnly: false,
      /** In their own colours, or as clear glass. */
      icons: "colour" as "colour" | "glass",
      /** Apps that share a tile (lib/auraGroups.ts). */
      groups: [] as AuraGroup[],
    },
    tintDark: "72, 72, 76",
    tintLight: "246, 246, 248",
    bounce: true,
  },
  /** Hot corners: rest the cursor in a screen corner. Actions: none, start,
   *  screensaver (clock; lockSaver = Windows' lock when it ends), lock, sleep
   *  (asks first), desktop, overview (ours), task-view (Windows'),
   *  notifications (our Notification Centre), controls, strip (desktops). */
  hotCorners: { lockSaver: true, tl: "screensaver" as HotCorner, tr: "start" as HotCorner, bl: "sleep" as HotCorner, br: "overview" as HotCorner, delayMs: 500 },
  topbar: {
    /** "window": open apps as tabs, signs one can drag (lib/names.ts, macBar). */
    look: "plain" as "plain" | "window",
    /** The Window Bar: its signs in order (null: as `items`), those of them at
     *  the left, whether it has tabs, and the order of the tabs (dock keys). */
    window: { items: null as StatusItem[] | null, left: [] as StatusItem[], tabs: true, order: [] as string[] },
    mode: "macbook" as "macbook" | "left" | "right" | "island" | "hidden",
    heightVh: 2.4,
    fontSize: 13.5,
    showAppName: true,
    textShadow: true,
    /** Frosted glass behind the bar on the desktop too (macOS 26: "Show menu bar
     *  background"). Off: transparent over the desktop, glass over windows. */
    background: false,
    /** "Hide": away until the cursor rests at the screen's edge (`reveal`), and
     *  away again `leave` ms after it has gone. Remembered; off again after Off
     *  and after a recovery (config.rs, show_all). The same for the dock. */
    away: { on: false, leave: 600 },
    /** UI System's own icon (Settings, On/Off) at the right of the top bar. */
    showUiSystem: true,
    items: ["privacy", "tray", "notifications", "controls", "bluetooth", "volume", "brightness", "wifi", "battery", "controlCenter", "clock"] as StatusItem[],
    clock: { showWeekday: true, showDate: true, showSeconds: false },
    /** Everything that drops down from the top bar (and the dock's menus):
     *  glass boxes. Size scales the contents; gap is the clear space below the
     *  bar (and from screen edges); radius the box's corner curve, rows inside
     *  follow it (concentric). */
    dropdown: { size: 1, gap: 10, blur: 24, opacity: 0.75, edge: 0.8, reflection: 0.6, radius: 16, shadow: 0.7 },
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
  /** The notch (docs/NOTCH_SPEC.md). */
  notch: {
    style: "attached" as NotchStyle,
    /** How the pages and their icons are arranged in it (lib/notch.ts, ARRANGE);
     *  "own": as the shape came. */
    layout: "own" as NotchArrange,
    /** When it is there: smart (hides from windows), always, sometimes (now
     *  and then), hover (only when called). */
    idle: "smart" as NotchIdle,
    /** Each style has its own size: closed w x h, open w x h (CSS px). */
    sizes: {
      attached: { w: 148, h: 30, openW: 560, openH: 260 } as NotchSize,
      floating: { w: 148, h: 30, openW: 560, openH: 260 } as NotchSize,
      side: { w: 148, h: 30, openW: 560, openH: 260 } as NotchSize,
      deck: { w: 148, h: 30, openW: 560, openH: 260 } as NotchSize,
      bead: { w: 148, h: 30, openW: 560, openH: 260 } as NotchSize,
      mac: { w: 104, h: 40, openW: 760, openH: 224 } as NotchSize,
      full: { w: 340, h: 30, openW: 900, openH: 210 } as NotchSize,
      drop: { w: 148, h: 30, openW: 560, openH: 260 } as NotchSize,
      prism: { w: 176, h: 30, openW: 560, openH: 260 } as NotchSize,
    },
    /** The battery and the time, then "hello", once at every start; all types. */
    hello: true,
    /** The living logo beside them, off at first. */
    helloLogo: false,
    /** Not used for `after` seconds: the closed notch shrinks to its eyes. */
    shrink: { on: false, after: 90 },
    /** The cut-out notch alone (lib/names.ts, macNotch): the tiles of its Home,
     *  what it shows closed while a song plays, and the battery's ring beside the
     *  time. */
    mac: { boards: BOARDS, closed: "song" as "song" | "time", battery: true },
    /** The wide notch alone (lib/full.ts): which four faces it has. */
    full: { faces: ["music", "timers", "alerts", "battery"] as string[] },
    /** Text and icons grow and shrink with it. */
    fit: true,
    /** 0 square, 1 as designed, 1.4 very round. */
    curves: 1,
    /** Dark like a display notch, or following Light and Dark. */
    look: "dark" as "dark" | "auto",
    /** 0 clear glass .. 1 solid. */
    tint: 0.78,
    blur: 24,
    /** Light along the lower edge, and the soft shadow, 0-1. */
    edge: 0.35,
    shadow: 0.8,
    /** Opening and closing speed. */
    speed: 1,
    hoverMs: 250,
    /** Rest at the top centre before a hidden notch comes out, and how deep
     *  that zone is (physical px). */
    revealMs: 400,
    zonePx: 8,
    /** "Hide" on Home: away until the cursor rests at the top centre for `show`
     *  ms, and away again `leave` ms after it has gone. Off after a recovery
     *  (config.rs, pin_notch). */
    away: { on: false, show: 150, leave: 600 },
    /** The closed notch's time and date. */
    clock: { hours: "auto", seconds: false, date: "short", face: "text", color: "accent" } as ClockLook,
    /** The little face beside the time. */
    face: { on: false, kind: "normal" as EyesKind, music: true, size: 1, brows: true, follow: false, moods: true, /** They take notice of clicks and the mouse. */ playful: true, color: "", /** Before the skies became backgrounds of the whole notch (paint.back): read once, below. */ back: "none" as SkyId },
    /** The colours of the drop's glass orb. */
    orb: { baseColor: "#dfe9ff", colorA: "#050a24", colorB: "#1f3f9e", colorC: "#7fb0ff" },
    /** While nobody touches it: the time or the date is gone for a moment, or
     *  the time moves aside for the eyes (lib/idle.ts). */
    activity: "normal" as Activity,
    /** A small sign beside the time while something plays. */
    songSign: false,
    /** The words of the song, from a folder of one's own (lyrics.rs). */
    lyrics: true,
    /** What stands beside the song on the Music page (lib/beside.ts). */
    music: { beside: "auto" as Beside },
    /** How much of the song has played: "aurora", soft light along the closed
     *  notch's bottom edge (views/notch/SongLine), or "wave", the player's line
     *  in flowing colours. */
    songLine: { on: true, style: "aurora" as "aurora" | "wave" },
    tiles: ["music", "search", "calendar", "notes", "clipboard", "shelf", "timers", "weather", "system", "screentime", "launch", "tools", "desktops", "alerts", "controls"] as NotchTile[],
    /** The buttons under Quick actions: ids of lib/quick.ts, nothing else. */
    quick: ["snip", "screensaver", "desktop", "off"] as string[],
    /** What may bring out a message, and "Notifications: the app's name only". */
    messages: { song: true, timer: true, battery: true, /** A device connects or leaves. */ devices: true, notices: true, nameOnly: false },
    /** Colours: "" keeps the look's own. Solid leaves no glass. */
    paint: {
      /** One of lib/backgrounds.ts, and a light of its own for each page on it. */
      back: "none" as BackId,
      pages: true,
      solid: false,
      /** The see-through materials (lib/material.ts): their tint ("" none, or a
       *  colour) and how foggy they are, 0 to 1. */
      hue: "",
      haze: 0.2,
      /** Clear glass: the background bends at the rim (lib/liquid), and how much. */
      lens: false,
      bend: 0.5,
      closed: "",
      open: "",
      gradient: "none",
      from: "#5b3df5",
      to: "#1f9fd8",
      /** The closed notch: "" or "none" (its own colour), "same" as open, one of
       *  lib/backgrounds.ts, or "to:<gradient>" (lib/colour.ts). */
      shut: "",
      /** Before there was `shut`: true is "same" until one is chosen. */
      gradientClosed: false,
      /** Accent of the music page: from the song's picture, or the accent. */
      art: true,
    },
    /** The picture behind it (backs.rs keeps it), which part of it, and how it
     *  is shown. Stays on this PC, also when a profile is exported. */
    picture: { id: "", x: 0.5, y: 0.5, zoom: 1, blur: 0, dim: 0.25, tint: "" },
    /** Moving background. */
    motion: { kind: "none" as "none" | "waves" | "flow" | "glow" | "beat", speed: 1, strength: 0.6, colors: ["#7d5cf5", "#2fb5e8", "#ef6bb1"], closed: false },
    /** Clipboard history: only when switched on, in memory unless `remember`. */
    clipboard: { on: false, keep: 15, remember: false, clearOnLock: false, maxMb: 5 },
    /** Weather asks the network (MET Norway) only when switched on and a city is
     *  picked. `place` is what was typed before there was a list to pick from. */
    weather: { on: false, place: "", /** Home. */ city: NO_CITY, more: [] as City[], units: "auto" as Units },
    /** Not used for this many minutes: it opens on Home, not on the last page. */
    home: { on: true, after: 2.5, /** "classic", a scene of its own, or "mix": a new one at random. */ scene: "classic" as "classic" | "mix" | SceneId },
    /** Screen time counts the app in front, on this PC only, when switched on. */
    screentime: { on: false },
    /** Which Claude Code projects changed lately (agents.rs): names and times. */
    agents: { on: false },
  },
  /** Live wallpaper (wallpaper/mod.rs reads the same keys and defaults). */
  wallpaper: {
    /** One of our scenes, or "video:<id>". */
    source: "aurora",
    /** Three colours; empty: the scene's own. */
    colors: [] as string[],
    speed: 1,
    fps: 30,
    detail: "auto" as "light" | "auto" | "full",
    show: "all" as "all" | "primary",
    desktop: true,
    saver: false,
    lock: false,
    sound: false,
    pauseCovered: true,
    pauseBattery: true,
    /** New videos larger or faster than this get a lighter copy (0: never). */
    maxHeight: 1440,
    maxFps: 60,
  },
  animations: { style: "spring" as "spring" | "smooth" | "snappy", speed: 1, reduceMotion: false },
  surfaces: { radius: 14, opacity: 0.78, blur: 40 },
  folders: { enabled: true, side: "right" as "right" | "left" },
  gestures: { grabDesktop: true, holdMs: 350 },
  /** Search launcher module: its hotkey (one of the choices in moduleStyles). */
  launcher: { hotkey: "alt+space" },
  /** App grid module. sign: the top bar's Windows sign opens it (else Windows'
   *  Start); hotkey "": none. */
  appGrid: { mode: "box" as "box" | "full", size: 1, sign: true, hotkey: "" as "" | "alt+space" | "ctrl+space" | "ctrl+alt+space" | "ctrl+shift+space" },
  /** Side panel module (lib/side.ts). apps: shortcuts the person added; they
   *  stay on this PC (uiprofile.rs). */
  side: { edge: "right" as "left" | "right", show: "always" as "always" | "hide", width: 300, quick: ["mic", "play", "snip", "desktop", "task-view", "lock"] as string[], apps: [] as { name: string; target: string }[] },
  /** Status wings module (lib/wings.ts). show: with the notch, always, or only
   *  while the cursor rests at the top edge. */
  /** Batteries of connected Bluetooth devices: only looked at (wireless.rs). */
  wireless: { on: true },
  wings: { show: "auto" as "auto" | "always" | "hide", left: ["mic", "sound"] as string[], right: ["network", "battery", "controls"] as string[], size: 1, gap: 10 },
  /** System monitor module: what it shows in the top bar. */
  monitor: { show: "both" as "both" | "cpu" | "memory" },
  /** Which modules are working (filled from config.modules by resolve; not a
   *  setting of its own). */
  active: activeMap(undefined),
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
  for (const k of Object.keys(defaults)) {
    // A value where a whole group belongs (a file changed by hand): the defaults
    // stay. Handed on as "undefined" it took the group away, and the page with it.
    const v = k in value ? pick(defaults[k], value[k]) : undefined;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** `settings` is what happens now (what a module that is off does is off too);
 *  `chosen` is what the person picked, whether its module is on or not: a page
 *  that shows a choice reads this, or it would say "Nothing" for a corner that
 *  has an action. */
export function resolve(config: Config, packs: PackInfo[]): { settings: Settings; chosen: Settings; pack: PackInfo | undefined } {
  const pack = packs.find((p) => p.id === config.theme) ?? packs.find((p) => p.id === "mac-classic");
  let s = merge(DEFAULTS, pick(DEFAULTS, pack?.theme ?? {}));
  // Recording, and asking the network, are the person's choice alone.
  const { clipboard, weather, screentime, agents } = DEFAULTS.notch;
  s = { ...s, notch: { ...s.notch, clipboard, weather, screentime, agents }, wallpaper: DEFAULTS.wallpaper };
  s = merge(s, pick(DEFAULTS, config.overrides ?? {}));
  // A type this version does not know (an edited file, a newer one's profile).
  const { id } = styleOf(s.notch.style);
  if (id !== s.notch.style) s = { ...s, notch: { ...s.notch, style: id } };
  // A dock that is not offered now: the floating one, and the choice stays saved.
  if (s.dock.style === "aura" && !auraOffered) s = { ...s, dock: { ...s.dock, style: "window" } };
  // Eyes that are gone (the owl) or not known here.
  if (besideOf(s.notch.music.beside) !== s.notch.music.beside) s = { ...s, notch: { ...s.notch, music: { beside: "auto" } } };
  if (eyesOf(s.notch.face.kind) !== s.notch.face.kind) s = { ...s, notch: { ...s.notch, face: { ...s.notch.face, kind: "normal" } } };
  // The sky behind the eyes is a background of the whole notch now. What was
  // chosen for the notch itself since then stays.
  const [old, chose] = [s.notch.face.back, (config.overrides as { notch?: { paint?: Json } } | undefined)?.notch?.paint];
  if (s.notch.face.on && old !== "none" && skyOf(`sky:${old}`)) {
    const sky = `sky:${old}` as BackId;
    s = { ...s, notch: { ...s.notch, paint: { ...s.notch.paint, back: chose?.back === undefined ? sky : s.notch.paint.back, shut: chose?.shut === undefined ? sky : s.notch.paint.shut } } };
  }
  // "hello" was the cut-out notch's alone: who switched it off there keeps it off.
  const saved = (config.overrides as { notch?: { hello?: unknown; mac?: { hello?: unknown } } } | undefined)?.notch;
  if (saved?.mac?.hello === false && saved.hello === undefined) s = { ...s, notch: { ...s.notch, hello: false } };
  // "On the closed notch too" became a choice of its own.
  if (s.notch.paint.gradientClosed && !s.notch.paint.shut) s = { ...s, notch: { ...s.notch, paint: { ...s.notch.paint, shut: "same" } } };
  // "Edge glow" and the looks before it became the aurora.
  if (s.notch.songLine.style !== "wave" && s.notch.songLine.style !== "aurora") s = { ...s, notch: { ...s.notch, songLine: { ...s.notch.songLine, style: "aurora" } } };
  // The Windows sign is always at the left, so "Right" looks as "Full width" does.
  if (s.topbar.mode === "right") s = { ...s, topbar: { ...s.topbar, mode: "macbook" } };
  // A module that is off has its settings switched off here: every view follows.
  return { settings: applyModules(s, present(config.modules, config.held)), chosen: s, pack };
}

export type Live = { config: Config; packs: PackInfo[]; settings: Settings; chosen: Settings; pack: PackInfo | undefined };

/** Write one setting of the active pack (kept as an override). */
export function setOverride(path: string[], value: unknown) {
  let patch: unknown = value;
  for (const k of [...path].reverse()) patch = { [k]: patch };
  return ipc.setConfig({ overrides: patch });
}

/** Settings that follow every change made in Settings, live. */
export function useLive(): Live | null {
  const [live, setLive] = useState<Live | null>(null);
  useEffect(() => {
    let packs: PackInfo[] = [];
    let alive = true;
    // The page's theme switches are set before the state changes: views read
    // them while rendering (dataset.theme), so setting them in an effect after
    // the render left every open window one change behind (Light showed Dark).
    const apply = (config: Config) => {
      if (!alive) return;
      const r = resolve(config, packs);
      applyCssVars(r.settings);
      setLive({ config, packs, ...r });
    };
    Promise.all([ipc.config(), ipc.packs()]).then(([c, p]) => {
      packs = p;
      apply(c);
    });
    const un = on<Config>("config-changed", async (c) => {
      packs = await ipc.packs();
      apply(c);
    });
    // Auto follows Windows' light/dark while UI System runs: everything redraws.
    const m = matchMedia("(prefers-color-scheme: dark)");
    const flip = () =>
      setLive((l) => {
        if (l) applyCssVars(l.settings);
        return l ? { ...l } : l;
      });
    m.addEventListener("change", flip);
    // Another scaling: the lines are whole pixels again.
    const lines = () => Object.entries(hairlines(devicePixelRatio)).forEach(([k, v]) => document.documentElement.style.setProperty(k, v));
    addEventListener("resize", lines);
    return () => {
      alive = false;
      un.then((f) => f());
      m.removeEventListener("change", flip);
      removeEventListener("resize", lines);
    };
  }, []);
  return live;
}

/** Accent, text scale and motion speed as CSS variables on :root. */
export function applyCssVars(s: Settings) {
  const r = document.documentElement.style;
  r.setProperty("--uis-accent", s.appearance.accent);
  // Behind white words: the same colour, only as much darker as they need.
  const c = rgb(s.appearance.accent);
  r.setProperty("--uis-accent-fill", c ? hex(readable(c, [255, 255, 255])) : s.appearance.accent);
  for (const [k, v] of Object.entries(hairlines(devicePixelRatio))) r.setProperty(k, v);
  r.setProperty("--uis-text-scale", String(s.appearance.textScale));
  r.setProperty("--uis-speed", String(s.animations.reduceMotion ? 0 : 1 / s.animations.speed));
  const dark = s.appearance.mode === "dark" || (s.appearance.mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.contrast = s.appearance.increaseContrast ? "more" : "normal";
  document.documentElement.dataset.transparency = s.appearance.reduceTransparency ? "reduced" : "normal";
  document.documentElement.dataset.shapes = s.appearance.differentiateWithoutColor ? "on" : "off";
}

type Rgba = [number, number, number, number];
/** The same, from the switches applyCssVars put on the page (any view). */
export function a11yGlassPage(tint: Rgba, stroke: Rgba) {
  const d = document.documentElement.dataset;
  return a11yGlass({ appearance: { ...DEFAULTS.appearance, increaseContrast: d.contrast === "more", reduceTransparency: d.transparency === "reduced" } }, tint, stroke);
}
/** Glass after the accessibility switches: Reduce Transparency makes it
 *  nearly solid; Increase Contrast thickens it and brightens its edge. */
export function a11yGlass(s: Pick<Settings, "appearance">, tint: Rgba, stroke: Rgba): { tint: Rgba; stroke: Rgba } {
  const t: Rgba = [...tint];
  const k: Rgba = [...stroke];
  if (s.appearance.reduceTransparency) t[3] = Math.max(t[3], 0.94);
  if (s.appearance.increaseContrast) {
    t[3] = Math.min(1, t[3] + 0.2);
    k[3] = Math.min(1, k[3] + 0.3);
  }
  return { tint: t, stroke: k };
}
