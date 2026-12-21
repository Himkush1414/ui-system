// The notch (docs/NOTCH_SPEC.md): a small clock at the top centre of each
// monitor that opens into pages. Rust draws the moving glass and its shadow
// (notch.rs); this page draws the contents, cut to the same moving outline,
// and decides when it is hidden, closed, saying something, or open. The rules
// and the geometry are in lib/notch.ts. Nothing runs per frame.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DEMO, ipc, on, onOwn, type MediaState, type Notices, type UiTimer, type ViewMonitor } from "../lib/ipc";
import { a11yGlass, useLive, type Settings } from "../lib/settings";
import { useMonitor, usePower } from "../lib/shellHooks";
import {
  CLOSING, MESSAGE_MS, OPENING, PEEK_EVERY_MIN, PEEK_MS, SIZE, clipFrames, moveLength, pathOf, shapeFor, startMove, stateFor, under, watchesEdge, windowSize,
  type Move, type NotchFacts, type NotchLayout, type NotchState, type NotchTile,
} from "../lib/notch";
import { ClosedNotch, MessageLine, NotchPages, type Message } from "./parts/NotchPages";

export default function Notch() {
  const live = useLive();
  const mon = useMonitor();
  if (!live || !mon || !live.settings.active.notch) return null;
  return <Body s={live.settings} mon={mon} />;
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

const demo = new URLSearchParams(DEMO ? location.search : "");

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
  const [tab, setTab] = useState<NotchTile>((demo.get("tab") as NotchTile | null) ?? "now");
  const [message, setMessage] = useState<Message | null>(null);
  const [history, setHistory] = useState<Message[]>([]);

  const extras = (n.eyes ? 1 : 0) + (n.songSign && media?.playing ? 1 : 0);
  const layout: NotchLayout = useMemo(() => ({ style: n.style, size: n.size, curves: n.curves, extras }), [n.style, n.size, n.curves, extras]);
  const win = windowSize(layout, mon.width);
  const facts: NotchFacts = { idle: n.idle, covered, fullscreen, called, open, message: !!message, peek };
  const state = stateFor(facts);
  const shape = shapeFor(state, layout, mon.width);
  const closed = shapeFor("closed", layout, mon.width);

  // -------------------------------------------------------------- its window
  const left = Math.round((mon.width - win.w) / 2);
  useEffect(() => {
    void ipc.place(left, 0, win.w, win.h);
    // Registered without taking any space, only to hear about full-screen apps.
    void ipc.reserve("top", 1);
    // A window here makes the smart notch step aside.
    void ipc.dockArea(left + closed.cx - closed.w / 2 - closed.s, 0, closed.w + 2 * closed.s, closed.y + closed.h);
  }, [left, win.w, win.h, closed.cx, closed.w, closed.s, closed.y, closed.h]);
  useEffect(() => () => void ipc.reserve("top", 0), []);

  useEffect(() => {
    const tint: [number, number, number, number] = dark ? [14, 14, 18, n.tint] : [246, 246, 249, Math.max(0.55, n.tint)];
    const g = a11yGlass(s, tint, dark ? [255, 255, 255, n.edge] : [255, 255, 255, Math.min(1, n.edge * 2)]);
    void ipc.notchLook({ tint: g.tint, stroke: g.stroke, blur: n.blur, edge: 0, reflection: 0, shadow: n.shadow });
  }, [s, dark, n.tint, n.edge, n.blur, n.shadow]);

  // ------------------------------------------------------------------ motion
  const contents = useRef<HTMLDivElement>(null);
  const move = useRef<Move | null>(null);
  const area = useRef(0);
  const regionTimer = useRef(0);
  const key = JSON.stringify(shape);
  useLayoutEffect(() => {
    const el = contents.current;
    if (!el) return;
    const first = !move.current;
    const animate = !first && !reduce;
    const { w, z } = state === "open" || state === "message" ? OPENING : CLOSING;
    const m = startMove(animate ? move.current : null, shape, w * speed, z, performance.now());
    move.current = m;
    const ms = animate ? moveLength(m) : 0;
    void ipc.notchShape(shape, w * speed, z, animate);
    for (const a of el.getAnimations()) a.cancel();
    el.style.clipPath = `path("${pathOf(shape)}")`;
    if (animate) el.animate({ clipPath: clipFrames(m) }, { duration: ms, easing: "linear" });
    // Clicks: the new shape at once when it grows; when it shrinks the old one
    // stays until the glass has arrived (the region also cuts what is drawn).
    const size = state === "hidden" ? 0 : shape.w * shape.h;
    const grows = size >= area.current;
    area.current = size;
    const hit = () => void ipc.notchHit(state === "hidden" ? [] : [shape]);
    window.clearTimeout(regionTimer.current);
    if (!animate) hit();
    else {
      // Growing: room for the spring to go past its end, or its corners are cut.
      if (grows) void ipc.notchHit([{ ...shape, w: shape.w * 1.02 + 2, h: shape.h * 1.02 + 2 }]);
      regionTimer.current = window.setTimeout(hit, ms);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state, speed, reduce]);

  // ------------------------------------------------------- hearing about things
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
        }
      }),
      onOwn<string>("edge-hit", (id) => id === "notch" && setCalled(true)),
      // `--dev-notch <state>[:<page>]` (debug builds), for screenshots.
      on<string>("dev-notch", (arg) => {
        const [what, page] = arg.split(":");
        held.current = what === "open" || what === "closed";
        if (page) setTab(page as NotchTile);
        setCalled(what === "closed");
        setOpen(what === "open");
      }),
      // The shortcut (docs/FEATURES.md, Keyboard shortcuts).
      on<number>("notch-toggle", (monitor) => {
        if (monitor === mon.index) setOpen((o) => !o);
      }),
    ];
    return () => {
      for (const u of uns) void u.then((f) => f());
    };
  }, [mon.index]);
  /** Kept as it is for a screenshot, wherever the cursor is. */
  const held = useRef(DEMO);

  const say = useCallback((m: Omit<Message, "id" | "at">, keep = true) => {
    const full = { ...m, id: Date.now() + Math.random(), at: Date.now() };
    if (keep) setHistory((h) => [full, ...h].slice(0, 20));
    setMessage(full);
    setPeek(true);
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => setMessage(null), MESSAGE_MS);
    return () => clearTimeout(t);
  }, [message]);
  // While it is open the pages say it all.
  useEffect(() => {
    if (open) setMessage(null);
  }, [open, message]);

  // A new song (not the one playing when the notch started).
  const song = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const now = media?.playing ? `${media.title} ${media.artist}` : null;
    if (song.current !== undefined && now && now !== song.current && n.messages.song && media?.title)
      say({ kind: "song", title: media.title, text: media.artist ?? "", tab: "now", icon: media.app ?? undefined }, false);
    if (now || song.current === undefined) song.current = now;
  }, [media, n.messages.song, say]);

  useEffect(() => {
    const un = on<UiTimer>("timer-done", (t) => {
      if (n.messages.timer) say({ kind: "timer", title: t.label || "Timer", text: "Time is up", tab: "timers" });
    });
    return () => void un.then((f) => f());
  }, [n.messages.timer, say]);

  const charge = useRef<{ percent: number; charging: boolean } | null>(null);
  useEffect(() => {
    if (!power?.hasBattery || power.percent === null) return;
    const was = charge.current;
    charge.current = { percent: power.percent, charging: power.charging };
    if (!was || !n.messages.battery) return;
    if (power.charging && !was.charging) say({ kind: "battery", title: "Charging", text: `${power.percent} %`, tab: "controls" }, false);
    else if (!power.charging) for (const at of [20, 10]) if (was.percent > at && power.percent <= at) say({ kind: "battery", title: "Battery low", text: `${power.percent} % left`, tab: "controls" });
  }, [power, n.messages.battery, say]);

  // Notifications of other apps: only new ones, only those Windows would show.
  const seen = useRef<{ access: Notices["access"]; ids: Set<number> }>({ access: "off", ids: new Set() });
  useEffect(() => {
    const was = seen.current;
    seen.current = { access: notices.access, ids: new Set(notices.items.map((i) => i.id)) };
    if (was.access !== "allowed" || !n.messages.notices) return;
    const fresh = notices.items.find((i) => !was.ids.has(i.id) && !i.quiet);
    if (fresh) say({ kind: "notice", title: fresh.title || fresh.app, text: fresh.body.split("\n")[0] || fresh.app, tab: "alerts", icon: fresh.aumid, notice: fresh.id }, false);
  }, [notices, n.messages.notices, say]);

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
  useEffect(() => {
    if (!watching) return;
    const half = closed.w / 2 + closed.s;
    void ipc.edgeWatch("notch", [left + closed.cx - half, 0, 2 * half, 2], n.revealMs, true, "top", n.zonePx);
    return () => void ipc.edgeWatch("notch", null);
  }, [watching, left, closed.cx, closed.w, closed.s, n.revealMs, n.zonePx]);

  // Resting on it opens it; leaving it lets go. The window's region changes
  // under the cursor, so where the cursor is is asked, not taken from
  // pointer events. Only while the cursor has called it.
  const pressed = useRef(false);
  const shapeRef = useRef(shape);
  shapeRef.current = shape;
  const out = called || open;
  useEffect(() => {
    if (!out) return;
    let away = 0;
    let there = 0;
    const every = 80;
    const t = window.setInterval(async () => {
      if (held.current) return;
      const c = await ipc.cursor();
      const on = !!c && under(shapeRef.current, c[0], c[1], open ? 10 : 4);
      if (on || pressed.current) {
        away = 0;
        there += every;
        if (!open && there >= n.hoverMs) setOpen(true);
        return;
      }
      there = 0;
      away += every;
      if (away >= (open ? 320 : 160)) {
        setOpen(false);
        setCalled(false);
      }
    }, every);
    return () => clearInterval(t);
  }, [out, open, n.hoverMs]);

  // The open pages stay on the page until they have faded.
  const [pages, setPages] = useState(open);
  useEffect(() => {
    if (open) return setPages(true);
    const t = window.setTimeout(() => setPages(false), 220);
    return () => clearTimeout(t);
  }, [open]);

  const tiles = n.tiles.length ? n.tiles : (["now"] as NotchTile[]);
  const page = tiles.includes(tab) ? tab : tiles[0];
  const lastMessage = useRef<Message | null>(null);
  if (message) lastMessage.current = message;
  const fade = (on: boolean, wait: number) => ({
    opacity: on ? 1 : 0,
    transition: `opacity ${(on ? 160 : 80) / speed}ms ease ${on && !reduce ? wait / speed : 0}ms`,
    pointerEvents: on ? ("auto" as const) : ("none" as const),
  });
  const box = (st: NotchState) => {
    const b = shapeFor(st, layout, mon.width);
    return { position: "absolute" as const, left: b.cx - b.w / 2, top: b.y, width: b.w, height: b.h };
  };
  const from = state === "hidden" ? "closed" : state;

  return (
    <div
      className="fixed inset-0 overflow-hidden"
      style={{ color: dark ? "#fff" : "rgba(0,0,0,.88)" }}
      onPointerMove={() => !called && state !== "hidden" && setCalled(true)}
      onPointerDown={() => (pressed.current = true)}
      onPointerUp={() => (pressed.current = false)}
      onPointerCancel={() => (pressed.current = false)}
    >
      <div ref={contents} className="absolute inset-0">
        <div style={{ ...box("closed"), top: state === "hidden" ? shape.y : closed.y, ...fade(from === "closed", 70) }}>
          <ClosedNotch k={win.k} eyes={n.eyes} awake={called} playing={n.songSign && !!media?.playing} reduce={reduce} onOpen={() => setOpen(true)} />
        </div>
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
                setMessage(null);
              }}
            />
          )}
        </div>
        <div style={{ ...box("open"), ...fade(state === "open", 120) }}>
          {pages && (
            <div style={{ width: SIZE.open.w, height: SIZE.open.h, zoom: win.k }}>
              <NotchPages dark={dark} tiles={tiles} tab={page} onTab={setTab} media={media} timers={timers} notices={notices} history={history} power={power} onClearHistory={() => setHistory([])} reduce={reduce} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
