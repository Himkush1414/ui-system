// The designs with a character of their own: Smiley, Glasses, Ghost, Ninja and
// the newer ones. Plain vectors of ours, 34 x 24 around (17, 12). Everything
// that moves is a short transition between two poses or a few turns of a
// keyframe; no code runs per frame.
import type { CSSProperties, ReactNode } from "react";
import { Brows, Closed, Dizzy, INK, PUPIL, SIDES, ease, type Part } from "./buddyParts";

/** The outline as a style, so that one shape flows into the next. Shapes that
 *  change into each other have the same commands in the same order. */
const shape = (d: string, ms = 260): CSSProperties => ({ d: `path("${d}")`, transition: `d ${ms}ms var(--ease-spring), opacity 160ms ease` }) as CSSProperties;
const n = (v: number) => +v.toFixed(2);

/** A mouth: `w` half its width, `up` and `low` how far its lips bow (the same:
 *  a line), `tilt` one corner higher. */
function mouth(y: number, w: number, up: number, low: number, tilt = 0, x = 17): string {
  const [a, b] = [y + tilt, y - tilt];
  return `M${n(x - w)} ${n(a)}C${n(x - w * 0.5)} ${n(a + up)} ${n(x + w * 0.5)} ${n(b + up)} ${n(x + w)} ${n(b)}C${n(x + w * 0.55)} ${n(b + low)} ${n(x - w * 0.55)} ${n(a + low)} ${n(x - w)} ${n(a)}Z`;
}

// ---------------------------------------------------------------- Smiley

type Mouth = [w: number, up: number, low: number, tilt: number];
type Look = { mouth: Mouth; /** How high and how tilted each brow is. */ brow: [number, number, number, number]; cheeks: number; eyes?: number; tongue?: boolean; teeth?: boolean; wink?: boolean; bliss?: boolean };
const LOOKS = {
  calm: { mouth: [3.5, 1.7, 2.1, 0], brow: [0, 0, 0, 0], cheeks: 0.4 },
  grin: { mouth: [4.7, 0.9, 5.4, 0], brow: [-0.7, -0.7, -5, 5], cheeks: 0.75, teeth: true },
  laugh: { mouth: [4.9, 0.3, 7.2, 0], brow: [-1.2, -1.2, -8, 8], cheeks: 0.9, teeth: true, tongue: true, bliss: true },
  smirk: { mouth: [3.4, 1.2, 1.7, 1], brow: [0.5, -1.8, 6, 8], cheeks: 0.5 },
  wink: { mouth: [4, 0.8, 4.2, 0.6], brow: [-1, 0.7, -6, -6], cheeks: 0.75, tongue: true, wink: true },
  oh: { mouth: [1.8, -2, 2.6, 0], brow: [-2.2, -2.2, -8, 8], cheeks: 0.35, eyes: 1.16 },
  sing: { mouth: [2.5, -1.7, 3.9, 0], brow: [-1.4, -1.4, 7, -7], cheeks: 0.7, tongue: true, bliss: true },
  bliss: { mouth: [3.1, 1.9, 2.7, 0], brow: [-0.8, -0.8, 6, -6], cheeks: 0.8 },
  sleepy: { mouth: [1.7, 0.5, 1.2, 0], brow: [1, 1, 10, -10], cheeks: 0.3 },
} satisfies Record<string, Look>;

/** Warm and full of feeling: brows, cheeks, a mouth that says it all. */
export function Smiley({ lx, ly, lid, shut, mood, act, listen, id, own }: Part) {
  const now: Look =
    LOOKS[mood === "surprised" ? "oh" : listen === "notes" ? "sing" : shut ? "bliss" : act === "special" ? "laugh" : act === "up" ? "smirk" : act === "wave" ? "grin" : act === "wave2" ? "wink" : mood === "sleepy" ? "sleepy" : mood === "happy" || listen ? "grin" : "calm"];
  const brown = "#54260a";
  const [w, up, low, tilt] = now.mouth;
  const lips = mouth(16.1, w, up, low, tilt);
  return (
    <>
      <defs>
        <radialGradient id={`smile${id}`} cx="0.36" cy="0.22" r="0.92">
          <stop offset="0" stopColor={own ? "#fff3b0" : "currentColor"} />
          <stop offset="0.42" stopColor={own ? "#ffd544" : "currentColor"} />
          <stop offset="1" stopColor={own ? "#ff9320" : "currentColor"} />
        </radialGradient>
        <clipPath id={`lips${id}`}><path d={lips} style={shape(lips)} /></clipPath>
      </defs>
      {/* A soft round head with a curl on top. */}
      <path d="M13.6 2.6C12.8.4 14.2-1.8 16.9-2.2 19.6-2.6 21.8-1.2 21.5.8 20.5-.3 18.9-.2 18.9 1 19 1.7 19.6 2.1 20.3 2.6z" fill={`url(#smile${id})`} />
      <path d="M15.4 1.3C15.5-.1 16.6-1 18.3-1.1" fill="none" stroke="#fff" strokeOpacity={0.6} strokeWidth={0.6} strokeLinecap="round" />
      <path d="M17 1.5C24.3 1.5 28 5.2 28 12.1S24.2 22.6 17 22.6 6 19 6 12.1 9.7 1.5 17 1.5z" fill={`url(#smile${id})`} />
      <path d="M9 7.2C9.9 4.8 12 3.4 14.7 3.1" fill="none" stroke="#fff" strokeOpacity={0.6} strokeWidth={1.3} strokeLinecap="round" />
      <g style={ease(240, { transform: `translate(${lx * 1.7}px, ${ly * 1.2}px)` })}>
        {SIDES.map((s) => {
          const [rise, tip] = [now.brow[s < 0 ? 0 : 1], now.brow[s < 0 ? 2 : 3]];
          const arc = !!now.bliss || (!!now.wink && s > 0);
          const x = 17 + s * 4.3;
          return (
            <g key={s}>
              <ellipse cx={17 + s * 7.6} cy={14.9} rx={2} ry={1.35} fill="#ff5f57" style={{ opacity: now.cheeks, transition: "opacity 260ms ease" }} />
              <g style={ease(lid < 0.2 ? 70 : 170, { transform: `scale(${now.eyes ?? 1}, ${lid * (now.eyes ?? 1)})`, opacity: arc || shut ? 0 : 1 })}>
                <ellipse cx={x} cy={10.2} rx={2.75} ry={3.1} fill="#fff" />
                <g style={ease(180, { transform: `translate(${lx * 1.1}px, ${ly * 1.2}px)` })}>
                  <circle cx={x} cy={10.4} r={1.75} fill={brown} />
                  <circle cx={x + 0.6} cy={9.7} r={0.62} fill="#fff" />
                  <circle cx={x - 0.5} cy={11.1} r={0.3} fill="#fff" fillOpacity={0.7} />
                </g>
              </g>
              <path d={`M${x - 2.2} 11.2q2.2-3 4.4 0`} fill="none" stroke={brown} strokeWidth={1.4} strokeLinecap="round" style={{ opacity: arc ? 1 : 0, transition: "opacity 140ms ease" }} />
              <Closed x={x} y={10.2} w={2.2} shown={shut && !arc} color={brown} />
              <path d={`M${x - 2.1} 5.9q2.1-1.5 4.2 0`} fill="none" stroke={brown} strokeWidth={1.35} strokeLinecap="round" style={ease(240, { transform: `translateY(${rise}px) rotate(${tip}deg)` })} />
            </g>
          );
        })}
        <g style={{ animation: listen === "notes" ? "uis-buddy-sing 520ms ease-in-out infinite alternate" : undefined, transformBox: "fill-box", transformOrigin: "50% 0%" }}>
          <path d={lips} style={shape(lips)} fill={brown} stroke={brown} strokeWidth={1.35} strokeLinejoin="round" />
          <g clipPath={`url(#lips${id})`}>
            <rect x={11} y={15.6} width={12} height={2} fill="#fff" style={{ opacity: now.teeth ? 1 : 0, transition: "opacity 120ms ease" }} />
            <ellipse cx={17.4} cy={21} rx={2.7} ry={1.9} fill="#ff6a7c" style={{ opacity: now.tongue ? 1 : 0, transition: "opacity 120ms ease" }} />
          </g>
        </g>
      </g>
    </>
  );
}

