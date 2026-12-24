// The two pills beside the notch: their place at every scaling, what is on
// them, and when they are there (lib/wings.ts).
import assert from "node:assert/strict";
import { MOST, SIGNS, pills, put, sides, there } from "../../app/src/lib/wings.ts";
import { NOTCH_STYLES, presetsOf, shapeFor } from "../../app/src/lib/notch.ts";

assert.deepEqual(sides({ left: ["mic", "nonsense", "mic", "sound"], right: ["sound", "battery"] }), [["mic", "sound"], ["battery"]], "known, once, on one side");
const all = SIGNS.map((s) => s.id);
assert.deepEqual(sides({ left: all, right: all }).map((l) => l.length), [MOST, all.length - MOST]);
assert.deepEqual(put({ left: ["mic"], right: ["sound"] }, "sound", "left"), { left: ["mic", "sound"], right: [] }, "moved over");
assert.deepEqual(put({ left: ["mic"], right: ["sound"] }, "mic", null), { left: [], right: ["sound"] });
assert.equal(put({ left: all.slice(0, MOST), right: [] }, "controls", "left").left.length, MOST, "full");

let n = 0;
for (const width of [1280, 1536, 1920, 3840])
  for (const scale of [1, 1.25, 1.5, 2])
    for (const { id } of NOTCH_STYLES)
      for (const { size } of presetsOf(id))
        for (const st of ["closed", "message", "hello"])
          for (const s of [0.85, 1, 1.25]) {
            const sh = shapeFor(st, { style: id, size, fit: true, curves: 1, need: 0, greet: 0, scale }, { width, height: 900 });
            const at = { monitor: 0, state: st, cx: width / 2, w: sh.w + 2 * sh.s, y: sh.y, h: sh.h };
            const [l, r] = pills(at, [90, 130], { size: s, gap: 10 }, { width, scale });
            assert.ok(l.x + l.w <= at.cx - at.w / 2 - 8 && r.x >= at.cx + at.w / 2 + 8, `${id} ${st}: beside it, not on it`);
            assert.ok(l.y >= 4 - 1 / scale && l.y === r.y);
            for (const p of [l, r]) for (const v of [p.x, p.y, p.h]) assert.ok(Math.abs(v * scale - Math.round(v * scale)) < 1e-6, "whole pixels");
            n++;
          }
assert.deepEqual(pills(null, [0, 80], { size: 1, gap: 10 }, { width: 1280, scale: 1 })[0], null, "nothing on it: not there");
assert.equal(pills({ monitor: 0, state: "message", cx: 200, w: 380, y: 0, h: 40 }, [90, 90], { size: 1, gap: 10 }, { width: 400, scale: 1 })[0], null, "no room");

const f = { show: "auto", notch: { state: "closed" }, has: true, covered: true, fullscreen: false, called: false };
assert.ok(there(f), "with the notch, also over a window");
assert.ok(!there({ ...f, notch: { state: "hidden" } }));
assert.ok(!there({ ...f, notch: { state: "open" }, show: "always", called: true }), "never over the open notch");
assert.ok(there({ ...f, notch: { state: "hidden" }, called: true }) && there({ ...f, notch: null, show: "always" }));
assert.ok(!there({ ...f, has: false, notch: null }) && there({ ...f, has: false, notch: null, covered: false }), "without a notch: away from windows");
assert.ok(!there({ ...f, show: "hide" }) && there({ ...f, show: "hide", called: true }));
assert.ok(!there({ ...f, show: "always", fullscreen: true, called: true }));
console.log(`wings: ${SIGNS.length} signs, ${n} places PASS`);
