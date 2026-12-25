// The wide notch: a row of buttons, a line that says what is going on, and four
// small faces that grow into tiles. Everything in it is on this PC already
// (lib/full.ts); its pages are the same ones as in every other type.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FACES, ahead, chosen, steps, watched, type FaceMood, type FullFacts, type Step, type WatchId, type WatchInfo } from "../../lib/full";
import { ipc, type AudioState, type MediaState, type PowerState, type UiTimer } from "../../lib/ipc";
import { TILES, clock, dateText, span } from "../../lib/notch";
import type { Settings } from "../../lib/settings";
import { useAudio, useClock, useHeld } from "../../lib/shellHooks";
import { whole } from "../../lib/crisp";
import { usePx } from "../parts/Crisp";
import { Icon, type IconName } from "../parts/Icon";
import { Buddy } from "./Buddy";
import type { Mood } from "./Closed";
import { isReminders } from "./Days";
import type { Reminder } from "../../lib/remind";
import type { PagesProps } from "./Pages";
import { Safe } from "./Safe";
import { Chip, LineSlider, RoundButton, ring, soft, softer, useHost, useKept } from "./ui";

// ------------------------------------------------------------- a small face

/** A coloured little face, drawn on the screen's own pixels: at 100 % it is 16 x
 *  12 of them, and an eye that fell between two was soft beside a sharp one.
 *  Every pose is a transform, so it costs nothing. */
export function MiniFace({ color, mood, size, shut = false }: { color: string; mood: FaceMood; size: number; shut?: boolean }) {
  const px = usePx();
  const h = Math.max(8, Math.round(size * px));
  const w = Math.round(1.3 * h);
  const one = h / 20;
  const move = (ms: number): CSSProperties => ({ transition: `transform ${ms}ms var(--ease-spring), opacity 140ms ease`, transformBox: "fill-box", transformOrigin: "center" });
  const happy = mood === "happy" && !shut;
  const lid = shut ? 0.2 : mood === "asleep" ? 0.25 : 1;
  const [eyeW, eyeH, eyeY] = [Math.max(2, Math.round(3.1 * one)), Math.round((mood === "alert" ? 8.8 : 7.6) * one), Math.round((mood === "alert" ? 5.2 : 6) * one)];
  const left = Math.round(w / 2 - 4.6 * one - eyeW / 2);
  // A smile is a line of its own: thick enough to be one, and its ends on whole pixels.
  const line = Math.max(1.5, 2 * one);
  const [arc, rise, foot] = [Math.max(3, Math.round(5 * one)), Math.max(2, 2.9 * one), Math.round(12 * one)];
  return (
    <svg aria-hidden data-face={mood} viewBox={`0 0 ${w} ${h}`} width={w / px} height={h / px} className="block shrink-0 overflow-visible">
      <rect width={w} height={h} rx={7.2 * one} style={{ fill: color, opacity: mood === "asleep" ? 0.5 : 1, transition: "opacity 300ms ease" }} />
      <rect x={0.5} y={0.5} width={w - 1} height={h - 1} rx={7.2 * one - 0.5} fill="none" stroke="#fff" strokeOpacity={0.2} />
      {[left, w - left - eyeW].map((x) => (
        <g key={x} style={{ ...move(260), transform: `translateY(${mood === "asleep" ? Math.round(1.6 * one) : 0}px)` }}>
          <rect x={x} y={eyeY} width={eyeW} height={eyeH} rx={eyeW / 2} fill="#fff" style={{ ...move(shut ? 70 : 200), transform: `scaleY(${lid})`, opacity: happy ? 0 : 1 }} />
          <path d={`M${x + eyeW / 2 - arc / 2} ${foot}q${arc / 2} ${-2 * rise} ${arc} 0`} fill="none" stroke="#fff" strokeWidth={line} strokeLinecap="round" style={{ ...move(200), opacity: happy ? 1 : 0 }} />
        </g>
      ))}
    </svg>
  );
}

