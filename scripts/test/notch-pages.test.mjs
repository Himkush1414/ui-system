// What the notch's pages work out by themselves: where the song is, its wavy
// line, readable colours, and reminders in plain words. Pure.
import assert from "node:assert/strict";
import { nextScene } from "../../app/src/lib/scenes.ts";
import { BACKS, SKIES, backColors, backGround, backOf, deepen, skyOf } from "../../app/src/lib/backgrounds.ts";
import { GRADIENTS, contrast, hex, lively, readable, rgb, wantsWhite } from "../../app/src/lib/colour.ts";
import { parseReminder, week } from "../../app/src/lib/remind.ts";
import { WAVE, lengthKnown, songAt, steady, wavePath } from "../../app/src/lib/song.ts";

// ---- the song
const m = { position: 10_000, duration: 200_000, at: 1_000_000, playing: true, rate: 1 };
assert.equal(songAt(m, 1_005_000), 15_000);
assert.equal(songAt({ ...m, rate: 1.5 }, 1_010_000), 25_000, "faster playback");
assert.equal(songAt({ ...m, playing: false }, 1_005_000), 10_000);
assert.equal(songAt(m, 9_000_000), 200_000, "never past its end");
assert.equal(songAt({ ...m, duration: 0 }, 1_005_000), 15_000, "a live stream has no end");
assert.ok(lengthKnown(m));
assert.ok(lengthKnown({ ...m, at: 0 }), "a position without a time still counts");
for (const odd of [{ duration: 0 }, { duration: 400 }, { duration: 9e12 }, { at: 0, position: 0 }]) assert.ok(!lengthKnown({ ...m, ...odd }), `no line for ${JSON.stringify(odd)}`);
// Reports that come late and rounded to whole seconds: the line stays smooth.
let shown = null;
let most = 0;
for (let t = 0; t < 20_000; t += 16) {
  const target = Math.floor(t / 1000) * 1000 + 700 * (Math.floor(t / 1000) % 2);
  const was = shown;
  shown = steady(shown, target, 16, true);
  if (was !== null) {
    assert.ok(shown >= was, "never backwards while it plays");
    most = Math.max(most, shown - was);
  }
}
assert.ok(most < 16 + 1500 * 0.05, `no jump of a second (largest step ${most.toFixed(1)} ms)`);
assert.equal(steady(5_000, 90_000, 16, true), 90_000, "a seek is followed at once");

const ys = (d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[QL]|$)/g)].map((x) => [Number(x[1]), Number(x[2])]);
for (const width of [3, 40, 173.4, 480])
  for (const phase of [0, 0.3, 0.77]) {
    const p = ys(wavePath(width, phase, 1));
    assert.ok(p.every(([x, y]) => Number.isFinite(x) && Math.abs(y) <= WAVE.height + 0.01 && x <= width + 0.1));
    assert.ok(Math.abs(p.at(-1)[1]) < 0.01, "flat where it meets the handle");
  }
assert.equal(wavePath(100, 0.4, 0), "M0 0H100.0", "paused: a flat line");
assert.equal(wavePath(0, 0, 1), "");

// ---- colours
assert.deepEqual(rgb("#5b3DF5"), [91, 61, 245]);
assert.equal(rgb("red"), null);
assert.equal(hex([255, 0, 300]), "#ff00ff");
assert.ok(wantsWhite([10, 10, 30]) && !wantsWhite([240, 230, 200]));
for (const c of ["#000000", "#7a1f1f", "#1b1bff", "#ffffff", "#808080"])
  for (const on of ["#0e0e12", "#f6f6f9", "#5b3df5"]) assert.ok(contrast(readable(rgb(c), rgb(on)), rgb(on)) >= 4.5, `${c} on ${on}`);
