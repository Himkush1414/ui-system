// The closed notch: the time, the date and the little face; an app's small
// icon before and after a message; and the message itself.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Settings } from "../../lib/settings";
import { ipc, type MediaState, type PowerState } from "../../lib/ipc";
import { clock, dateText, styleOf, type NotchTile } from "../../lib/notch";
import { useClock, useSomeone } from "../../lib/shellHooks";
import { lay, next, type Activity, type Box, type Has, type IdleScene, type Move } from "../../lib/idle";
import { Icon, type IconName } from "../parts/Icon";
import { AppIcon } from "./ui";
import { Buddy } from "./Buddy";
import { EyesBack } from "./EyesBack";
import { DateMark, TimeMark } from "./Clocks";
import { BatteryRing } from "./Hello";

export type Message = {
  id: number;
  at: number;
  kind: "song" | "timer" | "battery" | "notice" | "reminder";
  title: string;
  text: string;
  tab: NotchTile;
  /** An app, for its icon. */
  icon?: string;
  /** The notification it is about. */
  notice?: number;
};

export type Mood = "calm" | "sleepy" | "surprised" | "happy";

/** Our own little fellow: two eyes and their brows, plain shapes. He blinks,
 *  glances around, and shows how things are. Every pose is a transform, so
 *  Windows' compositor eases it and nothing is laid out again. */
export function Face({ height, mood, look, brows, color, lively, shut }: { height: number; mood: Mood; look: [number, number]; brows: boolean; color?: string; lively: boolean; /** Listening with its eyes closed. */ shut?: boolean }) {
  const [blinks, setBlink] = useState(false);
  const blink = blinks || !!shut;
  const [glance, setGlance] = useState<[number, number] | null>(null);
  useEffect(() => {
    if (!lively) return;
    let a = 0;
    let b = 0;
    const blinking = () => {
      a = window.setTimeout(
        () => {
          setBlink(true);
          a = window.setTimeout(() => {
            setBlink(false);
            blinking();
          }, 120);
        },
        2400 + Math.random() * 4600,
      );
    };
    const glancing = () => {
      b = window.setTimeout(
        () => {
          setGlance([[-1, 0], [1, 0], [0, 1], [-0.7, 0.7], [0.7, 0.7]][Math.floor(Math.random() * 5)] as [number, number]);
          b = window.setTimeout(() => {
            setGlance(null);
            glancing();
          }, 700 + Math.random() * 900);
        },
        5000 + Math.random() * 9000,
      );
    };
    blinking();
    glancing();
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [lively]);

  const [lx, ly] = mood === "surprised" ? [0, 0] : look[0] || look[1] ? look : (glance ?? [0, 0]);
  const happy = mood === "happy" && !blink;
  const lid = blink ? 0.1 : mood === "sleepy" ? 0.42 : mood === "surprised" ? 1.14 : 1;
  const ease = (ms: number) => ({ transition: `transform ${ms}ms cubic-bezier(.3,1.25,.45,1), opacity 140ms ease`, transformBox: "fill-box" as const, transformOrigin: "center" });
  // The eye it looks towards comes a little closer: the head seems to turn.
  const eye = (side: -1 | 1) => {
    const x = 17 + side * 5.6;
    const near = 1 - 0.13 * Math.max(0, -lx * side);
    const tilt = mood === "sleepy" ? side * 9 : mood === "surprised" ? side * -4 : mood === "happy" ? side * -3 : lx * 4;
    const lift = mood === "surprised" ? -2.2 : mood === "sleepy" ? 2.4 : mood === "happy" ? -0.8 : blink ? 0.5 : 0;
    return (
      <g key={side} style={{ ...ease(230), transform: `translate(${lx * 3.2}px, ${ly * 2.6}px)` }}>
        <rect x={x - 3} y={8.2} width={6} height={11} rx={3} fill="currentColor" style={{ ...ease(blink ? 70 : 170), transform: `scale(${(mood === "surprised" ? 1.12 : 1) * near}, ${lid})`, opacity: happy ? 0 : 1 }} />
        <path d={`M${x - 3.4} 15.4c1-3.6 5.8-3.6 6.8 0`} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" style={{ ...ease(200), opacity: happy ? 1 : 0, transform: `scale(${happy ? 1 : 0.6})` }} />
        {brows && <path d={`M${x - 3.2} ${side < 0 ? 4.7 : 4.1}q3.2 -1.9 6.4 ${side < 0 ? -0.6 : 0.6}`} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" style={{ ...ease(260), transform: `translateY(${lift + ly * 0.8}px) rotate(${tilt}deg)` }} />}
      </g>
    );
  };
  return (
    <svg aria-hidden viewBox="6 0 22 22" height={height} width={height} className="block shrink-0 overflow-visible" style={{ color: color || undefined }} data-mood={mood}>
      {eye(-1)}
      {eye(1)}
    </svg>
  );
}

/** Where the cursor is from the notch's middle, -1 to 1 each way, asked a few
 *  times a second while the face follows it. */
function useCursorLook(on: boolean, cx: number): [number, number] {
  const [look, setLook] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    if (!on) return setLook([0, 0]);
    const t = window.setInterval(async () => {
      const c = await ipc.cursor();
      if (!c) return;
      const step = (v: number) => Math.round(v * 5) / 5; // Tiny moves are no reason to draw.
      const next: [number, number] = [step(Math.max(-1, Math.min(1, (c[0] - cx) / 420))), step(Math.max(0, Math.min(1, (c[1] - 60) / 480)))];
      setLook((l) => (l[0] === next[0] && l[1] === next[1] ? l : next));
    }, 140);
    return () => clearInterval(t);
  }, [on, cx]);
  return look;
}

