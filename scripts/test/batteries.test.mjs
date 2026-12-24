// Batteries of this PC and of connected devices (app/src/lib/batteries.ts).
// Invented ones only; this test looks at no device.
import assert from "node:assert/strict";
import { cellsOf, news, saysOf, shownNow } from "../../app/src/lib/batteries.ts";
const pc = (o) => ({ hasBattery: true, percent: 60, charging: false, pluggedIn: false, saver: false, secondsLeft: null, ...o });
const ear = { id: "e", name: "Buds", kind: "headphones", percent: 15 }, box = { id: "s", name: "Box", kind: "speaker", percent: null };
assert.deepEqual(cellsOf(null, []), []);
assert.deepEqual(cellsOf(pc({ hasBattery: false }), []), [], "a desktop has no ring");
assert.deepEqual(cellsOf(pc({ percent: null }), []), []);
assert.equal(cellsOf(pc({ charging: true, percent: 5 }), [])[0].good, true);
assert.equal(cellsOf(pc({ charging: true, percent: 5 }), [])[0].low, false);
const all = cellsOf(pc({}), [ear, box]);
assert.deepEqual(all.map((c) => [c.id, c.low, c.good]), [["pc", false, false], ["e", true, false], ["s", false, false]]);
assert.deepEqual(all.map(saysOf), ["This PC, 60 %", "Buds, 15 %, low", "Box, connected"]);
// What leaves keeps its place while it goes.
const was = shownNow([], all);
assert.deepEqual(shownNow(was, cellsOf(pc({}), [box])).map((c) => [c.id, c.gone]), [["pc", false], ["e", true], ["s", false]]);
assert.deepEqual(shownNow(was, []).map((c) => c.gone), [true, true, true]);
assert.deepEqual(news(null, [ear]), { came: [], left: [] }, "nothing is said of what was there");
assert.deepEqual(news([ear], [box]), { came: [box], left: [ear] });
assert.deepEqual(news([ear], [{ ...ear, percent: 14 }]), { came: [], left: [] });
console.log("batteries: a desktop shows none, low and charging, places kept, news only of changes PASS");
