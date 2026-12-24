// The cut-out notch: its proportions (measured in the reference), its views,
// and the tiles of its Home (lib/macTiles.ts).
import assert from "node:assert/strict";
import { BOARDS, CELLS, MAC_TILES, fitting, moved, places, usedBy } from "../../app/src/lib/macTiles.ts";
import { NAMES } from "../../app/src/lib/names.ts";
import { LIMITS, NOTCH_STYLES, SIZE, TILES, presetsOf, shapeFor, stateFor, windowSize } from "../../app/src/lib/notch.ts";

const hd = { width: 1920, height: 1080 };
const l = { style: "mac", size: presetsOf("mac")[1].size, fit: true, curves: 1, need: 0, greet: 200, scale: 1 };
const near = (v, to, part, what) => assert.ok(Math.abs(v / to - 1) <= part, `${what}: ${v.toFixed(3)}, wanted ${to}`);
const closed = shapeFor("closed", l, hd);
near(closed.w / closed.h, 2.6, 0.02, "closed, width to height");
assert.ok(closed.h > SIZE.closed.h * 1.3, "taller than the others");
near(closed.s / closed.h, 0.09, 0.15, "the small curve at the screen's edge");
near(closed.r / closed.h, 0.27, 0.02, "its lower corners");
const hello = shapeFor("hello", l, hd);
near(hello.w / hello.h, 3, 0.02, "hello, width to height");
near(hello.r / hello.h, 0.3, 0.04, "hello, corners");
near(hello.h / closed.h, 1.45, 0.02, "hello, how much taller");
// The other types say it too: as high and wide against their own closed shape.
for (const { id, own } of NOTCH_STYLES.filter((s) => !s.own)) {
  const at = { ...l, style: id, size: presetsOf(id)[1].size };
  const h = shapeFor("hello", at, hd);
  near(h.w / h.h, 3, 0.02, `${id}: hello, width to height`);
  assert.ok(!own && h.h > shapeFor("closed", at, hd).h * 1.25, `${id}: it grows for the word`);
}
const home = shapeFor("open", { ...l, view: "home" }, hd);
near(home.w / home.h, 3.4, 0.01, "Home, width to height");
near(home.r / home.h, 0.14, 0.02, "Home, corners");
const [page, edit] = ["page", "edit"].map((view) => shapeFor("open", { ...l, view }, hd));
near(page.w / page.h, 2.4, 0.05, "a page");
near(edit.w / edit.h, 1.25, 0.02, "arranging");
assert.equal(edit.w, home.w, "as wide as Home while arranging");

// Every view has its room in the window, on every screen and at every size.
let n = 0;
for (const mon of [{ width: 1280, height: 720 }, { width: 853, height: 480 }, { width: 1536, height: 864 }, { width: 3840, height: 2160 }, { width: 1080, height: 1920 }])
  for (const scale of [1, 1.25, 1.5, 2])
    for (const size of [...presetsOf("mac").map((p) => p.size), Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v[0]])), Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v[1]]))])
      for (const fit of [true, false])
        for (const [st, view] of [["open", "home"], ["open", "page"], ["open", "edit"], ["greet"], ["hello"], ["message"]]) {
          const at = { ...l, size, fit, scale, view };
          const [w, sh] = [windowSize(at, mon), shapeFor(st, at, mon)];
          assert.ok(sh.w + 2 * sh.s <= w.w && sh.h <= w.h && w.w <= mon.width && w.h <= mon.height, `${st} ${view} fits its window`);
          assert.ok(Math.abs(sh.h * scale - Math.round(sh.h * scale)) < 1e-6, "whole pixels");
          n++;
        }

// Hello comes over everything but a full-screen app and someone's own wish.
const facts = { idle: "hover", covered: true, fullscreen: false, called: false, open: false, message: false, peek: false, hello: "hello" };
assert.equal(stateFor(facts), "hello");
assert.equal(stateFor({ ...facts, open: true }), "open");
assert.equal(stateFor({ ...facts, fullscreen: true }), "hidden");
assert.equal(stateFor({ ...facts, hello: false }), "hidden");

// ---- tiles
assert.equal(new Set(MAC_TILES.map((t) => t.id)).size, MAC_TILES.length);
for (const b of BOARDS) {
  assert.ok(usedBy(b.tiles) <= CELLS, `${b.name}: ${usedBy(b.tiles)} cells`);
  assert.equal(fitting(b.tiles).length, b.tiles.length, `${b.name}: all of them fit`);
}
// Every page can be reached from a tile of its own.
for (const t of TILES) assert.ok(MAC_TILES.some((x) => x.id === t.id || x.id === `page:${t.id}` || (x.id === "timer" && t.id === "timers")), `no tile for ${t.id}`);
assert.deepEqual(fitting(["music", "music", "nonsense", "weather"]).map((t) => t.id), ["music", "weather"], "each once, only known ones");
assert.ok(usedBy(fitting(MAC_TILES.map((t) => t.id)).map((t) => t.id)) <= CELLS, "never more than there is room for");
const row = fitting(BOARDS[0].tiles);
const at = places(row);
assert.ok(at.every((x, i) => i === 0 || x >= at[i - 1] + row[i - 1].cells), "none on another");
assert.deepEqual(moved(row, 0, 0), row, "put back where it was");
assert.equal(moved(row, 0, CELLS)[row.length - 1], row[0], "to the end");
assert.equal(moved(row, row.length - 1, 0)[0], row[row.length - 1], "to the front");
for (let from = 0; from < row.length; from++) for (let mid = -3; mid < CELLS + 3; mid += 0.5) assert.deepEqual([...moved(row, from, mid)].map((t) => t.id).sort(), row.map((t) => t.id).sort(), "nothing is lost on the way");

// ---- one home for the names people see
assert.equal(NOTCH_STYLES.find((s) => s.id === "mac").label, NAMES.macNotch);
console.log(`mac: proportions of the cut-out, ${n} shapes, ${MAC_TILES.length} tiles PASS`);
