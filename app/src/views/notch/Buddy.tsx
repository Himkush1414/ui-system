// The notch's little fellow in sixteen designs. "Normal" is Face (Closed.tsx) as it
// always was, and "Wide" and "Robot" are as they were; all are plain vectors of
// our own (the ones with a character: Creatures.tsx). They blink, glance and do small things at random. While music plays
// they wear headphones, nod on the beat (beat.rs: the output level only; a
// steady nod when nothing can be heard) and listen: eyes closed, a hand on the
// headphone. Every movement is a short transform between two poses and then
// over; no code runs per frame, and nothing at all while it is not seen.
import { gridOf } from "../../lib/crisp";
import { usePx } from "../parts/Crisp";
import { EASE } from "../../lib/motion";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { DEMO } from "../../lib/ipc";
import { onBeat, type Beat } from "../../lib/beat";
import type { EyesKind } from "../../lib/notch";
import { Guard } from "../parts/Guard";
import { Face, type Mood } from "./Closed";
import { Brows, Closed, Dizzy, INK, PUPIL, SIDES, ease, type Act, type Listen, type Part } from "./buddyParts";
import { Alien, Astro, Dragon, Fox, Ghost, Glasses, Halo, Ninja, Panda, Smiley, Visor } from "./Creatures";
import { Reactive } from "./Reactive";
import { HandShape, type HandKind, type HandPose } from "./Hands";

export type BuddyProps = { kind: EyesKind; height: number; mood: Mood; look: [number, number]; brows: boolean; color?: string; lively: boolean; music: boolean; /** Alone in the notch: a little more light. */ bright?: boolean; /** They take notice of clicks (Reactive.tsx). */ playful?: boolean; /** Do something of your own now (the notch's idle scenes). */ cue?: number };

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
function useIdle(lively: boolean, long: number, cue: number): { blink: boolean; glance: [number, number]; act: Act } {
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
        after(long, () => (setAct(""), acts()));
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
  }, [lively, long]);
  useEffect(() => {
    if (!lively || !cue) return;
    const { after, clear } = timers();
    after(260, () => (setAct(cue % 2 ? "special" : "wave"), after(long, () => setAct(""))));
    return () => (clear(), setAct(""));
  }, [cue]);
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
      el.current?.animate([{ transform: "none" }, { transform: low, offset: 90 / length, easing: EASE.dip }, { transform: "none" }], { duration: length, easing: EASE.out });
      el.current?.querySelectorAll<SVGElement>("[data-hand]").forEach((h) => {
        const mine = Number(h.dataset.hand) === side;
        if (mine) h.animate([{ transform: "none" }, { transform: `translateY(${-3.6 * s}px)`, offset: 0.3 }, { transform: "none" }], { duration: length, easing: "ease-out" });
      });
      // Light that comes with the beat (Halo).
      el.current?.querySelectorAll<SVGElement>("[data-pulse]").forEach((t) => t.animate([{}, { opacity: 0.45 + 0.4 * Math.min(1, s), offset: 90 / length, easing: EASE.out }, {}], { duration: length }));
      el.current?.querySelectorAll<SVGElement>("[data-swing]").forEach((t) => t.animate([{ transform: "none" }, { transform: `rotate(${side * 11 * s}deg)`, offset: 0.35 }, { transform: "none" }], { duration: length, easing: "ease-in-out" }));
    };
    const deaf = onBeat((b) => {
      heard = performance.now();
      nod(b);
    });
    // Nothing heard (the player is muted, or plays on another device): a calm
    // beat of its own, 100 a minute.
    const t = window.setInterval(() => performance.now() - heard > 1800 && nod({ strength: 0.4, period: 600 }), 600);
    return () => {
      clearInterval(t);
      deaf();
    };
  }, [el, on]);
}

/** A design that cannot be drawn (or is not known here) is Normal instead. */
export function Buddy(p: BuddyProps) {
  return (
    <Guard name={`eyes "${p.kind}"`} reset={p.kind} fallback={<Face height={p.height} mood={p.mood} look={p.look} brows={p.brows} color={p.color} lively={p.lively} bright={p.bright} />}>
      <Reactive on={p.lively && !!p.playful}>
        {(t) => <Drawn {...p} music={p.music || wears} mood={t.mood ?? p.mood} look={t.look ?? p.look} closed={t.closed} dizzy={t.dizzy} />}
      </Reactive>
    </Guard>
  );
}

/** Its hands: where they come up (from the middle, on both sides), what they
 *  are, and what they do in "special": [left, right] as x, y, turn, pose. */
type Spot = [x: number, y: number, turn: number, pose: HandPose];
type Hand = { x: number; y: number; kind?: HandKind; fill?: string; special?: [Spot | null, Spot | null]; up?: [Spot | null, Spot | null] };
/** Where a design's ears are, and what its headphones are like. */
type Gear = { half: number; ear: number; top: number; shell: [string, string]; band: string; square?: boolean };
type Design = { draw: (p: Part) => ReactNode; hands: Hand; gear: Gear };

