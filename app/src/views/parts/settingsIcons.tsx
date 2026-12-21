// Settings page icons: UI System's own art (queued item D). A white glyph on a
// coloured rounded tile with a soft top light, drawn in a 20 x 20 grid so it reads
// at 20 px in the sidebar and 44 px in a page header. Nothing here is copied from
// Apple: the shapes are plain geometry (a gear made from its teeth, bars, tiles,
// brackets, a half-filled circle, a ball with motion trails).

import type { ReactNode } from "react";

/** A gear: `teeth` flat-topped teeth around a ring, with a round hole. */
function gearPath(cx: number, cy: number, rOut: number, rIn: number, teeth: number, hole: number): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  const half = step * 0.22; // half the tooth's top
  const flank = step * 0.08; // how much the tooth narrows to its top
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    const p = (r: number, t: number) => `${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`;
    pts.push(p(rIn, a - half - flank * 2), p(rOut, a - half), p(rOut, a + half), p(rIn, a + half + flank * 2));
  }
  const ring = `M${pts.join("L")}Z`;
  const h = `M${cx - hole} ${cy}a${hole} ${hole} 0 1 0 ${hole * 2} 0a${hole} ${hole} 0 1 0 ${-hole * 2} 0Z`;
  return ring + h;
}

const S = { fill: "none", stroke: "#fff", strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const GLYPHS: Record<string, ReactNode> = {
  // A gear.
  general: <path fillRule="evenodd" d={gearPath(10, 10, 7.2, 5.3, 9, 2.4)} />,
  // Three looks, fanned like cards.
  packs: (
    <>
      <rect x="2.6" y="5.6" width="9.4" height="11" rx="2" transform="rotate(-12 7.3 11.1)" opacity=".45" />
      <rect x="5.3" y="4.3" width="9.4" height="11" rx="2" opacity=".72" />
      <rect x="8" y="3" width="9.4" height="11" rx="2" />
      <circle cx="12.7" cy="7.4" r="1.6" fill="#000" opacity=".22" />
    </>
  ),
  // The dock: a glass slab with three icons standing on it.
  dock: (
    <>
      <rect x="2" y="12.4" width="16" height="4.6" rx="2" opacity=".55" />
      <rect x="4" y="8.6" width="3.6" height="3.6" rx="1" />
      <rect x="8.2" y="8.6" width="3.6" height="3.6" rx="1" />
      <rect x="12.4" y="8.6" width="3.6" height="3.6" rx="1" />
      <circle cx="10" cy="15.2" r=".8" fill="#000" opacity=".3" />
    </>
  ),
  // A screen with the bar across its top.
  topbar: (
    <>
      <rect x="2.6" y="3.6" width="14.8" height="12.8" rx="2.6" opacity=".42" />
      <path d="M2.6 6.2a2.6 2.6 0 0 1 2.6-2.6h9.6a2.6 2.6 0 0 1 2.6 2.6v1.8H2.6Z" />
      <circle cx="14.6" cy="5.8" r=".75" fill="#000" opacity=".3" />
      <rect x="4.4" y="5.05" width="4.4" height="1.5" rx=".75" fill="#000" opacity=".3" />
    </>
  ),
  // The notch: a shape flowing out of the screen edge, with two eyes.
  notch: (
    <>
      <rect x="2.6" y="3.6" width="14.8" height="12.8" rx="2.6" opacity=".42" />
      <path d="M4.2 3.6h11.6c-1.1 0-1.5.7-1.5 1.7v1.5c0 1.8-1 2.8-2.7 2.8H8.4c-1.7 0-2.7-1-2.7-2.8V5.3c0-1-.4-1.7-1.5-1.7Z" />
      <rect x="8.1" y="5.4" width="1.2" height="2.2" rx=".6" fill="#000" opacity=".4" />
      <rect x="10.7" y="5.4" width="1.2" height="2.2" rx=".6" fill="#000" opacity=".4" />
    </>
  ),
  // The bar, and a panel dropping from its right end.
  topright: (
    <>
      <rect x="2.4" y="3" width="15.2" height="2.6" rx="1.3" opacity=".6" />
      <rect x="8.6" y="7.2" width="9" height="9.8" rx="2.2" />
      <rect x="10.4" y="9.4" width="5.4" height="1.6" rx=".8" fill="#000" opacity=".3" />
      <rect x="10.4" y="12.4" width="3.6" height="1.6" rx=".8" fill="#000" opacity=".3" />
    </>
  ),
  // Four corner brackets and the pointer's spot in one of them.
  corners: (
    <>
      <path d="M3.2 7.2V5a1.8 1.8 0 0 1 1.8-1.8h2.2M12.8 3.2H15a1.8 1.8 0 0 1 1.8 1.8v2.2M16.8 12.8V15a1.8 1.8 0 0 1-1.8 1.8h-2.2M7.2 16.8H5A1.8 1.8 0 0 1 3.2 15v-2.2" {...S} strokeWidth="1.7" />
      <circle cx="14" cy="14" r="1.6" />
      <rect x="7.2" y="7.2" width="5.6" height="5.6" rx="1.4" opacity=".45" />
    </>
  ),
  // Light and dark: a circle, half filled.
  appearance: (
    <>
      <circle cx="10" cy="10" r="6.4" {...S} strokeWidth="1.5" />
      <path d="M10 3.6a6.4 6.4 0 0 0 0 12.8Z" />
    </>
  ),
  // A ball and its motion trail.
  motion: (
    <>
      <circle cx="13.4" cy="10" r="3.6" />
      <rect x="2.8" y="6.7" width="6" height="1.6" rx=".8" opacity=".45" />
      <rect x="1.8" y="9.2" width="7.4" height="1.6" rx=".8" opacity=".75" />
      <rect x="2.8" y="11.7" width="6" height="1.6" rx=".8" opacity=".45" />
    </>
  ),
  // Home: four module tiles, one lit.
  home: (
    <>
      <rect x="2.6" y="2.6" width="6.4" height="6.4" rx="1.7" />
      <rect x="11" y="2.6" width="6.4" height="6.4" rx="1.7" opacity=".55" />
      <rect x="2.6" y="11" width="6.4" height="6.4" rx="1.7" opacity=".55" />
      <rect x="11" y="11" width="6.4" height="6.4" rx="1.7" opacity=".55" />
    </>
  ),
  // The search launcher: a lens with a spark.
  // A picture with a play sign: hills under a sun, moving.
  wallpaper: (
    <>
      <rect x="2.4" y="3.6" width="15.2" height="12.8" rx="2.8" opacity=".42" />
      <circle cx="13.6" cy="7.3" r="1.7" />
      <path d="M2.4 13.2c2.2-2.6 4-3.2 5.8-1.6 1.6 1.4 2.9 1.5 4.6.2 1.7-1.3 3.2-1.2 4.8.3v1.5a2.8 2.8 0 0 1-2.8 2.8H5.2a2.8 2.8 0 0 1-2.8-2.8Z" />
    </>
  ),
  launcher: (
    <>
      <path fillRule="evenodd" d="M8.6 2.8a5.8 5.8 0 1 1 0 11.6a5.8 5.8 0 0 1 0-11.6zm0 2.3a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7z" />
      <rect x="12.4" y="13.2" width="2.6" height="6.2" rx="1.3" transform="rotate(-45 13.7 16.3)" />
    </>
  ),
  // Information.
  about: (
    <>
      <circle cx="10" cy="5.6" r="1.5" />
      <rect x="8.8" y="8.4" width="2.4" height="7.6" rx="1.2" />
      <rect x="7.6" y="8.4" width="2.8" height="1.6" rx=".8" />
    </>
  ),
};

/** A page's tile: rounded square (radius ~24 % of its size, like an app icon), its
 *  colour with a light from above and a hairline rim, the glyph in white. */
export function PageTile({ id, color, size, shadow }: { id: string; color: string; size: number; shadow?: boolean }) {
  const glyph = Math.round(size * (size > 30 ? 0.64 : 0.72));
  return (
    <span
      className="flex shrink-0 items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        background: `linear-gradient(180deg, rgba(255,255,255,.30), rgba(255,255,255,0) 58%), linear-gradient(0deg, rgba(0,0,0,.10), rgba(0,0,0,0) 40%), ${color}`,
        boxShadow: `inset 0 ${size > 30 ? 1 : 0.5}px 0 rgba(255,255,255,.42), inset 0 0 0 0.5px rgba(0,0,0,.18)${shadow ? ", 0 3px 10px rgba(0,0,0,.22)" : ""}`,
      }}
    >
      <svg width={glyph} height={glyph} viewBox="0 0 20 20" fill="#fff" aria-hidden style={{ filter: size > 30 ? "drop-shadow(0 0.5px 0.6px rgba(0,0,0,.18))" : undefined }}>
        {GLYPHS[id]}
      </svg>
    </span>
  );
}
