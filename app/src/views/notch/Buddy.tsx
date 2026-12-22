// The notch's little fellow in ten designs. "Normal" is Face (Closed.tsx) as it
// always was, and "Wide" and "Robot" are as they were; all are plain vectors of
// our own. They blink, glance and do small things at random. While music plays
// they wear headphones, nod on the beat (beat.rs: the output level only; a
// steady nod when nothing can be heard) and listen: eyes closed, a hand on the
// headphone. Every movement is a short transform between two poses and then
// over; no code runs per frame, and nothing at all while it is not seen.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { DEMO, ipc, onOwn } from "../../lib/ipc";
import type { EyesKind } from "../../lib/notch";
import { Guard } from "../parts/Guard";
import { Face, type Mood } from "./Closed";

export type BuddyProps = { kind: EyesKind; height: number; mood: Mood; look: [number, number]; brows: boolean; color?: string; lively: boolean; music: boolean };

type Act = "" | "wave" | "wave2" | "up" | "special";
/** With music: eyes closed, a hand on one headphone or both, notes in the air. */
type Listen = "" | "shut" | "left" | "right" | "both" | "notes";
const between = (a: number, b: number) => a + Math.random() * (b - a);
/** The demo's pictures can ask for a pose. */
const asked = DEMO ? new URLSearchParams(location.search).get("pose") : null;

const wears = DEMO && new URLSearchParams(location.search).has("phones");

function timers() {
  const all = new Set<number>();
  return {
    after: (ms: number, f: () => void) => {
      const t = window.setTimeout(() => (all.delete(t), f()), ms);
      all.add(t);
    },
    clear: () => all.forEach(clearTimeout),
  };
}

/** Blinks, glances and small acts, each at its own random time. */
function useIdle(lively: boolean): { blink: boolean; glance: [number, number]; act: Act } {
  const [blink, setBlink] = useState(false);
  const [glance, setGlance] = useState<[number, number]>([0, 0]);
  const [act, setAct] = useState<Act>("");
  useEffect(() => {
    if (!lively) return;
    const { after, clear } = timers();
    const blinks = () =>
      after(between(2200, 6500), () => {
        setBlink(true);
        after(120, () => {
          setBlink(false);
          // Now and then twice.
          if (Math.random() < 0.2) after(110, () => (setBlink(true), after(100, () => setBlink(false))));
          blinks();
        });
      });
    const glances = () =>
      after(between(3500, 10_000), () => {
        setGlance([[-1, 0], [1, 0], [0, 1], [0, -0.8], [-0.8, 0.6], [0.8, 0.6]][Math.floor(Math.random() * 6)] as [number, number]);
        after(between(600, 1500), () => (setGlance([0, 0]), glances()));
      });
    const acts = () =>
      after(between(7000, 18_000), () => {
        setAct((["wave", "wave2", "up", "special", "special"] as const)[Math.floor(Math.random() * 5)]);
        after(1500, () => (setAct(""), acts()));
      });
    blinks();
    glances();
    acts();
    return () => {
      clear();
      setBlink(false);
      setGlance([0, 0]);
      setAct("");
    };
  }, [lively]);
  return { blink, glance, act: asked && ["wave", "wave2", "up", "special"].includes(asked) ? (asked as Act) : act };
}

/** What it does with a song: something for a few seconds, then just the beat. */
function useListening(on: boolean): Listen {
  const [listen, setListen] = useState<Listen>("");
  useEffect(() => {
    if (!on) return;
    const { after, clear } = timers();
    let last: Listen = "";
    const next = (wait: number) =>
      after(wait, () => {
        const ways = (["shut", "shut", "left", "right", "both", "notes"] as const).filter((w) => w !== last);
        last = ways[Math.floor(Math.random() * ways.length)];
        setListen(last);
        after(between(2600, 5200), () => (setListen(""), next(between(1800, 6000))));
      });
    next(1200);
    return () => {
      clear();
      setListen("");
    };
  }, [on]);
  return asked && ["shut", "left", "right", "both", "notes"].includes(asked) ? (on || DEMO ? (asked as Listen) : "") : listen;
}

type Beat = { strength: number; period: number };

/** Moves `el` on every beat; the way it moves changes every eight. */
function useNod(el: RefObject<SVGSVGElement | null>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    let side = 1;
    let count = 0;
    let way = 0;
    let heard = performance.now();
    const nod = ({ strength, period }: Beat) => {
      side = -side;
      if (count++ % 8 === 0) way = Math.floor(Math.random() * 3);
      const s = 0.6 + 0.6 * strength;
      const low = [
        `translateY(${1.5 * s}px) rotate(${side * 4.5 * s}deg)`,
        `translateY(${2.1 * s}px) scale(1.02, .97)`,
        `translateX(${side * 1.3 * s}px) rotate(${side * 6 * s}deg)`,
      ][way];
      // Over before the next one starts; its lowest point is 90 ms in, as
      // beat.rs tells a foretold beat that much early.
      const length = Math.min(430, Math.max(240, period ? period * 0.9 : 330));
      el.current?.animate([{ transform: "none" }, { transform: low, offset: 90 / length, easing: "cubic-bezier(.35,0,.3,1)" }, { transform: "none" }], { duration: length, easing: "cubic-bezier(.2,.8,.3,1)" });
      el.current?.querySelectorAll<SVGElement>("[data-hand]").forEach((h) => {
        const mine = Number(h.dataset.hand) === side;
        if (mine) h.animate([{ transform: "none" }, { transform: `translateY(${-3.6 * s}px)`, offset: 0.3 }, { transform: "none" }], { duration: length, easing: "ease-out" });
      });
      el.current?.querySelectorAll<SVGElement>("[data-swing]").forEach((t) => t.animate([{ transform: "none" }, { transform: `rotate(${side * 11 * s}deg)`, offset: 0.35 }, { transform: "none" }], { duration: length, easing: "ease-in-out" }));
    };
    void ipc.audioBeat(true);
    const un = onOwn<Beat>("beat", (b) => {
      heard = performance.now();
      nod(b);
    });
    // Nothing heard (the player is muted, or plays on another device): a calm
    // beat of its own, 100 a minute.
    const t = window.setInterval(() => performance.now() - heard > 1800 && nod({ strength: 0.4, period: 600 }), 600);
    return () => {
      clearInterval(t);
      void ipc.audioBeat(false);
      void un.then((f) => f());
    };
  }, [el, on]);
}

