// The Aura dock's one simulation: nothing touches the orb, nothing overlaps or
// jumps, the pointer stays on what it is on, and all of it comes to rest.
import assert from "node:assert/strict";
import { Aura, glide, measure as first, outlines, sides } from "../../app/src/lib/aura.ts";
import { halves, innerEnd, measureHalves } from "../../app/src/lib/auraHalves.ts";

/** The floating dock's slab for icons of 48 px (lib/dock.ts, geometry). */
const slab = (n) => { const s = n > 20 ? 40 : 48; return { s, pitchGap: s * 0.3, pad: s * 0.27, dockH: Math.round(s / 0.54), margin: 9, radius: s * 0.4, M: 1.33, reach: 3.4 }; };
const measure = (w, mon, n, dpr) => measureHalves(slab(n), w.orbSize, w.orb, dpr);

const wish = { iconVh: 6, scale: 1.33, orb: true, orbSize: 1, magnify: true, range: 1.7, marginVh: 0.85, gap: 0.3 };
const mon = { long: 1920, height: 1080 };
const names = (n, p = "a") => Array.from({ length: n }, (_, i) => `${p}${i}`);
const make = (n, extra = 0, orbAt = "centre", w = wish) => {
  const icons = [...names(n).map((key) => ({ key, stays: true })), ...names(extra, "r").map((key) => ({ key, stays: false }))];
  return { m: measure({ ...w, orb: orbAt !== "none" }, mon, n + extra, 1), middle: 960, orbAt, ...sides(icons, orbAt), running: new Set(["a1", ...names(extra, "r")]), pointer: null, shown: true, orbScale: 1, speed: 1, still: false };
};
const settle = (a, i, max = 400) => {
  for (let k = 0; k < max; k++) if (!a.step(i, 1 / 60)) return k;
  assert.fail("it never comes to rest");
};
const sorted = (d) => [...d.icons].sort((a, b) => a.x - b.x);
const sound = (d, i, say) => {
  const s = sorted(d);
  for (let k = 1; k < s.length; k++) assert.ok(s[k].x - s[k - 1].x >= (s[k].size + s[k - 1].size) / 2 - 0.5 || Math.min(s[k].there, s[k - 1].there) < 0.6, `${say}: ${s[k - 1].key} and ${s[k].key} overlap`);
  if (i.orbAt !== "none") for (const x of s) assert.ok(Math.abs(x.x - d.shape.orb.x) - x.size / 2 >= d.shape.orb.r - 0.5 || x.there < 0.75, `${say}: ${x.key} is on the orb`);
  assert.ok(d.shape.orb.ring === 0 || d.shape.orb.ring > d.shape.orb.r + 2, `${say}: the glass touches the orb`);
  for (const x of s) assert.ok(x.there < 0.6 || (x.x - x.size / 2 >= d.shape.from - 1 && x.x + x.size / 2 <= d.shape.to + 1), `${say}: ${x.key} sticks out of the end`);
};
for (const orbAt of ["centre", "left", "none"])
  for (const n of [1, 2, 5, 8, 13, 24]) {
    const a = new Aura();
    const i = make(n, 2, orbAt);
    // Forming, a turn round in the middle of it, and forming again.
    let last = null;
    for (let k = 0; k < 90; k++) {
      i.shown = k < 9 || k > 15;
      a.step(i, 1 / 60);
      const d = a.draw(i);
      sound(d, i, `${orbAt} ${n} forming`);
      if (last) assert.ok(Math.abs(d.shape.to - last) < 260, "the end jumps");
      last = d.shape.to;
    }
    settle(a, i);
    const rest = a.draw(i);
    assert.ok(rest.shape.to < 1920 && rest.shape.from > 0, "it does not fit");
    // The pointer goes along: what it is on stays under it, no jumps.
    let before = null;
    const [from, to] = a.rest();
    for (let p = from; p <= to; p += 5) {
      i.pointer = p;
      a.step(i, 1 / 60);
      const d = a.draw(i);
      sound(d, i, `${orbAt} ${n} at ${p}`);
      if (before) for (const x of d.icons) assert.ok(Math.abs(x.x - before.get(x.key)) < 16, `${orbAt} ${n}: ${x.key} jumps ${x.x - before.get(x.key)}`);
      before = new Map(d.icons.map((x) => [x.key, x.x]));
    }
    // It rests on an icon that is as large as it gets.
    const some = rest.icons[Math.min(1, n - 1)];
    i.pointer = some.x;
    settle(a, i);
    const on = a.hit(i, i.pointer);
    assert.equal(on, some.key, `${orbAt} ${n}: what is under the pointer goes from under it`);
    assert.ok(a.draw(i).icons.find((x) => x.key === on).size > i.m.s * 1.2, `${orbAt} ${n}: what is under the pointer does not grow`);
    i.pointer = null;
    settle(a, i);
    const again = a.draw(i);
    for (const x of again.icons) assert.ok(Math.abs(x.x - rest.icons.find((r) => r.key === x.key).x) < 0.2, "it does not come back to where it was");
  }
