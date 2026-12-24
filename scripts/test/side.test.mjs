// The side panel's shapes and lists (lib/side.ts).
import assert from "node:assert/strict";
import { APPS_MAX, REST, awayShape, forSide, mostHigh, openShape, restShape, sideApps, sideFrames, sideHit, sidePath, sideRegion } from "../../app/src/lib/side.ts";
import { startMove, moveLength } from "../../app/src/lib/notch.ts";
import { QUICK } from "../../app/src/lib/quick.ts";

const points = (p) => p.replace(/^path\("|"\)$/g, "").slice(1, -1).split("L").map((x) => x.split(" ").map(Number));
const bounds = (p) => p.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)], [1e9, 1e9, -1e9, -1e9]);
let n = 0;
for (const screen of [600, 720, 864, 1080, 1440, 2160])
  for (const width of [220, 280, 340])
    for (const edge of ["left", "right"]) {
      const high = mostHigh(screen);
      const [win, mid] = [width + 24, screen / 2];
      assert.ok(high <= screen * 0.8 || high === 240, "out of the corners");
      const open = openShape(mid, width, high);
      const [x0, y0, x1, y1] = bounds(points(sidePath(open, edge, win)));
      // One side lies over the screen's edge, the other is the panel's width away.
      if (edge === "right") assert.ok(x1 >= win && Math.abs(win - x0 - width) < 0.1);
      else assert.ok(x0 <= 0 && Math.abs(x1 - width) < 0.1);
      assert.ok(y0 >= mid - high / 2 - open.s - 0.1 && y1 <= mid + high / 2 + open.s + 0.1 && Math.abs(y0 + y1 - screen) < 0.1, "in the middle");
      const [hx, hy, hw, hh] = sideHit(open, edge, win, true);
      assert.ok(hw === width && hh === high && hx === (edge === "right" ? win - width : 0) && hy === mid - high / 2);
      const region = sideRegion(open, edge, win, true);
      assert.ok(region.length === 3 && Math.min(...region.map((r) => r[1])) <= y0 + 0.1 && Math.max(...region.map((r) => r[1] + r[3])) >= y1 - 0.1, "its curves into the edge are cut off");
      assert.ok(region.slice(1).every((r) => r[2] === open.s && r[3] === open.s), "more than the curves takes clicks");
      const rest = sideHit(restShape(mid), edge, win, false);
      assert.ok(rest[2] <= 12 && rest[3] <= 64 && rest[1] > screen * 0.4 && rest[1] + rest[3] < screen * 0.6, "small, in the middle only");
      // Every picture on the way joins the edge and is a whole outline.
      const m = startMove(startMove(null, restShape(mid), 22.9, 0.82, 0), open, 22.9, 0.82, 0);
      const frames = sideFrames(m, edge, win);
      assert.ok(moveLength(m) < 700 && frames.length === 31);
      for (const f of frames) {
        const b = bounds(points(f));
        assert.ok(b.every(Number.isFinite) && (edge === "right" ? b[2] >= win : b[0] <= 0), "loose from the edge");
        n++;
      }
      assert.equal(frames.at(-1), `path("${sidePath(open, edge, win)}")`);
      const away = bounds(points(sidePath(awayShape(mid), edge, win)));
      assert.ok(edge === "right" ? away[0] >= win : away[2] <= 0, "away: nothing of it is left");
    }
const some = QUICK.filter(forSide).map((q) => q.id);
assert.ok(some.includes("snip") && some.includes("mic") && !some.includes("shutdown") && !some.includes("focus") && !some.includes("module:sidePanel"));
assert.deepEqual(sideApps([{ name: "A", target: "a" }, null, { name: "A2", target: "a" }, { name: 3, target: "b" }, { name: "", target: "" }]), [{ name: "A", target: "a" }]);
assert.equal(sideApps(Array.from({ length: 60 }, (_, i) => ({ name: `${i}`, target: `t${i}` }))).length, APPS_MAX);
assert.deepEqual(sideApps("x"), []);
console.log(`side: ${n} pictures on the way, ${some.length} quick actions, PASS`);
