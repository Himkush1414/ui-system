// The notch's rules (docs/NOTCH_SPEC.md): when it shows, its shapes on every
// screen size, and its springs. Pure. The same shape and spring numbers are
// tested on the Rust side (app/src-tauri/src/notch.rs).
//
//   node scripts/test/notch.test.mjs
import assert from "node:assert/strict";
import { ARRANGE, dressed, NOTCH_STYLES, styleOf, CLOSING, LIMITS, PRESETS, OPENING, SIZE, TILES, age, clock, dateText, clipFrames, firstStage, moveAt, moveLength, onShape, outline, roomFor, shapeFor, span, spring, stage, startMove, stateFor, under, watchesEdge, windowSize } from "../../app/src/lib/notch.ts";

// ---- when it shows: every combination of facts
const idles = ["smart", "always", "sometimes", "hover"];
let n = 0;
for (const idle of idles)
  for (let bits = 0; bits < 256; bits++) {
    const f = { idle, covered: !!(bits & 1), fullscreen: !!(bits & 2), called: !!(bits & 4), open: !!(bits & 8), message: bits & 16 ? "message" : false, peek: !!(bits & 32), away: !!(bits & 64), compact: !!(bits & 128) };
    const s = stateFor(f);
    if (f.fullscreen) assert.equal(s, "hidden", "never over a full-screen app");
    else if (f.open) assert.equal(s, "open");
    else if (f.away && !f.called) assert.equal(s, "hidden", "sent away: only a call brings it");
    else if (f.message) assert.equal(s, "message");
    else if (f.called) assert.equal(s, "closed", "called: always there");
    else assert.equal(s, { always: f.compact ? "compact" : "closed", smart: f.covered ? "hidden" : f.compact ? "compact" : "closed", sometimes: f.peek ? "closed" : "hidden", hover: "hidden" }[idle]);
    // It can always be called back, and only then is the edge watched.
    assert.equal(watchesEdge(s, f), s === "hidden" && !f.fullscreen);
    n++;
  }

// A message comes as the badge, the words, and the badge again.
const base = { idle: "smart", covered: true, fullscreen: false, called: false, open: false, message: "badge", peek: false };
assert.equal(stateFor(base), "badge");
assert.equal(stateFor({ ...base, message: "message" }), "message");
assert.equal(stateFor({ ...base, message: "message", open: true }), "open");

// ---- size and contents never disagree (the freeze of 21 Dec 2026)
{
  const l = { style: "attached", size: PRESETS[0].size, curves: 1, need: 0, fit: true, scale: 1 };
  const mon = { width: 1920, height: 1080 };
  const look = (state) => ({ state, shape: shapeFor(state, l, mon) });
  const want = (s, state) => stage(s, { type: "want", ...look(state) });
  const fits = (s) => roomFor(s.shown).every((v, i) => v <= s.room[i] + 1e-9);
  const start = () => { let s = want(firstStage(look("hidden")), "closed"); return stage(s, { type: "granted", id: s.asked.id }); };

  // Windows does not answer: whatever is hovered or pressed, it stays small, contents too.
  let s = start();
  assert.equal(s.shown.state, "closed");
  for (const st of ["open", "closed", "open", "message", "open", "open"]) {
    s = want(s, st);
    assert.equal(s.shown.state, "closed", "nothing bigger is drawn without room");
    assert.deepEqual(s.shown.shape, look("closed").shape);
  }
  const late = s.asked.id;
  // An answer to an older question changes nothing; the right one opens it.
  assert.equal(stage(s, { type: "granted", id: late - 1 }), s);
  assert.equal(stage(s, { type: "granted", id: late }).shown.state, "open");
  // The cursor left before the answer came: it does not open after all.
  const left = want(s, "closed");
  assert.equal(left.asked, null);
  assert.equal(stage(left, { type: "granted", id: late }).shown.state, "closed");
  // Refused: still whole, and it may be asked for again.
  const no = stage(s, { type: "refused", id: late });
  assert.equal(no.shown.state, "closed");
  assert.ok(want(no, "open").asked.id > late);

  // Any order of events, 20000 of them: what is drawn always has its room.
  let seed = 7;
  const rnd = (k) => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
  s = start();
  const seen = new Set();
  for (let i = 0; i < 20000; i++) {
    const k = rnd(10);
    if (k < 5) s = want(s, ["hidden", "closed", "badge", "message", "open"][rnd(5)]);
    else if (k < 8) s = stage(s, { type: "granted", id: s.ids - rnd(3) });
    else if (k < 9) s = stage(s, { type: "refused", id: s.ids - rnd(2) });
    else if (!s.asked) s = stage(s, { type: "trimmed" });
    assert.ok(fits(s), `step ${i}: ${s.shown.state} without room`);
    assert.deepEqual(s.shown.shape, look(s.shown.state).shape, "the shape belongs to the state");
    seen.add(s.shown.state);
  }
  assert.equal(seen.size, 5);
}