// An app starts, another ends: the dock grows and shrinks, what is beside it
// moves without a jump, and what has gone is gone.
{
  const a = new Aura();
  const i = make(8, 1);
  settle(a, i);
  const width = () => a.draw(i).shape.to - a.draw(i).shape.from;
  const [one, was] = [width(), new Map(a.draw(i).icons.map((x) => [x.key, x.x]))];
  Object.assign(i, make(8, 2));
  const track = [];
  for (let k = 0; k < 60; k++) {
    a.step(i, 1 / 60);
    track.push(width());
    sound(a.draw(i), i, "starting");
  }
  assert.ok(track.at(-1) > one + i.m.s, "it does not get longer");
  for (let k = 1; k < track.length; k++) assert.ok(track[k] >= track[k - 1] - 0.6 && track[k] - track[k - 1] < 14, "it does not grow evenly");
  for (const x of a.draw(i).icons) if (was.has(x.key)) assert.ok(Math.abs(x.x - was.get(x.key)) < 1.5 || x.key === "r1", `${x.key} moved for a newcomer at the end`);
  Object.assign(i, make(8, 1));
  settle(a, i);
  assert.ok(Math.abs(width() - one) < 0.5, "it does not get as short again");
  assert.equal(a.draw(i).icons.length, 9, "what has gone is still there");
}
// Another order: each slides to its place, through the orb if it must.
{
  const a = new Aura();
  const i = make(8);
  settle(a, i);
  let was = new Map(a.draw(i).icons.map((x) => [x.key, x]));
  const all = [...i.left, ...i.right];
  all.push(all.shift());
  [i.left, i.right] = [all.slice(0, 4), all.slice(4)];
  let most = 0;
  for (let k = 0; k < 120; k++) {
    a.step(i, 1 / 60);
    const now = new Map(a.draw(i).icons.map((x) => [x.key, x]));
    for (const [key, x] of now) if (Math.min(x.there, was.get(key).there) > 0.3) most = Math.max(most, Math.abs(x.x - was.get(key).x));
    was = now;
  }
  assert.ok(most < 60, `an icon jumped ${most.toFixed(0)} px`);
  assert.deepEqual(sorted(a.draw(i)).map((x) => x.key), all);
}
// A slow PC shows the same way in fewer pictures.
for (const hz of [15, 30, 144]) {
  const g = { x: 0, v: 0 };
  for (let t = 0; t < 0.2 - 1e-9; t += 1 / hz) glide(g, 1, 14, 1 / hz);
  assert.ok(Math.abs(g.x - 0.77) < 0.09, `${hz} pictures a second: ${g.x}`);
}
// Less motion: everything is where it belongs at once.
{
  const a = new Aura();
  const i = { ...make(8, 1), still: true, pointer: 700 };
  assert.equal(a.step(i, 1 / 60), false);
  assert.ok(a.draw(i).icons.every((x) => x.there === 1 && Math.abs(x.size - i.m.s) < 0.01));
}
// The first design's outline (archive/AuraDockFirst.tsx) still holds.
console.assert(first(wish, mon, 9, 1).high > 0 && outlines({ from: 0, to: 400, orb: { x: 200, r: 30, ring: 40 }, high: 75, radius: 37, melt: 4, there: 1, swell: { x: 0, h: 0, w: 1 } }).length === 2);
// The glass keeps to its slab and never touches the orb: also at every scaling.
for (const orbAt of ["centre", "left", "none"]) {
  const a = new Aura();
  const i = { ...make(8, 1, orbAt), pointer: 800 };
  settle(a, i);
  const { shape } = a.draw(i);
  for (const inset of [0, 0.5, 1.6]) {
    const all = halves(shape, inset);
    assert.equal(all.length, orbAt === "centre" ? 2 : 1);
    for (const { points, there } of all) {
      assert.equal(there, 1);
      assert.ok(points.length > 30 && points.length <= 256, `${points.length} points`);
      let area = 0;
      points.forEach(([x, y], k) => {
        assert.ok(x >= shape.from + inset - 1e-6 && x <= shape.to - inset + 1e-6 && Math.abs(y) <= shape.high / 2 - inset + 1e-6, `${x}, ${y} is outside`);
        if (orbAt !== "none") assert.ok(Math.hypot(x - shape.orb.x, y) >= shape.orb.r + 4, `the glass is ${Math.hypot(x - shape.orb.x, y) - shape.orb.r} px from the orb`);
        const [nx, ny] = points[(k + 1) % points.length];
        area += x * ny - nx * y;
      });
      assert.ok(Math.abs(area / 2) > 1000, "an outline without a body");
      // It is a slab: straight above and below, round only at its corners, and
      // nowhere thinner than it is high.
      const ends = points.map(([x]) => x), [lo, hi] = [Math.min(...ends), Math.max(...ends)];
      assert.ok(Math.abs(area / 2) > (hi - lo) * (shape.high - 2 * inset) * 0.9 - shape.high * shape.high * 0.35, "a slab that is thinner somewhere");
      if (orbAt === "none") assert.equal(points.filter((_, k) => { const [a, b, c] = [points[k], points[(k + 1) % points.length], points[(k + 2) % points.length]]; return ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) * Math.sign(area) < -1e-6; }).length, 0, "it bends the wrong way");
    }
    if (all.length === 2) {
      // The two ends beside the orb are each other's mirror.
      const near = all.map((o) => Math.min(...o.points.map(([x]) => Math.abs(x - shape.orb.x))));
      assert.ok(Math.abs(near[0] - near[1]) < 1e-6);
    }
  }
}
// The inner end: it follows the orb (widest in the middle), its tips are round,
// and nowhere is there a sharp corner.
for (const [half, ring, tip] of [[44.5, 35, 11.5], [30, 24, 7.8], [89, 71, 23]]) {
  const line = innerEnd(half, ring, tip);
  const middle = line.reduce((m, p) => (Math.abs(p[1]) < Math.abs(m[1]) ? p : m));
  assert.ok(Math.abs(middle[0] - ring) < 0.3 && Math.min(...line.map((p) => p[0])) > ring * 0.5);
  assert.ok(Math.abs(line[0][1] - half) < 1e-6 && Math.abs(line.at(-1)[1] + half) < 1e-6);
  for (let k = 1; k < line.length; k++) assert.ok(line[k][1] < line[k - 1][1] + 1e-6, "it goes back up");
  for (let k = 1; k < line.length - 1; k++) {
    const [a, b, c] = [line[k - 1], line[k], line[k + 1]];
    let turn = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]));
    if (turn > Math.PI) turn = 2 * Math.PI - turn;
    assert.ok(turn < 0.45, `a corner of ${turn.toFixed(2)} at ${b}`);
  }
}
console.log("aura: forms, turns back, magnifies, grows, shrinks and reorders without a jump PASS");

