// The dock's measures (lib/dock.ts): the marks under open apps have room at
// every icon size, magnification and Windows scaling, in every style.
import assert from "node:assert/strict";
import { plainIcons, superellipse, DOCK_STYLES, geometry, markRoom } from "../../app/src/lib/dock.ts";

const dock = { style: "glass", position: "bottom", iconSizeVh: 6, magnification: { enabled: true, scale: 1.33, range: 1.7 }, showRunningDots: true, radius: 0.4, gap: 0.3, padding: 0.27, edgeMarginVh: 0.85, bounce: true };
const whole = (v, dpr) => Math.abs(v * dpr - Math.round(v * dpr)) < 1e-6;
let n = 0;
for (const dpr of [1, 1.25, 1.5, 1.75, 2])
  for (const [w, h] of [[1366, 768], [1920, 1080], [2560, 1440], [3840, 2160]])
    for (const position of ["bottom", "left", "right"])
      for (const iconSizeVh of [3.5, 6, 10])
        for (const scale of [1.05, 1.33, 2])
          for (const { id: style } of DOCK_STYLES) {
            const where = `${style} ${position} ${w}x${h} at ${dpr}, icons ${iconSizeVh}, magnified ${scale}`;
            const g = geometry({ dock: { ...dock, style, position, iconSizeVh, magnification: { enabled: true, scale, range: 1.7 } } }, { width: w / dpr, height: h / dpr }, 14, 1, dpr);
            const [from, to] = [g.mark.at - g.mark.size / 2, g.mark.at + g.mark.size / 2];
            // Icons grow away from the edge, from padBottom: so this holds at every step of the magnification.
            assert.ok(from >= 5 - 0.5 / dpr, `mark ${from} px from the edge line: ${where}`);
            assert.ok(g.padBottom - to >= 3 - 0.5 / dpr, `mark ${g.padBottom - to} px from the icon: ${where}`);
            assert.ok(from > g.padBottom - to, `nearer to its icon than to the edge: ${where}`);
            assert.ok(g.mark.size >= 4 - 0.5 / dpr);
            for (const v of [from, to, g.padBottom, g.margin, g.dockH]) assert.ok(whole(v, dpr), `on whole pixels: ${where}`);
            // The glass, if any, is under the mark, and inside the window.
            const [a, b] = g.slab;
            if (style === "bare" || style === "tiles") assert.equal(a, b);
            else if (style === "line") assert.ok(b - a >= 2 - 0.5 / dpr && b <= g.margin + from && b - a < 0.12 * g.s + 2, `a thin line under the marks: ${where}`);
            else assert.ok(a <= g.margin && b >= g.margin + g.padBottom && b <= g.zoneH, where);
            if (style === "attached") assert.ok(a < -g.radius && g.margin === 0, "its lower corners are off the screen");
            if (style === "shelf") assert.ok(b - a <= g.padBottom + 0.1 * g.s + 1 && g.radius <= (b - a) / 2 + 1e-6, where);
            if (style === "bar") assert.ok(a < 0 && g.margin === 0 && g.radius === 0);
            assert.ok(g.zoneH >= g.margin + g.padBottom + scale * g.s, "a magnified icon fits the window");
            n++;
          }
// As it was before (0.42 of 8 px): 1.4 px from the line. Never again.
assert.ok(markRoom(38, 1).at - markRoom(38, 1).size / 2 >= 5);
// Without marks the dock keeps its old, slimmer foot.
assert.equal(geometry({ dock: { ...dock, showRunningDots: false } }, { width: 1920, height: 1080 }, 10, 1).padBottom, 13);
for (const [w, hash] of [[46, 0], [128, 0]]) {
  const p = superellipse(w);
  const xy = [...p.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.ok(xy.length === 72 && xy.flat().every((v) => v >= hash && v <= w), "the smooth square stays inside its icon");
}
assert.ok(plainIcons({ look: "own", shape: "own", depth: "own", appear: "rise" }) && !plainIcons({ look: "own", shape: "leaf", depth: "own", appear: "none" }));
console.log(`dock: ${n} docks, marks clear of the edge and the icons PASS`);