const ease = (ms: number, extra?: CSSProperties): CSSProperties => ({ transition: `transform ${ms}ms cubic-bezier(.3,1.3,.45,1), opacity 160ms ease`, transformBox: "fill-box", transformOrigin: "center", ...extra });
/** Pupils are the colour of what is behind the eyes (Notch.tsx: dark, or white on a light notch). */
const PUPIL = "var(--n-pupil, #141419)";
/** What is drawn in a coloured eye or face is dark on every notch. */
const INK = "#15161d";
const SIDES = [-1, 1] as const;

/** A design that cannot be drawn (or is not known here) is Normal instead. */
export function Buddy(p: BuddyProps) {
  return (
    <Guard name={`eyes "${p.kind}"`} reset={p.kind} fallback={<Face height={p.height} mood={p.mood} look={p.look} brows={p.brows} color={p.color} lively={p.lively} />}>
      <Drawn {...p} music={p.music || wears} />
    </Guard>
  );
}

type Part = { lx: number; ly: number; lid: number; shut: boolean; mood: Mood; brows: boolean; act: Act; listen: Listen; id: string; own: boolean };
type Hand = { x: number; y: number; special?: [string, string]; square?: boolean; fill?: string; hidden?: boolean; toes?: boolean };
/** Where a design's ears are, and what its headphones are like. */
type Gear = { half: number; ear: number; top: number; shell: [string, string]; band: string; square?: boolean };
type Design = { draw: (p: Part) => ReactNode; hands: Hand; gear: Gear };

const METAL = "color-mix(in srgb, currentColor 72%, #7f89a0)";
const ACCENT: [string, string] = ["color-mix(in srgb, var(--n-accent) 72%, #fff)", "var(--n-accent)"];
const DESIGNS: Record<EyesKind, Design> = {
  normal: { draw: () => null, hands: { x: 14.2, y: 20.1, hidden: true }, gear: { half: 11, ear: 14, top: -1.4, shell: ACCENT, band: METAL } },
  wide: { draw: Wide, hands: { x: 14.2, y: 20.1, special: ["translate(6px, -3px)", "translate(-6px, -3px)"] }, gear: { half: 12.6, ear: 13, top: -1.6, shell: ACCENT, band: METAL } },
  robot: { draw: Robot, hands: { x: 14.2, y: 20.1, square: true }, gear: { half: 10.6, ear: 12.6, top: 0.4, shell: ["#eef1f7", "#8e98ad"], band: METAL, square: true } },
  cat: { draw: Cat, hands: { x: 5.2, y: 21, toes: true, special: ["none", "translate(3.6px, -6.2px) rotate(-14deg)"] }, gear: { half: 10.9, ear: 13.4, top: 0.9, shell: ["#ff9cc0", "#e4507f"], band: "#f06a97" } },
  smiley: { draw: Smiley, hands: { x: 14.2, y: 19.4, fill: "smile", special: ["translate(5px, -3px)", "translate(-5px, -3px)"] }, gear: { half: 10.6, ear: 12, top: -3.4, shell: ["#ff7a80", "#d5304f"], band: "#e9455f" } },
  glasses: { draw: Glasses, hands: { x: 14.2, y: 20.1, special: ["none", "translate(-2.8px, -4.6px)"] }, gear: { half: 12.4, ear: 13, top: -2.2, shell: ["#f6dfbb", "#b27a45"], band: "#c4905c" } },
  owl: { draw: Owl, hands: { x: 13, y: 17.6, special: ["translate(-1px, -5px) rotate(24deg)", "translate(1px, -5px) rotate(-24deg)"] }, gear: { half: 11.2, ear: 12.6, top: -1.6, shell: ["#6fe6d4", "#1d9484"], band: "#2fae9c" } },
  ghost: { draw: Ghost, hands: { x: 11.6, y: 16, special: ["translate(-1px, -7px)", "translate(1px, -7px)"] }, gear: { half: 9.6, ear: 11.4, top: -3.4, shell: ["#c4adff", "#7450e6"], band: "#8f6ff0" } },
  pixel: { draw: Pixel, hands: { x: 14.2, y: 20.1, square: true }, gear: { half: 11.6, ear: 13, top: -1, shell: ["#a5f86f", "#3fae3c"], band: METAL, square: true } },
  ninja: { draw: Ninja, hands: { x: 13.6, y: 20.4, special: ["translate(8px, -2px)", "translate(-8px, -2px)"] }, gear: { half: 11.4, ear: 13.6, top: -1.6, shell: ["#596076", "#23262f"], band: METAL } },
};