const METAL = "color-mix(in srgb, currentColor 72%, #7f89a0)";
const ACCENT: [string, string] = ["color-mix(in srgb, var(--n-accent) 72%, #fff)", "var(--n-accent)"];
/** The same on both sides. */
const pair = (x: number, y: number, turn: number, pose: HandPose): [Spot, Spot] => [[x, y, turn, pose], [x, y, turn, pose]];
const HAND = { x: 13.4, y: 18.5 };
const DESIGNS: Record<EyesKind, Design> = {
  normal: { draw: () => null, hands: HAND, gear: { half: 11, ear: 14, top: -1.4, shell: ACCENT, band: METAL } },
  wide: { draw: Wide, hands: { ...HAND, special: pair(8.5, 17.5, 8, "open") }, gear: { half: 12.6, ear: 13, top: -1.6, shell: ACCENT, band: METAL } },
  robot: { draw: Robot, hands: { ...HAND, kind: "claw", special: pair(13.5, 13, 10, "open") }, gear: { half: 10.6, ear: 12.6, top: 0.4, shell: ["#eef1f7", "#8e98ad"], band: METAL, square: true } },
  cat: { draw: Cat, hands: { x: 9, y: 20.5, kind: "paw", special: [null, [6, 15.5, -14, "open"]] }, gear: { half: 10.9, ear: 13.4, top: 0.9, shell: ["#ff9cc0", "#e4507f"], band: "#f06a97" } },
  smiley: { draw: Smiley, hands: { ...HAND, fill: "smile", special: pair(8.4, 18.6, -30, "open") }, gear: { half: 11.2, ear: 12, top: -3.6, shell: ["#ff7a80", "#d5304f"], band: "#e9455f" } },
  glasses: { draw: Glasses, hands: { ...HAND, special: [null, [11.8, 14.2, -26, "point"]] }, gear: { half: 13.2, ear: 12, top: -2.6, shell: ["#f6dfbb", "#b27a45"], band: "#c4905c" } },
  ghost: { draw: Ghost, hands: { x: 11.4, y: 15, kind: "mitt", fill: "veil", special: pair(12.6, 9, 14, "open") }, gear: { half: 10, ear: 11.2, top: -3.8, shell: ["#c4adff", "#7450e6"], band: "#8f6ff0" } },
  pixel: { draw: Pixel, hands: { ...HAND, kind: "pixel", special: pair(13.6, 14, 0, "open") }, gear: { half: 11.6, ear: 13, top: -1, shell: ["#a5f86f", "#3fae3c"], band: METAL, square: true } },
  ninja: { draw: Ninja, hands: { ...HAND, special: pair(4.6, 20.4, -30, "point") }, gear: { half: 12, ear: 13.4, top: -1.8, shell: ["#596076", "#23262f"], band: METAL } },
  dragon: { draw: Dragon, hands: { ...HAND, fill: "scale", special: pair(12.8, 17, 6, "open") }, gear: { half: 10.8, ear: 13, top: -1.2, shell: ["#ffb27a", "#d9541a"], band: "#ef7a35" } },
  visor: { draw: Visor, hands: { ...HAND, kind: "claw", special: pair(14, 14, 8, "open") }, gear: { half: 13.4, ear: 12, top: -2.2, shell: ACCENT, band: METAL, square: true } },
  astro: { draw: Astro, hands: { ...HAND, fill: "suit", special: [null, [13.4, 11, 12, "open"]] }, gear: { half: 11.6, ear: 12, top: -2.6, shell: ["#ffbe8a", "#d8641e"], band: "#f2894b" } },
  alien: { draw: Alien, hands: { ...HAND, fill: "skin", special: pair(12.6, 11, 6, "open") }, gear: { half: 11.6, ear: 12, top: -1.4, shell: ["#ffe14d", "#d99a00"], band: "#f2c230" } },
  fox: { draw: Fox, hands: { x: 9, y: 20.5, kind: "paw", fill: "fur", special: [null, [7, 17.5, -10, "open"]] }, gear: { half: 11.2, ear: 13.6, top: 0.6, shell: ["#8fe0ff", "#2a8fd0"], band: "#4bb3e8" } },
  panda: { draw: Panda, hands: { x: 9, y: 20.5, kind: "paw", special: [null, [8.6, 19.6, -30, "hold"]] }, gear: { half: 11.4, ear: 13.4, top: -0.8, shell: ["#a8f0b0", "#36a854"], band: "#58c46c" } },
  halo: { draw: Halo, hands: { ...HAND, special: [null, null] }, gear: { half: 13.1, ear: 12.6, top: -1.4, shell: ACCENT, band: METAL } },
};

