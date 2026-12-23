// One icon of the dock in the look someone chose: its colours, the shape it is
// cut to, what is under it, and how it comes in. Drawn once at its largest size
// and only scaled after that, so magnification costs what it always did.
import type { CSSProperties, ReactNode } from "react";
import { superellipse, type IconLook, type IconShape } from "../../lib/dock";
import type { IconFit } from "../../lib/icons";

const FILTERS: Record<IconLook["look"], string> = {
  own: "", soft: "saturate(.7) brightness(1.07)", vivid: "saturate(1.45) contrast(1.05)", mono: "grayscale(1) contrast(1.06)", tint: "grayscale(1) contrast(1.05)", glass: "",
};
const PLATE = {
  light: "linear-gradient(180deg,#ffffff,#e6e9ef)",
  dark: "linear-gradient(180deg,#43454e,#26272d)",
  glass: "linear-gradient(160deg,rgba(255,255,255,.42),rgba(255,255,255,.14) 55%,rgba(255,255,255,.24))",
};
const ROUND: Partial<Record<IconShape, string>> = { rounded: "24%", circle: "50%", leaf: "50% 15% 50% 15%" };
const cut = (shape: IconShape, size: number): CSSProperties => (shape === "squircle" ? { clipPath: `path("${superellipse(size)}")` } : { borderRadius: ROUND[shape], overflow: "hidden" });

/** How much of its shape a free-standing icon fills. */
const INSIDE = 0.68;

/** How long and on which curve icons arrive. */
const ARRIVE: Record<Exclude<IconLook["appear"], "none">, string> = { rise: "560ms cubic-bezier(.2,1.1,.35,1)", drop: "720ms ease-out", pop: "480ms ease-out", fade: "460ms ease-out" };