// ---------------------------------------------------------------- Glasses

/** Clever: thick tortoise frames with real lenses. It pushes them up, reads,
 *  looks over the top, and with a song they turn into shades. */
export function Glasses({ lx, ly, lid, shut, mood, act, listen, id }: Part) {
  const [reads, over] = [act === "up", act === "wave2"];
  const shades = !!listen || shut;
  const rim = (s: number) => `M${17 + s * 1.9} 9.3C${17 + s * 2} 7 ${17 + s * 3.6} 6.2 ${17 + s * 6.6} 6.2 ${17 + s * 10} 6.2 ${17 + s * 11.7} 7.1 ${17 + s * 11.6} 9.7 ${17 + s * 11.5} 14 ${17 + s * 9.6} 16.5 ${17 + s * 6.6} 16.5 ${17 + s * 3.5} 16.5 ${17 + s * 1.9} 13.8 ${17 + s * 1.9} 9.3Z`;
  const smile = mouth(20.7, mood === "surprised" ? 1.2 : 2.6, mood === "surprised" ? -1 : 0.9, mood === "surprised" ? 1.2 : shades || mood === "happy" ? 2.3 : 1.2, shades ? 0.5 : 0);
  return (
    <>
      <defs>
        <linearGradient id={`rim${id}`} x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#ffd9a0" />
          <stop offset="0.3" stopColor="#d98a3d" />
          <stop offset="0.55" stopColor="#8a4a1c" />
          <stop offset="0.75" stopColor="#d58a42" />
          <stop offset="1" stopColor="#7a3d16" />
        </linearGradient>
        <linearGradient id={`lens${id}`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#9fd8ff" stopOpacity={0.42} />
          <stop offset="1" stopColor="#7fb4ff" stopOpacity={0.08} />
        </linearGradient>
        <linearGradient id={`sun${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#10131f" />
          <stop offset="0.65" stopColor="#262b45" />
          <stop offset="1" style={{ stopColor: "color-mix(in srgb, var(--n-accent) 72%, #262b45)" }} />
        </linearGradient>
        {SIDES.map((s) => <clipPath key={s} id={`l${s}${id}`}><path d={rim(s)} /></clipPath>)}
      </defs>
      {SIDES.map((s) => {
        const x = 17 + s * 6.5;
        return (
          <g key={s} clipPath={over ? undefined : `url(#l${s}${id})`}>
            <g style={ease(lid < 0.2 ? 70 : 170, { transform: `scale(${mood === "surprised" ? 1.1 : 1}, ${lid})`, opacity: shut ? 0 : 1 })}>
              <ellipse cx={x} cy={11.5} rx={3.5} ry={4} fill="currentColor" />
              <g style={{ ...ease(200, { transform: `translate(${lx * 1.5}px, ${over ? -1.4 : ly * 1.4}px)` }), animation: reads ? "uis-buddy-read 480ms ease-in-out 4 alternate" : undefined }}>
                <circle cx={x - s * 0.3} cy={11.7} r={2.25} fill="#2f9c95" />
                <circle cx={x - s * 0.3} cy={11.7} r={1.3} fill={INK} />
                <circle cx={x - s * 0.3 + 0.8} cy={10.8} r={0.65} fill="#fff" />
              </g>
            </g>
            <Closed x={x} y={11.5} w={2.9} shown={shut} color="currentColor" />
          </g>
        );
      })}
      <g style={ease(280, { transform: over ? "translateY(3px)" : act === "special" ? "translateY(-1.3px)" : mood === "sleepy" ? "translateY(.8px)" : undefined })}>
        {SIDES.map((s) => (
          <g key={s}>
            <path d={rim(s)} fill={`url(#lens${id})`} />
            <path d={rim(s)} fill={`url(#sun${id})`} style={{ opacity: shades ? 0.96 : 0, transition: "opacity 420ms ease" }} />
            <g clipPath={`url(#l${s}${id})`}>
              {/* The light of the window, that runs across now and then. */}
              <path d={`M${17 + s * 6.5 - 5.6} 17.5l6.8-12.5h2.3l-6.8 12.5zM${17 + s * 6.5 - 2} 17.5l6.8-12.5h.9l-6.8 12.5z`} fill="#fff" opacity={shades ? 0.2 : 0.36} style={{ animation: act === "special" || shades ? "uis-buddy-glint 1000ms ease-in-out 200ms both" : undefined }} />
              {/* A page, line by line. */}
              <g style={{ opacity: reads ? 0.55 : 0, transition: "opacity 200ms ease" }} stroke="#cfeaff" strokeWidth={0.55} strokeLinecap="round">
                <path d={`M${17 + s * 6.5 - 2.6} 14.1h4.6M${17 + s * 6.5 - 2.6} 15.2h3`} />
              </g>
            </g>
            <path d={rim(s)} fill="none" stroke={`url(#rim${id})`} strokeWidth={1.75} />
            <path d={`M${17 + s * 3.2} 7.2C${17 + s * 5} 6.3 ${17 + s * 8.5} 6.2 ${17 + s * 10.3} 7`} fill="none" stroke="#fff1d6" strokeOpacity={0.75} strokeWidth={0.45} strokeLinecap="round" />
            <path d={`M${17 + s * 11.7} 8.4l${s * 2}-.8`} stroke="#b8702f" strokeWidth={1.5} strokeLinecap="round" />
            <circle cx={17 + s * 10.9} cy={8.3} r={0.38} fill="#ffe9c0" />
          </g>
        ))}
        <path d="M15.2 9.3q1.8-1.7 3.6 0" fill="none" stroke="#a8632a" strokeWidth={1.65} strokeLinecap="round" />
      </g>
      <Brows mood={mood} ly={over ? -1.5 : act === "special" ? -1 : ly} y={shades ? 3.3 : 3.9} />
      <path d={smile} style={shape(smile)} fill="currentColor" stroke="currentColor" strokeWidth={1} strokeLinejoin="round" />
    </>
  );
}