/** Now and then one of them blinks: one timer for all four, none at rest. */
function useBlink(on: boolean): number {
  const [at, setAt] = useState(-1);
  useEffect(() => {
    if (!on) return setAt(-1);
    let t = 0;
    const next = () => {
      t = window.setTimeout(() => {
        setAt(Math.floor(Math.random() * FACES));
        t = window.setTimeout(() => (setAt(-1), next()), 130);
      }, 1700 + Math.random() * 3600);
    };
    next();
    return () => clearTimeout(t);
  }, [on]);
  return at;
}

const factsOf = (p: { media: MediaState | null; timers: UiTimer[]; power: PowerState | null; alerts: number }, audio: AudioState | null, reminders: Reminder[], now: number): FullFacts => ({ ...p, sound: audio?.available ? audio : null, reminders, now });

// ------------------------------------------------------------------- closed

export type ClosedFacts = { timers: UiTimer[]; alerts: number };
type ClosedProps = { n: Settings["notch"]; k: number; media: MediaState | null; power: PowerState | null; time: ReactNode; date: ReactNode; buddy: ReactNode; bars: ReactNode; moving: boolean };

/** Closed: the face and what goes on at the left, the four and the time at the
 *  right, and room for a camera between them. */
export function ClosedWide({ facts, ...p }: ClosedProps & { facts?: ClosedFacts }) {
  return facts ? <Live {...p} facts={facts} /> : <Line {...p} faces={chosen(p.n.full.faces, false).map((w, i) => ({ w, mood: i ? "calm" : "happy" }))} line={null} />;
}
function Live({ facts, ...p }: ClosedProps & { facts: ClosedFacts }) {
  const audio = useAudio();
  const [reminders] = useKept<Reminder[]>("reminders", [], isReminders);
  // Only a running timer needs every second.
  const now = useClock(p.moving && facts.timers.some((t) => t.ends > 0)).getTime();
  const f = factsOf({ ...facts, media: p.media, power: p.power }, audio, reminders, now);
  const on = steps(f, []).find((s) => s.state === "now") ?? null;
  return <Line {...p} faces={chosen(p.n.full.faces, !!p.power?.hasBattery).map((w) => ({ w, mood: watched(w.id, f).mood }))} line={on} />;
}
function Line({ n, k, time, date, buddy, bars, moving, faces, line }: Omit<ClosedProps, "media" | "power"> & { faces: { w: WatchInfo; mood: FaceMood }[]; line: Step | null }) {
  const blink = useBlink(moving);
  const px = usePx();
  return (
    <span data-wide className="flex h-full items-center justify-between" style={{ minWidth: (n.sizes.full.w - 26) * k * (30 / n.sizes.full.h), gap: 26 * k }}>
      <span className="flex min-w-0 items-center" style={{ gap: 9 * k }}>
        {buddy}
        {line ? (
          <span key={line.id} data-aside className="flex min-w-0 items-baseline" style={{ gap: 6 * k, animation: moving ? "uis-notch-fade 260ms ease both" : undefined }}>
            <span className="truncate font-semibold" style={{ maxWidth: 128 * k, fontSize: 12.5 * k }}>{line.text}</span>
            {line.id.startsWith("timer") && <span className="tabular-nums opacity-75" style={{ fontSize: 12.5 * k }}>{line.note}</span>}
          </span>
        ) : date}
        {bars}
      </span>
      <span className="flex items-center" style={{ gap: 10 * k }}>
        <span data-aside className="flex items-center" style={{ gap: whole(3.5 * k, px) }}>
          {faces.map(({ w, mood }, i) => <MiniFace key={w.id} color={w.color} mood={mood} size={12 * k} shut={blink === i} />)}
        </span>
        {time}
      </span>
    </span>
  );
}

// --------------------------------------------------------------------- open

const panel = `relative min-w-0 overflow-hidden soft-20 ${soft}`;

