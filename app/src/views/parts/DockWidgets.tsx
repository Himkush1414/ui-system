// The widgets at the start of the floating docks (lib/dock.ts): at the left of
// one at the bottom, at the top of one at a side, where they are under one another. Our
// start button and "+", a clock, the song, the battery and a folder. Each is a
// tile of dark glass, as high as the icons' slab allows.
import { Ring } from "./Rings";
import type { Shown } from "../../lib/batteries";
import { soft } from "../../lib/shape";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { ipc, on, type MediaState, type Pin, type PowerState } from "../../lib/ipc";
import { iconUrl, useIcon } from "../../lib/icons";
import { partsOf, type DockWidget, type WidgetRow } from "../../lib/dock";
import { NAMES } from "../../lib/names";
import { clock } from "../../lib/notch";
import type { Settings } from "../../lib/settings";
import { useClock } from "../../lib/shellHooks";
import { songAt, lengthKnown } from "../../lib/song";
import type { IconName } from "../../lib/iconShapes";
import { Icon } from "./Icon";

const ring = "outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]";
const press = "transition-[background,transform,opacity] duration-150 active:scale-[.92]";

type Props = {
  d: Settings["dock"]; hours: Settings["notch"]["clock"]["hours"]; widgets: DockWidget[]; power: PowerState | null;
  /** How long and wide each is: the very numbers the glass and the icons go by. */
  row: WidgetRow;
  /** Along a side of the screen. */
  upright: boolean;
  dark: boolean; reduce: boolean;
  /** A panel above the dock, over the thing that was pressed. */
  onPanel: (kind: "dock-widgets" | "dock-folder" | "dock-own", el: HTMLElement) => void;
  /** Always there, or away from under windows. */
  onStay: () => void;
  folderRef: Ref<HTMLButtonElement>;
  /** The Pro dock: apps that were closed a moment ago. */
  recent?: Pin[];
  /** This PC's battery and those of connected devices. */
  cells: Shown[];
};

export function DockWidgets({ d, hours, widgets, power, row, upright, dark, reduce, onPanel, onStay, folderRef, recent = [], cells }: Props) {
  const dpr = window.devicePixelRatio || 1;
  const pro = d.style === "pro";
  const own = partsOf(d);
  const long = (id: DockWidget) => row.long[widgets.indexOf(id)];
  // Upright they are as wide as the dock allows, and `long` is their height.
  const wide = (id: DockWidget) => (upright ? row.high : long(id));
  const h = row.high;
  /** One pixel of the display, whatever its scaling. */
  const line = 1 / dpr;
  const tile = (id: DockWidget): CSSProperties => ({
    width: wide(id), height: upright ? long(id) : h, ...soft(h * 0.24),
    background: dark ? "linear-gradient(180deg, rgba(24,27,34,.5), rgba(10,12,17,.56))" : "linear-gradient(180deg, rgba(34,38,48,.6), rgba(20,23,31,.66))",
    boxShadow: `inset 0 0 0 ${line}px rgba(255,255,255,.13), inset 0 ${line}px ${line}px rgba(255,255,255,.1), var(--lift-1)`,
  });
  const one = (id: DockWidget): ReactNode => {
    switch (id) {
      case "launcher": return upright ? <span key={id} className="flex items-center" style={{ height: long(id) }}>{pro ? <ProStart h={Math.min(h, long(id))} w={h} dark={dark} stay={d.stay} onStay={onStay} onOwn={(el) => onPanel("dock-own", el)} /> : <Start h={Math.min(h, long(id))} w={h} dark={dark} stay={d.stay} onStay={onStay} onPlus={(el) => onPanel("dock-widgets", el)} />}</span> : pro ? <ProStart key={id} h={h} w={wide(id)} dark={dark} stay={d.stay} onStay={onStay} onOwn={(el) => onPanel("dock-own", el)} /> : <Start key={id} h={h} w={wide(id)} dark={dark} stay={d.stay} onStay={onStay} onPlus={(el) => onPanel("dock-widgets", el)} />;
      case "clock": return own.clock === "analog" ? <span key={id} className="block" style={{ ...tile(id), padding: h * 0.07 }}><Dial /></span> : pro ? <Day key={id} h={h} style={tile(id)} hours={hours} narrow={upright} /> : <Flip key={id} h={upright ? long(id) : h} w={wide(id)} line={line} hours={hours} reduce={reduce} narrow={upright} />;
      case "quick": return <Quick key={id} h={h} style={tile(id)} />;
      case "recent": return <Recent key={id} h={h} style={tile(id)} items={recent} />;
      case "music": return <span key={id} className="block" style={tile(id)}><Player h={h} long={long(id)} upright={upright} reduce={reduce} /></span>;
      case "battery": return <span key={id} className="block" style={tile(id)}>{cells.length === 1 && cells[0].id === "pc" ? <Charge h={h} power={power} /> : <Cells h={h} cells={cells} reduce={reduce} />}</span>;
      case "folder": return <Folder key={id} h={h} style={tile(id)} items={own.folder} name={own.folderName} elRef={folderRef} onOpen={(el) => onPanel("dock-folder", el)} />;
    }
  };
  return (
    <div role="group" aria-label={`${pro ? NAMES.proDock : NAMES.macDock}, widgets`} className={`flex items-center text-white ${upright ? "w-full flex-col" : "h-full"}`} style={{ gap: row.gap, [upright ? "paddingTop" : "paddingLeft"]: row.inset }}>
      {widgets.map(one)}
    </div>
  );
}

