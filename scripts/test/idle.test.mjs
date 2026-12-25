// The closed notch's idle scenes: never empty, never long, as often as the
// level says; and the skies behind the eyes. Pure, no Windows calls.
import assert from "node:assert/strict";
import { choices, lay, next, ACTIVITIES } from "../../app/src/lib/idle.ts";
import { SKY_KINDS, lot, paintSky } from "../../app/src/lib/skies.ts";
import { EYES, eyesOf } from "../../app/src/lib/notch.ts";

assert.equal(next("off", { eyes: true, date: true, sides: true }, ""), null);
assert.deepEqual(choices({ eyes: false, date: false, sides: true }), [], "only a time: it stays");
assert.equal(next("lively", { eyes: false, date: false, sides: true }, ""), null);
assert.deepEqual(choices({ eyes: true, date: true, sides: true, only: true }), ["eyes"], "Bead and the Full Notch: only the eyes");
assert.deepEqual(choices({ eyes: false, date: true, sides: false, only: true }), []);
let before = 0;
for (const [level] of ACTIVITIES.slice(1).reverse()) {
  let waits = 0;
  let last = "";
  for (let i = 0; i < 4000; i++) {
    const has = { eyes: i % 2 === 0, date: i % 3 !== 0, sides: i % 5 !== 0 };
    const s = next(level, has, last);
    if (!s) {
      assert.ok(!has.eyes && !has.date);
      continue;
    }
    assert.ok(choices(has).includes(s.scene));
    assert.ok((s.ms >= 2000 && s.ms <= 3000) || (s.ms >= (s.scene === "eyes" ? 3000 : 5000) && s.ms <= 10_000), `${s.ms} ms`);
    if (s.scene === "eyes") assert.ok(has.eyes && s.ms >= 3000);
    if (s.scene === "time") assert.ok(has.date, "an empty notch");
    if (s.scene === "date") assert.ok(has.date);
    if (choices(has).length > 1) assert.notEqual(s.scene, last, "the same twice");
    waits += s.wait;
    last = s.scene;
  }
  assert.ok(waits / 4000 > before * 1.5, `${level} is calmer than the one after it`);
  before = waits / 4000;
}

// Moved marks stay inside the row and off each other, whatever their sizes.
for (let i = 0; i < 3000; i++) {
  const r = (a, b) => a + Math.random() * (b - a);
  const [e, m, d, gap] = [r(18, 40), r(28, 70), r(30, 110), r(8, 20)];
  const boxes = [{ id: "eyes", x: 0, w: e }, { id: "time", x: e + gap, w: m }, { id: "date", x: e + m + 2 * gap, w: d }];
  const width = e + m + d + 2 * gap;
  for (const scene of ["", "time", "date", "left", "right", "eyes"]) {
    const at = lay(scene, boxes, width, gap);
    const seen = boxes.filter((b) => at[b.id].shown).map((b) => {
      const mid = b.x + b.w / 2 + at[b.id].dx;
      return [mid - (b.w * at[b.id].scale) / 2, mid + (b.w * at[b.id].scale) / 2];
    }).sort((a, b) => a[0] - b[0]);
    assert.ok(scene === "eyes" ? seen.length === 1 && Math.abs(seen[0][0] + seen[0][1] - width) < 0.01 : seen.length >= 2, scene);
    seen.forEach(([a, b], j) => {
      assert.ok(a > -4 && b < width + 4, `${scene}: ${a} to ${b} of ${width}`);
      if (j) assert.ok(a >= seen[j - 1][1] - 0.01, `${scene}: two over each other`);
    });
    if (!scene) assert.ok(Object.values(at).every((v) => v.dx === 0 && v.scale === 1 && v.shown));
  }
}

// Every sky draws inside sensible numbers, moves, and is the same every time.
const log = [];
const light = { addColorStop: (o, c) => (assert.ok(o >= 0 && o <= 1), assert.ok(!/NaN/.test(c), c)) };
const g = new Proxy({}, {
  get: (o, k) => (k in o ? o[k] : (...a) => (assert.ok(a.every(Number.isFinite), `${String(k)}(${a})`), log.push([k, ...a.map((v) => +v.toFixed(3))]), light)),
  set: (o, k, v) => ((o[k] = v), k !== "globalAlpha" || (v >= 0 && v <= 1)),
});
const took = [];
for (const { id } of SKY_KINDS) {
  const at = (t) => ((log.length = 0), paintSky(g, id, 70, 32, t), JSON.stringify(log));
  if (id === "none") assert.equal(at(1), "[]");
  else {
    assert.equal(at(5), at(5), `${id} is not the same twice`);
    assert.notEqual(at(5), at(6.3), `${id} does not move`);
    for (let t = 0; t < 400; t += 7.3) at(t);
    const n = performance.now();
    for (let i = 0; i < 200; i++) paintSky(g, id, 70, 32, i / 15);
    took.push((performance.now() - n) / 200);
  }
}
assert.ok(lot(3) === lot(3) && lot(3) >= 0 && lot(3) < 1);

// The owl has gone: whoever had it has the normal eyes.
assert.equal(eyesOf("owl"), "normal");
assert.equal(eyesOf("something new"), "normal");
for (const e of EYES) assert.equal(eyesOf(e.id), e.id);
assert.ok(EYES.length === 16 && !EYES.some((e) => e.id === "owl" || e.id === "orb"));
console.log(`idle: scenes at 3 levels, ${SKY_KINDS.length - 1} skies, ${EYES.length} eyes PASS`);