export function FullFrame({ p, at, go, body, bind }: { p: PagesProps; at: number; go: (i: number) => void; body: ReactNode; /** Of the row of pages. */ bind: Record<string, unknown> }) {
  const { n, tab, onTab, media, timers, power, tiles } = p;
  const { reduce } = useHost();
  const audio = useAudio();
  const [reminders] = useKept<Reminder[]>("reminders", [], isReminders);
  const clocked = useClock(timers.some((t) => t.ends > 0));
  const alerts = p.notices.items.length + p.history.length;
  const f = factsOf({ media, timers, power, alerts }, audio, reminders, clocked.getTime());
  const lines = steps(f, p.history);
  const now = lines.filter((s) => s.state === "now");
  const faces = chosen(n.full.faces, !!power?.hasBattery);
  const blink = useBlink(!reduce && !power?.saver);
  const main = tab === "home" || tab === "grid";
  const button = (icon: IconName, label: string, on: boolean, act: () => void, more?: ReactNode) => (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={act} className={`relative flex h-[30px] w-[38px] shrink-0 items-center justify-center rounded-full transition-[background,transform] duration-150 active:scale-[.93] ${ring} ${on ? "bg-[color-mix(in_srgb,currentColor_17%,transparent)]" : softer}`}>
      <Icon name={icon} size={18} fill={on} />
      {more}
    </button>
  );
  return (
    <div className="flex size-full flex-col text-[13.5px]" style={{ padding: "7px 14px 13px" }}>
      <div className="flex h-[34px] shrink-0 items-center gap-[4px]">
        {button("home", "Home", tab === "home", () => onTab("home"))}
        {tiles.includes("alerts") && button("alerts", alerts ? `Messages, ${alerts} new` : "Messages", tab === "alerts", () => onTab(tab === "alerts" ? "home" : "alerts"), alerts > 0 && tab !== "alerts" && <span className="absolute right-[8px] top-[5px] size-[6px] rounded-full bg-[var(--n-accent)]" />)}
        {button("plus", "New, and all pages", tab === "grid", () => onTab(tab === "grid" ? "home" : "grid"))}
        <span className="flex min-w-0 flex-1 items-center gap-[12px] pl-[10px]">
          {!main && <span className="shrink-0 text-[13.5px] font-semibold tracking-[-.01em]">{tab === "setup" ? "Notch settings" : TILES.find((t) => t.id === tab)?.label}</span>}
          {!main && at >= 0 && (
            <span className="flex shrink-0">
              <RoundButton icon="left" label="Previous page" size={26} iconSize={14} disabled={at === 0} onClick={() => go(at - 1)} />
              <RoundButton icon="right" label="Next page" size={26} iconSize={14} disabled={at === tiles.length - 1} onClick={() => go(at + 1)} />
            </span>
          )}
          {main ? <span className="truncate text-[13.5px] opacity-75">{dateText(clocked, "long")}</span> : now.length > 0 && <Thinking list={now} onOpen={onTab} still={reduce} />}
        </span>
        {main ? <span className="px-[8px] text-[15px] font-semibold tabular-nums">{clock(clocked, { hours: n.clock.hours })}</span> : (
          <span className="flex shrink-0 items-center gap-[4px] px-[6px]">
            {faces.map((w, i) => {
              const s = watched(w.id, f);
              return <button key={w.id} type="button" aria-label={`${w.label}: ${s.value}`} title={`${w.label}: ${s.value}`} onClick={() => onTab(w.tab)} className={`flex h-[26px] w-[27px] items-center justify-center rounded-full transition-transform hover:scale-110 ${ring}`}><MiniFace color={w.color} mood={s.mood} size={15} shut={blink === i} /></button>;
            })}
          </span>
        )}
        {button("settings", "Notch settings", tab === "setup", () => onTab(tab === "setup" ? "home" : "setup"))}
        <Mic />
        <Sound audio={audio} />
      </div>
      {tab === "home" ? (
        <Safe name="home">
          <div className="mt-[7px] grid min-h-0 flex-1 gap-[8px]" style={{ gridTemplateColumns: "55fr 45fr" }}>
            <Company n={n} lines={lines} playing={!!media?.playing} saver={!!power?.saver} onOpen={onTab} />
            <Tiles p={p} f={f} faces={faces} blink={blink} />
          </div>
        </Safe>
      ) : tab === "grid" ? (
        <Safe name="grid"><More p={p} bind={bind} /></Safe>
      ) : body}
    </div>
  );
}

