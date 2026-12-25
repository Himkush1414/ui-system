// The closed notch: the time, the date and the little face; an app's small
// icon before and after a message; and the message itself.
import { BeadLook, GlassBead } from "../parts/GlassBead";
import { Around, Ring } from "../parts/Rings";
import type { Cell } from "../../lib/batteries";
import { soft } from "../../lib/shape";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Settings } from "../../lib/settings";
import { ipc, type MediaState, type PowerState } from "../../lib/ipc";
import { clock, dateText, styleOf, type NotchTile } from "../../lib/notch";
import { gridOf, whole, type Grid } from "../../lib/crisp";
import { usePx } from "../parts/Crisp";
import { useClock, useSomeone } from "../../lib/shellHooks";
import { lay, next, type Activity, type Box, type Has, type IdleScene, type Move } from "../../lib/idle";
import { Icon, type IconName } from "../parts/Icon";
import { AppIcon } from "./ui";
import { Dizzy } from "./buddyParts";
import { Buddy } from "./Buddy";
import { DateMark, TimeMark } from "./Clocks";
import { ClosedWide, type ClosedFacts } from "./Full";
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
  /** A battery, as a ring around whose it is. */
  cell?: Cell;
  /** The notification it is about. */
  notice?: number;
};

export type Mood = "calm" | "sleepy" | "surprised" | "happy";

/** Our own little fellow: two eyes and their brows, plain shapes. He blinks,
 *  glances around, and shows how things are. Every pose is a transform, so
 *  Windows' compositor eases it and nothing is laid out again. */
