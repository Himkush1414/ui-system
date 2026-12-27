// The dock: real running and pinned apps, distance-based magnification,
// running dots, tooltips, launch bounce, right-click menus, drag to reorder,
// Recycle Bin. See docs/DESIGN_SPEC.md §1.
//
// Per-frame work is imperative: a requestAnimationFrame loop writes GPU
// transforms straight to the item elements, and runs only while something moves
// (hover, the enter/exit ramp, a bounce). React re-renders only when the item
// list changes.

import { useCells } from "./parts/Rings";
import type { Shown } from "../lib/batteries";
import { soft } from "../lib/shape";
import { MOTION, css } from "../lib/motion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ipc, on, onOwn, type Foreground, type Pin, type PowerState, type RecycleState, type RunningApp, type ViewMonitor } from "../lib/ipc";
import { a11yGlass, applyCssVars, setOverride, useLive, type Settings } from "../lib/settings";
import { iconUrl, useIcon, useIconFit, type IconFit } from "../lib/icons";
import { IconArt } from "./parts/IconArt";
import { DOCK_WIDGETS, ON_TILE, PRO_WIDGETS, TIP_MAX_W, family, floats, geometry, onWallpaper, partsOf, plainIcons, widgetRow, widgetsOf, type DockMark, type DockStyle, type DockWidget, type IconLook } from "../lib/dock";
import { rgb } from "../lib/colour";
import AuraDock from "./AuraDock";
import { TrashIcon } from "./parts/TrashIcon";
import { DockWidgets } from "./parts/DockWidgets";
import { WhoBadge } from "./parts/WhoBadge";
import { usePower } from "../lib/shellHooks";
import { HELD_MS, arrange, isDrag, moved, pinsAs, places, putIn, remember, slotAt, type Place } from "../lib/reorder";
import { groupByProfile, isBrowser, matched, shortName, telling, windowName } from "../lib/profiles";
import type { BrowserProfile } from "../lib/ipc";
import { APP_NAME, logoAt } from "../lib/brand";
import type { DockAppMenu } from "./Popup";

export type AppItem = { kind: "app"; key: string; name: string; icon: string; target: string | null; pinned: boolean; app: RunningApp | null; /** One window of a browser: whose it is, and whether it is not the first. */ of?: { key: string; name: string }; extra?: boolean; /** Its browser profile. */ who?: BrowserProfile };
export type Item = AppItem | { kind: "separator"; key: string } | { kind: "trash"; key: string; name: string } | { kind: "uis"; key: string; name: string };

// Magnification grows and shrinks on a critically damped spring (no overshoot):
// x(t) = target + (c1 + c2 t) e^(-w t). w = 42 /s fits the video's frame-counted
// grow (40 -> 16 px over ~110 ms, DESIGN_SPEC §13.2); the velocity carries over
// when the target changes, so leaving and re-entering never jerks. glass.rs runs
// the same formula for the glass ends.
const SPRING_W = 42;
/** Position and velocity of the spring `t` s after it was (re)started. */
function spring(from: number, v0: number, target: number, t: number, w: number): [number, number] {
  const c1 = from - target;
  const c2 = v0 + w * c1;
  const e = Math.exp(-w * t);
  return [target + (c1 + c2 * t) * e, (c2 - w * (c1 + c2 * t)) * e];
}
/** Settled: closer than 1/1000 and nearly still (then it snaps to the target). */
const springDone = (x: number, v: number, target: number) => Math.abs(x - target) < 1e-3 && Math.abs(v) < 0.05;
const BOUNCE_MS = 700;
const BOUNCE_MAX = 12;
/** How long "Undo" is there after something was taken off the dock. */
const UNDO_MS = 7000;
const SLIDE_TAU_MS = 55; // exponential slide: ≈ 220 ms to settle
const PUFF_MS = 200;
/** In the hand: over the others, with a shadow under it. */
function lifted(el: HTMLElement, on: boolean) {
  if (on === (el.dataset.held === "1")) return;
  if (on) {
    el.dataset.held = "1";
    el.style.zIndex = "5";
    el.style.filter = "drop-shadow(0 8px 18px rgba(0,0,0,.35))";
  } else {
    delete el.dataset.held;
    el.style.removeProperty("z-index");
    el.style.removeProperty("filter");
    el.style.removeProperty("backdrop-filter");
  }
}


function useMonitor(): ViewMonitor | null {
  const [m, setM] = useState<ViewMonitor | null>(null);
  useEffect(() => {
    ipc.monitor().then(setM);
    const un = on("displays-changed", () => ipc.monitor().then(setM));
    return () => void un.then((f) => f());
  }, []);
  return m;
}

/** Packaged and web apps are launched (and pinned) by their AppUserModelID. */
const isPackaged = (a: RunningApp) => !!a.aumid && (a.aumid.includes("!") || a.aumid.includes("_crx_"));

/** Recycle Bin contents, pushed by the hub whenever they change. */
function useRecycle(): RecycleState | null {
  const [r, setR] = useState<RecycleState | null>(null);
  useEffect(() => {
    ipc.recycle().then(setR);
    const un = on<RecycleState>("recycle-changed", setR);
    return () => void un.then((f) => f());
  }, []);
  return r;
}

/** Pinned items in the user's order, then running apps that are not pinned. */
export function buildItems(all: Pin[], apps: RunningApp[], s: Settings, widgets: string[], who: Who): Item[] {
  const byKey = new Map(apps.map((a) => [a.key, a]));
  // What is in the folder is there, not here; in another style it is back.
  const inside = new Set(widgets.includes("folder") ? partsOf(s.dock).folder.map((p) => p.key) : []);
  const pins = all.filter((p) => !inside.has(p.key));
  const items: Item[] = pins.map((p) => ({ kind: "app", key: p.key, name: p.name, icon: p.icon, target: p.target, pinned: true, app: byKey.get(p.key) ?? null }));
  const pinned = new Set(pins.map((p) => p.key));
  for (const a of apps) {
    if (pinned.has(a.key) || inside.has(a.key)) continue;
    const packaged = isPackaged(a);
    items.push({ kind: "app", key: a.key, name: a.name, icon: packaged ? a.aumid! : (a.exe ?? a.key), target: packaged ? `shell:AppsFolder\\${a.aumid}` : a.exe, pinned: false, app: a });
  }
  // One icon for each window of a browser: its title is that of the tab in front.
  // (Windows tells windows, not tabs; what is in a browser is never read.)
  if (family(s.dock.style) && partsOf(s.dock).perWindow)
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind !== "app" || !it.app || !isBrowser(it.app.exe) || !it.app.windows.length) continue;
      const app = it.app;
      // In a steady order, whichever was used last.
      const wins = [...app.windows].sort((a, b) => a.hwnd - b.hwnd);
      items.splice(i, 1, ...wins.map((w, k): AppItem => ({ ...it, key: k ? `${it.key}#${w.hwnd}` : it.key, name: wins.length > 1 ? windowName(w.title, it.name, who.get(w.hwnd)?.name) : it.name, app: { ...app, windows: [w] }, of: { key: it.key, name: it.name }, extra: k > 0, who: who.get(w.hwnd) })));
    }
  // UI System itself: Settings and the On/Off switch are always one click away,
  // even while Windows' own taskbar is hidden.
  if (s.dock.showUiSystem) items.push({ kind: "uis", key: "§uis", name: APP_NAME });
  if (s.dock.showTrash) {
    if (s.dock.showSeparator) items.push({ kind: "separator", key: "§separator" });
    items.push({ kind: "trash", key: "§trash", name: "Recycle Bin" });
  }
  return items;
}

const NO_PINS: Pin[] = [];
/** What was closed a moment ago and is not kept in the dock: the newest four.
 *  In memory only; nothing about it is written anywhere. */
function useRecent(apps: RunningApp[], pins: Pin[], on: boolean): Pin[] {
  const before = useRef<RunningApp[]>([]);
  const [gone, setGone] = useState<Pin[]>([]);
  useEffect(() => {
    if (!on) return void ((before.current = []), setGone((g) => (g.length ? [] : g)));
    const now = new Set(apps.map((a) => a.key));
    const left = before.current.filter((a) => !now.has(a.key)).map((a): Pin => {
      const packaged = isPackaged(a);
      return { key: a.key, name: a.name, icon: packaged ? a.aumid! : (a.exe ?? a.key), target: packaged ? `shell:AppsFolder\\${a.aumid}` : (a.exe ?? a.key) };
    });
    before.current = apps;
    if (left.length) setGone((g) => [...left, ...g.filter((p) => !left.some((x) => x.key === p.key))].slice(0, 8));
  }, [apps, on]);
  return useMemo(() => gone.filter((p) => !apps.some((a) => a.key === p.key) && !pins.some((x) => x.key === p.key)).slice(0, 4), [gone, apps, pins]);
}

export type Who = Map<number, BrowserProfile>;
export const NOBODY: Who = new Map();
/** Whose browser windows these are: the name and picture each window gives the
 *  taskbar (profiles.rs), or the name in its title. The switch for it is the dock's
 *  own (an icon for each browser window); the module "Browser profile menu" is only
 *  the list a click opens, and without it there were no pictures here at all. A new window has them a
 *  moment after it opened, so it is asked again a few times. */
