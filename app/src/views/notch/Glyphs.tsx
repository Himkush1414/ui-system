// Small drawings of the notch's shapes and of how its pages can be arranged,
// for the two choices at the top of its settings. Our own, from boxes only.
import { outline, shapeFor, styleOf, presetsOf, type NotchIcons, type NotchStyle } from "../../lib/notch";

/** The shape itself, closed (solid) and open (soft), under a screen's edge. */
export function ShapeGlyph({ id }: { id: NotchStyle }) {
  const room = { width: 1920, height: 1080 };
  const l = { style: id, size: presetsOf(id)[1].size, fit: true, curves: 1, need: id === "side" ? 210 : 0, scale: 1 };
  const [closed, open] = [shapeFor("closed", l, room), shapeFor("open", l, room)];
  // Closed a little larger than it is beside the open one, so that it can be told.
  const path = (s: typeof closed, k: number, top: number) => `M${outline({ ...s, cx: 0, y: 0 }).map(([x, y]) => `${(43 + x * k).toFixed(2)} ${(top + y * k).toFixed(2)}`).join("L")}Z`;
  const top = styleOf(id).hangs ? 1 : 4.5;
  return (
    <svg viewBox="0 0 86 34" className="block h-[34px] w-full" aria-hidden>
      <path d={path(open, 0.094, top)} fill="currentColor" opacity={0.26} />
      <path d={path(closed, 0.235, top)} fill="currentColor" />
      <path d="M0 .75H86" stroke="currentColor" strokeWidth={1.5} opacity={0.5} />
    </svg>
  );
}

/** Where the pages' icons are (solid), and the page (soft). */
export function LayoutGlyph({ icons }: { icons: NotchIcons }) {
  const dots = (n: number, x: number, y: number, dx: number, dy: number, s = 3.4) => Array.from({ length: n }, (_, i) => <rect key={`${x},${y},${i}`} x={x + i * dx} y={y + i * dy} width={s} height={s} rx={s * 0.32} opacity={i ? 0.75 : 1} />);
  const page = (x: number, y: number, w: number, h: number) => <rect x={x} y={y} width={w} height={h} rx={2.6} opacity={0.3} />;
  return (
    <svg viewBox="0 0 64 34" className="block h-[34px] w-full" fill="currentColor" aria-hidden>
      <rect x={0.75} y={0.75} width={62.5} height={32.5} rx={6} fill="none" stroke="currentColor" strokeWidth={1.2} opacity={0.38} />
      {icons === "top" && <>{dots(8, 6, 5, 7, 0)}{page(6, 12, 52, 16)}</>}
      {icons === "side" && <>{dots(4, 6, 5.5, 0, 6.4)}{dots(4, 12, 5.5, 0, 6.4)}{page(20, 5.5, 38, 22.6)}</>}
      {icons === "below" && <>{page(6, 5.5, 52, 14)}{dots(6, 13.5, 24, 6.8, 0)}</>}
      {icons === "board" && <>{dots(1, 6, 5.5, 0, 0, 4.4)}<rect x={13} y={6.2} width={18} height={3} rx={1.5} />{page(6, 13, 52, 15)}</>}
      {icons === "list" && <>{dots(4, 6, 5.5, 0, 6.4)}{[13, 9, 12, 8].map((w, i) => <rect key={i} x={11.6} y={6.2 + i * 6.4} width={w} height={2.2} rx={1.1} opacity={i ? 0.6 : 1} />)}{page(29, 5.5, 29, 22.6)}</>}
      {icons === "tiles" && [0, 1, 2].flatMap((r) => [0, 1, 2, 3, 4].map((c) => <rect key={`${r}${c}`} x={6 + c * 10.7} y={5 + r * 8.4} width={9.2} height={7} rx={2} opacity={r + c ? 0.5 : 1} />))}
      {icons === "bar" && <>{dots(3, 6, 5.5, 6, 0)}{dots(3, 45, 5.5, 5, 0)}<rect x={26} y={6.2} width={14} height={2.2} rx={1.1} opacity={0.6} />{page(6, 12, 28, 16)}{[0, 1, 2, 3].map((i) => <rect key={i} x={36 + (i % 2) * 11.4} y={12 + (i >> 1) * 8.4} width={10.4} height={7.4} rx={2.4} opacity={0.75} />)}</>}
      {icons === "arrows" && <>{[0, 1, 2].map((i) => <rect key={i} x={11 + i * 14.6} y={9} width={12.6} height={16} rx={2.6} opacity={i ? 0.45 : 0.9} />)}<path d="M7.6 14.6 5.4 17l2.2 2.4M56.4 14.6l2.2 2.4-2.2 2.4" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" /></>}
    </svg>
  );
}
