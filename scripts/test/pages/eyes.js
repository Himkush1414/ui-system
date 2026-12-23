// Runs inside the demo notch (scripts/test/pages.mjs). Goes through every eye
// design as fast as someone can click and faster, leaves the eyes' settings,
// closes the notch in the middle and opens it again. After each step the
// notch must still have something in it.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
let steps = 0;
const alive = (what) => {
  steps++;
  if (!doc.querySelector('button[aria-label$="Open the notch"]')) bad.push(`${what}: the notch is blank`);
  else if (!doc.querySelector("[data-eyes], [data-mood]")) bad.push(`${what}: no eyes`);
};
const tap = (sel) => {
  const el = doc.querySelector(sel);
  if (!el) return false;
  el.click();
  return true;
};
const settings = async () => {
  if (!doc.querySelector('[role="tablist"][aria-label="Notch settings"]')) tap('button[aria-label="Notch settings"]');
  await pause(120);
};
const section = async (label) => {
  await settings();
  const t = [...doc.querySelectorAll('[aria-label="Notch settings"] [role="tab"]')].find((b) => b.textContent.trim() === label);
  if (!t) return bad.push(`no section ${label}`);
  t.click();
  await pause(60);
};
await section("Eyes");
const kinds = [...doc.querySelectorAll('[role="radiogroup"][aria-label="Eyes"] [role="radio"]')].map((b) => b.textContent.trim());
if (kinds.length < 10) bad.push(`only ${kinds.length} designs`);
const pick = (i) => doc.querySelectorAll('[role="radiogroup"][aria-label="Eyes"] [role="radio"]')[i]?.click();
for (const wait of [60, 16, 0]) {
  for (let i = 0; i < kinds.length; i++) {
    pick(i);
    if (wait) await pause(wait);
  }
  await pause(80);
  alive(`all designs, ${wait} ms apart`);
}
// Each design, then away from its settings: this is what left it blank.
for (let i = 0; i < kinds.length; i++) {
  await section("Eyes");
  pick(i);
  await section("Colour and glass");
  alive(`${kinds[i]}, then another section`);
  await section("Eyes");
  pick(i);
  tap('button[role="tab"][aria-label="Music"]');
  await pause(120);
  alive(`${kinds[i]}, then the music page`);
}
// Closed in the middle of it, and opened again while it still moves.
for (let i = 0; i < kinds.length; i++) {
  await section("Eyes");
  pick(i);
  doc.querySelector('[role="radiogroup"][aria-label="Eyes"]')?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await pause([0, 40, 120, 260][i % 4]);
  alive(`${kinds[i]}, closed`);
  tap('button[aria-label$="Open the notch"]');
  await pause([20, 300][i % 2]);
  alive(`${kinds[i]}, opened again`);
}
// While it nods to music, and with the song stopping and starting.
const bench = doc.defaultView.uisDemo;
const song = (playing) => ({ title: "Test song", artist: "Nobody", playing, app: "demo:music", art: null, position: 1000, duration: 200000, at: Date.now(), canNext: true, canPrevious: true, canSeek: true, rate: 1, players: [], player: 1 });
for (let i = 0; i < kinds.length * 3; i++) {
  bench.emit("media-changed", song(i % 4 !== 3));
  bench.emit("beat", (i % 5) / 4);
  bench.set({ overrides: { notch: { face: { on: true, kind: ["normal", "wide", "robot", "cat", "smiley", "glasses"][i % 6] } } } });
  await pause([0, 16, 50][i % 3]);
}
await pause(100);
alive("all designs with music");
// A design this version does not know (or that fails): Normal instead.
bench.set({ overrides: { notch: { face: { kind: "not-a-design" } } } });
await pause(150);
alive("an unknown design");
if (doc.querySelector('button[aria-label$="Open the notch"] [data-eyes]:not([data-eyes="normal"])')) bad.push("an unknown design is not drawn as Normal");
bench.set({ overrides: { notch: { face: { kind: "cat" } } } });
await pause(150);
if (!doc.querySelector('button[aria-label$="Open the notch"] [data-eyes="cat"]')) bad.push("a good design after a failed one is not drawn");
alive("at the end");
return { steps, kinds, bad };