/** The "i": full while the dock is always there. */
export function StaySign({ size, stay, dark }: { size: number; stay: boolean; dark: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" width={size} height={size} fill="none" strokeLinecap="round">
      <circle cx={10} cy={10} r={8} stroke="currentColor" strokeWidth={1.7} fill={stay ? "currentColor" : "none"} style={{ transition: "fill 180ms ease" }} />
      <path d="M10 9.3v4.6" stroke={stay ? (dark ? "#20242c" : "#fff") : "currentColor"} strokeWidth={2} />
      <circle cx={10} cy={6.1} r={1.2} fill={stay ? (dark ? "#20242c" : "#fff") : "currentColor"} />
    </svg>
  );
}
/** Nine dots of a dock that open its own settings. */
export const NineDots = ({ size }: { size: number }) => (
  <svg aria-hidden viewBox="0 0 20 20" width={size} height={size} fill="currentColor">
    {[1.6, 8, 14.4].flatMap((y) => [1.6, 8, 14.4].map((x) => <rect key={`${x},${y}`} x={x} y={y} width={4} height={4} rx={1.35} />))}
  </svg>
);

/** Nine dots of our own: opens the app grid, else the search, else Settings. */
function Start({ h, w, dark, stay, onStay, onPlus }: { h: number; w: number; dark: boolean; stay: boolean; onStay: () => void; onPlus: (el: HTMLElement) => void }) {
  const color = dark ? "rgba(255,255,255,.92)" : "rgba(20,22,28,.8)";
  const hover = dark ? "hover:bg-white/15" : "hover:bg-black/10";
  return (
    <span className="flex flex-col items-center justify-between" style={{ width: w, height: h, color }}>
      <button type="button" aria-label="Search and start apps" title="Search and start apps" onClick={() => void ipc.gridOpen().then((ok) => ok || ipc.launcherOpen()).then((ok) => ok || ipc.openUiSettings())} className={`flex w-full items-center justify-center rounded-[28%] ${hover} ${press} ${ring}`} style={{ height: h * 0.56 }}>
        <svg aria-hidden viewBox="0 0 20 20" width={h * 0.36} height={h * 0.36} fill="currentColor">
          {[3.6, 10, 16.4].flatMap((y) => [3.6, 10, 16.4].map((x) => <circle key={`${x},${y}`} cx={x} cy={y} r={1.75} />))}
        </svg>
      </button>
      <span className="flex w-full" style={{ height: h * 0.4 }}>
        <button type="button" aria-label="Choose widgets" title="Choose widgets" onClick={(e) => onPlus(e.currentTarget)} className={`flex h-full flex-1 items-center justify-center rounded-[28%] ${hover} ${press} ${ring}`}>
          <Icon name="plus" size={Math.round(h * 0.25)} />
        </button>
        <button type="button" role="switch" aria-checked={stay} aria-label="Always show the dock" title={stay ? "Pinned: always there. Click for smart hide" : "Smart hide: it goes when a window is in its place. Click to pin it"} onClick={onStay} className={`flex h-full flex-1 items-center justify-center rounded-[28%] ${hover} ${press} ${ring}`}>
          <StaySign size={Math.round(h * 0.3)} stay={stay} dark={dark} />
        </button>
      </span>
    </span>
  );
}

