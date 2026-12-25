// lib/crisp.ts and the notch's cut (lib/notch.ts inset): small drawings lie on
// whole pixels at every scaling, left and right are mirror images, and the page
// stops half a pixel inside the glass's outline everywhere.
import assert from "node:assert/strict";
import { gridOf, whole, within } from "../../app/src/lib/crisp.ts";
import { inset, outline, NOTCH_STYLES, presetsOf, shapeFor } from "../../app/src/lib/notch.ts";

const on = (v) => Math.abs(v - Math.round(v)) < 1e-6;
for (const px of [1, 1.25, 1.5, 1.75, 2, 2.4]) {
  for (const v of [0.2, 3.5, 12, 15.6, 19, 21.3]) {
    assert.ok(on(whole(v, px) * px) && whole(v, px) * px >= 1, `whole ${v} at ${px}`);
    const w = within(v, 30, px) * px;
    assert.ok(on(w) && w >= 1 && (w - Math.round(30 * px)) % 2 === 0, `within ${v} at ${px}: ${w}`);
  }
  for (const high of [13, 19, 21, 27, 64, 80])
    for (const box of [{ w: 22, h: 22, mid: 17 }, { w: 34, h: 24, mid: 17 }, { w: 27, h: 24, mid: 17, top: -1 }]) {
      const g = gridOf(box, high, px);
      const say = `${box.w} units, ${high} px high at ${px}`;
      assert.ok(on(g.width * px) && on(g.height * px), `${say}: ${g.width * px} x ${g.height * px}`);
      assert.ok(g.width / box.w <= g.height / box.h + 1e-9, `${say}: too low, it would be drawn smaller than its grid`);
      const from = box.mid - box.w / 2;
      const w = g.len(6, 2);
      const [l, r] = [-1, 1].map((s) => (g.side(s, 5.6, w) - from) * g.u);
      assert.ok(on(l) && on(r) && on(w * g.u), `${say}: eyes at ${l} and ${r}, ${w * g.u} wide`);
      assert.ok(on(l + r + w * g.u - g.width * px), `${say}: they do not mirror`);
      assert.ok(on((g.y(8.2) - (box.top ?? 0)) * g.u), `${say}: their top`);
      assert.ok(Math.abs(g.side(-1, 5.6, w) - (box.mid - 5.6 - w / 2)) * g.u < 0.51 + 1e-6, `${say}: moved too far`);
    }
}

// The cut: every point of it as far inside the outline as it should be.
const far = ([x, y], pts) => Math.min(...pts.map(([ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length]; const [dx, dy] = [bx - ax, by - ay]; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); }));
for (const { id } of NOTCH_STYLES)
  for (const state of ["closed", "open"]) {
    const sh = shapeFor(state, { style: id, size: presetsOf(id)[1].size, fit: true, curves: 1, need: 0, scale: 1, view: "home" }, { width: 1920, height: 1080 });
    const pts = outline(sh);
    for (const p of outline(inset(sh, 0.5))) if (p[1] > sh.y + 0.6) { const d = far(p, pts); assert.ok(d > 0.38 && d < 0.62, `${id} ${state}: ${d.toFixed(2)} px inside at ${p.map((v) => v.toFixed(1))}`); }
  }
console.log("crisp: whole pixels at every scaling, eyes mirror, the page stops inside the glass");
