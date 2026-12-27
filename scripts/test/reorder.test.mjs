// The order of the dock (app/src/lib/reorder.ts): what is a drag, where a thing
// lands, and that the order lasts. Invented apps only.
//   node scripts/test/reorder.test.mjs
import assert from "node:assert/strict";
import { HELD_MS, arrange, isDrag, moved, pinsAs, pinsReset, places, putIn, remember, slotAt, widgetsAs } from "../../app/src/lib/reorder.ts";

// ------------------------------------------------------------ click or drag
for (const feel of ["low", "normal", "high"]) {
  assert.ok(!isDrag(0, 5000, feel) && !isDrag(2, 5000, feel), "a long press that stays is no drag");
  assert.ok(isDrag(12, HELD_MS, feel), "held and moved");
  assert.ok(isDrag(40, 10, feel), "a quick, long pull");
}
assert.ok(!isDrag(7, 20, "normal") && isDrag(7, 100, "normal"), "a click that slips 7 px at once is a click");
assert.ok(isDrag(4, 100, "high") && !isDrag(4, 100, "normal") && !isDrag(8, 100, "low"));
assert.ok(!isDrag(8, 200, "normal", true) && isDrag(11, 200, "normal", true), "a finger is less steady");
assert.ok(isDrag(7, 100, "nonsense"), "an unknown word in the settings is Normal");

// ------------------------------------------------------------------- items
const app = (key, more = {}) => ({ kind: "app", key, pinned: true, app: null, ...more });
const open = (key) => app(key, { pinned: false, app: { windows: [{ hwnd: 1 }] } });
const web = (hwnd, who, first = false) => ({ kind: "app", key: first ? "web" : `web#${hwnd}`, pinned: true, of: { key: "web" }, app: { windows: [{ hwnd }] }, who: who && { id: who } });
const line = { kind: "separator", key: "§separator" }, bin = { kind: "trash", key: "§trash" }, uis = { kind: "uis", key: "§uis" };
const end = [uis, line, bin];
const say = (items) => items.map((i) => i.key.replace("§", "")).join(" ");
const put = (items, order, key, slot) => {
  const next = moved(arrange(items, order), key, slot);
  return [next, remember(next, order)];
};

const base = [app("a"), app("b"), app("c"), open("x"), open("y"), ...end];
assert.equal(arrange(base, []), base, "nothing moved: exactly as it came");
{
  // A pinned app to the right, and it is still there after a restart.
  const [next, order] = put(base, [], "a", 2);
  assert.equal(say(next), "b c a x y uis separator trash");
  assert.equal(say(arrange(base, JSON.parse(JSON.stringify(order)))), say(next));
  assert.deepEqual(pinsAs([{ key: "a" }, { key: "b" }, { key: "c" }], next).map((p) => p.key), ["b", "c", "a"]);
  // One that is not pinned between the pinned ones, and it is not pinned by that.
  const [mixed, order2] = put(base, order, "y", 1);
  assert.equal(say(mixed), "b y c a x uis separator trash");
  assert.equal(pinsAs([{ key: "a" }, { key: "b" }, { key: "c" }], mixed).length, 3);
  // It closes, the others are moved, it opens again: at its remembered place.
  const closed = arrange(base.filter((i) => i.key !== "y"), order2);
  assert.equal(say(closed), "b c a x uis separator trash");
  const [, order3] = put(closed, order2, "x", 0);
  assert.equal(say(arrange(base, order3)), "x b y c a uis separator trash");
  // An app never seen comes behind the others, a new pin behind the one before it.
  assert.equal(say(arrange([...base.slice(0, 5), open("z"), ...end], order3)), "x b y c a z uis separator trash");
  assert.equal(say(arrange([app("a"), app("b"), app("n"), app("c"), open("x"), ...end], order2)), "b n c a x uis separator trash");
}
{
  // Our own sign and the Bin move too; the line stays with the Bin.
  assert.equal(say(moved(base, "§uis", 0)), "uis a b c x y separator trash");
  assert.equal(say(moved(base, "§trash", 2)), "a b separator trash c x y uis");
  assert.equal(say(moved(base, "§trash", 0)), "trash separator a b c x y uis");
  assert.equal(moved(base, "§separator", 0), base);
  assert.equal(moved(base, "gone", 0), base);
}
{
  // Where the pointer has it.
  const others = [10, 20, 30].map((centre) => ({ kind: "app", centre }));
  assert.deepEqual([-5, 11, 21, 99].map((x) => slotAt(others, x, "app")), [0, 1, 2, 3]);
  const withBin = [...others, { kind: "trash", centre: 40 }];
  assert.equal(slotAt(withBin, 99, "app"), 3, "nothing goes behind the Bin");
  assert.equal(slotAt(others, 99, "trash"), 3);
}