/** What goes on, one line at a time, with a light that wanders through it. */
function Thinking({ list, onOpen, still }: { list: Step[]; onOpen: (t: Step["tab"]) => void; still: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (list.length < 2) return;
    const t = window.setInterval(() => setI((x) => x + 1), 4200);
    return () => clearInterval(t);
  }, [list.length]);
  const s = list[i % list.length];
  return (
    <button type="button" onClick={() => onOpen(s.tab)} className={`flex min-w-0 items-center gap-[7px] rounded-full px-[8px] py-[3px] ${softer} ${ring}`}>
      <Spark still={still} />
      <span key={s.id} className="flex min-w-0 gap-[6px]" style={still ? undefined : { animation: "uis-full-line 260ms var(--ease-out) both" }}>
        <span className={`truncate font-medium ${still ? "" : "uis-full-shine"}`}>{s.text}</span>
        <span className="shrink-0 truncate tabular-nums opacity-70" style={{ maxWidth: 110 }}>{s.note}</span>
      </span>
    </button>
  );
}
/** Four small petals that breathe: something is being done. */
const Spark = ({ still }: { still?: boolean }) => (
  <svg aria-hidden width={13} height={13} viewBox="0 0 14 14" className="shrink-0 text-[var(--n-accent)]" style={still ? undefined : { animation: "uis-full-spark 2.4s var(--ease-move) infinite" }}>
    <path d="M7 0C7.5 4.4 9.600 6.500 14 7 9.600 7.500 7.500 9.600 7 14 6.500 9.600 4.400 7.500 0 7 4.400 6.500 6.500 4.400 7 0Z" fill="currentColor" />
  </svg>
);

/** The one who keeps you company, and the lines beside them. */
function Company({ n, lines, playing, saver, onOpen }: { n: Settings["notch"]; lines: Step[]; playing: boolean; saver: boolean; onOpen: PagesProps["onTab"] }) {
  const { reduce } = useHost();
  const [cue, setCue] = useState(0);
  const on = lines.filter((s) => s.state === "now").length;
  const hour = new Date().getHours();
  const mood: Mood = saver || hour >= 23 || hour < 6 ? "sleepy" : playing ? "happy" : "calm";
  return (
    <div className={`${panel} flex items-center gap-[16px] pl-[12px] pr-[16px]`}>
      <span aria-hidden className="pointer-events-none absolute -left-[50px] -top-[40px] size-[260px] rounded-full opacity-45" style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--n-accent) 55%, transparent), transparent 68%)" }} />
      <button type="button" aria-label="Say hello" title="Say hello" onClick={() => setCue((c) => c + 1)} className={`relative flex h-full w-[136px] shrink-0 items-center justify-center soft-16 ${ring}`}>
        <Buddy kind={n.face.kind} music={n.face.music && playing} height={80} mood={n.face.moods ? mood : "calm"} look={[0, 0]} brows={n.face.brows} color={n.face.color} playful={n.face.playful} lively={!reduce && !saver} cue={cue} />
      </button>
      <span className="relative flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-semibold tracking-[-.01em]">{hour < 5 ? "Up late?" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}</span>
        <span className="truncate text-[12.5px] opacity-65">{on > 1 ? `${on} things are going on` : on ? "One thing is going on" : lines.length ? "Nothing is running" : "All quiet. Nothing is running."}</span>
        <span className="mt-[8px] flex flex-col gap-[1px]">
          {lines.map((s) => (
            <button key={s.id} type="button" onClick={() => onOpen(s.tab)} className={`-ml-[6px] flex h-[22px] min-w-0 items-center gap-[8px] rounded-full pl-[6px] pr-[9px] text-left text-[12.5px] ${softer} ${ring}`} style={{ opacity: s.state === "now" ? 1 : 0.66, animation: reduce ? undefined : "uis-full-line 300ms var(--ease-out) both" }}>
              <span className="flex w-[14px] shrink-0 justify-center">{s.state === "done" ? <Icon name="check" size={13} /> : s.state === "now" ? <Spark still={reduce} /> : <span className="size-[5px] rounded-full bg-current" />}</span>
              <span className={`min-w-0 flex-1 truncate ${s.state === "now" ? "font-medium" : ""}`}>{s.text}</span>
              <span className="max-w-[90px] shrink-0 truncate tabular-nums opacity-80">{s.note}</span>
            </button>
          ))}
        </span>
      </span>
    </div>
  );
}

