// The time between frames while something of ours comes and goes, in our test
// browser. By hand (it means something only when nothing else runs):
//   web-shots.mjs … --view <dock|topbar|popup|overview> --then-file this 'x~&notch=…'
const win = doc.defaultView;
const bench = win.uisDemo;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => win.requestAnimationFrame(r));
const view = new URLSearchParams(location.search).get("view");
const esc = () => win.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
const WAYS = {
  popup: { hide: esc, show: () => bench.emit("popup-open", null) },
  overview: { hide: () => (esc(), setTimeout(() => bench.emit("overview-hidden", null), 420)), show: () => bench.emit("overview-open", null) },
};
const way = WAYS[view] ?? { hide: () => bench.emit("dock-covered", true), show: () => bench.emit("dock-covered", false) };
const measure = async (go) => {
  const gaps = [];
  for (let i = 0; i < 12; i++) {
    (go === "show" ? way.hide : way.show)();
    await wait(700);
    let last = await frame();
    const t0 = last;
    way[go]();
    while (last - t0 < 400) { const now = await frame(); gaps.push(now - last); last = now; }
  }
  gaps.sort((a, b) => a - b);
  const at = (p) => Number(gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))].toFixed(1));
  const usual = at(0.5);
  return { average: Number((gaps.reduce((a, b) => a + b) / gaps.length).toFixed(1)), p95: at(0.95), p99: at(0.99), worst: at(1), dropped: gaps.reduce((n, g) => n + (g > usual * 1.5 ? Math.round(g / usual) - 1 : 0), 0), frames: gaps.length };
};
return { show: await measure("show"), hide: await measure("hide") };