// ---- shapes fit every screen, and their edges lie on whole physical pixels
const near = (v) => Math.abs(v - Math.round(v)) < 1e-6;
let shapes = 0;
for (const [pw, ph] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [3840, 2160], [2560, 1080], [3440, 1440], [1080, 1920]])
  for (const scale of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5])
    for (const { id: style } of NOTCH_STYLES)
      for (const arrange of ARRANGE.map((a) => a.id))
      for (const size of scale % 0.5 && arrange !== "own" ? [PRESETS[0].size] : [...PRESETS.map((p) => p.size), Object.fromEntries(Object.entries(LIMITS).map(([k, l]) => [k, l[0]])), Object.fromEntries(Object.entries(LIMITS).map(([k, l]) => [k, l[1]]))])
        for (const curves of [0.3, 1, 1.4])
          for (const need of [0, 230.4])
            for (const fit of [true, false]) {
              const mon = { width: pw / scale, height: ph / scale };
              const l = { style, arrange, view: "page", extra: 42, size, curves, need, fit, scale };
              const w = windowSize(l, mon);
              const where = `${pw}x${ph} at ${scale}, ${style}`;
              assert.ok(w.w <= mon.width, `window ${w.w} wider than ${where}`);
              assert.ok(w.openH <= mon.height * 0.81, `open notch taller than ${where}`);
              for (const st of ["closed", "compact", "greet", "hello", "badge", "message", "open", "hidden"]) {
                const sh = shapeFor(st, l, mon);
                const pts = outline(sh);
                const xs = pts.map((p) => p[0]);
                const ys = pts.map((p) => p[1]);
                assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= w.w, `${st} inside its window at ${where}`);
                assert.ok(Math.max(...ys) <= w.h, `${st} not cut below at ${where}`);
                assert.ok(pts.every((p) => p.every(Number.isFinite)));
                assert.equal(pts.length, 62);
                if (st === "hidden") assert.ok(Math.max(...ys) < 0, "hidden is above the screen");
                else {
                  // Attached: over the screen's edge, so nothing shows between.
                  if (styleOf(style).hangs) assert.equal(Math.min(...ys), -SIZE.over);
                  assert.ok(near(sh.y * scale) && near(sh.h * scale) && near((sh.w / 2) * scale) && near(sh.s * scale) && near(sh.cx * scale), `${st} on whole pixels at ${where}: ${JSON.stringify(sh)}`);
                }
                shapes++;
              }
              const [tiny, full] = [shapeFor("compact", l, mon), shapeFor("closed", l, mon)];
              assert.ok(tiny.w < full.w && tiny.h < full.h && tiny.y === full.y && tiny.cx === full.cx, `shrunk, it is smaller and in the same place: ${where}`);
              if (style === "bead") assert.ok(Math.abs(shapeFor("closed", l, mon).w - shapeFor("closed", l, mon).h) <= 2 / scale + 1e-6, "a bead is round, and reports no width of its own");
              else assert.ok(shapeFor("closed", l, mon).w >= Math.min(need, w.w - 2 * SIZE.shoulder - 20) - 1, "never narrower than what it shows");
            }

// ---- springs: the numbers measured in the recording
const x = (t) => spring(0, 0, 1, t, OPENING.w, OPENING.z)[0];
let peak = [0, 0];
for (let t = 0; t < 0.6; t += 0.001) if (x(t) > peak[1]) peak = [t, x(t)];
assert.ok(peak[0] > 0.23 && peak[0] < 0.25 && peak[1] > 1.005 && peak[1] < 1.02, `peak ${peak}`);
assert.ok(x(0.2) > 0.95, "most of the way after 200 ms");
for (let t = 0; t < 0.6; t += 0.005) assert.ok(spring(0, 0, 1, t, CLOSING.w, CLOSING.z)[0] <= 1, "closing never goes past");

