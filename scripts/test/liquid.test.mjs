// The glass made of any shape: distances against a slow, plain count, no NaN,
// it leans outwards at the rim and is flat in the middle, and is fast enough.
import assert from "node:assert/strict";
import { frameOf, settle, stripOf, calm } from "../../app/src/lib/liquid/crop.ts";
import { contrast } from "../../app/src/lib/colour.ts";
import { fieldOf, inside, rise } from "../../app/src/lib/liquid/field.ts";

const disc = (w, h, r, cx = w / 2, cy = h / 2) => Uint8ClampedArray.from({ length: w * h }, (_, i) => 255 * Math.min(1, Math.max(0, r + 0.5 - Math.hypot((i % w) + 0.5 - cx, Math.floor(i / w) + 0.5 - cy))));
// Against counting every pixel.
let v = 3;
const dice = () => (v = (v * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (let round = 0; round < 12; round++) {
  const [w, h] = [9 + Math.floor(dice() * 16), 7 + Math.floor(dice() * 14)];
  const m = Uint8ClampedArray.from({ length: w * h }, () => (dice() < 0.86 ? 255 : 0));
  const d = inside(m, w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let best = Infinity;
      for (let b = -1; b <= h; b++) for (let a = -1; a <= w; a++) if (a < 0 || b < 0 || a >= w || b >= h || !m[b * w + a]) best = Math.min(best, Math.hypot(a - x, b - y));
      assert.ok(Math.abs(d[y * w + x] - (m[y * w + x] ? best - 0.5 : 0)) < 1e-4, `${w}x${h} at ${x},${y}`);
    }
}
for (let t = -0.5; t < 1.5; t += 0.01) assert.ok(rise(t) >= rise(t - 0.01) && rise(t) >= 0 && rise(t) <= 1);
const [W, H] = [120, 120];
const f = fieldOf(disc(W, H, 50), W, H, 18);
const at = (x, y) => [...f.data.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
assert.ok(at(60, 60)[2] > 250 && Math.abs(at(60, 60)[0] - 128) < 3, "flat in the middle");
assert.ok(at(105, 60)[0] > 170 && at(14, 60)[0] < 86 && at(60, 105)[1] > 170 && at(60, 14)[1] < 86, "leans outwards at the rim");
for (let a = 0; a < 6.28; a += 0.3) {
  const p = at(Math.round(60 + 44 * Math.cos(a)), Math.round(60 + 44 * Math.sin(a)));
  const lean = Math.atan2(p[1] - 128, p[0] - 128);
  assert.ok(Math.cos(lean - a) > 0.97, `leans the wrong way at ${a.toFixed(1)}`);
}
assert.equal(at(1, 1)[3], 0);
// The notch hangs from the screen's edge: no rim there.
const box = Uint8ClampedArray.from({ length: 100 * 30 }, () => 255);
assert.ok(inside(box, 100, 30, { top: true })[50] > 25 && inside(box, 100, 30)[50] < 1);
// The work itself (processor time, the best of three), not how long it waits
// for its turn while the other checks run beside it.
const ms = Math.min(...[1, 2, 3].map(() => {
  const t0 = process.cpuUsage();
  fieldOf(disc(900, 300, 140), 900, 300, 24);
  const { user, system } = process.cpuUsage(t0);
  return (user + system) / 1000;
}));
assert.ok(ms < 900, `${ms.toFixed(0)} ms for the largest notch`);
// The frame on a picture: always inside, always of the notch's proportion.
for (let i = 0; i < 4000; i++) {
  const [w, h, ratio] = [40 + dice() * 4000, 40 + dice() * 3000, 0.6 + dice() * 11];
  const c = { x: dice() * 3 - 1, y: dice() * 3 - 1, zoom: dice() * 9 - 1 };
  for (const f of [frameOf(c, w, h, ratio), frameOf(settle(c, w, h, ratio), w, h, ratio)]) {
    assert.ok(f.x >= -1e-6 && f.y >= -1e-6 && f.x + f.w <= w + 1e-6 && f.y + f.h <= h + 1e-6 && f.w > 0, `${JSON.stringify(c)}`);
    assert.ok(Math.abs(f.w / f.h - ratio) < 1e-6);
    const s = stripOf(f, 6);
    assert.ok(s.x >= f.x - 1e-6 && s.y >= f.y - 1e-6 && s.x + s.w <= f.x + f.w + 1e-6 && s.y + s.h <= f.y + f.h + 1e-6);
  }
}
assert.ok(Number.isFinite(frameOf({ x: NaN, y: NaN, zoom: NaN }, 100, 100, 2).x), "a broken setting is a frame all the same");
// Text over any picture, and its colours stay the colours they were.
const all = [];
for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) all.push(r, g, b, 255);
for (const [light, ink] of [[false, [255, 255, 255]], [true, [0, 0, 0]]]) {
  const px = Uint8ClampedArray.from(all);
  calm(px, light);
  for (let i = 0; i < px.length; i += 4) {
    const [was, is] = [all.slice(i, i + 3), [...px.slice(i, i + 3)]];
    assert.ok(contrast(is, ink) >= 4.49, `${was} is ${is}: ${contrast(is, ink)}`);
    if (!light) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) assert.ok((was[a] - was[b]) * (is[a] - is[b]) >= 0, `${was} is another colour: ${is}`);
  }
}
console.log(`liquid: distances, lean, ${ms.toFixed(0)} ms for 900 x 300 PASS`);