/** The idle scene that is on now, and how many there have been. `rest`: the
 *  cursor is near, there is a message, or nobody sees it: over at once. */
function useActivity(level: Activity, rest: boolean, { eyes, date, sides }: Has): [IdleScene, number] {
  const there = useSomeone(level !== "off" && !rest);
  const [scene, setScene] = useState<IdleScene>("");
  const [count, setCount] = useState(0);
  const last = useRef<IdleScene>("");
  const quiet = rest || !there;
  useEffect(() => {
    if (quiet) return;
    let t = 0;
    const plan = () => {
      const s = next(level, { eyes, date, sides }, last.current);
      if (!s) return;
      t = window.setTimeout(() => {
        last.current = s.scene;
        setScene(s.scene);
        setCount((c) => c + 1);
        t = window.setTimeout(() => (setScene(""), plan()), s.ms);
      }, s.wait);
    };
    plan();
    return () => {
      clearTimeout(t);
      setScene("");
    };
  }, [level, quiet, eyes, date, sides]);
  return [quiet ? "" : scene, count];
}

export function ClosedNotch({ k, n, cx, mood, awake, playing, bars, still, reduce, badge, media = null, power = null, height, onNeed, onOpen }: {
  k: number;
  n: Settings["notch"];
  cx: number;
  mood: Mood;
  awake: boolean;
  playing: boolean;
  /** Three moving bars while it plays. */
  bars: boolean;
  /** Not seen, or saving power: nothing moves by itself. */
  still: boolean;
  reduce: boolean;
  badge: Message | null;
  /** For the cut-out notch: the song, and the battery. */
  media?: MediaState | null;
  power?: PowerState | null;
  height: number;
  onNeed: (px: number) => void;
  onOpen: () => void;
}) {
  const now = useClock(n.clock.seconds);
  const inner = useRef<HTMLSpanElement>(null);
  const look = useCursorLook(n.face.on && n.face.follow && !still && !reduce, cx);
  const look2 = styleOf(n.style).closed;
  const time = clock(now, n.clock);
  const date = dateText(now, n.clock.date);
  // On the pill inside "Deck" there is a little less room.
  const room = look2 === "chip" ? height - 8 * k : height;
  const plain = look2 === "line" || look2 === "spread" || look2 === "camera";
  const song = look2 === "camera" && n.mac.closed === "song" && playing && media?.title ? media : null;
  const [scene, count] = useActivity(n.activity, awake || !!badge || still || reduce || !!song || look2 === "bead", { eyes: n.face.on, date: !!date, sides: plain });
  // Where each mark goes, from where it is now; nothing is laid out again.
  const [moves, setMoves] = useState<Record<string, Move>>({});
  useLayoutEffect(() => {
    const el = inner.current;
    if (!scene || !el) return setMoves({});
    const boxes = [...el.querySelectorAll<HTMLElement>("[data-mark]")].map((m) => ({ id: m.dataset.mark, x: m.offsetLeft, w: m.offsetWidth }) as Box);
    const all = lay(scene, boxes, el.offsetWidth, (look2 === "spread" ? 20 : 8) * k);
    // In a pill of its own the time only goes and comes.
    setMoves(plain ? all : Object.fromEntries(Object.entries(all).map(([id, m]) => [id, { ...m, dx: 0, scale: 1 }])));
  }, [scene, k, look2, plain]);
  const mark = (id: Box["id"], what: ReactNode) => {
    const m = scene ? moves[id] : undefined;
    const style: CSSProperties = { transform: m && (m.dx || m.scale !== 1) ? `translateX(${m.dx}px) scale(${m.scale})` : undefined, opacity: m && !m.shown ? 0 : 1, transition: reduce ? undefined : scene ? "transform 620ms cubic-bezier(.3,1.25,.4,1), opacity 320ms ease" : "transform 200ms cubic-bezier(.2,.9,.3,1), opacity 120ms ease" };
    return <span data-mark={id} className="flex shrink-0 items-center" style={style}>{what}</span>;
  };
  const timeMark = mark("time", <TimeMark look={n.clock} now={now} k={k} height={room} />);
  const buddy = (h: number) => {
    const size = h * n.face.size;
    const sky = n.face.back !== "none";
    const eyes = <Buddy kind={n.face.kind} music={n.face.music && playing} height={size} mood={n.face.moods ? mood : "calm"} look={scene === "left" ? [-0.8, 0] : scene === "right" ? [0.8, 0] : awake && !n.face.follow ? [0, 0.5] : look} brows={n.face.brows} color={n.face.color} lively={!still && !reduce} cue={scene ? count : 0} />;
    return mark("eyes", !sky ? eyes : (
      // On its own dark sky it is always the light one.
      <span className="relative isolate flex items-center" style={{ color: "#fff", ["--n-pupil" as string]: "#141419", margin: `0 ${4 * k}px` }}>
        <EyesBack kind={n.face.back} width={Math.round(size * 1.6 + 22 * k)} height={Math.round(Math.min(room, size * 1.9))} moving={!still && !reduce} />
        <span className="relative flex">{eyes}</span>
      </span>
    ));
  };
  const dateColor = n.clock.color === "accent" ? "var(--n-accent)" : n.clock.color || undefined;
  const dateMark = (style?: React.CSSProperties) => (date ? mark("date", <DateMark look={n.clock} now={now} date={date} k={k} height={height} color={dateColor} style={style} />) : null);
  // The shape is never narrower than what it holds.
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const tell = () => onNeed(look2 === "bead" ? 0 : Math.ceil(el.offsetWidth + (look2 === "chip" ? 14 : 26) * k));
    tell();
    const o = new ResizeObserver(tell);
    o.observe(el);
    return () => o.disconnect();
  }, [k, onNeed, look2]);
  return (
    <button type="button" aria-label={`${time}${date ? `, ${date}` : ""}. Open the notch`} onClick={onOpen} className="flex size-full cursor-default items-center justify-center outline-none">
      <span className="flex shrink-0 items-center justify-start overflow-hidden" style={{ width: badge ? height : 0, height, transition: reduce ? undefined : "width 260ms cubic-bezier(.3,1.2,.4,1)" }}>
        {badge && (
          <span style={{ marginLeft: 2 * k, animation: reduce ? undefined : "uis-notch-pop 260ms cubic-bezier(.3,1.5,.5,1) both" }}>
            <Sign m={badge} size={19 * k} />
          </span>
        )}
      </span>
      <span ref={inner} data-scene={scene || undefined} className="relative flex h-full shrink-0 items-center whitespace-nowrap" style={{ gap: (look2 === "spread" ? 20 : 8) * k, fontSize: 13.5 * k }}>
        {song ? (
          <Now media={song} k={k} height={height} moving={!still && !reduce} />
        ) : look2 === "camera" ? (
          <>
            {n.face.on && buddy(21 * k)}
            {n.mac.battery && power?.hasBattery && power.percent !== null && <BatteryRing power={power} size={16 * k} />}
            {timeMark}
            {dateMark()}
            {bars && playing && <Bars k={k} moving={!still && !reduce} />}
            <Lens k={k} />
          </>
        ) : look2 !== "line" ? (
          <NewClosed look={look2} time={timeMark} date={dateMark} now={now} k={k} height={height} playing={playing} buddy={n.face.on ? buddy : null} bars={bars && playing ? <Bars k={k} moving={!still && !reduce} /> : null} />
        ) : (
          <>
        {n.face.on && buddy(19 * k)}
        {timeMark}
        {dateMark()}
        {bars && playing && <Bars k={k} moving={!still && !reduce} />}
          </>
        )}
      </span>
    </button>
  );
}

