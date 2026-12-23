// Window overview layout: every window shrunk by the same factor (never grown),
// in rows that keep their rough on-screen order, centred in the free area. Tries
// every row count and keeps the one with the biggest pictures.

export type Rect = [number, number, number, number]; // x, y, w, h

/** Room kept free: top (for the bar), bottom (for the dock), sides; gaps. */
export const OV = { top: 0.1, bottom: 0.12, side: 0.06, gap: 36, label: 40 };

export function layoutOverview(wins: Rect[], W: number, H: number, dpr = 1): Rect[] {
  /** On whole pixels of the screen. */
  const px = (v: number) => Math.round(v * dpr) / dpr;
  const n = wins.length;
  if (!n) return [];
  const ax = W * OV.side;
  const ay = H * OV.top;
  const AW = W - 2 * ax;
  const AH = H - ay - H * OV.bottom;
  // Reading order: top to bottom, then left to right inside each row.
  const order = wins.map((r, i) => ({ r, i })).sort((a, b) => a.r[1] + a.r[3] / 2 - (b.r[1] + b.r[3] / 2) || a.r[0] - b.r[0]);
  let best: { s: number; rows: { r: Rect; i: number }[][] } | null = null;
  for (let rows = 1; rows <= n; rows++) {
    const per = Math.ceil(n / rows);
    const groups: { r: Rect; i: number }[][] = [];
    for (let k = 0; k < n; k += per) groups.push(order.slice(k, k + per).sort((a, b) => a.r[0] - b.r[0]));
    let s = 1;
    for (const g of groups) {
      const w = g.reduce((t, x) => t + x.r[2], 0);
      s = Math.min(s, (AW - OV.gap * (g.length - 1)) / w);
    }
    const hSum = groups.reduce((t, g) => t + Math.max(...g.map((x) => x.r[3])), 0);
    s = Math.min(s, (AH - OV.gap * (groups.length - 1) - OV.label * groups.length) / hSum);
    if (!best || s > best.s + 1e-9) best = { s, rows: groups };
  }
  const { s, rows } = best!;
  const out: Rect[] = new Array(n);
  const heights = rows.map((g) => Math.max(...g.map((x) => x.r[3])) * s);
  const total = heights.reduce((a, b) => a + b, 0) + (rows.length - 1) * OV.gap + rows.length * OV.label;
  let y = ay + (AH - total) / 2;
  rows.forEach((g, ri) => {
    // The widths are rounded first: then the room between them is always the same.
    const gap = px(OV.gap);
    const rowW = g.reduce((t, x) => t + px(x.r[2] * s), 0) + gap * (g.length - 1);
    let x = px(ax + (AW - rowW) / 2);
    for (const it of g) {
      const w = px(it.r[2] * s);
      const h = px(it.r[3] * s);
      out[it.i] = [x, px(y + (heights[ri] - h) / 2), w, h];
      x += w + gap;
    }
    y += heights[ri] + OV.gap + OV.label;
  });
  return out;
}