// Groups: at their place, moved with the rest, made, filled and dissolved.
{
  const { withGroups, placedIn, joined, without, groupKey } = await import("../../app/src/lib/auraGroups.ts");
  const pin = (key) => ({ key, name: key, target: key, icon: key });
  const kept = (k) => "abcde".includes(k);
  const eq = (a, b) => assert.deepEqual(a, b);
  let g = joined(["a", "b", "c", "d", "x"], [], pin("d"), "b", pin("b"), "1");
  eq(g, [{ id: "1", name: "Group", after: "a", items: [pin("b"), pin("d")] }]);
  const G = groupKey(g[0]);
  eq(withGroups(["a", "b", "c", "d", "x"], g, kept), ["a", G, "c", "x"]);
  g = placedIn(["c", G, "a", "x"], g);
  eq(withGroups(["c", "a", "b", "d", "x"], g, kept), ["c", G, "a", "x"]);
  // Its neighbour is gone: after the last kept one, before what only runs.
  eq(withGroups(["a", "b", "d", "x"], g, kept), ["a", G, "x"]);
  g = joined(["c", G, "a", "x"], g, pin("a"), G, null, "2");
  eq(g[0].items.map((p) => p.key), ["b", "d", "a"]);
  // Two in a row, the second told by the first; a ring of two still shows both.
  const two = [{ id: "2", name: "", after: "§g:1", items: [] }, { id: "1", name: "", after: "", items: [] }];
  eq(withGroups(["a"], two, kept), ["§g:1", "§g:2", "a"]);
  eq(withGroups(["a", "x"], [{ ...two[0], after: "§g:1" }, { ...two[1], after: "§g:2" }], kept), ["a", "§g:2", "§g:1", "x"]);
  eq(without(without(g, "1", "a"), "1", "d"), []);
  eq(without(g, "9", "a"), g);
}
console.log("aura groups: made, moved, filled, dissolved PASS");

// As many here as there, and nothing hops over the orb for one app more or less.
{
  const of = (n) => Array.from({ length: n }, (_, i) => ({ key: `${i}`, stays: i === 0 }));
  const left = (n, was) => sides(of(n), "centre", was).left.length;
  assert.equal(left(13), 7);
  assert.equal(left(9, 4), 4);
  assert.equal(left(10, 4), 4);
  assert.equal(left(11, 4), 6);
  assert.equal(left(2, 7), 1);
  assert.equal(sides(of(3), "none").left.length, 0);
}