function Drawn({ kind, height, mood, look, brows, color, lively, music }: BuddyProps) {
  const id = useId().replace(/[^\w]/g, "");
  const head = useRef<SVGSVGElement>(null);
  const { blink, glance, act } = useIdle(lively && kind !== "normal");
  const listen = useListening(music && lively);
  useNod(head, music && lively && !DEMO);
  const d = DESIGNS[kind];
  const [lx, ly] = mood === "surprised" ? [0, 0] : look[0] || look[1] ? look : listen === "left" || listen === "right" ? [listen === "left" ? -0.7 : 0.7, -0.2] : glance;
  const shut = listen === "shut" || listen === "both";
  const lid = blink || shut ? 0.08 : mood === "sleepy" ? 0.45 : 1;
  // The headband goes where the brows are.
  const seen = brows && !music;
  // The one it always had, exactly as it was.
  if (kind === "normal" && !music) return <Face height={height} mood={mood} look={look} brows={brows} color={color} lively={lively} />;
  const p: Part = { lx, ly, lid, shut, mood, brows: seen, act, listen, id, own: !color };
  // Drawn 34 x 24 around the same middle as Face, with room for hands beside it.
  const wide = kind !== "normal";
  return (
    <svg ref={head} aria-hidden viewBox={wide ? "0 0 34 24" : "3.5 -1 27 24"} height={height * (wide ? 1.12 : 24 / 22)} className="block shrink-0 overflow-visible" style={{ color: color || undefined, transformOrigin: "50% 90%" }} data-eyes={kind} data-listen={listen || undefined}>
      <g>
        {kind === "normal" ? (
          // The very same drawing: Face is an svg of its own, 22 x 22 at (6, 0).
          <g transform="translate(6 0)">
            <Face height={22} mood={shut ? "calm" : mood} look={look[0] || look[1] ? look : [lx, ly]} brows={seen} lively={lively} shut={shut} />
          </g>
        ) : (
          d.draw(p)
        )}
        {music && <Phones gear={d.gear} id={id} />}
        <Hands act={act} listen={listen} hand={d.hands} gear={d.gear} id={id} />
        {listen === "notes" && <Notes half={d.gear.half} />}
      </g>
    </svg>
  );
}

/** Real headphones from the front: a sprung band with a cushion under it, two
 *  sliders, and cups with their soft pad, shell, ring and light. */
