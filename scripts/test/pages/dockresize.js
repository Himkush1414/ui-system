// A size, spacing or padding slider is pulled while the dock is there: in every
// single frame all icons and widgets are inside the glass, the glass is where the
// page draws the dock, nothing jumps, and it ends exactly where it should.
const win = doc.defaultView;
const bench = win.uisDemo;
const frame = () => new Promise((r) => win.requestAnimationFrame(r));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
const pos = (new URLSearchParams(win.location.search).get("dockcfg") ?? "").match(/position:(\w+)/)?.[1] ?? "bottom";
const flat = pos === "bottom";
const span = (r) => (flat ? [r.left, r.right, r.top, r.bottom] : [r.top, r.bottom, r.left, r.right]);
let glass = null;
const push = bench.calls.push.bind(bench.calls);
bench.calls.push = (...c) => {
  for (const [cmd, a] of c) if (cmd === "glass_place" && !a.panel) glass = span({ left: a.rect[0], right: a.rect[0] + a.rect[2], top: a.rect[1], bottom: a.rect[1] + a.rect[3] });
  return push(...c);
};
const set = (o) => bench.set({ overrides: { dock: o } });
let frames = 0;
await pause(900);
for (const style of ["glass", "pro", "window", "attached", "shelf"]) {
  set({ style, iconSizeVh: 4, gap: 0.05, padding: 0.15 });
  await pause(500);
  for (const [name, from, to] of [["iconSizeVh", 4, 7], ["gap", 0.05, 0.6], ["padding", 0.15, 0.5], ["iconSizeVh", 7, 3.5], ["gap", 0.6, 0.05]]) {
    let before = null, most = 0, moved = 0, jump = 0;
    const steps = 14;
    for (let k = 1; k <= steps + 26; k++) {
      // As a slider does: a new value with every other frame, then it rests.
      if (k <= steps) set({ [name]: from + ((to - from) * k) / steps });
      await frame();
      await frame();
      frames++;
      const dock = span(doc.querySelector(".fixed.inset-0").firstElementChild.firstElementChild.getBoundingClientRect());
      const things = [...doc.querySelectorAll("[data-item]"), ...(doc.querySelector("[role=group][aria-label*=widgets]")?.children ?? [])].filter((e) => win.getComputedStyle(e).visibility !== "hidden").map((e) => span(e.getBoundingClientRect()));
      for (const t of things) most = Math.max(most, dock[0] - t[0], t[1] - dock[1], dock[2] - t[2], t[3] - dock[3]);
      if (glass) moved = Math.max(moved, Math.abs(glass[0] - dock[0]), Math.abs(glass[1] - dock[1]));
      const long = dock[1] - dock[0];
      if (before !== null) jump = Math.max(jump, Math.abs(long - before));
      before = long;
    }
    const where = `${style} ${pos}, ${name} ${from} to ${to}`;
    if (most > 1.1) bad.push(`${where}: something is ${most.toFixed(1)} px outside while it changes`);
    if (moved > 1.6) bad.push(`${where}: the glass is ${moved.toFixed(1)} px away from the dock while it changes`);
    if (jump > 190) bad.push(`${where}: a jump of ${Math.round(jump)} px`);
  }
}
return { bad, seen: frames };