/** The Pro dock's: nine dots open its own settings, here and nowhere else;
 *  below them search, and the pin. */
function ProStart({ h, w, dark, stay, onStay, onOwn }: { h: number; w: number; dark: boolean; stay: boolean; onStay: () => void; onOwn: (el: HTMLElement) => void }) {
  const hover = dark ? "hover:bg-white/15" : "hover:bg-black/10";
  const small = `flex h-full flex-1 items-center justify-center rounded-[28%] ${hover} ${press} ${ring}`;
  return (
    <span className="flex flex-col items-center justify-between" style={{ width: w, height: h, color: dark ? "rgba(255,255,255,.92)" : "rgba(20,22,28,.8)" }}>
      <button type="button" data-own aria-label="This dock: how it looks" title="This dock: how it looks" onClick={(e) => onOwn(e.currentTarget)} className={`flex w-full items-center justify-center rounded-[28%] ${hover} ${press} ${ring}`} style={{ height: h * 0.56 }}>
        <NineDots size={h * 0.36} />
      </button>
      <span className="flex w-full" style={{ height: h * 0.4 }}>
        <button type="button" aria-label="Search" title="Search" onClick={() => void ipc.launcherOpen().then((ok) => ok || ipc.gridOpen())} className={small}><Icon name="search" size={Math.round(h * 0.24)} /></button>
        <button type="button" role="switch" aria-checked={stay} aria-label="Always show the dock" title={stay ? "Pinned: always there. Click for smart hide" : "Smart hide: it goes when a window is in its place. Click to pin it"} onClick={onStay} className={small}><Icon name="pin" size={Math.round(h * 0.24)} fill={stay} /></button>
      </span>
    </span>
  );
}

/** The time, and the day under it. */
function Day({ h, style, hours, narrow }: { h: number; style: CSSProperties; hours: Props["hours"]; /** In a tile as wide as it is high. */ narrow: boolean }) {
  const now = useClock(false);
  return (
    <span role="img" aria-label={`${clock(now, { hours })}, ${now.toDateString()}`} className="flex flex-col items-center justify-center" style={{ ...style, gap: h * 0.05 }}>
      <span className="font-semibold tabular-nums tracking-[-.02em]" style={{ fontSize: h * (narrow ? 0.33 : 0.42), lineHeight: 1 }}>{clock(now, { hours }).replace(/[^\d:.]/g, "")}</span>
      <span className="font-medium text-[#b9c4de]" style={{ fontSize: h * (narrow ? 0.18 : 0.185), lineHeight: 1 }}>{now.toLocaleDateString("en-GB", narrow ? { weekday: "short", day: "numeric" } : { weekday: "short", day: "numeric", month: "short" })}</span>
    </span>
  );
}