/** The closed contents of the newer types (lib/notch.ts, NOTCH_STYLES). */
function NewClosed({ look, time, date, now, k, height, playing, buddy, bars }: { look: "spread" | "chip" | "bead"; time: ReactNode; date: (style?: React.CSSProperties) => ReactNode; now: Date; k: number; height: number; playing: boolean; buddy: ((height: number) => ReactNode) | null; bars: ReactNode }) {
  if (look === "bead") {
    const [h, m] = [((now.getHours() % 12) + now.getMinutes() / 60) * 30, now.getMinutes()];
    const round = 2 * Math.PI * 10.4;
    return (
      <span className="relative flex items-center justify-center" style={{ width: height * 0.84, height: height * 0.84 }}>
        <svg aria-hidden viewBox="0 0 24 24" className="absolute inset-0 size-full" fill="none" strokeLinecap="round">
          <defs>
            <linearGradient id="bead-arc" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: "color-mix(in srgb, var(--n-accent) 45%, #fff)" }} />
              <stop offset="1" style={{ stopColor: "var(--n-accent)" }} />
            </linearGradient>
          </defs>
          {/* The minutes run round the rim; the hour is a hand, or a pearl on it. */}
          <circle cx={12} cy={12} r={10.4} stroke="currentColor" strokeOpacity={0.17} strokeWidth={1.9} />
          <circle cx={12} cy={12} r={10.4} stroke="url(#bead-arc)" strokeWidth={1.9} strokeDasharray={`${(m / 60) * round} ${round}`} transform="rotate(-90 12 12)" style={{ transition: "stroke-dasharray 600ms cubic-bezier(.3,.9,.3,1)", opacity: m ? 1 : 0 }} />
          {buddy ? (
            <circle cx={12} cy={1.6} r={1.9} fill="currentColor" stroke="var(--n-pupil)" strokeWidth={0.8} transform={`rotate(${h} 12 12)`} />
          ) : (
            <>
              {[0, 90, 180, 270].map((a) => <path key={a} d="M12 4.7v.9" stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.1} transform={`rotate(${a} 12 12)`} />)}
              <path d="M12 12.6V7.4" stroke="currentColor" strokeWidth={2.3} transform={`rotate(${h} 12 12)`} />
              <path d="M12 13.3V5.2" stroke="var(--n-accent)" strokeWidth={1.5} transform={`rotate(${m * 6} 12 12)`} />
              <circle cx={12} cy={12} r={1.5} fill="currentColor" />
            </>
          )}
          {playing && !buddy && <circle cx={12} cy={12} r={0.7} fill="var(--n-accent)" />}
        </svg>
        {buddy?.(height * 0.42)}
      </span>
    );
  }
  if (look === "chip")
    return (
      <>
        <span className="flex items-center rounded-full" style={{ background: "linear-gradient(180deg, color-mix(in srgb, currentColor 22%, transparent), color-mix(in srgb, currentColor 11%, transparent))", boxShadow: "inset 0 .5px 0 color-mix(in srgb, currentColor 34%, transparent), 0 1px 3px rgba(0,0,0,.22)", gap: 7 * k, height: height - 8 * k, padding: `0 ${10 * k}px` }}>
          {buddy?.(17 * k)}
          {time}
        </span>
        {date({ paddingRight: 7 * k })}
        {bars}
      </>
    );
  return (
    <>
      <span className="flex items-center" style={{ gap: 8 * k }}>
        <span aria-hidden className="rounded-full bg-[var(--n-accent)]" style={{ width: 3 * k, height: 14 * k, boxShadow: `0 0 ${7 * k}px color-mix(in srgb, var(--n-accent) 60%, transparent)` }} />
        {time}
      </span>
      {buddy?.(19 * k) ?? <span aria-hidden className="rounded-full bg-current opacity-25" style={{ width: 1, height: 14 * k }} />}
      {date()}
      {bars}
    </>
  );
}

