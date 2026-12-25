// ARCHIVE. The "Orb" eyes as they were (24 and 25 December 2026): taken out of the
// picker and of the built app at the owner's wish. Whoever chose them has Normal.
// The Drop notch's own orb is another thing (views/parts/GlassBead.tsx) and stays.
//
// "Orb": two small balls of liquid glass for eyes. What is in them follows
// where they look, they blink like all the others, and glow with the music.
import type { CSSProperties } from "react";
import { GlassBead } from "../views/parts/GlassBead";
import { Brows, Closed, Dizzy, SIDES, ease, type Part } from "../views/notch/buddyParts";
import { useHost } from "../views/notch/ui";

export function OrbEyes({ lx, ly, lid, shut, mood, brows, act, listen, id, bright, dizzy }: Part) {
  const { reduce, dark } = useHost();
  const lit = !shut && !dizzy && (act === "special" || act === "up" || mood === "happy" || listen === "notes");
  const wide = mood === "surprised" ? 1.1 : 1;
  const [r, fast] = [5.7, lid < 0.2];
  const glow: CSSProperties = { transition: "opacity 700ms ease-in-out, transform 700ms var(--ease-out)", transformBox: "fill-box", transformOrigin: "center" };
  return (
    <>
      <defs>
        <radialGradient id={`halo${id}`}>
          {[[0, 0.5], [0.5, 0.36], [0.68, 0.15], [0.85, 0.04], [1, 0]].map(([at, o]) => <stop key={at} offset={at} stopColor="currentColor" stopOpacity={o} />)}
        </radialGradient>
      </defs>
      {brows && <Brows mood={mood} ly={ly} y={2.8} />}
      {SIDES.map((s) => {
        const x = 17 + s * 6.4, y = 12.7;
        return (
          <g key={s} style={ease(240, { transform: `translate(${lx * 1.6}px, ${ly * 1.4}px)` })}>
            <circle cx={x} cy={y} r={8.4} fill={`url(#halo${id})`} data-pulse style={{ ...glow, opacity: `calc(var(--n-bloom, 1) * ${lit ? 0.7 : bright ? 0.4 : 0.12})`, transform: `scale(${lit ? 1 : 0.86})` }} />
            <g style={{ ...ease(170, { transform: `scale(${wide}, ${wide * lid})`, opacity: shut ? 0 : 1 }), transition: `transform ${fast ? 95 : 260}ms ${fast ? "var(--ease-dip)" : "var(--ease-out)"}, opacity 160ms ease` }}>
              <foreignObject x={x - r} y={y - r} width={2 * r} height={2 * r}>
                <GlassBead gaze={[-lx * 1.6, -ly * 1.6]} stir={`${act}${mood}`} lit={lit} music={!!listen} light={!dark} still={reduce} seed={s < 0 ? 0 : 3} />
              </foreignObject>
              {/* Where it looks: a dark drop with a glint, deep in the glass. */}
              <g style={ease(220, { transform: `translate(${lx * 1.9}px, ${ly * 1.7}px)`, opacity: dizzy ? 0 : 1 })}>
                <circle cx={x} cy={y} r={mood === "surprised" ? 1.45 : 1.95} fill="#0b0d14" fillOpacity={0.86} style={{ transition: "r 200ms ease" }} />
                <circle cx={x - 0.65} cy={y - 0.7} r={0.62} fill="#fff" />
              </g>
            </g>
            {dizzy && <Dizzy x={x} y={y} r={3.5} width={0.95} />}
            <Closed x={x} y={12} w={3.4} shown={shut} color="currentColor" />
          </g>
        );
      })}
    </>
  );
}
