// The notch opening and closing in our test browser (pages.mjs motion; with
// &frames=1 by hand, web-shots.mjs --then-file, for the frame times too):
//  bare    how much of the moving glass has no background over it, at each step
//          (the glass is Windows' own black: what is bare looks like a black flash)
//  frames  the time between frames while it moves, and how long the page took to be
//          built before that (middle, longest)
const win = doc.defaultView;
const bench = win.uisDemo;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => win.requestAnimationFrame(r));
const go = (what) => bench.emit("dev-notch", what);
// lib/notch.ts, spring (and notch.rs).
const spring = (from, to, t, w, z) => {
  const x = from - to;
  if (z >= 0.999) return to + (x + w * x * t) * Math.exp(-w * t);
  const wd = w * Math.sqrt(1 - z * z);
  return to + Math.exp(-z * w * t) * (x * Math.cos(wd * t) + ((z * w * x) / wd) * Math.sin(wd * t));
};
const lastShape = () => bench.calls.filter(([c]) => c === "notch_shape").at(-1)[1];
const STEPS = [0, 16, 33, 50, 67, 83, 100, 133, 167, 200, 250, 300];
/** When an animation is over (ms); Infinity: one that goes on for ever. */
const end = (x) => {
  const t = x.effect?.getComputedTiming();
  return t ? Number(t.delay) + Number(t.activeDuration) : Infinity;
};
async function bare(from, to) {
  go(from);
  await wait(900);
  const a = lastShape().shape;
  go(to);
  // Up to the first frame that moves.
  for (let i = 0; i < 100 && lastShape().shape === a; i++) await wait(4);
  await frame();
  const { shape: b, w, z } = lastShape();
  const all = doc.getAnimations({ subtree: true }).filter((x) => Number.isFinite(end(x)));
  all.forEach((x) => x.pause());
  const back = doc.querySelector('[data-part="open"] [data-back]') ?? doc.querySelector("[data-back]");
  const out = {};
  for (const ms of STEPS) {
    all.forEach((x) => (x.currentTime = Math.min(ms, end(x))));
    const [gw, gh] = ["w", "h"].map((k) => spring(a[k], b[k], ms / 1000, w, z));
    const r = back.getBoundingClientRect();
    let seen = 1;
    for (let e = back; e && e !== doc.body; e = e.parentElement) seen *= Number(win.getComputedStyle(e).opacity);
    const cover = (Math.min(gw, r.width) * Math.min(gh, r.height)) / (gw * gh);
    out[ms] = Math.round(100 * (1 - cover * seen));
  }
  all.forEach((x) => x.finish());
  return out;
}
async function frames(way, times) {
  const gaps = [];
  const ready = [];
  const slow = [];
  const pages = ["home", "music", "weather", "calendar", "system", "controls", "setup", "launch"];
  for (let i = 0; i < times; i++) {
    const page = pages[i % pages.length];
    go(way === "open" ? "closed" : `open:${page}`);
    await wait(700);
    await frame();
    const asked = win.performance.now();
    const was = lastShape();
    go(way === "open" ? `open:${page}` : "closed");
    // The page is built first; then it moves.
    while (lastShape() === was && win.performance.now() - asked < 600) await wait(1);
    let last = await frame();
    const t0 = last;
    ready.push(t0 - asked);
    for (let n = 0; last - t0 < 380; n++) {
      const now = await frame();
      gaps.push(now - last);
      if (now - last > 25) slow.push(`${page} ${Math.round(now - last)} ms, ${Math.round(now - t0)} ms in`);
      last = now;
    }
  }
  gaps.sort((a, b) => a - b);
  const at = (p) => Number(gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))].toFixed(1));
  const usual = at(0.5);
  const late = gaps.filter((g) => g > usual * 1.5);
  return { frames: gaps.length, average: Number((gaps.reduce((a, b) => a + b) / gaps.length).toFixed(1)), median: usual, p95: at(0.95), p99: at(0.99), worst: at(1), slow, dropped: late.reduce((n, g) => n + Math.round(g / usual) - 1, 0), untilItMoves: [Math.round(ready.toSorted((a, b) => a - b)[ready.length >> 1]), Math.round(Math.max(...ready))] };
}
const painted = !!doc.querySelector("[data-back]");
const result = {};
const bad = [];
if (painted) {
  Object.assign(result, { bareOpening: await bare("closed", "open:weather"), bareClosing: await bare("open:weather", "closed"), bareUnasked: await bare("off", "open:weather") });
  for (const [k, steps] of Object.entries(result)) for (const [ms, share] of Object.entries(steps)) if (share > 2 && !(k === "bareUnasked" && ms < 50)) bad.push(`${k}, after ${ms} ms: ${share} % of the glass has no background`);
}
// Frame times mean something only when nothing else runs: asked for by &frames=1.
if (new URLSearchParams(location.search).get("frames")) Object.assign(result, { opening: await frames("open", 12), closing: await frames("close", 12) });
return { ...result, bad };
