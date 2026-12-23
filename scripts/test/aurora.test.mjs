// The aurora of the closed notch (lib/aurora.ts): only on the flat bottom edge,
// exactly as far as the song has played, soft everywhere, below the time, and
// moved by the loudness alone. A made-up loudness; no page, no Windows calls.
//
//   node scripts/test/aurora.test.mjs
import assert from "node:assert/strict";
import { HIGH, drum as beaten, hear, paint, placeOf, silent, sumsFor, tonesFor, farApart } from "../../app/src/lib/aurora.ts";
import { contrast, livelies } from "../../app/src/lib/colour.ts";
import { NOTCH_STYLES, PRESETS, flatOf, outline, shapeFor } from "../../app/src/lib/notch.ts";

const tones = [[240, 120, 90], [120, 90, 240], [60, 200, 190]];
const frame = (p, look, k = 1) => {
  const out = new Uint8ClampedArray(4 * p.w * p.h);
  paint(out, p, sumsFor(p), { t: 3.3, share: 1, swell: 0.6, kick: 0, tones, ...look }, k);
  return out;
};
/** The strongest alpha of every column of a flat one. */
const columns = (p, out) => Array.from({ length: p.w }, (_, x) => Math.max(...Array.from({ length: p.h }, (_, y) => out[4 * (y * p.w + x) + 3])));

let places = 0;
for (const { id } of NOTCH_STYLES)
  for (const { size } of PRESETS)
    for (const curves of [0, 1, 1.4])
      for (const scale of [1, 1.25, 1.5, 2]) {
        const sh = shapeFor("closed", { style: id, size, fit: true, curves, need: 0, scale }, { width: 1920, height: 1080 });
        const k = size.h / 30;
        const p = placeOf(sh, id === "bead", k);
        assert.ok(p, `${id}: there is room`);
        places++;
        const bottom = sh.y + sh.h;
        assert.ok(Math.abs(p.top + p.h - bottom) < 1e-6, "it ends at the edge");
        const out = frame(p, {}, k);
        if (id === "bead") {
          // Nothing outside the circle's lower part, and as much left as right.
          for (let i = 0; i < p.at.length; i++) if (out[4 * i + 3] > 0) assert.ok(p.up[i] >= -0.8 && p.up[i] < p.high + 0.01, "on the arc");
          continue;
        }
        // Inside the flat part: every point of the outline there is on the bottom.
        const [x0, x1] = flatOf(sh);
        assert.ok(p.left >= x0 - 1e-6 && p.left + p.w <= x1 + 1e-6, "between the two corners");
        const low = outline(sh).filter(([, y]) => Math.abs(y - bottom) < 1e-6).map(([x]) => x);
        assert.ok(Math.min(...low) <= p.left + 0.01 && Math.max(...low) >= p.left + p.w - 0.01, "never under a curve");
        // Under the time and the date, and drawn behind them: only its faint top is that high.
        assert.ok(p.top >= sh.y + sh.h / 2 + 2.5 * k, `${id}: it keeps off the time`);
      }
assert.ok(HIGH <= 12);

const sh = shapeFor("closed", { style: "attached", size: PRESETS[1].size, fit: true, curves: 1, need: 0, scale: 1 }, { width: 1920, height: 1080 });
const p = placeOf(sh, false, 1);
// As far as the song: half way through its front is where the song is.
assert.ok(columns(p, frame(p, { share: 0 })).every((a) => a === 0), "nothing at the start");
const whole = columns(p, frame(p, { share: 1 }));
let last = -1;
for (let share = 0.25; share < 0.95; share += 0.05) {
  const part = columns(p, frame(p, { share }));
  const x = part.findIndex((a, i) => i > 14 && a < whole[i] / 2);
  // Where it is half as strong moves with the song, over the run of its front.
  const f = Math.min(26, p.length * 0.3);
  assert.ok(Math.abs(x - (share * (p.length + f) - f / 2)) <= 2 || x === -1 || x > p.w - 15, `front at ${x} for ${share.toFixed(2)}`);
  assert.ok(x === -1 || x > last, "always further");
  if (x > 0) last = x;
}
// Soft: no step from one pixel to the next, no line, never bright.
for (const look of [{}, { swell: 1, kick: 1 }, { share: 0.4 }]) {
  const out = frame(p, look);
  const a = (x, y) => out[4 * (y * p.w + x) + 3];
  for (let y = 0; y < p.h; y++) for (let x = 1; x < p.w; x++) assert.ok(Math.abs(a(x, y) - a(x - 1, y)) < 34, `soft along the edge (${a(x - 1, y)} to ${a(x, y)})`);
  assert.ok(Math.max(...columns(p, out)) <= 205, `never bright (${Math.max(...columns(p, out))})`);
  assert.ok(Math.max(...Array.from({ length: p.w }, (_, x) => a(x, 0))) < 30, "gone at its top");
}
{
  // A cloud, not a line: half way up it still has a good part of its light, and
  // its height goes up and down along the edge.
  const out = frame(p, {});
  const row = (up) => Array.from({ length: p.w }, (_, x) => out[4 * ((p.h - 1 - up) * p.w + x) + 3]);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  assert.ok(mean(row(4)) > 0.45 * mean(row(0)), `soft upwards (${mean(row(0)).toFixed(0)}, ${mean(row(4)).toFixed(0)})`);
  const tall = Array.from({ length: p.w - 40 }, (_, x) => p.h - Array.from({ length: p.h }, (_, y) => out[4 * (y * p.w + x + 20) + 3]).findIndex((a) => a > 40));
  assert.ok(Math.max(...tall) - Math.min(...tall) >= 3, `waves (${Math.min(...tall)} to ${Math.max(...tall)} px)`);
}