/** The camera that is not there: a tiny dark lens at the right. */
const Lens = ({ k }: { k: number }) => <span aria-hidden className="shrink-0 rounded-full" style={{ width: 6 * k, height: 6 * k, marginLeft: 5 * k, background: "radial-gradient(circle at 38% 34%, #7f95c9 0 14%, #26304f 38%, #11131d 78%)", boxShadow: "0 0 0 .75px color-mix(in srgb, currentColor 13%, transparent)" }} />;

/** The song in the closed cut-out: its picture, its name, and five bars. */
function Now({ media, k, height, moving }: { media: MediaState; k: number; height: number; moving: boolean }) {
  const size = Math.round(Math.min(26 * k, height - 12 * k));
  return (
    <span className="flex items-center" style={{ gap: 10 * k }}>
      <span className="relative shrink-0" style={{ width: size, height: size }}>
        {media.art ? <img src={media.art} alt="" draggable={false} className="size-full object-cover" style={{ borderRadius: size * 0.27 }} /> : <span className="flex size-full items-center justify-center"><Icon name="music" size={size * 0.8} fill /></span>}
        {media.app && <span className="absolute rounded-full" style={{ right: -4 * k, bottom: -3 * k, filter: "drop-shadow(0 0 1.5px rgba(0,0,0,.8))" }}><AppIcon source={media.app} size={Math.round(12 * k)} /></span>}
      </span>
      <span className="truncate font-semibold" style={{ maxWidth: 168 * k, fontSize: 13.5 * k }}>{media.title}</span>
      <Bars k={k} moving={moving} five />
    </span>
  );
}

