// The idle Home in moving pictures: the time over one scene, or a new one at
// random every quarter of a minute. Every movement is one CSS transform of a
// whole layer. Nothing here exists while the notch is closed, and with reduced
// motion or energy saver the scenes stand still.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { MediaState } from "../../lib/ipc";
import { dateText, SCENES, type SceneId } from "../../lib/notch";
import { nextScene } from "../../lib/scenes";
import type { Settings } from "../../lib/settings";
import { useClock } from "../../lib/shellHooks";
import { places } from "../../lib/weather";
import { SkyArt } from "../parts/SkyArt";
import { Buddy } from "./Buddy";
import { parts } from "./Clocks";
import { ArtGlow } from "./Music";
import { ring, useHost } from "./ui";
import { useWeather } from "./Weather";

type N = Settings["notch"];
type SceneProps = { n: N; now: Date; media: MediaState | null; still: boolean; turn: number; weather: ReturnType<typeof useWeather> };
const EACH_MS = 14_000;

export function Scenes({ n, media, onAway }: { n: N; media: MediaState | null; onAway: () => void }) {
  const { reduce } = useHost();
  const now = useClock(false);
  const weather = useWeather(n.weather);
  const playing = !!media?.playing;
  const can = { drift: true, orbit: true, dots: true, buddy: true, waves: playing, song: !!media?.title, sky: !!weather.data };
  const kind = n.home.scene;
  const [at, setAt] = useState<{ id: SceneId; turn: number }>(() => ({ id: nextScene(null, can, Math.random()), turn: Math.floor(Math.random() * 2) }));
  const canNow = useRef(can);
  canNow.current = can;
  useEffect(() => {
    if (kind !== "mix") return;
    const t = window.setInterval(() => setAt((a) => ({ id: nextScene(a.id, canNow.current, Math.random()), turn: a.turn + 1 })), EACH_MS);
    return () => clearInterval(t);
  }, [kind]);
  // One that has nothing to show (no song, no weather) gives way.
  const want = kind === "mix" || kind === "classic" ? at.id : kind;
  const id = can[want] ? want : "drift";
  // The one before stays a moment under the new one.
  const [shown, setShown] = useState([{ id, turn: at.turn }]);
  useEffect(() => {
    setShown((s) => (s[s.length - 1].id === id && s[s.length - 1].turn === at.turn ? s : [...s.slice(-1), { id, turn: at.turn }]));
    const t = window.setTimeout(() => setShown((s) => s.slice(-1)), 1000);
    return () => clearTimeout(t);
  }, [id, at.turn]);
  return (
    <button type="button" aria-label={`${SCENES.find((s) => s.id === id)?.label}. Show the buttons`} onClick={onAway} className={`relative block size-full cursor-default overflow-hidden rounded-[18px] text-left ${ring}`} data-scene={id}>
      {shown.map((s, i) => {
        const Draw = DRAW[s.id];
        const last = i === shown.length - 1;
        return (
          <span key={`${s.id}${s.turn}`} className="absolute inset-0 block" style={{ animation: reduce ? undefined : `${last ? "uis-notch-fade 900ms ease both" : "uis-scene-out 900ms ease both"}` }}>
            <Draw n={n} now={now} media={media} still={reduce} turn={s.turn} weather={weather} />
          </span>
        );
      })}
    </button>
  );
}

const run = (still: boolean, animation: string): CSSProperties => (still ? {} : { animation });

function Time({ n, now, size, plain, className = "" }: { n: N; now: Date; size: number; /** Without "pm". */ plain?: boolean; className?: string }) {
  const { hour, minute, half } = parts(now, n.clock);
  return (
    <span className={`flex items-baseline whitespace-nowrap font-semibold leading-[.9] tabular-nums tracking-[-.055em] ${className}`} style={{ fontSize: size }}>
      {hour}:{minute}
      {half && !plain && <span className="ml-[6px] font-semibold tracking-normal opacity-75" style={{ fontSize: Math.max(13, size * 0.2) }}>{half}</span>}
    </span>
  );
}
const Day = ({ now, className = "" }: { now: Date; className?: string }) => <span className={`block whitespace-nowrap text-[14px] font-medium ${className}`}>{dateText(now, "long")}</span>;

