// The notch (docs/NOTCH_SPEC.md): a small clock at the top centre of each
// monitor that opens into pages. Rust draws the moving glass and its shadow
// (notch.rs); this page draws the contents, cut to the same moving outline,
// and decides when it is hidden, closed, saying something, or open. The rules
// and the geometry are in lib/notch.ts. Nothing runs per frame.
import { useWireless } from "./parts/Rings";
import { cellsOf, news } from "../lib/batteries";
import { hairlines } from "../lib/shape";
import { Zoomed } from "./parts/Crisp";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { hex, luminance, mix, readable, rgb, wantsWhite, type Rgb } from "../lib/colour";
import { tonesFor } from "../lib/aurora";
import { DEMO, ipc, on, onOwn, type MediaState, type Notices, type UiTimer, type ViewMonitor, type Wireless } from "../lib/ipc";
import { pageFor,
  BADGE_MS, CLOSING, DOTS, MESSAGE_MS, OPENING, PEEK_EVERY_MIN, PEEK_MS, ROW, SIZE, clipFrames, rideFrames, firstStage, moveLength, clipOf, shapeFor, stage, startMove, stateFor, styleOf, under, watchesEdge, windowSize,
  type Move, type NotchFacts, type NotchShape, type NotchLayout, type NotchState, type NotchTile,
} from "../lib/notch";
import type { Reminder } from "../lib/remind";
import type { NotchNow } from "../lib/wings";
import { a11yGlass, useLive, type Settings, setOverride } from "../lib/settings";
import { useMonitor, usePower } from "../lib/shellHooks";
import { pointAt, poke } from "../lib/poke";
import { glassOf, groundOf, isGlass, materialOf } from "../lib/material";
import { Backdrop, gradientOf, paintAt } from "./notch/Backdrop";
import { GREET, Greeting, Hello } from "./notch/Hello";
import { SongAurora, hasLine, songKey } from "./notch/SongLine";
import { Buddy } from "./notch/Buddy";
import { ClosedNotch, MessageLine, type Message, type Mood } from "./notch/Closed";
import { isReminders } from "./notch/Days";
import { useArtAccent, useArtColours } from "./notch/Music";
import { backColors, backGround } from "../lib/backgrounds";
import { Pages, useShelfDrop, type NotchTab } from "./notch/Pages";
import { useSetupTarget } from "./notch/Setup";
import { Host, useKept } from "./notch/ui";
import { Guard } from "./parts/Guard";

export default function Notch() {
  const live = useLive();
  const mon = useMonitor();
  if (!live || !mon || !live.settings.active.notch) return null;
  return (
    <Guard name="notch" again>
      <Body s={live.settings} mon={mon} />
    </Guard>
  );
}

/** The media session, from Windows' own events (media.rs). */
function useMedia(): MediaState | null {
  const [m, setM] = useState<MediaState | null>(null);
  useEffect(() => {
    void ipc.media().then(setM);
    const un = on<MediaState>("media-changed", setM);
    return () => void un.then((f) => f());
  }, []);
  return m?.title ? m : null;
}

function useTimers(): UiTimer[] {
  const [t, setT] = useState<UiTimer[]>([]);
  useEffect(() => {
    void ipc.timers().then(setT);
    const un = on<UiTimer[]>("timers-changed", setT);
    return () => void un.then((f) => f());
  }, []);
  return t;
}

function useNotices(): Notices {
  const [n, setN] = useState<Notices>({ access: "off", items: [] });
  useEffect(() => {
    void ipc.notices().then(setN);
    const un = onOwn<Notices>("notices-changed", setN);
    return () => void un.then((f) => f());
  }, []);
  return n;
}

/** How long it stays open for a cursor that has not come yet. */
const VISIT_MS = 12_000;
const BLACK: Rgb = [14, 14, 18];

const demo = new URLSearchParams(DEMO ? location.search : "");

/** Every type, once each time this page starts: the battery and the time, then "hello". */
const SAID = "uis-hello";
function useHello(on: boolean, ready: boolean, open: boolean): false | "greet" | "hello" {
  const fixed = demo.get("hello");
  const [phase, setPhase] = useState<false | "greet" | "hello">(fixed === "greet" || fixed === "hello" ? fixed : false);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    // "Play it now", in the notch's settings.
    const go = () => setAsked((a) => a + 1);
    window.addEventListener(SAID, go);
    return () => window.removeEventListener(SAID, go);
  }, []);
  useEffect(() => {
    if (fixed === "greet" || fixed === "hello" || (DEMO && !fixed && !asked)) return;
    if (!asked && (!on || !ready || sessionStorage.getItem(SAID))) return;
    sessionStorage.setItem(SAID, "1");
    let t = window.setTimeout(() => {
      setPhase("greet");
      t = window.setTimeout(() => {
        setPhase("hello");
        t = window.setTimeout(() => setPhase(false), GREET.grow + GREET.write + GREET.stay);
      }, GREET.first);
    }, asked ? 500 : 250);
    return () => (clearTimeout(t), setPhase(false));
  }, [on, ready, asked, fixed]);
  // Someone wants something of it: that comes first.
  return open ? false : phase;
}