function Phones({ gear: { half, ear, top, shell, band, square }, id }: { gear: Gear; id: string }) {
  const arc = (h: number, t: number, foot: number) => `M${17 - h} ${foot}C${17 - h} ${t} ${17 + h} ${t} ${17 + h} ${foot}`;
  const foot = ear - 3.4;
  return (
    <g data-phones style={{ animation: "uis-notch-pop 260ms cubic-bezier(.3,1.5,.5,1) both", transformBox: "fill-box", transformOrigin: "50% 100%" }}>
      <defs>
        <linearGradient id={`p${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: shell[0] }} />
          <stop offset="1" style={{ stopColor: shell[1] }} />
        </linearGradient>
      </defs>
      <path d={arc(half, top, foot)} fill="none" strokeWidth={2} strokeLinecap="round" style={{ stroke: band }} />
      <path d={arc(half - 0.35, top - 0.55, foot - 1.4)} fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={0.5} strokeLinecap="round" />
      {SIDES.map((s) => (
        <g key={s} transform={`translate(${17 + s * half} ${ear}) scale(${s} 1)`}>
          <rect x={-0.65} y={-4.7} width={1.3} height={3} rx={0.65} fill="#d9deea" stroke="#5f687c" strokeWidth={0.3} />
          <rect x={-2.1} y={-3.2} width={2.4} height={6.4} rx={square ? 0.7 : 1.2} fill="#2b2e39" stroke="#fff" strokeOpacity={0.16} strokeWidth={0.3} />
          <path d={square ? "M-.2-3.7H1.7a.8.8 0 0 1 .8.8V2.9a.8.8 0 0 1-.8.8H-.2z" : "M-.2-3.8C1.9-3.8 2.9-2.2 2.9 0S1.9 3.8-.2 3.8z"} fill={`url(#p${id})`} />
          <path d={square ? "M.9-2.2V2.2" : "M1.1-2.1C1.7-1 1.7 1 1.1 2.1"} fill="none" stroke="#fff" strokeOpacity={0.6} strokeWidth={0.55} strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
}

/** Two notes that rise beside it and are gone. */
function Notes({ half }: { half: number }) {
  return (
    <>
      {[[17 + half + 3, 8, 0], [17 - half - 5, 9.5, 0.7], [17 + half + 4.2, 10, 1.5]].map(([x, y, wait]) => (
        <g key={wait} transform={`translate(${x} ${y})`}>
          <path d="M0 4.6V.4L3 -.4V3.6" fill="none" stroke="var(--n-accent)" strokeWidth={0.9} strokeLinejoin="round" style={{ animation: `uis-buddy-note 1.7s ease-out ${wait}s 2 both` }} />
          <path d="M-1.3 4.6a1.3 1 0 1 0 2.6 0a1.3 1 0 1 0-2.6 0M1.7 3.6a1.3 1 0 1 0 2.6 0a1.3 1 0 1 0-2.6 0" fill="var(--n-accent)" style={{ animation: `uis-buddy-note 1.7s ease-out ${wait}s 2 both` }} />
        </g>
      ))}
    </>
  );
}

/** Two small hands: at rest, waving, on the headphones, or doing something of
 *  the design's own. */
function Hands({ act, listen, hand: { x, y, special, square, fill, hidden, toes }, gear, id }: { act: Act; listen: Listen; hand: Hand; gear: Gear; id: string }) {
  const holds = (side: number) => listen === "both" || listen === (side < 0 ? "left" : "right");
  const pose = (side: -1 | 1): CSSProperties => {
    if (holds(side)) return ease(340, { transform: `translate(${side * (gear.half + 1.5 - x)}px, ${gear.ear + 1.1 - y}px)`, opacity: 1 });
    const rest = hidden ? { opacity: 0 } : undefined;
    if (act === "special" && special) return ease(300, { transform: special[side < 0 ? 0 : 1], ...rest });
    const waving = act === (side > 0 ? "wave" : "wave2");
    return ease(280, { transform: waving ? `translate(${side * Math.max(0, gear.half + 3 - x)}px, -8.5px)` : undefined, ...rest });
  };
  return (
    <>
      {SIDES.map((side) => (
        <g key={side} style={pose(side)}>
          <g style={{ animation: act === (side > 0 ? "wave" : "wave2") ? "uis-buddy-wave 340ms ease-in-out 3 alternate" : undefined, transformBox: "fill-box", transformOrigin: "50% 120%" }}>
            <g data-hand={side} style={{ transformBox: "fill-box" }}>
              <rect x={17 + side * x - 2.1} y={y - 2.1} width={4.2} height={4.2} rx={square ? 1.1 : 2.1} fill={fill ? `url(#${fill}${id})` : "currentColor"} stroke={toes || holds(side) ? PUPIL : undefined} strokeWidth={toes || holds(side) ? 0.7 : undefined} />
              {toes && <path d={`M${17 + side * x - 0.7} ${y + 0.5}v1.2m1.4 -1.2v1.2`} stroke={PUPIL} strokeWidth={0.5} strokeLinecap="round" />}
            </g>
          </g>
        </g>
      ))}
    </>
  );
}

function Brows({ mood, ly, y = 4 }: { mood: Mood; ly: number; y?: number }) {
  const lift = mood === "surprised" ? -1.6 : mood === "sleepy" ? 1.6 : 0;
  return (
    <>
      {SIDES.map((s) => (
        <path key={s} d={`M${17 + s * 5.9 - 3} ${y}q3 -1.7 6 0`} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" style={ease(260, { transform: `translateY(${lift + ly * 0.7}px) rotate(${mood === "sleepy" ? s * 9 : mood === "surprised" ? s * -5 : 0}deg)` })} />
      ))}
    </>
  );
}

/** An eye that is calmly closed: a soft curve that comes as the eye goes. */
function Closed({ x, y, w, shown, color }: { x: number; y: number; w: number; shown: boolean; color: string }) {
  return <path d={`M${x - w} ${y}q${w} ${w * 0.85} ${2 * w} 0`} fill="none" stroke={color} strokeWidth={1.35} strokeLinecap="round" style={{ opacity: shown ? 1 : 0, transition: "opacity 160ms ease" }} />;
}

/** Big white eyes whose pupils really look somewhere. */
function Wide({ lx, ly, lid, mood, brows }: Part) {
  const pupil = mood === "surprised" ? 1.7 : mood === "happy" ? 3 : 2.6;
  return (
    <>
      {brows && <Brows mood={mood} ly={ly} y={3.4} />}
      {SIDES.map((s) => (
        <g key={s} style={ease(lid < 0.2 ? 70 : 170, { transform: `scaleY(${lid})` })}>
          <circle cx={17 + s * 5.9} cy={12.4} r={5.3} fill="currentColor" />
          <g style={ease(200, { transform: `translate(${lx * 2.2}px, ${ly * 2}px)` })}>
            <circle cx={17 + s * 5.9} cy={12.4} r={pupil} fill={PUPIL} style={{ transition: "r 200ms ease" }} />
            <circle cx={17 + s * 5.9 + 0.9} cy={11.4} r={0.85} fill="currentColor" />
          </g>
        </g>
      ))}
    </>
  );
}

/** Two lit panels, an aerial, and square hands. */
function Robot({ lx, ly, lid, mood, act }: Part) {
  const happy = mood === "happy";
  return (
    <>
      <path d="M17 5.4V2.6" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <circle cx={17} cy={1.7} r={1.5} fill="var(--n-accent)" style={ease(200, { transform: act === "special" ? "scale(1.7)" : undefined })} />
      <rect x={8} y={5.6} width={18} height={13.6} rx={4.4} fill="none" stroke="currentColor" strokeWidth={1.5} />
      {SIDES.map((s) => (
        <g key={s} style={ease(200, { transform: `translate(${lx * 1.8 + (act === "special" ? s * -1 : 0)}px, ${ly * 1.6}px)` })}>
          <rect x={17 + s * 4 - 1.9} y={9.4} width={3.8} height={5.8} rx={1.4} fill="var(--n-accent)" style={ease(110, { transform: `scaleY(${happy ? 0.55 : lid})` })} />
        </g>
      ))}
    </>
  );
}

/** A real cat: ears that turn, green eyes with slits, nose, whiskers, a tail,
 *  and paws it washes its face with. */
function Cat({ lx, ly, lid, shut, mood, act, listen, id }: Part) {
  const slit = mood === "surprised" ? 2.3 : mood === "happy" ? 1.75 : 0.85;
  const back = mood === "sleepy" ? 1 : 0;
  const perk = mood === "surprised" || act === "up";
  return (
    <>
      <defs>
        <linearGradient id={`iris${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4fce7a" />
          <stop offset="1" stopColor="#d3f573" />
        </linearGradient>
      </defs>
      <g data-swing style={{ transformOrigin: "25px 21px" }}>
        <path d="M24.5 21.2C31.2 22 33 17.6 31 14.4c-1.1-1.8.4-3.6 2-2.8" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" style={{ transformOrigin: "25px 21px", animation: act ? "uis-buddy-tail 750ms ease-in-out 2 alternate" : undefined }} />
      </g>
      {SIDES.map((s) => (
        <g key={s} transform={`translate(17 0) scale(${s} 1)`}>
          <g style={ease(170, { transformOrigin: "30% 100%", transform: `rotate(${back * 16 + (perk ? -5 : 0) + (act === "special" && s > 0 ? 15 : 0) + (listen === "left" && s < 0 ? 13 : 0)}deg) scaleY(${perk ? 1.12 : 1})` })}>
            <path d="M2.8 6.4 7.7.4q.8-.9 1.3.2L11 8.6z" fill="currentColor" stroke="currentColor" strokeWidth={0.6} strokeLinejoin="round" />
            <path d="M5.2 6 7.9 2.4 9.3 7z" fill="#ff9db8" stroke="#ff9db8" strokeWidth={0.7} strokeLinejoin="round" />
          </g>
        </g>
      ))}
      <path d="M17 4.7c6.8 0 11 3.5 11 9.1 0 5.1-4.3 8.3-11 8.3S6 18.9 6 13.8c0-5.6 4.2-9.1 11-9.1z" fill="currentColor" />
      <path d="M17 5.6v2.3M14.6 6l.4 1.7M19.4 6l-.4 1.7" stroke={PUPIL} strokeOpacity={0.35} strokeWidth={0.95} strokeLinecap="round" />
      {SIDES.map((s) => (
        <g key={s}>
          <g style={ease(lid < 0.2 ? 80 : 180, { transform: `scaleY(${lid}) rotate(${s * -7}deg)`, opacity: shut ? 0 : 1 })}>
            <ellipse cx={17 + s * 4.9} cy={12.4} rx={3.5} ry={3.55} fill={INK} />
            <ellipse cx={17 + s * 4.9} cy={12.4} rx={3} ry={3.05} fill={`url(#iris${id})`} />
            <g style={ease(200, { transform: `translate(${lx * 1.1}px, ${ly * 0.7}px)` })}>
              <ellipse cx={17 + s * 4.9} cy={12.4} rx={slit} ry={2.7} fill={INK} style={{ transition: "rx 220ms ease" }} />
              <circle cx={17 + s * 4.9 + 1} cy={11.2} r={0.8} fill="#fff" />
            </g>
          </g>
          <Closed x={17 + s * 4.9} y={12.6} w={2.6} shown={shut} color={PUPIL} />
          <ellipse cx={17 + s * 8.3} cy={16.6} rx={1.5} ry={0.95} fill="#ff8fab" opacity={0.55} />
          <g style={ease(200, { transformOrigin: s > 0 ? "0% 50%" : "100% 50%", transform: `rotate(${s * (mood === "surprised" ? -9 : act ? -5 : 0)}deg)` })}>
            <path d={`M${17 + s * 9.2} 15.6L${17 + s * 14.4} 14.2M${17 + s * 9.4} 17.2L${17 + s * 14.8} 17.4`} stroke="currentColor" strokeWidth={0.75} strokeLinecap="round" />
          </g>
        </g>
      ))}
      <path d="M15.9 15.5h2.2q.5 0 .2.45L17.4 17.1q-.4.5-.8 0L15.7 15.95q-.3-.45.2-.45z" fill="#ff7f9e" />
      <path d={mood === "surprised" ? "M16.3 18.6a.8 1 0 1 0 1.5 0a.8 1 0 1 0-1.5 0" : "M14.9 17.9q1 1.2 2.1 0q1.1 1.2 2.1 0"} fill="none" stroke={PUPIL} strokeWidth={0.8} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

/** Round, warm and always in a good mood; it winks and laughs. */
function Smiley({ lx, ly, lid, shut, mood, act, listen, id, own }: Part) {
  const [laugh, wink, wow] = [act === "special" || listen === "notes", act === "up", mood === "surprised"];
  const smile = act === "special";
  const brown = "#5a2c0c";
  return (
    <>
      <defs>
        <radialGradient id={`smile${id}`} cx="0.36" cy="0.26" r="0.85">
          <stop offset="0" stopColor={own ? "#fff0a3" : "currentColor"} />
          <stop offset="0.45" stopColor={own ? "#ffd23f" : "currentColor"} />
          <stop offset="1" stopColor={own ? "#ff9f1f" : "currentColor"} />
        </radialGradient>
      </defs>
      <circle cx={17} cy={12} r={10.5} fill={`url(#smile${id})`} />
      <ellipse cx={13.1} cy={5} rx={4.2} ry={1.7} fill="#fff" opacity={0.42} transform="rotate(-24 13.1 5)" />
      <g style={ease(220, { transform: `translate(${lx * 1.9}px, ${ly * 1.4}px)` })}>
        {SIDES.map((s) => {
          const arc = smile || (wink && s > 0);
          return (
            <g key={s}>
              <g style={ease(lid < 0.2 ? 70 : 170, { transform: `scale(${wow ? 1.18 : 1}, ${lid})`, opacity: arc || shut ? 0 : 1 })}>
                <ellipse cx={17 + s * 3.9} cy={9.7} rx={1.65} ry={2.45} fill={brown} />
                <circle cx={17 + s * 3.9 + 0.5} cy={8.7} r={0.65} fill="#fff" />
              </g>
              <path d={`M${17 + s * 3.9 - 2.1} 10.6q2.1 -2.9 4.2 0`} fill="none" stroke={brown} strokeWidth={1.4} strokeLinecap="round" style={{ opacity: arc ? 1 : 0, transition: "opacity 140ms ease" }} />
              <Closed x={17 + s * 3.9} y={9.6} w={2.1} shown={shut} color={brown} />
              <ellipse cx={17 + s * 7.1} cy={13.7} rx={1.7} ry={1.1} fill="#ff6f61" opacity={0.5} />
            </g>
          );
        })}
        {laugh && !wow ? (
          <g>
            <path d="M11.9 13.6h10.2c.3 3.6-2 6-5.1 6s-5.4-2.4-5.1-6z" fill={brown} stroke={brown} strokeWidth={0.7} strokeLinejoin="round" />
            <path d="M12.6 14h8.8l-.2 1.3H12.8z" fill="#fff" />
            <path d="M14 18.2q3-2.3 6 0-1.3 1.1-3 1.1t-3-1.1z" fill="#ff6a7c" />
          </g>
        ) : wow ? (
          <ellipse cx={17} cy={16.4} rx={1.8} ry={2.2} fill={brown} />
        ) : (
          <path d="M12.6 14.6q4.4 4.7 8.8 0" fill="none" stroke={brown} strokeWidth={1.5} strokeLinecap="round" />
        )}
      </g>
    </>
  );
}

/** Clever: fine round glasses with a glint, that it reads through and pushes
 *  up now and then. */
function Glasses({ lx, ly, lid, shut, mood, brows, act, id }: Part) {
  const reads = act === "up";
  return (
    <>
      <defs>
        <linearGradient id={`rim${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe9b8" />
          <stop offset="0.5" stopColor="#dfa24a" />
          <stop offset="1" stopColor="#a96b25" />
        </linearGradient>
        <linearGradient id={`lens${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8ecbff" stopOpacity={0.34} />
          <stop offset="1" stopColor="#8ecbff" stopOpacity={0.1} />
        </linearGradient>
        {SIDES.map((s) => (
          <clipPath key={s} id={`l${s}${id}`}>
            <circle cx={17 + s * 6.2} cy={11.6} r={5} />
          </clipPath>
        ))}
      </defs>
      {brows && <Brows mood={mood} ly={ly} y={3} />}
      {SIDES.map((s) => (
        <g key={s}>
          <g style={ease(lid < 0.2 ? 70 : 170, { transform: `scale(${mood === "surprised" ? 1.12 : 1}, ${lid})`, opacity: shut ? 0 : 1 })}>
            <ellipse cx={17 + s * 6} cy={11.8} rx={3.1} ry={3.7} fill="currentColor" />
            <g style={{ ...ease(200, { transform: `translate(${lx * 1.3}px, ${ly * 1.4}px)` }), animation: reads ? "uis-buddy-read 500ms ease-in-out 3 alternate" : undefined }}>
              <circle cx={17 + s * 5.7} cy={12} r={1.75} fill={PUPIL} />
              <circle cx={17 + s * 5.7 + 0.6} cy={11.3} r={0.55} fill="currentColor" />
            </g>
          </g>
          <Closed x={17 + s * 6} y={11.6} w={2.7} shown={shut} color="currentColor" />
        </g>
      ))}
      <g style={ease(260, { transform: act === "special" ? "translateY(-1.5px)" : mood === "sleepy" ? "translateY(1.6px)" : undefined })}>
        {SIDES.map((s) => (
          <g key={s}>
            <circle cx={17 + s * 6.2} cy={11.6} r={5} fill={`url(#lens${id})`} />
            <g clipPath={`url(#l${s}${id})`}>
              <path d={`M${17 + s * 6.2 - 4.8} 15.5l6.6-9.6h1.9l-6.6 9.6zM${17 + s * 6.2 - 1.7} 15.5l6.6-9.6h.8l-6.6 9.6z`} fill="#fff" opacity={0.3} style={{ animation: act === "special" ? "uis-buddy-glint 900ms ease-in-out 250ms both" : undefined }} />
            </g>
            <circle cx={17 + s * 6.2} cy={11.6} r={5} fill="none" stroke={`url(#rim${id})`} strokeWidth={1.35} />
            <path d={`M${17 + s * 11.2} 10.5l${s * 1.9} -.7`} stroke={`url(#rim${id})`} strokeWidth={1.2} strokeLinecap="round" />
          </g>
        ))}
        <path d="M15.5 10.7q1.5 -1.5 3 0" fill="none" stroke="#dfa24a" strokeWidth={1.35} strokeLinecap="round" />
      </g>
      <path d={mood === "surprised" ? "M16.2 19.7a.8.9 0 1 0 1.6 0a.8.9 0 1 0-1.6 0" : "M14.7 18.9q2.3 1.9 4.6 0"} fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" />
    </>
  );
}

/** A snow owl: great amber eyes, a beak, wings; it turns its head far. */
function Owl({ lx, ly, lid, shut, mood, act, id }: Part) {
  const open = mood === "surprised" ? 2.6 : mood === "happy" ? 2.3 : 1.9;
  return (
    <>
      <defs>
        <radialGradient id={`amber${id}`} cx="0.5" cy="0.4" r="0.65">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="1" stopColor="#ff9a1f" />
        </radialGradient>
      </defs>
      <g style={ease(420, { transformOrigin: "50% 60%", transform: act === "special" ? "rotate(-19deg)" : act === "up" ? "rotate(17deg)" : undefined })}>
        <path d="M6.3 1.6C8.6 1.7 10.9 2.5 12.7 3.8 14 3.4 15.5 3.2 17 3.2s3 .2 4.3.6c1.8-1.3 4.1-2.1 6.4-2.2q.7 0 .5.7C27.6 4.4 27.4 6 27.7 7.5c.6 1.6.9 3.3.9 5 0 6-4.6 9.7-11.6 9.7S5.4 18.5 5.4 12.5c0-1.7.3-3.4.9-5C6.6 6 6.4 4.4 5.8 2.3q-.2-.7.5-.7z" fill="currentColor" />
        <path d="M15.2 5.1l.6 1.2M18.8 5.1l-.6 1.2M17 4.7v1.7M14.7 19.4q.7.9 1.5 0M17.8 19.4q.7.900 1.5 0M16.2 20.7q.8.9 1.6 0" fill="none" stroke={PUPIL} strokeOpacity={0.4} strokeWidth={0.8} strokeLinecap="round" />
        {SIDES.map((s) => (
          <g key={s}>
            <circle cx={17 + s * 5} cy={11.8} r={5.1} fill={PUPIL} fillOpacity={0.13} />
            <g style={ease(lid < 0.2 ? 80 : 190, { transform: `scaleY(${lid})`, opacity: shut ? 0 : 1 })}>
              <circle cx={17 + s * 5} cy={11.8} r={4} fill={INK} />
              <circle cx={17 + s * 5} cy={11.8} r={3.45} fill={`url(#amber${id})`} />
              <g style={ease(200, { transform: `translate(${lx * 1.1}px, ${ly}px)` })}>
                <circle cx={17 + s * 5} cy={11.8} r={open} fill={INK} style={{ transition: "r 220ms ease" }} />
                <circle cx={17 + s * 5 + 0.9} cy={10.7} r={0.8} fill="#fff" />
              </g>
            </g>
            <Closed x={17 + s * 5} y={11.8} w={2.8} shown={shut} color={PUPIL} />
          </g>
        ))}
        <path d="M15.7 14.3q1.3-1 2.6 0L17.4 17.2q-.4.8-.8 0z" fill="#ff9a1f" />
      </g>
    </>
  );
}

/** A friendly ghost that floats and now and then says boo. */
function Ghost({ lx, ly, lid, shut, mood, act, id }: Part) {
  const boo = act === "special" || mood === "surprised";
  return (
    <>
      <defs>
        <linearGradient id={`veil${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" />
          <stop offset="0.6" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity={0.55} />
        </linearGradient>
      </defs>
      <g style={ease(360, { transformOrigin: "50% 100%", transform: boo ? "scale(1.07, 1.1)" : act === "up" ? "translateY(-2px)" : undefined })}>
        <g style={{ animation: act ? "uis-buddy-float 750ms ease-in-out 2 alternate" : undefined }}>
          <path data-swing d="M7.5 11.2C7.5 5 11.6 1.2 17 1.2S26.5 5 26.5 11.2v10.1c0 1.5-1.4 1.9-2.3.9l-.7-.8q-.8-.9-1.6 0l-.8.9q-1 1.1-2 0l-.8-.9q-1.3-1.3-2.6 0l-.8.9q-1 1.1-2 0l-.8-.9q-.8-.9-1.6 0l-.7.8c-.9 1-2.3.600-2.3-.9z" fill={`url(#veil${id})`} style={{ transformBox: "fill-box", transformOrigin: "50% 0%" }} />
        </g>
        <g style={ease(220, { transform: `translate(${lx * 2.2}px, ${ly * 1.8}px)` })}>
          {SIDES.map((s) => (
            <g key={s}>
              <g style={ease(lid < 0.2 ? 70 : 170, { transform: `scaleY(${lid})`, opacity: shut ? 0 : 1 })}>
                <ellipse cx={17 + s * 3.7} cy={9.6} rx={1.85} ry={2.7} fill={PUPIL} />
                <circle cx={17 + s * 3.7 + 0.5} cy={8.5} r={0.7} fill="currentColor" />
              </g>
              <Closed x={17 + s * 3.7} y={9.6} w={2.1} shown={shut} color={PUPIL} />
              <ellipse cx={17 + s * 6.5} cy={13.2} rx={1.5} ry={0.95} fill="#ff8fab" opacity={0.7} />
            </g>
          ))}
          <ellipse cx={17} cy={14.2} rx={boo ? 1.9 : 1.1} ry={boo ? 2.5 : mood === "happy" ? 1.5 : 0.9} fill={PUPIL} style={{ transition: "rx 200ms ease, ry 200ms ease" }} />
        </g>
      </g>
    </>
  );
}

const SHAPES = {
  open: [".###.", "#####", "#####", "#####", "#####", ".###."],
  happy: [".....", "..#..", ".###.", "##.##", "#...#", "....."],
  wow: [".###.", "#...#", "#...#", "#...#", "#...#", ".###."],
  sleepy: [".....", ".....", ".....", "#####", "#####", "....."],
  shut: [".....", ".....", ".....", "#...#", ".###.", "....."],
  heart: [".....", "##.##", "#####", "#####", ".###.", "..#.."],
};
/** Eyes on an old screen: little squares that jump from one shape to another. */
function Pixel({ lx, ly, lid, shut, mood, act }: Part) {
  const shape = shut || lid < 0.2 ? "shut" : act === "special" ? "heart" : mood === "happy" || act === "up" ? "happy" : mood === "surprised" ? "wow" : mood === "sleepy" ? "sleepy" : "open";
  const cell = 1.7;
  // The bright dot in the eye moves by whole squares, as on such a screen.
  const [gx, gy] = [2 + Math.round(lx * 1.2), 2 + Math.round(ly * 1.2)];
  return (
    <>
      {SIDES.map((s) => (
        <g key={s} fill={shape === "heart" ? "#ff5d7d" : "currentColor"}>
          {SHAPES[shape].map((line, y) =>
            [...line].map((c, x) => c === "#" && !(shape === "open" && x === gx && (y === gy || y === gy + 1)) && <rect key={`${x}${y}`} x={17 + s * 6 - 2.5 * cell + x * cell + 0.12} y={6.6 + y * cell + 0.12} width={cell - 0.24} height={cell - 0.24} rx={0.25} />),
          )}
        </g>
      ))}
      <g fill="var(--n-accent)">
        {[-1, 0, 1].map((x) => (
          <rect key={x} x={17 + x * cell - cell / 2 + 0.12} y={18.2 + (x && mood !== "surprised" ? -cell : 0) + 0.12} width={cell - 0.24} height={cell - 0.24} rx={0.25} />
        ))}
      </g>
    </>
  );
}

/** Sharp eyes under a red band whose ends fly; and a star it can spin. */
function Ninja({ lx, ly, lid, shut, mood, act, id }: Part) {
  const narrow = act === "up" || act === "special";
  return (
    <>
      <defs>
        <linearGradient id={`red${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff6a5c" />
          <stop offset="1" stopColor="#c3202f" />
        </linearGradient>
      </defs>
      <g data-swing style={{ transformOrigin: "28px 5.5px" }}>
        <path d="M27.6 5.2c2.2-1.9 3.8.300 6-1.4l-.5 2.7c-1.9 1.2-3.4-.3-5.5.600zM27.6 6c1.7.500 2.1 2.9 4.4 3.3l-1.7 1.8C28.3 10.5 28.6 8.2 27 7.3z" fill={`url(#red${id})`} style={{ transformOrigin: "28px 5.5px", animation: act ? "uis-buddy-tail 420ms ease-in-out 3 alternate" : undefined }} />
      </g>
      <path d="M6.4 4.5Q17 1.3 27.6 4.5q.7.2.7.9v1.7q0 .9-.9.700Q17 5.3 6.6 7.8q-.9.2-.9-.7V5.4q0-.7.700-.9z" fill={`url(#red${id})`} />
      <rect x={13.2} y={2.7} width={7.6} height={4.2} rx={1} fill="#dfe4ee" stroke="#7d879c" strokeWidth={0.4} />
      <path d="M15.3 4.8h3.4M17 3.7v2.2" stroke="#7d879c" strokeWidth={0.6} strokeLinecap="round" />
      {SIDES.map((s) => (
        <g key={s}>
          <g style={ease(lid < 0.2 ? 70 : 170, { transform: `scaleY(${narrow ? 0.5 * Math.min(1, lid * 1.5) : mood === "surprised" ? 1.15 : lid})`, opacity: shut ? 0 : 1 })}>
            <path d={`M${17 + s * 1.9} 13.1Q${17 + s * 5.5} 8.9 ${17 + s * 10.6} 9.4Q${17 + s * 11.2} 16.9 ${17 + s * 6.4} 17.1Q${17 + s * 2.7} 17 ${17 + s * 1.9} 13.1z`} fill="currentColor" />
            <g style={ease(180, { transform: `translate(${lx * 2}px, ${ly * 1.2}px)` })}>
              <circle cx={17 + s * 6.2} cy={13.3} r={mood === "happy" ? 2.5 : 2.05} fill={PUPIL} />
              <circle cx={17 + s * 6.2 + 0.7} cy={12.5} r={0.65} fill="currentColor" />
            </g>
          </g>
          <Closed x={17 + s * 6.3} y={13} w={3.4} shown={shut} color="currentColor" />
        </g>
      ))}
      <g transform="translate(17 20.3)" style={{ opacity: act === "special" ? 1 : 0, transition: "opacity 160ms ease" }}>
        <path d="M0-3.6L.9-.9 3.6 0 .9.900 0 3.6-.9.900-3.6 0-.9-.9z" fill="#dfe4ee" style={{ animation: act === "special" ? "uis-turn 420ms linear 3" : undefined }} />
      </g>
    </>
  );
}
