// The status wings: two slim pills of glass beside the notch, near it and not
// part of it (lib/wings.ts has the rules and the places). A window of their own,
// so they work with every type of notch, and without one. Everything outside
// the two pills lets clicks through.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ipc, on, onOwn, type MediaState, type ViewMonitor } from "../lib/ipc";
import { MOTION, css } from "../lib/motion";
import { clock } from "../lib/notch";
import { a11yGlass, useLive, type Settings } from "../lib/settings";
import { useAudio, useClock, useMonitor, useNet, usePopupState, usePower, volumeWaves, wifiBars } from "../lib/shellHooks";
import { pills, sides, there, type NotchNow, type Pill, type WingSign } from "../lib/wings";
import { Guard } from "./parts/Guard";
import { Icon } from "./parts/Icon";
import { BatteryPill, Bluetooth, Ethernet, FourCircles, Volume, Wifi } from "./parts/StatusIcons";

/** The window: a strip along the top, wide enough for the widest message. */
const [W, H] = [1200, 64];
const LEAVE_MS = 700;

export default function WingsView() {
  const live = useLive();
  const mon = useMonitor();
  if (!live || !mon || !live.settings.active.statusWings) return null;
  return (
    <Guard name="wings" again>
      <Body s={live.settings} mon={mon} dark={document.documentElement.dataset.theme !== "light"} />
    </Guard>
  );
}