/** The colour under the text: what someone picked, or the look's own. */
export function ground(n: Settings["notch"], dark: boolean, open: boolean, art: string | null = null): Rgb {
  const g = gradientOf(n.paint, open);
  // Glass is no colour of its own: what is under the text stays the same.
  const chosen = paintAt(n.paint, open).back;
  if (!g && !n.paint.solid && glassOf(chosen)) return groundOf(n.paint.hue, !dark);
  const back = !g && chosen !== "glass" ? backColors(chosen, art) : null;
  if (back && n.motion.kind === "none") return backGround(back);
  const base = g ? mix(rgb(g.from) ?? [14, 14, 18], rgb(g.to) ?? [14, 14, 18], 0.5) : (rgb(open ? n.paint.open : n.paint.closed) ?? (dark ? [14, 14, 18] : [246, 246, 249]));
  if (n.motion.kind === "none" || (!open && !n.motion.closed)) return base;
  // A moving background shades it by about this much.
  const [a, b, c] = n.motion.colors.map((x) => rgb(x) ?? base);
  return mix(base, mix(mix(a, b, 0.5), c, 1 / 3), n.motion.strength * 0.45);
}

function Body({ s, mon }: { s: Settings; mon: ViewMonitor }) {
  const n = s.notch;
  const media = useMedia();
  const timers = useTimers();
  const notices = useNotices();
  const power = usePower();
  const dark = n.look === "dark" || document.documentElement.dataset.theme !== "light";
  const reduce = s.animations.reduceMotion;
  const speed = n.speed * s.animations.speed;

  // ------------------------------------------------------------- what it knows
  const [covered, setCovered] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [called, setCalled] = useState(false);
  const [open, setOpen] = useState(demo.get("notch") === "open");
  const [peek, setPeek] = useState(false);
  const [tab, setTab] = useState<NotchTab>((demo.get("tab") as NotchTab | null) ?? "music");
  const [queue, setQueue] = useState<Message[]>([]);
  const [phase, setPhase] = useState<"badge" | "message" | "after">("badge");
  const [history, setHistory] = useState<Message[]>([]);
  const [focus, setFocus] = useState(false);
  const [over, setOver] = useState(demo.get("over") === "1");
  const [need, setNeed] = useState(0);
  const message = queue[0] ?? null;

  const size = n.sizes[n.style];
  // Home with a song: its buttons stay above the song, so it is a row taller.
  const [homePlain, setHomePlain] = useState(false);
  const cut = styleOf(n.style, n.layout).icons === "arrows";
  const grid = styleOf(n.style, n.layout).icons === "tiles";
  const bar = styleOf(n.style, n.layout).icons === "bar";
  const [edit, setEdit] = useState(demo.get("edit") === "1");
  const [greet, setGreet] = useState(0);
  const songHome = !cut && !bar && tab === "home" && !!media?.title && (n.home.scene === "classic" || homePlain);
  const extra = songHome ? ROW + ((media.players?.length ?? 0) > 1 ? DOTS : 0) : 0;
  useEffect(() => {
    if (!open || tab !== "home") (setHomePlain(false), setEdit(false));
  }, [open, tab]);
  const view: NotchLayout["view"] = !styleOf(n.style).own ? undefined : bar ? (tab === "home" || tab === "grid" ? "home" : "page") : !cut || tab !== "home" ? "page" : edit ? "edit" : "home";
  const hello = useHello(n.hello && !reduce && !n.away.on, !!power, open);
  // Nobody touched it for a while and there is nothing to say: only its eyes.
  const calm = n.shrink.on && !called && !open && !message && !peek && !hello;
  const [shrunk, setShrunk] = useState(false);
  useEffect(() => {
    if (!calm) return setShrunk(false);
    const t = window.setTimeout(() => setShrunk(true), Math.min(600, Math.max(30, n.shrink.after)) * 1000);
    return () => clearTimeout(t);
  }, [calm, n.shrink.after]);
  const layout: NotchLayout = useMemo(() => ({ style: n.style, arrange: n.layout, size, fit: n.fit, curves: n.curves, need, extra, view, greet, scale: mon.scale }), [n.style, n.layout, size, n.fit, n.curves, need, extra, view, greet, mon.scale]);
  const room = useMemo(() => ({ width: mon.width, height: mon.height }), [mon.width, mon.height]);
  const win = windowSize(layout, room);
  const tiles = n.tiles.length ? n.tiles : (["music"] as NotchTile[]);
  const page: NotchTab = tab === "grid" ? (grid || bar ? "grid" : "home") : tab === "setup" || tab === "home" || tiles.includes(tab) ? tab : tiles[0];
  // Which page has been built and painted, out of sight. The notch opens onto a
  // finished page: building one takes up to some 140 ms, and nothing moves then.
  const [built, setBuilt] = useState<NotchTab | null>(open ? page : null);
  const shownOpen = useRef(open);
  const facts: NotchFacts = { idle: n.idle, covered, fullscreen, called, open: open && (built === page || shownOpen.current), message: message ? (phase === "message" ? "message" : "badge") : false, peek, away: n.away.on, hello, compact: (calm && shrunk) || demo.get("notch") === "compact" };
  // What it should be now, and what is on the screen: the second follows as
  // soon as the window has room for it (lib/notch.ts, stage).
  const wanted = stateFor(facts);
  const wantedShape = shapeFor(wanted, layout, room);
  const [scene, send] = useReducer(stage, null, () => firstStage({ state: "hidden", shape: shapeFor("hidden", layout, room) }));
  const [again, setAgain] = useState(0);
  const wantedKey = JSON.stringify(wantedShape);
  useLayoutEffect(() => {
    send({ type: "want", state: wanted, shape: wantedShape });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, wantedKey, again]);
  const { state, shape } = scene.shown;
  shownOpen.current = state === "open";
  const closed = shapeFor("closed", layout, room);
  const opened = shapeFor("open", layout, room);

  // -------------------------------------------------------------- its window
  const left = Math.round(((mon.width - win.w) / 2) * mon.scale) / mon.scale;
  useEffect(() => {
    void ipc.place(left, 0, win.w, win.h);
    // Registered without taking any space, only to hear about full-screen apps.
    void ipc.reserve("top", 1);
    // A window here makes the smart notch step aside.
    void ipc.dockArea(left + closed.cx - closed.w / 2 - closed.s, 0, closed.w + 2 * closed.s, closed.y + closed.h);
  }, [left, win.w, win.h, closed.cx, closed.w, closed.s, closed.y, closed.h]);
  useEffect(() => () => void ipc.reserve("top", 0), []);

  // ----------------------------------------------------------------- colours
  const wide = state === "open" || state === "message";
  // The song's own colour, for the "Album" background.
  const songColour = useArtAccent(media?.art, BLACK, (n.paint.back === "album" || n.paint.shut === "album") && !!media?.playing);
  const songTones = useArtColours(media?.art, hasLine(n, media), 3);
  const under0 = ground(n, dark, wide, songColour);
  const light = !wantsWhite(under0);
  // "Soft glass" lets more of the desktop through, softly.
  const glassy = paintAt(n.paint, wide).back === "glass" && !n.paint.solid;
  const matter = !n.paint.solid && !gradientOf(n.paint, wide) ? glassOf(paintAt(n.paint, wide).back) : null;
  const stuff = useMemo(() => (matter ? materialOf(matter, { open: wide, light, hue: n.paint.hue, haze: n.paint.haze }) : null), [matter, wide, light, n.paint.hue, n.paint.haze]);
  const tintAt = n.paint.solid ? 1 : stuff ? stuff.alpha : glassy ? Math.min(n.tint, light ? 0.6 : 0.66) : light ? Math.max(0.55, n.tint) : n.tint;
  const looked = useRef(false);
  // Under a chosen background the glass has its ground colour, never black.
  const ahead = wide || called;
  const under1 = paintAt(n.paint, ahead).back;
  const flows = gradientOf(n.paint, ahead);
  const own = flows ? mix(rgb(flows.from) ?? BLACK, rgb(flows.to) ?? BLACK, 0.5) : !isGlass(under1) ? backColors(under1, songColour)?.[0] : null;
  const [r0, g0, b0] = (stuff?.tint ?? own ?? rgb(wide ? n.paint.open : n.paint.closed) ?? (dark ? [14, 14, 18] : [246, 246, 249])).map(Math.round);
  useEffect(() => {
    const g = a11yGlass(s, [r0, g0, b0, tintAt], light ? [255, 255, 255, Math.min(1, n.edge * 2)] : [255, 255, 255, Math.max(stuff?.edge ?? 0, n.edge)]);
    void ipc.notchLook({ tint: g.tint, stroke: g.stroke, blur: n.paint.solid ? 0 : stuff ? Math.max(stuff.blur, n.blur) : glassy ? Math.max(20, n.blur) : n.blur, edge: 0, reflection: 0, shadow: n.shadow }, looked.current && !reduce ? (own ? 60 : 180) : 0);
    looked.current = true;
  }, [s, r0, g0, b0, tintAt, light, n.edge, n.blur, n.shadow, n.paint.solid, glassy, stuff, reduce]);
  const accent = rgb(getComputedStyle(document.documentElement).getPropertyValue("--uis-accent").trim()) ?? [125, 92, 245];
  // Readable on the glass and on the slightly lighter (or darker) tiles on it.
  const pictured = !!n.picture.id && paintAt(n.paint, wide).back === "picture" && !gradientOf(n.paint, wide);
  const tile: Rgb = stuff ? stuff.under : pictured && !light ? (wide ? [74, 74, 78] : [104, 104, 108]) : mix(under0, light ? [0, 0, 0] : [255, 255, 255], 0.18);
  const fromArt = useArtAccent(media?.art, tile, n.paint.art);
  // The aurora is on the closed notch, whatever is under it there.
  const closedGround = ground(n, dark, false, songColour);
  const groundKey = hex(closedGround);
  const tones = useMemo(() => tonesFor(songTones, hex(accent), closedGround), [songTones, hex(accent), groundKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // On see-through glass the accent goes the way the letters go: beside white
  // ones a black date would stand there like a hole. The rim keeps it readable.
  const plainAccent = readable(accent, tile);
  const accentOn = stuff && luminance(plainAccent) < luminance(tile) !== light ? mix(accent, light ? [0, 0, 0] : [255, 255, 255], 0.72) : plainAccent;
  const accentNow = ((!open || tab === "music" || tab === "home") && fromArt) || hex(accentOn);

  // ------------------------------------------------------------------ motion
  const contents = useRef<HTMLDivElement>(null);
  const ride = useRef<HTMLDivElement>(null);
  const move = useRef<Move | null>(null);
  const sceneNow = useRef(scene);
  sceneNow.current = scene;
  const regionTimer = useRef(0);
  // Where it is now, for what stands beside it (views/Wings.tsx, TopBar.tsx).
  const wingsOn = s.active.statusWings || s.active.topBar;
  const here = useRef<NotchNow>(null!);
  here.current = { monitor: mon.index, state, cx: left + shape.cx, w: shape.w + 2 * shape.s, y: shape.y, h: shape.h };
  const tellNow = () => void (wingsOn && ipc.broadcast("notch-now", here.current));
  useEffect(() => {
    if (!wingsOn) return;
    void ipc.broadcast("notch-now", here.current);
    const un = on<number>("notch-ask", (m) => m === here.current.monitor && void ipc.broadcast("notch-now", here.current));
    return () => void un.then((f) => f());
  }, [wingsOn, state]);
  const key = JSON.stringify(shape);
  useLayoutEffect(() => {
    const el = contents.current;
    if (!el) return;
    const first = !move.current;
    const animate = !first && !reduce;
    const { w, z } = wide ? OPENING : CLOSING;
    const m = startMove(animate ? move.current : null, shape, w * speed, z, performance.now());
    move.current = m;
    const ms = animate ? moveLength(m) : 0;
    void ipc.notchShape(shape, w * speed, z, animate);
    tellNow();
    for (const a of el.getAnimations()) a.cancel();
    el.style.clipPath = clipOf(shape, mon.scale);
    if (animate) el.animate({ clipPath: clipFrames(m, mon.scale) }, { duration: ms, easing: "linear" });
    // Coming out and going away, what is on the glass travels with it.
    const rides = ride.current;
    if (rides) {
      for (const a of rides.getAnimations()) a.cancel();
      rides.style.transform = shape.y === closed.y ? "none" : `translateY(${shape.y - closed.y}px)`;
      if (animate && m.from[1] !== m.to[1]) rides.animate({ transform: rideFrames(m, closed.y) }, { duration: ms, easing: "linear" });
    }
    // The region is cut down when the glass has arrived, unless more room has
    // been asked for since.
    window.clearTimeout(regionTimer.current);
    const trim = () => {
      if (sceneNow.current.asked) return;
      void ipc.notchHit(state === "hidden" ? [] : [shape]);
      send({ type: "trimmed" });
    };
    if (animate) regionTimer.current = window.setTimeout(trim, ms);
    else trim();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state, speed, reduce]);
  // Room for something bigger: what is there now stays, and the spring may go
  // past its end, or its corners are cut.
  const asked = scene.asked;
  useLayoutEffect(() => {
    if (!asked) return;
    const { id, shape: to } = asked;
    const now = sceneNow.current.shown;
    const areas = [{ ...to, w: to.w * 1.02 + 2, h: to.h * 1.02 + 2 }];
    if (now.state !== "hidden") areas.push(now.shape);
    let t = 0;
    ipc.notchHit(areas).then(
      () => send({ type: "granted", id }),
      () => {
        send({ type: "refused", id });
        t = window.setTimeout(() => setAgain((n) => n + 1), 400);
      },
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked?.id]);

  /** When the cursor was last on it while open. Not used for a while: it opens
   *  on Home (lib/notch.ts, pageFor). */
  const usedAt = useRef(0);
  const openNow = useRef(open);
  openNow.current = open;
  const { on: homeOn, after: homeAfter } = n.home;
  // Arranged as a grid of tiles, that is what it opens on.
  const first = useCallback((t: NotchTab): NotchTab => (grid && t === "home" ? "grid" : t), [grid]);
  const openUp = useCallback(() => {
    const was = usedAt.current;
    setTab((t) => first(pageFor(t, { on: homeOn, after: homeAfter }, was, Date.now())));
    usedAt.current = Date.now();
    setOpen(true);
  }, [homeOn, homeAfter, first]);

  // ------------------------------------------------------- hearing about things
  /** Kept as it is for a screenshot, wherever the cursor is. */
  const held = useRef(DEMO && demo.get("live") !== "1");
  const say = useCallback((m: Omit<Message, "id" | "at">, keep = true) => {
    const full = { ...m, id: Date.now() + Math.random(), at: Date.now() };
    if (keep) setHistory((h) => [full, ...h].slice(0, 20));
    // One after the other; what is too much is in the list anyway.
    setQueue((q) => (q.length < 5 ? [...q, full] : q));
    setPeek(true);
  }, []);
  useEffect(() => {
    let heard = false;
    void ipc.dockCovered().then((c) => heard || setCovered(c));
    const uns = [
      onOwn<boolean>("dock-covered", (c) => {
        heard = true;
        setCovered(c);
      }),
      onOwn<boolean>("fullscreen", (f) => {
        setFullscreen(f);
        if (f) {
          setOpen(false);
          setCalled(false);
          setQueue([]);
        }
      }),
      onOwn<string>("edge-hit", (id) => {
        if (id === "notch") setCalled(true);
        if (id !== "notch-drag") return;
        // It waits a moment for the files to come over it.
        visit.current = Date.now() - VISIT_MS + 3000;
        usedAt.current = Date.now();
        setTab("shelf");
        setCalled(true);
        setOpen(true);
      }),
      // `--dev-notch <state>[:<page>]` (debug builds), for tests and pictures.
      on<string>("dev-notch", (arg) => {
        const [what, page] = arg.split(":");
        held.current = what === "open" || what === "closed";
        if (page) setTab(page as NotchTab);
        setCalled(what === "closed");
        setOpen(what === "open");
        if (what === "say") say({ kind: "notice", title: "Test message", text: "Made by our own test", tab: "alerts" }, false);
      }),
      // The shortcut (docs/FEATURES.md, Keyboard shortcuts).
      on<number>("notch-toggle", (monitor) => {
        if (monitor !== mon.index) return;
        visit.current = Date.now();
        // Outside the update: React may run that twice.
        if (!openNow.current) openUp();
        else setOpen(false);
      }),
    ];
    return () => {
      for (const u of uns) void u.then((f) => f());
    };
  }, [mon.index, say, openUp]);

  // Like a phone: the app's small icon, its words, the icon again, then as
  // before. The words wait while the cursor is on them.
  const resting = useRef(false);
  const last = message?.id;
  useEffect(() => setPhase("badge"), [last]);
  useEffect(() => {
    if (last === undefined || demo.get("say")) return;
    let t = 0;
    const next = () => {
      if (phase === "badge") setPhase("message");
      else if (phase === "message") {
        if (resting.current) t = window.setTimeout(next, 600);
        else setPhase("after");
      } else setQueue((q) => q.slice(1));
    };
    t = window.setTimeout(next, phase === "message" ? MESSAGE_MS : BADGE_MS);
    return () => clearTimeout(t);
  }, [last, phase]);
  // While it is open the pages say it all.
  useEffect(() => {
    if (open) setQueue([]);
  }, [open, last]);
  useEffect(() => {
    if (demo.get("say")) {
      setQueue([{ id: 1, at: Date.now(), kind: "notice", title: "Mia", text: "Lunch at one? I found a new place.", tab: "alerts", icon: "demo:mail" }]);
      window.setTimeout(() => setPhase(demo.get("say") === "badge" ? "badge" : "message"), 50);
    }
  }, []);

  // A new song (not the one playing when the notch started).
  const song = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const now = media?.playing ? `${media.title} ${media.artist}` : null;
    if (song.current !== undefined && now && now !== song.current && n.messages.song && !focus && media?.title)
      say({ kind: "song", title: media.title, text: media.artist ?? "", tab: "music", icon: media.app ?? undefined }, false);
    if (now || song.current === undefined) song.current = now;
  }, [media, n.messages.song, focus, say]);

  useEffect(() => {
    const un = on<UiTimer>("timer-done", (t) => {
      if (t.label === "Focus") setFocus(false);
      if (n.messages.timer) say({ kind: "timer", title: t.label || "Timer", text: t.label === "Focus" ? "Well done. Time for a break" : "Time is up", tab: "timers" });
    });
    return () => void un.then((f) => f());
  }, [n.messages.timer, say]);

  const waiting = notices.items.length + history.length;
  const closedFacts = useMemo(() => ({ timers, alerts: waiting }), [timers, waiting]);
  const [reminders, saveReminders] = useKept<Reminder[]>("reminders", [], isReminders);
  useEffect(() => {
    const waiting = reminders.filter((r) => !r.done && !r.said);
    if (!waiting.length) return;
    // At most an hour at a time: the clock may be set, or the PC sleep.
    const first = Math.min(...waiting.map((r) => r.at)) - Date.now();
    let t = 0;
    const look = () => {
      const due = waiting.filter((r) => r.at <= Date.now() + 500);
      if (!due.length) {
        t = window.setTimeout(look, Math.min(3_600_000, Math.max(200, first)));
        return;
      }
      for (const r of due) say({ kind: "reminder", title: r.text, text: "Reminder", tab: "calendar" });
      saveReminders(reminders.map((r) => (due.includes(r) ? { ...r, said: true } : r)));
    };
    t = window.setTimeout(look, Math.min(3_600_000, Math.max(0, first)));
    return () => clearTimeout(t);
  }, [reminders, saveReminders, say]);

  const charge = useRef<{ percent: number; charging: boolean } | null>(null);
  useEffect(() => {
    if (!power?.hasBattery || power.percent === null) return;
    const was = charge.current;
    charge.current = { percent: power.percent, charging: power.charging };
    if (!was || !n.messages.battery) return;
    if (power.charging && !was.charging && !focus) say({ kind: "battery", title: "Charging", text: `${power.percent} %`, tab: "controls" }, false);
    else if (!power.charging) for (const at of [20, 10]) if (was.percent > at && power.percent <= at) say({ kind: "battery", title: "Battery low", text: `${power.percent} % left`, tab: "controls" });
  }, [power, n.messages.battery, focus, say]);

  // Headphones and the like: what came, what left. Not what was there before.
  const wireless = useWireless(s.wireless.on);
  const had = useRef<Wireless[] | null>(null);
  useEffect(() => {
    if (!wireless) return;
    const { came, left } = news(had.current, wireless);
    had.current = wireless;
    if (!n.messages.devices || focus) return;
    // Its battery is known a moment after it came: that is waited for.
    const t = window.setTimeout(() => {
      for (const w of came) {
        const cell = cellsOf(null, (latest.current ?? []).filter((x) => x.id === w.id))[0];
        if (cell) say({ kind: "battery", title: cell.name, text: cell.percent === null ? "Connected" : `Connected, ${cell.percent} %`, tab: "controls", cell }, false);
      }
    }, 1400);
    for (const w of left) say({ kind: "battery", title: w.name, text: "Disconnected", tab: "controls", cell: { ...cellsOf(null, [w])[0], percent: null } }, false);
    if (!came.length) clearTimeout(t);
  }, [wireless, n.messages.devices, focus, say]);
  const latest = useRef(wireless);
  latest.current = wireless;

  // Notifications of other apps: only new ones, only those Windows would show.
  const seen = useRef<{ access: Notices["access"]; ids: Set<number> }>({ access: "off", ids: new Set() });
  useEffect(() => {
    const was = seen.current;
    seen.current = { access: notices.access, ids: new Set(notices.items.map((i) => i.id)) };
    if (was.access !== "allowed" || !n.messages.notices || focus) return;
    for (const i of notices.items.filter((i) => !was.ids.has(i.id) && !i.quiet).slice(0, 3))
      say(n.messages.nameOnly ? { kind: "notice", title: i.app, text: "", tab: "alerts", icon: i.aumid, notice: i.id } : { kind: "notice", title: i.title || i.app, text: i.body.split("\n")[0] || i.app, tab: "alerts", icon: i.aumid, notice: i.id }, false);
  }, [notices, n.messages.notices, n.messages.nameOnly, focus, say]);

  // The services behind two pages: on only with their own switch and page.
  const { on: clipOn, keep, remember, clearOnLock, maxMb } = n.clipboard;
  const clips = clipOn && n.tiles.includes("clipboard");
  useEffect(() => void ipc.clipSet({ on: clips, keep, remember, clearOnLock, maxMb }).catch(() => {}), [clips, keep, remember, clearOnLock, maxMb]);
  const counts = n.screentime.on && n.tiles.includes("screentime");
  useEffect(() => void ipc.screentimeSet(counts).catch(() => {}), [counts]);

  // "Now and then": also at every quarter of an hour.
  useEffect(() => {
    if (n.idle !== "sometimes") return;
    let t = 0;
    const next = () => {
      const every = PEEK_EVERY_MIN * 60_000;
      t = window.setTimeout(() => {
        setPeek(true);
        next();
      }, every - (Date.now() % every) + 50);
    };
    next();
    return () => clearTimeout(t);
  }, [n.idle]);
  useEffect(() => {
    if (!peek) return;
    const t = window.setTimeout(() => setPeek(false), PEEK_MS);
    return () => clearTimeout(t);
  }, [peek]);

  // ------------------------------------------------------------- the cursor
  // Hidden: the top centre is watched natively, away from any page (edges.rs).
  const watching = watchesEdge(state, facts);
  const revealMs = n.away.on ? n.away.show : n.revealMs;
  useEffect(() => {
    if (!watching) return;
    const half = closed.w / 2 + closed.s;
    void ipc.edgeWatch("notch", [left + closed.cx - half, 0, 2 * half, 2], revealMs, true, "top", n.zonePx);
    return () => void ipc.edgeWatch("notch", null);
  }, [watching, left, closed.cx, closed.w, closed.s, revealMs, n.zonePx]);

  // Files dragged up to it, or just near it: it opens on the drop zone, also
  // when it is hidden. Without a hook: edges.rs only looks for the picture
  // Windows shows under the cursor while something is dragged.
  const takes = tiles.includes("shelf") && !fullscreen;
  useEffect(() => {
    if (!takes) return;
    // Open already: all of it counts.
    const near = open ? opened : closed;
    const half = near.w / 2 + near.s + (open ? 0 : 70);
    void ipc.edgeWatch("notch-drag", [left + near.cx - half, 0, 2 * half, Math.max(near.y, 0) + near.h + (open ? 0 : 26)], 40, false, undefined, undefined, true);
    return () => void ipc.edgeWatch("notch-drag", null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [takes, open, left, closed.cx, closed.w, closed.s, closed.y, closed.h, opened.cx, opened.w, opened.y, opened.h]);
  // The place it opens to takes the drop from the first moment, whatever the
  // notch is still doing (drops.rs).
  useEffect(() => {
    if (!takes) return;
    void ipc.dropArea([left + opened.cx - opened.w / 2, 0, opened.w, opened.y + opened.h]);
    return () => void ipc.dropArea(null);
  }, [takes, left, opened.cx, opened.w, opened.y, opened.h]);

  // Resting on it opens it; leaving it lets go. The window's region changes
  // under the cursor, so where the cursor is is asked, not taken from
  // pointer events. Only while the cursor has called it.
  const pressed = useRef(false);
  /** Opened from elsewhere (the shortcut, a search result) at this time, and
   *  the cursor has not been on it since: it waits for it a while. */
  const visit = useRef(0);
  const [setup, askSetup] = useSetupTarget(() => {
    void ipc.cursor().then((c) => {
      // Of several monitors, the one the cursor is on.
      if (!c || c[0] < -left || c[0] > mon.width - left || c[1] < -1 || c[1] > mon.height) return;
      visit.current = Date.now();
      setTab("setup");
      setCalled(true);
      setOpen(true);
    });
  });
  /** Someone types in it, or drags something out of or over it. */
  const holding = useRef(false);
  const shapeRef = useRef(shape);
  shapeRef.current = shape;
  const out = called || open;
  const leaveMs = n.away.on ? n.away.leave : open ? 320 : 160;
  useEffect(() => {
    if (!out) return;
    let away = 0;
    let there = 0;
    const every = 80;
    const t = window.setInterval(async () => {
      if (held.current) return;
      const c = await ipc.cursor();
      const on = !!c && under(shapeRef.current, c[0], c[1], open ? 10 : 4);
      resting.current = on;
      if (on) visit.current = 0;
      if (on && open) usedAt.current = Date.now();
      const waits = open && visit.current > 0 && Date.now() - visit.current < VISIT_MS;
      if (on || waits || pressed.current || holding.current) {
        away = 0;
        there += every;
        if (!open && there >= n.hoverMs) openUp();
        return;
      }
      there = 0;
      away += every;
      if (away >= leaveMs) {
        setOpen(false);
        setCalled(false);
      }
    }, every);
    return () => {
      clearInterval(t);
      resting.current = false;
    };
  }, [out, open, n.hoverMs, leaveMs, openUp]);

  const close = useCallback(() => {
    holding.current = false;
    pressed.current = false;
    setOpen(false);
    setCalled(false);
  }, []);
  // "Hide" and "Show" on Home. Hidden at once, though the cursor is still where
  // the button was: until it has gone, moving over what slides away is no call.
  const leaving = useRef(0);
  const { away: wasAway } = n;
  const setAway = useCallback(
    (on: boolean) => {
      if (on) leaving.current = Date.now();
      void setOverride(["notch"], on ? { away: { ...wasAway, on } } : { away: { ...wasAway, on }, idle: "always" });
      if (on) close();
    },
    [wasAway, close],
  );
  // Gone: the eyes look ahead again.
  useEffect(() => void (called || pointAt(null)), [called]);
  // As large as the open notch gets, whatever page it shows.
  const widest = cut || bar ? { ...opened, w: win.openW, h: edit ? opened.h : Math.max(win.openH, shapeFor("open", { ...layout, view: "page" }, room).h) } : opened;
  const openKey = JSON.stringify([widest, closed]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const host = useMemo(() => ({ dark: !light, reduce, wireless: s.wireless.on, close, hold: (on: boolean) => void (holding.current = on), shapes: { open: widest, closed } }), [light, reduce, s.wireless.on, close, openKey]);

  // The page is built as soon as the cursor is on the notch, and stays until it
  // is closed and has faded.
  const [pages, setPages] = useState(open);
  useEffect(() => {
    if (out) return setPages(true);
    const t = window.setTimeout(() => (setPages(false), setBuilt(null)), 420);
    return () => clearTimeout(t);
  }, [out]);
  // The one it would open on: Home after a while (openUp).
  useEffect(() => {
    if (called && !openNow.current) setTab((t) => first(pageFor(t, { on: homeOn, after: homeAfter }, usedAt.current, Date.now())));
  }, [called, homeOn, homeAfter, first]);
  useEffect(() => {
    if (!pages) return;
    let a = requestAnimationFrame(() => (a = requestAnimationFrame(() => setBuilt(page))));
    // A page nobody can see yet may get no frames.
    const t = window.setTimeout(() => setBuilt(page), 90);
    return () => (cancelAnimationFrame(a), clearTimeout(t));
  }, [pages, page]);

  const lastMessage = useRef<Message | null>(null);
  if (message) lastMessage.current = message;
  const fade = (on: boolean, wait: number) => ({
    opacity: on ? 1 : 0,
    transition: `opacity ${(on ? 160 : 80) / speed}ms ease ${on && !reduce ? wait / speed : 0}ms`,
    pointerEvents: on ? ("auto" as const) : ("none" as const),
  });
  const box = (st: NotchState) => {
    const b = shapeFor(st, layout, room);
    return { position: "absolute" as const, left: b.cx - b.w / 2, top: b.y, width: b.w, height: b.h };
  };
  const greets = state === "greet" || state === "hello";
  // The closed background reaches as far as the greeting while there is one,
  // and until the glass is small again: cut to the closed size, its edge showed.
  const [greeted, setGreeted] = useState(false);
  useEffect(() => {
    if (greets) return setGreeted(true);
    const t = window.setTimeout(() => setGreeted(false), 900);
    return () => clearTimeout(t);
  }, [greets]);
  const small0 = around(closed);
  const rest = !greets && !greeted ? small0 : [around(shapeFor("greet", layout, room)), around(shapeFor("hello", layout, room))].reduce((a, b) => {
    const [left, top] = [Math.min(a.left, b.left), Math.min(a.top, b.top)];
    return { left, top, width: Math.max(a.left + a.width, b.left + b.width) - left, height: Math.max(a.top + a.height, b.top + b.height) - top };
  }, small0);
  const small = state === "closed" || state === "badge" || state === "hidden";
  const still = state === "hidden" || !!power?.saver;
  const hour = new Date().getHours();
  const mood: Mood = message && message.kind !== "song" ? "surprised" : focus || power?.saver || hour >= 23 || hour < 6 ? "sleepy" : media?.playing ? "happy" : "calm";

  return (
    <Host.Provider value={host}>
      <div
        data-ink={light ? "dark" : "light"}
        data-halo={stuff?.halo ? "" : undefined}
        className="fixed inset-0 select-none overflow-hidden"
        style={{ color: light ? "rgba(0,0,0,.88)" : "#fff", ["--n-accent" as string]: accentNow, ["--n-pupil" as string]: light ? "#fff" : "#141419", ["--n-bloom" as string]: light ? 0 : 1, ["--n-halo" as string]: stuff?.halo ? `rgba(${light ? "255,255,255" : "0,0,0"},${stuff.halo})` : undefined }}
        onPointerMove={(e) => {
          if (n.face.on && n.face.playful && !reduce) pointAt([e.clientX, e.clientY]);
          if (!called && state !== "hidden" && Date.now() - leaving.current > 800) setCalled(true);
        }}
        onPointerDown={(e) => {
          pressed.current = true;
          // The eyes look on; a control of its own is not for them.
          const other = (e.target as Element).closest?.('button, a, input, textarea, [role="slider"], [role="tab"]');
          if (n.face.on && n.face.playful && !reduce && (!other || /open the notch$/i.test(other.getAttribute("aria-label") ?? ""))) poke([e.clientX, e.clientY]);
        }}
        onPointerUp={() => (pressed.current = false)}
        onPointerCancel={() => (pressed.current = false)}
        onKeyDown={(e) => e.key === "Escape" && close()}
      >
        <div ref={contents} className="absolute inset-0">
          <Drops on={tiles.includes("shelf")} onOver={setOver} onOpen={() => { setTab("shelf"); setCalled(true); setOpen(true); }} />
          <div ref={ride} className="absolute inset-0">
          <Backdrop
            n={n}
            open={wide}
            soon={called}
            boxes={{ open: around(widest, 10), closed: rest }}
            shapes={{ open: opened, closed, widest }}
            light={light}
            rate={speed}
            art={songColour}
            page={state === "open" ? page : undefined}
            playing={!!media?.playing}
            seen={!reduce && !still}
            moving={!reduce && !still && (open || called || (n.motion.closed && !!media?.playing))}
          />
          {hasLine(n, media) && (
            <div className="pointer-events-none absolute inset-0" style={fade(state === "closed", 70)}>
              <SongAurora key={songKey(media)} media={media} shape={closed} round={n.style === "bead"} k={win.kc} tones={tones} off={state !== "closed"} calm={reduce || !!power?.saver} />
            </div>
          )}
          <div style={{ ...box(state === "badge" ? "badge" : "closed"), ...fade(small, 70) }}>
            <ClosedNotch
              k={win.kc}
              n={n}
              cx={closed.cx}
              mood={mood}
              awake={called}
              playing={!!media?.playing}
              bars={n.songSign}
              still={still || !small}
              reduce={reduce}
              badge={state === "badge" ? message : null}
              media={media}
              power={power}
              facts={bar ? closedFacts : undefined}
              height={closed.h}
              onNeed={setNeed}
              onOpen={openUp}
            />
          </div>
          {(n.shrink.on || state === "compact") && (
            <button type="button" aria-label="Open the notch" tabIndex={state === "compact" ? 0 : -1} aria-hidden={state !== "compact"} onClick={openUp} className="flex cursor-default items-center justify-center overflow-hidden outline-none" style={{ ...box("compact"), ...fade(state === "compact", 90) }}>
              <Buddy kind={n.face.kind} music={false} height={Math.min(19 * n.face.size, 22) * SIZE.compact * win.kc} mood={n.face.moods ? mood : "calm"} look={[0, 0]} brows={false} color={n.face.color} playful={n.face.playful} lively={state === "compact" && !still && !reduce} />
            </button>
          )}
          {greets && (
            <>
              <div style={{ ...box("greet"), ...fade(state === "greet", 60), transitionDuration: state === "greet" ? undefined : "70ms" }}><Greeting n={n} power={power} k={win.kc} onNeed={setGreet} /></div>
              <div className="flex items-center justify-center" style={{ ...box("hello"), padding: [7, 19, 9].map((v) => `${(v / 58) * shapeFor("hello", layout, room).h}px`).join(" "), opacity: state === "hello" ? 1 : 0 }}><Hello writes={state === "hello" && demo.get("hello") !== "hello"} still={demo.get("hello") === "hello"} /></div>
            </>
          )}
          <div style={{ ...box("message"), ...fade(state === "message", 90) }}>
            {lastMessage.current && (
              <MessageLine
                m={lastMessage.current}
                k={win.k}
                onClick={(m) => {
                  if (m.notice) void ipc.noticeOpen(m.notice).catch(() => {});
                  else {
                    setTab(m.tab);
                    setOpen(true);
                  }
                  setQueue([]);
                }}
              />
            )}
          </div>
          {/* Not quite 0 while it waits: at 0 the browser paints nothing, and its first picture would come late. */}
          <div style={{ ...box("open"), ...fade(state === "open", 120), ...(pages && state !== "open" && { opacity: 0.001 }) }}>
            {pages && (
              <div style={{ width: opened.w / win.k, height: opened.h / win.k, zoom: win.k, ["--zoom" as string]: win.k, ...hairlines(devicePixelRatio, win.k) }}>
                <Guard name="notch pages" again>
                <Zoomed by={win.k}>
                <Pages n={n} tiles={tiles} tab={page} onTab={setTab} setup={setup} onSetup={askSetup} media={media} timers={timers} notices={notices} history={history} power={power} onClearHistory={() => setHistory([])} focus={focus} onFocus={setFocus} over={over} onAway={setAway} edit={edit} onEdit={setEdit} homePlain={homePlain} onHomePlain={() => setHomePlain(true)} />
                </Zoomed>
                </Guard>
              </div>
            )}
          </div>
          </div>
        </div>
      </div>
    </Host.Provider>
  );
}

/** The box around a shape, its shoulders too; `more`: the spring goes a little past its end. */
const around = (s: NotchShape, more = 0) => ({ left: s.cx - s.w / 2 - s.s - more, top: Math.max(0, s.y), width: s.w + 2 * (s.s + more), height: s.h + more });

/** Files dragged over the notch, closed or open, open the shelf. */
function Drops({ on, onOver, onOpen }: { on: boolean; onOver: (over: boolean) => void; onOpen: () => void }) {
  useShelfDrop(on, (over) => {
    onOver(over);
    if (over) onOpen();
  });
  return null;
}
