// What stands beside the song (app/src/lib/beside.ts): invented players only.
import assert from "node:assert/strict";
import { BESIDE, Levels, barAt, besideOf, playerName, shownBeside } from "../../app/src/lib/beside.ts";

assert.deepEqual([besideOf("sound"), besideOf("gone"), besideOf("full")], ["sound", "auto", "full"]);
for (const want of BESIDE.map((b) => b.id).filter((b) => b !== "full"))
  for (const words of ["looking", "none", "plain", "timed"])
    for (const n of [0, 1, 2, 5]) {
      const got = shownBeside(want, words, n);
      const should = want === "lyrics" ? "lyrics" : want === "players" && n > 1 ? "players" : want === "auto" && words === "timed" ? "lyrics" : "sound";
      assert.equal(got, should, `${want}, ${words}, ${n} players`);
    }
assert.deepEqual(
  [playerName("chrome.exe", 1), playerName("C:\\x\\Some Player.exe", 1), playerName("Maker.CoolMusic_zpdnekdrzrea0!CoolMusic", 1), playerName("308046B0AF4A39CB", 2), playerName(null, 3), playerName("demo:music", 1)],
  ["Chrome", "Some Player", "CoolMusic", "Player 2", "Player 3", "Music"],
);
// A beat runs outwards, both sides alike; silence sinks to nothing.
const L = new Levels();
assert.equal(barAt(L, 0, 3, 21), 0, "nothing heard yet");
for (let t = 0; t <= 1000; t += 50) L.add(t, t >= 500 && t < 550 ? 0.9 : 0);
const row = (now) => Array.from({ length: 21 }, (_, i) => barAt(L, now, i, 21));
const top = (r) => r.indexOf(Math.max(...r));
for (const now of [560, 700, 860]) row(now).forEach((v, i, r) => (assert.ok(v >= 0 && v <= 1), assert.ok(Math.abs(v - r[20 - i]) < 1e-9, "the sides differ")));
assert.ok(10 - top(row(560)) < 10 - top(row(760)), "it does not run outwards");
for (let t = 1050; t < 3000; t += 50) L.add(t, 0);
assert.ok(Math.max(...row(3000)) < 0.001, "it never rests");
console.log("beside: PASS");