// The loudness: a drum, none at all, and a steady tone.
const run = (level, secs) => {
  const h = silent();
  const all = [];
  for (let t = 0; t < secs; t += 0.033) {
    hear(h, level(t), 33);
    if (t > 3) all.push({ t, swell: h.swell, kick: h.kick });
  }
  return all;
};
const spread = (a) => Math.max(...a) - Math.min(...a);
const drum = run((t) => 0.1 + 0.5 * Math.exp(-(t % 0.5) * 9), 12);
assert.ok(spread(drum.map((x) => x.swell)) > 0.4, "it swells with a drum");
assert.ok(drum.filter((x, i) => i && x.kick > drum[i - 1].kick + 0.2).length >= 12, "and ripples on its beats");
const quiet = run((t) => 0.02 + 0.08 * Math.exp(-(t % 0.5) * 9), 12);
assert.ok(spread(quiet.map((x) => x.swell)) > 0.3, "quiet music moves as well");
for (const [name, level] of [["silence", () => 0], ["a steady tone", () => 0.5]]) {
  const calm = run(level, 15).filter((x) => x.t > 6);
  assert.ok(calm.every((x) => x.kick < 0.05 && x.swell > 0.2 && x.swell < 0.65), `${name}: a calm wave`);
  assert.ok(Math.max(...calm.slice(1).map((x, i) => Math.abs(x.swell - calm[i].swell))) < 0.02, `${name}: steady`);
}

// The same from beats alone, 120 a minute for 8 s, then none.
{
  const h = silent();
  const all = [];
  for (let t = 0; t < 14; t += 0.033) {
    beaten(h, 0.8, 500, t < 8 ? (t % 0.5) * 1000 : (t - 7.5) * 1000, 33);
    all.push({ t, swell: h.swell, kick: h.kick });
  }
  const on = all.filter((x) => x.t > 3 && x.t < 8);
  assert.ok(spread(on.map((x) => x.swell)) > 0.35 && Math.max(...on.map((x) => x.kick)) > 0.6, 'beats: it swells and ripples');
  assert.ok(all.filter((x) => x.t > 12).every((x) => x.kick < 0.05 && x.swell > 0.2 && x.swell < 0.65), 'no beats: a calm wave');
}

// Its tones: the picture's own, two or three, seen on light and dark.
const px = [...Array(300)].flatMap((_, i) => (i % 3 ? [210, 60, 90, 255] : [40, 90, 200, 255]));
assert.equal(livelies(px, 3).length, 2);
for (const on of [[14, 14, 18], [246, 246, 249]])
  for (const found of [[], livelies(px, 3), [[230, 40, 40], [40, 220, 60], [50, 60, 240]]]) {
    const all = tonesFor(found, "#7d5cf5", on);
    assert.equal(all.length, 3);
    for (const c of all) assert.ok(contrast(c, on) >= 3.9 && c.every((v) => v >= 0 && v <= 255), "seen on it");
    assert.ok(farApart(all[0], all[1]) > 12 || found.length === 0, "not one flat colour");
  }

// What a frame costs.
const [out, s] = [new Uint8ClampedArray(4 * p.w * p.h), sumsFor(p)];
const t0 = performance.now();
for (let i = 0; i < 3000; i++) paint(out, p, s, { t: i / 30, share: 0.7, swell: 0.6, kick: 0.2, tones });
const ms = (performance.now() - t0) / 3000;
assert.ok(ms < 1.5, `a frame takes ${ms.toFixed(3)} ms`);
console.log(`aurora: ${places} places, front, softness, loudness, tones; ${ms.toFixed(3)} ms a frame PASS`);