/** Two by two; a click lets one grow over all four. */
function Tiles({ p, f, faces, blink }: { p: PagesProps; f: FullFacts; faces: WatchInfo[]; blink: number }) {
  const { reduce } = useHost();
  const [open, setOpen] = useState<WatchId | null>(null);
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} data-faces className="relative min-w-0" onKeyDown={(e) => { if (e.key !== "Escape" || !open) return; e.stopPropagation(); setOpen(null); }}>
      {faces.map((w, i) => {
        const s = watched(w.id, f);
        const on = open === w.id;
        const [x, y] = [i % 2, i >> 1];
        const place = on ? { left: "0%", top: "0%", width: "100%", height: "100%" } : { left: x ? "calc(50% + 4px)" : "0%", top: y ? "calc(50% + 4px)" : "0%", width: "calc(50% - 4px)", height: "calc(50% - 4px)" };
        return (
          <div
            key={w.id}
            data-watch={w.id}
            inert={!!open && !on}
            className="absolute overflow-hidden soft-16"
            style={{
              ...place,
              zIndex: on ? 2 : 1,
              opacity: open && !on ? 0 : 1,
              background: `color-mix(in srgb, ${w.color} ${on ? 24 : 17}%, transparent)`,
              boxShadow: `inset 0 0 0 var(--line) color-mix(in srgb, ${w.color} 26%, transparent)`,
              transition: reduce ? undefined : `left 300ms var(--ease-move), top 300ms var(--ease-move), width 300ms var(--ease-move), height 300ms var(--ease-move), opacity ${open ? 120 : 220}ms ease ${open ? 0 : 90}ms`,
            }}
          >
            <button type="button" aria-expanded={on} aria-label={`${w.label}: ${s.value}`} onClick={() => setOpen(on ? null : w.id)} className={`flex w-full items-center gap-[10px] soft-16 px-[11px] text-left ${ring}`} style={{ height: on ? 50 : "100%" }}>
              <MiniFace color={w.color} mood={s.mood} size={24} shut={blink === i} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold leading-[1.25]">{w.label}</span>
                <span className="block truncate text-[11.5px] leading-[1.3] tabular-nums opacity-75">{on && w.id === "timers" && f.timers[0] ? f.timers[0].label || "Timer" : s.value}</span>
              </span>
              {on && <span className="opacity-60"><Icon name="close" size={13} /></span>}
            </button>
            {on && <div className="absolute inset-x-[12px] bottom-[11px] top-[52px] flex flex-col justify-center" style={reduce ? undefined : { animation: "uis-notch-fade 200ms ease 130ms both" }}><Safe name={`tile, ${w.id}`}><Detail w={w} p={p} f={f} /></Safe></div>}
          </div>
        );
      })}
    </div>
  );
}

