// The moving skies, as a background of the whole notch: closed and open, behind
// every page, moving, light to draw, and white text reads on every part of them.
// What someone had behind the eyes is there now; None is none, and stays so.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const w = doc.defaultView;
const bench = w.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const set = async (notch, ms = 200) => {
  bench.set({ overrides: { notch } });
  await pause(ms);
};
const until = async (f, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(20)) if (f()) return true;
  return false;
};
const open = new URLSearchParams(location.search).get("notch") === "open";
const part = () => [...doc.querySelectorAll("[data-part]")].find((p) => +w.getComputedStyle(p).opacity > 0.5);
const sky = () => part()?.querySelector("canvas[data-sky]");
const pixels = (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
const sum = (c) => pixels(c).reduce((a, v, i) => (a * 31 + v * (i % 7)) % 1e9, 0);
const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** How white text reads on the worst 1 % of it, in pieces as large as a letter's line. */
const reads = (c) => {
  const [px, n, all] = [pixels(c), 4, []];
  for (let y = 0; y + n <= c.height; y += n)
    for (let x = 0; x + n <= c.width; x += n) {
      let l = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = 4 * ((y + j) * c.width + x + i); l += 0.2126 * lin(px[k]) + 0.7152 * lin(px[k + 1]) + 0.0722 * lin(px[k + 2]); }
      all.push(1.05 / (l / (n * n) + 0.05));
    }
  return all.sort((a, b) => a - b)[Math.floor(all.length * 0.01)];
};
const least = {};
// What a picture costs, by our own timer (66 ms), as script time.
const costs = [];
const every = w.setInterval.bind(w);
w.setInterval = (f, ms, ...a) => every(ms === 66 ? () => { const s = w.performance.now(); f(); costs.push(w.performance.now() - s); } : f, ms, ...a);
await set({ face: { on: true, back: "none" }, idle: "always", messages: { song: false } }, 500);
check("a sky although None", !doc.querySelector("canvas[data-sky]"));
// Behind the eyes before, behind everything now.
await set({ face: { back: "nebula" } }, 300);
check("the old sky behind the eyes is not here", sky()?.dataset.sky === "nebula");
await set({ paint: { back: "none", shut: "none" } }, 300);
check("None does not hold against the old choice", !doc.querySelector("canvas[data-sky]"));
for (const id of ["stars", "galaxy", "milkyway", "falling", "nebula", "aurora", "fireflies", "snow", "bubbles"]) {
  await set({ paint: { back: `sky:${id}`, shut: "same" } }, 160);
  const c = sky();
  if (!c) {
    bad.push(`no ${id}`);
    continue;
  }
  const [a, b] = [c.getBoundingClientRect(), part().getBoundingClientRect()];
  check(`${id} does not fill the notch`, a.width >= b.width - 1 && a.height >= b.height - 1);
  const first = sum(c);
  check(`${id} stands still`, await until(() => sum(c) !== first, 900));
  least[id] = Math.round(reads(c) * 10) / 10;
  check(`text on ${id}: ${least[id]}`, least[id] >= 4.5);
  check(`${id}: the text is not white`, doc.querySelector("[data-ink]").dataset.ink === "light");
}
// Nobody is there: it rests.
bench.idle = true;
// Asked every ten seconds; at once when a sky is chosen.
await set({ paint: { back: "none" } }, 150);
await set({ paint: { back: "sky:snow" } }, 700);
const still = sum(sky());
await pause(400);
check("it moves although nobody is there", sum(sky()) === still);
bench.idle = false;
costs.sort((a, b) => a - b);
const ms = [0.5, 0.95].map((q) => Math.round(costs[Math.floor(costs.length * q)] * 100) / 100);
if (!still) bad.push("nothing measured");
return { bad, least, ms };