function useWho(apps: RunningApp[], on: boolean): Who {
  const [who, setWho] = useState<Who>(NOBODY);
  const asked = useRef(new Map<number, number>());
  const [again, setAgain] = useState(0);
  const wins = on ? apps.filter((a) => isBrowser(a.exe)).flatMap((a) => a.windows) : [];
  const sig = wins.map((w) => `${w.hwnd}`).join();
  useEffect(() => {
    if (!on) return (asked.current.clear(), setWho(NOBODY));
    const open = new Set(wins.map((w) => w.hwnd));
    for (const h of asked.current.keys()) if (!open.has(h)) asked.current.delete(h);
    const missing = [...open].filter((h) => !who.has(h) && (asked.current.get(h) ?? 0) < 4);
    if (!missing.length) return;
    let alive = true;
    let t = 0;
    void ipc.windowProfiles(missing).then((got) => {
      if (!alive) return;
      for (const h of missing) asked.current.set(h, (asked.current.get(h) ?? 0) + 1);
      const found = missing.flatMap((h, i): [number, BrowserProfile][] => (got[i] ? [[h, got[i]!]] : []));
      if (found.length) setWho((m) => new Map([...m].filter(([h]) => open.has(h)).concat(found)));
      if (found.length < missing.length) t = window.setTimeout(() => setAgain((n) => n + 1), 1500);
    }, () => {});
    return () => ((alive = false), clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, on, again]);
  if (!on) return NOBODY;
  const all: Who = new Map();
  for (const a of apps) {
    if (!isBrowser(a.exe)) continue;
    matched(a.windows, a.windows.map((w) => who.get(w.hwnd) ?? null)).forEach((f, i) => f.who && telling(f.who) && all.set(a.windows[i].hwnd, f.who));
  }
  return all;
}

export default function Dock() {
  const live = useLive();
  const mon = useMonitor();
  const [apps, setApps] = useState<RunningApp[]>([]);
  const [fg, setFg] = useState<Foreground | null>(null);
  const [pins, setPins] = useState<Pin[] | null>(null);
  const recycle = useRecycle();
  const power = usePower();
  const cells = useCells(power, !!live?.settings.wireless.on);

  useEffect(() => {
    ipc.tracker().then(([a, f]) => {
      setApps(a);
      setFg(f);
    });
    const u1 = on<RunningApp[]>("apps-changed", setApps);
    const u2 = on<Foreground>("foreground-changed", setFg);
    return () => {
      u1.then((f) => f());
      u2.then((f) => f());
    };
  }, []);

  // Pins: the user's saved list, or (first run) their own taskbar pins, saved.
  useEffect(() => {
    if (!live) return;
    if (live.config.pinned) setPins(live.config.pinned);
    else ipc.pinnedDefaults().then((p) => ipc.setConfig({ pinned: p }));
  }, [live?.config.pinned]);

  useEffect(() => {
    if (live) applyCssVars(live.settings);
  }, [live?.settings]);

  // What was just dropped shows at once; the settings follow a moment later.
  const [ahead, setAhead] = useState<Change | null>(null);
  const saves = useRef(0);
  const settings = useMemo((): Settings | undefined => {
    const s = live?.settings;
    if (!s || !ahead) return s;
    const kind = s.dock.style === "pro" ? "pro" : "window";
    return { ...s, dock: { ...s.dock, ...(ahead.order ? { order: ahead.order } : {}), [kind]: { ...s.dock[kind], ...ahead.widgets } } };
  }, [live, ahead]);
  const shown = ahead?.pins ?? pins;
  const change = useCallback((c: Change) => {
    const kind = settings?.dock.style === "pro" ? "pro" : "window";
    const n = ++saves.current;
    setAhead((a) => ({ ...a, ...c }));
    const done = () => void (n === saves.current && setAhead(null));
    const dock = { ...(c.order ? { order: c.order } : {}), ...(c.widgets ? { [kind]: c.widgets } : {}) };
    // Not saved: the dock goes back to what the settings say.
    ipc.setConfig({ ...(c.pins ? { pinned: c.pins } : {}), overrides: { dock } }).then(() => setTimeout(done, 400), done);
  }, [settings?.dock.style]);

  const own = live && family(live.settings.dock.style) && partsOf(live.settings.dock).perWindow;
  const who = useWho(apps, !!own);
  const recent = useRecent(apps, shown ?? NO_PINS, live?.settings.dock.style === "pro" && live.settings.dock.pro.widgets.includes("recent"));

  if (!live || !settings || !mon || !pins || !shown || !live.settings.dock.enabled) return null;
  if (live.settings.dock.style === "aura") return <AuraDock settings={live.settings} mon={mon} apps={apps} pins={pins} fg={fg} power={power} trashItems={recycle?.items ?? 0} who={who} />;
  const widgets = widgetsOf(settings.dock, cells.length > 0);
  const items = arrange(buildItems(shown, apps, settings, widgets, who), places(settings.dock.order));
  return <DockSurface cells={cells} recent={recent} settings={settings} mon={mon} items={items} widgets={widgets} power={power} apps={apps} pins={shown} fg={fg} trashItems={recycle?.items ?? 0} change={change} />;
}

/** What a drag changes, and what Undo gives back. */
type Change = { pins?: Pin[]; order?: Place[]; widgets?: { widgets?: DockWidget[]; widgetOrder?: DockWidget[] } };
/** "Undo", shown where something was taken off. */
type Undo = { say: string; back: Change; main: number };

type Drag = {
  /** An item of the dock, or a widget (`key` is its name then). */
  what: "item" | "widget"; key: string; pointerId: number; touch: boolean;
  /** What was pressed holds the pointer until it is a drag. */
  el: Element; at: number; timer: number;
  startMain: number; startCross: number; main: number; cross: number;
  /** Where in it it was taken: from its middle, and from its foot. */
  grabMain: number; grabCross: number;
  active: boolean; outside: boolean; /** Held over the folder. */ into: boolean; slot: number;
};

function DockSurface(props: { cells: Shown[]; recent: Pin[]; settings: Settings; mon: ViewMonitor; items: Item[]; widgets: DockWidget[]; power: PowerState | null; apps: RunningApp[]; pins: Pin[]; fg: Foreground | null; trashItems: number; change: (c: Change) => void }) {
  const { settings, mon, items, widgets, power, apps, pins, fg, trashItems, change } = props;
  const iconCount = items.filter((i) => i.kind !== "separator").length;
  const sepCount = items.length - iconCount;
  const dpr = window.devicePixelRatio || 1;
  const g = useMemo(() => geometry(settings, mon, iconCount, sepCount, dpr, widgets.includes("battery")), [settings, mon, iconCount, sepCount, dpr, widgets.includes("battery")]);
  const pos = settings.dock.position;
  const horizontal = pos === "bottom";
  const W = horizontal ? mon.width : g.zoneH;
  const H = horizontal ? g.zoneH : mon.height;
  const mainLen = horizontal ? mon.width : mon.height;

  /** Icons arrive one after another once their pictures are there and the dock
   *  can be seen, and again when another way to arrive is picked. (They began
   *  with the page, before either: nobody ever saw it.) 0: not yet. */
  const [wave, setWave] = useState(0);
  const waveAt = useRef(0);
  const { appear } = settings.dock.icons;
  useEffect(() => {
    let alive = true;
    let t = 0;
    const go = () => {
      if (!alive) return;
      waveAt.current = performance.now();
      setWave((w) => w + 1);
    };
    if (waveAt.current) go();
    else {
      const pictures = items.map((it) => (it.kind === "app" ? iconUrl(it.icon) : null));
      // One picture that never comes must not keep the others away.
      void Promise.race([Promise.allSettled(pictures), new Promise((r) => (t = window.setTimeout(r, 1500)))]).then(() => requestAnimationFrame(() => requestAnimationFrame(go)));
    }
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appear]);
  const bar = settings.dock.style === "bar";
  const itemEls = useRef<(HTMLDivElement | null)[]>([]);
  const dotEls = useRef<(HTMLDivElement | null)[]>([]);
  const glassEl = useRef<HTMLDivElement>(null);
  const leadEl = useRef<HTMLDivElement>(null);
  const folderEl = useRef<HTMLButtonElement>(null);
  const tipEl = useRef<HTMLDivElement>(null);
  const gapEl = useRef<HTMLDivElement>(null);
  const rootEl = useRef<HTMLDivElement>(null);
  const undoEl = useRef<HTMLDivElement>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const row = useMemo(() => widgetRow(settings.dock, widgets.includes("battery"), g.dockH, dpr), [settings.dock, widgets.join(), g.dockH, dpr]);

  const itemsNow = useRef(items);
  itemsNow.current = items;
  /** Nothing in the hand any more (the pointer part below). */
  const letGoRef = useRef<(put?: boolean) => void>(() => {});

  // Animation state (mutable, read by the frame loop).
  const st = useRef({
    pointer: null as number | null, // main-axis pointer position
    cross: 0,
    hovering: false,
    amount: 0,
    rampFrom: 0,
    rampVel: 0,
    rampStart: 0,
    rampTarget: 0,
    raf: 0,
    hovered: -1,
    bounces: new Map<string, { start: number; stopAt: number | null }>(),
    menu: false, // a context menu is open: hold the hover state
    closedMenu: null as { key: string; at: number } | null,
    drag: null as Drag | null,
    cur: new Map<string, number>(), // last drawn main-axis centre per item
    len: new Map<string, number>(), // its drawn size
    up: new Map<string, number>(), // how far it is above its place (after a drag)
    left: new Map<string, number>(), // each widget's drawn left, from the start of the glass
    glass: null as [number, number] | null, // last drawn glass start, length
    last: 0, // time of the previous frame (for the slide)
    sliding: false,
    /** Something dragged in from another program: where it is, along the dock. */
    guest: null as { main: number; slot: number } | null,
    /** Where the last one was let go, or left. */
    guestWas: { main: 0, slot: 0 },
    puff: null as { key: string; start: number; /** When it is gone. */ then?: () => void } | null,
    suppressClick: false,
    undo: null as [number, number, number, number] | null, // where "Undo" is
    window: false, // a window touches the dock's area (from Rust)
    covered: false, // that, or "Hide" is on: it slides away
    revealed: false, // the cursor brought the dock out over that window
    hidden: false, // currently slid away
    hideTimer: 0,
    hideDone: false, // the slide-away has finished
    slideUntil: 0, // sliding back in until then
    slideTimer: 0,
  });

  // Rest widths along the main axis.
  const widths = useMemo(() => items.map((it) => (it.kind === "separator" ? g.sepW : g.s)), [items, g]);
  // No gap on either side of the separator (its width carries its margins).
  const gapAfter = useCallback((a: Item | undefined, b: Item | undefined) => (!a || !b || a.kind === "separator" || b.kind === "separator" ? 0 : g.pitchGap), [g]);
  const restLen = useMemo(() => widths.reduce((a, b) => a + b, 0) + items.reduce((t, it, i) => t + gapAfter(it, items[i + 1]), 0) + 2 * g.pad + g.lead, [widths, items, g, gapAfter]);
  const restStart = (mainLen - restLen) / 2;
  const maxSize = g.s * g.M;
  /** A line of about one pixel: whole ones of the screen. */
  const thin = Math.max(1, Math.round(dpr)) / dpr;

  // Place the window: a strip along the dock edge. The dock never reserves
  // screen space and never moves or resizes other windows; only the top bar does.
  useEffect(() => {
    if (pos === "bottom") ipc.place(0, mon.height - g.zoneH, mon.width, g.zoneH);
    else if (pos === "left") ipc.place(0, 0, g.zoneH, mon.height);
    else ipc.place(mon.width - g.zoneH, 0, g.zoneH, mon.height);
  }, [pos, g.zoneH, mon]);

  // Where a mark goes: its box is always `mark.size` across, on whole pixels of
  // the display (while moving, only across the dock).
  const markAt = useCallback(
    (x: number, y: number, still: boolean) => {
      const half = g.mark.size / 2;
      const snap = (v: number, now: boolean) => (now ? Math.round((v - half) * dpr) / dpr : v - half);
      return `translate3d(${snap(x, still || !horizontal)}px, ${snap(y, still || horizontal)}px, 0)`;
    },
    [g, dpr, horizontal],
  );

  // Map (main, cross-from-edge) to window coordinates.
  const toXY = useCallback(
    (main: number, crossFromEdge: number): [number, number] =>
      pos === "bottom" ? [main, H - crossFromEdge] : pos === "left" ? [crossFromEdge, main] : [W - crossFromEdge, main],
    [pos, W, H],
  );

  // Click-through everywhere except what is drawn: the frame loop sends the
  // glass rectangle (plus the tooltip while it shows) whenever it changes.
  // Only an active drag claims the whole strip (the pointer is captured then).
  type Rect = [number, number, number, number];
  const stripRef = useRef<Rect>([0, 0, 0, 0]);
  const toEdgeRef = useRef((r: Rect): Rect => r);
  // "Send the region again": never equal to a real key. (It was "", which is
  // also the key of the empty region, so a slid-away dock never sent it and
  // kept an invisible rectangle over the bottom of the windows below.)
  const RESEND = "§resend";
  const lastHit = useRef(RESEND);
  const sendHit = useCallback((rects: Rect[]) => {
    // Slid away: nothing is clickable (a window's edge pixels stay usable); the
    // cursor resting at the screen edge is noticed natively (edges.rs).
    if (st.current.hidden && st.current.hideDone) rects = [];
    // Brought out over a window from the screen edge: the gap between the glass
    // and the edge belongs to the dock too, or the cursor at the edge falls through.
    else if (st.current.revealed && rects.length) rects = [toEdgeRef.current(rects[0]), ...rects.slice(1)];
    if (rects.length && st.current.undo) rects = [...rects, st.current.undo];
    const key = rects.map((r) => r.map((v) => Math.round(v)).join(",")).join(";");
    if (key === lastHit.current) return;
    lastHit.current = key;
    ipc.hit(rects);
  }, []);
  /** Window rect for a span along the dock and a range of distance from the screen edge. */
  const band = useCallback(
    (start: number, len: number, from: number, to: number): Rect =>
      pos === "bottom" ? [start, H - to, len, to - from] : pos === "left" ? [from, start, to - from, len] : [W - to, start, to - from, len],
    [pos, W, H],
  );
  toEdgeRef.current = ([x, y, w, h]: Rect): Rect => (pos === "bottom" ? [x, y, w, H - y] : pos === "left" ? [0, y, x + w, h] : [x, y, W - x, h]);
  // The two regions: the glass at rest, and while active (hovered, magnifying,
  // bouncing) everything the dock can draw: the glass at full extension, icons
  // risen above it and the tooltip. Switching between them happens on enter and
  // after the exit animation, never per frame (each change is a native call).
  // At rest the region also holds the soft shadow: 10 px along the dock, down to
  // 9 px towards the screen edge (light from above), 4 px on the open side.
  const restRect = useMemo(() => {
    if (bar) return band(0, mainLen, 0, g.dockH);
    const sh = settings.dock.shadow > 0 ? 1 : 0;
    return band(restStart - 10 * sh, restLen + 20 * sh, Math.max(0, g.margin - 9 * sh), g.margin + g.dockH + 4 * sh);
  }, [band, restStart, restLen, g, settings.dock.shadow, bar, mainLen]);
  const activeRect = useMemo(() => {
    if (bar) return band(0, mainLen, 0, g.hoverH);
    const ext = Math.max((g.M - 1) * (g.s + g.pitchGap) * g.reach * 0.5, 0) + 90; // + room for a long tooltip at an end
    return band(restStart - ext, restLen + 2 * ext, g.margin, g.margin + g.hoverH);
  }, [band, restStart, restLen, g, bar, mainLen]);

  // ---------------------------------------------------------------- smart hide
  // The dock stays out while no window touches its area. When one does it
  // slides away; the cursor at that screen edge brings it out over the window,
  // and it slides away again when the cursor leaves.
  const wrapEl = useRef<HTMLDivElement>(null);
  const restArea = bar ? band(0, mainLen, 0, g.dockH) : band(restStart, restLen, 0, g.margin + g.dockH);
  stripRef.current = bar ? band(0, mainLen, 0, 2) : band(restStart, restLen, 0, 2);
  const origin: [number, number] = pos === "bottom" ? [0, mon.height - H] : pos === "left" ? [0, 0] : [mon.width - W, 0];
  const areaKey = [...restArea, ...origin].map(Math.round).join(",");
  const edgeStrip = (): Rect => {
    const [x, y, w, h] = stripRef.current;
    return [x + origin[0], y + origin[1], w, h];
  };
  // Tell the top bar on this monitor when the dock is out because of the
  // cursor (it comes out too) and while the pointer is on it (it stays).
  const lastHold = useRef("");
  const syncHold = () => {
    const S = st.current;
    const hold = { mon: mon.index, revealed: S.revealed && !S.hidden, active: S.revealed || S.hovering || S.menu };
    const key = JSON.stringify(hold);
    if (key === lastHold.current) return;
    lastHold.current = key;
    ipc.broadcast("dock-hold", hold);
  };
  const syncHoldRef = useRef(syncHold);
  syncHoldRef.current = syncHold;
  useEffect(() => {
    const [x, y, w, h] = restArea;
    ipc.dockArea(x + origin[0], y + origin[1], w, h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey]);
  // Something dragged over the dock (an app, a file) can be let go there. Only
  // while the dock is seen: where it hides, windows have their own drops.
  const { pin: dropPins } = settings.dock.reorder;
  const takeDrops = () => {
    const on = dropPins && !st.current.hidden;
    const [x, y, w, h] = restArea;
    const area: Rect = [x + origin[0], y + origin[1], w, h];
    void ipc.dropArea(on ? area : null);
    ipc.edgeWatch("dock-drag", on ? area : null, 30, false, undefined, undefined, true);
  };
  useEffect(() => {
    takeDrops();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, dropPins]);
  useEffect(() => () => (void ipc.dropArea(null), void ipc.edgeWatch("dock-drag", null)), []);
  const applyHidden = useCallback(() => {
    const S = st.current;
    const hide = S.covered && !S.revealed && !S.hovering && !S.menu && !S.drag?.active && !S.guest && !S.undo;
    if (hide === S.hidden) return;
    S.hidden = hide;
    S.hideDone = false;
    clearTimeout(S.slideTimer);
    // Slide the icons (CSS) and the native glass together: same distance,
    // duration and curve. The window region shrinks to the edge strip only once
    // the slide has finished, or it would cut the animation off.
    const off = g.margin + g.dockH + (g.M - 1) * g.s + 12; // fully past the edge
    const [dx, dy] = !hide ? [0, 0] : pos === "bottom" ? [0, off] : pos === "left" ? [-off, 0] : [off, 0];
    const reduce = settings.animations.reduceMotion;
    const way = hide ? MOTION.hide : MOTION.show;
    const ms = Math.round(way.ms / settings.animations.speed);
    const el = wrapEl.current;
    if (el) {
      el.style.transition = reduce ? `opacity ${ms}ms ease` : `transform ${ms}ms ${css(way.curve)}`;
      if (reduce) el.style.opacity = hide ? "0" : "1";
      else el.style.transform = hide ? `translate3d(${dx}px, ${dy}px, 0)` : "none";
    }
    if (reduce) {
      // No motion: the glass goes when the icons have faded out, and comes back at once.
      if (!hide) ipc.glassSlide(0, 0, 0, way.curve);
    } else ipc.glassSlide(dx, dy, ms, way.curve);
    // No tooltip until the dock has arrived.
    S.slideUntil = hide ? 0 : performance.now() + ms;
    if (!hide) S.slideTimer = window.setTimeout(() => kickRef.current(), ms + 10);
    if (hide)
      S.slideTimer = window.setTimeout(() => {
        if (!S.hidden) return;
        if (reduce) ipc.glassSlide(dx, dy, 0, way.curve);
        S.hideDone = true;
        lastHit.current = RESEND;
        ipc.edgeWatch("dock", edgeStrip(), settings.reveal.dockDelayMs, false, pos, settings.reveal.zonePx);
        kickRef.current();
      }, ms + 20);
    if (!hide) ipc.edgeWatch("dock", null);
    takeDrops();
    syncHoldRef.current();
    lastHit.current = RESEND;
    kickRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, pos, settings.animations.reduceMotion, settings.animations.speed, settings.reveal.dockDelayMs, settings.reveal.zonePx, areaKey, dropPins]);
  const kickRef = useRef<() => void>(() => {});
  const { on: awayOn, leave: awayLeave } = settings.dock.away;
  const { stay } = settings.dock;
  useEffect(() => {
    const S = st.current;
    const set = (c: boolean) => {
      S.window = c;
      S.covered = !stay && (c || awayOn);
      if (!S.covered) S.revealed = false;
      applyHidden();
    };
    set(S.window);
    let heard = false; // the event is newer than the reply if it arrives first
    ipc.dockCovered().then((c) => heard || set(c));
    const un = onOwn<boolean>("dock-covered", (c) => ((heard = true), set(c)));
    // The cursor rested at the screen edge: come out over the window.
    const unHit = onOwn<string>("edge-hit", (id) => {
      if (id !== "dock" || !S.hidden) return;
      S.revealed = true;
      applyHidden();
    });
    // It left the edge strip: if it did not come onto the dock, go again.
    const unLeft = onOwn<string>("edge-left", (id) => {
      if (id === "dock" || id === "dock-drag") setTimeout(() => maybeLeaveRef.current(), 30);
    });
    return () => {
      for (const u of [un, unHit, unLeft]) void u.then((f) => f());
    };
  }, [applyHidden, awayOn, stay]);
  // Hidden and the strip moved (dock resized, settings): watch the new one.
  useEffect(() => {
    const S = st.current;
    if (S.hidden && S.hideDone) ipc.edgeWatch("dock", edgeStrip(), settings.reveal.dockDelayMs, false, pos, settings.reveal.zonePx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, settings.reveal.dockDelayMs]);
  useEffect(() => () => void ipc.edgeWatch("dock", null), []);

  // ---------------------------------------------------------------- glass
  // The glass itself is native (Windows composition, see glass.rs): real
  // frosted glass that blurs whatever is behind the dock, windows included,
  // under this transparent page. It is told where to be only when that changes:
  // at rest and while the pointer is inside the dock, never.
  const lastGlass = useRef("");
  const placeGlass = useCallback(
    (start: number, len: number) => {
      // Along the whole edge its ends are past the corners of the screen.
      const r = bar ? band(-12, mainLen + 24, g.slab[0], g.slab[1]) : band(start, len, g.slab[0], g.slab[1]);
      const key = r.map((v) => Math.round(v * 4)).join(",") + "/" + g.radius;
      if (key === lastGlass.current) return;
      lastGlass.current = key;
      ipc.glassPlace(r, g.radius);
    },
    [band, g, bar, mainLen],
  );
  // While magnifying, the native side moves the glass ends itself (glass.rs
  // `glass_track`): the page tells it the layout when the pointer enters or
  // leaves, never per frame.
  const trackRef = useRef<(target: number | null) => void>(() => {});
  trackRef.current = (target: number | null) => {
    if (bar) return; // Its ends never move.
    lastGlass.current = ""; // the rest position is sent again afterwards
    if (target === null) return void ipc.glassTrack(null);
    const reduce = settings.animations.reduceMotion;
    ipc.glassTrack({
      restStart, restLen, pitch: g.s + g.pitchGap, m: reduce ? 1 : g.M, reach: g.reach, mainLen,
      margin: g.slab[0], dockH: g.slab[1] - g.slab[0], radius: g.radius, pos, w: W, h: H, target,
      omega: SPRING_W * settings.animations.speed,
      pointer: st.current.pointer,
    });
  };
  // The layout changed mid-hover (an app opened, settings moved): resend it.
  useEffect(() => {
    const S = st.current;
    if (S.hovering || S.amount > 0) trackRef.current(S.rampTarget);
  }, [restStart, restLen, g, pos, W, H, mainLen, settings.animations.reduceMotion, settings.animations.speed]);
  const dark = document.documentElement.dataset.theme !== "light";
  const tint = dark ? settings.dock.tintDark : settings.dock.tintLight;
  useEffect(() => {
    const [r, gr, b] = tint.split(",").map((v) => Number(v.trim()));
    const stroke: [number, number, number, number] = dark ? [255, 255, 255, 0.10 + 0.14 * settings.dock.edge] : [0, 0, 0, 0.1];
    const accent = settings.dock.style === "line" ? rgb(settings.appearance.accent) : null;
    const a = accent ? { tint: [...accent, 0.95] as [number, number, number, number], stroke: [255, 255, 255, 0.35] as [number, number, number, number] } : a11yGlass(settings, [r, gr, b, settings.dock.opacity], stroke);
    ipc.glassStyle(a.tint, a.stroke, settings.dock.blur, undefined, settings.dock.edge, settings.dock.reflection, g.slab[0] === g.slab[1] ? 0 : settings.dock.shadow);
  }, [tint, dark, settings, g.slab[0] === g.slab[1]]);
  useEffect(() => () => void (lastGlass.current = ""), []);

  // ---------------------------------------------------------------- frame
  // The loop always runs the latest `frame`: a loop started before a re-render
  // must not keep drawing the old item list onto the new elements.
  const frameRef = useRef<(now: number) => void>(() => {});
  const tick = useRef((now: number) => frameRef.current(now)).current;
  const frame = useCallback(
    (now: number) => {
      const S = st.current;
      S.raf = 0;
      // Enter/exit: the spring.
      const [x, v] = spring(S.rampFrom, S.rampVel, S.rampTarget, Math.max(0, now - S.rampStart) / 1000, SPRING_W * settings.animations.speed);
      const settledRamp = springDone(x, v, S.rampTarget);
      S.amount = settledRamp ? S.rampTarget : Math.min(1, Math.max(0, x));
      if (settings.animations.reduceMotion) S.amount = 0;
      if (S.drag?.active || S.guest || S.puff || S.sliding) return dragFrame(now);
      S.last = now;

      // Magnification is a smooth map from rest positions to drawn positions
      // that keeps the point under the pointer fixed: each stretch of the dock
      // grows by the integral of a raised-cosine bump centred on the pointer, so
      // only the hovered icon and about two neighbours on each side grow. Icon
      // edges, gaps and glass ends all go through the same map: the glass
      // always encloses every icon and extends smoothly at both ends, and the
      // pointer can never get past an end (the end moves away from it).
      const pitch = g.s + g.pitchGap;
      const A = (g.M - 1) * S.amount;
      const R = g.reach;
      const p = S.pointer ?? restStart;
      const map = (u: number) => {
        if (A <= 0) return u;
        const d = (u - p) / pitch;
        const a = Math.min(Math.abs(d), R);
        return u + Math.sign(d) * A * pitch * (a / 2 + (R / (2 * Math.PI)) * Math.sin((Math.PI * a) / R));
      };
      let start = map(restStart);
      let end = map(restStart + restLen);
      const shift = Math.max(0, 4 - start) - Math.max(0, end - (mainLen - 4));
      start += shift;
      end += shift;
      const total = end - start;
      // At rest, edges sit on whole device pixels (crisp); in motion, no snapping.
      const still = S.amount === 0 && S.bounces.size === 0;
      const px = still ? (v: number) => Math.round(v * dpr) / dpr : (v: number) => v;
      /** The middle of something `long`, so that its edges are on whole pixels. */
      const mid = (v: number, long: number) => px(v - long / 2) + long / 2;

      // Glass: the dock's thickness never changes; magnified icons rise above it.
      const gl = glassEl.current;
      if (gl) {
        const [x, y] = toXY(px(start), g.margin + g.dockH);
        const [gx, gy] = pos === "bottom" ? [x, y] : pos === "left" ? [g.margin, px(start)] : [W - g.margin - g.dockH, px(start)];
        gl.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
        gl.style[horizontal ? "width" : "height"] = `${px(end) - px(start)}px`;
        gl.style[horizontal ? "height" : "width"] = `${g.dockH}px`;
      }
      S.glass = [start, total];
      if (leadEl.current) leadEl.current.style.transform = `translate3d(${px(start)}px, ${H - g.margin - g.dockH}px, 0)`;
      // At rest the page places the glass; while magnifying, the native tracker does.
      if (!S.hovering && S.amount === 0) placeGlass(px(start), px(end) - px(start));

      // Items.
      let anyBounce = false;
      let hovered = -1;
      let hoveredAt: [number, number] = [0, 0]; // drawn centre and length
      let u = restStart + g.pad + g.lead;
      items.forEach((it, i) => {
        const w = widths[i];
        const gapNext = gapAfter(it, items[i + 1]);
        const gapPrev = i > 0 ? gapAfter(items[i - 1], it) : 2 * g.pad; // the first icon owns the end padding
        const l = map(u) + shift;
        const r = map(u + w) + shift;
        const centre = (l + r) / 2;
        const len = it.kind === "separator" ? w : r - l;
        const el = itemEls.current[i];
        if (el) {
          let lift = 0;
          const b = S.bounces.get(it.key);
          if (b) {
            const t = now - b.start;
            const cycle = Math.floor(t / BOUNCE_MS);
            if ((b.stopAt !== null && t >= b.stopAt) || cycle >= BOUNCE_MAX || settings.animations.reduceMotion) S.bounces.delete(it.key);
            else {
              lift = 0.4 * g.s * Math.sin((Math.PI * (t % BOUNCE_MS)) / BOUNCE_MS);
              anyBounce = true;
            }
          }
          if (it.kind === "separator") {
            const [x, y] = toXY(mid(centre, thin), g.margin + g.line.at);
            el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
          } else {
            S.cur.set(it.key, centre);
            S.len.set(it.key, len);
            el.style.opacity = "";
            const [x, y] = toXY(mid(centre, len), g.margin + g.padBottom + lift);
            const origin = pos === "bottom" ? "translate(-50%, -100%)" : pos === "left" ? "translate(0, -50%)" : "translate(-100%, -50%)";
            el.style.transform = `translate3d(${x}px, ${y}px, 0) ${origin} scale(${len / maxSize})`;
            const dot = dotEls.current[i];
            if (dot) {
              // Same distance from the edge at every magnification: icons grow away from it.
              const [dx, dy] = toXY(centre, g.margin + g.mark.at);
              dot.style.transform = markAt(dx, dy, still);
            }
            // Hovered: the pointer is within this icon's share of the dock (rest
            // coordinates; the map keeps order and the pointer's point fixed).
            const shareNext = i === items.length - 1 ? 2 * g.pad : gapNext; // the last icon owns the end padding
            if (S.pointer !== null && S.hovering && S.pointer >= u - gapPrev / 2 && S.pointer <= u + w + shareNext / 2) {
              hovered = i;
              hoveredAt = [centre, len];
            }
          }
        }
        u += w + gapNext;
      });

      // Tooltip above (or beside) the hovered icon, on whole pixels so the text stays sharp.
      const tip = tipEl.current;
      if (tip) {
        if (hovered >= 0 && S.amount > 0.2 && !S.menu && !S.undo && now >= S.slideUntil) {
          const it = items[hovered];
          const label = it.kind === "separator" ? "" : it.kind === "app" && it.who ? `${it.name}  \u00b7  ${shortName(it.who.name)}` : it.name;
          if (tip.textContent !== label) tip.textContent = label;
          const [x, y] = toXY(hoveredAt[0], g.margin + g.padBottom + hoveredAt[1] + 0.15 * g.s);
          const origin = pos === "bottom" ? "translate(-50%, -100%)" : pos === "left" ? "translate(0, -50%)" : "translate(-100%, -50%)";
          tip.style.transform = `translate3d(${Math.round(x * dpr) / dpr}px, ${Math.round(y * dpr) / dpr}px, 0) ${origin}`;
          tip.style.opacity = "1";
        } else tip.style.opacity = "0";
      }
      S.hovered = hovered;
      // The window region only changes between rest and active: never per frame.
      sendHit([S.hovering || S.amount > 0 || anyBounce ? activeRect : restRect]);

      const ramping = !settledRamp;
      if (ramping || anyBounce || (S.hovering && S.pointer !== null && S.amount < 1 && S.rampTarget > 0)) S.raf = requestAnimationFrame(tick);

      // ------------------------------------------------ drag, drop, settle
      // No magnification here: everything slides to its place and to its size,
      // what is carried follows the pointer, and what went off the dock puffs away.
      function dragFrame(now: number) {
        const dt = Math.min(64, Math.max(0, now - (S.last || now)));
        S.last = now;
        const pace = settings.animations.speed * settings.dock.reorder.speed;
        const alpha = settings.animations.reduceMotion ? 1 : 1 - Math.exp(-dt / (SLIDE_TAU_MS / pace));
        const D = S.drag?.active ? S.drag : null;
        const held = D?.what === "item" ? items.findIndex((x) => x.key === D.key) : -1;
        const heldWidget = D?.what === "widget" ? widgets.indexOf(D.key as DockWidget) : -1;
        if (D && held < 0 && heldWidget < 0) return void letGoRef.current(); // it went away in the hand
        const dragged = held >= 0 ? items[held] : null;
        const removing = !!D && D.outside && (heldWidget >= 0 || (dragged?.kind === "app" && dragged.pinned));

        let moving = false;
        const ease = (m: Map<string, number>, key: string, target: number, near = 0.25) => {
          let v = m.get(key) ?? target;
          v += (target - v) * alpha;
          if (Math.abs(target - v) < near) v = target;
          else moving = true;
          m.set(key, v);
          return v;
        };

        // The line goes with the Recycle Bin, also into the hand.
        const seq = items.map((_, i) => i).filter((i) => i !== held && items[i].key !== S.puff?.key && !(dragged?.kind === "trash" && items[i].kind === "separator"));
        const itemOf = (i: number): Item => (i >= 0 ? items[i] : held >= 0 ? items[held] : { kind: "uis", key: "\u00a7guest", name: "" });
        const sizeOf = (i: number) => (i >= 0 ? widths[i] : held >= 0 ? widths[held] : g.s);
        const layout = (q: number[]) => {
          let total = 2 * g.pad + g.lead;
          q.forEach((i, k) => (total += sizeOf(i) + (k + 1 < q.length ? gapAfter(itemOf(i), itemOf(q[k + 1])) : 0)));
          const start = (mainLen - total) / 2;
          const centres = new Map<number, number>();
          let c = start + g.pad + g.lead;
          q.forEach((i, k) => {
            centres.set(i, c + sizeOf(i) / 2);
            c += sizeOf(i) + (k + 1 < q.length ? gapAfter(itemOf(i), itemOf(q[k + 1])) : 0);
          });
          return { start, total, centres };
        };
        if (D && dragged) {
          // Its slot: how many of the others are before it, as they stand
          // without it. Off the dock it belongs where it came from.
          const others = seq.filter((i) => items[i].kind !== "separator");
          const { centres } = layout(seq);
          D.slot = D.outside
            ? items.slice(0, held).filter((x) => x.kind !== "separator" && x.key !== S.puff?.key).length
            : slotAt(others.map((i) => ({ kind: items[i].kind, centre: centres.get(i)! })), D.main - D.grabMain, dragged.kind);
          if (!removing && !D.into) {
            let at = D.slot < others.length ? seq.indexOf(others[D.slot]) : seq.length;
            if (at > 0 && items[seq[at]]?.kind === "trash" && items[seq[at - 1]].kind === "separator") at--;
            seq.splice(at, 0, -1);
          }
        }
        const G = D ? null : S.guest;
        if (G) {
          const others = seq.filter((i) => items[i].kind !== "separator");
          const { centres } = layout(seq);
          G.slot = slotAt(others.map((i) => ({ kind: items[i].kind, centre: centres.get(i)! })), G.main, "app");
          let at = G.slot < others.length ? seq.indexOf(others[G.slot]) : seq.length;
          if (at > 0 && items[seq[at]]?.kind === "trash" && items[seq[at - 1]].kind === "separator") at--;
          seq.splice(at, 0, -1);
        }
        const { start, total, centres } = layout(seq);

        const [gs, gt] = S.glass ?? [start, total];
        const glassStart = Math.abs(start - gs) < 0.25 ? start : gs + (start - gs) * alpha;
        const glassLen = Math.abs(total - gt) < 0.25 ? total : gt + (total - gt) * alpha;
        if (glassStart !== start || glassLen !== total) moving = true;
        S.glass = [glassStart, glassLen];
        if (leadEl.current) leadEl.current.style.transform = `translate3d(${glassStart}px, ${H - g.margin - g.dockH}px, 0)`;
        placeGlass(glassStart, glassLen);
        const gl = glassEl.current;
        if (gl) {
          if (pos === "bottom") gl.style.transform = `translate3d(${glassStart}px, ${H - g.margin - g.dockH}px, 0)`;
          else if (pos === "left") gl.style.transform = `translate3d(${g.margin}px, ${glassStart}px, 0)`;
          else gl.style.transform = `translate3d(${W - g.margin - g.dockH}px, ${glassStart}px, 0)`;
          gl.style[horizontal ? "width" : "height"] = `${glassLen}px`;
          gl.style[horizontal ? "height" : "width"] = `${g.dockH}px`;
        }

        const origin = pos === "bottom" ? "translate(-50%, -100%)" : pos === "left" ? "translate(0, -50%)" : "translate(-100%, -50%)";
        const base = g.margin + g.padBottom;
        let tipAt: [number, number] | null = null;
        items.forEach((it, i) => {
          const el = itemEls.current[i];
          if (!el) return;
          const dot = dotEls.current[i];
          if (D && i === held) {
            const cx = D.main - D.grabMain;
            // Follow the pointer, but keep the icon and its label inside the window.
            const cross = Math.min(Math.max(base - 0.2 * g.s, D.cross - D.grabCross), g.zoneH - g.tipH - 1.45 * g.s - 2);
            const len = ease(S.len, it.key, 1.12 * g.s);
            S.cur.set(it.key, cx);
            S.up.set(it.key, cross - base);
            const [x, y] = toXY(cx, cross);
            el.style.transform = `translate3d(${x}px, ${y}px, 0) ${origin} scale(${len / maxSize})`;
            el.style.opacity = removing ? ".8" : "";
            if (dot) dot.style.opacity = "0";
            if (removing || D.into) tipAt = toXY(cx, cross + 1.1 * g.s + 0.3 * g.s);
            return;
          }
          if (S.puff?.key === it.key) {
            const k = Math.min(1, (now - S.puff.start) / (PUFF_MS / pace));
            const cx = S.cur.get(it.key) ?? 0;
            const [x, y] = toXY(cx, base + (S.up.get(it.key) ?? 0));
            el.style.transform = `translate3d(${x}px, ${y}px, 0) ${origin} scale(${((1.1 - 0.5 * k) * g.s) / maxSize})`;
            el.style.opacity = String(1 - k);
            if (dot) dot.style.opacity = "0";
            if (k < 1) moving = true;
            return;
          }
          const t = centres.get(i);
          // The line, while the Recycle Bin is in the hand.
          el.style.visibility = t === undefined ? "hidden" : "";
          if (t === undefined) return;
          const cx = ease(S.cur, it.key, t);
          if (it.kind === "separator") {
            const [x, y] = toXY(cx, g.margin + g.line.at);
            el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
            return;
          }
          el.style.opacity = "";
          const up = ease(S.up, it.key, 0);
          const [x, y] = toXY(cx, base + up);
          el.style.transform = `translate3d(${x}px, ${y}px, 0) ${origin} scale(${ease(S.len, it.key, g.s) / maxSize})`;
          // Over the others until it is back in its place.
          if (!up) lifted(el, false);
          if (dot) {
            // As it was drawn: only what runs has one (empty would show them all).
            dot.style.opacity = up ? "0" : (dot.dataset.on ?? "0");
            const [dx, dy] = toXY(cx, g.margin + g.mark.at);
            dot.style.transform = markAt(dx, dy, false);
          }
        });

        // The widgets: laid out by the page, so each is moved from where it stands.
        const tiles = leadEl.current?.firstElementChild?.children;
        if (tiles?.length === widgets.length) {
          const long = (i: number) => row.long[i];
          const order = widgets.map((_, i) => i).filter((i) => i !== heldWidget);
          const lefts = (q: number[]) => {
            let x = row.inset;
            return new Map(q.map((i) => [i, ((x += long(i) + row.gap), x - long(i) - row.gap)]));
          };
          const own = lefts(widgets.map((_, i) => i));
          if (D && heldWidget >= 0) {
            const free = lefts(order);
            const middle = D.main - D.grabMain - glassStart;
            D.slot = D.outside ? heldWidget : order.filter((i) => free.get(i)! + long(i) / 2 < middle).length;
            if (!removing) order.splice(D.slot, 0, heldWidget);
          }
          const to = lefts(order);
          widgets.forEach((id, i) => {
            const el = tiles[i] as HTMLElement;
            if (i === heldWidget && D) {
              const left = D.main - D.grabMain - glassStart - long(i) / 2;
              const up = Math.min(Math.max(-0.12 * g.dockH, D.cross - D.startCross), g.zoneH - g.margin - g.dockH - g.tipH - 8);
              S.left.set(id, left);
              S.up.set(`w:${id}`, up);
              el.style.transform = `translate(${left - own.get(i)!}px, ${-up}px) scale(1.04)`;
              el.style.transition = "none";
              el.style.opacity = removing ? ".8" : "";
              if (removing) tipAt = toXY(D.main - D.grabMain, g.margin + g.dockH + up + 6);
              return;
            }
            const [left, up] = [ease(S.left, id, to.get(i) ?? own.get(i)!), ease(S.up, `w:${id}`, 0)];
            const off = left - own.get(i)!;
            el.style.transform = off || up ? `translate(${off}px, ${-up}px)` : "";
            el.style.transition = off || up ? "none" : "";
            el.style.opacity = "";
            if (!up) lifted(el, false);
          });
        }

        // Where it will land.
        const spot = gapEl.current;
        if (spot) {
          const show = !!G || (!!D && !removing && !D.into);
          if (show) {
            const wide = heldWidget >= 0 ? row.long[heldWidget] : g.s;
            const high = heldWidget >= 0 ? row.high : g.s;
            const order = widgets.filter((_, i) => i !== heldWidget);
            const at = D && heldWidget >= 0 ? glassStart + row.inset + order.slice(0, D.slot).reduce((x, id) => x + row.long[widgets.indexOf(id)] + row.gap, 0) + wide / 2 : centres.get(-1)!;
            // It appears where it belongs, and slides from then on.
            if (spot.style.opacity !== "1") S.cur.set("\u00a7spot", at);
            const [x, y] = toXY(ease(S.cur, "\u00a7spot", at), heldWidget >= 0 ? g.margin + row.inset : base);
            spot.style.width = `${wide}px`;
            spot.style.height = `${high}px`;
            spot.style.borderRadius = heldWidget >= 0 ? `${high * 0.24}px` : "26%";
            spot.style.transform = `translate3d(${x}px, ${y}px, 0) ${origin}`;
          }
          spot.style.opacity = show ? "1" : "0";
        }

        const tip = tipEl.current;
        if (tip) {
          if (tipAt) {
            const say = D?.into ? `Into ${partsOf(settings.dock).folderName}` : "Remove";
            if (tip.textContent !== say) tip.textContent = say;
            tip.style.transform = `translate3d(${tipAt[0]}px, ${tipAt[1]}px, 0) ${origin}`;
            tip.style.opacity = "1";
          } else tip.style.opacity = "0";
        }

        sendHit(D ? [[0, 0, W, H]] : [activeRect]);
        S.sliding = moving;
        if (S.puff && now - S.puff.start >= PUFF_MS / pace) {
          // Done. If it is still there (the app runs, or it was not saved) it is
          // seen again, in its place.
          for (const m of [S.cur, S.len, S.up]) m.delete(S.puff.key);
          const { then } = S.puff;
          S.puff = null;
          S.sliding = true;
          then?.();
        }
        if (D || S.sliding || S.puff) S.raf = requestAnimationFrame(tick);
        else if (S.guest) return; // It rests; the next move comes with "drop-at".
        else if (!S.hovering) S.raf = requestAnimationFrame(tick); // one normal frame: back to the rest region
        else if (S.hovering) {
          // Settled with the pointer still on the dock: magnification ramps back in.
          S.amount = S.rampFrom = S.rampVel = 0;
          if (g.lead && S.pointer !== null && S.pointer < restStart + g.pad + g.lead) {
            // On the widgets, where nothing grows.
            S.rampTarget = 0;
            S.raf = requestAnimationFrame(tick);
            return;
          }
          S.rampTarget = 1;
          S.rampStart = now;
          trackRef.current(1);
          S.raf = requestAnimationFrame(tick);
        }
      }
    },
    [items, widths, g, restStart, restLen, mainLen, pos, H, W, horizontal, toXY, markAt, dpr, thin, gapAfter, maxSize, tick, sendHit, activeRect, restRect, placeGlass, settings.animations.reduceMotion, settings.animations.speed, settings.dock, row, widgets.join()],
  );

  frameRef.current = frame;
  kickRef.current = () => {
    const S = st.current;
    if (!S.raf) S.raf = requestAnimationFrame(tick);
  };

  const kick = useCallback(() => {
    const S = st.current;
    if (!S.raf) S.raf = requestAnimationFrame(tick);
  }, [frame, tick]);

  // Re-lay out whenever items or geometry change.
  useLayoutEffect(() => {
    kick();
  }, [kick]);

  const ramp = (target: number) => {
    const S = st.current;
    if (S.rampTarget === target) return;
    // Restart from where the spring is now, with its velocity.
    const now = performance.now();
    const [x, v] = spring(S.rampFrom, S.rampVel, S.rampTarget, Math.max(0, now - S.rampStart) / 1000, SPRING_W * settings.animations.speed);
    S.rampFrom = Math.min(1, Math.max(0, x));
    S.rampVel = springDone(x, v, S.rampTarget) ? 0 : v;
    S.rampTarget = target;
    S.rampStart = now;
    trackRef.current(target);
    syncHoldRef.current();
    kick();
  };

  // ---------------------------------------------------------------- pointer
  useEffect(() => {
    const S = st.current;
    // Over the widgets nothing grows.
    const grows = (main: number) => (!g.lead || main >= restStart + g.pad + g.lead - g.pitchGap / 2 ? 1 : 0);
    const inActiveArea = (main: number, cross: number) => {
      // The glass plus the magnified icons rising above it. Along the dock, the
      // rest extent: the magnification map keeps the pointer's spot fixed, so
      // this is exactly where the drawn glass is under the pointer.
      const top = Math.max(g.margin + g.dockH, g.margin + g.padBottom + g.s * (1 + (g.M - 1) * S.amount) + 4);
      return cross >= 0 && cross <= top && (bar || (main >= restStart && main <= restStart + restLen));
    };
    const move = (e: PointerEvent) => {
      if (S.menu) return;
      const main = horizontal ? e.clientX : e.clientY;
      const cross = pos === "bottom" ? H - e.clientY : pos === "left" ? e.clientX : W - e.clientX;
      if (S.drag && e.pointerId === S.drag.pointerId) {
        // The button is up and nobody said so: put it back.
        if (e.pointerType === "mouse" && e.isTrusted && !(e.buttons & 1)) return letGo();
        return dragMove(S.drag, main, cross);
      }
      // Hidden, or still sliding away: only a rest at the screen edge (edges.rs)
      // brings it out. A pointer passing over the window while it slides away
      // (after a click near the bottom of a window) must not.
      if (S.hidden) return;
      if (S.hideTimer) {
        // Revealed, about to go, and the cursor came back: stay.
        clearTimeout(S.hideTimer);
        S.hideTimer = 0;
      }
      if (!S.hovering) {
        if (!inActiveArea(main, cross)) return;
        S.hovering = true;
        ramp(grows(main));
        syncHoldRef.current();
      } else if (!inActiveArea(main, cross)) {
        leave();
        return;
      } else ramp(grows(main));
      S.pointer = main;
      S.cross = cross;
      kick();
    };
    // Revealed over a window and the cursor has gone: slide away again shortly.
    const scheduleHide = () => {
      if (!S.covered || !S.revealed) return applyHidden();
      clearTimeout(S.hideTimer);
      S.hideTimer = window.setTimeout(async () => {
        S.hideTimer = 0;
        if (S.hovering || S.menu || S.drag?.active) return;
        if (await cursorInside()) return;
        S.revealed = false;
        applyHidden();
      }, awayOn ? awayLeave : settings.reveal.hideDelayMs);
    };
    const leave = () => {
      if (!S.hovering || S.menu) return;
      S.hovering = false;
      ramp(0);
      syncHoldRef.current();
      kick();
      scheduleHide();
    };
    // The WebView reports a spurious leave when the window region changes;
    // ask the system where the cursor really is before collapsing.
    const cursorInside = async () => {
      const c = await ipc.cursor();
      if (!c) return false;
      const [x, y] = c;
      const main = horizontal ? x : y;
      const cross = pos === "bottom" ? H - y : pos === "left" ? x : W - x;
      return x >= 0 && y >= 0 && x <= W && y <= H && inActiveArea(main, cross);
    };
    const maybeLeave = async () => {
      if (S.menu || S.drag?.active) return;
      if (await cursorInside()) return;
      if (S.hovering) leave();
      else if (S.revealed) scheduleHide();
    };
    const dragMove = (D: Drag, main: number, cross: number) => {
      S.pointer = main;
      D.main = main;
      D.cross = cross;
      if (!D.active) {
        const [far, ms] = [Math.hypot(main - D.startMain, cross - D.startCross), performance.now() - D.at];
        const { feel } = settings.dock.reorder;
        clearTimeout(D.timer);
        if (!isDrag(far, ms, feel, D.touch)) {
          // Far enough, but only just pressed: looked at again when it has been
          // held, also if the pointer rests now.
          if (isDrag(far, HELD_MS, feel, D.touch)) D.timer = window.setTimeout(() => S.drag === D && dragMove(D, D.main, D.cross), HELD_MS - ms + 1);
          return;
        }
        pickUp(D);
      }
      D.outside = cross > g.margin + g.dockH + 0.6 * g.s;
      const f = D.outside || D.what === "widget" || itemsNow.current.find((x) => x.key === D.key)?.kind !== "app" ? undefined : folderEl.current?.getBoundingClientRect();
      D.into = !!f && main >= f.left && main <= f.right;
      folderEl.current?.toggleAttribute("data-over", D.into);
      kick();
    };
    /** From now on it is a drag. */
    const pickUp = (D: Drag) => {
      D.active = true;
      const el = D.what === "item" ? itemEls.current[itemsNow.current.findIndex((x) => x.key === D.key)] : (leadEl.current?.firstElementChild?.children[widgets.indexOf(D.key as DockWidget)] as HTMLElement | undefined);
      if (!el) return void (S.drag = null);
      if (D.what === "item") {
        D.grabMain = D.startMain - (S.cur.get(D.key) ?? D.startMain);
        D.grabCross = Math.min(Math.max(0, D.startCross - (g.margin + g.padBottom)), 0.9 * g.s);
      } else {
        const b = el.getBoundingClientRect();
        D.grabMain = D.startMain - (b.left + b.width / 2);
        // Clear glass: what it passes over does not show through its text.
        el.style.setProperty("backdrop-filter", "blur(12px)");
      }
      lifted(el, true);
      // The whole dock holds the pointer now: the icon itself may be drawn anew
      // or moved in the page while it is carried (an app opens or closes).
      try {
        rootEl.current?.setPointerCapture(D.pointerId);
      } catch {} // Not a real pointer (tests).
      setUndo(null);
      S.bounces.delete(D.key);
      S.amount = S.rampFrom = S.rampTarget = S.rampVel = 0;
      S.hovering = true;
      trackRef.current(null); // the page places the glass while dragging
      sendHit([[0, 0, W, H]]);
      void ipc.dockCarry(true, !D.touch);
    };
    /** The hand is empty again. `put`: what was carried is dropped where it is;
     *  else it goes back to its place. */
    const letGo = (put = false) => {
      const D = S.drag;
      if (!D) return;
      S.drag = null;
      clearTimeout(D.timer);
      if (!D.active) return; // it was a click
      void ipc.dockCarry(false);
      try {
        rootEl.current?.releasePointerCapture(D.pointerId);
      } catch {}
      folderEl.current?.removeAttribute("data-over");
      // Let go, or stopped with the button still down: no click comes of it.
      S.suppressClick = true;
      if (put) setTimeout(() => (S.suppressClick = false), 60);
      if (put) (D.what === "item" ? drop : dropWidget)(D);
      S.sliding = true;
      kick();
      // Still on the dock? Stay hovered; otherwise collapse.
      maybeLeave();
    };
    letGoRef.current = letGo;
    const up = (e: PointerEvent) => {
      if (S.drag && e.pointerId === S.drag.pointerId) letGo(e.type === "pointerup");
      else if (S.suppressClick) setTimeout(() => (S.suppressClick = false), 60);
    };
    /** Taken away from us (another window, the screen locked): put it back. */
    const lost = (e: PointerEvent) => {
      const D = S.drag;
      if (D && e.pointerId === D.pointerId && (D.active ? e.target === rootEl.current : e.target === D.el)) letGo();
    };
    const drop = (D: Drag) => {
      const items = itemsNow.current;
      const it = items.find((x) => x.key === D.key);
      if (!it || it.kind === "separator") return;
      const now = performance.now();
      const order = places(settings.dock.order);
      const app = it.kind === "app" ? it : null;
      const key = app?.of?.key ?? it.key;
      if (D.into && app) {
        const { folder } = partsOf(settings.dock);
        const kind = settings.dock.style === "pro" ? "pro" : "window";
        const kept = pins.find((p) => p.key === key);
        const pin = kept ?? { key, name: app.of?.name ?? app.name, target: app.target ?? key, icon: app.icon };
        S.puff = { key: it.key, start: now };
        // Among the pinned apps too: another style of dock has no folder.
        void ipc.setConfig({ ...(kept ? {} : { pinned: [...pins, pin] }), overrides: { dock: { [kind]: { folder: [...folder.filter((p) => p.key !== pin.key), pin] } } } });
        return;
      }
      if (D.outside) {
        // Only what is pinned can be taken off; anything else goes back.
        if (!app?.pinned) return;
        // What runs stays where it is, and is not pinned any more.
        const off = () => change({ pins: pins.filter((p) => p.key !== key), order: remember(items, order) });
        if (app.app) off();
        else S.puff = { key: it.key, start: now, then: off };
        say(`${app.of?.name ?? app.name} ${app.app ? "is not pinned any more" : "removed"}`, { pins, order }, D);
        return;
      }
      const next = moved(items, it.key, D.slot);
      if (next.every((x, i) => x === items[i])) return;
      change({ pins: pinsAs(pins, next), order: remember(next, order) });
    };
    const dropWidget = (D: Drag) => {
      const id = D.key as DockWidget;
      const own = partsOf(settings.dock);
      const chosen = own.widgets as DockWidget[];
      if (D.outside) {
        change({ widgets: { widgets: chosen.filter((w) => w !== id) } });
        const all: { id: DockWidget; label: string }[] = settings.dock.style === "pro" ? PRO_WIDGETS : DOCK_WIDGETS;
        say(`${all.find((w) => w.id === id)?.label ?? "Widget"} removed`, { widgets: { widgets: chosen } }, D);
        return;
      }
      const next = widgets.filter((w) => w !== id);
      next.splice(D.slot, 0, id);
      if (next.some((w, i) => w !== widgets[i])) change({ widgets: { widgetOrder: next } });
    };
    const say = (what: string, back: Change, D: Drag) => setUndo({ say: what, back, main: D.main - D.grabMain });
    maybeLeaveRef.current = maybeLeave;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("lostpointercapture", lost);
    document.documentElement.addEventListener("pointerleave", maybeLeave);
    window.addEventListener("blur", maybeLeave);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("lostpointercapture", lost);
      document.documentElement.removeEventListener("pointerleave", maybeLeave);
      window.removeEventListener("blur", maybeLeave);
    };
  });

  // ---------------------------------------------------------------- menus
  const maybeLeaveRef = useRef<() => void>(() => {});
  // Esc, or the button let go without a word to this page (carry.rs); and never
  // anything in the hand of a dock nobody sees.
  useEffect(() => {
    const un = onOwn("carry-stop", () => letGoRef.current());
    const away = () => document.hidden && letGoRef.current();
    document.addEventListener("visibilitychange", away);
    return () => {
      void un.then((f) => f());
      document.removeEventListener("visibilitychange", away);
      if (st.current.drag?.active) void ipc.dockCarry(false);
    };
  }, []);
  // From another program (drops.rs): the others make room, and it is pinned.
  const guestGone = () => {
    const S = st.current;
    if (!S.guest) return;
    S.guestWas = S.guest;
    S.guest = null;
    S.sliding = true;
    kickRef.current();
    maybeLeaveRef.current();
  };
  const guestRef = useRef<(pins: Pin[]) => void>(() => {});
  guestRef.current = (got) => {
    const fresh = got.filter((p, i) => got.findIndex((x) => x.key === p.key) === i);
    const { slot, main } = st.current.guest ?? st.current.guestWas;
    guestGone();
    if (!fresh.length) return;
    const order = places(settings.dock.order);
    const added = fresh.filter((p) => !pins.some((x) => x.key === p.key));
    const next = putIn(items, fresh, slot, (key): Item => ({ kind: "app", key, name: "", icon: "", target: "", pinned: true, app: null }));
    change({ pins: pinsAs([...pins, ...added], next), order: remember(next, order) });
    if (added.length) setUndo({ say: added.length === 1 ? `${added[0].name} pinned` : `${added.length} pinned`, back: { pins, order }, main });
  };
  useEffect(() => {
    const S = st.current;
    const uns = [
      onOwn<[number, number]>("drop-at", ([x, y]) => {
        const main = horizontal ? x : y;
        if (!S.guest) {
          S.guest = { main, slot: 0 };
          S.amount = S.rampFrom = S.rampTarget = S.rampVel = 0;
          trackRef.current(null);
        } else S.guest.main = main;
        kickRef.current();
      }),
      onOwn<boolean>("drop-over", (on) => void (on || guestGone())),
      // The button is up or the cursor elsewhere, and nobody said so.
      onOwn<string>("edge-left", (id) => {
        const { guest } = S;
        if (id === "dock-drag" && guest) setTimeout(() => S.guest === guest && guestGone(), 1500);
      }),
      onOwn<Pin[]>("drop-pins", (p) => guestRef.current(p)),
    ];
    return () => uns.forEach((u) => void u.then((f) => f()));
  }, [horizontal]);
  const { on: canDrag } = settings.dock.reorder;
  useEffect(() => {
    if (!canDrag) letGoRef.current();
  }, [canDrag]);
  // "Undo" can be clicked, and the dock waits with it.
  useLayoutEffect(() => {
    const S = st.current;
    const el = undoEl.current;
    if (undo && el) {
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      const cross = Math.min(g.margin + Math.max(g.dockH, g.padBottom + g.M * g.s) + 10, g.zoneH - h - 2);
      const along = horizontal ? w : h;
      const main = Math.min(Math.max(undo.main, along / 2 + 8), mainLen - along / 2 - 8);
      const [x, y] = pos === "bottom" ? [main - w / 2, H - cross - h] : [pos === "left" ? Math.min(cross, W - w - 2) : Math.max(2, W - cross - w), main - h / 2];
      const [l, t] = [x, y].map((v) => Math.round(v * dpr) / dpr);
      el.style.transform = `translate3d(${l}px, ${t}px, 0)`;
      S.undo = [l, t, w, h];
    } else S.undo = null;
    lastHit.current = RESEND;
    kick();
    if (!undo) return void applyHidden();
    const t = window.setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo, g, pos, W, H, mainLen, dpr]);
  const [menuKey, setMenuKey] = useState<string | null>(null);
  useEffect(() => {
    const un = onOwn("popup-closed", () => {
      const S = st.current;
      if (!S.menu) return;
      S.menu = false;
      kick();
      setMenuKey((k) => {
        if (k) S.closedMenu = { key: k, at: performance.now() };
        return null;
      });
      maybeLeaveRef.current();
    });
    return () => void un.then((f) => f());
  }, []);

  /** Open a menu beside icon `el` (DESIGN_SPEC §1.8). False if this very
   *  click closed the same menu a moment ago (it took the focus). */
  const openMenu = (it: Item, el: HTMLElement, kind: string, data: object = {}) => {
    const S = st.current;
    if (S.closedMenu && S.closedMenu.key === it.key && performance.now() - S.closedMenu.at < 250) return false;
    const r = el.getBoundingClientRect();
    const [ox, oy] = pos === "bottom" ? [0, mon.height - H] : pos === "left" ? [0, 0] : [mon.width - W, 0];
    const anchor: [number, number, number, number] = [r.left + ox, r.top + oy, r.width, r.height];
    S.menu = true;
    setMenuKey(it.key);
    kick(); // hides the tooltip
    ipc.popupOpen(kind, anchor, { side: pos, gap: 0.4 * g.s, ...data });
    return true;
  };
  const appMenuData = (it: AppItem, profiles?: (BrowserProfile | null)[]): DockAppMenu => {
    const a = it.app;
    const target = it.target ?? it.key;
    return {
      name: it.of?.name ?? it.name,
      target,
      exe: a?.exe ?? (/\.exe$/i.test(it.icon) ? it.icon : null),
      pinned: it.pinned,
      pin: { key: it.of?.key ?? it.key, name: it.of?.name ?? it.name, target, icon: it.icon },
      windows: a?.windows ?? [],
      fgHwnd: fg?.hwnd ?? null,
      scale: settings.dock.appScale[it.of?.key ?? it.key] ?? 1,
      profiles,
      profilesOff: !settings.active.browserProfiles,
    };
  };
  const panel = (kind: "dock-widgets" | "dock-folder" | "dock-own", el: HTMLElement) => {
    const inside = new Set(partsOf(settings.dock).folder.map((p) => p.key));
    openMenu({ kind: "uis", key: `\u00a7${kind}`, name: "" }, el, kind, kind === "dock-folder" ? { pins, open: Object.fromEntries(apps.filter((a) => inside.has(a.key) && a.windows.length).map((a) => [a.key, (a.windows.find((w) => w.onCurrentDesktop) ?? a.windows[0]).hwnd])) } : {});
  };
  /** The item nearest to a point: where the dock's own menu opens. */
  const nearest = (x: number, y: number) =>
    items
      .map((it, i) => ({ it, el: itemEls.current[i] as HTMLElement | null }))
      .filter((n): n is { it: Item; el: HTMLElement } => !!n.el)
      .map((n) => ({ ...n, r: n.el.getBoundingClientRect() }))
      .sort((a, b) => Math.hypot(a.r.x + a.r.width / 2 - x, a.r.y + a.r.height / 2 - y) - Math.hypot(b.r.x + b.r.width / 2 - x, b.r.y + b.r.height / 2 - y))[0];
  const contextMenu = (it: Item, el: HTMLElement) => {
    // A long press of a finger, too: the press is not a drag any more.
    if (st.current.drag?.active) return;
    letGoRef.current();
    if (it.kind === "separator") return void openMenu(it, el, "dock-quick");
    if (it.kind === "trash") return void openMenu(it, el, "dock-trash", { items: trashItems });
    if (it.kind === "uis") return void openMenu(it, el, "dock-uis");
    openMenu(it, el, "dock-app", appMenuData(it));
  };

  /** Each window's browser profile, remembered per window (it never changes). */
  const profileCache = useRef(new Map<number, BrowserProfile | null>());
  const profilesOf = async (hwnds: number[]) => {
    const cache = profileCache.current;
    const missing = hwnds.filter((h) => !cache.has(h));
    if (missing.length) {
      const got = await Promise.race([ipc.windowProfiles(missing).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 400))]);
      if (got) missing.forEach((h, i) => cache.set(h, got[i] ?? null));
    }
    return hwnds.map((h) => cache.get(h) ?? null);
  };

  // ---------------------------------------------------------------- bounce
  const runningKeys = useMemo(() => new Set(items.filter((i): i is AppItem => i.kind === "app" && !!i.app).map((i) => i.key)), [items]);
  useEffect(() => {
    // Stop bouncing (at the end of the current hop) once the app has a window.
    const now = performance.now();
    for (const [key, b] of st.current.bounces) {
      if (runningKeys.has(key) && b.stopAt === null) b.stopAt = Math.ceil((now - b.start) / BOUNCE_MS) * BOUNCE_MS;
    }
  }, [runningKeys]);

  // Another order, or more or fewer of them: they slide to their places.
  const sig = [...items.map((i) => i.key), "", ...widgets].join("\n");
  const lastSig = useRef(sig);
  // Another dock (style, edge, size) is not a move: all is in its place at once.
  const kind = `${settings.dock.style} ${pos} ${g.s}`;
  const lastKind = useRef(kind);
  useLayoutEffect(() => {
    const S = st.current;
    const other = lastKind.current !== kind;
    lastKind.current = kind;
    if (lastSig.current === sig && !other) return;
    lastSig.current = sig;
    if (other && !S.drag?.active) {
      for (const m of [S.cur, S.len, S.up, S.left]) m.clear();
      S.sliding = false;
      return kick();
    }
    const there = new Set(items.map((i) => i.key));
    for (const m of [S.cur, S.len, S.up]) for (const k of m.keys()) if (!k.startsWith("w:") && !there.has(k)) m.delete(k);
    // Under the pointer they are magnified: those stay where the pointer has them.
    if (S.glass && (S.sliding || S.drag?.active || (!S.hovering && S.amount === 0))) {
      S.sliding = true;
      // At once: the page has moved the widgets already.
      cancelAnimationFrame(S.raf);
      frameRef.current(performance.now());
      kick();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, kind, kick]);
  useEffect(() => {
    st.current.left.clear();
  }, [g.dockH]);

  const press = (what: Drag["what"], key: string, e: React.PointerEvent<HTMLElement>) => {
    const S = st.current;
    if (e.button !== 0 || !e.isPrimary && e.isTrusted || !canDrag || S.menu || S.drag?.active) return;
    // What was pressed gets the click, whatever it is (a button of a widget).
    const el = e.target as Element;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    const main = horizontal ? e.clientX : e.clientY;
    const cross = pos === "bottom" ? H - e.clientY : pos === "left" ? e.clientX : W - e.clientX;
    letGoRef.current();
    // The next one is taken before the last has quite gone.
    const { then } = S.puff ?? {};
    S.puff = null;
    then?.();
    S.drag = { what, key, pointerId: e.pointerId, touch: e.pointerType === "touch" || e.pointerType === "pen", el, at: performance.now(), timer: 0, startMain: main, startCross: cross, main, cross, grabMain: 0, grabCross: 0, active: false, outside: false, into: false, slot: 0 };
  };
  const pressWidget = (e: React.PointerEvent<HTMLElement>) => {
    const tiles = [...(leadEl.current?.firstElementChild?.children ?? [])];
    const id = widgets[tiles.findIndex((x) => x.contains(e.target as Node))];
    if (id) press("widget", id, e);
  };

  const click = async (it: Item, el: HTMLElement) => {
    if (it.kind === "trash") return ipc.launch("shell:RecycleBinFolder");
    if (it.kind === "uis") return ipc.openUiSettings();
    if (it.kind !== "app") return;
    const wins = it.app?.windows ?? [];
    // A browser with windows in several profiles: a list of the profiles
    // (picture and short name only); pick one to bring it forward.
    if (settings.active.browserProfiles && wins.length >= 2 && isBrowser(it.app?.exe)) {
      const profiles = await profilesOf(wins.map((w) => w.hwnd));
      if (groupByProfile(wins, profiles, it.name).length >= 2) return void openMenu(it, el, "dock-profiles", appMenuData(it, profiles));
    }
    if (wins.length === 0) {
      if (settings.dock.bounce && !settings.animations.reduceMotion) {
        st.current.bounces.set(it.key, { start: performance.now(), stopAt: null });
        kick();
      }
      return ipc.launch(it.target ?? it.key).catch(() => st.current.bounces.delete(it.key));
    }
    const fgWin = wins.find((w) => w.hwnd === fg?.hwnd);
    if (fgWin) {
      // Already in front: minimize all of its windows on this desktop.
      for (const w of wins) if (w.onCurrentDesktop && !w.minimized) await ipc.minimize(w.hwnd);
      return;
    }
    // Bring back the most recent window (prefer the current desktop).
    const target = wins.find((w) => w.onCurrentDesktop) ?? wins[0];
    return ipc.activate(target.hwnd);
  };

  // `--dev-dock <item key> [times]` (debug builds): click an icon as the mouse
  // would, without the mouse (scripts/test/self-click.ps1).
  useEffect(() => {
    const un = on<[string, number]>("dev-dock", ([key, times]) => {
      if (key === "stuck") return void ipc.devStuck();
      if (key === "ping") return void ipc.log(`pong ${times}`);
      const el = itemEls.current[itemsNow.current.findIndex((i) => i.key === key)];
      for (let n = 0; n < times; n++) el?.click();
    });
    return () => void un.then((f) => f());
  }, []);

  const own = floats(settings.dock.style);
  const front = (it: Item) => it.kind === "app" && !!it.app?.windows.some((w) => w.hwnd === fg?.hwnd);
  return (
    <div
      ref={rootEl}
      className="fixed inset-0 overflow-hidden"
      style={{ width: W, height: H }}
      onPointerDownCapture={() => void (st.current.suppressClick = false)}
      onClickCapture={(e) => {
        // The end of a drag is not a click on what is under it.
        if (!st.current.suppressClick) return;
        st.current.suppressClick = false;
        e.stopPropagation();
        e.preventDefault();
      }}
      onContextMenu={(e) => {
        // An icon has answered already; this is the glass between them.
        if (e.defaultPrevented) return;
        e.preventDefault();
        const near = nearest(e.clientX, e.clientY);
        if (near) openMenu(near.it, near.el, settings.dock.style === "pro" ? "dock-own" : "dock-quick");
      }}
    >
      <div ref={wrapEl} className="absolute inset-0" style={{ willChange: "transform" }}>
      <div
        ref={glassEl}
        className="absolute left-0 top-0"
        style={{
          [horizontal ? "height" : "width"]: g.dockH,
          [horizontal ? "width" : "height"]: restLen,
          // Layout reference only: the visible glass is native (placeGlass).
          visibility: "hidden",
        }}
      >
        {settings.dock.style === "pro" && settings.dock.pro.glint && !settings.animations.reduceMotion && horizontal && <Glint radius={g.radius} busy={() => st.current.hovering || st.current.hidden || !!power?.saver} />}
      </div>
      {g.lead > 0 && (
        <div
          ref={leadEl}
          className="absolute left-0 top-0"
          style={{ height: g.dockH, willChange: "transform", touchAction: "none" }}
          onPointerDown={pressWidget}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const plus = e.currentTarget.querySelector<HTMLElement>("button") ?? e.currentTarget;
            panel(settings.dock.style === "pro" ? "dock-own" : "dock-widgets", plus);
          }}
        >
          <DockWidgets cells={props.cells} recent={props.recent} d={settings.dock} hours={settings.notch.clock.hours} widgets={widgets} power={power} height={g.dockH} dark={dark} reduce={settings.animations.reduceMotion} onPanel={panel} onStay={() => void setOverride(["dock"], { stay: !stay, away: { on: false } })} folderRef={folderEl} />
        </div>
      )}
      <div
        ref={gapEl}
        aria-hidden
        data-spot
        className="pointer-events-none absolute left-0 top-0"
        style={{
          opacity: 0,
          transition: settings.animations.reduceMotion ? undefined : "opacity 140ms ease-out",
          background: "color-mix(in srgb, var(--uis-accent) 16%, rgba(255,255,255,.12))",
          boxShadow: "inset 0 0 0 var(--hair) rgba(255,255,255,.4), 0 0 0 var(--hair) rgba(0,0,0,.16)",
          willChange: "transform, opacity",
        }}
      />
      {items.map((it, i) =>
        it.kind === "separator" ? (
          <div
            key={it.key}
            ref={(el) => void (itemEls.current[i] = el)}
            className="absolute left-0 top-0"
            style={{
              [horizontal ? "width" : "height"]: thin,
              [horizontal ? "height" : "width"]: g.line.long,
              background: dark ? "rgba(255,255,255,.22)" : "rgba(0,0,0,.15)",
              willChange: "transform",
            }}
          />
        ) : (
          <DockIcon
            key={it.key}
            item={it}
            size={maxSize}
            rest={g.s}
            elRef={(el) => void (itemEls.current[i] = el)}
            dotRef={(el) => void (dotEls.current[i] = el)}
            trashFull={trashItems > 0}
            dim={menuKey === it.key}
            onContextMenu={(el) => contextMenu(it, el)}
            onPointerDown={(e) => press("item", it.key, e)}
            showDot={settings.dock.showRunningDots && it.kind === "app" && !!it.app}
            mark={own ? (front(it) ? "line" : "dot") : settings.dock.mark}
            markColor={own && front(it) ? "var(--uis-accent)" : undefined}
            markSize={g.mark.size}
            markLight={dark || onWallpaper(settings.dock.style)}
            markLong={horizontal ? (front(it) ? 0.34 * g.s : 0.16 * g.s) : 0.24 * g.s}
            upright={!horizontal}
            dark={dark}
            origin={pos === "bottom" ? "50% 100%" : pos === "left" ? "0% 50%" : "100% 50%"}
            onClick={(e) => click(it, e.currentTarget)}
            even={settings.dock.evenIcons}
            scale={settings.dock.appScale[(it.kind === "app" && it.of?.key) || it.key] ?? 1}
            icons={settings.dock.icons}
            wave={wave}
            delay={performance.now() - waveAt.current < 1200 ? Math.min(i * 45, 540) : 0}
            style={settings.dock.style}
            mirror={settings.dock.style === "shelf" && horizontal}
            lit={own && front(it)}
            who={it.kind === "app" ? it.who : undefined}
            reduce={settings.animations.reduceMotion}
          />
        ),
      )}
      <div
        ref={tipEl}
        className={`pointer-events-none absolute left-0 top-0 overflow-hidden text-ellipsis whitespace-nowrap rounded-full px-[10px] text-[13.5px] font-medium leading-[28px] ${dark ? "text-white/92" : "text-black/85"}`}
        style={{
          height: g.tipH,
          maxWidth: TIP_MAX_W,
          opacity: 0,
          transition: "opacity 120ms ease-out",
          // The name label: dark glass in Dark mode, light in Light (as macOS).
          background: dark ? "rgba(30,30,32,.82)" : "rgba(248,248,250,.9)",
          boxShadow: dark ? "inset 0 0 0 var(--hair) rgba(255,255,255,.14), var(--lift-2)" : "inset 0 0 0 var(--hair) rgba(0,0,0,.12), var(--lift-2)",
          willChange: "transform, opacity",
        }}
      />
      {undo && (
        <div
          ref={undoEl}
          role="status"
          data-undo
          className={`absolute left-0 top-0 flex items-center gap-[8px] whitespace-nowrap rounded-full py-[3px] pl-[12px] pr-[4px] text-[12.5px] font-medium ${dark ? "text-white/92" : "text-black/85"}`}
          style={{ background: dark ? "rgba(30,30,32,.92)" : "rgba(248,248,250,.96)", boxShadow: dark ? "inset 0 0 0 var(--hair) rgba(255,255,255,.14), var(--lift-2)" : "inset 0 0 0 var(--hair) rgba(0,0,0,.12), var(--lift-2)" }}
        >
          <span className="max-w-[190px] overflow-hidden text-ellipsis">{undo.say}</span>
          <button type="button" onClick={() => (change(undo.back), setUndo(null))} className="h-[24px] rounded-full bg-[var(--uis-accent-fill)] px-[11px] text-white outline-none transition-transform hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] active:scale-[.95]">Undo</button>
        </div>
      )}
      </div>
    </div>
  );
}

