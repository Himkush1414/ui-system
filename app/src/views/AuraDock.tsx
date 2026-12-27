// The Aura dock: the floating dock's slab of glass in two halves that curve
// around a small orb. One simulation (lib/aura.ts) and one loop for all that
// moves. Icons are the very ones of the other docks (DockIcon); the glass is
// painted here with Windows' own blur behind it, in the same outline
// (lib/auraHalves.ts, glass.rs glass_outlines); only the orb is a shader. The
// loop runs while something moves; at rest the orb alone is drawn, a few times
// a second, and after a while nothing at all.
import { groupKey, isGroup, joined, placedIn, withGroups, type AuraGroup } from "../lib/auraGroups";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Aura, between, glide, sides, type AuraIn, type Drawn, type Glide } from "../lib/aura";
import { ball, halves, measureHalves, paintHalves, type GlassLook } from "../lib/auraHalves";
import { TIP_MAX_W, geometry } from "../lib/dock";
import { iconUrl, useIcon } from "../lib/icons";
import { DEMO, ipc, on, onOwn, type BrowserProfile, type Foreground, type MediaState, type Pin, type PowerState, type RunningApp, type ViewMonitor } from "../lib/ipc";
import { canGlass, draw, keepReady } from "../lib/liquid/gl";
import { MOODS, ORB, ORB_SHADER, orbUniforms, toward, type OrbLook, type OrbState } from "../lib/liquid/orb";
import { groupByProfile, isBrowser, shortName } from "../lib/profiles";
import { a11yGlass, setOverride, type Settings } from "../lib/settings";
import { soft } from "../lib/shape";
import { DockIcon, buildItems, type AppItem, type Item, type Who } from "./Dock";
import { NineDots, StaySign } from "./parts/DockWidgets";
import { plain } from "./parts/Orb";
import type { DockAppMenu } from "./Popup";

type Rect = [number, number, number, number];
/** The orb drifts this long after something happened, then comes to rest: a dock
 *  nobody looks at draws nothing at all. */
const DRIFT = { on: 7000, out: 1800 };
type Tile = { key: string; name: string; stays: boolean; item: Item | null; group?: AuraGroup };
const PANEL = "§panel";
const DRAG_PX = 5;