for (const b of [...BACKS, ...SKIES]) for (const c of backColors(b.id, null) ?? []) assert.ok(contrast(c, [255, 255, 255]) >= 5.2, `white text on ${b.id} ${hex(c)}`);
for (const c of ["#ffffff", "#ffe600", "#00ffd0", "#ff3b6b", "#123456", "#000000"]) {
  assert.ok(contrast(deepen(rgb(c)), [255, 255, 255]) >= 6.4, `album colour ${c}`);
  for (const d of backColors("album", c)) assert.ok(contrast(d, [255, 255, 255]) >= 6.4 && wantsWhite(backGround(backColors("album", c))), `album from ${c}: ${hex(d)}`);
}
assert.equal(backColors("album", null), null, "no song: the notch as it is");
assert.equal(SKIES.length, 9);
for (const s of SKIES) assert.ok(skyOf(s.id) && backOf(s.id) === s.id);
assert.equal(backOf("sky:gone"), "none");
assert.equal(backColors("nonsense", null), null, "a background this version does not know");
for (const g of GRADIENTS) for (const c of [g.from, g.to]) assert.ok(contrast(rgb(c), [255, 255, 255]) >= 4.5, `white text on ${g.id} ${c}`);
const red = lively(Array.from({ length: 400 }, (_, i) => (i % 100 < 30 ? [200, 30, 40, 255] : [128, 128, 128, 255])).flat());
assert.ok(red && red[0] > 180 && red[1] < 60);
assert.equal(lively(Array.from({ length: 100 }, () => [90, 90, 90, 255]).flat()), null, "a grey picture has no accent");

// ---- reminders (Monday 21 December 2026, 14:30)
const now = new Date(2026, 11, 21, 14, 30);
const at = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const cases = [
  ["call mum 6pm", "Call mum", at(2026, 12, 21, 18)],
  ["call mum 9am", "Call mum", at(2026, 12, 22, 9)],
  ["tomorrow 9:30 dentist", "Dentist", at(2026, 12, 22, 9, 30)],
  ["tea in 20 min", "Tea", now.getTime() + 20 * 60_000],
  ["in an hour leave", "Leave", now.getTime() + 3_600_000],
  ["fri 14:00 review", "Review", at(2026, 12, 25, 14)],
  ["standup monday at 10", "Standup", at(2026, 12, 28, 10)],
  ["24 dec 10am presents", "Presents", at(2026, 12, 24, 10)],
  ["pay rent on march 1st", "Pay rent", at(2027, 3, 1, 9)],
  ["dinner tonight", "Dinner", at(2026, 12, 21, 20)],
  ["remind me to water plants at noon tomorrow", "Water plants", at(2026, 12, 22, 12)],
  ["lunch 12 pm", "Lunch", at(2026, 12, 22, 12)],
  ["buy 3 apples", "Buy 3 apples", now.getTime() + 3_600_000],
  ["flight 12.45pm day after tomorrow", "Flight", at(2026, 12, 23, 12, 45)],
];
for (const [say, text, when] of cases) assert.deepEqual(parseReminder(say, now), { text, at: when }, say);
assert.deepEqual(parseReminder("bake a cake", now, new Date(2026, 11, 30)), { text: "Bake a cake", at: at(2026, 12, 30, 9) }, "the day picked in the month");
assert.equal(parseReminder("6pm", now), null, "a time alone is no reminder");
assert.equal(parseReminder("  ", now), null);
assert.deepEqual([week(new Date(2026, 11, 7)), week(new Date(2027, 0, 1)), week(new Date(2027, 0, 4))], [50, 53, 1]);
// ---- the idle Home's scenes: another one each time, only what has something to show
{
  const all = { drift: true, orbit: true, dots: true, buddy: true, waves: true, song: true, sky: true };
  const quiet = { ...all, waves: false, song: false, sky: false };
  let now = null;
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const next = nextScene(now, i % 2 ? all : quiet, ((i * 37) % 100) / 100);
    assert.notEqual(next, now);
    if (i % 2 === 0) assert.ok(quiet[next], `${next} has nothing to show`);
    seen.add((now = next));
  }
  assert.equal(seen.size, 7, "every scene comes up");
  for (const chance of [-1, 0, 1, 5, NaN]) assert.ok(all[nextScene("drift", all, chance)] ?? true);
  assert.equal(nextScene("drift", { drift: true }, 0.5), "drift", "the only one stays");
}

console.log(`notch-pages: song line, ${cases.length} reminders in words, colours PASS`);
