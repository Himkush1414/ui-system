// The Window Bar's sums (lib/barItems.ts): signs for each look, room for tabs.
import assert from "node:assert/strict";
import { BAR_ITEMS, barItems, inOrder, put, tabRoom } from "../../app/src/lib/barItems.ts";

const items = ["privacy", "tray", "notifications", "controls", "bluetooth", "volume", "wifi", "battery", "controlCenter", "clock"];
assert.deepEqual(barItems({ look: "plain", items: [...items, "search"], window: { items: null } }), items, "the plain bar is as it was");
const first = barItems({ look: "window", items, window: { items: null } });
assert.equal(first[0], "search");
assert.equal(first.at(-1), "clock");
assert.equal(new Set(first).size, items.length + 2, "each sign once");
assert.equal(first[first.indexOf("tray") + 1], "language");
assert.deepEqual(barItems({ look: "window", items, window: { items: ["clock", "wifi"] } }), ["clock", "wifi"], "as someone arranged it");
assert.ok(first.every((i) => BAR_ITEMS.some((x) => x.id === i)));
assert.deepEqual(put(["a", "b", "c"], "a", 2), ["b", "c", "a"]);
assert.deepEqual(put(["a", "b"], "x", 1), ["a", "x", "b"]);
assert.deepEqual(inOrder(["n", "f", "m"], ["m", "gone", "n"]), ["m", "n", "f"]);
let n = 0;
for (let apps = 0; apps <= 40; apps++)
  for (let room = 0; room <= 1600; room += 40) {
    const f = tabRoom(apps, room);
    assert.ok(f.shown >= 0 && f.shown <= apps);
    const used = f.names === "all" ? f.shown * Math.min(f.width, 168) : (f.shown - 1) * 34 + f.width + (f.shown < apps ? 34 : 0);
    if (f.shown > 1) assert.ok(used <= room, `${apps} tabs need ${used} of ${room} px`);
    n++;
  }
console.log(`bar: ${n} rooms for tabs, signs and orders PASS`);