/** Four things at once in reach. The sound's sign shows whether it is on. */
function Quick({ h, style }: { h: number; style: CSSProperties }) {
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    void ipc.audio().then((a) => setMuted(a.muted), () => {});
    const un = on<{ muted: boolean }>("audio-changed", (a) => setMuted(a.muted));
    return () => void un.then((f) => f());
  }, []);
  const s = h * 0.4;
  const key = (icon: IconName, label: string, run: () => void, lit = false) => (
    <button type="button" aria-label={label} title={label} aria-pressed={lit || undefined} onClick={run} className={`flex items-center justify-center rounded-[30%] ${press} ${ring} ${lit ? "bg-white text-[#1b1f28]" : "bg-white/[.1] hover:bg-white/25"}`} style={{ width: s, height: s }}><Icon name={icon} size={Math.round(h * 0.23)} /></button>
  );
  return (
    <span role="group" aria-label="Quick tiles" className="grid grid-cols-[auto_auto] place-content-center" style={{ ...style, gap: h * 0.06 }}>
      {key("tiles", "All apps", () => void ipc.gridOpen().then((ok) => ok || ipc.launcherOpen()))}
      {key("screen", "Show the desktop", () => void ipc.quickDo("desktop"))}
      {key(muted ? "mute" : "volume", muted ? "Sound is off" : "Turn the sound off", () => (setMuted(!muted), void ipc.audioSet(undefined, !muted)), muted)}
      {key("screenshot", "Snip the screen", () => void ipc.action("snip"))}
    </span>
  );
}

/** Nothing in it yet: what belongs here, quietly, and not four blank squares. */
function Waiting({ icon, h }: { icon: "history" | "folder"; h: number }) {
  return <span className="flex opacity-55" data-waiting><Icon name={icon} size={Math.round(h * 0.4)} /></span>;
}
/** Closed a moment ago. Kept in memory only, and gone with the dock. */
function Recent({ h, style, items }: { h: number; style: CSSProperties; items: Pin[] }) {
  const s = Math.round(h * 0.36);
  return (
    <span role="group" aria-label="Recent apps" title={items.length ? undefined : "Apps you close show here"} className={items.length ? "grid grid-cols-[auto_auto] place-content-center" : "flex items-center justify-center"} style={{ ...style, gap: h * 0.07 }}>
      {!items.length ? <Waiting icon="history" h={h} /> : [0, 1, 2, 3].map((i) => items[i] ? (
        <button key={items[i].key} type="button" aria-label={`Start ${items[i].name} again`} title={items[i].name} onClick={() => void ipc.launch(items[i].target).catch(() => {})} className={`rounded-[26%] ${press} ${ring} hover:scale-110`} style={{ width: s, height: s, animation: "uis-notch-in 220ms var(--ease-pop) both" }}><Small pin={items[i]} size={s} /></button>
      ) : <span key={i} className="block rounded-[26%] bg-white/[.09]" style={{ width: s, height: s }} />)}
    </span>
  );
}

/** Two flaps, the hour and the minutes; the changed one falls over. */
function Flip({ h, w, line, hours, reduce, narrow }: { h: number; w: number; line: number; hours: Props["hours"]; reduce: boolean; narrow: boolean }) {
  const now = useClock(false);
  const [a, b] = clock(now, { hours }).replace(/[^\d:.]/g, "").split(/[:.]/);
  const flap = (text: string) => (
    <span className="relative flex flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(180deg,#262b36_0_49%,#1b1f28_51%)]" style={{ ...soft(h * 0.24), boxShadow: `inset 0 0 0 ${line}px rgba(255,255,255,.14), var(--lift-1)` }}>
      <span key={text} className="font-bold tabular-nums tracking-[-.04em]" style={{ fontSize: h * (narrow ? 0.34 : 0.6), lineHeight: 1, animation: reduce ? undefined : "uis-dock-flap 420ms var(--ease-spring) both" }}>{text}</span>
      <span aria-hidden className="absolute inset-x-0 bg-[rgba(8,9,13,.62)]" style={{ height: 2 * line, top: Math.round((h / 2) / line) * line - line }} />
    </span>
  );
  return (
    <span role="img" aria-label={clock(now, { hours })} className="flex" style={{ width: w, height: h, gap: h * 0.04 }}>
      {flap(a)}
      {flap(b)}
    </span>
  );
}

