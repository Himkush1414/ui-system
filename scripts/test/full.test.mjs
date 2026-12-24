// The wide notch: which four faces it has, what they say, and the lines about
// what goes on (lib/full.ts). Its shape is measured with the others in
// notch.test.mjs and mac.test.mjs.
import assert from "node:assert/strict";
import { FACES, WATCH, ahead, chosen, pick, steps, watched } from "../../app/src/lib/full.ts";
import { NAMES } from "../../app/src/lib/names.ts";
import { NOTCH_STYLES, TILES, presetsOf, shapeFor, windowSize } from "../../app/src/lib/notch.ts";

const now = new Date(2026, 11, 24, 14, 0, 0).getTime();
const min = 60_000;
const none = { media: null, timers: [], power: null, alerts: 0, sound: null, reminders: [], now };
const ids = (l) => l.map((x) => x.id);

assert.deepEqual(ids(chosen(["music", "timers", "alerts", "battery"], true)), ["music", "timers", "alerts", "battery"]);
assert.deepEqual(ids(chosen(["music", "timers", "alerts", "battery"], false)), ["music", "timers", "alerts", "sound"], "no battery: no gap");
assert.deepEqual(ids(chosen([], true)), ids(WATCH.slice(0, FACES)));
assert.deepEqual(ids(chosen(["nonsense", "sound", "sound"], true)), ["sound", "music", "timers", "alerts"], "known ones, once each");
assert.deepEqual(pick(["music", "timers", "alerts", "battery"], "sound"), ["music", "timers", "alerts", "sound"]);
assert.deepEqual(pick(["music", "timers", "alerts", "battery"], "music"), ["music", "timers", "alerts", "battery"]);
for (const w of WATCH) {
  assert.ok(TILES.some((t) => t.id === w.tab), `${w.id} opens a page there is`);
  assert.doesNotThrow(() => watched(w.id, none), `${w.id} with nothing known`);
}

const song = { title: "Song", artist: "Someone", playing: true };
assert.deepEqual(watched("music", { ...none, media: song }), { value: "Song", mood: "happy" });
assert.equal(watched("music", { ...none, media: { ...song, playing: false } }).mood, "calm");
const timer = (ms, id = 1, ends = now + ms) => ({ id, label: "Tea", total: 10 * min, ends, left: ms });
assert.deepEqual(watched("timers", { ...none, timers: [timer(5 * min), timer(9 * min, 2)] }), { value: "5:00 +1", mood: "calm" });
assert.equal(watched("timers", { ...none, timers: [timer(30_000)] }).mood, "alert", "nearly over");
assert.deepEqual(watched("timers", { ...none, timers: [timer(5 * min, 1, 0)] }), { value: "5:00", mood: "asleep" }, "paused");
const power = (percent, more) => ({ hasBattery: true, percent, charging: false, pluggedIn: false, saver: false, secondsLeft: null, ...more });
assert.equal(watched("battery", { ...none, power: power(12) }).mood, "alert");
assert.equal(watched("battery", { ...none, power: power(12, { pluggedIn: true, charging: true }) }).mood, "happy");
assert.equal(watched("sound", { ...none, sound: { level: 0.4, muted: true } }).value, "Muted");
assert.equal(watched("sound", { ...none, sound: { level: 0.4, muted: false } }).value, "40 %");

// Reminders: only what still comes today.
const reminders = [{ text: "over", at: now - min }, { text: "later", at: now + 90 * min }, { text: "soon", at: now + 5 * min }, { text: "tomorrow", at: now + 24 * 60 * min }, { text: "ticked", at: now + min, done: true }];
assert.deepEqual(ahead({ reminders, now }).map((r) => r.text), ["soon", "later"]);
assert.equal(watched("reminders", { ...none, reminders }).mood, "alert");

// The lines: over, now, next, and never more than there is room for.
const history = [{ id: 7, at: now - 5 * min, kind: "timer", title: "Focus" }, { id: 6, at: now - 90 * min, kind: "timer", title: "long ago" }, { id: 5, at: now - 10 * min, kind: "song", title: "a song" }, { id: 4, at: now - 20 * min, kind: "reminder", title: "Call" }];
assert.deepEqual(steps(none, []), []);
assert.deepEqual(steps(none, history).map((s) => [s.text, s.state]), [["Call", "done"], ["Focus", "done"]], "oldest first, only what was ours to do");
const busy = { ...none, media: song, timers: [timer(5 * min)], reminders };
assert.deepEqual(steps(busy, history).map((s) => [s.text, s.state]), [["Tea", "now"], ["Song", "now"], ["soon", "next"]]);
for (let most = 1; most < 6; most++) for (const f of [none, busy, { ...busy, timers: [1, 2, 3, 4, 5].map((i) => timer(i * min, i)) }]) {
  const l = steps(f, history, most);
  assert.ok(l.length <= most, "never too many");
  assert.equal(new Set(ids(l)).size, l.length);
  const order = l.map((s) => ["done", "now", "next"].indexOf(s.state));
  assert.deepEqual(order, [...order].sort(), "over, now, next");
  if (f !== none) assert.equal(l.find((s) => s.state === "now")?.state, "now", "what goes on is never left out");
}

// Short and very wide, as measured in the reference.
const look = NOTCH_STYLES.find((s) => s.id === "full");
assert.equal(look.label, NAMES.fullNotch);
let n = 0;
for (const mon of [{ width: 1280, height: 720 }, { width: 853, height: 480 }, { width: 1920, height: 1080 }, { width: 3840, height: 2160 }])
  for (const { size } of presetsOf("full")) for (const scale of [1, 1.25, 1.5, 2]) for (const [st, view] of [["closed"], ["open", "home"], ["open", "page"], ["hello"], ["message"]]) {
    const l = { style: "full", size, fit: true, curves: 1, need: 0, greet: 0, scale, view };
    const [w, s] = [windowSize(l, mon), shapeFor(st, l, mon)];
    assert.ok(s.w + 2 * s.s <= w.w && s.h <= w.h && w.w <= mon.width && w.h <= mon.height, `${st} ${view} fits`);
    if (mon.width >= 1280 && st === "closed") assert.ok(s.w / s.h > 8, `closed ${s.w / s.h}`);
    if (mon.width >= 1920 && view === "home") assert.ok(Math.abs(s.w / s.h / 4.3 - 1) < 0.13, `open ${s.w / s.h}`);
    n++;
  }
console.log(`full: ${WATCH.length} faces, the lines, ${n} shapes PASS`);