function Detail({ w, p, f }: { w: WatchInfo; p: PagesProps; f: FullFacts }) {
  const open = <Chip on onClick={() => p.onTab(w.tab)}>{w.id === "reminders" ? "Calendar" : `Open ${w.label.toLowerCase()}`}</Chip>;
  const row = (left: ReactNode, right: ReactNode = open) => <span className="flex min-w-0 items-center justify-between gap-[10px]">{left}{right}</span>;
  switch (w.id) {
    case "music":
      return row(
        <span className="flex items-center gap-[4px]">
          <RoundButton icon="previous" label="Previous" size={36} iconSize={21} disabled={!f.media?.canPrevious} onClick={() => void ipc.mediaDo("previous")} />
          <RoundButton icon={f.media?.playing ? "pause" : "play"} label={f.media?.playing ? "Pause" : "Play"} size={42} iconSize={25} disabled={!f.media} onClick={() => void ipc.mediaDo("play-pause")} />
          <RoundButton icon="next" label="Next" size={36} iconSize={21} disabled={!f.media?.canNext} onClick={() => void ipc.mediaDo("next")} />
        </span>,
      );
    case "timers": {
      const t = f.timers[0];
      if (!t) return row(<span className="flex gap-[5px]">{[5, 15, 25].map((m) => <Chip key={m} on onClick={() => void ipc.timerAdd(m * 60_000, "").catch(() => {})}>{m} min</Chip>)}</span>);
      return row(
        <span className="flex items-center gap-[6px]">
          <span className="mr-[4px] text-[24px] font-semibold tracking-[-.02em] tabular-nums">{span(t.ends ? t.ends - f.now : t.left)}</span>
          <RoundButton icon={t.ends ? "pause" : "play"} label={t.ends ? "Pause" : "Go on"} size={32} iconSize={17} onClick={() => void ipc.timerDo(t.id, t.ends ? "pause" : "resume")} />
          <RoundButton icon="close" label="Cancel the timer" size={32} iconSize={15} onClick={() => void ipc.timerDo(t.id, "cancel")} />
        </span>,
      );
    }
    case "alerts": {
      const list = [...p.notices.items.map((i) => ({ id: i.id, at: i.at, title: p.n.messages.nameOnly ? i.app : i.title || i.app })), ...p.history].sort((a, b) => b.at - a.at).slice(0, 2);
      return row(<span className="min-w-0 flex-1 text-[12.5px] leading-[1.5]">{list.length ? list.map((m) => <span key={m.id} className="block truncate">{m.title}</span>) : <span className="opacity-75">Nothing new</span>}</span>);
    }
    case "battery": {
      const min = Math.round((f.power?.secondsLeft ?? 0) / 60);
      return row(
        <span className="min-w-0 flex-1">
          <span className="block h-[8px] overflow-hidden rounded-full bg-[color-mix(in_srgb,currentColor_16%,transparent)]"><span className="block h-full rounded-full" style={{ width: `${f.power?.percent ?? 0}%`, background: w.color }} /></span>
          <span className="mt-[6px] block text-[12.5px] opacity-75">{f.power?.charging ? "Charging" : f.power?.pluggedIn ? "Plugged in" : min > 0 ? `About ${Math.floor(min / 60)} h ${min % 60} min left` : "On battery"}</span>
        </span>,
      );
    }
    case "sound":
      return <Loud color={w.color} />;
    case "reminders": {
      const list = ahead(f).slice(0, 2);
      return row(<span className="min-w-0 flex-1 text-[12.5px] leading-[1.5]">{list.length ? list.map((r) => <span key={r.at + r.text} className="block truncate">{new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}, {r.text}</span>) : <span className="opacity-75">Nothing more today</span>}</span>);
    }
  }
}

function Loud({ color }: { color?: string }) {
  const audio = useAudio();
  const [level, set] = useHeld(audio?.level ?? 0, (v) => void ipc.audioSet(v));
  return (
    <span className="flex min-w-0 flex-1 items-center gap-[8px]" style={color ? { ["--n-accent" as string]: color } : undefined}>
      <RoundButton icon={audio?.muted ? "mute" : "volume"} label={audio?.muted ? "Unmute" : "Mute"} size={30} iconSize={18} onClick={() => void ipc.audioSet(undefined, !audio?.muted)} />
      <span className="flex min-w-[90px] flex-1"><LineSlider label="Volume" accent value={level} onChange={set} /></span>
      <span className="w-[26px] text-right text-[12.5px] tabular-nums opacity-75">{Math.round(level * 100)}</span>
    </span>
  );
}

/** The microphone, for every app at once. Not there, no button. */
function Mic() {
  const [muted, setMuted] = useState<boolean | null>(null);
  useEffect(() => void ipc.mic().then(setMuted).catch(() => setMuted(null)), []);
  if (muted === null) return null;
  const label = muted ? "Microphone is muted. Turn it on" : "Mute the microphone";
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={muted} onClick={() => void ipc.micMute(!muted).then(setMuted).catch(() => {})} className={`flex h-[30px] w-[38px] shrink-0 items-center justify-center rounded-full transition-[background,transform] duration-150 active:scale-[.93] ${ring} ${muted ? "bg-[color-mix(in_srgb,#ff5d52_26%,transparent)]" : softer}`}>
      <Icon name={muted ? "mic-off" : "mic"} size={18} />
    </button>
  );
}

