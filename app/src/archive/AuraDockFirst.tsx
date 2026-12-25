// ARCHIVE. The Aura dock as it was first (24 December 2026), kept as it was and
// used nowhere: no style in the picker, no part of the built app. The one there
// is now is views/AuraDock.tsx. Its shaders: lib/liquid/auraGlass.ts, glyph.ts.
//
// The Aura dock: liquid glass around an orb. One simulation (lib/aura.ts), one
// loop, one canvas for all its glass (lib/liquid); the page itself is only
// buttons without a look, for clicks, names and the keyboard. Windows blurs
// what is behind, in the same outline (glass.rs glass_outlines). The loop runs
// while something moves; at rest only the orb is drawn, a few times a second.
import { groupKey, isGroup, joined, placedIn, withGroups, type AuraGroup } from "../lib/auraGroups";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Aura, between, glide, measure, outlines, sides, type AuraIn, type Drawn, type Glide } from "../lib/aura";
import { logoAt } from "../lib/brand";
import { TIP_MAX_W } from "../lib/dock";
import { iconUrl } from "../lib/icons";
import { DEMO, ipc, on, onOwn, type Foreground, type MediaState, type Pin, type PowerState, type RunningApp, type ViewMonitor } from "../lib/ipc";
import { AURA_SHADER, GLYPH_SHADER } from "../lib/liquid/auraGlass";
import { canGlass, draw, keepReady, type Job } from "../lib/liquid/gl";
import { beads, bin, letter, tray, drawnGlyph, glyphOf, type Glyph } from "../lib/liquid/glyph";
import { MOODS, ORB, ORB_SHADER, orbUniforms, toward, type OrbLook, type OrbState } from "../lib/liquid/orb";
import { a11yGlass, setOverride, type Settings } from "../lib/settings";
import { NOBODY, buildItems, type AppItem, type Item } from "../views/Dock";
import { plain } from "../views/parts/Orb";
import type { DockAppMenu } from "../views/Popup";

type Rect = [number, number, number, number];
/** The orb drifts this long after something happened, then comes to rest: a dock
 *  nobody looks at draws nothing at all. */
const DRIFT = { on: 7000, out: 1800 };
type Tile = { key: string; name: string; stays: boolean; item: Item | null; group?: AuraGroup };
const PANEL = "§panel";
const DRAG_PX = 5;

