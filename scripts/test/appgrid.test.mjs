// The app grid's sums (app/src/lib/appGrid.ts): it fits every screen, whole
// device pixels, swipes and arrow keys.
//   node scripts/test/appgrid.test.mjs
import assert from "node:assert/strict";
import { dragged, gridFor, pageAfter, pagesOf, step, tidy } from "../../app/src/lib/appGrid.ts";

let n = 0;
for (const [pw, ph] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [3440, 1440], [3840, 2160], [1080, 1920]])
  for (const scale of [1, 1.25, 1.5, 2])
    for (const mode of ["box", "full"])
      for (const size of [0.8, 1, 1.25]) {
        const [w, h] = [pw / scale, ph / scale];
        if (w < 480 || h < 340) continue;
        const g = gridFor(w, h, mode, scale, size), at = `${pw}x${ph} ${scale} ${mode} ${size}: ${JSON.stringify(g)}`;
        const whole = (v) => Math.abs(v * scale - Math.round(v * scale)) < 1e-6;
        assert.ok(g.cols >= 3 && g.rows >= 2, at);
        assert.ok(g.box.x >= 0 && g.box.y >= 0 && g.box.x + g.box.w <= w + 0.01 && g.box.y + g.box.h <= h + 0.01, at);
        assert.ok(g.page.x >= g.box.x && g.page.x + g.page.w <= g.box.x + g.box.w && g.page.y + g.page.h <= g.box.y + g.box.h, at);
        assert.ok([g.cell.w, g.cell.h, g.icon, g.box.w, g.box.x].every(whole), at);
        assert.ok(g.icon >= 32 && g.icon <= g.cell.w * 0.8 && g.icon + 2 * g.text < g.cell.h, at);
        n++;
      }
assert.equal(pagesOf(0, { cols: 7, rows: 4 }), 1);
assert.equal(pagesOf(29, { cols: 7, rows: 4 }), 2);
assert.deepEqual(tidy([{ name: "beta 10", target: "1" }, { name: "Beta 2", target: "2" }, { name: "Uninstall Beta", target: "3" }, { name: "beta 2", target: "4" }, { name: " ", target: "5" }]).map((a) => a.target), ["2", "1"]);

// Swipes: half a page, a flick, a small slip, and the ends.
assert.equal(pageAfter(1, 3, -500, 0, 800), 2);
assert.equal(pageAfter(1, 3, 60, 1.6, 800), 0);
assert.equal(pageAfter(1, 3, 40, 0.1, 800), 1);
assert.equal(pageAfter(0, 3, 700, 2, 800), 0);
assert.equal(pageAfter(2, 3, -700, -2, 800), 2);
assert.equal(dragged(1, 3, 120, 800), 120);
assert.ok(dragged(0, 3, 4000, 800) <= 128 && dragged(2, 3, -4000, 800) >= -128);

// Arrow keys never leave the apps, and each one is reached.
const g = { cols: 5, rows: 3 };
for (const count of [1, 4, 15, 16, 37]) {
  for (let i = 0; i < count; i++) for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]) assert.ok(step(i, k, count, g) >= 0 && step(i, k, count, g) < count, `${i} ${k} of ${count}`);
  const met = new Set([0]);
  for (const i of met) for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) met.add(step(i, k, count, g));
  assert.equal(met.size, count, `${count}: arrows reach ${met.size}`);
}
console.log(`app grid: ${n} screens, swipes and keys PASS`);