/** Three bars of sound: they move for a while after the song starts and while
 *  the cursor is near, then rest, so an idle notch costs nothing. */
function Bars({ k, moving, five }: { k: number; moving: boolean; five?: boolean }) {
  const [awhile, setAwhile] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setAwhile(false), 12_000);
    return () => clearTimeout(t);
  }, []);
  return (
    <span aria-hidden className={`flex ${five ? "items-center" : "items-end"}`} style={{ gap: 2 * k, height: (five ? 15 : 12) * k }}>
      {(five ? [0.45, 0.8, 1, 0.65, 0.4] : [0.55, 1, 0.7]).map((h, i) => (
        <span key={i} className={`block rounded-full bg-[var(--n-accent)] ${five ? "" : "origin-bottom"}`} style={{ width: 2.5 * k, height: `${h * 100}%`, animation: moving && awhile ? `uis-notch-bar ${620 + i * 130}ms ease-in-out ${i * 90}ms infinite alternate` : undefined }} />
      ))}
    </span>
  );
}

const SIGNS: Record<Message["kind"], IconName> = { song: "music", timer: "timer", battery: "bolt", notice: "alerts", reminder: "alerts" };
export function Sign({ m, size }: { m: Message; size: number }) {
  return m.icon ? <AppIcon source={m.icon} size={size} /> : <Icon name={SIGNS[m.kind]} size={size} fill />;
}

export function MessageLine({ m, k, onClick }: { m: Message; k: number; onClick: (m: Message) => void }) {
  return (
    <button type="button" onClick={() => onClick(m)} className="flex size-full cursor-default items-center text-left outline-none" style={{ gap: 12 * k, padding: `0 ${18 * k}px`, fontSize: 13 * k }}>
      <Sign m={m} size={28 * k} />
      <span className="min-w-0 flex-1 leading-[1.35]">
        <span className="block truncate font-semibold">{m.title}</span>
        {m.text && <span className="block truncate opacity-75">{m.text}</span>}
      </span>
    </button>
  );
}