function Body({ s, mon, dark }: { s: Settings; mon: ViewMonitor; dark: boolean }) {
  const w = s.wings;
  const reduce = s.animations.reduceMotion;
  const popup = usePopupState();
  // ------------------------------------------------------------- what it knows
  const [notch, setNotch] = useState<NotchNow | null>(null);
  const [covered, setCovered] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [called, setCalled] = useState(false);
  const has = s.active.notch;
  useEffect(() => {
    let heard = false;
    void ipc.dockCovered().then((c) => heard || setCovered(c));
    const uns = [
      on<NotchNow>("notch-now", (n) => n.monitor === mon.index && setNotch(n)),
      onOwn<boolean>("dock-covered", (c) => ((heard = true), setCovered(c))),
      onOwn<boolean>("fullscreen", (f) => (setFullscreen(f), f && setCalled(false))),
      onOwn<string>("edge-hit", (id) => id === "wings" && setCalled(true)),
    ];
    void ipc.broadcast("notch-ask", mon.index);
    return () => uns.forEach((u) => void u.then((f) => f()));
  }, [mon.index]);
  const at = has ? notch : null;
  const shown = there({ show: w.show, notch: at, has, covered, fullscreen, called: called || !!popup.open });

  // ------------------------------------------------------------- their places
  const width = Math.min(mon.width, W);
  const left = Math.round(((mon.width - width) / 2) * mon.scale) / mon.scale;
  const [wide, setWide] = useState<[number, number]>([0, 0]);
  const tell = useCallback((side: 0 | 1, px: number) => setWide((v) => (v[side] === px ? v : side ? [v[0], px] : [px, v[1]])), []);
  // While the notch opens they stay where they were and fade.
  const kept = useRef<NotchNow | null>(null);
  if (at && at.state !== "open" && at.state !== "hidden") kept.current = at;
  const places = pills(has ? (kept.current ?? at) : null, wide, w, mon);
  const key = JSON.stringify(places);
  useEffect(() => void ipc.place(left, 0, width, H), [left, width]);
  // Without a notch: a window here makes them step aside.
  useEffect(() => {
    const [a, b] = places;
    const x0 = Math.min(a?.x ?? mon.width / 2, b?.x ?? mon.width / 2);
    const x1 = Math.max((a?.x ?? 0) + (a?.w ?? 0), (b?.x ?? 0) + (b?.w ?? 0));
    if (x1 > x0) void ipc.dockArea(x0, 0, x1 - x0, 34);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // The window is cut to the two pills: nothing around them takes a click, and
  // nothing is painted there. While they come, go or glide it holds the way too.
  const cut = useRef<[number, number, number, number][]>([]);
  useEffect(() => {
    const now = shown ? places.filter((p): p is Pill => !!p).map((p): [number, number, number, number] => [p.x - left, p.y, p.w, p.h]) : [];
    const from = cut.current;
    cut.current = now;
    if (reduce || !(from.length || now.length)) return void ipc.hit(now);
    const all = [...from, ...now].map(([x, y, w, h]): [number, number, number, number] => [x, Math.max(0, y - 8), w, h + 8]);
    // Each side's old and new place, and what is between them.
    const side = (l: boolean) => all.filter(([x, , w]) => x + w / 2 < mon.width / 2 - left === l).reduce<[number, number, number, number][]>(([a], [x, y, w, h]) => [a ? [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[0] + a[2], x + w) - Math.min(a[0], x), Math.max(a[1] + a[3], y + h) - Math.min(a[1], y)] : [x, y, w, h]], []);
    void ipc.hit([...side(true), ...side(false)]);
    const t = window.setTimeout(() => void ipc.hit(now), (shown ? MOTION.show : MOTION.hide).ms + 40);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, key, left, reduce]);

  // ------------------------------------------------------------------- glass
  const els = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const was = useRef<(Pill | null)[]>([null, null]);
  useLayoutEffect(() => {
    const look = a11yGlass(s, dark ? [30, 30, 36, 0.46] : [250, 250, 253, 0.58], dark ? [255, 255, 255, 0.17] : [255, 255, 255, 0.75]);
    // One that is not there is a point: the list keeps its order. No shadow: the
    // window ends where they do, and what was left of one was a box around them.
    void ipc.glassItems(places.map((p) => (p ? { x: p.x - left, y: p.y, w: p.w, h: p.h, r: p.h / 2 } : { x: -90, y: -90, w: 20, h: 20, r: 10 })), { tint: look.tint, stroke: look.stroke, blur: 24, edge: 0.45, reflection: 0.12, shadow: 0 }, null, "wing");
    places.forEach((p, i) => {
      const old = was.current[i];
      if (reduce || !old || !p) return;
      // The notch grew or shrank: they glide to their new place.
      const dx = (i ? old.x : old.x + old.w) - (i ? p.x : p.x + p.w);
      if (Math.abs(dx) < 0.5) return;
      void ipc.glassSlide(0, 0, MOTION.show.ms, MOTION.show.curve, `wing${i}`, [dx, 0]);
      els[i].current?.animate({ transform: [`translateX(${dx}px)`, "none"] }, { duration: MOTION.show.ms, easing: css(MOTION.show.curve) });
    });
    was.current = places;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, left, dark, s.appearance, reduce]);
  const first = useRef(true);
  useEffect(() => {
    const m = shown ? MOTION.show : MOTION.hide;
    void ipc.glassFade(shown ? 1 : 0, first.current || reduce ? 0 : m.ms, shown ? 0 : -8, m.curve);
    first.current = false;
  }, [shown, reduce]);

  // ------------------------------------------------------------- the cursor
  const asks = !shown && !fullscreen && at?.state !== "open" && (w.show === "hide" || !has);
  useEffect(() => {
    if (!asks) return;
    void ipc.edgeWatch("wings", [mon.width / 2 - 260, 0, 520, 2], s.notch.revealMs, true, "top", s.notch.zonePx);
    return () => void ipc.edgeWatch("wings", null);
  }, [asks, mon.width, s.notch.revealMs, s.notch.zonePx]);
  const spots = useRef(places);
  spots.current = places;
  const busy = useRef(false);
  busy.current = !!popup.open;
  useEffect(() => {
    if (!called) return;
    let away = 0;
    const t = window.setInterval(async () => {
      const c = await ipc.cursor();
      const [x, y] = c ? [c[0] + left, c[1]] : [-1, -1];
      const l = spots.current.filter((p): p is Pill => !!p);
      const near = l.length > 0 && y >= -1 && y < l[0].y + l[0].h + 6 && x > Math.min(...l.map((p) => p.x)) - 12 && x < Math.max(...l.map((p) => p.x + p.w)) + 12;
      away = near || busy.current ? 0 : away + 140;
      if (away >= LEAVE_MS) setCalled(false);
    }, 140);
    return () => clearInterval(t);
  }, [called, left]);

  const m = shown ? MOTION.show : MOTION.hide;
  const [a, b] = sides(w);
  return (
    <div className="fixed inset-0 select-none overflow-hidden" style={{ color: dark ? "#fff" : "rgba(0,0,0,.88)" }}>
      <div inert={!shown} className="absolute inset-0" style={{ opacity: shown ? 1 : 0, transform: shown ? "none" : "translateY(-8px)", transition: reduce ? undefined : `opacity ${m.ms}ms ${css(m.curve)}, transform ${m.ms}ms ${css(m.curve)}` }}>
        {[a, b].map((list, i) => {
          const p = places[i];
          return (
            <div key={i} ref={els[i]} data-wing={i ? "right" : "left"} role="toolbar" aria-label={i ? "Status, right" : "Status, left"} className="absolute flex items-center justify-center overflow-hidden rounded-full" style={{ left: p ? p.x - left : 0, top: p?.y ?? 0, width: p?.w ?? 0, height: p?.h ?? 0, visibility: p ? undefined : "hidden" }}>
              <Signs list={list} s={s} popup={popup} left={left} live={shown} onWidth={(px) => tell(i ? 1 : 0, px)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** What is on one pill; it is as wide as this. */
function Signs({ list, s, popup, left, live, onWidth }: { list: WingSign[]; s: Settings; popup: ReturnType<typeof usePopupState>; left: number; live: boolean; onWidth: (px: number) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const tell = () => onWidth(el.childElementCount ? Math.ceil(el.offsetWidth * s.wings.size) : 0);
    tell();
    const o = new ResizeObserver(tell);
    o.observe(el);
    return () => o.disconnect();
  });
  return (
    <div ref={row} className="flex h-[26px] w-max shrink-0 items-center px-[5px]" style={{ zoom: s.wings.size }}>
      {list.map((id) => <One key={id} id={id} s={s} popup={popup} left={left} live={live} />)}
    </div>
  );
}

function One({ id, ...p }: { id: WingSign; s: Settings; popup: ReturnType<typeof usePopupState>; left: number; live: boolean }) {
  switch (id) {
    case "mic": return <Mic live={p.live} />;
    case "sound": return <Sound {...p} />;
    case "battery": return <Battery {...p} />;
    case "network": return <Network {...p} />;
    case "bluetooth": return <Blue {...p} />;
    case "media": return <Song still={!p.live || p.s.animations.reduceMotion} />;
    case "clock": return <Time {...p} />;
    case "controls": return <Sign label="Controls" pressed={p.popup.open === "control-center"} onClick={(el) => p.popup.toggle("control-center", el, null, [p.left, 0])}><FourCircles size={15} /></Sign>;
  }
}
type P = { s: Settings; popup: ReturnType<typeof usePopupState>; left: number };

function Sign({ label, pressed, onClick, onWheel, children }: { label: string; pressed?: boolean; onClick: (el: HTMLElement) => void; onWheel?: (dy: number) => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={(e) => onClick(e.currentTarget)} onWheel={onWheel && ((e) => onWheel(e.deltaY))} className={`flex h-[20px] min-w-[26px] items-center justify-center gap-[5px] rounded-full px-[6px] text-[11.5px] font-medium tabular-nums outline-none transition-[background,transform] duration-150 active:scale-[.94] focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] ${pressed ? "bg-[color-mix(in_srgb,currentColor_22%,transparent)]" : "hover:bg-[color-mix(in_srgb,currentColor_14%,transparent)]"}`}>
      {children}
    </button>
  );
}

function Mic({ live }: { live: boolean }) {
  const [muted, setMuted] = useState<boolean | null>(null);
  // Asked when they appear: another app may have changed it.
  useEffect(() => void (live && ipc.mic().then(setMuted).catch(() => setMuted(null))), [live]);
  if (muted === null) return null;
  return (
    <Sign label={muted ? "The microphone is muted. Click to turn it on" : "Microphone is on. Click to mute it"} onClick={() => void ipc.micMute(!muted).then(setMuted).catch(() => {})}>
      <span style={muted ? { color: "#ff6a5f" } : undefined}><Icon name={muted ? "mic-off" : "mic"} size={15} /></span>
    </Sign>
  );
}
function Sound({ popup, left }: P) {
  const audio = useAudio();
  if (!audio?.available) return null;
  const quiet = audio.muted || audio.level <= 0.001;
  return (
    <Sign label={`Volume ${Math.round(audio.level * 100)} %${audio.muted ? ", muted" : ""}`} pressed={popup.open === "volume"} onClick={(el) => popup.toggle("volume", el, null, [left, 0])} onWheel={(dy) => void ipc.audioSet(Math.max(0, Math.min(1, audio.level + (dy < 0 ? 0.02 : -0.02))))}>
      <Volume size={16} level={volumeWaves(audio)} muted={quiet} />
    </Sign>
  );
}
function Battery({ popup, left }: P) {
  const power = usePower();
  // No battery in this PC: no sign, and no room for one.
  if (!power?.hasBattery || power.percent === null) return null;
  return (
    <Sign label={`Battery ${power.percent} %${power.charging ? ", charging" : ""}`} pressed={popup.open === "battery"} onClick={(el) => popup.toggle("battery", el, power, [left, 0])}>
      <span>{power.percent} %</span>
      <BatteryPill percent={power.percent} charging={power.charging} saver={power.saver} height={11} />
    </Sign>
  );
}
function Network({ popup, left }: P) {
  const net = useNet();
  if (!net) return null;
  const off = net.connectivity === "none";
  return (
    <Sign label={net.wifiConnected ? `Wi-Fi, ${net.ssid ?? "connected"}` : off ? "Not connected" : "Connected by cable"} pressed={popup.open === "network"} onClick={(el) => popup.toggle("network", el, null, [left, 0])}>
      {net.wifiPresent && (net.wifiConnected || off) ? <Wifi size={16} level={wifiBars(net.signal)} off={net.wifiOn === false || !net.wifiConnected} /> : <Ethernet size={15} />}
    </Sign>
  );
}
function Blue({ popup, left }: P) {
  const net = useNet();
  if (!net?.bluetoothPresent) return null;
  return <Sign label={`Bluetooth ${net.bluetoothOn ? "on" : "off"}`} pressed={popup.open === "bluetooth"} onClick={(el) => popup.toggle("bluetooth", el, null, [left, 0])}><Bluetooth size={15} off={!net.bluetoothOn} /></Sign>;
}
function Song({ still }: { still: boolean }) {
  const [m, setM] = useState<MediaState | null>(null);
  useEffect(() => {
    void ipc.media().then(setM).catch(() => {});
    const un = on<MediaState>("media-changed", setM);
    return () => void un.then((f) => f());
  }, []);
  if (!m?.title) return null;
  return (
    <Sign label={`${m.title}${m.artist ? `, ${m.artist}` : ""}. Click to ${m.playing ? "pause" : "play"}`} onClick={() => void ipc.mediaDo("play-pause")}>
      <span aria-hidden className="flex h-[12px] items-center gap-[2px]">
        {[0.55, 1, 0.7].map((h, i) => <span key={i} className="block w-[2.2px] rounded-full bg-current" style={{ height: 12 * h, transform: m.playing ? undefined : "scaleY(.35)", animation: m.playing && !still ? `uis-notch-bar ${520 + i * 130}ms ease-in-out ${i * -170}ms infinite alternate` : undefined }} />)}
      </span>
      <span className="max-w-[110px] truncate">{m.title}</span>
    </Sign>
  );
}
function Time({ s, popup, left }: P) {
  const now = useClock(false);
  return <Sign label="Time. Click for notifications and the calendar" pressed={popup.open === "notifications"} onClick={(el) => popup.toggle("notifications", el, null, [left, 0])}>{clock(now, { hours: s.notch.clock.hours })}</Sign>;
}
