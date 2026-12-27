// A panel appears and goes together with its glass, and can turn round at any
// moment: called back while it fades, it stays; its opener hears it at once.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const calls = (c) => bench.calls.filter(([x]) => x === c).map(([, a]) => a);
const box = () => doc.querySelector("#root > div");
const seen = () => (box() ? Number(doc.defaultView.getComputedStyle(box()).opacity) : 0);
const esc = () => doc.defaultView.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
check("open, all of it seen", seen() === 1 && calls("glass_fade").at(-1)?.to === 1);
check("the glass came with it, from nothing", calls("glass_fade")[0]?.to === 0 && calls("glass_fade")[0]?.ms === 0);
esc();
// At once, both messages: before two more pictures are drawn.
const frame = () => new Promise((r) => doc.defaultView.requestAnimationFrame(r));
for (let i = 0; i < 2 && !(calls("popup_close").length && calls("glass_fade").at(-1).to === 0); i++) await frame();
const shut = calls("popup_close").at(-1);
check("closing: told at once, the window later", shut?.after >= 100 && calls("glass_fade").at(-1).to === 0 && calls("glass_fade").at(-1).ms <= shut.after);
await wait(70);
check(`on its way out (${seen().toFixed(2)})`, seen() > 0 && seen() < 1);
bench.emit("popup-open", null);
await wait(420);
check("called back while it faded: it stays", !!box() && seen() === 1 && calls("glass_fade").at(-1).to === 1);
esc();
esc();
await wait(5);
check("closed once, not twice", calls("popup_close").length === 2);
await wait(320);
check("gone", !box());
bench.emit("popup-open", null);
await wait(400);
check("and again", seen() === 1);
// Something changes while it slides in: its glass is under it all the same.
if (new URLSearchParams(doc.defaultView.location.search).get("popup") !== "control-center") {
  esc();
  await wait(320);
  bench.emit("popup-open", null);
  for (let i = 0; i < 60 && !(seen() > 0 && seen() < 0.8); i++) await frame();
  bench.set({ overrides: { topbar: { dropdown: { blur: 25 } } } });
  await wait(500);
  const [is, glass] = [box().firstElementChild.getBoundingClientRect(), calls("glass_items").at(-1)?.items[0]];
  check(`the glass is ${glass?.y.toFixed(1)} from the top, the panel ${is.top.toFixed(1)}`, glass && Math.abs(glass.y - is.top) < 0.5 && Math.abs(glass.x - is.left) < 0.5);
}
bench.set({ overrides: { animations: { reduceMotion: true } } });
await wait(80);
esc();
await wait(20);
check("reduced motion: gone at once", !box() && calls("popup_close").at(-1).after === 0);
return { bad };