/** Light that goes across the glass once in a while. Nothing runs between. */
function Glint({ radius, busy }: { radius: number; busy: () => boolean }) {
  const [n, setN] = useState(0);
  const ask = useRef(busy);
  ask.current = busy;
  useEffect(() => {
    let t = 0;
    const next = () => (t = window.setTimeout(() => (ask.current() || document.hidden || setN((x) => x + 1), next()), 16_000 + Math.random() * 14_000));
    next();
    return () => clearTimeout(t);
  }, []);
  return n ? (
    <span key={n} aria-hidden data-glint className="visible absolute inset-0 overflow-hidden" style={soft(radius)}>
      <span className="absolute inset-y-0 left-0 w-[34%]" style={{ background: "linear-gradient(100deg, transparent, rgba(255,255,255,.13) 45%, rgba(255,255,255,.2) 50%, rgba(255,255,255,.13) 55%, transparent)", animation: "uis-dock-glint 1700ms var(--ease-move) both" }} />
    </span>
  ) : null;
}

/** A grey line close round it, and the usual shadow a little stronger. */
const LOST = "drop-shadow(0 0 .6px rgba(28,36,52,.75)) drop-shadow(0 0 .8px rgba(28,36,52,.45)) drop-shadow(0 1px 2px rgba(0,0,0,.35))";
const AS_IS: IconFit = { k: 1, dx: 0, dy: 0 };
/** Our own picture fills its tile: as large as the other icons are made. */
const LOGO_FIT: IconFit = { k: 0.92, dx: 0, dy: 0, solid: true };