// ---------------------------------------------------------------- Ghost

const sheet = (a: number, b: number) =>
  `M7.2 11.2C7.2 4.7 11.4.7 17 .7S26.8 4.7 26.8 11.2C26.8 14.8 27.2 17.4 28 ${19.6 + a}C27.2 ${21.9 + a} 25.3 ${21.9 + b} 24 ${20.3 + b}C22.7 ${22.7 + b} 20.7 ${22.7 + a} 19.5 ${20.8 + a}C18.1 ${23.3 + a} 15.9 ${23.3 + b} 14.5 ${20.8 + b}C13.3 ${22.7 + b} 11.3 ${22.7 + a} 10 ${20.3 + a}C8.7 ${21.9 + a} 6.8 ${21.9 + b} 6 ${19.6 + b}C6.8 17.4 7.2 14.8 7.2 11.2Z`;
/** Floats, its hem waves, wisps stay behind; blinks like a candle, and boo. */
export function Ghost({ lx, ly, lid, shut, mood, act, listen, id, own }: Part) {
  const boo = act === "special" || mood === "surprised";
  const flows = !!act || !!listen;
  const run = (name: string, ms: number, more = "infinite alternate") => (flows ? `${name} ${ms}ms ease-in-out ${more}` : undefined);
  const lips = boo ? mouth(14.6, 2, -2.4, 4.6) : mood === "happy" || listen ? mouth(14.3, 2.1, 0.5, 3) : mouth(14.5, 1, -0.9, 1.3);
  return (
    <>
      <defs>
        <linearGradient id={`veil${id}`} x1="0.2" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor={own ? "#ffffff" : "currentColor"} />
          <stop offset="0.5" stopColor={own ? "#e4e6ff" : "currentColor"} />
          <stop offset="1" stopColor={own ? "#9d9bff" : "currentColor"} stopOpacity={0.5} />
        </linearGradient>
        <radialGradient id={`halo${id}`}>
          <stop offset="0.45" stopColor={own ? "#a7a4ff" : "currentColor"} stopOpacity={0.5} />
          <stop offset="1" stopColor={own ? "#8f8cff" : "currentColor"} stopOpacity={0} />
        </radialGradient>
      </defs>
      <ellipse cx={17} cy={12.5} rx={16} ry={14} fill={`url(#halo${id})`} style={{ opacity: boo ? 1 : 0.62, transition: "opacity 300ms ease" }} />
      {/* What stays behind in the air. */}
      {[[8.5, 22.4, 0], [25.8, 21.8, 380], [17.2, 23.8, 760]].map(([x, y, wait]) => (
        <path key={wait} d={`M${x} ${y - 1.3}c1 .9 1 2-.1 2.7-1-.8-1-1.8.1-2.7z`} fill={own ? "#b9b6ff" : "currentColor"} style={{ opacity: 0.35, animation: flows ? `uis-buddy-wisp 1500ms ease-out ${wait}ms infinite` : undefined }} />
      ))}
      <g style={{ animation: run("uis-buddy-hover", 1100) }}>
        <g style={ease(320, { transformOrigin: "50% 100%", transform: boo ? "scale(1.08, 1.1)" : act === "up" ? "translateY(-1.5px) rotate(-6deg)" : undefined })}>
          <g data-swing style={{ transformBox: "fill-box", transformOrigin: "50% 10%" }}>
            <path d={sheet(0, 0.9)} fill={`url(#veil${id})`} style={{ animation: run("uis-buddy-hem", 620), ["--hem-a" as string]: `path("${sheet(0, 0.9)}")`, ["--hem-b" as string]: `path("${sheet(1.5, -0.7)}")` }} />
            <path d="M9.7 9.7C10.2 6 12.3 3.5 15.4 2.9" fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={1.05} strokeLinecap="round" />
          </g>
          <g style={ease(240, { transform: `translate(${lx * 2.3}px, ${ly * 1.8}px)` })}>
            {SIDES.map((s) => {
              const x = 17 + s * 3.9;
              return (
                <g key={s}>
                  <g style={ease(lid < 0.2 ? 140 : 260, { transform: `scale(${boo ? 1.25 : 1}, ${lid * (boo ? 1.25 : 1)})`, opacity: shut ? 0 : 1, transitionDelay: s > 0 && lid < 0.2 ? "70ms" : undefined })}>
                    <ellipse cx={x} cy={9.5} rx={2} ry={2.85} fill={own ? "#231d4f" : PUPIL} />
                    <ellipse cx={x} cy={10.7} rx={1.15} ry={1.2} fill="#8d7dff" fillOpacity={0.75} />
                    <circle cx={x + 0.6} cy={8.3} r={0.72} fill="#fff" />
                  </g>
                  {/* A small glow is left while it blinks. */}
                  <circle cx={x} cy={9.7} r={0.7} fill="#8d7dff" style={{ opacity: lid < 0.2 && !shut ? 1 : 0, transition: "opacity 120ms ease" }} />
                  <Closed x={x} y={9.5} w={2.2} shown={shut} color={own ? "#231d4f" : PUPIL} />
                  <ellipse cx={17 + s * 6.9} cy={13} rx={1.55} ry={0.95} fill="#ff8fc0" opacity={0.6} />
                </g>
              );
            })}
            <path d={lips} style={shape(lips)} fill={own ? "#231d4f" : PUPIL} />
          </g>
        </g>
      </g>
    </>
  );
}

// ---------------------------------------------------------------- Ninja