export function Face({ grid: given, height, mood, look, brows, color, lively, shut, bright, dizzy }: { /** Drawn in another drawing: its pixels. */ grid?: Grid; height: number; mood: Mood; look: [number, number]; brows: boolean; color?: string; lively: boolean; /** Listening with its eyes closed. */ shut?: boolean; /** Alone in the notch: they shine a little more. */ bright?: boolean; dizzy?: boolean }) {
  const id = useId().replace(/[^\w]/g, "");
  const [blinks, setBlink] = useState(false);
  // Their light swells once after a blink and sinks again: two slow
  // transitions, and nothing that runs on.
  const [breath, setBreath] = useState(false);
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
            setBreath((b) => !b);
            blinking();
          }, 135);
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
  const ease = (ms: number) => ({ transition: `transform ${ms}ms var(--ease-spring), opacity 140ms ease`, transformBox: "fill-box" as const, transformOrigin: "center" });
  const px = usePx();
  const grid = given ?? gridOf({ w: 22, h: 22, mid: 17 }, height, px);
  const [eyeW, eyeH, eyeY] = [grid.len(6, 2), grid.len(11, 2), grid.y(8.2)];
  // The eye it looks towards comes a little closer: the head seems to turn.
  const eye = (side: -1 | 1) => {
    const x = 17 + side * 5.6;
    const near = 1 - 0.13 * Math.max(0, -lx * side);
    const tilt = mood === "sleepy" ? side * 9 : mood === "surprised" ? side * -4 : mood === "happy" ? side * -3 : lx * 4;
    const lift = mood === "surprised" ? -2.2 : mood === "sleepy" ? 2.4 : mood === "happy" ? -0.8 : blink ? 0.5 : 0;
    return (
      <g key={side} style={{ ...ease(230), transform: `translate(${lx * 3.2}px, ${ly * 2.6}px)` }}>
        <ellipse cx={x} cy={13.7} rx={7.6} ry={10.4} fill={`url(#bloom${id})`} style={{ transition: `opacity ${blink ? 120 : 2200}ms ease-in-out, transform ${blink ? 95 : 260}ms var(--ease-out)`, transformBox: "fill-box", transformOrigin: "center", transform: `scale(${near}, ${blink ? 0.45 : happy ? 0.8 : 0.4 + 0.6 * lid})`, opacity: `calc(var(--n-bloom, 1) * ${blink ? 0.3 : bright ? 1 : breath ? 0.78 : 0.5})` }} />
        {/* The lid falls fast and evenly, and opens softly. */}
        <rect x={grid.side(side, 5.6, eyeW)} y={eyeY} width={eyeW} height={eyeH} rx={eyeW / 2} fill="currentColor" style={{ ...ease(170), transition: `transform ${blink ? 95 : 260}ms ${blink ? "var(--ease-dip)" : "var(--ease-out)"}, opacity 140ms ease`, transform: `scale(${(mood === "surprised" ? 1.12 : blink ? 1.06 : 1) * near}, ${lid})`, opacity: happy || dizzy ? 0 : 1 }} />
        {dizzy && <Dizzy x={x} y={13.7} r={4.9} width={1.35} />}
        <path d={`M${x - 3.4} 15.4c1-3.6 5.8-3.6 6.8 0`} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" style={{ ...ease(200), opacity: happy ? 1 : 0, transform: `scale(${happy ? 1 : 0.6})` }} />
        {brows && <path d={`M${x - 3.2} ${side < 0 ? 4.7 : 4.1}q3.2 -1.9 6.4 ${side < 0 ? -0.6 : 0.6}`} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" style={{ ...ease(260), transform: `translateY(${lift + ly * 0.8}px) rotate(${tilt}deg)` }} />}
      </g>
    );
  };
  return (
    <svg aria-hidden viewBox="6 0 22 22" height={given ? height : grid.height} width={given ? height : grid.width} className="block shrink-0 overflow-visible" style={{ color: color || undefined }} data-mood={mood}>
      <defs>
        {/* A soft fall-off, not a straight one: the light has no rim. */}
        <radialGradient id={`bloom${id}`}>
          {[[0, 0.42], [0.3, 0.3], [0.5, 0.17], [0.7, 0.07], [0.86, 0.02], [1, 0]].map(([at, o]) => <stop key={at} offset={at} stopColor="currentColor" stopOpacity={o} />)}
        </radialGradient>
      </defs>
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
function useActivity(level: Activity, rest: boolean, { eyes, date, sides, only }: Has): [IdleScene, number] {
  const there = useSomeone(level !== "off" && !rest);
  const [scene, setScene] = useState<IdleScene>("");
  const [count, setCount] = useState(0);
  const last = useRef<IdleScene>("");
  const quiet = rest || !there;
  useEffect(() => {
    if (quiet) return;
    let t = 0;
    const plan = () => {
      const s = next(level, { eyes, date, sides, only }, last.current);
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
  }, [level, quiet, eyes, date, sides, only]);
  return [quiet ? "" : scene, count];
}

/** Alone, they look to one side, to the other, and back at you. */
function useWander(on: boolean): [number, number] | null {
  const [look, setLook] = useState<[number, number] | null>(null);
  useEffect(() => {
    if (!on) return setLook(null);
    const side = Math.random() < 0.5 ? -1 : 1;
    const steps: [number, [number, number]][] = [[900, [0.85 * side, 0]], [1900, [-0.85 * side, 0.15]], [2900, [0, 0]], [5200, [0.5 * side, 0.7]], [6400, [0, 0]]];
    const all = steps.map(([ms, l]) => window.setTimeout(() => setLook(l), ms));
    return () => all.forEach(clearTimeout);
  }, [on]);
  return on ? look : null;
}

export function ClosedNotch({ k, n, cx, mood, awake, playing, bars, still, reduce, badge, media = null, power = null, facts, height, onNeed, onOpen }: {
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
  /** For the wide notch: what else is going on. */
  facts?: ClosedFacts;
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
  const [scene, count] = useActivity(n.activity, awake || !!badge || still || reduce || !!song, { eyes: n.face.on, date: !!date, sides: plain, only: look2 === "bead" || look2 === "wide" || look2 === "orb" || look2 === "facets" });
  const px = usePx();
  const alone = scene === "eyes";
  const wander = useWander(alone);
  // Where each mark goes, from where it is now; nothing is laid out again.
  const [moves, setMoves] = useState<Record<string, Move>>({});
  useLayoutEffect(() => {
    const el = inner.current;
    if (!scene || !el) return setMoves({});
    const boxes = [...el.querySelectorAll<HTMLElement>("[data-mark]")].map((m) => ({ id: m.dataset.mark, x: m.offsetLeft, w: m.offsetWidth }) as Box);
    const all = lay(scene, boxes, el.offsetWidth, (look2 === "spread" ? 20 : look2 === "orb" ? 11 : look2 === "facets" ? 0 : 8) * k, look2 === "bead" ? 1.7 : undefined);
    // In a pill of its own the time only goes and comes.
    setMoves(plain || scene === "eyes" ? all : Object.fromEntries(Object.entries(all).map(([id, m]) => [id, { ...m, dx: 0, scale: 1 }])));
  }, [scene, k, look2, plain]);
  const mark = (id: Box["id"], what: ReactNode) => {
    const m = scene ? moves[id] : undefined;
    const style: CSSProperties = { transform: m && (m.dx || m.scale !== 1) ? `translateX(${Math.round(m.dx * px) / px}px) scale(${m.scale})` : undefined, opacity: m && !m.shown ? 0 : 1, transition: reduce ? undefined : scene ? "transform 620ms var(--ease-spring), opacity 320ms ease" : "transform 200ms var(--ease-move), opacity 120ms ease" };
    return <span data-mark={id} className="flex shrink-0 items-center" style={style}>{what}</span>;
  };
  const timeMark = mark("time", <TimeMark look={n.clock} now={now} k={k} height={room} />);
  const buddy = (h: number) => {
    const size = h * n.face.size;
    return mark("eyes", <Buddy kind={n.face.kind} music={n.face.music && playing} height={size} mood={n.face.moods ? mood : "calm"} bright={alone} look={wander ?? (scene === "left" ? [-0.8, 0] : scene === "right" ? [0.8, 0] : awake && !n.face.follow ? [0, 0.5] : look)} brows={n.face.brows} color={n.face.color} playful={n.face.playful} lively={!still && !reduce} cue={scene ? count : 0} />);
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
    <BeadLook.Provider value={n.orb}>
    <button type="button" aria-label={`${time}${date ? `, ${date}` : ""}. Open the notch`} onClick={onOpen} className="flex size-full cursor-default items-center justify-center outline-none">
      <span className="flex shrink-0 items-center justify-start overflow-hidden" style={{ width: badge ? height : 0, height, transition: reduce ? undefined : "width 260ms var(--ease-spring)" }}>
        {badge && (
          <span style={{ marginLeft: 2 * k, animation: reduce ? undefined : "uis-notch-pop 260ms var(--ease-pop) both" }}>
            <Sign m={badge} size={19 * k} />
          </span>
        )}
      </span>
      <span ref={inner} data-closed-row data-scene={scene || undefined} className="relative flex h-full shrink-0 items-center whitespace-nowrap" style={{ gap: (look2 === "spread" ? 20 : look2 === "orb" ? 11 : look2 === "facets" ? 0 : 8) * k, fontSize: 13.5 * k }}>
        {song ? (
          <Now media={song} k={k} height={height} moving={!still && !reduce} />
        ) : look2 === "camera" ? (
          <>
            {n.face.on && buddy(21 * k)}
            {n.mac.battery && <Around size={16 * k} />}
            {n.mac.battery && power?.hasBattery && power.percent !== null && <span data-aside className="flex"><BatteryRing power={power} size={16 * k} /></span>}
            {timeMark}
            {dateMark()}
            {bars && playing && <Bars k={k} moving={!still && !reduce} />}
            <Lens k={k} />
          </>
        ) : look2 === "wide" ? (
          <ClosedWide n={n} k={k} media={media} power={power} facts={facts} time={timeMark} date={dateMark()} buddy={n.face.on && buddy(21 * k)} bars={bars && playing && <Bars k={k} moving={!still && !reduce} />} moving={!still && !reduce} />
        ) : look2 !== "line" ? (
          <NewClosed reduce={reduce} look={look2} time={timeMark} date={dateMark} now={now} k={k} height={height} playing={playing} buddy={n.face.on ? buddy : null} bars={bars && playing ? <Bars k={k} moving={!still && !reduce} /> : null} />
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
    </BeadLook.Provider>
  );
}

/** The closed contents of the newer types (lib/notch.ts, NOTCH_STYLES). */
function NewClosed({ reduce, look, time, date, now, k, height, playing, buddy, bars }: { reduce: boolean; look: "spread" | "chip" | "bead" | "orb" | "facets"; time: ReactNode; date: (style?: React.CSSProperties) => ReactNode; now: Date; k: number; height: number; playing: boolean; buddy: ((height: number) => ReactNode) | null; bars: ReactNode }) {
  if (look === "bead") {
    const [h, m] = [((now.getHours() % 12) + now.getMinutes() / 60) * 30, now.getMinutes()];
    const round = 2 * Math.PI * 10.4;
    return (
      <span className="relative flex items-center justify-center" style={{ width: height * 0.84, height: height * 0.84 }}>
        <svg aria-hidden data-aside viewBox="0 0 24 24" className="absolute inset-0 size-full" fill="none" strokeLinecap="round">
          <defs>
            <linearGradient id="bead-arc" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: "color-mix(in srgb, var(--n-accent) 45%, #fff)" }} />
              <stop offset="1" style={{ stopColor: "var(--n-accent)" }} />
            </linearGradient>
          </defs>
          {/* The minutes run round the rim; the hour is a hand, or a pearl on it. */}
          <circle cx={12} cy={12} r={10.4} stroke="currentColor" strokeOpacity={0.17} strokeWidth={1.9} />
          <circle cx={12} cy={12} r={10.4} stroke="url(#bead-arc)" strokeWidth={1.9} strokeDasharray={`${(m / 60) * round} ${round}`} transform="rotate(-90 12 12)" style={{ transition: "stroke-dasharray 600ms var(--ease-move)", opacity: m ? 1 : 0 }} />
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
  // The time and the date on both sides of a small glass orb; the eyes take its place.
  if (look === "orb")
    return (
      <>
        {time}
        {buddy?.(height * 0.62) ?? <span data-aside className="block shrink-0" style={{ width: height * 0.66, height: height * 0.66 }}><GlassBead stir={now.getMinutes()} lit={playing} music={playing} still={reduce} /></span>}
        {date()}
        {bars}
      </>
    );
  // Three facets; between two of them a cut where the light falls apart a little.
  if (look === "facets") {
    const cut = (key: string) => (
      <svg key={key} aria-hidden data-aside viewBox="0 0 12 30" preserveAspectRatio="none" className="shrink-0" style={{ width: 12 * k, height, marginInline: 5 * k }} fill="none" strokeWidth={0.9}>
        {[["#ff8fa3", 0], ["currentColor", 0.9], ["#86b8ff", 1.8]].map(([c, x]) => <path key={c} d={`M${8.2 + Number(x)} 0 ${2.2 + Number(x)} 30`} stroke={String(c)} strokeOpacity={x === 0.9 ? 0.5 : 0.42} />)}
      </svg>
    );
    return (
      <>
        <span className="font-semibold tracking-[-.01em]">{time}</span>
        {buddy && <>{cut("a")}{buddy(19 * k)}</>}
        {cut("b")}
        {date()}
        {bars && <span style={{ marginLeft: 8 * k }}>{bars}</span>}
      </>
    );
  }
  if (look === "chip")
    return (
      <>
        <span data-chip className="flex items-center rounded-full" style={{ background: "linear-gradient(180deg, color-mix(in srgb, currentColor 22%, transparent), color-mix(in srgb, currentColor 11%, transparent))", boxShadow: "inset 0 var(--hair) 0 color-mix(in srgb, currentColor 34%, transparent), var(--lift-1)", gap: 7 * k, height: height - 8 * k, padding: `0 ${10 * k}px` }}>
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
        <span aria-hidden data-aside className="rounded-full bg-[var(--n-accent)]" style={{ width: 3 * k, height: 14 * k, boxShadow: `0 0 ${7 * k}px color-mix(in srgb, var(--n-accent) 60%, transparent)` }} />
        {time}
      </span>
      {buddy?.(19 * k) ?? <span aria-hidden className="rounded-full bg-current opacity-25" style={{ width: 1, height: 14 * k }} />}
      {date()}
      {bars}
    </>
  );
}

/** The camera that is not there: a tiny dark lens at the right. */
const Lens = ({ k }: { k: number }) => <span aria-hidden data-aside className="shrink-0 rounded-full" style={{ width: 6 * k, height: 6 * k, marginLeft: 5 * k, background: "radial-gradient(circle at 38% 34%, #7f95c9 0 14%, #26304f 38%, #11131d 78%)", boxShadow: "0 0 0 .75px color-mix(in srgb, currentColor 13%, transparent)" }} />;

/** The song in the closed cut-out: its picture, its name, and five bars. */
function Now({ media, k, height, moving }: { media: MediaState; k: number; height: number; moving: boolean }) {
  const size = Math.round(Math.min(26 * k, height - 12 * k));
  return (
    <span className="flex items-center" style={{ gap: 10 * k }}>
      <span className="relative shrink-0" style={{ width: size, height: size }}>
        {media.art ? <img src={media.art} alt="" draggable={false} className="size-full object-cover" style={{ ...soft(size * 0.27) }} /> : <span className="flex size-full items-center justify-center"><Icon name="music" size={size * 0.8} fill /></span>}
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
  const px = usePx();
  const [awhile, setAwhile] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setAwhile(false), 12_000);
    return () => clearTimeout(t);
  }, []);
  return (
    <span aria-hidden data-aside className={`flex ${five ? "items-center" : "items-end"}`} style={{ gap: whole(2 * k, px), height: whole((five ? 15 : 12) * k, px) }}>
      {(five ? [0.45, 0.8, 1, 0.65, 0.4] : [0.55, 1, 0.7]).map((h, i) => (
        <span key={i} className={`block rounded-full bg-[var(--n-accent)] ${five ? "" : "origin-bottom"}`} style={{ width: whole(2.5 * k, px), height: whole((five ? 15 : 12) * k * h, px), animation: moving && awhile ? `uis-notch-bar ${620 + i * 130}ms ease-in-out ${i * 90}ms infinite alternate` : undefined }} />
      ))}
    </span>
  );
}

const SIGNS: Record<Message["kind"], IconName> = { song: "music", timer: "timer", battery: "bolt", notice: "alerts", reminder: "alerts" };
export function Sign({ m, size }: { m: Message; size: number }) {
  if (m.cell) return <Ring cell={m.cell} size={size} reduce={false} />;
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
