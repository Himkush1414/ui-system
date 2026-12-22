// Pressing, pulling and flinging a sideways list. Pure numbers.
import assert from "node:assert/strict";
import { HOLD_MS, SLOP, glide, intent, letGo, wheelBy } from "../../app/src/lib/strip.ts";

const p = (dx, dy, held = 60, scrolls = true, items = true) => intent({ dx, dy, held, scrolls, items });
assert.equal(p(3, 3), "wait", "a shaky click");
assert.equal(p(-12, 2), "scroll", "sideways: the list");
assert.equal(p(12, 9), "scroll");
assert.equal(p(3, 14), "item", "down, out of the list: the item");
assert.equal(p(-12, 2, HOLD_MS), "item", "held first, then any way: the item");
assert.equal(p(2, 2, 5000), "wait", "only held: nothing moves yet");
assert.equal(p(-12, 2, 60, false), "item", "nothing to scroll");
assert.equal(p(3, 14, 60, true, false), "scroll", "a list of plain buttons");
assert.equal(p(30, 0, 60, false, false), "wait");
assert.ok(SLOP >= 4 && HOLD_MS >= 250 && HOLD_MS <= 500);

const pull = (v, ms, at = 0) => Array.from({ length: Math.floor(ms / 8) }, (_, i) => ({ x: i * 8 * v, t: at + i * 8 }));
assert.ok(Math.abs(letGo(pull(1, 200), 200) - 1) < 0.05);
assert.equal(letGo(pull(1, 200), 400), 0, "a rest before letting go");
assert.equal(letGo(pull(0.02, 200), 200), 0);
assert.ok(letGo(pull(50, 200), 200) <= 3.2, "never wild");
assert.equal(letGo([], 0), 0);

// The glide is the same at any frame rate, small, and ends.
const run = (dt) => {
  let [v, x, t] = [1, 0, 0];
  while (v && t < 5000) {
    const g = glide(v, dt);
    [v, x, t] = [g.v, x + g.dx, t + dt];
  }
  return [x, t];
};
const [a, b] = [run(16.7), run(6.9)];
assert.ok(Math.abs(a[0] - b[0]) < 4, `60 Hz ${a[0]} and 144 Hz ${b[0]}`);
assert.ok(a[0] > 150 && a[0] < 215 && a[1] < 1200, "small");

assert.equal(wheelBy({ deltaX: 0, deltaY: 100, deltaMode: 0 }, 500), 100);
assert.equal(wheelBy({ deltaX: -40, deltaY: 3, deltaMode: 0 }, 500), -40);
assert.equal(wheelBy({ deltaX: 0, deltaY: 3, deltaMode: 1 }, 500), 96);
console.log("strip: press, hold, pull, glide PASS");