const tail = (a: number, b: number) => `M27.2 5.2C29.2 ${3.2 + a} 31 ${6.4 - a} 33.6 ${3.6 + b}L33.9 ${6.3 + b}C31.6 ${8.8 - a} 29.4 ${5.9 + a} 27.3 7.3Z`;
const tail2 = (a: number, b: number) => `M27.2 6.4C29 ${7 + a} 29.8 ${9.6 - a} 32.5 ${9.9 + b}L31.2 ${12.1 + b}C28.7 ${11.9 - a} 28.2 ${9 + a} 26.7 8.3Z`;
/** Sharp eyes under a red band whose ends fly in the wind. */
export function Ninja({ lx, ly, lid, shut, mood, act, listen, id }: Part) {
  const [darts, star] = [act === "up", act === "special"];
  const narrow = darts || star || !!listen;
  const flies = !!act || !!listen;
  const fly = (p: (a: number, b: number) => string, ms: number): CSSProperties => ({ ["--hem-a" as string]: `path("${p(0, 0)}")`, ["--hem-b" as string]: `path("${p(1.8, -1.7)}")`, animation: flies ? `uis-buddy-hem ${ms}ms ease-in-out infinite alternate` : undefined });
  return (
    <>
      <defs>
        <linearGradient id={`red${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff7566" />
          <stop offset="0.55" stopColor="#e0333c" />
          <stop offset="1" stopColor="#a81527" />
        </linearGradient>
        <linearGradient id={`steel${id}`} x1="0" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#cfd6e4" />
          <stop offset="1" stopColor="#8b95aa" />
        </linearGradient>
      </defs>
      <g data-swing style={{ transformOrigin: "27.5px 6px" }}>
        <path d={tail2(0, 0)} fill="#b51d2c" style={fly(tail2, 340)} />
        <path d={tail(0, 0)} fill={`url(#red${id})`} style={fly(tail, 260)} />
      </g>
      <path d="M6.2 4.4Q17 1 27.8 4.4q.8.2.8 1v2.1q0 1-1 .8Q17 5.4 6.4 8.3q-1 .2-1-.8V5.4q0-.8.8-1z" fill={`url(#red${id})`} />
      <path d="M6.6 5.6Q11 4.3 13 4.1M21 4.1q3 .3 6.4 1.4" fill="none" stroke="#ffb3a8" strokeOpacity={0.7} strokeWidth={0.45} strokeLinecap="round" />
      <circle cx={27.3} cy={6.2} r={1.35} fill="#c3202f" stroke="#ff8a7c" strokeWidth={0.35} />
      <rect x={12.9} y={2.3} width={8.2} height={4.7} rx={1.1} fill={`url(#steel${id})`} stroke="#6d778d" strokeWidth={0.4} />
      <path d="M17 3.2l.5 1 1.1.2-.8.7.2 1.1-1-.5-1 .5.2-1.1-.8-.7 1.1-.2z" fill="#5d6780" />
      <path d="M14 3.2h1.3" stroke="#fff" strokeWidth={0.5} strokeLinecap="round" />
      {SIDES.map((s) => (
        <g key={s}>
          <g style={ease(lid < 0.2 ? 60 : 150, { transform: `scaleY(${narrow ? 0.56 * Math.min(1, lid * 1.5) : mood === "surprised" ? 1.15 : lid})`, opacity: shut ? 0 : 1 })}>
            <path d={`M${17 + s * 1.9} 13.3Q${17 + s * 5.5} 9.2 ${17 + s * 11} 9.3Q${17 + s * 11.5} 17 ${17 + s * 6.5} 17.3Q${17 + s * 2.7} 17.2 ${17 + s * 1.9} 13.3z`} fill="currentColor" />
            <g style={{ ...ease(110, { transform: `translate(${lx * 2.2}px, ${ly * 1.2}px)` }), animation: darts ? "uis-buddy-dart 1100ms steps(1) both" : undefined }}>
              <circle cx={17 + s * 6.3} cy={13.4} r={mood === "happy" ? 2.6 : 2.15} fill={PUPIL} />
              <circle cx={17 + s * 6.3} cy={13.4} r={1.1} fill="#c3202f" fillOpacity={narrow ? 0.9 : 0} style={{ transition: "fill-opacity 200ms ease" }} />
              <circle cx={17 + s * 6.3 + 0.7} cy={12.5} r={0.65} fill="currentColor" />
            </g>
          </g>
          {/* The brow comes down when it squints. */}
          <path d={`M${17 + s * 2.5} 11.5L${17 + s * 10.6} 8.7`} stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" style={ease(180, { transform: narrow ? "translateY(1.3px)" : mood === "surprised" ? "translateY(-.8px)" : undefined, opacity: narrow ? 1 : 0 })} />
          <Closed x={17 + s * 6.3} y={13.2} w={3.4} shown={shut} color="currentColor" />
        </g>
      ))}
      <g transform="translate(17 19.8)" style={{ opacity: star ? 1 : 0, transition: "opacity 160ms ease" }}>
        <path d="M0-3.8L1-1 3.8 0 1 1 0 3.8-1 1-3.8 0-1-1z" fill={`url(#steel${id})`} stroke="#6d778d" strokeWidth={0.3} style={{ animation: star ? "uis-turn 380ms linear 4" : undefined }} />
        <circle r={0.7} fill="#5d6780" />
      </g>
    </>
  );
}

// ---------------------------------------------------------------- the newer ones

/** A small dragon: horns, ember eyes with slits, and a puff of fire. */
export function Dragon({ lx, ly, lid, shut, mood, act, listen, id, own }: Part) {
  const fire = act === "special";
  const slit = mood === "surprised" ? 1.9 : mood === "happy" ? 1.5 : 0.75;
  const lips = fire ? mouth(18.7, 2.3, -0.6, 3) : mood === "surprised" ? mouth(18.6, 1.3, -1, 1.9) : mouth(18.5, 3.7, 1.3, 1.7);
  return (
    <>
      <defs>
        <linearGradient id={`scale${id}`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor={own ? "#6df2c0" : "currentColor"} />
          <stop offset="0.55" stopColor={own ? "#1fb489" : "currentColor"} />
          <stop offset="1" stopColor={own ? "#0c6f63" : "currentColor"} />
        </linearGradient>
        <radialGradient id={`ember${id}`} cx="0.5" cy="0.65" r="0.7">
          <stop offset="0" stopColor="#fff3a1" />
          <stop offset="0.55" stopColor="#ffb52e" />
          <stop offset="1" stopColor="#f2541b" />
        </radialGradient>
      </defs>
      {SIDES.map((s) => (
        <g key={s} transform={`translate(17 0) scale(${s} 1)`}>
          {/* Fins that spread when it is awake, and a horn. */}
          <g style={ease(260, { transformOrigin: "0% 60%", transform: `rotate(${mood === "surprised" || fire ? -14 : mood === "sleepy" ? 12 : listen ? -6 : 0}deg)` })}>
            <path d="M9.7 8.2L15.8 5.6 14 9.2 16.3 11.4 13 12.4 13.6 15 9.7 14.2z" fill={own ? "#ff8a4c" : "currentColor"} stroke={own ? "#c9501c" : PUPIL} strokeWidth={0.4} strokeLinejoin="round" />
          </g>
          <path d="M4.3 5C4.9 2 6.6.2 9.6-1.3 9.5 1.7 9.3 3.8 7.7 6.4z" fill="#fff0d2" stroke="#d8b98a" strokeWidth={0.35} strokeLinejoin="round" />
          <path d="M6 3.5l2 .8M6.9 1.9l1.9.7" stroke="#d8b98a" strokeWidth={0.35} strokeLinecap="round" />
        </g>
      ))}
      <path d="M17 3.4C23.3 3.4 27.3 6.7 27.3 12.4 27.3 16.5 25.2 18.6 22.7 19.7 21.2 22 19.2 22.9 17 22.9S12.8 22 11.3 19.7C8.8 18.6 6.7 16.5 6.7 12.4 6.7 6.7 10.7 3.4 17 3.4z" fill={`url(#scale${id})`} />
      <path d="M17 1.5l1.7 2.7L17 7.3l-1.7-3.1zM17 6.7l1.1 1.7L17 10.2l-1.1-1.8z" fill={own ? "#ff8a4c" : PUPIL} fillOpacity={own ? 1 : 0.3} />
      {SIDES.map((s) => (
        <g key={s}>
          <g style={ease(lid < 0.2 ? 70 : 180, { transform: `scaleY(${lid}) rotate(${s * 8}deg)`, opacity: shut ? 0 : 1 })}>
            <ellipse cx={17 + s * 4.9} cy={11.8} rx={3.4} ry={3.2} fill={INK} />
            <ellipse cx={17 + s * 4.9} cy={11.8} rx={2.85} ry={2.7} fill={`url(#ember${id})`} />
            <g style={ease(180, { transform: `translate(${lx * 1.2}px, ${ly * 0.7}px)` })}>
              <ellipse cx={17 + s * 4.9} cy={11.8} rx={slit} ry={2.4} fill={INK} style={{ transition: "rx 220ms ease" }} />
              <circle cx={17 + s * 4.9 + 0.9} cy={10.7} r={0.65} fill="#fff" />
            </g>
          </g>
          <Closed x={17 + s * 4.9} y={11.8} w={2.7} shown={shut} color={INK} />
          <path d={`M${17 + s * 2} 9.7L${17 + s * 7.7} 7.7`} stroke={own ? "#0c6f63" : PUPIL} strokeWidth={1.3} strokeLinecap="round" style={ease(200, { transform: fire ? "translateY(1px)" : mood === "surprised" ? "translateY(-1.5px)" : undefined })} />
          <ellipse cx={17 + s * 1.4} cy={16.2} rx={0.6} ry={0.45} fill={INK} fillOpacity={0.7} />
          <circle cx={17 + s * 7.9} cy={15.8} r={0.55} fill="#fff" fillOpacity={0.35} />
        </g>
      ))}
      <path d={lips} style={shape(lips)} fill={INK} stroke={INK} strokeWidth={0.7} strokeLinejoin="round" />
      <path d="M14.4 19.1l.7 1.5.8-1.3z" fill="#fff" />
      <g style={{ opacity: fire ? 1 : 0, transition: "opacity 120ms ease" }}>
        <path d="M17 19.6C20.5 20.5 21.5 23 20.3 26 19.7 24.9 19 24.6 18.5 25.5 18.3 27 17.6 28 17 28.6 16.4 28 15.7 27 15.5 25.5 15 24.6 14.3 24.9 13.7 26 12.5 23 13.5 20.5 17 19.6z" fill="#ff7a1f" style={{ transformBox: "fill-box", transformOrigin: "50% 0%", animation: fire ? "uis-buddy-fire 150ms ease-in-out infinite alternate" : undefined }} />
        <path d="M17 20.3C18.9 21.3 19.3 23 18 25.2 17.6 24.6 17.2 24.9 17 25.9 16.8 24.9 16.4 24.6 16 25.2 14.7 23 15.1 21.3 17 20.3z" fill="#ffe07a" />
      </g>
    </>
  );
}

/** One curved visor; its eyes are light. With a song it shows the sound. */
export function Visor({ lx, ly, lid, shut, mood, act, listen, id, grid }: Part) {
  const bars = listen === "notes" || listen === "shut" || listen === "both";
  const wide = mood === "surprised" ? 1.25 : 1;
  return (
    <>
      <defs>
        <linearGradient id={`shell${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#c9d2e6" />
          <stop offset="1" stopColor="#6f7b98" />
        </linearGradient>
        <linearGradient id={`glass${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#262c46" />
          <stop offset="0.5" stopColor="#0b0d18" />
          <stop offset="1" stopColor="#1a1f38" />
        </linearGradient>
        <radialGradient id={`led${id}`}>
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.35" style={{ stopColor: "color-mix(in srgb, var(--n-accent) 60%, #fff)" }} />
          <stop offset="1" style={{ stopColor: "var(--n-accent)" }} />
        </radialGradient>
        <radialGradient id={`ledglow${id}`}>
          <stop offset="0" style={{ stopColor: "var(--n-accent)" }} stopOpacity={0.75} />
          <stop offset="1" style={{ stopColor: "var(--n-accent)" }} stopOpacity={0} />
        </radialGradient>
        <clipPath id={`pane${id}`}><path d="M5.4 8.3C9 6.6 13 6 17 6S25 6.6 28.6 8.3C29.7 12 28.9 15.3 26.5 16.9 23.6 18 20.5 18.3 17 18.3S10.4 18 7.5 16.9C5.1 15.3 4.3 12 5.4 8.3z" /></clipPath>
      </defs>
      <path d="M4.1 7.4C8.2 5.2 12.6 4.4 17 4.4S25.8 5.2 29.9 7.4C31.5 12 30.3 16.5 27.2 18.4 24 19.6 20.7 19.9 17 19.9S10 19.6 6.8 18.4C3.7 16.5 2.5 12 4.1 7.4z" fill={`url(#shell${id})`} />
      <path d="M5.4 8.3C9 6.6 13 6 17 6S25 6.6 28.6 8.3C29.7 12 28.9 15.3 26.5 16.9 23.6 18 20.5 18.3 17 18.3S10.4 18 7.5 16.9C5.1 15.3 4.3 12 5.4 8.3z" fill={`url(#glass${id})`} />
      <g clipPath={`url(#pane${id})`}>
        <g style={{ opacity: bars ? 0 : 1, transition: "opacity 200ms ease" }}>
          <g style={{ ...ease(220, { transform: `translate(${lx * 2.8}px, ${ly * 1.6}px)` }), animation: act === "up" ? "uis-buddy-scan 1300ms ease-in-out both" : undefined }}>
            {SIDES.map((s) => (
              <g key={s}>
                <ellipse cx={17 + s * 4.6} cy={12.1} rx={4.2} ry={4.8} fill={`url(#ledglow${id})`} />
                <rect x={grid.side(s, 4.6, grid.len(3.5, 2))} y={grid.y(9)} width={grid.len(3.5, 2)} height={grid.len(6.2, 2)} rx={grid.len(3.5, 2) / 2} fill={`url(#led${id})`} style={ease(lid < 0.2 ? 80 : 180, { transform: `scale(${wide}, ${shut ? 0.08 : mood === "happy" || act === "special" ? 0.42 : lid})` })} />
              </g>
            ))}
          </g>
        </g>
        <g style={{ opacity: bars ? 1 : 0, transition: "opacity 200ms ease" }}>
          {[0.45, 0.8, 1, 0.7, 0.95, 0.75, 0.4].map((h, i) => <rect key={i} x={9 + i * 2.35} y={12.1 - h * 4.4} width={1.45} height={h * 8.8} rx={0.72} fill={`url(#led${id})`} style={{ transformBox: "fill-box", transformOrigin: "center", animation: bars ? `uis-buddy-bar ${360 + ((i * 97) % 220)}ms ease-in-out ${i * 60}ms infinite alternate` : undefined }} />)}
        </g>
        <path d="M6 9.5C10 7.7 15 7 20 7.2L15.5 11.5C12 11.5 8.5 12 5.5 13z" fill="#fff" fillOpacity={0.13} />
      </g>
      <path d="M7 6.8C10.5 5.6 14 5.1 17.5 5.1" fill="none" stroke="#fff" strokeWidth={0.6} strokeLinecap="round" />
    </>
  );
}

/** Someone in a space helmet; stars pass in the glass. */
export function Astro({ lx, ly, lid, shut, mood, act, listen, id }: Part) {
  const smile = mood === "surprised" ? mouth(16.2, 1.2, -1, 1.7) : mood === "happy" || listen || act === "wave" ? mouth(15.7, 2.3, 0.5, 3.1) : mouth(16, 1.9, 0.9, 1.3);
  return (
    <>
      <defs>
        <linearGradient id={`suit${id}`} x1="0.2" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#dbe2f0" />
          <stop offset="1" stopColor="#95a1ba" />
        </linearGradient>
        <radialGradient id={`space${id}`} cx="0.35" cy="0.2" r="1">
          <stop offset="0" stopColor="#3f62d9" />
          <stop offset="0.5" stopColor="#1b2466" />
          <stop offset="1" stopColor="#0a0d2a" />
        </radialGradient>
        <clipPath id={`port${id}`}><path d="M17 4.9C23 4.9 25.9 7.5 25.9 12S23 19.3 17 19.3 8.1 16.5 8.1 12 11 4.9 17 4.9z" /></clipPath>
      </defs>
      <path d="M24.5 3.2L26.9-.2" stroke="#b7c1d6" strokeWidth={0.9} strokeLinecap="round" />
      <circle cx={27.1} cy={-0.5} r={1.2} fill="#ff5b5b" style={{ animation: act ? "uis-buddy-blinklight 420ms ease-in-out 4 alternate" : undefined }} />
      {SIDES.map((s) => <rect key={s} x={17 + s * 11.3 - 1.5} y={8.6} width={3} height={6.8} rx={1.3} fill="#f2894b" stroke="#b8561f" strokeWidth={0.35} />)}
      <circle cx={17} cy={12} r={11.3} fill={`url(#suit${id})`} />
      <path d="M17 4C23.7 4 26.9 6.9 26.9 12S23.7 20.2 17 20.2 7.1 17.1 7.1 12 10.3 4 17 4z" fill="#7a86a0" />
      <path d="M17 4.9C23 4.9 25.9 7.5 25.9 12S23 19.3 17 19.3 8.1 16.5 8.1 12 11 4.9 17 4.9z" fill={`url(#space${id})`} />
      <g clipPath={`url(#port${id})`}>
        <g fill="#fff" style={{ animation: act === "up" || act === "special" ? "uis-buddy-pass 1400ms ease-in-out both" : undefined }}>
          {[[10.5, 8, 0.35], [23.7, 9, 0.45], [21, 6.4, 0.3], [11, 15.8, 0.4], [24, 15.5, 0.3], [17.4, 6.2, 0.35], [30, 8, 0.4], [34, 13, 0.35], [38, 7, 0.45]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fillOpacity={0.85} />)}
        </g>
        <g style={ease(240, { transform: `translate(${lx * 2}px, ${ly * 1.3}px)` })}>
          {SIDES.map((s) => (
            <g key={s}>
              <g style={ease(lid < 0.2 ? 70 : 170, { transform: `scale(${mood === "surprised" ? 1.18 : 1}, ${lid})`, opacity: shut ? 0 : 1 })}>
                <ellipse cx={17 + s * 3.9} cy={11.2} rx={2} ry={2.9} fill="#fff" />
                <circle cx={17 + s * 3.9 + 0.4 + lx * 0.5} cy={11.7 + ly * 0.5} r={1.15} fill="#1b2466" />
              </g>
              <Closed x={17 + s * 3.9} y={11.2} w={2.2} shown={shut} color="#fff" />
              <ellipse cx={17 + s * 6.6} cy={14.7} rx={1.3} ry={0.8} fill="#ff8fab" opacity={0.7} />
            </g>
          ))}
          <path d={smile} style={shape(smile)} fill="#fff" stroke="#fff" strokeWidth={0.6} strokeLinejoin="round" />
        </g>
        <path d="M9.2 11C9.6 7.7 12 6 15.5 5.7 12.5 7.2 11 9 10.6 12.3z" fill="#fff" fillOpacity={0.55} />
        <path d="M23.8 16.2q-1.3 1.7-3.3 2.2" fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={0.7} strokeLinecap="round" />
      </g>
    </>
  );
}

/** From somewhere else: great dark eyes, and two feelers that listen. */
export function Alien({ lx, ly, lid, shut, mood, act, listen, id, own }: Part) {
  const glow = act === "special" || !!listen;
  const smile = mood === "surprised" ? mouth(19, 0.9, -0.9, 1.3) : mouth(19, 1.9, 0.8, mood === "happy" || listen ? 2 : 1.1);
  return (
    <>
      <defs>
        <radialGradient id={`skin${id}`} cx="0.4" cy="0.2" r="0.95">
          <stop offset="0" stopColor={own ? "#e6ffb0" : "currentColor"} />
          <stop offset="0.5" stopColor={own ? "#9be64a" : "currentColor"} />
          <stop offset="1" stopColor={own ? "#3f9d2f" : "currentColor"} />
        </radialGradient>
        <linearGradient id={`deep${id}`} x1="0.2" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#3a2a6e" />
          <stop offset="0.6" stopColor="#120c28" />
          <stop offset="1" stopColor="#4a2f9e" />
        </linearGradient>
      </defs>
      {SIDES.map((s) => (
        <g key={s} style={ease(300, { transformBox: "view-box", transformOrigin: `${17 + s * 4}px 4px`, transform: `rotate(${s * (mood === "sleepy" ? 26 : act === "up" ? -14 : listen === (s < 0 ? "left" : "right") ? 16 : 0)}deg)` })}>
          <g data-swing style={{ transformOrigin: `${17 + s * 4}px 4px` }}>
            <path d={`M${17 + s * 4} 4.5C${17 + s * 4.5} 2 ${17 + s * 6} .5 ${17 + s * 7.4} .1`} fill="none" stroke={own ? "#6cbf3a" : "currentColor"} strokeWidth={1.1} strokeLinecap="round" />
            <circle cx={17 + s * 8} cy={-0.3} r={3} fill="#ffe14d" style={{ opacity: glow ? 0.45 : 0, transition: "opacity 220ms ease" }} />
            <circle cx={17 + s * 8} cy={-0.3} r={1.5} fill="#ffe14d" stroke="#d9a400" strokeWidth={0.3} />
          </g>
        </g>
      ))}
      <path d="M17 2.7C24.5 2.7 28.3 6.3 28.3 11 28.3 16.5 22.5 22.7 17 22.7S5.7 16.5 5.7 11C5.7 6.3 9.5 2.7 17 2.7z" fill={`url(#skin${id})`} />
      <path d="M9 7.9C10 5.9 12 4.8 14.5 4.5" fill="none" stroke="#fff" strokeOpacity={0.7} strokeWidth={1.1} strokeLinecap="round" />
      {SIDES.map((s) => (
        <g key={s}>
          <g style={ease(lid < 0.2 ? 80 : 190, { transform: `rotate(${s * -24}deg) scale(${mood === "surprised" ? 1.1 : 1}, ${lid})`, opacity: shut ? 0 : 1 })}>
            <ellipse cx={17 + s * 5.3} cy={11.9} rx={3.15} ry={4.7} fill={`url(#deep${id})`} />
            <g style={ease(200, { transform: `translate(${lx * 1.1}px, ${ly * 1.3}px)` })}>
              <ellipse cx={17 + s * 5.3 + 0.8} cy={9.6} rx={1} ry={1.35} fill="#fff" />
              <circle cx={17 + s * 5.3 - 0.9} cy={14} r={0.6} fill="#c9b6ff" fillOpacity={0.9} />
            </g>
          </g>
          <Closed x={17 + s * 5.3} y={12} w={3} shown={shut} color={own ? "#1c4a14" : PUPIL} />
        </g>
      ))}
      <path d={smile} style={shape(smile)} fill={own ? "#1c4a14" : PUPIL} stroke={own ? "#1c4a14" : PUPIL} strokeWidth={0.7} strokeLinejoin="round" />
    </>
  );
}

/** Quick and curious: large ears, white cheeks, a tail with a white tip. */
export function Fox({ lx, ly, lid, shut, mood, act, listen, id, own }: Part) {
  const perk = mood === "surprised" || act === "up";
  const sly = act === "special";
  const fur = own ? `url(#fur${id})` : "currentColor";
  return (
    <>
      <defs>
        <linearGradient id={`fur${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb057" />
          <stop offset="0.6" stopColor="#f47b20" />
          <stop offset="1" stopColor="#cf5510" />
        </linearGradient>
      </defs>
      <g data-swing style={{ transformOrigin: "25px 21px" }}>
        <g style={{ transformOrigin: "25px 21px", animation: act ? "uis-buddy-tail 520ms ease-in-out 3 alternate" : undefined }}>
          <path d="M23.5 21.5C28 22.7 33 20 33.3 14.5 33.5 11.5 32.5 9.5 31.3 8.5 31 11.5 28 12.5 26.5 15.5z" fill={fur} />
          <path d="M31.3 8.5C32.5 9.5 33.5 11.5 33.3 14.5L31.7 13.6 30.9 14.8 29.5 12.4C30.6 11.2 31.2 10 31.3 8.5z" fill="#fff6ea" />
        </g>
      </g>
      {SIDES.map((s) => (
        <g key={s} transform={`translate(17 0) scale(${s} 1)`}>
          <g style={ease(180, { transformOrigin: "20% 100%", transform: `rotate(${(mood === "sleepy" ? 20 : perk ? -6 : 0) + (listen === (s < 0 ? "left" : "right") ? 14 : 0)}deg) scaleY(${perk ? 1.12 : 1})` })}>
            <path d="M2.6 7.2L7-.6Q7.9-1.6 8.5-.4L11.3 8.6z" fill={fur} />
            <path d="M6.2.9L7-.6Q7.9-1.6 8.5-.4L9.1 1.5z" fill="#3b2116" />
            <path d="M5 6.7L7.4 2.3 9.4 7.7z" fill="#ffd9c2" />
          </g>
        </g>
      ))}
      <path d="M17 4.5C22 4.5 26.5 6.7 28.3 12.8 26 16 23.3 18 20.2 20.3 18.7 21.9 17.9 22.3 17 22.3S15.3 21.9 13.8 20.3C10.7 18 8 16 5.7 12.8 7.5 6.7 12 4.5 17 4.5z" fill={fur} />
      {SIDES.map((s) => <path key={s} d={`M${17 + s * 11.3} 12.8C${17 + s * 9} 16 ${17 + s * 6.3} 18 ${17 + s * 3.2} 20.3 ${17 + s * 1.7} 21.9 ${17 + s * 0.9} 22.3 17 22.3L17 17C${17 + s * 3} 17 ${17 + s * 6} 13.3 ${17 + s * 11.3} 12.8z`} fill="#fff6ea" />)}
      {SIDES.map((s) => {
        const x = 17 + s * 5.1;
        return (
          <g key={s}>
            <g style={ease(lid < 0.2 ? 70 : 170, { transform: `scaleY(${sly ? 0.45 : lid}) rotate(${s * -12}deg)`, opacity: shut ? 0 : 1 })}>
              <ellipse cx={x} cy={11.7} rx={2.15} ry={2.7} fill="#2a160d" />
              <circle cx={x + 0.6 + lx * 0.7} cy={10.7 + ly * 0.7} r={0.8} fill="#fff" />
              <circle cx={x - 0.6 + lx * 0.4} cy={12.8} r={0.4} fill="#ffb057" />
            </g>
            <Closed x={x} y={11.7} w={2.5} shown={shut} color="#2a160d" />
            <path d={`M${x - 1.8} 7.8q1.8-1 3.6 0`} fill="none" stroke="#fff6ea" strokeOpacity={0.9} strokeWidth={0.9} strokeLinecap="round" style={ease(220, { transform: `translateY(${perk ? -0.9 : sly && s > 0 ? -1.2 : 0}px)` })} />
          </g>
        );
      })}
      <path d="M15.3 17.7Q17 16.5 18.7 17.7 18.3 19.6 17 19.7 15.7 19.6 15.3 17.7z" fill="#2a160d" />
      <ellipse cx={16.5} cy={17.9} rx={0.55} ry={0.28} fill="#fff" fillOpacity={0.8} />
      <path d={mood === "surprised" ? "M16.2 21a.8.7 0 1 0 1.6 0a.8.7 0 1 0-1.6 0" : "M15 20.5q1 .9 2 0q1 .9 2 0"} fill="none" stroke="#2a160d" strokeWidth={0.65} strokeLinecap="round" />
    </>
  );
}

/** Soft and slow; its ears listen and its cheeks glow. */
export function Panda({ lx, ly, lid, shut, mood, act, listen, id }: Part) {
  const smile = mood === "surprised" ? mouth(18.7, 1, -0.9, 1.5) : mouth(18.3, 1.9, 1, mood === "happy" || listen || act === "wave" ? 2.7 : 1.3);
  return (
    <>
      <defs>
        <radialGradient id={`snow${id}`} cx="0.4" cy="0.2" r="0.95">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.7" stopColor="#eceff7" />
          <stop offset="1" stopColor="#b9c1d4" />
        </radialGradient>
      </defs>
      {SIDES.map((s) => (
        <g key={s} style={ease(220, { transform: `translateY(${act === "up" || mood === "surprised" ? -0.9 : 0}px) rotate(${listen === (s < 0 ? "left" : "right") ? s * 10 : 0}deg)` })}>
          <circle cx={17 + s * 8} cy={4.3} r={3.6} fill="#23252f" stroke="#9aa3ba" strokeWidth={0.35} />
          <circle cx={17 + s * 8} cy={4.6} r={1.8} fill="#4b4f61" />
        </g>
      ))}
      <path d="M17 2.7C24.2 2.7 28.2 6.8 28.2 13S23.8 22.7 17 22.7 5.8 19.2 5.8 13 9.8 2.7 17 2.7z" fill={`url(#snow${id})`} />
      {SIDES.map((s) => (
        <g key={s}>
          <ellipse cx={17 + s * 5} cy={11.7} rx={3.3} ry={4.2} fill="#23252f" transform={`rotate(${s * 28} ${17 + s * 5} 11.7)`} />
          <g style={ease(lid < 0.2 ? 80 : 200, { transform: `scale(${mood === "surprised" ? 1.15 : 1}, ${lid})`, opacity: shut ? 0 : 1 })}>
            <circle cx={17 + s * 4.6} cy={11.5} r={2.05} fill="#fff" />
            <g style={ease(200, { transform: `translate(${lx * 0.9}px, ${ly * 0.8}px)` })}>
              <circle cx={17 + s * 4.6} cy={11.6} r={1.35} fill="#3a2418" />
              <circle cx={17 + s * 4.6 + 0.5} cy={11} r={0.5} fill="#fff" />
            </g>
          </g>
          <Closed x={17 + s * 4.6} y={11.4} w={1.9} shown={shut} color="#fff" />
          <ellipse cx={17 + s * 8} cy={16.4} rx={1.8} ry={1.15} fill="#ff8fab" opacity={act === "special" || mood === "happy" ? 0.9 : 0.5} style={{ transition: "opacity 260ms ease" }} />
        </g>
      ))}
      <path d="M15.4 15.3Q17 14.3 18.6 15.3 18.3 17 17 17.1 15.7 17 15.4 15.3z" fill="#23252f" />
      <path d={smile} style={shape(smile)} fill="#23252f" stroke="#23252f" strokeWidth={0.7} strokeLinejoin="round" />
      {/* A bamboo leaf it chews on. */}
      <g style={{ ...ease(260, { transformOrigin: "0% 50%", transform: act === "special" ? "none" : "scale(0)" }), opacity: act === "special" ? 1 : 0 }}>
        <path d="M18.2 19.2L26.5 17.3" stroke="#5fae3b" strokeWidth={0.9} strokeLinecap="round" />
        <path d="M22.5 18.2C23 16.3 25 15.3 27 15.8 26.5 17.5 24.5 18.5 22.5 18.2zM24 17.9C25.8 17.4 28 18.3 28.7 20 26.8 20.5 24.8 19.7 24 17.9z" fill="#7fd34f" stroke="#4c9a2c" strokeWidth={0.25} />
      </g>
    </>
  );
}

export type Draw = (p: Part) => ReactNode;

// ---------------------------------------------------------------- Halo

/** Two rings of glass. Now and then they fill with light (both at once, or one
 *  after the other), and are only glass again; with a song the light comes on
 *  the beat (data-pulse, Buddy.tsx). */
export function Halo({ lx, ly, lid, shut, mood, act, listen, id, own, bright, dizzy }: Part) {
  const full = !shut && !dizzy && (act === "special" || act === "up" || mood === "happy" || listen === "notes");
  const light = own ? "var(--n-accent)" : "currentColor";
  const wide = mood === "surprised" ? 1.12 : 1;
  const [r, fast] = [4.75, lid < 0.2];
  return (
    <>
      <defs>
        <radialGradient id={`lit${id}`} cx="0.42" cy="0.36" r="0.72">
          <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${light} 22%, #fff)` }} />
          <stop offset="0.5" style={{ stopColor: `color-mix(in srgb, ${light} 72%, #fff)` }} />
          <stop offset="1" style={{ stopColor: light }} />
        </radialGradient>
        <radialGradient id={`aura${id}`}>
          {[[0, 0.55], [0.5, 0.4], [0.68, 0.17], [0.85, 0.05], [1, 0]].map(([at, o]) => <stop key={at} offset={at} style={{ stopColor: light }} stopOpacity={o} />)}
        </radialGradient>
        <linearGradient id={`rim${id}`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="currentColor" />
          <stop offset="0.42" stopColor="currentColor" stopOpacity={0.62} />
          <stop offset="0.7" stopColor="currentColor" stopOpacity={0.4} />
          <stop offset="1" stopColor="currentColor" stopOpacity={0.95} />
        </linearGradient>
        {/* Glass is clear in the middle and gathers light towards its foot. */}
        <radialGradient id={`body${id}`} cx="0.5" cy="0.22" r="0.82">
          <stop offset="0.35" stopColor="currentColor" stopOpacity={0.03} />
          <stop offset="0.8" stopColor="currentColor" stopOpacity={0.16} />
          <stop offset="1" stopColor="currentColor" stopOpacity={0.42} />
        </radialGradient>
      </defs>
      {SIDES.map((s) => {
        const x = 17 + s * 6.2;
        // One after the other, towards the right.
        const wait = act === "up" && s > 0 ? "220ms" : "0ms";
        const glow: CSSProperties = { transition: `opacity ${full ? 420 : 900}ms ease-in-out ${wait}, transform ${full ? 460 : 900}ms var(--ease-out) ${wait}`, transformBox: "fill-box", transformOrigin: "center" };
        return (
          <g key={s} style={ease(240, { transform: `translate(${lx * 1.7}px, ${ly * 1.5}px)` })}>
            <circle cx={x} cy={12.2} r={8.4} fill={`url(#aura${id})`} data-pulse style={{ ...glow, opacity: `calc(var(--n-bloom, 1) * ${full ? 0.95 : bright ? 0.45 : 0})`, transform: `scale(${full ? 1 : 0.84})` }} />
            <g style={{ ...ease(170, { transform: `scale(${wide}, ${wide * lid})`, opacity: shut ? 0 : 1 }), transition: `transform ${fast ? 95 : 260}ms ${fast ? "var(--ease-dip)" : "var(--ease-out)"}, opacity 160ms ease` }}>
              <circle cx={x} cy={12.2} r={r} fill={`url(#body${id})`} />
              <circle cx={x} cy={12.2} r={r - 0.15} fill={`url(#lit${id})`} data-pulse style={{ ...glow, opacity: full ? 1 : 0, transform: `scale(${full ? 1 : 0.55})` }} />
              <circle cx={x} cy={12.2} r={r} fill="none" stroke={`url(#rim${id})`} strokeWidth={0.85} />
              <path d={`M${x - 3.15} 11.1a3.4 3.4 0 0 1 2.3 -2.2`} fill="none" stroke="#fff" strokeOpacity={own ? 0.85 : 0.6} strokeWidth={0.7} strokeLinecap="round" />
              <path d={`M${x + 1.5} 15.1a3.4 3.4 0 0 0 1.55 -1.7`} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={0.55} strokeLinecap="round" />
              {/* Where it looks: a drop of light in the glass. */}
              <g style={ease(220, { transform: `translate(${lx * 1.5}px, ${ly * 1.3}px)`, opacity: full || dizzy ? 0 : 1 })}>
                <circle cx={x} cy={12.2} r={mood === "surprised" ? 1.15 : 1.55} fill="currentColor" style={{ transition: "r 200ms ease" }} />
              </g>
            </g>
            {dizzy && <Dizzy x={x} y={12.2} r={3.5} width={0.95} />}
            <Closed x={x} y={12} w={3.4} shown={shut} color="currentColor" />
          </g>
        );
      })}
    </>
  );
}
