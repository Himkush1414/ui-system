// Every icon in the middle of its tab: what is drawn of it (not its box, which
// may have more air at one side), in the panel of the four circles and on the bar.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bad = [], seen = [];
await pause(1000);
/** What can be seen of a drawing, on the screen. */
const ink = (svg) => {
  let b = null;
  for (const el of svg.querySelectorAll("path, circle, rect, ellipse, line, polyline, polygon")) {
    if (el.closest("mask, defs, clipPath")) continue;
    const m = el.getScreenCTM(), r = el.getBBox();
    for (const [x, y] of [[r.x, r.y], [r.x + r.width, r.y + r.height]]) {
      const p = new win.DOMPoint(x, y).matrixTransform(m);
      b = b ? [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)] : [p.x, p.y, p.x, p.y];
    }
  }
  return b;
};
// Tabs with a picture and nothing else.
for (const el of doc.querySelectorAll("button, [data-ctl]")) {
  const r = el.getBoundingClientRect();
  if (r.width < 14 || r.width > 90 || el.textContent.trim()) continue;
  const all = [...el.querySelectorAll("svg")].map(ink).filter(Boolean);
  if (!all.length) continue;
  const b = [Math.min(...all.map((i) => i[0])), Math.min(...all.map((i) => i[1])), Math.max(...all.map((i) => i[2])), Math.max(...all.map((i) => i[3]))];
  const [dx, dy] = [(b[0] + b[2]) / 2 - r.left - r.width / 2, (b[1] + b[3]) / 2 - r.top - r.height / 2];
  const name = el.getAttribute("aria-label") ?? el.title;
  seen.push([name, dx, dy]);
  if (Math.abs(dx) > 0.55 || Math.abs(dy) > 0.55) bad.push(`${name}: ${dx.toFixed(2)}, ${dy.toFixed(2)} px off the middle`);
}
if (seen.length < 5) bad.push(`only ${seen.length} icons seen`);
return { bad };