const l = { style: "attached", size: PRESETS[1].size, curves: 1, need: 0, fit: true, scale: 1 };
const hd = { width: 1920, height: 1080 };
const [closed, open] = [shapeFor("closed", l, hd), shapeFor("open", l, hd)];
assert.deepEqual([closed.w, closed.h, closed.s, open.w, open.h], [148, 30, 12, 560, 260]);
const first = startMove(null, closed, CLOSING.w, 1, 0);
const m = startMove(first, open, OPENING.w, OPENING.z, 1000);
const mid = moveAt(m, 1080);
const back = startMove(m, closed, CLOSING.w, 1, 1080);
assert.deepEqual(back.from, mid.at, "an interrupted movement goes on from where it is");
assert.deepEqual(back.speed, mid.speed, "with its speed");
assert.ok(moveLength(m) > 250 && moveLength(m) < 600, `opening takes ${moveLength(m)} ms`);
assert.ok(moveLength(startMove(m, closed, CLOSING.w, 1, 2000)) < 500);
const frames = clipFrames(m);
assert.equal(frames.length, 31);
assert.equal(new Set(frames.map((f) => f.split("L").length)).size, 1, "every key frame has the same points");

// ---- the cursor
assert.ok(onShape(closed, closed.cx, 10) && onShape(closed, closed.cx + 74, 29) && !onShape(closed, closed.cx + 90, 10) && !onShape(closed, closed.cx, 40));

// The two first types are as they always were; the newer ones have room for their icons.
assert.deepEqual(NOTCH_STYLES.slice(0, 2).map((s) => [s.id, s.icons, s.closed, s.openR, ...s.more]), [["attached", "top", "line", 28, 0, 0], ["floating", "top", "line", 28, 0, 0]]);
assert.ok(NOTCH_STYLES.length >= 5 && new Set(NOTCH_STYLES.map((s) => s.icons)).size >= 4, "different places for the icons");
for (const a of ["own", "gone", undefined]) assert.equal(styleOf("deck", a), styleOf("deck"), "as the shape has it");
assert.deepEqual([styleOf("bead", "list").icons, styleOf("bead", "list").closed], ["list", "bead"], "the content changes, the shape does not");
assert.equal(styleOf("side").id, "side");
assert.equal(styleOf("gone").id, "attached", "an unknown type is the first one");

const pill = shapeFor("closed", { ...l, style: "floating" }, hd);
for (const y of [0, 3, 7]) assert.ok(under(pill, pill.cx, y) && !under(pill, pill.cx + pill.w, y), "the gap above the floating pill counts as on it, only over the pill");
assert.ok(!under(pill, pill.cx, pill.y + pill.h + 6));

// ---- wording
assert.deepEqual([span(65_000), span(3_700_000), span(-5), span(999)], ["1:05", "1:01:40", "0:00", "0:01"]);
assert.deepEqual([age(0, 30_000), age(0, 5 * 60_000), age(0, 3 * 3_600_000), age(0, 50 * 3_600_000)], ["now", "5 min", "3 h", "2 d"]);
const noon = new Date(2026, 11, 7, 15, 5, 9);
assert.equal(clock(noon, { hours: "24" }, "en-GB"), "15:05");
assert.equal(clock(noon, { hours: "24", seconds: true }, "en-US"), "15:05:09");
assert.match(clock(noon, { hours: "12" }, "en-US"), /^3:05\sPM$/);
assert.deepEqual(["none", "short", "weekday", "long"].map((d) => dateText(noon, d, "en-GB")), ["", "Mon 7 Dec", "Monday", "Monday 7 December"]);
assert.equal(new Set(TILES.map((t) => t.id)).size, 16);
console.log(`notch: ${n} states, ${shapes} shapes on 8 screens at 7 scalings, springs PASS`);

// ---- a type that comes with a material: only while nobody chose one
{
  const bare = { back: "none", shut: "", hue: "", haze: 0.2, lens: false, solid: false, gradient: "none", open: "", closed: "" };
  assert.equal(dressed(bare, "attached", "floating"), null);
  const drop = dressed(bare, "attached", "drop");
  assert.deepEqual([drop.back, drop.shut, drop.lens], ["frost", "same", false]);
  assert.deepEqual(dressed({ ...bare, ...drop }, "drop", "prism").lens, true, "from one to the other");
  assert.deepEqual(dressed({ ...bare, ...drop }, "drop", "attached"), { back: "none", shut: "", hue: "", haze: 0.2, lens: false }, "and black again");
  for (const own of [{ back: "stars" }, { solid: true }, { open: "#123456" }, { gradient: "dusk" }]) assert.equal(dressed({ ...bare, ...own }, "attached", "drop"), null, "what someone chose stays");
  assert.equal(dressed({ ...bare, ...drop, haze: 0.9 }, "drop", "attached"), null);
}