// ------------------------------------------------- windows of a browser
{
  const wins = [app("a"), web(11, "P1", true), web(12, "P2"), web(13, "P3"), app("b"), ...end];
  const [next, order] = put(wins, [], "web#13", 0);
  assert.equal(say(next), "web#13 a web web#12 b uis separator trash");
  // The very windows, whatever order they are told in.
  assert.equal(say(arrange(wins, order)), say(next));
  // Closed and opened again: other handles, the same people, the same places.
  const later = [app("a"), web(21, "P3", true), web(22, "P1"), web(23, "P2"), app("b"), ...end];
  assert.equal(say(arrange(later, order)), "web a web#22 web#23 b uis separator trash");
  // One more: beside the others of its app.
  assert.equal(say(arrange([...wins.slice(0, 4), web(14, "P4"), ...wins.slice(4)], order)), "web#13 a web web#12 web#14 b uis separator trash");
  // The browser is closed: its one icon has one of its places, and the others wait.
  const shut = [app("a"), app("web"), app("b"), ...end];
  const [, order2] = put(shut, order, "b", 0);
  assert.equal(new Set(order2.filter((p) => p.k === "web").map((p) => p.p)).size, 3, JSON.stringify(order2));
  assert.ok(!order2.some((p) => p.w), "no handle of a closed window is kept");
  // No title is ever saved.
  assert.ok(order.every((p) => Object.keys(p).every((k) => ["k", "w", "p"].includes(k))));
}
{
  // Opened and closed a thousand times, it does not grow without end.
  let order = [];
  for (let n = 1; n < 1000; n++) order = remember(arrange([app("a"), web(n * 3, `P${n}`, true), web(n * 3 + 1), open(`t${n}`), ...end], order), order);
  assert.ok(order.length <= 170, `remembered: ${order.length}`);
  assert.ok(order.some((p) => p.k === "a"));
}
{
  // Whatever is in the settings file.
  for (const v of [undefined, null, 3, "x", {}, [null, 1, "a", {}, { k: 3 }, { k: "" }]]) assert.deepEqual(places(v), []);
  assert.deepEqual(places([{ k: "a", w: "1", p: 2, more: 1 }]), [{ k: "a" }]);
  const twice = places([{ k: "b" }, { k: "b" }, { k: "a" }, { k: "gone" }]);
  assert.equal(say(arrange(base, twice)), "b c a x y uis separator trash");
}
// Every item once, always, in any order, moved at random (rapid drags).
{
  let seed = 7;
  const rnd = (n) => ((seed = (seed * 16807) % 2147483647), seed % n);
  let order = [];
  for (let n = 0; n < 4000; n++) {
    const items = [app("a"), app("b"), web(1, "P1", true), web(2, n % 3 ? "P2" : undefined), open("x"), open("y"), open("z")].filter(() => rnd(5)).concat(end.slice(rnd(4)));
    const now = arrange(items, order);
    assert.deepEqual([...now].map((i) => i.key).sort(), [...items].map((i) => i.key).sort());
    const what = now[rnd(now.length)];
    if (!what) continue;
    const next = moved(now, what.key, rnd(9));
    assert.equal(next.length, items.length);
    order = remember(next, order);
    assert.equal(say(arrange(items, order)), say(next), `kept, round ${n}`);
  }
}
// The pinned apps of the folder are not shown, and follow what they followed.
assert.deepEqual(pinsAs([{ key: "a" }, { key: "in" }, { key: "b" }], [app("b"), app("a")]).map((p) => p.key), ["b", "a", "in"]);
assert.deepEqual(pinsReset([{ key: "z" }, { key: "b" }, { key: "y" }, { key: "a" }], [{ key: "a" }, { key: "b" }]).map((p) => p.key), ["a", "b", "z", "y"]);
// Widgets.
assert.deepEqual(widgetsAs(["l", "c", "m"], []), ["l", "c", "m"]);
assert.deepEqual(widgetsAs(["l", "c", "m", "f"], ["m", "l", "f"]), ["m", "l", "c", "f"]);
assert.deepEqual(widgetsAs(["l", "c"], "junk"), ["l", "c"]);
// Dropped from another program: at its place, once, never behind the Recycle Bin.
{
  const make = (key) => app(key), list = [app("a"), app("b"), app("c"), ...end], P = (...k) => k.map((key) => ({ key }));
  const put = (slot, ...k) => say(putIn(list, P(...k), slot, make));
  assert.equal(put(1, "n"), "a n b c uis separator trash");
  assert.equal(put(99, "n", "m"), "a b c uis n m separator trash");
  assert.equal(put(0, "c"), "c a b uis separator trash");
  assert.equal(put(3, "a", "n"), "b c a n uis separator trash");
  assert.equal(say(putIn([], P("n"), 5, make)), "n");
}
console.log("reorder: order, drags, browser windows, 4000 random moves PASS");
