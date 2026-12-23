// The little fellow's hands. Each is put together from small shapes: a palm,
// four fingers of two parts each and a thumb, with soft joints. They are away
// most of the time and come for something: a wave, a hold of the headphones, or
// what the design does with them.
import type { CSSProperties } from "react";

/** open: a wave; hold: the fingers bend over a headphone; point: one finger. */
export type HandPose = "open" | "hold" | "point" | "fist";
export type HandKind = "hand" | "paw" | "claw" | "pixel" | "mitt";

/** Foot of each finger on the palm, how it leans, how long it is. */
const FINGERS = [
  [-1.55, -1, -15, 2.7],
  [-0.52, -1.5, -5, 3.3],
  [0.56, -1.5, 5, 3.15],
  [1.56, -1.05, 15, 2.5],
] as const;
/** How far the two parts of finger `i` bend, in degrees. */
const BEND: Record<HandPose, (i: number) => [number, number]> = {
  open: () => [0, 0],
  hold: (i) => [-16 + i * 3, -46],
  point: (i) => (i === 1 ? [0, 0] : [i < 1 ? -10 : 8, 158]),
  fist: () => [0, 160],
};
const THUMB: Record<HandPose, number> = { open: -58, hold: -84, point: -20, fist: -18 };
const soft: CSSProperties = { transition: "transform 260ms cubic-bezier(.3,1.25,.45,1)" };

/** Drawn around the middle of its palm, for the right side of the picture. */
export function HandShape({ kind, pose, fill, line }: { kind: HandKind; pose: HandPose; fill: string; line: string }) {
  const skin = { fill, stroke: line, strokeWidth: 0.5, strokeLinejoin: "round" as const, paintOrder: "stroke" };
  if (kind === "paw")
    return (
      <g {...skin}>
        <path d="M0 2.4C-2.3 2.4-3-.1-1.9-1.4-1.2-2.2 1.2-2.2 1.9-1.4 3-.1 2.3 2.4 0 2.4z" />
        {[[-1.9, -2, -18], [-0.65, -2.9, -6], [0.65, -2.9, 6], [1.9, -2, 18]].map(([x, y, r], i) => <ellipse key={i} rx={0.78} ry={1.05} style={{ ...soft, transform: `translate(${x}px, ${y + (pose === "hold" ? 0.7 : 0)}px) rotate(${r}deg)` }} />)}
        <path d="M0 1.5C-1.2 1.6-1.4.2-.7-.3-.3-.6.3-.6.7-.3 1.4.2 1.2 1.6 0 1.5z" fill="#ff9db8" stroke="none" />
      </g>
    );
  if (kind === "claw")
    // Three steel fingers on a wrist joint.
    return (
      <g {...skin}>
        <rect x={-1.1} y={0.6} width={2.2} height={2.2} rx={0.5} />
        {[-34, 0, 34].map((r) => (
          <g key={r} style={{ ...soft, transform: `rotate(${pose === "open" ? r : r * 0.55}deg)` }}>
            <rect x={-0.62} y={-2.3} width={1.24} height={2.7} rx={0.45} />
            <g style={{ ...soft, transform: `translate(0, -2.1px) rotate(${pose === "open" ? -r * 0.5 : pose === "hold" ? -38 : -r * 1.6}deg)` }}>
              <path d="M-.62.1V-1.6L0-2.5.62-1.6V.1z" />
            </g>
          </g>
        ))}
        <circle r={1.15} cy={0.2} />
        <circle r={0.45} cy={0.2} fill="var(--n-accent)" stroke="none" />
      </g>
    );
  if (kind === "pixel") {
    const rows = pose === "open" ? ["#.#.#", "#.#.#", "#####", "####.", ".###."] : [".....", "###..", "#####", "#####", ".###."];
    return <g fill={fill}>{rows.flatMap((r, y) => [...r].map((c, x) => c === "#" && <rect key={`${x}${y}`} x={(x - 2.5) * 1.15 + 0.06} y={(y - 3.2) * 1.15 + 0.06} width={1.03} height={1.03} rx={0.18} />))}</g>;
  }
  if (kind === "mitt")
    return (
      <g {...skin}>
        <path d="M-1.7 2.9C-2.5 1-2.4-1.6-.9-2.5.6-3.3 2.2-2.3 2.3-.5 2.4 1 1.7 2.3 1.5 3.1.9 2.6.5 2.6 0 3-.5 2.5-1.2 2.5-1.7 2.9z" />
        <path d="M-1.5.3C-2.9-.1-3.3-1-2.7-1.6-2.2-2.1-1.5-1.6-1.3-.8z" />
      </g>
    );
  return (
    <g {...skin}>
      <rect x={-1.15} y={1} width={2.3} height={1.9} rx={0.7} />
      {/* The thumb, on the side of the head. */}
      <g style={{ ...soft, transform: `translate(-1.5px, 0.7px) rotate(${THUMB[pose]}deg)` }}>
        <rect x={-0.62} y={-1.75} width={1.24} height={2.2} rx={0.62} />
        <g style={{ ...soft, transform: `translate(0, -1.45px) rotate(${pose === "hold" ? 24 : 12}deg)` }}>
          <rect x={-0.58} y={-1.35} width={1.16} height={1.8} rx={0.58} />
        </g>
      </g>
      {FINGERS.map(([x, y, lean, long], i) => {
        const [low, up] = BEND[pose](i);
        return (
          <g key={i} style={{ ...soft, transform: `translate(${x}px, ${y}px) rotate(${lean + low}deg)` }}>
            <rect x={-0.56} y={-long * 0.56} width={1.12} height={long * 0.56 + 0.7} rx={0.56} />
            <g style={{ ...soft, transform: `translate(0, ${-long * 0.5}px) rotate(${up}deg)` }}>
              <rect x={-0.53} y={-long * 0.5} width={1.06} height={long * 0.5 + 0.5} rx={0.53} />
            </g>
          </g>
        );
      })}
      <path d="M-2.1-.3C-2.1-1.3-1.4-1.8-.6-1.8H.7C1.6-1.8 2.2-1.2 2.2-.3 2.2 1.2 1.4 2.1 0 2.1S-2.1 1.1-2.1-.3z" />
      <path d="M-1.1.6Q0 1.3 1.2.4" fill="none" strokeWidth={0.3} strokeOpacity={0.55} strokeLinecap="round" />
    </g>
  );
}