export default function AuraDock({ settings, mon, apps, pins, fg, power, trashItems }: { settings: Settings; mon: ViewMonitor; apps: RunningApp[]; pins: Pin[]; fg: Foreground | null; power: PowerState | null; trashItems: number }) {
  const d = settings.dock;
  // What its settings were when nobody had changed them.
  const look = { ...d.aura, coloured: false, glass: 0.5, light: 0.6 };
  const pos = d.position;
  const across = pos === "bottom";
  const dpr = window.devicePixelRatio || 1;
  const dark = document.documentElement.dataset.theme !== "light";
  const still = settings.animations.reduceMotion;
  const orbAt = look.orb.on ? look.orb.at : "none";

  // -------------------------------------------------------------- what is in it
  const tiles = useMemo((): Tile[] => {
    const all = buildItems(pins, apps, settings, [], NOBODY).filter((x) => x.kind !== "separator" && !(look.runningOnly && x.kind === "app" && !x.app));
    const by = new Map(all.map((item): [string, Tile] => [item.key, { key: item.key, name: (item as AppItem).name, stays: item.kind !== "app" || item.pinned, item }]));
    // Apps that share a tile. With what runs alone, each shows by itself.
    const groups = look.runningOnly ? [] : look.groups;
    for (const g of groups) by.set(groupKey(g), { key: groupKey(g), name: g.name, stays: true, item: null, group: g });
    const pinned = (k: string) => (by.get(k)?.item as AppItem | undefined)?.pinned === true;
    return [...withGroups(all.map((x) => x.key), groups, pinned).map((k) => by.get(k)!), { key: PANEL, name: "This dock", stays: true, item: null }];
  }, [pins, apps, settings, look.runningOnly, look.groups]);
  const running = useMemo(() => new Set(tiles.filter((t) => d.showRunningDots && (t.group ? t.group.items.some((p) => apps.some((a) => a.key === p.key)) : t.item?.kind === "app" && t.item.app)).map((t) => t.key)), [tiles, apps, d.showRunningDots]);
  const [order, setOrder] = useState<string[] | null>(null); // while one is dragged, and until it is saved
  const placed = useMemo(() => (order ? [...tiles].sort((a, b) => rank(order, a.key) - rank(order, b.key)) : tiles), [tiles, order]);
  const split = useRef<number | undefined>(undefined);
  const halves = useMemo(() => {
    const h = sides(placed, orbAt, split.current);
    split.current = h.left.length || undefined;
    return h;
  }, [placed, orbAt]);
  const long = across ? mon.width : mon.height;
  const m = useMemo(
    () => measure({ iconVh: d.iconSizeVh, scale: d.magnification.scale, magnify: d.magnification.enabled, range: d.magnification.range, orb: orbAt !== "none", orbSize: look.orb.size, marginVh: d.edgeMarginVh, gap: d.gap }, { long: long - (across ? 0 : 64), height: mon.height }, tiles.length, dpr),
    [d, orbAt, look.orb.size, mon, tiles.length, dpr, long, across],
  );

  // ------------------------------------------------------------ its window
  const over = Math.ceil(m.s * (0.9 + (m.M - 1)) + 34); // room above it: risen icons, a name, one that is dragged off
  const zone = Math.ceil(m.middle + m.high / 2 + (across ? over : Math.max(over, TIP_MAX_W + 40)));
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
  const els = useRef(new Map<string, HTMLButtonElement>());
  const glyphs = useRef(new Map<string, Glyph>());
  const orbSide = Math.ceil(m.orb * 2.3 * dpr);
  const orbLook: OrbLook = useMemo(() => ({ ...ORB, ...look.orb.look }), [look.orb.look]);

  const S = useRef({
    aura: new Aura(), last: 0, raf: 0, timer: 0, dirty: true, ready: false,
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

  const input = (): AuraIn => ({
    m: S.size, middle: long / 2, orbAt, left: halves.left, right: halves.right, running, pointer: S.menu || S.drag?.active ? null : S.pointer, shown: !S.hidden && S.ready,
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
    if (S.dirty || moves) paintGlass(i);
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

  const tintOf = (): [[number, number, number], number] => {
    const [r, g, b] = (dark ? d.tintDark : d.tintLight).split(",").map((v) => Number(v.trim()));
    const base: [number, number, number, number] = dark ? [r * 0.5, g * 0.5, b * 0.56, 0.16 + 0.5 * look.glass] : [r, g, b, 0.2 + 0.5 * look.glass];
    const t = a11yGlass(settings, base, [0, 0, 0, 0]).tint;
    return [[t[0] / 255, t[1] / 255, t[2] / 255], t[3]];
  };
  /** The part of the window the canvas covers: only as long as it needs to be. */
  const area = useMemo((): Rect => {
    const half = tiles.length * (m.s + m.gap) * 0.5 + m.pad + m.ring + (m.M - 1) * (m.s + m.gap) * m.reach * 0.6 + m.s * 3;
    const a = Math.max(0, Math.floor(long / 2 - half - (orbAt === "none" ? 0 : m.s * 2)));
    return span(a, Math.min(long, long - a), 0, zone);
  }, [tiles.length, m, long, span, zone, orbAt]);

  function paintGlass(i: AuraIn) {
    const c = canvas.current;
    const to = c?.getContext("2d");
    if (!c || !to) return;
    const D = S.aura.draw(i);
    // For the page tests: what is where.
    if (DEMO) (window as unknown as { uisAura: object }).uisAura = { ...D, m, form: S.aura.form.x };
    const [ax, ay] = area;
    const [tint, alpha] = tintOf();
    const { shape: s } = D;
    const glow = MOODS[state].tint.map((v) => v * S.mood.tinted * 0.7) as [number, number, number];
    // Where the canvas begins along the dock, and its middle line across it.
    const org = pos === "bottom" ? [ax, H - m.middle - ay] : pos === "left" ? [ay, m.middle - ax] : [ay, W - m.middle - ax];
    const jobs: Omit<Job, "w" | "h">[] = [{
      name: "aura", shader: AURA_SHADER,
      uniforms: {
        dpr, axis: pos === "bottom" ? 0 : pos === "left" ? 1 : 2, org: [...org, 0, 0], body: [s.high, s.radius],
        ends: [s.from, s.to, s.melt, s.there], orb: [s.orb.x, s.orb.r, s.orb.ring, 0], swell: [s.swell.x, s.swell.h, s.swell.w, 0],
        light: [D.light.x, still ? 0 : D.light.on, 0, 0], tint, glow, look: [alpha, 0.35 + look.light, 0, dark ? 1 : 0],
      },
    }];
    const drawnIcons = [...D.icons].sort((a, b) => Number(a.key === i.drag?.key) - Number(b.key === i.drag?.key));
    for (const x of drawnIcons) {
      const g = glyphs.current.get(x.key);
      const [ix, iy] = xy(x.x, x.up);
      const el = els.current.get(x.key);
      if (el) el.style.transform = `translate3d(${ix - m.s / 2}px, ${iy - m.s / 2}px, 0) scale(${Math.max(0.01, x.size / m.s)})`;
      if (!g || x.there <= 0.01 || x.size < 2) continue;
      const own = d.appScale[x.key] ?? 1;
      const side = x.size * own * dpr;
      // On whole pixels at rest; while it moves, wherever it is.
      const rest = Math.abs(x.size - m.s) < 0.01;
      const [l, t] = [(ix - ax) * dpr - side / 2, (iy - ay) * dpr - side / 2].map((v) => (rest ? Math.round(v) : v));
      const [pl, pt, n] = [Math.floor(l) - 1, Math.floor(t) - 1, Math.ceil(side) + 3];
      jobs.push({
        name: "glyph", shader: GLYPH_SHADER, part: [pl, pt, n, n],
        pictures: { field: { key: `f:${g.key}`, make: () => g.field }, art: { key: `a:${g.key}`, make: () => g.art, steps: true } },
        uniforms: { spot: [l - pl, t - pt, side, 0], range: [...g.range, (D.light.x - x.x) / (m.s * 1.5), 0], look: [look.coloured ? 1 : 0, dark ? 1 : 0, x.there * (i.drag?.key === x.key && S.drag?.out ? 0.62 : 1), S.drag?.into === x.key ? 1 : still ? 0 : D.light.on * Math.exp(-(((D.light.x - x.x) / (m.s * 1.3)) ** 2))] },
      });
    }
    const ok = draw(to, c.width, c.height, jobs);
    c.dataset.drawn = ok ? "gl" : "plain";
    if (!ok) plainGlass(to, D, tint, alpha, ax, ay);
    to.setTransform(dpr, 0, 0, dpr, 0, 0);
    marks(to, D.icons, ax, ay);
    // The orb's own canvas goes with it.
    if (orbEl.current) {
      const [ox, oy] = xy(s.orb.x, 0);
      orbEl.current.style.transform = `translate3d(${Math.round((ox - orbSide / dpr / 2) * dpr) / dpr}px, ${Math.round((oy - orbSide / dpr / 2) * dpr) / dpr}px, 0)`;
      orbR.current = s.orb.r;
    }
    // Windows' blur, a hair inside the outline that is drawn.
    const key = `${s.from.toFixed(1)},${s.to.toFixed(1)},${s.orb.x.toFixed(1)},${s.orb.ring.toFixed(1)},${s.swell.h.toFixed(1)},${s.swell.h > 0.1 ? s.swell.x.toFixed(0) : 0},${s.there.toFixed(2)},${d.blur},${dark},${xy(0, 0)}`;
    if (key !== S.glass) {
      S.glass = key;
      const blurred = outlines(s).map((o) => o.map(([x, y]) => xy(x, y)));
      void ipc.glassOutlines(blurred, s.there * Math.min(1, d.blur / 24), [0, 0, 0, 0]);
    }
    tip(D.icons);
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
  /** Without a graphics card: the same outline and the icons as they are. */
  function plainGlass(g: CanvasRenderingContext2D, D: ReturnType<Aura["draw"]>, tint: number[], alpha: number, ax: number, ay: number) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.setTransform(dpr, 0, 0, dpr, -ax * dpr, -ay * dpr);
    g.globalAlpha = D.shape.there;
    for (const o of outlines(D.shape, 0, 28)) {
      g.beginPath();
      o.forEach(([x, y], k) => g[k ? "lineTo" : "moveTo"](...xy(x, y)));
      g.closePath();
      g.fillStyle = `rgba(${tint.map((v) => v * 255).join()},${Math.min(1, alpha + 0.2)})`;
      g.fill();
      g.strokeStyle = dark ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.85)";
      g.stroke();
    }
    for (const x of D.icons) {
      const p = glyphs.current.get(x.key);
      if (!p) continue;
      const [ix, iy] = xy(x.x, x.up);
      g.globalAlpha = Math.max(0, Math.min(1, x.there));
      g.filter = look.coloured ? "none" : "grayscale(1)";
      g.drawImage(p.art, ix - x.size / 2, iy - x.size / 2, x.size, x.size);
    }
    g.filter = "none";
    g.globalAlpha = 1;
  }
  /** Under what runs, and only there: a bead of light. */
  function marks(g: CanvasRenderingContext2D, icons: Drawn[], ax: number, ay: number) {
    const h = Math.max(3, m.s * 0.075);
    const w = h;
    const down = -(m.s / 2 + (m.high / 2 - m.s / 2) * 0.52);
    for (const x of icons) {
      if (x.mark < 0.02) continue;
      const front = (tiles.find((t) => t.key === x.key)?.item as AppItem | undefined)?.app?.windows.some((v) => v.hwnd === fg?.hwnd);
      const [cx, cy] = xy(x.x, down);
      const l = (front ? w * 3.2 : w) * x.mark;
      const [bw, bh] = across ? [l, h * x.mark] : [h * x.mark, l];
      g.globalAlpha = x.mark;
      g.fillStyle = front ? settings.appearance.accent : dark ? "rgba(255,255,255,.92)" : "rgba(20,22,30,.78)";
      g.beginPath();
      g.roundRect(cx - ax - bw / 2, cy - ay - bh / 2, bw, bh, Math.min(bw, bh) / 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  function tip(icons: Drawn[]) {
    const el = tipEl.current;
    if (!el) return;
    const drag = S.drag?.active ? S.drag : null;
    const key = drag ? drag.key : S.hovering && !S.menu && !S.hidden && S.pointer !== null ? S.aura.hit(input(), S.pointer) : null;
    const x = icons.find((k) => k.key === key);
    const say = drag ? (drag.into ? (isGroup(drag.into) ? `Into ${tiles.find((t) => t.key === drag.into)?.name}` : `Group with ${tiles.find((t) => t.key === drag.into)?.name}`) : drag.out && isGroup(drag.key) ? "Ungroup" : drag.out && pins.some((p) => p.key === drag.key) ? "Remove" : "") : (tiles.find((t) => t.key === key)?.name ?? "");
    if (!x || !say) return void (el.style.opacity = "0");
    if (el.textContent !== say) el.textContent = say;
    const [tx, ty] = xy(x.x, x.up + x.size / 2 + m.s * 0.2);
    const by = pos === "bottom" ? "translate(-50%, -100%)" : pos === "left" ? "translate(0, -50%)" : "translate(-100%, -50%)";
    el.style.transform = `translate3d(${Math.round(tx * dpr) / dpr}px, ${Math.round(ty * dpr) / dpr}px, 0) ${by}`;
    el.style.opacity = "1";
  }

  // Their pictures, made into glass once.
  useEffect(() => {
    let alive = true;
    const get = async (t: Tile): Promise<Glyph | null> => {
      if (t.group) {
        const four = t.group.items.slice(0, 4);
        const got = await Promise.all(four.map(async (p) => ((await iconUrl(p.icon).catch(() => null)) ? glyphOf(p.icon, (await iconUrl(p.icon))!) : null)));
        return drawnGlyph(`§g:${dark}:${four.map((p) => p.icon).join("|")}`, tray(got.map((g) => g?.art ?? null), dark));
      }
      if (t.key === PANEL) return dark ? drawnGlyph("§beads", beads) : drawnGlyph("§beads-light", beads, [0.72, 1.7]);
      if (t.item?.kind === "trash") return drawnGlyph(`§bin${trashItems > 0}`, bin(trashItems > 0));
      if (t.item?.kind === "uis") return glyphOf("§uis", logoAt(24));
      if (t.item?.kind !== "app") return null;
      const url = await iconUrl(t.item.icon);
      const g = url ? await glyphOf(t.item.icon, url) : null;
      if (!g) void ipc.log("aura: an icon could not be read, its letter stands for it");
      return g ?? drawnGlyph(`§letter:${t.name}`, letter(t.name));
    };
    void Promise.race([Promise.allSettled(tiles.map(async (t) => {
      const g = await get(t);
      if (alive && g) glyphs.current.set(t.key, g), kick();
    })), new Promise((r) => setTimeout(r, 1200))]).then(() => {
      if (S.ready) return;
      S.ready = true;
      S.last = performance.now();
      kick();
    });
    return () => void (alive = false);
  }, [tiles, trashItems, kick, dark]);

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
  const live = useRef({ tiles, halves, pins });
  live.current = { tiles, halves, pins };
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
    const keys = [...live.current.halves.left, ...live.current.halves.right].filter((k) => k !== D.key);
    const ends = new Set(live.current.tiles.filter((t) => t.item?.kind !== "app" && !t.group).map((t) => t.key));
    const apps = keys.filter((k) => !ends.has(k));
    const n = apps.filter((k) => (k === past ? true : S.aura.at(0, k) < D.x)).length;
    const next = [...apps.slice(0, n), D.key, ...apps.slice(n), ...keys.filter((k) => ends.has(k))];
    setOrder((o) => (o?.join("\n") === next.join("\n") ? o : next));
    return next;
  }
  function dropped(D: { key: string; out: boolean; into: string | null }, order: string[] | null) {
    const { tiles, pins } = live.current;
    const tile = tiles.find((t) => t.key === D.key);
    const it = tile?.item as AppItem | undefined;
    const pinOf = (x: AppItem): Pin => pins.find((p) => p.key === x.key) ?? { key: x.key, name: x.name, target: x.target ?? x.key, icon: x.icon };
    const all = tiles.map((t) => t.key);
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
    const next = keys.filter((k) => kept.has(k) || (k === it.key && pin)).map((k) => by.get(k) ?? { key: it.key, name: it.name, target: it.target ?? it.key, icon: it.icon });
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
    const target = it.target ?? it.key;
    const data: DockAppMenu = { name: it.name, target, exe: it.app?.exe ?? (/\.exe$/i.test(it.icon) ? it.icon : null), pinned: it.pinned, pin: { key: it.key, name: it.name, target, icon: it.icon }, windows: it.app?.windows ?? [], fgHwnd: fg?.hwnd ?? null, scale: d.appScale[it.key] ?? 1, profilesOff: !settings.active.browserProfiles };
    open(t, el, "dock-app", data);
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
      if (el) open(tiles.at(-1)!, el, "dock-own");
    }}>
      <canvas ref={canvas} data-aura={state} aria-hidden width={Math.round(area[2] * dpr)} height={Math.round(area[3] * dpr)} className="pointer-events-none absolute" style={box(area)} />
      {orbAt !== "none" && <canvas ref={orbEl} data-orb={state} aria-hidden width={orbSide} height={orbSide} className="pointer-events-none absolute left-0 top-0" style={{ width: orbSide / dpr, height: orbSide / dpr, willChange: "transform" }} />}
      {orbAt !== "none" && <OrbButton size={m.orb * 2} at={xy(orbAt === "centre" ? long / 2 : S.aura.at(long / 2), 0)} onOpen={() => void ipc.launcherOpen().then((ok) => ok || ipc.openUiSettings())} />}
      {tiles.map((t) => (
        <button
          key={t.key}
          ref={(el) => void (el ? els.current.set(t.key, el) : els.current.delete(t.key))}
          type="button"
          aria-label={t.key === PANEL ? "This dock: how it looks" : t.name}
          data-tile={t.key}
          className="absolute left-0 top-0 cursor-default touch-none rounded-[26%] outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
          style={{ width: m.s, height: m.s }}
          onPointerDown={(e) => {
            if (e.button !== 0 || S.menu) return;
            S.press = t.key;
            kick();
            if (t.item?.kind !== "app" && !t.group) return;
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
const rank = (order: string[], key: string) => (order.includes(key) ? order.indexOf(key) : order.length);

function OrbButton({ size, at: [x, y], onOpen }: { size: number; at: [number, number]; onOpen: () => void }) {
  return <button type="button" aria-label="Search and start apps" title="Search and start apps" onClick={onOpen} className="absolute cursor-default rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ width: size, height: size, left: x - size / 2, top: y - size / 2 }} />;
}