export function IconArt({ src, node, size, fit, scale, icons, dark, delay = 0, reduce, wait }: {
  /** A picture, or a drawing of our own (the Recycle Bin). */
  src: string | null; node?: ReactNode; size: number; fit: IconFit; scale: number; icons: IconLook; dark: boolean; delay?: number; reduce?: boolean;
  /** Not yet: nothing to see, and its arrival has not begun. */
  wait?: boolean;
}) {
  const k = fit.k * scale;
  const place = (z = 1): string | undefined => (z * k !== 1 || fit.dx || fit.dy ? `translate(${fit.dx * z * scale * size}px, ${fit.dy * z * scale * size}px) scale(${k * z})` : undefined);
  const full: CSSProperties = { position: "absolute", inset: 0, width: size, height: size };
  const art = (style: CSSProperties) => (src ? <img src={src} width={size} height={size} draggable={false} alt="" style={{ ...full, ...style }} /> : <span style={{ ...full, ...style }}>{node}</span>);
  // Glass always has a shape: there is nothing to see through otherwise.
  const shape: IconShape = icons.look === "glass" && icons.shape === "own" ? "squircle" : icons.shape;
  const color = FILTERS[icons.look];
  const depth = { own: "drop-shadow(0 1px 2px rgba(0,0,0,.25))", flat: "", lifted: `drop-shadow(0 ${(size * 0.045).toFixed(1)}px ${(size * 0.06).toFixed(1)}px rgba(0,0,0,.38))`, glow: !src ? "drop-shadow(0 1px 2px rgba(0,0,0,.25))" : icons.look === "tint" ? `drop-shadow(0 ${(size * 0.04).toFixed(1)}px ${(size * 0.08).toFixed(1)}px var(--uis-accent))` : "" }[icons.depth];
  const tint = icons.look === "tint";
  const veil = (style: CSSProperties) => <span style={{ ...full, background: "var(--uis-accent)", mixBlendMode: "color", ...style }} />;
  const body =
    shape === "own" ? (
      <span style={{ ...full, isolation: "isolate" }}>
        {art({ filter: color || undefined, transform: place() })}
        {tint && src && veil({ transform: place(), maskImage: `url("${src}")`, maskSize: "100% 100%" })}
      </span>
    ) : (
      <span style={{ ...full, transform: scale !== 1 ? `scale(${scale})` : undefined }}>
        <span style={{ ...full, ...cut(shape, size), isolation: "isolate", background: icons.look === "glass" ? PLATE.glass : fit.solid ? undefined : dark ? PLATE.dark : PLATE.light }}>
          {/* A tile of its own fills the shape to its rim; anything else stands inside. */}
          {art({ filter: color || undefined, transform: `translate(${(fit.dx / fit.k) * inner(fit, icons.look) * size}px, ${(fit.dy / fit.k) * inner(fit, icons.look) * size}px) scale(${inner(fit, icons.look)})` })}
          {tint && veil({})}
          <span style={{ ...full, borderRadius: ROUND[shape], boxShadow: shape === "squircle" ? undefined : `inset 0 0 0 ${Math.max(0.5, size / 128)}px rgba(255,255,255,${icons.look === "glass" ? 0.5 : dark ? 0.16 : 0.35})` }} />
        </span>
      </span>
    );
  return (
    <span className="block" style={{ position: "relative", width: size, height: size, opacity: wait ? 0 : undefined, transformOrigin: icons.appear === "pop" ? "50% 80%" : undefined, animation: icons.appear === "none" || reduce || wait ? undefined : `uis-dock-${icons.appear} ${ARRIVE[icons.appear]} ${delay}ms backwards` }}>
      {icons.depth === "glow" && src && icons.look !== "tint" && <img src={src} width={size} height={size} draggable={false} alt="" style={{ ...full, filter: `blur(${(size * 0.09).toFixed(1)}px) ${icons.look === "mono" ? "grayscale(1)" : "saturate(1.7)"}`, opacity: dark ? 0.8 : 0.65, transform: `translateY(${(size * 0.05).toFixed(1)}px) ${place(shape === "own" ? 1 : 0.95) ?? ""}` }} />}
      <span style={{ ...full, filter: depth || undefined }}>{body}</span>
    </span>
  );
}
/** The picture's scale inside a shape: over the rim, or well inside it. */
const inner = (fit: IconFit, look: IconLook["look"]) => (fit.solid && look !== "glass" ? (fit.k / 0.92) * 1.06 : (fit.k / 0.92) * (fit.solid ? 0.76 : INSIDE));

const drawn = (inside: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${inside}</svg>`)}`;
/** Four little pictures of our own to show a look with: two tiles, two free. */
export const SAMPLES: { src: string; fit: IconFit }[] = [
  { src: drawn('<defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#59b7ff"/><stop offset="1" stop-color="#1e6fe0"/></linearGradient></defs><rect x="6" y="6" width="116" height="116" rx="27" fill="url(#a)"/><path d="M34 46h22l8 8h30v36H34z" fill="#fff"/>'), fit: { k: 1.014, dx: 0, dy: 0, solid: true } },
  { src: drawn('<defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="#ffb24d"/><stop offset="1" stop-color="#ef5a3c"/></linearGradient></defs><circle cx="64" cy="64" r="56" fill="url(#b)"/><path d="M52 40l36 24-36 24z" fill="#fff"/>'), fit: { k: 1.05, dx: 0, dy: 0, solid: false } },
  { src: drawn('<path d="M64 10l15 35 38 4-29 25 9 37-33-20-33 20 9-37L11 49l38-4z" fill="#8b5cf6"/><path d="M64 10l15 35 38 4-29 25 9 37-33-20z" fill="#6d3fe0"/>'), fit: { k: 1.1, dx: 0, dy: 0.02, solid: false } },
  { src: drawn('<rect x="6" y="6" width="116" height="116" rx="27" fill="#1f9d6b"/><path d="M36 74c12-34 44-34 56 0" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/><circle cx="64" cy="82" r="9" fill="#fff"/>'), fit: { k: 1.014, dx: 0, dy: 0, solid: true } },
];
