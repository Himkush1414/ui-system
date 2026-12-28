// The top bar beside a notch: nothing of it is under the notch, however wide the
// closed one is, in every layout; what the notch says of itself counts. Also with
// the widest clock (seconds), so that it does not depend on today's date: on 27
// December it passed, on the 28th "Mon 28 Dec" was 1 word too wide.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const [W, mid] = [win.innerWidth, win.innerWidth / 2];
const say = (state, w) => bench.emit("notch-now", { monitor: 0, state, cx: mid, w, y: 0, h: 34 });
const under = (half) => [...doc.querySelectorAll("[data-bar] button")].filter((e) => e.offsetWidth > 0).filter((e) => { const r = e.getBoundingClientRect(); return r.right > mid - half && r.left < mid + half; }).map((e) => e.getAttribute("aria-label"));
const look = (name, w) => { const l = under(w / 2); if (l.length) bad.push(`${name}, ${W} wide: under the notch: ${l.slice(0, 4).join(", ")}`); };
await pause(700);
bench.apps = Array.from({ length: 9 }, (_, i) => ({ key: `a${i}`, aumid: null, exe: `demo:a${i}`, name: `Invented app ${i}`, windows: [{ hwnd: 100 + i, title: "x", minimized: false, on_current_desktop: true, onCurrentDesktop: true }] }));
bench.emit("apps-changed", bench.apps);
for (const [look1, mode, showSeconds] of [["plain", "macbook", false], ["plain", "macbook", true], ["plain", "left", false], ["window", "macbook", false]]) {
  bench.set({ overrides: { topbar: { look: look1, mode, clock: { showSeconds } } } });
  for (const w of [150, 260, 380]) {
    say("closed", w);
    await pause(260);
    look(`${look1}, ${mode}${showSeconds ? ", seconds" : ""}, notch ${w}`, w);
    // Signs that came closer together still do not lie over one another.
    const r = [...doc.querySelectorAll("[data-bar] button")].filter((e) => e.offsetWidth > 0).map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    if (r.some((x, i) => i && x.left < r[i - 1].right - 0.6)) bad.push(`${look1}, ${mode}, notch ${w}, ${W} wide: signs over one another`);
    if (r.length && (r[0].left < 0 || r.at(-1).right > W + 0.6)) bad.push(`${look1}, ${mode}, notch ${w}, ${W} wide: outside of the bar`);
  }
  // Open for a moment: nothing on the bar moves.
  const at = () => [...doc.querySelectorAll("[data-bar] button")].map((e) => Math.round(e.getBoundingClientRect().left)).join();
  const was = at();
  say("open", 720);
  await pause(200);
  if (at() !== was) bad.push(`${look1}, ${mode}: the bar moves when the notch opens`);
  if (!doc.querySelectorAll("[data-bar] button").length) bad.push(`${look1}, ${mode}: an empty bar`);
}
return { bad };