/** The time glides in from one side and keeps drifting; the date the other way. */
function Drift({ n, now, still, turn }: SceneProps) {
  const way = turn % 2 ? -1 : 1;
  const { hour, minute } = parts(now, n.clock);
  return (
    <span className="absolute inset-0 flex flex-col items-center justify-center">
      <span aria-hidden className="absolute whitespace-nowrap text-[230px] font-bold leading-none tabular-nums tracking-[-.07em] opacity-[.055]" style={{ ["--from" as string]: `${way * 70}px`, ["--to" as string]: `${way * -70}px`, ...run(still, "uis-scene-slide 22s linear infinite alternate") }}>{hour}:{minute}</span>
      <span style={{ ["--from" as string]: `${way * -220}px`, ...run(still, "uis-scene-in 1100ms cubic-bezier(.16,.9,.25,1) both") }}>
        <span className="block" style={{ ["--from" as string]: `${way * -26}px`, ["--to" as string]: `${way * 26}px`, ...run(still, "uis-scene-slide 9s ease-in-out infinite alternate") }}>
          <Time n={n} now={now} size={104} />
        </span>
      </span>
      <span className="mt-[12px]" style={{ ["--from" as string]: `${way * 200}px`, ...run(still, "uis-scene-in 1100ms cubic-bezier(.16,.9,.25,1) 120ms both") }}>
        <span className="block text-[var(--n-accent)]" style={{ ["--from" as string]: `${way * 34}px`, ["--to" as string]: `${way * -34}px`, ...run(still, "uis-scene-slide 9s ease-in-out infinite alternate") }}>
          <Day now={now} className="font-semibold" />
        </span>
      </span>
    </span>
  );
}

/** Rings turning about the time; the bright one is as full as the hour. */
function Orbit({ n, now, still }: SceneProps) {
  const full = 2 * Math.PI * 88;
  const [day, ...rest] = dateText(now, "long").split(" ");
  const rings = [[78, "60 26 120 40", 34, 0.5, 2.5], [68, "7 13", 60, 0.35, 2.5], [97, "1 23", 46, 0.7, 3.5]] as const;
  return (
    <span className="absolute inset-0 grid grid-cols-[1fr_auto_1fr] items-center">
      <span className="justify-self-end pr-[26px] text-[21px] font-semibold tracking-[-.02em]" style={{ ["--from" as string]: "-60px", ...run(still, "uis-scene-in 900ms cubic-bezier(.16,.9,.25,1) both") }}>{day}</span>
      <span className="relative flex aspect-square h-full items-center justify-center">
        <svg aria-hidden viewBox="-100 -100 200 200" className="absolute inset-0 size-full" fill="none" strokeLinecap="round">
          <circle r={88} stroke="currentColor" strokeOpacity={0.12} strokeWidth={3.5} />
          <circle r={88} stroke="var(--n-accent)" strokeWidth={4} strokeDasharray={full} strokeDashoffset={full * (1 - now.getMinutes() / 60)} transform="rotate(-90)" />
        </svg>
        {rings.map(([r, dash, secs, opacity, w], i) => (
          <svg key={r} aria-hidden viewBox="-100 -100 200 200" className="absolute inset-0 size-full" fill="none" strokeLinecap="round" style={run(still, `uis-turn ${secs}s linear infinite ${i % 2 ? "reverse" : ""}`)}>
            <circle r={r} stroke={i === 1 ? "currentColor" : "var(--n-accent)"} strokeOpacity={opacity} strokeWidth={w} strokeDasharray={dash} />
          </svg>
        ))}
        <span className="flex flex-col items-center">
          <Time n={n} now={now} size={43} plain />
        </span>
      </span>
      <span className="pl-[26px] text-[21px] font-medium tracking-[-.02em] opacity-80" style={{ ["--from" as string]: "60px", ...run(still, "uis-scene-in 900ms cubic-bezier(.16,.9,.25,1) both") }}>{rest.join(" ")}</span>
    </span>
  );
}

// Places that look like chance, the same every time (two layers of dots).
const DOTS = Array.from({ length: 34 }, (_, i) => ({ x: (i * 157) % 540, y: (i * 89 + (i % 5) * 31) % 200, r: 1.2 + ((i * 7) % 5) * 0.55 }));
/** Lights that rise slowly past the time, near ones faster than far ones. */
function Dots({ n, now, still }: SceneProps) {
  return (
    <span className="absolute inset-0 flex flex-col items-center justify-center">
      {[0, 1].map((layer) => (
        <svg key={layer} aria-hidden viewBox="0 0 540 400" preserveAspectRatio="xMidYMin slice" className="absolute left-0 top-0 h-[200%] w-full" style={run(still, `uis-scene-rise ${layer ? 26 : 44}s linear infinite`)}>
          {DOTS.filter((_, i) => i % 2 === layer).flatMap((d, i) => [0, 200].map((off) => <circle key={`${i}${off}`} cx={d.x} cy={d.y + off} r={d.r * (layer ? 1.35 : 0.9)} fill={i % 3 ? "currentColor" : "var(--n-accent)"} opacity={layer ? 0.42 : 0.26} />))}
        </svg>
      ))}
      <span className="relative" style={run(still, "uis-scene-breathe 6s ease-in-out infinite alternate")}>
        <Time n={n} now={now} size={92} />
      </span>
      <Day now={now} className="relative mt-[12px] opacity-85" />
    </span>
  );
}

