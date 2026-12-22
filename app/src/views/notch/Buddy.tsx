// The notch's little fellow in six designs. "Normal" is Face (Closed.tsx) as
// it always was; the others are drawn here, some with small hands. All blink
// and move by themselves at random, and while music plays they wear
// headphones and nod on the beat (beat.rs: the output level only; a steady
// nod when nothing can be heard). Every movement is a short transform between
// two poses; no code runs per frame, and nothing at all while it is not seen.
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { DEMO, ipc, onOwn } from "../../lib/ipc";
import type { EyesKind } from "../../lib/notch";
import { Guard } from "../parts/Guard";
import { Face, type Mood } from "./Closed";

export type BuddyProps = { kind: EyesKind; height: number; mood: Mood; look: [number, number]; brows: boolean; color?: string; lively: boolean; music: boolean };

type Act = "" | "wave" | "wave2" | "up" | "special";
const between = (a: number, b: number) => a + Math.random() * (b - a);

/** Blinks, glances and small acts, each at its own random time. */
function useIdle(lively: boolean): { blink: boolean; glance: [number, number]; act: Act } {
  const [blink, setBlink] = useState(false);
  const [glance, setGlance] = useState<[number, number]>([0, 0]);
  const [act, setAct] = useState<Act>("");
  useEffect(() => {
    if (!lively) return;
    const timers = new Set<number>();
    const after = (ms: number, f: () => void) => {
      const t = window.setTimeout(() => (timers.delete(t), f()), ms);
      timers.add(t);
    };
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
      timers.forEach(clearTimeout);
      setBlink(false);
      setGlance([0, 0]);
      setAct("");
    };
  }, [lively]);
  return { blink, glance, act };
}

