// The eyes' reactions: how clicks are counted, where they look. Pure.
import assert from "node:assert/strict";
import { counter, DIZZY_MS, REST_MS, spiral, toward } from "../../app/src/lib/poke.ts";

let c = counter();
const fast = Array.from({ length: 6 }, (_, i) => c(i * 200));
assert.deepEqual(fast.map((r) => r.dizzy), [false, false, false, false, false, true], "dizzy with the sixth fast click, once");
assert.ok(!c(1100).react, "nothing on top while dizzy");
assert.deepEqual(c(1000 + DIZZY_MS), { react: true, dizzy: false }, "well again, and it counts anew");
c = counter();
for (let i = 0; i < 40; i++) assert.ok(!c(i * 500).dizzy, "calm clicks never make dizzy");
c = counter();
let shown = 0;
for (let t = 0; t < 1000; t += 10) shown += c(t).react ? 1 : 0;
assert.ok(shown <= 1 + 1000 / REST_MS, `${shown} reactions in a second`);
const box = { x: 100, y: 0, w: 30, h: 24 };
assert.deepEqual(toward([115, 12], box), [0, 0]);
assert.deepEqual(toward([0, 12], box), [-1, 0]);
assert.deepEqual(toward([900, 700], box), [1, 1]);
for (let i = 0; i < 500; i++) assert.ok(toward([Math.random() * 4000 - 2000, Math.random() * 2000 - 500], box).every((v) => v >= -1 && v <= 1 && Math.abs(v * 5 - Math.round(v * 5)) < 1e-9));
const xy = spiral(4).slice(1).split("L").map((p) => p.split(" ").map(Number));
assert.ok(xy.every(([x, y]) => Math.hypot(x, y) <= 4.02) && Math.hypot(...xy.at(-1)) > 3.9);
console.log("poke: clicks, looks, spiral PASS");