export default function AuraDock({ settings, mon, apps, pins, fg, power, trashItems, who }: { settings: Settings; mon: ViewMonitor; apps: RunningApp[]; pins: Pin[]; /** Whose browser windows they are. */ who: Who; fg: Foreground | null; power: PowerState | null; trashItems: number }) {
  const d = settings.dock;
  const look = d.aura;
  const pos = d.position;
  const across = pos === "bottom";
  const dpr = window.devicePixelRatio || 1;
  const dark = document.documentElement.dataset.theme !== "light";
  const still = settings.animations.reduceMotion;
  const orbAt = look.orb.on ? look.orb.at : "none";

  // -------------------------------------------------------------- what is in it
  const tiles = useMemo((): Tile[] => {
    const all = buildItems(pins, apps, settings, [], who).filter((x) => x.kind !== "separator" && !(look.runningOnly && x.kind === "app" && !x.app));
    const by = new Map(all.map((item): [string, Tile] => [item.key, { key: item.key, name: (item as AppItem).name, stays: item.kind !== "app" || item.pinned, item }]));
    // Apps that share a tile. With what runs alone, each shows by itself.
    const groups = look.runningOnly ? [] : look.groups;
    for (const g of groups) by.set(groupKey(g), { key: groupKey(g), name: g.name, stays: true, item: null, group: g });
    const pinned = (k: string) => (by.get(k)?.item as AppItem | undefined)?.pinned === true;
    return [{ key: PANEL, name: "This dock", stays: true, item: null }, ...withGroups(all.map((x) => x.key), groups, pinned).map((k) => by.get(k)!)];
  }, [pins, apps, settings, look.runningOnly, look.groups, who]);
  const running = useMemo(() => new Set(tiles.filter((t) => d.showRunningDots && (t.group ? t.group.items.some((p) => apps.some((a) => a.key === p.key)) : t.item?.kind === "app" && t.item.app)).map((t) => t.key)), [tiles, apps, d.showRunningDots]);
  const [order, setOrder] = useState<string[] | null>(null); // while one is dragged, and until it is saved
  const placed = useMemo(() => (order ? [...tiles].sort((a, b) => rank(order, a.key) - rank(order, b.key)) : tiles), [tiles, order]);
  const split = useRef<number | undefined>(undefined);
  const parts = useMemo(() => {
    const h = sides(placed, orbAt, split.current);
    split.current = h.left.length || undefined;
    return h;
  }, [placed, orbAt]);
  const long = across ? mon.width : mon.height;
  // The floating dock's own measures; the orb takes the room of two icons.
  const g = useMemo(() => geometry(settings, mon, Array.from({ length: tiles.length + (orbAt === "none" ? 0 : 2) }, () => ({})), dpr), [settings, mon, tiles.length, orbAt, dpr]);
  const m = useMemo(() => measureHalves(g, look.orb.size, orbAt !== "none", dpr), [g, look.orb.size, orbAt, dpr]);
  /** Icons stand a little above the slab's middle: there are marks below them. */
  const raise = g.padBottom + g.s / 2 - g.dockH / 2;
  const maxSize = g.s * g.M;

  // ------------------------------------------------------------ its window
  const zone = g.zoneH;
  const [W, H] = across ? [mon.width, zone] : [zone, mon.height];
  const origin: [number, number] = pos === "bottom" ? [0, mon.height - H] : pos === "left" ? [0, 0] : [mon.width - W, 0];
  useEffect(() => void ipc.place(origin[0], origin[1], W, H), [origin[0], origin[1], W, H]);
  /** (Along the dock, up from its middle line) to a place in the window. */
  const xy = useCallback((x: number, up: number): [number, number] => (pos === "bottom" ? [x, H - m.middle - up] : pos === "left" ? [m.middle + up, x] : [W - m.middle - up, x]), [pos, H, W, m.middle]);
  const back = useCallback((px: number, py: number): [number, number] => (pos === "bottom" ? [px, H - m.middle - py] : pos === "left" ? [py, px - m.middle] : [py, W - m.middle - px]), [pos, H, W, m.middle]);
  const span = useCallback((a: number, b: number, lo: number, hi: number): Rect => (pos === "bottom" ? [a, H - hi, b - a, hi - lo] : pos === "left" ? [lo, a, hi - lo, b - a] : [W - hi, a, hi - lo, b - a]), [pos, H, W]);

  // -------------------------------------------------------------- the glass
  const canvas = useRef<HTMLCanvasElement>(null);
  const orbEl = useRef<HTMLCanvasElement>(null);
  const tipEl = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const pics = useRef(new Map<string, HTMLElement>());
  const dots = useRef(new Map<string, HTMLElement>());
  const films = useRef(new Map<string, HTMLElement>());
  const keysEl = useRef<HTMLSpanElement>(null);
  // What has gone is drawn until it has vanished.
  const seen = useRef(new Map<string, Tile>());
  const [, redraw] = useState(0);
  for (const t of tiles) seen.current.set(t.key, t);
  const [ready, setReady] = useState(false);
  const orbSide = Math.ceil(m.orb * 2.3 * dpr);
  const orbLook: OrbLook = useMemo(() => ({ ...ORB, ...look.orb.look }), [look.orb.look]);

  const S = useRef({
    aura: new Aura(), last: 0, raf: 0, timer: 0, dirty: true, moved: false, ready: false,
    pointer: null as number | null, hovering: false, menu: false, press: null as string | null,
    drag: null as null | { key: string; id: number; from: [number, number]; grab: [number, number]; x: number; up: number; active: boolean; out: boolean; /** Held over this tile: let go, and they share one. */ into: string | null; over: string | null; since: number }, click: true,
    starting: new Map<string, number>(),
    window: false, covered: false, revealed: false, hidden: false, gone: false, hideTimer: 0,
    mood: { ...MOODS.idle }, phase: 0, level: 0, peak: 0, orbLast: 0, woke: 0,
    size: m, fromSize: m, toSize: { x: 1, v: 0 } as Glide, last_m: m,
    away: false, hit: "", glass: "", closed: null as { key: string; at: number } | null,
  }).current;

  if (S.last_m !== m) {
    if (S.last_m.s !== m.s) (S.fromSize = S.size), (S.toSize = { x: 0, v: 0 });
    S.last_m = m;
  }

  // What the orb is about: only things that are really going on.
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [note, setNote] = useState<"success" | "error" | null>(null);
  const [playing, setPlaying] = useState(false);
  const [starts, setStarts] = useState(0);
  const state: OrbState | "music" = note ?? (busy.size ? "searching" : starts ? "thinking" : playing ? "music" : "idle");
  const tell = useCallback((n: "success" | "error") => {
    setNote(n);
    window.setTimeout(() => setNote((x) => (x === n ? null : x)), 1300);
  }, []);
  useEffect(() => {
    void ipc.media().then((x) => setPlaying(!!x?.playing), () => {});
    const un = [
      on<MediaState | null>("media-changed", (x) => setPlaying(!!x?.playing)),
      on<[string, boolean]>("orb-busy", ([who, is]) => setBusy((b) => (b.has(who) === is ? b : new Set(is ? [...b, who] : [...b].filter((x) => x !== who))))),
      on<"success" | "error">("orb-note", tell),
    ];
    return () => un.forEach((u) => void u.then((f) => f()));
  }, [tell]);
  // The sound's level, from the output meter alone, while music plays and it is seen.
  const listens = state === "music" && !still && orbAt !== "none";
  useEffect(() => {
    if (!listens) return void (S.peak = 0);
    let busy = false;
    const t = window.setInterval(async () => {
      if (busy || S.hidden) return;
      busy = true;
      S.peak = await ipc.audioPeak().catch(() => 0);
      busy = false;
    }, 60);
    return () => clearInterval(t);
  }, [listens]);
  // Nobody is there: the orb rests too.
  useEffect(() => {
    const t = window.setInterval(() => void ipc.someoneThere().then((there) => {
      if (S.away === there) (S.away = !there), kick();
    }, () => {}), 30_000);
    return () => clearInterval(t);
  }, []);

  /** Over the dock's own two buttons nothing grows. */
  const onKeys = () => S.pointer !== null && Math.abs(S.pointer - S.aura.at(-1e4, PANEL)) < (m.s + m.gap) / 2;
  const input = (): AuraIn => ({
    m: S.size, middle: long / 2, orbAt, left: parts.left, right: parts.right, running, quick: 42, pointer: S.menu || S.drag?.active || onKeys() ? null : S.pointer, shown: !S.hidden && S.ready,
    orbScale: { idle: 1, music: 1, listening: 1.04, thinking: 0.96, searching: 1.03, speaking: 1.02, success: 1.06, error: 0.95 }[state],
    drag: S.drag?.active ? { key: S.drag.key, x: S.drag.x, up: S.drag.up } : null, press: S.press, starting: new Set(S.starting.keys()), speed: settings.animations.speed, still,
  });
  const saver = !!power?.saver;
  const tick = useRef<(now: number) => void>(() => {});
  const run = useRef((now: number) => tick.current(now)).current;
  const kick = useCallback(() => {
    S.dirty = true;
    S.woke = performance.now();
    if (S.timer) clearTimeout(S.timer), (S.timer = 0);
    if (!S.raf) S.raf = requestAnimationFrame(run);
  }, []);
  tick.current = (now) => {
    S.raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - S.last) / 1000));
    S.last = now;
    // One app more or less can make all of them smaller or larger: in one go with
    // everything else.
    const grows = still ? ((S.toSize = { x: 1, v: 0 }), false) : glide(S.toSize, 1, 14 * settings.animations.speed, dt);
    S.size = S.toSize.x >= 1 ? m : between(S.fromSize, m, S.toSize.x);
    const i = input();
    S.level += (S.peak - S.level) * (1 - Math.exp(-dt / (S.peak > S.level ? 0.05 : 0.16)));
    const moves = S.aura.step(i, dt) || grows;
    const slow = still || saver || S.away || !canGlass();
    let [turning, asleep] = [false, false];
    if (orbAt !== "none") {
      if (slow) Object.assign(S.mood, MOODS[state]);
      else turning = toward(S.mood, MOODS[state], dt);
      if (state !== "idle" || turning || moves) S.woke = Math.max(S.woke, now);
      const left = Math.min(1, Math.max(0, 1 - (now - S.woke - DRIFT.on) / DRIFT.out));
      asleep = left === 0;
      S.phase += slow ? 0 : dt * S.mood.flow * left * left * (3 - 2 * left);
    }
    // The last picture is the one at rest, on whole pixels.
    if (S.dirty || moves || S.moved) paintGlass(i, !moves);
    S.moved = moves;
    // Hidden and dissolved: nothing left to click, nothing drawn.
    if (S.hidden && !S.gone && S.aura.form.x <= 0.001) {
      S.gone = true;
      void ipc.edgeWatch("dock", strip(), settings.reveal.dockDelayMs, false, pos, settings.reveal.zonePx);
    }
    region();
    S.dirty = false;
    const every = turning || state !== "idle" ? 1000 / 40 : 1000 / 20;
    if (orbAt !== "none" && !S.gone && (moves || turning || now - S.orbLast >= every - 4)) (S.orbLast = now), paintOrb();
    if (moves || turning) S.raf = requestAnimationFrame(run);
    else if (!slow && !asleep && orbAt !== "none" && !S.gone && !document.hidden) S.timer = window.setTimeout(() => ((S.timer = 0), (S.raf ||= requestAnimationFrame(run))), every - 6);
  };
  useEffect(kick);
  useEffect(() => {
    keepReady(120_000);
    // The slab of the style there was before would stay behind this one.
    void ipc.glassTrack(null);
    void ipc.glassPlace([-90, -90, 20, 20], 10);
    // Coming back after a while: from now on, not from then.
    const seen = () => ((S.last = performance.now()), kick());
    document.addEventListener("visibilitychange", seen);
    return () => (document.removeEventListener("visibilitychange", seen), cancelAnimationFrame(S.raf), clearTimeout(S.timer), clearTimeout(S.hideTimer), void ipc.glassOutlines([], 0, [0, 0, 0, 0]));
  }, []);

  /** As the slab of the other docks (Dock.tsx, `glassStyle`). */
  const glass = useMemo((): GlassLook => {
    const [r, gr, b] = (dark ? d.tintDark : d.tintLight).split(",").map((v) => Number(v.trim()));
    const a = a11yGlass(settings, [r, gr, b, d.opacity], dark ? [255, 255, 255, 0.1 + 0.14 * d.edge] : [0, 0, 0, 0.1]);
    return { ...a, edge: d.edge, reflection: d.reflection, shadow: d.shadow };
  }, [settings, d, dark]);
  /** The part of the window the canvas covers: only as long as it needs to be. */
  const area = useMemo((): Rect => {
    const half = tiles.length * (m.s + m.gap) * 0.5 + m.pad + m.ring + (m.M - 1) * (m.s + m.gap) * m.reach * 0.6 + m.s * 3;
    const a = Math.max(0, Math.floor(long / 2 - half - (orbAt === "none" ? 0 : m.s * 2)));
    return span(a, Math.min(long, long - a), 0, zone);
  }, [tiles.length, m, long, span, zone, orbAt]);

  function paintGlass(i: AuraIn, rest: boolean) {
    const c = canvas.current;
    const to = c?.getContext("2d");
    if (!c || !to) return;
    const D = S.aura.draw(i);
    const s = D.shape;
    const px = (v: number) => (rest ? Math.round(v * dpr) / dpr : v);
    [s.from, s.to, s.orb.x] = [px(s.from), px(s.to), px(s.orb.x)];
    // For the page tests: what is where.
    if (DEMO) (window as unknown as { uisAura: object }).uisAura = { ...D, m, raise, form: S.aura.form.x };
    const [ax, ay, aw, ah] = area;
    to.setTransform(1, 0, 0, 1, 0, 0);
    to.clearRect(0, 0, c.width, c.height);
    to.setTransform(dpr, 0, 0, dpr, -ax * dpr, -ay * dpr);
    const [top, bottom] = across ? [xy(0, s.high / 2)[1], xy(0, -s.high / 2)[1]] : [s.from, s.to];
    paintHalves(to, s, xy, glass, dpr, { top, bottom, all: [ax, ay, aw, ah] });
    c.dataset.drawn = "glass";
    for (const x of D.icons) place(x, rest, i);
    // Gone, and nothing of it left to see.
    const there = new Set(D.icons.map((x) => x.key));
    const now = new Set(live.current.tiles.map((t) => t.key));
    const old = [...seen.current.keys()].filter((k) => !there.has(k) && !now.has(k));
    if (old.length) old.forEach((k) => seen.current.delete(k)), redraw((n) => n + 1);
    // The orb's own canvas goes with it.
    if (orbEl.current) {
      const [ox, oy] = xy(s.orb.x, 0);
      orbEl.current.style.transform = `translate3d(${Math.round((ox - orbSide / dpr / 2) * dpr) / dpr}px, ${Math.round((oy - orbSide / dpr / 2) * dpr) / dpr}px, 0)`;
      orbR.current = s.orb.r;
    }
    // Windows' blur, a hair inside the outline that is painted.
    const key = `${[s.from, s.to, s.orb.x, s.orb.ring, s.orb.r, s.high].map((v) => v.toFixed(1))},${s.there.toFixed(2)},${d.blur},${d.radius},${xy(0, 0)}`;
    if (key !== S.glass) {
      S.glass = key;
      const both = halves(s, 0.5 / dpr);
      const round = ball(s, 1 / dpr);
      void ipc.glassOutlines([...both.map((o) => o.points), ...(round.length ? [round] : [])].map((p) => p.map(([x, y]) => xy(x, y))), s.there * Math.min(1, ...both.map((o) => o.there)) * Math.min(1, d.blur / 24), [0, 0, 0, 0]);
    }
    tip(D.icons);
  }
  /** One icon, its button, its mark, and the film of glass it comes and goes in. */
  function place(x: Drawn, rest: boolean, i: AuraIn) {
    const held = i.drag?.key === x.key;
    if (x.key === PANEL) {
      const el = keysEl.current;
      const [kx, ky] = xy(x.x, 0);
      const at = (v: number, long: number) => Math.round((v - long / 2) * dpr) / dpr;
      if (el) (el.style.transform = `translate3d(${at(kx, el.offsetWidth)}px, ${at(ky, el.offsetHeight)}px, 0)`), (el.style.opacity = `${x.there}`), (el.style.visibility = x.there < 0.01 ? "hidden" : "visible");
      return;
    }
    let [ix, iy] = xy(x.x, x.up + raise);
    // On whole pixels at rest; while it moves, wherever it is.
    if (rest && !held && Math.abs(x.size - m.s) < 0.01) [ix, iy] = [ix, iy].map((v) => Math.round((v - m.s / 2) * dpr) / dpr + m.s / 2);
    const spot = `translate3d(${ix}px, ${iy}px, 0) translate(-50%, -50%)`;
    const b = els.current.get(x.key);
    if (b) b.style.transform = `translate3d(${ix - m.s / 2}px, ${iy - m.s / 2}px, 0) scale(${Math.max(0.01, x.size / m.s)})`;
    const p = pics.current.get(x.key);
    if (p) {
      p.style.transform = `${spot} scale(${Math.max(0.001, x.size / maxSize)})`;
      p.style.opacity = `${Math.max(0, Math.min(1, x.there)) * (held && S.drag?.out ? 0.75 : 1)}`;
      p.style.filter = i.press === x.key ? "brightness(.62)" : S.drag?.into === x.key ? "brightness(1.12)" : x.grow < 0.97 && !i.still ? `blur(${((1 - x.grow) * m.s * 0.07).toFixed(2)}px)` : "";
      p.style.zIndex = held ? "2" : "";
    }
    // A breath of glass around it while it comes or goes, and nothing after.
    const f = films.current.get(x.key);
    if (f) {
      f.style.opacity = i.still ? "0" : `${Math.max(0, 4 * x.grow * (1 - x.grow)) * 0.8}`;
      f.style.transform = `${spot} scale(${(x.size / maxSize) * (1.14 - 0.1 * x.grow)})`;
    }
    const o = dots.current.get(x.key);
    if (o) {
      const [dx, dy] = xy(x.x, g.mark.at - g.dockH / 2);
      const half = g.mark.size / 2;
      const on = (v: number, now: boolean) => (now ? Math.round((v - half) * dpr) / dpr : v - half);
      o.style.transform = `translate3d(${on(dx, rest || !across)}px, ${on(dy, rest || across)}px, 0)`;
      o.style.opacity = `${x.mark < 0.02 ? 0 : x.mark}`;
    }
  }
  const orbR = useRef(0);
  function paintOrb() {
    const c = orbEl.current;
    const to = c?.getContext("2d");
    if (!c || !to) return;
    // With the sound it swells a little; the glass around it need not know.
    const r = orbR.current * dpr * (1 + S.level * 0.055);
    if (r < 1) return to.clearRect(0, 0, c.width, c.height);
    const o = c.width / 2 - r;
    const near = S.hovering && S.pointer !== null ? Math.max(-1, Math.min(1, (S.pointer - S.aura.at(long / 2)) / (m.s * 4))) : 0;
    const lean: [number, number] = across ? [near, 0] : [0, near];
    const ok = draw(to, c.width, c.height, [{ name: "orb", shader: ORB_SHADER, part: [o, o, r * 2, r * 2], uniforms: orbUniforms(orbLook, S.mood, S.phase, S.level, !dark, lean) }]);
    c.dataset.drawn = ok ? "gl" : "plain";
    if (!ok) to.clearRect(0, 0, c.width, c.height), plain(to, r * 2, orbLook, o);
  }
  const named = (t: Tile | undefined) => {
    const p = (t?.item as AppItem | undefined)?.who;
    return !t || t.key === PANEL ? "" : p ? `${t.name}  \u00b7  ${shortName(p.name)}` : t.name;
  };
  function tip(icons: Drawn[]) {
    const el = tipEl.current;
    if (!el) return;
    const drag = S.drag?.active ? S.drag : null;
    const key = drag ? drag.key : S.hovering && !S.menu && !S.hidden && S.pointer !== null && !onKeys() ? S.aura.hit(input(), S.pointer) : null;
    const x = icons.find((k) => k.key === key);
    const say = drag ? (drag.into ? (isGroup(drag.into) ? `Into ${tiles.find((t) => t.key === drag.into)?.name}` : `Group with ${tiles.find((t) => t.key === drag.into)?.name}`) : drag.out && isGroup(drag.key) ? "Ungroup" : drag.out && pins.some((p) => p.key === drag.key) ? "Remove" : "") : named(tiles.find((t) => t.key === key));
    if (!x || !say) return void (el.style.opacity = "0");
    if (el.textContent !== say) el.textContent = say;
    const [tx, ty] = xy(x.x, x.up + raise + x.size / 2 + m.s * 0.15);
    const by = pos === "bottom" ? "translate(-50%, -100%)" : pos === "left" ? "translate(0, -50%)" : "translate(-100%, -50%)";
    el.style.transform = `translate3d(${Math.round(tx * dpr) / dpr}px, ${Math.round(ty * dpr) / dpr}px, 0) ${by}`;
    el.style.opacity = "1";
  }

  // It comes when its pictures are there; one that never comes keeps nobody away.
  useEffect(() => {
    let alive = true;
    const come = () => {
      if (!alive || S.ready) return;
      S.ready = true;
      S.last = performance.now();
      setReady(true);
      kick();
    };
    const icons = tiles.flatMap((t) => (t.group ? t.group.items.slice(0, 4).map((p) => p.icon) : t.item?.kind === "app" ? [t.item.icon] : []));
    const got = icons.map(async (src) => {
      if (!(await iconUrl(src).catch(() => null))) void ipc.log("aura: an icon could not be read, a blank tile stands for it");
    });
    const t = window.setTimeout(come, 1200);
    void Promise.allSettled(got).then(come);
    return () => ((alive = false), clearTimeout(t));
  }, [tiles, kick]);

  // -------------------------------------------------------- shown and hidden
  const rest = () => (S.aura.rest()[1] > S.aura.rest()[0] ? S.aura.rest() : ([long / 2 - 60, long / 2 + 60] as [number, number]));
  const strip = (): Rect => {
    const [x, y, w, h] = span(...rest(), 0, 2);
    return [x + origin[0], y + origin[1], w, h];
  };
  function region() {
    let rects: Rect[] = [];
    if (S.drag?.active) rects = [[0, 0, W, H]];
    else if (!S.gone) {
      const [a, b] = rest();
      const wide = S.hovering || S.menu ? (m.M - 1) * (m.s + m.gap) * m.reach * 0.5 + 90 : 12;
      rects = [span(a - wide, b + wide, S.revealed ? 0 : Math.max(0, m.middle - m.high / 2 - 10), S.hovering || S.menu ? zone : m.middle + m.high / 2 + 12)];
    }
    const key = rects.map((r) => r.map(Math.round).join()).join(";");
    if (key !== S.hit) (S.hit = key), void ipc.hit(rects);
    const [x, y, w, h] = span(...rest(), 0, m.middle + m.high / 2).map(Math.round);
    const covers = `${x},${y},${w},${h}`;
    if (covers !== lastArea.current) (lastArea.current = covers), void ipc.dockArea(x + origin[0], y + origin[1], w, h);
  }
  const lastArea = useRef("");
  const held = useRef("");
  const apply = () => {
    const hide = S.covered && !S.revealed && !S.hovering && !S.menu && !S.drag?.active;
    const hold = JSON.stringify({ mon: mon.index, revealed: S.revealed && !hide, active: S.revealed || S.hovering || S.menu });
    if (hold !== held.current) (held.current = hold), void ipc.broadcast("dock-hold", JSON.parse(hold));
    if (hide === S.hidden) return kick();
    S.hidden = hide;
    if (!hide) (S.gone = false), void ipc.edgeWatch("dock", null);
    kick();
  };
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    const set = (c: boolean) => {
      S.window = c;
      S.covered = !d.stay && (c || d.away.on);
      if (!S.covered) S.revealed = false;
      applyRef.current();
    };
    set(S.window);
    let heard = false;
    void ipc.dockCovered().then((c) => heard || set(c));
    const un = [
      onOwn<boolean>("dock-covered", (c) => ((heard = true), set(c))),
      onOwn<string>("edge-hit", (id) => id === "dock" && S.hidden && ((S.revealed = true), applyRef.current())),
      onOwn<string>("edge-left", (id) => id === "dock" && window.setTimeout(() => leaveRef.current(), 30)),
      onOwn("popup-closed", () => {
        if (!S.menu) return;
        S.menu = false;
        S.closed = { key: S.press ?? "", at: performance.now() };
        S.press = null;
        leaveRef.current();
        kick();
      }),
    ];
    return () => un.forEach((u) => void u.then((f) => f()));
  }, [d.stay, d.away.on]);
  useEffect(() => () => void ipc.edgeWatch("dock", null), []);

  // ------------------------------------------------------------- the pointer
  const inside = (x: number, up: number) => {
    const [a, b] = rest();
    return x >= a && x <= b && up >= -m.middle && up <= m.high / 2 + (S.hovering ? m.s * (m.M - 1) + 6 : 4);
  };
  const leaveRef = useRef<() => void>(() => {});
  leaveRef.current = async () => {
    if (S.menu || S.drag?.active) return;
    // The WebView says "left" when its region changes: ask Windows.
    const c = await ipc.cursor();
    if (c && inside(...back(c[0], c[1]))) return;
    if (S.hovering) (S.hovering = false), (S.pointer = null), (S.press = null);
    clearTimeout(S.hideTimer);
    if (S.covered && S.revealed)
      S.hideTimer = window.setTimeout(() => {
        if (S.hovering || S.menu || S.drag?.active) return;
        S.revealed = false;
        applyRef.current();
      }, d.away.on ? d.away.leave : settings.reveal.hideDelayMs);
    applyRef.current();
  };
  const live = useRef({ tiles, parts, pins });
  live.current = { tiles, parts, pins };
  useEffect(() => {
    const place = (e: PointerEvent) => back(e.clientX, e.clientY);
    const move = (e: PointerEvent) => {
      const [x, up] = place(e);
      const D = S.drag;
      if (D && e.pointerId === D.id) {
        if (!D.active && Math.hypot(x - D.from[0], up - D.from[1]) < DRAG_PX) return;
        D.active = true;
        S.press = null;
        S.hovering = true;
        [D.x, D.up] = [x - D.grab[0], Math.max(-m.high * 0.2, Math.min(zone - m.middle - m.s * 0.6, up - D.grab[1]))];
        D.out = up > m.high / 2 + m.s * 0.5;
        // Over the middle of another for a moment: into it. The others wait.
        const on = !D.out && !isGroup(D.key) && !look.runningOnly ? live.current.tiles.find((t) => t.key !== D.key && (t.group || t.item?.kind === "app") && Math.abs(S.aura.at(0, t.key) - D.x) < m.s * 0.3)?.key ?? null : null;
        if (on !== D.over) [D.over, D.since, D.into] = [on, performance.now(), null];
        if (on) window.setTimeout(() => S.drag === D && D.over === on && performance.now() - D.since > 330 && ((D.into = on), kick()), 350);
        if (!on) reorder(D);
        return kick();
      }
      if (S.menu || S.hidden) return;
      if (!inside(x, up)) return void (S.hovering && leaveRef.current());
      clearTimeout(S.hideTimer);
      const came = !S.hovering;
      S.hovering = true;
      S.pointer = x;
      if (came) applyRef.current();
      kick();
    };
    const up = (e: PointerEvent) => {
      const D = S.drag;
      if (!D || e.pointerId !== D.id) return;
      S.drag = null;
      S.press = null;
      if (D.active) {
        S.click = false;
        window.setTimeout(() => (S.click = true), 60);
        // Let go over another at once: that place is meant, not a group.
        if (e.type === "pointerup") dropped(D, D.over && !D.into ? reorder(D, D.x + D.grab[0] > D.from[0] ? D.over : undefined) : order);
        else setOrder(null);
        S.aura.letGo(D.key, D.x, D.up);
      }
      leaveRef.current();
      kick();
    };
    const left = () => leaveRef.current();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    document.documentElement.addEventListener("pointerleave", left);
    window.addEventListener("blur", left);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.documentElement.removeEventListener("pointerleave", left);
      window.removeEventListener("blur", left);
    };
  });
  /** The others make room where it is held. */
  function reorder(D: { key: string; x: number }, past?: string): string[] {
    const keys = [...live.current.parts.left, ...live.current.parts.right].filter((k) => k !== D.key && k !== PANEL);
    const ends = new Set(live.current.tiles.filter((t) => t.item?.kind !== "app" && !t.group).map((t) => t.key));
    const apps = keys.filter((k) => !ends.has(k));
    const n = apps.filter((k) => (k === past ? true : S.aura.at(0, k) < D.x)).length;
    const next = [PANEL, ...apps.slice(0, n), D.key, ...apps.slice(n), ...keys.filter((k) => ends.has(k))];
    setOrder((o) => (o?.join("\n") === next.join("\n") ? o : next));
    return next;
  }
  function dropped(D: { key: string; out: boolean; into: string | null }, order: string[] | null) {
    const { tiles, pins } = live.current;
    const tile = tiles.find((t) => t.key === D.key);
    const it = tile?.item as AppItem | undefined;
    const pinOf = (x: AppItem): Pin => pins.find((p) => p.key === x.key) ?? { key: x.key, name: x.of?.name ?? x.name, target: x.target ?? x.key, icon: x.icon };
    order = order && order.filter((k) => k !== PANEL);
    const all = tiles.map((t) => t.key).filter((k) => k !== PANEL);
    const later = () => window.setTimeout(() => setOrder(null), 250);
    const groups = look.groups;
    const saved = (g: AuraGroup[]) => ({ dock: { aura: { groups: g } } });
    if (tile?.group) {
      // Off the dock: its apps are single again. Else it has a new place.
      if (D.out) return setOrder(null), void setOverride(["dock", "aura", "groups"], placedIn(all, groups).filter((g) => g !== tile.group && g.id !== tile.group!.id));
      return void setOverride(["dock", "aura", "groups"], placedIn(order ?? all, groups)).finally(later);
    }
    if (!it || it.kind !== "app") return setOrder(null);
    if (D.out) {
      setOrder(null);
      if (it.pinned) void ipc.setConfig({ pinned: pins.filter((p) => p.key !== it.key), overrides: saved(placedIn(all.filter((k) => k !== it.key), groups)) });
      return;
    }
    if (D.into) {
      const to = tiles.find((t) => t.key === D.into);
      const other = to?.item?.kind === "app" ? pinOf(to.item) : null;
      const both = [other, pinOf(it)].filter((p): p is Pin => !!p && !pins.some((x) => x.key === p.key));
      setOrder(null);
      return void ipc.setConfig({ pinned: [...pins, ...both], overrides: saved(joined(all, groups, pinOf(it), D.into, other, Date.now().toString(36))) });
    }
    const now = order ?? all;
    const keys = now.filter((k) => (tiles.find((t) => t.key === k)?.item as AppItem | undefined)?.kind === "app");
    const kept = new Set(pins.map((p) => p.key));
    const n = keys.indexOf(it.key);
    // Among the kept ones, or right after the last of them: it is kept too.
    const pin = it.pinned || keys.slice(n + 1).some((k) => kept.has(k)) || (n > 0 && kept.has(keys[n - 1]));
    const by = new Map(pins.map((p) => [p.key, p]));
    const next = keys.filter((k) => kept.has(k) || (k === it.key && pin)).map((k) => by.get(k) ?? pinOf(it));
    next.push(...pins.filter((p) => !keys.includes(p.key)));
    const moved = placedIn(now, groups);
    if (next.map((p) => p.key).join("\n") === pins.map((p) => p.key).join("\n") && moved.every((g, i) => g.after === groups[i].after)) return setOrder(null);
    void ipc.setConfig({ pinned: next, ...(groups.length ? { overrides: saved(moved) } : {}) }).finally(later);
  }

  // ---------------------------------------------------------- clicks and menus
  const open = (t: Tile, el: HTMLElement, kind: string, data: object = {}) => {
    if (S.closed?.key === t.key && performance.now() - S.closed.at < 250) return;
    const r = el.getBoundingClientRect();
    S.menu = true;
    S.press = t.key;
    kick();
    void ipc.popupOpen(kind, [r.left + origin[0], r.top + origin[1], r.width, r.height], { side: pos, gap: 0.45 * m.s, ...data });
  };
  const folder = (t: Tile, el: HTMLElement) =>
    open(t, el, "dock-folder", { group: t.group!.id, open: Object.fromEntries(apps.filter((a) => a.windows[0] && t.group!.items.some((p) => p.key === a.key)).map((a) => [a.key, a.windows[0].hwnd])) });
  const menu = (t: Tile, el: HTMLElement) => {
    const it = t.item;
    if (t.group) return folder(t, el);
    if (!it) return open(t, el, "dock-own");
    if (it.kind === "trash") return open(t, el, "dock-trash", { items: trashItems });
    if (it.kind !== "app") return open(t, el, "dock-uis");
    open(t, el, "dock-app", about(it));
  };
  const about = (it: AppItem, profiles?: (BrowserProfile | null)[]): DockAppMenu => {
    const [key, name, target] = [it.of?.key ?? it.key, it.of?.name ?? it.name, it.target ?? it.key];
    return { name, target, exe: it.app?.exe ?? (/\.exe$/i.test(it.icon) ? it.icon : null), pinned: it.pinned, pin: { key, name, target, icon: it.icon }, windows: it.app?.windows ?? [], fgHwnd: fg?.hwnd ?? null, scale: d.appScale[key] ?? 1, profiles, profilesOff: !settings.active.browserProfiles };
  };
  const click = async (t: Tile, el: HTMLElement) => {
    if (!S.click) return;
    const it = t.item;
    if (t.group) return folder(t, el);
    if (!it) return open(t, el, "dock-own");
    if (it.kind === "trash") return ipc.launch("shell:RecycleBinFolder");
    if (it.kind === "uis") return ipc.openUiSettings();
    if (it.kind !== "app") return;
    const wins = it.app?.windows ?? [];
    if (settings.active.browserProfiles && wins.length > 1 && isBrowser(it.app?.exe)) {
      // Windows of several people in one icon: which one is asked.
      const whose = await Promise.race([ipc.windowProfiles(wins.map((w) => w.hwnd)).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 400))]);
      if (whose && groupByProfile(wins, whose, it.name).length > 1) return open(t, el, "dock-profiles", about(it, whose));
    }
    if (!wins.length) {
      S.starting.set(it.key, window.setTimeout(() => ended(it.key), 9000));
      setStarts(S.starting.size);
      kick();
      return ipc.launch(it.target ?? it.key).catch(() => (ended(it.key), tell("error")));
    }
    if (wins.some((w) => w.hwnd === fg?.hwnd)) {
      for (const w of wins) if (w.onCurrentDesktop && !w.minimized) await ipc.minimize(w.hwnd);
      return;
    }
    return ipc.activate((wins.find((w) => w.onCurrentDesktop) ?? wins[0]).hwnd);
  };
  const ended = (key: string) => {
    clearTimeout(S.starting.get(key));
    S.starting.delete(key);
    setStarts(S.starting.size);
    kick();
  };
  useEffect(() => {
    // Its window is there: that is what was wanted.
    for (const key of [...S.starting.keys()]) if ((tiles.find((t) => t.key === key)?.item as AppItem | undefined)?.app) ended(key), tell("success");
  }, [tiles]);

  const box = (r: Rect): React.CSSProperties => ({ left: r[0], top: r[1], width: r[2], height: r[3] });
  return (
    <div className="fixed inset-0 overflow-hidden" style={{ width: W, height: H }} onContextMenu={(e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      const el = els.current.get(PANEL);
      if (el) open(tiles[0], el, "dock-own");
    }}>
      <canvas ref={canvas} data-aura={state} aria-hidden width={Math.round(area[2] * dpr)} height={Math.round(area[3] * dpr)} className="pointer-events-none absolute" style={box(area)} />
      {orbAt !== "none" && <canvas ref={orbEl} data-orb={state} aria-hidden width={orbSide} height={orbSide} className="pointer-events-none absolute left-0 top-0" style={{ width: orbSide / dpr, height: orbSide / dpr, willChange: "transform" }} />}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {[...seen.current.values()].filter((t) => t.key !== PANEL).map((t) => {
          const gone = !tiles.includes(t);
          const it = t.item;
          const app = it?.kind === "app" ? it : null;
          const front = !gone && !!app?.app?.windows.some((w) => w.hwnd === fg?.hwnd);
          const own = d.appScale[app?.of?.key ?? t.key] ?? 1;
          return (
            <span key={t.key} data-pic={t.key} className="contents">
              <span ref={keep(films, t.key)} className="absolute left-0 top-0" style={{ width: maxSize, height: maxSize, opacity: 0, ...soft("27%"), background: dark ? "linear-gradient(180deg, rgba(255,255,255,.26), rgba(255,255,255,.08))" : "linear-gradient(180deg, rgba(255,255,255,.75), rgba(255,255,255,.3))", boxShadow: `inset 0 0 0 ${maxSize / g.s / dpr}px rgba(255,255,255,${dark ? 0.4 : 0.9})` }} />
              {t.group ? (
                <span ref={keep(pics, t.key)} className="absolute left-0 top-0 grid grid-cols-2 place-content-center place-items-center" style={{ width: maxSize, height: maxSize, gap: maxSize * 0.07, ...soft("26%"), background: dark ? "rgba(255,255,255,.14)" : "rgba(255,255,255,.55)", boxShadow: `inset 0 0 0 ${maxSize / g.s / dpr}px rgba(255,255,255,${dark ? 0.18 : 0.7})`, willChange: "transform" }}>
                  {t.group.items.slice(0, 4).map((p) => <Little key={p.key} icon={p.icon} size={maxSize * 0.34} />)}
                </span>
              ) : it && it.kind !== "separator" && (
                <DockIcon
                  item={it} size={maxSize} rest={g.s} elRef={keep(pics, t.key)} dotRef={keep(dots, t.key)} trashFull={trashItems > 0} dim={false} onContextMenu={nothing} onPointerDown={nothing} onClick={nothing}
                  showDot={!gone && running.has(t.key)} mark={front ? "line" : "dot"} markColor={front ? "var(--uis-accent)" : undefined} markSize={g.mark.size} markLight={dark} markLong={(across ? 0.34 : 0.24) * g.s} upright={!across} dark={dark} origin="50% 50%"
                  even={d.evenIcons} scale={own} icons={look.icons === "glass" ? { ...d.icons, look: "glass" } : d.icons} wave={ready ? 1 : 0} delay={0} style="window" mirror={false} lit={front} who={app?.who} reduce={still}
                />
              )}
              {t.group && <span ref={keep(dots, t.key)} className="absolute left-0 top-0 rounded-full" style={{ width: g.mark.size, height: g.mark.size, opacity: 0, background: dark ? "rgba(255,255,255,.92)" : "rgba(0,0,0,.78)" }} />}
            </span>
          );
        })}
      </div>
      {orbAt !== "none" && <OrbButton size={m.orb * 2} at={xy(orbAt === "centre" ? long / 2 : S.aura.at(long / 2), 0)} onOpen={() => void ipc.launcherOpen().then((ok) => ok || ipc.openUiSettings())} />}
      <span ref={keysEl} role="group" aria-label="This dock" className="absolute left-0 top-0 flex items-center justify-between" style={{ flexDirection: across ? "column" : "row", [across ? "width" : "height"]: g.s, [across ? "height" : "width"]: g.dockH * 0.8, color: dark ? "rgba(255,255,255,.92)" : "rgba(20,22,28,.8)" }}>
        <button ref={keep(els, PANEL)} type="button" data-tile={PANEL} aria-label="This dock: how it looks" title="This dock: how it looks" onClick={(e) => open(tiles[0], e.currentTarget, "dock-own")} className={key} style={{ [across ? "width" : "height"]: "100%", [across ? "height" : "width"]: "56%" }}><NineDots size={g.dockH * 0.27} /></button>
        <button type="button" role="switch" aria-checked={d.stay} aria-label="Always show the dock" title={d.stay ? "Pinned: always there. Click for smart hide" : "Smart hide: it goes when a window is in its place. Click to pin it"} onClick={() => void setOverride(["dock"], { stay: !d.stay, away: { on: false } })} className={key} style={{ [across ? "width" : "height"]: "100%", [across ? "height" : "width"]: "40%" }}><StaySign size={Math.round(g.dockH * 0.23)} stay={d.stay} dark={dark} /></button>
      </span>
      {tiles.filter((t) => t.key !== PANEL).map((t) => (
        <button
          key={t.key}
          ref={keep(els, t.key)}
          type="button"
          aria-label={named(t)}
          data-tile={t.key}
          className="absolute left-0 top-0 cursor-default touch-none rounded-[26%] outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
          style={{ width: m.s, height: m.s }}
          onPointerDown={(e) => {
            if (e.button !== 0 || S.menu) return;
            S.press = t.key;
            kick();
            if ((t.item?.kind !== "app" || t.item.extra) && !t.group) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const [x, up] = back(e.clientX, e.clientY);
            S.drag = { key: t.key, id: e.pointerId, from: [x, up], grab: [x - S.aura.at(long / 2, t.key), up], x, up, active: false, out: false, into: null, over: null, since: 0 };
          }}
          onPointerUp={() => S.menu || ((S.press = null), kick())}
          data-group={t.group ? t.group.items.length : undefined}
          onClick={(e) => void click(t, e.currentTarget)}
          onContextMenu={(e) => (e.preventDefault(), menu(t, e.currentTarget))}
        />
      ))}
      <div
        ref={tipEl}
        className={`pointer-events-none absolute left-0 top-0 overflow-hidden text-ellipsis whitespace-nowrap rounded-full px-[10px] text-[13.5px] font-medium leading-[28px] ${dark ? "text-white/92" : "text-black/85"}`}
        style={{ height: 28, maxWidth: TIP_MAX_W, opacity: 0, transition: "opacity 120ms ease-out", background: dark ? "rgba(30,30,32,.82)" : "rgba(248,248,250,.9)", boxShadow: dark ? "inset 0 0 0 var(--hair) rgba(255,255,255,.14), var(--lift-2)" : "inset 0 0 0 var(--hair) rgba(0,0,0,.12), var(--lift-2)" }}
      />
    </div>
  );
}
const nothing = () => {};
const key = "flex cursor-default items-center justify-center rounded-[28%] outline-none transition-[background,transform] duration-150 hover:bg-[color-mix(in_srgb,currentColor_15%,transparent)] active:scale-[.92] focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]";
/** An element in one of the maps for as long as it is there. */
const keep = (all: { current: Map<string, HTMLElement> }, key: string) => (el: HTMLElement | null) => void (el ? all.current.set(key, el) : all.current.delete(key));
/** One of the four in a group's tile. */
function Little({ icon, size }: { icon: string; size: number }) {
  const src = useIcon(icon);
  return src ? <img src={src} alt="" draggable={false} style={{ width: size, height: size }} /> : <span style={{ width: size, height: size }} />;
}
const rank = (order: string[], key: string) => (order.includes(key) ? order.indexOf(key) : order.length);

function OrbButton({ size, at: [x, y], onOpen }: { size: number; at: [number, number]; onOpen: () => void }) {
  return <button type="button" aria-label="Search and start apps" title="Search and start apps" onClick={onOpen} className="absolute cursor-default rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ width: size, height: size, left: x - size / 2, top: y - size / 2 }} />;
}