/** Nods `el` on every beat, from side to side. */
function useNod(el: RefObject<SVGSVGElement | null>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    let side = 1;
    let heard = performance.now();
    const nod = (strength: number) => {
      side = -side;
      const s = 0.6 + 0.6 * strength;
      el.current?.animate([{ transform: "none" }, { transform: `translateY(${1.5 * s}px) rotate(${side * 4.5 * s}deg)`, offset: 0.32, easing: "cubic-bezier(.3,0,.3,1)" }, { transform: "none" }], { duration: 330, easing: "cubic-bezier(.2,.8,.3,1)" });
      el.current?.querySelectorAll<SVGElement>("[data-hand]").forEach((h) => {
        const mine = Number(h.dataset.hand) === side;
        if (mine) h.animate([{ transform: "none" }, { transform: `translateY(${-4.5 * s}px)`, offset: 0.3 }, { transform: "none" }], { duration: 300, easing: "ease-out" });
      });
    };
    void ipc.audioBeat(true);
    const un = onOwn<number>("beat", (b) => {
      heard = performance.now();
      nod(b);
    });
    // Nothing heard (the player is muted, or plays on another device): a calm
    // beat of its own, 100 a minute.
    const t = window.setInterval(() => performance.now() - heard > 1800 && nod(0.4), 600);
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

/** A design that cannot be drawn (or is not known here) is Normal instead. */
export function Buddy(p: BuddyProps) {
  return (
    <Guard name={`eyes "${p.kind}"`} reset={p.kind} fallback={<Face height={p.height} mood={p.mood} look={p.look} brows={p.brows} color={p.color} lively={p.lively} />}>
      <Drawn {...p} />
    </Guard>
  );
}

function Drawn({ kind, height, mood, look, brows, color, lively, music }: BuddyProps) {
  const head = useRef<SVGSVGElement>(null);
  const { blink, glance, act } = useIdle(lively && kind !== "normal");
  useNod(head, music && lively && !DEMO);
  const [lx, ly] = mood === "surprised" ? [0, 0] : look[0] || look[1] ? look : glance;
  const lid = blink ? 0.08 : mood === "sleepy" ? 0.45 : 1;
  // The headband goes where the brows are.
  const seen = brows && !music;
  const p: Part = { lx, ly, lid, mood, brows: seen, act };
  // The ones it always had, exactly as they were.
  if (kind === "normal" && !music) return <Face height={height} mood={mood} look={look} brows={brows} color={color} lively={lively} />;
  // Drawn 34 x 24 around the same middle as Face, with room for hands beside it.
  const wide = kind !== "normal";
  return (
    <svg ref={head} aria-hidden viewBox={wide ? "0 0 34 24" : "3.5 -1 27 24"} height={height * (wide ? 1.12 : 24 / 22)} className="block shrink-0 overflow-visible" style={{ color: color || undefined, transformOrigin: "50% 90%" }} data-eyes={kind}>
      <g>
        {music && <Phones kind={kind} />}
        {kind === "normal" ? (
          // The very same drawing: Face is an svg of its own, 22 x 22 at (6, 0).
          <g transform="translate(6 0)">
            <Face height={22} mood={mood} look={look} brows={seen} lively={lively} />
          </g>
        ) : (
          { wide: Wide, robot: Robot, cat: Cat, smiley: Smiley, glasses: Glasses }[kind](p)
        )}
      </g>
    </svg>
  );
}

function Phones({ kind }: { kind: EyesKind }) {
  const top = kind === "cat" ? 3.2 : 1.4;
  return (
    <g style={{ animation: "uis-notch-pop 260ms cubic-bezier(.3,1.5,.5,1) both", transformBox: "fill-box", transformOrigin: "50% 100%" }}>
      <path d={`M6.3 12.5C6.3 ${top - 2.6} 27.7 ${top - 2.6} 27.7 12.5`} fill="none" stroke="currentColor" strokeOpacity={0.85} strokeWidth={1.5} strokeLinecap="round" />
      <rect x={4.1} y={10.4} width={3.7} height={7.6} rx={1.8} fill="var(--n-accent)" />
      <rect x={26.2} y={10.4} width={3.7} height={7.6} rx={1.8} fill="var(--n-accent)" />
    </g>
  );
}

type Part = { lx: number; ly: number; lid: number; mood: Mood; brows: boolean; act: Act };

/** Two small hands: at rest, waving, or doing something of the design's own. */
function Hands({ act, special, square }: { act: Act; special?: [string, string]; square?: boolean }) {
  const pose = (side: -1 | 1): CSSProperties => {
    const waving = act === (side > 0 ? "wave" : "wave2");
    if (act === "special" && special) return ease(300, { transform: special[side < 0 ? 0 : 1] });
    return ease(280, { transform: waving ? "translateY(-8.5px)" : undefined });
  };
  return (
    <>
      {([-1, 1] as const).map((side) => (
        <g key={side} style={pose(side)}>
          <g style={{ animation: act === (side > 0 ? "wave" : "wave2") ? "uis-buddy-wave 340ms ease-in-out 3 alternate" : undefined, transformBox: "fill-box", transformOrigin: "50% 120%" }}>
            <rect data-hand={side} x={17 + side * 14.2 - 2.1} y={18} width={4.2} height={4.2} rx={square ? 1.1 : 2.1} fill="currentColor" style={{ transformBox: "fill-box" }} />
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
      {([-1, 1] as const).map((s) => (
        <path key={s} d={`M${17 + s * 5.9 - 3} ${y}q3 -1.7 6 0`} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" style={ease(260, { transform: `translateY(${lift + ly * 0.7}px) rotate(${mood === "sleepy" ? s * 9 : mood === "surprised" ? s * -5 : 0}deg)` })} />
      ))}
    </>
  );
}

/** Big white eyes whose pupils really look somewhere. */
function Wide({ lx, ly, lid, mood, brows, act }: Part) {
  const pupil = mood === "surprised" ? 1.7 : mood === "happy" ? 3 : 2.6;
  return (
    <>
      {brows && <Brows mood={mood} ly={ly} y={3.4} />}
      {([-1, 1] as const).map((s) => (
        <g key={s} style={ease(lid < 0.2 ? 70 : 170, { transform: `scaleY(${lid})` })}>
          <circle cx={17 + s * 5.9} cy={12.4} r={5.3} fill="currentColor" />
          <g style={ease(200, { transform: `translate(${lx * 2.2}px, ${ly * 2}px)` })}>
            <circle cx={17 + s * 5.9} cy={12.4} r={pupil} fill={PUPIL} style={{ transition: "r 200ms ease" }} />
            <circle cx={17 + s * 5.9 + 0.9} cy={11.4} r={0.85} fill="currentColor" />
          </g>
        </g>
      ))}
      <Hands act={act} special={["translate(6px, -3px)", "translate(-6px, -3px)"]} />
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
      {([-1, 1] as const).map((s) => (
        <g key={s} style={ease(200, { transform: `translate(${lx * 1.8 + (act === "special" ? s * -1 : 0)}px, ${ly * 1.6}px)` })}>
          <rect x={17 + s * 4 - 1.9} y={9.4} width={3.8} height={5.8} rx={1.4} fill="var(--n-accent)" style={ease(110, { transform: `scaleY(${happy ? 0.55 : lid})` })} />
        </g>
      ))}
      <Hands square act={act} />
    </>
  );
}

/** Ears that twitch, slit pupils, paws. */
function Cat({ lx, ly, lid, mood, act }: Part) {
  const slit = mood === "surprised" ? 2.2 : mood === "happy" ? 1.7 : 0.95;
  return (
    <>
      <path d="M7.4 7.2L8.3 .9q.1 -.7 .7 -.3L13.6 4.4z" fill="currentColor" style={ease(150, { transformOrigin: "60% 100%", transform: act === "special" ? "rotate(-14deg)" : undefined })} />
      <path d="M26.6 7.2L25.7 .9q-.1 -.7 -.7 -.3L20.4 4.4z" fill="currentColor" style={ease(150, { transformOrigin: "40% 100%", transform: act === "special" || act === "up" ? "rotate(12deg)" : undefined })} />
      {([-1, 1] as const).map((s) => (
        <g key={s} style={ease(lid < 0.2 ? 70 : 170, { transform: `scaleY(${lid}) rotate(${s * -6}deg)` })}>
          <ellipse cx={17 + s * 5.7} cy={12.8} rx={4.6} ry={4.5} fill="currentColor" />
          <ellipse cx={17 + s * 5.7} cy={12.8} rx={slit} ry={3.5} fill={PUPIL} style={{ ...ease(200), transition: "rx 220ms ease, transform 200ms ease", transform: `translate(${lx * 2}px, ${ly}px)` }} />
        </g>
      ))}
      <path d="M15.9 17.6h2.2L17 18.8z" fill="var(--n-accent)" stroke="var(--n-accent)" strokeWidth={0.8} strokeLinejoin="round" />
      <Hands act={act} />
    </>
  );
}

/** Always in a good mood: curved eyes, a smile, warm cheeks. */
function Smiley({ lx, ly, lid, mood, act }: Part) {
  const open = mood === "surprised" || act === "up";
  return (
    <>
      <g style={ease(220, { transform: `translate(${lx * 2.6}px, ${ly * 1.8}px)` })}>
        {([-1, 1] as const).map((s) => (
          <g key={s}>
            <path d={`M${17 + s * 5.6 - 3.3} 11.8c1 -4.2 5.6 -4.2 6.6 0`} fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" style={ease(160, { opacity: open ? 0 : 1, transform: `scaleY(${mood === "sleepy" ? -0.45 : Math.max(0.25, lid)})` })} />
            <circle cx={17 + s * 5.6} cy={10.4} r={2.7} fill="currentColor" style={ease(160, { opacity: open ? 1 : 0 })} />
            <ellipse cx={17 + s * 8.6} cy={15.6} rx={1.9} ry={1.2} fill="#ff7d92" opacity={0.85} />
          </g>
        ))}
        <path d="M14.4 15.4q2.6 2.9 5.2 0" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" style={ease(200, { transform: open ? "scale(.7,1.5)" : undefined })} />
      </g>
      <Hands act={act} special={["translate(4px, -5px)", "translate(-4px, -5px)"]} />
    </>
  );
}

/** Clever: round glasses it pushes up now and then. */
function Glasses({ lx, ly, lid, mood, brows, act }: Part) {
  return (
    <>
      {brows && <Brows mood={mood} ly={ly} y={3.2} />}
      {([-1, 1] as const).map((s) => (
        <g key={s} style={ease(200, { transform: `translate(${lx * 2}px, ${ly * 1.7}px)` })}>
          <rect x={17 + s * 6.1 - 1.9} y={9.2} width={3.8} height={6.4} rx={1.9} fill="currentColor" style={ease(lid < 0.2 ? 70 : 170, { transform: `scale(${mood === "surprised" ? 1.15 : 1}, ${lid})` })} />
        </g>
      ))}
      <g style={ease(260, { transform: act === "special" ? "translateY(-1.3px)" : undefined })}>
        {([-1, 1] as const).map((s) => (
          <circle key={s} cx={17 + s * 6.1} cy={12.4} r={5.1} fill="var(--n-accent)" fillOpacity={0.16} stroke="var(--n-accent)" strokeWidth={1.5} />
        ))}
        <path d="M15.9 11.8q1.1 -1 2.2 0" fill="none" stroke="var(--n-accent)" strokeWidth={1.5} strokeLinecap="round" />
      </g>
      <Hands act={act} special={["none", "translate(-3.6px, -5.4px)"]} />
    </>
  );
}