function Dial() {
  const now = useClock(true);
  const [h, m, s] = [now.getHours() % 12, now.getMinutes(), now.getSeconds()];
  const hand = (deg: number, y: number, w: number, color = "#fff") => <path d={`M50 ${w < 2 ? 60 : 50}V${y}`} stroke={color} strokeWidth={w} strokeLinecap="round" transform={`rotate(${deg} 50 50)`} />;
  return (
    <svg role="img" aria-label={clock(now)} viewBox="0 0 100 100" className="block size-full">
      {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M50 6v${i % 3 ? 5 : 10}`} stroke="#fff" strokeOpacity={i % 3 ? 0.4 : 0.9} strokeWidth={i % 3 ? 2.4 : 4} strokeLinecap="round" transform={`rotate(${i * 30} 50 50)`} />)}
      {hand((h + m / 60) * 30, 27, 7)}
      {hand((m + s / 60) * 6, 15, 4.6)}
      {hand(s * 6, 12, 1.8, "var(--uis-accent)")}
      <circle cx={50} cy={50} r={4.6} fill="#fff" />
    </svg>
  );
}

const mmss = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** All of it, or what there is room for: without the words, or only the cover,
 *  which plays and pauses then. Upright the buttons are under the cover. */
function Player({ h, long, upright, reduce }: { h: number; long: number; upright: boolean; reduce: boolean }) {
  const [m, setM] = useState<MediaState | null>(null);
  useEffect(() => {
    void ipc.media().then(setM);
    const un = on<MediaState>("media-changed", setM);
    return () => void un.then((f) => f());
  }, []);
  const at = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const known = !!m && lengthKnown(m);
  useEffect(() => {
    if (!m) return;
    const draw = () => {
      const t = songAt(m, Date.now());
      if (at.current) at.current.textContent = known ? mmss(t) : "";
      if (line.current) line.current.style.transform = `scaleX(${known ? t / m.duration : 0})`;
    };
    draw();
    if (!m.playing || !known) return;
    // On the second: the figures change once, not twice.
    let t = 0;
    const next = () => {
      draw();
      t = window.setTimeout(next, 1000 - (songAt(m, Date.now()) % 1000) + 15);
    };
    next();
    return () => clearTimeout(t);
  }, [m, known, long, upright]);
  const on_ = !!m?.title;
  const key = (icon: "shuffle" | "pause" | "play" | "previous" | "next", label: string, run: () => void, off: boolean, lit = false) => (
    <button type="button" aria-label={label} title={label} disabled={off} aria-pressed={lit || undefined} onClick={run} className={`flex items-center justify-center rounded-full ${press} ${ring} ${lit ? "bg-white/30" : "bg-white/[.11] hover:bg-white/25"} disabled:opacity-35`} style={{ width: h * 0.41, height: h * 0.41 }}>
      <Icon name={icon} size={Math.round(h * 0.25)} />
    </button>
  );
  const words = !upright && long >= 3.1 * h;
  const buttons = upright ? long >= 1.4 * h : long >= 2.05 * h;
  const s = h * (buttons ? 0.78 : 0.82);
  const toggle = () => void ipc.mediaDo("play-pause");
  const cover = m?.art ? <img src={m.art} alt="" draggable={false} className="size-full object-cover" /> : <span className="flex size-full items-center justify-center bg-white/10"><Icon name="music" size={Math.round(s * 0.5)} fill /></span>;
  if (!buttons || upright) {
    // On its picture itself: what is on it, and one press for play and pause.
    const name = m?.playing ? "Pause" : "Play";
    const small = (icon: "previous" | "next", label: string, run: () => void, off: boolean) => (
      <button type="button" aria-label={label} title={label} disabled={off} onClick={run} className={`flex items-center justify-center rounded-full ${press} ${ring} bg-white/[.11] hover:bg-white/25 disabled:opacity-35`} style={{ width: h * 0.4, height: h * 0.36 }}><Icon name={icon} size={Math.round(h * 0.23)} /></button>
    );
    return (
      <span className="relative flex size-full flex-col items-center justify-center overflow-hidden" style={{ gap: h * 0.07, borderRadius: "inherit", ["cornerShape" as string]: "inherit" }}>
        <button type="button" aria-label={name} title={on_ ? `${name}: ${m!.title}${m!.artist ? `, ${m!.artist}` : ""}` : "Nothing plays"} disabled={!on_} onClick={toggle} className={`group/cover relative block shrink-0 overflow-hidden ${press} ${ring}`} style={{ width: s, height: s, ...soft(s * 0.23) }}>
          {cover}
          {on_ && <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover/cover:bg-black/45"><Icon name={m!.playing ? "pause" : "play"} size={Math.round(h * 0.34)} /></span>}
        </button>
        {buttons && <span className="flex" style={{ gap: h * 0.06 }}>{small("previous", "Previous", () => void ipc.mediaDo("previous"), !m?.canPrevious)}{small("next", "Next", () => void ipc.mediaDo("next"), !m?.canNext)}</span>}
      </span>
    );
  }
  return (
    <span className="relative flex size-full items-center justify-between overflow-hidden" style={{ gap: h * 0.16, padding: `0 ${h * 0.11}px`, borderRadius: "inherit", ["cornerShape" as string]: "inherit" }}>
      {/* The cover's colours, far out of focus, behind its own song. */}
      {m?.art && <img key={m.art} src={m.art} alt="" aria-hidden draggable={false} className="pointer-events-none absolute left-0 top-1/2 h-[220%] w-[70%] -translate-y-1/2 object-cover opacity-45" style={{ filter: "blur(16px) saturate(1.25)", maskImage: "linear-gradient(90deg, #000 20%, transparent)", animation: reduce ? undefined : "uis-dock-fade 500ms ease both" }} />}
      <span className="relative block shrink-0 overflow-hidden" style={{ width: s, height: s, ...soft(s * 0.23) }}>
        {cover}
        {m?.playing && (
          <span aria-hidden className="absolute flex items-end" style={{ right: s * 0.09, bottom: s * 0.09, height: s * 0.24, gap: s * 0.035 }}>
            {[0.6, 1, 0.75].map((k, i) => <span key={i} className="block origin-bottom rounded-full bg-white shadow-[0_0_2px_rgba(0,0,0,.6)]" style={{ width: Math.max(1.5, s * 0.05), height: `${k * 100}%`, animation: reduce ? undefined : `uis-notch-bar ${640 + i * 130}ms ease-in-out ${i * 90}ms infinite alternate` }} />)}
          </span>
        )}
      </span>
      {words && <span className="relative flex min-w-0 flex-1 flex-col justify-center" style={{ fontSize: h * 0.2, lineHeight: 1.16 }}>
        <span className="truncate font-bold" style={{ fontSize: h * 0.25 }}>{on_ ? m!.title : "Nothing plays"}</span>
        <span className="truncate font-medium text-[#a9b8d8]">{on_ ? m!.artist || " " : "Start a song"}</span>
        <span className="flex justify-between font-semibold tabular-nums" style={{ height: h * 0.21, fontSize: h * 0.17 }}>
          <span ref={at} />
          <span className="opacity-85">{known ? mmss(m!.duration) : ""}</span>
        </span>
        <span aria-hidden className="block overflow-hidden rounded-full bg-white/20" style={{ height: Math.max(2, h * 0.05), marginTop: h * 0.015, opacity: known ? 1 : 0 }}><span ref={line} className="block h-full origin-left rounded-full bg-white" /></span>
      </span>}
      <span className="relative grid shrink-0 grid-cols-2" style={{ gap: h * 0.055 }}>
        {key("shuffle", m?.shuffle ? "Shuffle is on" : "Shuffle", () => void ipc.mediaDo("shuffle"), !m?.canShuffle, !!m?.shuffle)}
        {key(m?.playing ? "pause" : "play", m?.playing ? "Pause" : "Play", toggle, !on_)}
        {key("previous", "Previous", () => void ipc.mediaDo("previous"), !m?.canPrevious)}
        {key("next", "Next", () => void ipc.mediaDo("next"), !m?.canNext)}
      </span>
    </span>
  );
}

function Charge({ h, power }: { h: number; power: PowerState | null }) {
  const part = Math.max(0, Math.min(100, power?.percent ?? 0));
  const color = part <= 20 && !power?.pluggedIn ? "#ff5d52" : "#3ddc68";
  return (
    <span role="img" aria-label={`Battery ${part} %${power?.charging ? ", charging" : ""}`} title={power?.charging ? "Charging" : undefined} className="relative flex size-full items-center justify-center font-bold tabular-nums" style={{ fontSize: h * (part === 100 ? 0.25 : 0.31) }}>
      <svg aria-hidden viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round">
        <circle cx={20} cy={20} r={14.6} strokeOpacity={0.22} />
        <circle cx={20} cy={20} r={14.6} strokeDasharray={`${(part / 100) * 91.7} 91.7`} style={{ transition: "stroke-dasharray 600ms ease" }} />
      </svg>
      {part}
    </span>
  );
}

/** One of them large, two to four in the tile's corners. */
function Cells({ h, cells, reduce }: { h: number; cells: Shown[]; reduce: boolean }) {
  const few = cells.slice(0, 4);
  return (
    <span className="flex size-full flex-wrap content-center items-center justify-center" style={{ gap: h * 0.06 }}>
      {few.map((c) => <Ring key={c.id} cell={c} size={Math.round(h * (few.length === 1 ? 0.62 : few.length === 2 ? 0.38 : 0.32))} reduce={reduce} />)}
    </span>
  );
}

function Small({ pin, size }: { pin: Pin; size: number }) {
  const src = useIcon(pin.icon);
  return src ? <img src={src} alt="" width={size} height={size} draggable={false} className="block" /> : <span className="block rounded-[26%] bg-white/15" style={{ width: size, height: size }} />;
}

/** Four of its apps, small. An app dropped on it goes in (Dock.tsx). */
function Folder({ h, style, items, name, elRef, onOpen }: { h: number; style: CSSProperties; items: Pin[]; name: string; elRef: Ref<HTMLButtonElement>; onOpen: (el: HTMLElement) => void }) {
  // Ready in the panel before it opens.
  useEffect(() => void items.forEach((p) => void iconUrl(p.icon).catch(() => {})), [items]);
  const s = Math.round(h * 0.34);
  return (
    <button ref={elRef} type="button" data-folder aria-label={`${name}, ${items.length === 1 ? "1 app" : `${items.length} apps`}`} title={items.length ? name : "Drop an app here"} onClick={(e) => onOpen(e.currentTarget)} className={`flex items-center justify-center transition-[transform,box-shadow] duration-150 active:scale-[.95] data-[over]:scale-[1.09] ${ring}`} style={style}>
      {!items.length ? <Waiting icon="folder" h={h} /> : <span className="grid grid-cols-2" style={{ gap: h * 0.08 }}>
        {[0, 1, 2, 3].map((i) => items[i] ? <Small key={items[i].key} pin={items[i]} size={s} /> : <span key={i} className="block rounded-[26%] bg-white/[.09]" style={{ width: s, height: s }} />)}
      </span>}
    </button>
  );
}
