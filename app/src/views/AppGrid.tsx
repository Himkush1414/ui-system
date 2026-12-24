// The app grid: every app of the Start menu on pages of icons, in a glass box in
// the middle of the screen or over all of it. Opened by the dock's nine dots,
// the top bar's Windows sign, a hot corner or a shortcut (grid.rs). It reads the
// list Windows keeps, starts what is clicked, and changes nothing.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dragged, gridFor, pageAfter, pagesOf, step, tidy, type GridApp } from "../lib/appGrid";
import { useIcon, useIconFit } from "../lib/icons";
import { ipc, on } from "../lib/ipc";
import { MOTION, css, timed } from "../lib/motion";
import { a11yGlassPage, applyCssVars, setOverride, useLive } from "../lib/settings";
import { useMonitor } from "../lib/shellHooks";
import { rankApps } from "../lib/launcherRank";
import { Icon } from "./parts/Icon";

type Phase = "away" | "coming" | "here" | "going";

export default function AppGrid() {
  const live = useLive();
  const mon = useMonitor();
  const [apps, setApps] = useState<GridApp[] | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState(0);
  const [keys, setKeys] = useState(false);
  const [phase, setPhase] = useState<Phase>("away");
  const [wall, setWall] = useState<{ image: string | null; color: string | null } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const s = live?.settings;
  const cfg = s?.appGrid;
  const still = !!s?.animations.reduceMotion;
  const [W, H] = [mon?.width ?? innerWidth, mon?.height ?? innerHeight];
  const scale = mon?.scale ?? (devicePixelRatio || 1);
  const mode = cfg?.mode ?? "box";
  const g = useMemo(() => gridFor(W, H, mode, scale, cfg?.size ?? 1), [W, H, mode, scale, cfg?.size]);
  const per = g.cols * g.rows;
  const list = useMemo(() => (q.trim() ? rankApps(q, apps ?? []) : (apps ?? [])), [apps, q]);
  const pages = pagesOf(list.length, g);
  const at = Math.min(page, pages - 1);

  useEffect(() => {
    if (live) applyCssVars(live.settings);
  }, [live]);

  // ---- coming and going
  const going = useRef(0);
  const close = useCallback(
    (then?: () => void) => {
      if (phaseNow.current === "going" || phaseNow.current === "away") return;
      setPhase("going");
      const ms = s ? timed(MOTION.hide, s.animations) : 0;
      void ipc.glassFade(0, ms, 0, MOTION.hide.curve);
      going.current = window.setTimeout(() => {
        setPhase("away");
        void ipc.gridHide();
        then?.();
      }, ms);
    },
    [s],
  );
  const phaseNow = useRef(phase);
  phaseNow.current = phase;
  const closeNow = useRef(close);
  closeNow.current = close;
  useEffect(() => {
    const load = () => void ipc.launcherApps().then((a) => setApps(tidy(a))).catch(() => setApps([]));
    const open = () => {
      clearTimeout(going.current);
      setQ("");
      setPage(0);
      setSel(0);
      setKeys(false);
      setPhase("coming");
      load();
      void Promise.all([ipc.desktops().catch(() => null), ipc.desktopsWalls(Math.round(screen.width * devicePixelRatio)).catch(() => [])]).then(([st, walls]) => setWall(walls[st?.current ?? 0] ?? walls[0] ?? null));
    };
    load();
    void ipc.gridTake().then((asked) => asked && open());
    const a = on("grid-open", open);
    const b = on("grid-close", () => closeNow.current());
    const blur = () => closeNow.current();
    window.addEventListener("blur", blur);
    return () => {
      void a.then((f) => f());
      void b.then((f) => f());
      window.removeEventListener("blur", blur);
    };
  }, []);
  // The orb of the dock takes part.
  const there = phase !== "away" && phase !== "going";
  useEffect(() => void ipc.broadcast("orb-busy", ["grid", there]), [there]);
  // Drawn first, then shown: no empty frame.
  const asked = useRef(false);
  useEffect(() => {
    if (phase !== "coming") return void (asked.current = false);
    if (!apps || !s || asked.current) return;
    asked.current = true;
    const ms = timed(MOTION.show, s.animations);
    void ipc.glassFade(1, ms, 0, MOTION.show.curve);
    void ipc.gridShow().then(() => {
      field.current?.focus();
      requestAnimationFrame(() => setPhase("here"));
    });
  }, [phase, apps, s]);

  // ---- the box's glass is Windows' own, behind this page
  const dark = mode === "full" || document.documentElement.dataset.theme !== "light";
  useLayoutEffect(() => {
    if (!s) return;
    if (mode === "full") return void ipc.glassItems([], { tint: [0, 0, 0, 0], stroke: [0, 0, 0, 0], blur: 0, edge: 0, reflection: 0, shadow: 0 }, null);
    const look = a11yGlassPage(dark ? [26, 26, 31, 0.68] : [244, 245, 249, 0.76], dark ? [255, 255, 255, 0.2] : [255, 255, 255, 0.6]);
    void ipc.glassItems([g.box], { tint: look.tint, stroke: look.stroke, blur: 34, edge: 0.35, reflection: 0.12, shadow: 0.7 }, null);
  }, [g, mode, dark, s]);

  // ---- pages: held, thrown, scrolled
  const hold = useRef<{ x: number; id: number; t: number; v: number; last: number; moved: boolean } | null>(null);
  const place = useCallback(
    (to: number, dx: number, ms: number) => {
      const el = strip.current;
      if (!el) return;
      el.style.transition = ms ? `transform ${ms}ms ${css(MOTION.show.curve)}` : "none";
      el.style.transform = `translate3d(${-to * g.page.w + dx}px, 0, 0)`;
    },
    [g.page.w],
  );
  const slide = s ? timed({ ...MOTION.show, ms: 380 }, s.animations) : 0;
  useLayoutEffect(() => void place(at, 0, phase === "here" ? slide : 0), [at, place, slide]); // eslint-disable-line react-hooks/exhaustive-deps
  const turn = (by: number) => setPage(Math.min(pages - 1, Math.max(0, at + by)));
  const down = (e: React.PointerEvent) => {
    if (e.button === 0) hold.current = { x: e.clientX, id: e.pointerId, t: e.timeStamp, v: 0, last: e.clientX, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const h = hold.current;
    if (!h || h.id !== e.pointerId) return;
    const dx = e.clientX - h.x;
    if (!h.moved && Math.abs(dx) < 6) return;
    if (!h.moved) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    h.moved = true;
    const dt = Math.max(1, e.timeStamp - h.t);
    h.v = 0.6 * h.v + 0.4 * ((e.clientX - h.last) / dt);
    [h.t, h.last] = [e.timeStamp, e.clientX];
    place(at, dragged(at, pages, dx, g.page.w), 0);
  };
  const swiped = useRef(false);
  const up = (e: React.PointerEvent) => {
    const h = hold.current;
    hold.current = null;
    if (!h?.moved) return;
    // The click that comes after a swipe opens nothing.
    swiped.current = true;
    setTimeout(() => (swiped.current = false), 0);
    const to = pageAfter(at, pages, e.clientX - h.x, h.v, g.page.w);
    to === at ? place(at, 0, slide) : setPage(to);
  };
  // One turn for one push of a wheel or trackpad, however long it glides.
  const wheel = useRef({ sum: 0, until: 0 });
  const onWheel = (e: React.WheelEvent) => {
    const w = wheel.current;
    const now = performance.now();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (now < w.until) return void (w.until = Math.max(w.until, Math.abs(d) > 30 ? now + 90 : w.until));
    w.sum = Math.sign(w.sum) === Math.sign(d) ? w.sum + d : d;
    if (Math.abs(w.sum) < 50) return;
    turn(Math.sign(w.sum));
    [w.sum, w.until] = [0, now + 320];
  };

  const open = (a: GridApp | undefined) => a && close(() => void ipc.launch(a.target).catch(() => {}));
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return e.preventDefault(), q ? (setQ(""), setPage(0)) : close();
    if (e.key === "Enter") return e.preventDefault(), void open(list[keys || q ? sel : -1]);
    const text = e.target === field.current && q !== "";
    if (!/^(Arrow|Page|Home$|End$)/.test(e.key) || (text && /^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key))) return;
    e.preventDefault();
    const from = keys ? sel : e.key.startsWith("Arrow") ? at * per : sel;
    const to = keys || !e.key.startsWith("Arrow") ? step(Math.min(from, list.length - 1), e.key, list.length, g) : from;
    setKeys(true);
    setSel(to);
    setPage(Math.floor(to / per));
  };

  if (!s || !cfg) return null;
  const seen = phase === "here";
  const [inMs, outMs] = [timed(MOTION.show, s.animations), timed(MOTION.hide, s.animations)];
  const fade = `opacity ${seen ? inMs : outMs}ms ${css((seen ? MOTION.show : MOTION.hide).curve)}, transform ${seen ? inMs : outMs}ms ${css((seen ? MOTION.show : MOTION.hide).curve)}`;
  const ink = dark ? "rgba(255,255,255,.94)" : "rgba(0,0,0,.86)";
  const chip = dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.07)";
  const full = mode === "full";
  return (
    <div className="fixed inset-0 select-none overflow-hidden" style={{ color: ink }} onKeyDown={onKey} onWheel={onWheel} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      {full && (
        <div className="pointer-events-none absolute inset-0" style={{ opacity: seen ? 1 : 0, transition: fade, background: wall?.color ?? "#1b1b20" }}>
          {wall?.image && <img src={wall.image} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />}
          <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(8,8,12,.62), rgba(8,8,12,.5) 40%, rgba(8,8,12,.66))" }} />
        </div>
      )}
      <div
        role="dialog"
        aria-label="Apps"
        className="absolute"
        style={{ left: g.box.x, top: g.box.y, width: g.box.w, height: g.box.h, borderRadius: g.box.r, opacity: seen ? 1 : 0, transform: seen || still ? "none" : `scale(${full ? 1.04 : 0.97})`, transition: fade }}
        onMouseDown={(e) => full && e.target === e.currentTarget && close()}
      >
        <div className="absolute flex items-center" style={full ? { left: "50%", top: Math.round(g.page.y * 0.42), width: 280, marginLeft: -140 } : { left: 22, right: 22, top: 20 }}>
          <label className="flex h-[36px] min-w-0 flex-1 items-center gap-[9px] rounded-full px-[14px] focus-within:shadow-[inset_0_0_0_var(--line)_color-mix(in_srgb,currentColor_26%,transparent)]" style={{ background: chip }}>
            <Icon name="search" size={16} />
            <input ref={field} value={q} onChange={(e) => (setQ(e.target.value), setPage(0), setSel(0))} placeholder="Search apps" aria-label="Search apps" spellCheck={false} className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-current placeholder:opacity-60" />
          </label>
          <button type="button" aria-label={full ? "Show in a box" : "Show over the whole screen"} title={full ? "In a box" : "Whole screen"} onClick={() => void setOverride(["appGrid", "mode"], full ? "box" : "full")} className="ml-[10px] flex size-[36px] shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ background: chip }}>
            <svg aria-hidden viewBox="0 0 20 20" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
              <path d={full ? "M8 3.5V8H3.5M12 16.5V12h4.5" : "M11.5 3.5h5v5M8.5 16.5h-5v-5M16.5 3.5 11.5 8.5M3.5 16.5l5-5"} />
            </svg>
          </button>
        </div>
        <div
          role="grid"
          aria-label={q ? "Apps found" : `Apps, page ${at + 1} of ${pages}`}
          className="absolute touch-none overflow-hidden"
          style={{ left: g.page.x - g.box.x, top: g.page.y - g.box.y, width: g.page.w, height: g.page.h }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onMouseDown={(e) => full && e.target === e.currentTarget && close()}
        >
          <div ref={strip} className="absolute inset-0 will-change-transform">
            {Array.from({ length: pages }, (_, p) =>
              // The page in front and its neighbours are drawn, the others wait.
              Math.abs(p - at) > 1 ? null : (
                <div key={p} role="rowgroup" aria-hidden={p !== at} className="absolute top-0" style={{ left: p * g.page.w, width: g.page.w, height: g.page.h }}>
                  {list.slice(p * per, (p + 1) * per).map((a, i) => (
                    <Tile key={a.target} app={a} x={(i % g.cols) * g.cell.w} y={Math.floor(i / g.cols) * g.cell.h} w={g.cell.w} h={g.cell.h} icon={g.icon} text={g.text} full={full} dark={dark} chosen={(keys || q !== "") && p * per + i === sel} here={p === at} onOpen={() => !swiped.current && open(a)} />
                  ))}
                </div>
              ),
            )}
          </div>
          {apps && !list.length && <p className="absolute inset-0 flex items-center justify-center text-[13.5px] opacity-70">{q ? `No app called “${q.trim()}”` : "Windows lists no apps"}</p>}
        </div>
        {pages > 1 && (
          <div role="tablist" aria-label="Pages" className="absolute flex -translate-x-1/2 items-center" style={{ left: "50%", bottom: full ? Math.round(H * 0.04) : 12 }}>
            {Array.from({ length: pages }, (_, p) => (
              <button key={p} type="button" role="tab" aria-selected={p === at} aria-label={`Page ${p + 1}`} onClick={() => setPage(p)} className="group flex h-[22px] items-center justify-center px-[5px] outline-none">
                <span className="block h-[7px] rounded-full group-focus-visible:ring-2 group-focus-visible:ring-[var(--uis-accent)]" style={{ width: p === at ? 20 : 7, background: "currentColor", opacity: p === at ? 0.95 : 0.38, transition: still ? undefined : "width 220ms var(--ease-move), opacity 160ms ease" }} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Tile({ app, x, y, w, h, icon, text, full, dark, chosen, here, onOpen }: { app: GridApp; x: number; y: number; w: number; h: number; icon: number; text: number; full: boolean; dark: boolean; chosen: boolean; here: boolean; onOpen: () => void }) {
  const src = useIcon(app.target);
  const fit = useIconFit(src);
  const mark = dark ? "rgba(255,255,255,.14)" : "rgba(0,0,0,.08)";
  return (
    <button
      type="button"
      role="gridcell"
      tabIndex={-1}
      aria-selected={chosen}
      title={app.name}
      disabled={!here}
      onClick={onOpen}
      className="group absolute flex flex-col items-center justify-center outline-none"
      style={{ left: x, top: y, width: w, height: h }}
    >
      <span className="flex flex-col items-center soft-20 px-[4px] pb-[7px] pt-[9px] transition-[background] duration-150 group-hover:bg-[var(--mark)] group-active:brightness-75" style={{ ["--mark" as string]: mark, background: chosen ? mark : undefined, boxShadow: chosen ? "inset 0 0 0 1.5px var(--uis-accent)" : undefined, maxWidth: w - 6 }}>
        <span className="block" style={{ width: icon, height: icon }}>
          {src ? <img src={src} alt="" width={icon} height={icon} draggable={false} style={{ transform: `translate(${fit.dx * icon}px, ${fit.dy * icon}px) scale(${fit.k})`, animation: "uis-grid-in 180ms ease both" }} /> : <span className="block size-full rounded-[24%]" style={{ background: mark }} />}
        </span>
        <span className="mt-[7px] block max-w-full truncate font-medium" style={{ fontSize: text, lineHeight: 1.3, textShadow: full ? "var(--lift-1)" : undefined }}>
          {app.name}
        </span>
      </span>
    </button>
  );
}
