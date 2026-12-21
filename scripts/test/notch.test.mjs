// The notch's rules (docs/NOTCH_SPEC.md): when it shows, its shapes on every
// screen size, and its springs. Pure. The same shape and spring numbers are
// tested on the Rust side (app/src-tauri/src/notch.rs).
//
//   node scripts/test/notch.test.mjs
import assert from "node:assert/strict";
import { CLOSING, OPENING, SIZE, TILES, age, clipFrames, moveAt, moveLength, onShape, outline, shapeFor, span, spring, startMove, stateFor, under, watchesEdge, windowSize } from "../../app/src/lib/notch.ts";

// ---- when it shows: every combination of facts
const idles = ["smart", "always", "sometimes", "hover"];
let n = 0;
for (const idle of idles)
  for (let bits = 0; bits < 64; bits++) {
    const f = { idle, covered: !!(bits & 1), fullscreen: !!(bits & 2), called: !!(bits & 4), open: !!(bits & 8), message: !!(bits & 16), peek: !!(bits & 32) };
    const s = stateFor(f);
    if (f.fullscreen) assert.equal(s, "hidden", "never over a full-screen app");
    else if (f.open) assert.equal(s, "open");
    else if (f.message) assert.equal(s, "message");
    else if (f.called) assert.equal(s, "closed", "called: always there");
    else assert.equal(s, { always: "closed", smart: f.covered ? "hidden" : "closed", sometimes: f.peek ? "closed" : "hidden", hover: "hidden" }[idle]);
    // It can always be called back, and only then is the edge watched.
    assert.equal(watchesEdge(s, f), s === "hidden" && !f.fullscreen);
    n++;
  }

// ---- shapes fit every screen (CSS px widths: 1280 x 720 at 250 % up to 3840)
for (const width of [432, 512, 640, 768, 960, 1080, 1280, 1366, 1440, 1536, 1707, 1920, 2560, 3440, 3840])
  for (const style of ["attached", "floating"])
    for (const size of [0.85, 1, 1.3])
      for (const curves of [0.3, 1, 1.4])
        for (const extras of [0, 1, 2]) {
          const l = { style, size, curves, extras };
          const w = windowSize(l, width);
          assert.ok(w.w <= width, `window ${w.w} wider than ${width}`);
          for (const st of ["closed", "message", "open", "hidden"]) {
            const sh = shapeFor(st, l, width);
            const pts = outline(sh);
            const xs = pts.map((p) => p[0]);
            const ys = pts.map((p) => p[1]);
            assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= w.w, `${st} inside its window at ${width}`);
            assert.ok(Math.max(...ys) <= w.h, `${st} not cut below`);
            assert.ok(pts.every((p) => p.every(Number.isFinite)));
            assert.equal(pts.length, 60);
            if (st === "hidden") assert.ok(Math.max(...ys) < 0, "hidden is above the screen");
            else assert.equal(Math.min(...ys), style === "attached" ? 0 : SIZE.gap);
          }
        }

// ---- springs: the numbers measured in the recording
const x = (t) => spring(0, 0, 1, t, OPENING.w, OPENING.z)[0];
let peak = [0, 0];
for (let t = 0; t < 0.6; t += 0.001) if (x(t) > peak[1]) peak = [t, x(t)];
assert.ok(peak[0] > 0.23 && peak[0] < 0.25 && peak[1] > 1.005 && peak[1] < 1.02, `peak ${peak}`);
assert.ok(x(0.2) > 0.95, "most of the way after 200 ms");
for (let t = 0; t < 0.6; t += 0.005) assert.ok(spring(0, 0, 1, t, CLOSING.w, CLOSING.z)[0] <= 1, "closing never goes past");

const l = { style: "attached", size: 1, curves: 1, extras: 0 };
const [closed, open] = [shapeFor("closed", l, 1920), shapeFor("open", l, 1920)];
assert.deepEqual([closed.w, closed.h, closed.s, open.w, open.h], [148, 30, 12, 560, 260]);
const first = startMove(null, closed, CLOSING.w, 1, 0);
const m = startMove(first, open, OPENING.w, OPENING.z, 1000);
const mid = moveAt(m, 1080);
const back = startMove(m, closed, CLOSING.w, 1, 1080);
assert.deepEqual(back.from, mid.at, "an interrupted movement goes on from where it is");
assert.deepEqual(back.speed, mid.speed, "with its speed");
assert.ok(moveLength(m) > 250 && moveLength(m) < 600, `opening takes ${moveLength(m)} ms`);
assert.ok(moveLength(startMove(m, closed, CLOSING.w, 1, 2000)) < 500);
const frames = clipFrames(m);
assert.equal(frames.length, 31);
assert.equal(new Set(frames.map((f) => f.split("L").length)).size, 1, "every key frame has the same points");

// ---- the cursor
assert.ok(onShape(closed, closed.cx, 10) && onShape(closed, closed.cx + 74, 29) && !onShape(closed, closed.cx + 90, 10) && !onShape(closed, closed.cx, 40));

const pill = shapeFor("closed", { ...l, style: "floating" }, 1920);
for (const y of [0, 3, 7]) assert.ok(under(pill, pill.cx, y) && !under(pill, pill.cx + pill.w, y), "the gap above the floating pill counts as on it, only over the pill");
assert.ok(!under(pill, pill.cx, pill.y + pill.h + 6));

// ---- wording
assert.deepEqual([span(65_000), span(3_700_000), span(-5), span(999)], ["1:05", "1:01:40", "0:00", "0:01"]);
assert.deepEqual([age(0, 30_000), age(0, 5 * 60_000), age(0, 3 * 3_600_000), age(0, 50 * 3_600_000)], ["now", "5 min", "3 h", "2 d"]);
assert.equal(new Set(TILES.map((t) => t.id)).size, 5);
console.log(`notch: ${n} states, shapes on 15 screen widths, springs PASS`);