export function DockIcon(props: {
  item: Item; size: number; /** Its size at rest. */ rest: number; trashFull: boolean; dim: boolean; onContextMenu: (el: HTMLElement) => void;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void; elRef: (el: HTMLDivElement | null) => void; dotRef: (el: HTMLDivElement | null) => void;
  showDot: boolean; mark: DockMark; markColor?: string; markSize: number; markLight: boolean; markLong: number; upright: boolean; dark: boolean; origin: string; onClick: (e: React.MouseEvent<HTMLElement>) => void;
  /** Even out icon margins; per-app size. */
  even: boolean; scale: number;
  icons: IconLook; delay: number; reduce: boolean;
  /** How often the icons have arrived; 0: the dock is not there yet. */
  wave: number;
  style: DockStyle;
  /** Mirrored in the shelf it stands on. */
  mirror: boolean;
  /** The window in use: on a light of its own (the floating dock). */
  lit: boolean;
  who?: BrowserProfile;
}) {
  const { item, size } = props;
  const src = useIcon(item.kind === "app" ? item.icon : null);
  const look = props.icons;
  const plain = plainIcons(look);
  const tile = props.style === "tiles";
  const measured = useIconFit(props.even || !plain || !props.dark ? src : null);
  // Its own dark edge on light glass, only for a picture that is nearly white.
  const edge = !props.dark && !tile && measured.pale && plain ? LOST : "";
  const fit = props.even || look.shape !== "own" || look.look === "glass" ? measured : AS_IS;
  const own = props.scale * (tile ? ON_TILE : 1);
  const k = fit.k * own;
  // Decided when it arrives: a later change must not play it again.
  const { wave } = props;
  const [turn, setTurn] = useState({ wave, delay: props.delay });
  if (turn.wave !== wave) setTurn({ wave, delay: props.delay });
  // Its picture is still coming: it waits, but not for ever.
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setLate(true), 1500);
    return () => clearTimeout(t);
  }, []);
  const wait = look.appear !== "none" && !props.reduce && (wave === 0 || (item.kind === "app" && !src && !late));
  return (
    <>
      <div
        ref={props.elRef}
        data-item={item.key}
        className="absolute left-0 top-0 cursor-default active:brightness-[.6]"
        style={{ touchAction: "none", width: size, height: size, transformOrigin: props.origin, willChange: "transform", filter: props.dim ? "brightness(.6)" : undefined, WebkitBoxReflect: props.mirror ? "below -1px linear-gradient(transparent 66%, rgba(0,0,0,.34))" : undefined }}
        onClick={props.onClick}
        onPointerDown={props.onPointerDown}
        onContextMenu={(e) => {
          e.preventDefault();
          props.onContextMenu(e.currentTarget);
        }}
      >
        {floats(props.style) && <span aria-hidden className="absolute" style={{ inset: -size * 0.045, ...soft("26%"), background: props.dark ? "rgba(255,255,255,.15)" : "rgba(255,255,255,.5)", boxShadow: `inset 0 0 0 ${size / props.rest / (window.devicePixelRatio || 1)}px rgba(255,255,255,${props.dark ? 0.16 : 0.6})`, opacity: props.lit ? 1 : 0, transform: props.lit ? "none" : "scale(.86)", transition: props.reduce ? undefined : "opacity 200ms ease, transform 260ms var(--ease-move)" }} />}
        {tile && <span aria-hidden className="absolute inset-0" style={{ ...soft("24%"), background: props.dark ? "linear-gradient(180deg,rgba(58,59,66,.62),rgba(26,27,32,.66))" : "linear-gradient(180deg,rgba(255,255,255,.78),rgba(236,239,245,.66))", boxShadow: `inset 0 0 0 ${Math.max(0.5, size / 110)}px rgba(255,255,255,${props.dark ? 0.16 : 0.6}), 0 ${size * 0.03}px ${size * 0.09}px rgba(0,0,0,.28)` }} />}
        {!plain || look.appear !== "none" ? (
          <IconArt
            key={turn.wave}
            wait={wait}
            src={item.kind === "uis" ? logoAt(props.rest) : src}
            node={item.kind === "trash" ? <TrashIcon size={size} full={props.trashFull} light={!props.dark && !tile} /> : <div className="rounded-[22%] bg-white/15" style={{ width: size, height: size }} />}
            size={size}
            fit={item.kind === "uis" ? (props.even || look.shape !== "own" || look.look === "glass" ? LOGO_FIT : { ...LOGO_FIT, k: 1 }) : fit}
            scale={own}
            icons={look}
            dark={props.dark}
            delay={turn.delay}
            reduce={props.reduce}
          />
        ) : item.kind === "trash" ? (
          <span className="relative block" style={{ transform: tile ? `scale(${ON_TILE})` : undefined }}><TrashIcon size={size} full={props.trashFull} light={!props.dark && !tile} /></span>
        ) : item.kind === "uis" ? (
          <img src={logoAt(props.rest)} width={size} height={size} draggable={false} alt="" style={{ position: "relative", transform: `scale(${(props.even ? LOGO_FIT.k : 1) * own})`, width: size, height: size, filter: "drop-shadow(0 1px 2px rgba(0,0,0,.25))" }} />
        ) : src ? (
          <img
            src={src}
            width={size}
            height={size}
            draggable={false}
            alt=""
            style={{
              position: "relative",
              width: size,
              height: size,
              filter: edge || "drop-shadow(0 1px 2px rgba(0,0,0,.25))",
              transform: k !== 1 || fit.dx || fit.dy ? `translate(${fit.dx * own * size}px, ${fit.dy * own * size}px) scale(${k})` : undefined,
            }}
          />
        ) : (
          <div className="rounded-[22%] bg-white/15" style={{ width: size, height: size }} />
        )}
        {props.who && <WhoBadge who={props.who} size={size} dark={props.dark} />}
      </div>
      <div
        ref={props.dotRef}
        data-dot={item.key}
        data-on={props.showDot ? 1 : 0}
        className="pointer-events-none absolute left-0 top-0 flex items-center justify-center"
        style={{ width: props.markSize, height: props.markSize, opacity: props.showDot ? 1 : 0, transition: "opacity 160ms ease-out", willChange: "transform" }}
      >
        <span
          className="shrink-0 rounded-full"
          style={{
            [props.upright ? "height" : "width"]: props.mark === "line" ? Math.max(props.markLong, props.markSize) : props.markSize,
            [props.upright ? "width" : "height"]: props.mark === "line" ? Math.max(3, props.markSize * 0.75) : props.markSize,
            background: props.markColor ?? (props.markLight ? "rgba(255,255,255,.92)" : "rgba(0,0,0,.78)"),
            // A thin rim of the other colour: seen on any wallpaper through clear glass.
            boxShadow: props.markLight ? "0 0 0 var(--hair) rgba(0,0,0,.35), 0 0 3px rgba(0,0,0,.35)" : "0 0 0 var(--hair) rgba(255,255,255,.55), 0 0 3px rgba(255,255,255,.5)",
            transition: "width 200ms var(--ease-move), height 200ms var(--ease-move)",
          }}
        />
      </div>
    </>
  );
}
