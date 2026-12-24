// The app grid's sums (views/AppGrid.tsx): how many icons fit, where they lie on
// whole device pixels, which page a swipe ends on. Pure: appgrid.test.mjs.

export type GridMode = "box" | "full";
export type GridApp = { name: string; target: string };

export type Grid = {
  /** The panel: the whole screen, or a box in the middle of it. */
  box: { x: number; y: number; w: number; h: number; r: number };
  /** The page of icons inside it. */
  page: { x: number; y: number; w: number; h: number };
  cols: number;
  rows: number;
  cell: { w: number; h: number };
  icon: number;
  text: number;
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The grid on a screen of `w` x `h` CSS px at `scale`. `size` 0.8 .. 1.25: how
 *  large the icons are. */
export function gridFor(w: number, h: number, mode: GridMode, scale = 1, size = 1): Grid {
  const snap = (v: number) => Math.round(v * scale) / scale;
  const full = mode === "full";
  const bw = full ? w : snap(clamp(w * 0.5, Math.min(620, w - 32), Math.min(1120, w - 32)));
  const bh = full ? h : snap(clamp(bw / 1.35, Math.min(440, h - 32), h - 96));
  const box = { x: snap((w - bw) / 2), y: snap((h - bh) / 2), w: bw, h: bh, r: full ? 0 : 28 };
  // Room for the search above and the dots below.
  const [side, top, foot] = full ? [snap(w * 0.09), snap(clamp(h * 0.13, 84, 150)), snap(clamp(h * 0.1, 64, 120))] : [26, 78, 44];
  const [pw, ph] = [bw - 2 * side, bh - top - foot];
  const [wantW, wantH] = full ? [168 * size, 150 * size] : [108 * size, 110 * size];
  const cols = clamp(Math.floor(pw / wantW), 3, full ? 9 : 8);
  const rows = clamp(Math.floor(ph / wantH), 2, full ? 6 : 5);
  const cell = { w: Math.floor((pw / cols) * scale) / scale, h: Math.floor((ph / rows) * scale) / scale };
  const text = 12.5;
  // The name and its two gaps stay under the icon, whatever the size.
  const icon = snap(clamp((full ? 76 : 60) * size, 32, Math.min(cell.w * 0.72, cell.h - text * 1.3 - 22)));
  return { box, page: { x: snap(box.x + (bw - cell.w * cols) / 2), y: box.y + top, w: cell.w * cols, h: cell.h * rows }, cols, rows, cell, icon, text };
}

export const pagesOf = (count: number, g: Pick<Grid, "cols" | "rows">) => Math.max(1, Math.ceil(count / (g.cols * g.rows)));

/** One entry for each app and name, by name; what Windows lists twice, and the
 *  helpers that come with programs, are not apps to open. */
export function tidy(apps: GridApp[]): GridApp[] {
  const seen = new Set<string>();
  return apps
    .filter((a) => a.name.trim() && !/^(uninstall|remove|deinstall)\b|\b(uninstaller|readme|release notes|documentation|website)\b/i.test(a.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }))
    .filter((a) => !seen.has(a.name.toLowerCase()) && seen.add(a.name.toLowerCase()));
}

/** Letting go after a swipe of `dx` px at `v` px/ms: the page it goes to. A flick
 *  is enough, half a page is always enough, and it never leaves the ends. */
export function pageAfter(page: number, pages: number, dx: number, v: number, width: number): number {
  const far = dx + v * 180;
  const by = Math.abs(far) > width * 0.32 ? -Math.sign(far) : 0;
  return clamp(page + by, 0, pages - 1);
}

/** While it is held past the first or the last page it gives way a little. */
export function dragged(page: number, pages: number, dx: number, width: number): number {
  const past = (page === 0 && dx > 0) || (page === pages - 1 && dx < 0);
  return past ? Math.sign(dx) * width * 0.16 * (1 - Math.exp(-Math.abs(dx) / (width * 0.3))) : dx;
}

/** The place an arrow key goes to; pages follow each other. */
export function step(i: number, key: string, count: number, g: Pick<Grid, "cols" | "rows">): number {
  const per = g.cols * g.rows;
  const col = i % g.cols;
  const row = Math.floor((i % per) / g.cols);
  const page = Math.floor(i / per);
  let to = i;
  if (key === "ArrowRight") to = col === g.cols - 1 ? (page + 1) * per + row * g.cols : i + 1;
  else if (key === "ArrowLeft") to = col === 0 ? (page - 1) * per + row * g.cols + g.cols - 1 : i - 1;
  else if (key === "ArrowDown") to = row === g.rows - 1 ? i : i + g.cols;
  else if (key === "ArrowUp") to = row === 0 ? i : i - g.cols;
  else if (key === "Home") to = 0;
  else if (key === "End") to = count - 1;
  else if (key === "PageDown") to = i + per;
  else if (key === "PageUp") to = i - per;
  if (to < 0) return key === "ArrowLeft" || key === "ArrowUp" ? i : 0;
  // Onto a shorter last page: its last app.
  if (to >= count) return Math.floor(to / per) * per < count ? count - 1 : i;
  return to;
}
