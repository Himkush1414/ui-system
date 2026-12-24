// Every page of the notch's settings, from every other one, slowly and fast,
// with and without music, with every kind of eyes: none ever stops working.
// (22 Dec 2026: leaving one called a promise as its clean-up.)
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const song = (playing) => bench.emit("media-changed", { title: "One", artist: "Demo", playing, app: "demo:music", art: null, position: 5000, at: Date.now(), duration: 200_000, canNext: true, canPrevious: true, canSeek: true, rate: 1, shuffle: null, canShuffle: false, repeat: null, canRepeat: false, players: [], player: 1 });
const tabs = () => [...doc.querySelectorAll('[role="tablist"][aria-label="Notch settings"] [role="tab"]')];
const broken = () => /stopped working|went wrong/i.test(doc.body.textContent);
const logged = () => bench.calls.filter(([c, a]) => c === "ui_log" && /failed/.test(a?.msg ?? "")).map(([, a]) => a.msg);
await pause(400);
const n = tabs().length;
check(`all the settings pages are there (${n})`, n >= 12);
let hops = 0;
const hop = async (i, ms) => {
  tabs()[i].click();
  hops++;
  await pause(ms);
  const t = tabs()[i];
  if (broken() || t?.getAttribute("aria-selected") !== "true" || !doc.querySelector('[role="tabpanel"] [role="tabpanel"]')?.textContent.trim()) bad.push(`${t?.textContent}: did not open`);
};
// In a row, and from each to each other.
for (let i = 0; i < n; i++) await hop(i, 60);
for (let a = 0; a < n && bad.length < 5; a++)
  for (let b = 0; b < n; b++) if (a !== b) { await hop(a, 0); await hop(b, 0); }
// As fast as a hand can click, without waiting for anything.
for (let i = 0; i < 60; i++) tabs()[(i * 7) % n].click();
await pause(200);
check("fast clicks", !broken());
for (const playing of [true, false]) {
  song(playing);
  for (const kind of ["normal", "wide", "robot", "cat", "smiley", "glasses", "dragon", "visor", "astro", "alien", "fox", "panda", "ghost", "pixel", "ninja", "halo", "orb"]) {
    bench.set({ overrides: { notch: { face: { on: true, kind } } } });
    await pause(20);
    for (let i = 0; i < n; i++) await hop(i, 0);
  }
}
check(`something failed on the way: ${logged()[0]}`, !logged().length);
return { bad: [...new Set(bad)].slice(0, 8), seen: hops };