function Drawn({ kind, height, mood, look, brows, color, lively, music, bright, cue = 0, closed = false, dizzy = false }: BuddyProps & { closed?: boolean; dizzy?: boolean }) {
  const id = useId().replace(/[^\w]/g, "");
  const head = useRef<SVGSVGElement>(null);
  const { blink, glance, act } = useIdle(lively && kind !== "normal", kind === "ghost" ? 3300 : kind === "ninja" ? 2080 : 1600, cue);
  const listen = useListening(music && lively);
  useNod(head, music && lively && !DEMO);
  const d = DESIGNS[kind];
  const [lx, ly] = mood === "surprised" ? [0, 0] : look[0] || look[1] ? look : listen === "left" || listen === "right" ? [listen === "left" ? -0.7 : 0.7, -0.2] : glance;
  const shut = listen === "shut" || listen === "both";
  const lid = blink || shut || closed ? 0.08 : mood === "sleepy" ? 0.45 : 1;
  // The headband goes where the brows are.
  const seen = brows && !music;
  const px = usePx();
  const wide = kind !== "normal";
  const grid = gridOf(wide ? { w: 34, h: 24, mid: 17 } : { w: 27, h: 24, mid: 17, top: -1 }, height * (wide ? 1.12 : 24 / 22), px);
  // The one it always had, exactly as it was.
  if (kind === "normal" && !music) return <Face height={height} mood={mood} look={look} brows={brows} color={color} lively={lively} bright={bright} shut={closed} dizzy={dizzy} />;
  const p: Part = { lx, ly, lid, shut, mood, brows: seen, act, listen, id, own: !color, bright: !!bright, dizzy, grid };
  // Drawn 34 x 24 around the same middle as Face, with room for hands beside it.
  return (
    <svg ref={head} aria-hidden viewBox={wide ? "0 0 34 24" : "3.5 -1 27 24"} width={grid.width} height={grid.height} preserveAspectRatio="xMinYMin" className="block shrink-0 overflow-visible" style={{ color: color || undefined, transformOrigin: "50% 90%" }} data-eyes={kind} data-listen={listen || undefined}>
      <g>
        {kind === "normal" ? (
          // The very same drawing: Face is an svg of its own, 22 x 22 at (6, 0).
          <g transform="translate(6 0)">
            <Face grid={grid} height={22} mood={shut ? "calm" : mood} look={look[0] || look[1] ? look : [lx, ly]} brows={seen} lively={lively} shut={shut || closed} dizzy={dizzy} />
          </g>
        ) : (
          d.draw(p)
        )}
        {music && <Phones gear={d.gear} id={id} />}
        <Hands act={act} listen={listen} hand={d.hands} gear={d.gear} id={id} own={!color} />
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
    <g data-phones style={{ animation: "uis-notch-pop 260ms var(--ease-pop) both", transformBox: "fill-box", transformOrigin: "50% 100%" }}>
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

/** Two hands (Hands.tsx) that are away until there is something to do: a wave,
 *  a hold of the headphones, or something of the design's own. */
function Hands({ act, listen, hand, gear, id, own }: { act: Act; listen: Listen; hand: Hand; gear: Gear; id: string; own: boolean }) {
  const fill = hand.fill && own ? `url(#${hand.fill}${id})` : "currentColor";
  return (
    <>
      {SIDES.map((side) => {
        const holds = listen === "both" || listen === (side < 0 ? "left" : "right");
        const waves = !holds && act === (side > 0 ? "wave" : "wave2");
        const own = act === "special" ? hand.special?.[side < 0 ? 0 : 1] : act === "up" ? hand.up?.[side < 0 ? 0 : 1] : null;
        const at: Spot | null = holds ? [gear.half + 2.1, gear.ear + 2.7, -12, "hold"] : waves ? [Math.max(hand.x, gear.half + 3), 12.6, 8, "open"] : (own ?? null);
        // Away: just under where it comes up, small and unseen.
        const [x, y, turn, pose] = at ?? [hand.x - 1.5, hand.y + 4, -20, "fist" as const];
        return (
          <g key={side} transform={`translate(17 0) scale(${side} 1)`}>
            <g data-hand-at={at ? pose : ""} style={{ transition: "transform 340ms var(--ease-spring), opacity 140ms ease", transform: `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${at ? 1 : 0.5})`, opacity: at ? 1 : 0 }}>
              <g style={{ animation: waves ? "uis-buddy-wave 320ms ease-in-out 4 alternate" : undefined, transformOrigin: "0px 3px" }}>
                <g data-hand={side}>
                  <HandShape kind={hand.kind ?? "hand"} pose={pose} fill={fill} line={PUPIL} />
                </g>
              </g>
            </g>
          </g>
        );
      })}
    </>
  );
}

/** Big white eyes whose pupils really look somewhere. */
function Wide({ lx, ly, lid, mood, brows, dizzy }: Part) {
  const pupil = mood === "surprised" ? 1.7 : mood === "happy" ? 3 : 2.6;
  return (
    <>
      {brows && <Brows mood={mood} ly={ly} y={3.4} />}
      {SIDES.map((s) => (
        <g key={s} style={ease(lid < 0.2 ? 70 : 170, { transform: `scaleY(${lid})` })}>
          <circle cx={17 + s * 5.9} cy={12.4} r={5.3} fill="currentColor" />
          {dizzy && <Dizzy x={17 + s * 5.9} y={12.4} r={4} color={PUPIL} />}
          <g style={ease(200, { transform: `translate(${lx * 2.2}px, ${ly * 2}px)`, opacity: dizzy ? 0 : 1 })}>
            <circle cx={17 + s * 5.9} cy={12.4} r={pupil} fill={PUPIL} style={{ transition: "r 200ms ease" }} />
            <circle cx={17 + s * 5.9 + 0.9} cy={11.4} r={0.85} fill="currentColor" />
          </g>
        </g>
      ))}
    </>
  );
}

/** Two lit panels, an aerial, and square hands. */
function Robot({ lx, ly, lid, mood, act, grid }: Part) {
  // The frame's line and the panels lie on whole pixels.
  const line = grid.len(1.5);
  const [left, right, top, end] = [grid.side(-1, 9, 0) , grid.side(1, 9, 0), grid.y(5.6), grid.y(19.2)];
  const [w, h] = [grid.len(3.8, 2), grid.len(5.8, 2)];
  const happy = mood === "happy";
  return (
    <>
      <path d="M17 5.4V2.6" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <circle cx={17} cy={1.7} r={1.5} fill="var(--n-accent)" style={ease(200, { transform: act === "special" ? "scale(1.7)" : undefined })} />
      <rect x={left - line / 2} y={top - line / 2} width={right - left + line} height={end - top + line} rx={4.4} fill="none" stroke="currentColor" strokeWidth={line} />
      {SIDES.map((s) => (
        <g key={s} style={ease(200, { transform: `translate(${lx * 1.8 + (act === "special" ? s * -1 : 0)}px, ${ly * 1.6}px)` })}>
          <rect x={grid.side(s, 4, w)} y={grid.y(9.4)} width={w} height={h} rx={1.4} fill="var(--n-accent)" style={ease(110, { transform: `scaleY(${happy ? 0.55 : lid})` })} />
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

const SHAPES = {
  open: [".###.", "#####", "#####", "#####", "#####", ".###."],
  happy: [".....", "..#..", ".###.", "##.##", "#...#", "....."],
  wow: [".###.", "#...#", "#...#", "#...#", "#...#", ".###."],
  sleepy: [".....", ".....", ".....", "#####", "#####", "....."],
  shut: [".....", ".....", ".....", "#...#", ".###.", "....."],
  heart: [".....", "##.##", "#####", "#####", ".###.", "..#.."],
};
/** Eyes on an old screen: little squares that jump from one shape to another. */
function Pixel({ lx, ly, lid, shut, mood, act, grid }: Part) {
  const shape = shut || lid < 0.2 ? "shut" : act === "special" ? "heart" : mood === "happy" || act === "up" ? "happy" : mood === "surprised" ? "wow" : mood === "sleepy" ? "sleepy" : "open";
  // A square is a whole number of screen pixels, with a gap of one where there is room.
  const cell = grid.len(1.7);
  const gap = cell * grid.u >= 3 ? 1 / grid.u : 0;
  const [top, mouth] = [grid.y(6.6), grid.y(18.2)];
  const middle = grid.side(-1, 0, cell);
  const apart = Math.max(6, 3.25 * cell);
  // The bright dot in the eye moves by whole squares, as on such a screen.
  const [gx, gy] = [2 + Math.round(lx * 1.2), 2 + Math.round(ly * 1.2)];
  return (
    <>
      {SIDES.map((s) => (
        <g key={s} fill={shape === "heart" ? "#ff5d7d" : "currentColor"}>
          {SHAPES[shape].map((line, y) =>
            [...line].map((c, x) => c === "#" && !(shape === "open" && x === gx && (y === gy || y === gy + 1)) && <rect key={`${x}${y}`} x={grid.side(s, apart, 5 * cell) + x * cell} y={top + y * cell} width={cell - gap} height={cell - gap} rx={gap ? 0.2 : 0} />),
          )}
        </g>
      ))}
      <g fill="var(--n-accent)">
        {[-1, 0, 1].map((x) => (
          <rect key={x} x={middle + x * cell} y={mouth + (x && mood !== "surprised" ? -cell : 0)} width={cell - gap} height={cell - gap} rx={gap ? 0.2 : 0} />
        ))}
      </g>
    </>
  );
}