/** The speaker: its bar slides out beside it. */
function Sound({ audio }: { audio: AudioState | null }) {
  const { reduce } = useHost();
  const [open, setOpen] = useState(false);
  if (!audio?.available) return null;
  return (
    <span className="flex shrink-0 items-center rounded-full" style={{ background: open ? "color-mix(in srgb, currentColor 10%, transparent)" : undefined, transition: "background 200ms ease" }}>
      <span inert={!open} className="flex overflow-hidden" style={{ width: open ? 176 : 0, paddingLeft: open ? 4 : 0, opacity: open ? 1 : 0, transition: reduce ? undefined : "width 260ms var(--ease-move), opacity 160ms ease, padding 260ms var(--ease-move)" }}><span className="flex w-[172px] shrink-0"><Loud /></span></span>
      <button type="button" aria-label="Volume" title="Volume" aria-expanded={open} onClick={() => setOpen(!open)} className={`flex h-[30px] w-[38px] items-center justify-center rounded-full transition-transform active:scale-[.93] ${ring} ${open ? "" : softer}`}>
        <Icon name={open ? "right" : audio.muted ? "mute" : "volume"} size={open ? 14 : 18} />
      </button>
    </span>
  );
}

/** Behind the plus: something new, and every page. */
function More({ p, bind }: { p: PagesProps; bind: Record<string, unknown> }) {
  const { close } = useHost();
  const make: { icon: IconName; label: string; act: () => void }[] = [
    { icon: "timer", label: "5 minutes", act: () => void ipc.timerAdd(5 * 60_000, "").then(() => p.onTab("home")).catch(() => {}) },
    { icon: "focus", label: "Focus", act: () => void ipc.timerAdd(25 * 60_000, "Focus").then(() => (p.onFocus(true), p.onTab("home"))).catch(() => {}) },
    { icon: "screenshot", label: "Screenshot", act: () => (close(), void ipc.action("snip").catch(() => {})) },
    { icon: "calendar", label: "Reminder", act: () => p.onTab("calendar") },
    { icon: "notes", label: "Note", act: () => p.onTab("notes") },
    { icon: "shelf", label: "Keep a file", act: () => p.onTab("shelf") },
  ];
  const can = make.filter((m) => !["calendar", "notes", "shelf"].includes(m.icon) || p.tiles.includes(m.icon as "notes"));
  return (
    <div className="mt-[7px] grid min-h-0 flex-1 gap-[8px]" style={{ gridTemplateColumns: "42fr 58fr" }}>
      <div role="group" aria-label="New" className="grid min-h-0 auto-rows-fr grid-cols-3 gap-[6px]">
        {can.map((m) => (
          <button key={m.label} type="button" onClick={m.act} className={`flex min-w-0 flex-col items-center justify-center gap-[6px] soft-16 px-[4px] transition-transform active:scale-[.96] ${soft} ${softer} ${ring}`}>
            <span className="text-[var(--n-accent)]"><Icon name={m.icon} size={20} fill /></span>
            <span className="w-full truncate text-center text-[12.5px] font-medium">{m.label}</span>
          </button>
        ))}
      </div>
      <div {...bind} className={`${panel} grid auto-rows-fr grid-cols-5 gap-[2px] p-[5px]`}>
        {p.tiles.map((id, i) => {
          const t = TILES.find((x) => x.id === id)!;
          return (
            <button key={id} type="button" role="tab" aria-selected={false} tabIndex={i ? -1 : 0} aria-label={t.label} title={t.label} onClick={() => p.onTab(id)} className={`flex min-w-0 flex-col items-center justify-center gap-[2px] soft-10 px-[2px] ${softer} ${ring}`}>
              <Icon name={t.icon} size={18} />
              <span className="w-full truncate text-center text-[10.5px] leading-[1.2] opacity-80">{t.label.split(" and ")[0].replace(" monitor", "")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
