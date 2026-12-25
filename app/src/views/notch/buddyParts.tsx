// What every design of the little fellow is made of (Buddy.tsx, Creatures.tsx).
import type { CSSProperties } from "react";
import type { Mood } from "./Closed";
import { spiral } from "../../lib/poke";
import type { Grid } from "../../lib/crisp";

export type Act = "" | "wave" | "wave2" | "up" | "special";
/** With music: eyes closed, a hand on one headphone or both, notes in the air. */
export type Listen = "" | "shut" | "left" | "right" | "both" | "notes";
export type Part = { lx: number; ly: number; lid: number; shut: boolean; mood: Mood; brows: boolean; act: Act; listen: Listen; id: string; own: boolean; bright: boolean; dizzy: boolean; /** The pixels it is drawn on. */ grid: Grid };

export const ease = (ms: number, extra?: CSSProperties): CSSProperties => ({ transition: `transform ${ms}ms var(--ease-spring), opacity 160ms ease`, transformBox: "fill-box", transformOrigin: "center", ...extra });
/** Pupils are the colour of what is behind the eyes (Notch.tsx: dark, or white on a light notch). */
export const PUPIL = "var(--n-pupil, #141419)";
/** What is drawn in a coloured eye or face is dark on every notch. */
export const INK = "#15161d";
export const SIDES = [-1, 1] as const;

export function Brows({ mood, ly, y = 4 }: { mood: Mood; ly: number; y?: number }) {
  const lift = mood === "surprised" ? -1.6 : mood === "sleepy" ? 1.6 : 0;
  return (
    <>
      {SIDES.map((s) => (
        <path key={s} d={`M${17 + s * 5.9 - 3} ${y}q3 -1.7 6 0`} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" style={ease(260, { transform: `translateY(${lift + ly * 0.7}px) rotate(${mood === "sleepy" ? s * 9 : mood === "surprised" ? s * -5 : 0}deg)` })} />
      ))}
    </>
  );
}

const SPIRAL = spiral(1);
/** A dizzy eye: a spiral that turns while they are (a few seconds). */
export function Dizzy({ x, y, r, color = "currentColor", width = 1.35 }: { x: number; y: number; r: number; color?: string; width?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r})`}>
      <path d={SPIRAL} fill="none" stroke={color} strokeWidth={width / r} strokeLinecap="round" strokeLinejoin="round" style={{ animation: "uis-buddy-spin 900ms linear infinite" }} />
    </g>
  );
}

/** An eye that is calmly closed: a soft curve that comes as the eye goes. */
export function Closed({ x, y, w, shown, color }: { x: number; y: number; w: number; shown: boolean; color: string }) {
  return <path d={`M${x - w} ${y}q${w} ${w * 0.85} ${2 * w} 0`} fill="none" stroke={color} strokeWidth={1.35} strokeLinecap="round" style={{ opacity: shown ? 1 : 0, transition: "opacity 160ms ease" }} />;
}
