// The sky, drawn and gently moving: our own art. What it shows comes from the
// forecast's word (lib/weather.ts). It moves only while it is on the screen,
// and not at all with reduced motion.
import { useId } from "react";
import type { Art } from "../../lib/weather";

const CLOUD = "M17 47a11 11 0 0 1-1.6-21.9A15.5 15.5 0 0 1 45.2 22 12.6 12.6 0 0 1 47 47z";
const DROPS: [number, number][] = [[21, 0], [32, 0.45], [43, 0.2], [26.5, 0.75], [37.5, 0.95]];

export function SkyArt({ art, size, dark, still }: { art: Art; size: number; dark: boolean; still?: boolean }) {
  const id = useId().replace(/[^\w]/g, "");
  const url = (n: string) => `url(#${n}${id})`;
  const grey = art.clouds === 2 && (art.fall || art.bolt);
  const cloud = dark ? (grey ? ["#cfd6e4", "#8793ab"] : ["#ffffff", "#c3cde0"]) : grey ? ["#9dabc4", "#6b7a98"] : ["#c4d2ea", "#8fa3c8"];
  // Alone the light is large and in the middle; with clouds it looks out behind.
  const alone = !art.clouds && !art.fog;
  const [x, y, r] = alone ? [32, 32, 14] : [42, 21, 11.5];
  const drops = DROPS.slice(0, 3 + art.much);
  return (
    <svg className="uis-sky block shrink-0" data-still={still || undefined} width={size} height={size} viewBox="0 0 64 64" aria-hidden fill="none">
      <defs>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd75a" />
          <stop offset="1" stopColor="#ff9d2e" />
        </linearGradient>
        <linearGradient id={`m${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={dark ? "#fdf6d8" : "#8fa0d8"} />
          <stop offset="1" stopColor={dark ? "#c9d2f5" : "#5e6fb4"} />
        </linearGradient>
        <linearGradient id={`c${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={cloud[0]} />
          <stop offset="1" stopColor={cloud[1]} />
        </linearGradient>
      </defs>
      {art.light === "sun" && (
        <g>
          <g className="uis-sky-turn" style={{ transformOrigin: `${x}px ${y}px` }} stroke="#ffb63d" strokeWidth={alone ? 3.4 : 2.8} strokeLinecap="round">
            {Array.from({ length: 8 }, (_, i) => {
              const a = (i * Math.PI) / 4;
              const [from, to] = [r + (alone ? 5.5 : 4.2), r + (alone ? 10.5 : 7.6)];
              return <path key={i} d={`M${(x + Math.cos(a) * from).toFixed(2)} ${(y + Math.sin(a) * from).toFixed(2)}L${(x + Math.cos(a) * to).toFixed(2)} ${(y + Math.sin(a) * to).toFixed(2)}`} />;
            })}
          </g>
          <circle cx={x} cy={y} r={r} fill={url("s")} />
        </g>
      )}
      {art.light === "moon" && (
        <g>
          <path className="uis-sky-rock" style={{ transformOrigin: `${x}px ${y}px` }} transform={`translate(${x} ${y}) scale(${r / 11})`} d="M3.4-11.6A11.8 11.8 0 1 0 11.6 3.6 9.4 9.4 0 0 1 3.4-11.6z" fill={url("m")} />
          {(alone ? [[50, 15, 0], [55, 29, 1.1], [44, 25, 2]] : [[57, 14, 0], [22, 11, 1.2]]).map(([a, b, d]) => (
            <path key={a} className="uis-sky-star" style={{ transformOrigin: `${a}px ${b}px`, animationDelay: `${-d}s` }} d={`M${a} ${b - 3.4}q.5 2.9 3.4 3.4-2.9.5-3.4 3.4-.5-2.9-3.4-3.4 2.9-.5 3.4-3.4z`} fill={url("m")} />
          ))}
        </g>
      )}
      {art.clouds === 2 && !art.fall && !art.bolt && <path className="uis-sky-drift" style={{ animationDuration: "11s", animationDirection: "reverse" }} transform="translate(27 3) scale(.58)" d={CLOUD} fill={url("c")} opacity={0.6} />}
      {art.fall && (
        <g>
          {drops.map(([dx, at], i) =>
            art.fall === "rain" || (art.fall === "sleet" && i % 2) ? (
              <path key={i} className="uis-sky-rain" style={{ animationDelay: `${-at}s`, animationDuration: `${1.25 - 0.2 * art.much}s` }} d={`M${dx} 43l-2.6 8`} stroke={dark ? "#62b5ff" : "#2f86e0"} strokeWidth={3} strokeLinecap="round" />
            ) : (
              <circle key={i} className="uis-sky-snow" style={{ animationDelay: `${-at * 2.4}s` }} cx={dx} cy={45} r={2.3} fill={dark ? "#eaf3ff" : "#7fa6d8"} />
            ),
          )}
        </g>
      )}
      {art.clouds > 0 && <path className="uis-sky-drift" d={CLOUD} fill={url("c")} transform={art.fall || art.bolt ? "translate(0 -5)" : "translate(0 4)"} />}
      {art.bolt && <path className="uis-sky-bolt" d="M34.5 37.5 26 50h6.2l-2.7 9.8L40.5 46h-6.6l3.8-8.5z" fill="#ffc934" />}
      {art.fog &&
        [[14, 24, 36, 0], [10, 33, 44, 1.6], [18, 42, 32, 3]].map(([a, b, w, d]) => (
          <rect key={b} className="uis-sky-drift" style={{ animationDelay: `${-d}s` }} x={a} y={b - 2.3} width={w} height={4.6} rx={2.3} fill={url("c")} />
        ))}
    </svg>
  );
}
