// Recycle Bin icon: our own drawing of a glass bin, crisp at any size. A clear,
// slightly frosted cylinder seen a little from above: elliptical rim, vertical
// ribs, a specular streak down the left and light pooled at the base. Full: paper
// shows through the glass and crumpled sheets rise above the rim.
import { useId } from "react";

export function TrashIcon({ size, full, light }: { size: number; full: boolean; /** On light glass: smoked, so clear glass on clear glass can be seen. */ light?: boolean }) {
  const id = useId().replace(/:/g, "");
  const g = (n: string) => `${n}-${id}`;
  const u = (n: string) => `url(#${g(n)})`;
  // Body outline: rim ellipse at y 26 (rx 40, ry 9), base ellipse at y 114 (rx 33, ry 7).
  const body = "M24 26 L31 112 A33 7 0 0 0 97 112 L104 26 A40 9 0 0 1 24 26 Z";
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
      <defs>
        <linearGradient id={g("glass")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#dfe6ee" stopOpacity=".62" />
          <stop offset=".16" stopColor="#ffffff" stopOpacity=".5" />
          <stop offset=".45" stopColor="#e9eef4" stopOpacity=".26" />
          <stop offset=".82" stopColor="#d4dbe4" stopOpacity=".34" />
          <stop offset="1" stopColor="#b9c2cd" stopOpacity=".6" />
        </linearGradient>
        <linearGradient id={g("depth")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1220" stopOpacity=".05" />
          <stop offset="1" stopColor="#0b1220" stopOpacity=".2" />
        </linearGradient>
        <linearGradient id={g("rim")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset="1" stopColor="#c9d1db" stopOpacity=".9" />
        </linearGradient>
        <radialGradient id={g("inside")} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#5b6573" stopOpacity=".55" />
          <stop offset="1" stopColor="#8d97a5" stopOpacity=".35" />
        </radialGradient>
        <linearGradient id={g("streak")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset=".7" stopColor="#ffffff" stopOpacity=".25" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={g("pool")} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={g("clip")}>
          <path d={body} />
        </clipPath>
      </defs>

      {/* soft contact shadow */}
      <ellipse cx="64" cy="117" rx="36" ry="6" fill="#000" opacity=".18" />

      {/* the far wall inside the bin */}
      <ellipse cx="64" cy="26" rx="38" ry="8" fill={u("inside")} />

      {/* paper, seen through the glass */}
      {full && (
        <g clipPath={u("clip")} opacity=".8">
          <path d="M30 60 C40 50 56 56 64 50 C74 56 90 48 100 58 L97 112 A33 7 0 0 1 31 112 Z" fill="#f2f2ee" />
          <path d="M38 72 L52 80 M60 66 L66 78 M76 70 L88 64 M44 92 L58 96 M70 90 L84 98" stroke="#c4c5bf" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}

      {/* glass body */}
      <path d={body} fill={u("glass")} />
      <path d={body} fill={u("depth")} />

      {light && <path d={body} fill="#3d4a60" opacity=".3" />}

      {/* ribs, following the taper */}
      <g clipPath={u("clip")} stroke="#ffffff" strokeOpacity=".42" strokeWidth="1.6" strokeLinecap="round">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const t = (i + 1) / 8;
          const top = 24 + 80 * t;
          const bot = 31 + 66 * t;
          return <path key={i} d={`M${top} ${36 - 6 * Math.sin(Math.PI * t)} L${bot} ${110 + 6 * Math.sin(Math.PI * t)}`} />;
        })}
      </g>

      {/* light: a streak down the left, a pool at the base */}
      <path d="M33 34 L38 106" stroke={u("streak")} strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="64" cy="108" rx="22" ry="4" fill={u("pool")} />

      {/* paper rising above the rim */}
      {full && (
        <g strokeLinejoin="round">
          <path d="M58 28 L55 6 Q55 4 57 4 L80 7 Q82 7.4 81.6 9.4 L78 28 Z" fill="#fbfbf8" stroke="#b9bab3" strokeWidth="1.3" />
          <path d="M60 13 L77 15 M59.5 19 L76 21" stroke="#c9cac3" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M32 28 C29 19 38 12 46 15 C52 10 63 14 62 22 C65 26 62 29 59 29 Z" fill="#f4f4f1" stroke="#b4b5ae" strokeWidth="1.3" />
          <path d="M40 19 L45 24 M50 16 L52 23" stroke="#acada6" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M71 29 C70 21 79 16 86 19 C93 16 100 22 96 29 Z" fill="#efefeb" stroke="#b4b5ae" strokeWidth="1.3" />
        </g>
      )}

      {/* rim: a glass lip catching the light */}
      <ellipse cx="64" cy="26" rx="40" ry="9" fill="none" stroke={u("rim")} strokeWidth="4" />
      <path d="M26 24 A40 9 0 0 1 102 24" fill="none" stroke="#ffffff" strokeOpacity=".9" strokeWidth="1.3" />
      <path d={body} fill="none" stroke={light ? "#4d5a70" : "#8e98a6"} strokeOpacity={light ? 0.75 : 0.45} strokeWidth={light ? 2 : 1} />
      {light && <ellipse cx="64" cy="26" rx="42" ry="11" fill="none" stroke="#4d5a70" strokeOpacity=".6" strokeWidth="1.6" />}
    </svg>
  );
}