const wave = (h: number, y: number, w: number) => {
  let d = `M0 ${y}`;
  for (let x = 0; x < 1080; x += w) d += `q${w / 4} ${-h} ${w / 2} 0t${w / 2} 0`;
  return `${d}V120H0z`;
};
/** Waves in the song's colours under the time. */
function Waves({ n, now, media, still }: SceneProps) {
  return (
    <span className="absolute inset-0 block">
      {[[26, 52, 270, 13, 0.28], [20, 66, 180, 9, 0.42], [14, 82, 135, 6.5, 0.75]].map(([h, y, w, secs, opacity], i) => (
        <svg key={i} aria-hidden viewBox="0 0 1080 120" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-[58%] w-[200%]" style={{ opacity, ...run(still, `uis-scene-flow ${secs}s linear infinite ${i === 1 ? "reverse" : ""}`) }}>
          <path d={wave(h, y, w)} fill={i === 1 ? "color-mix(in srgb, var(--n-accent) 60%, #ff7ac8)" : "var(--n-accent)"} />
        </svg>
      ))}
      <span className="absolute inset-x-[18px] top-[14px] flex items-start justify-between gap-[20px]">
        <Time n={n} now={now} size={76} />
        <span className="min-w-0 pt-[4px] text-right">
          <span className="block truncate text-[15px] font-semibold">{media?.title}</span>
          <span className="block truncate text-[12.5px] opacity-80">{media?.artist}</span>
        </span>
      </span>
    </span>
  );
}

/** The song's own picture and colours fill it. */
function Song({ n, now, media, still, turn }: SceneProps) {
  return (
    <span className="absolute inset-0 isolate flex items-center gap-[24px] px-[24px] text-white">
      <ArtGlow art={media?.art} />
      {media?.art && <img src={media.art} alt="" draggable={false} className="size-[146px] shrink-0 rounded-[24px] object-cover shadow-[0_14px_36px_rgba(0,0,0,.45)]" style={run(still, `uis-scene-tilt 8s ease-in-out infinite alternate ${turn % 2 ? "reverse" : ""}`)} />}
      <span className="min-w-0">
        <Time n={n} now={now} size={80} />
        <span className="mt-[14px] block truncate pl-[3px] text-[16px] font-semibold">{media?.title}</span>
        <span className="block truncate pl-[3px] text-[13px] opacity-85">{media?.artist}</span>
      </span>
    </span>
  );
}

/** The eyes come up over the edge, look about, and tell the time. */
function Friend({ n, now, media, still, turn }: SceneProps) {
  const right = turn % 2 === 1;
  return (
    <span className={`absolute inset-0 flex items-center justify-center gap-[36px] ${right ? "flex-row-reverse" : ""}`}>
      <span style={{ ["--from" as string]: right ? "120px" : "-120px", ...run(still, "uis-scene-in 900ms cubic-bezier(.2,1.2,.35,1) both") }}>
        <Buddy kind={n.face.kind} music={n.face.music && !!media?.playing} height={104} mood={media?.playing ? "happy" : "calm"} look={[right ? -0.5 : 0.5, 0]} brows={n.face.brows} color={n.face.color} lively={!still} />
      </span>
      <span>
        <Time n={n} now={now} size={78} />
        <Day now={now} className="mt-[12px] opacity-85" />
      </span>
    </span>
  );
}

/** The sky outside, large. */
function Sky({ n, now, still, weather }: SceneProps) {
  const { dark } = useHost();
  const d = weather.data;
  if (!d) return null;
  return (
    <span className="absolute inset-0 flex items-center justify-between gap-[20px] px-[22px]">
      <span>
        <Time n={n} now={now} size={84} />
        <Day now={now} className="mt-[12px] opacity-85" />
      </span>
      <span className="flex min-w-0 flex-col items-center">
        <SkyArt art={d.now.sky.art} size={124} dark={dark} still={still} />
        <span className="-mt-[4px] flex items-baseline gap-[8px]">
          <span className="text-[30px] font-semibold leading-none tabular-nums tracking-[-.03em]">{Math.round(d.now.temp)}°</span>
          <span className="truncate text-[13px] font-medium opacity-85">{d.now.sky.text}</span>
        </span>
        <span className="mt-[4px] truncate text-[12px] opacity-75">{places(n.weather)[0]?.name}</span>
      </span>
    </span>
  );
}

const DRAW: Record<SceneId, (p: SceneProps) => React.ReactNode> = { drift: Drift, orbit: Orbit, dots: Dots, waves: Waves, song: Song, buddy: Friend, sky: Sky };
