// Song texts from files (app/src/lib/lyrics.ts): times, offsets, several times
// for a line, plain text, which line is sung, and grounds white text reads on.
import assert from "node:assert/strict";
import { parseLyrics, lineAt, untilNext, quiet, mood, MOOD } from "../../app/src/lib/lyrics.ts";

const L = parseLyrics("[ar:Someone]\r\n[offset:+500]\r\n[00:12.5]Second <00:12.90>line\r\n[00:01.00][01:00:25]  First   again \r\n[00:20.00]\r\n[00:21.00]\r\n[00:30]Last\r\n");
assert.ok(L.timed);
assert.deepEqual(L.lines, [{ at: 500, text: "First again" }, { at: 12000, text: "Second line" }, { at: 19500, text: "" }, { at: 29500, text: "Last" }, { at: 59750, text: "First again" }]);
assert.equal(lineAt(L.lines, 0), -1);
assert.equal(lineAt(L.lines, 500), 0);
assert.equal(lineAt(L.lines, 20000), 2);
assert.equal(lineAt(L.lines, 1e9), 4);
assert.equal(untilNext(L.lines, 0, 1000), 11000);
assert.equal(untilNext(L.lines, 4, 1e9), null);
const P = parseLyrics("\n[ti:x]\nOne\n\n\nTwo [live]\n\n");
assert.deepEqual([P.timed, P.lines.map((l) => l.text)], [false, ["One", "", "Two [live]"]]);
assert.equal(parseLyrics("").lines.length, 0);
assert.equal(parseLyrics("[00:01.00]\n[00:02.00]").timed, false);
assert.ok(parseLyrics("a\n".repeat(99999)).lines.length <= 1500);

const lum = (c) => c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const px = new Uint8ClampedArray(MOOD.w * MOOD.h * 4);
let least = 99;
for (const set of [[[255, 240, 40], [255, 255, 255], [40, 255, 90]], [[230, 30, 40], [20, 40, 220], [240, 120, 30]], [[0, 0, 0]]]) {
  for (const t of [0, 31, 400]) {
    mood(px, set.map(quiet), t, 1);
    for (let i = 0; i < px.length; i += 4) least = Math.min(least, 1.05 / (lum([px[i], px[i + 1], px[i + 2]]) + 0.05));
  }
}
assert.ok(least >= 5.9, `white text on the ground: ${least.toFixed(1)}:1`);
console.log(`lyrics: times, offsets, plain text, the line that is sung; ground at least ${least.toFixed(1)}:1 PASS`);
