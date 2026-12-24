// The app grid: every app is there once, nothing is cut or over another thing,
// pages turn by drag, wheel and keys, search finds and Enter starts, Esc and a
// click outside close it.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const $ = (s) => doc.querySelector(s);
const $$ = (s) => [...doc.querySelectorAll(s)];
const until = async (f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms; await pause(40)) if (f()) return true; return false; };
const calls = (c) => bench.calls.filter(([x]) => x === c);
const box = () => $("[role=dialog]");
const area = () => $("[role=grid]");
const tiles = () => $$("[role=rowgroup]:not([aria-hidden=true]) [role=gridcell]");
const tabs = () => $$("[role=tab]");
const at = () => tabs().findIndex((x) => x.getAttribute("aria-selected") === "true");
const strip = () => new win.DOMMatrix(win.getComputedStyle(area().firstElementChild).transform).m41;
const still = async () => { let was; await until(() => { const now = strip(); const same = now === was; was = now; return same; }); };
const key = (k) => (doc.activeElement ?? doc.body).dispatchEvent(new win.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const again = async () => { bench.emit("grid-open", null); await until(() => box()?.style.opacity === "1" && tiles().length); await pause(350); };
const type = async (text) => {
  const f = $("input");
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value").set.call(f, text);
  f.dispatchEvent(new win.Event("input", { bubbles: true }));
  await pause(120);
};

check("it did not open", await until(() => box()?.style.opacity === "1" && tiles().length));
await pause(400);
check("its window was shown before there was anything to see", calls("grid_show").length === 1);

for (const mode of ["box", "full"]) {
  bench.set({ overrides: { appGrid: { mode } } });
  await pause(500);
  const [b, a] = [box().getBoundingClientRect(), area().getBoundingClientRect()];
  const dpr = win.devicePixelRatio;
  // Chrome lays out in 64ths of a px: that much may be missing.
  const off = [b.left, b.top, b.width, b.height, a.left, a.width].map((v) => v * dpr); check(`${mode}: the panel is not on whole pixels (${off.map((v) => v.toFixed(2))})`, off.every((v) => Math.abs(v - Math.round(v)) < 0.06));
  check(`${mode}: off the middle`, Math.abs(b.left + b.width / 2 - win.innerWidth / 2) <= 1);
  check(`${mode}: outside the screen`, b.left >= 0 && b.top >= 0 && b.right <= win.innerWidth + 0.5 && b.bottom <= win.innerHeight + 0.5);
  const f = $("input").closest("label").getBoundingClientRect();
  check(`${mode}: the search is over the icons`, f.bottom < a.top);
  const r = tiles().map((x) => x.getBoundingClientRect());
  check(`${mode}: an icon is outside its page`, r.every((x) => x.left >= a.left - 1 && x.right <= a.right + 1 && x.top >= a.top - 1 && x.bottom <= a.bottom + 1));
  check(`${mode}: two icons overlap`, r.every((x, i) => r.every((y, j) => i >= j || x.right <= y.left + 0.6 || y.right <= x.left + 0.6 || x.bottom <= y.top + 0.6 || y.bottom <= x.top + 0.6)));
  if (tabs().length) check(`${mode}: the dots are over the icons`, tabs()[0].getBoundingClientRect().top >= a.bottom - 1);
  if (mode === "box") {
    const g = calls("glass_items").at(-1)?.[1].items[0];
    check("the glass is not where the box is", g && Math.abs(g.x - b.left) < 0.6 && Math.abs(g.w - b.width) < 0.6 && Math.abs(g.h - b.height) < 0.6);
  } else check("whole screen: a box of glass is left", calls("glass_items").at(-1)?.[1].items.length === 0);
}
bench.set({ overrides: { appGrid: { mode: "box" } } });
await again();

// Every app once, over all the pages.
const names = new Set();
let twice = 0;
for (let p = 0; p < Math.max(1, tabs().length); p++) {
  if (tabs()[p]) tabs()[p].click();
  await pause(60);
  for (const x of tiles()) names.has(x.title) ? twice++ : names.add(x.title);
}
check(`${twice} apps are there twice`, !twice);
check(`${names.size} apps of 70`, names.size === 70);

if (tabs().length > 1) {
  tabs()[0].click();
  await still();
  const r = area().getBoundingClientRect();
  const drag = async (dx) => {
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    const ev = (t, cx) => area().dispatchEvent(new win.PointerEvent(t, { clientX: cx, clientY: y, button: 0, pointerId: 1, bubbles: true }));
    area().setPointerCapture = () => {};
    ev("pointerdown", x);
    for (let i = 1; i <= 8; i++) { ev("pointermove", x + (dx * i) / 8); await pause(12); }
    ev("pointerup", x + dx);
    await pause(60);
    await still();
  };
  await drag(-r.width * 0.6);
  check("a drag does not turn the page", at() === 1);
  check("the page is not on its place after a drag", Math.abs(strip() + r.width) < 0.6);
  check("a drag started an app", !calls("app_launch").length);
  await drag(-12);
  check("a small slip turned the page", at() === 1);
  await drag(r.width * 0.6);
  check("a drag back does not turn the page", at() === 0);
  await drag(r.width * 0.6);
  check("it leaves the first page", at() === 0 && Math.abs(strip()) < 0.6);
  const wheel = (d) => area().dispatchEvent(new win.WheelEvent("wheel", { deltaY: d, bubbles: true }));
  for (let i = 0; i < 6; i++) wheel(60);
  await pause(80);
  check("one push of the wheel turns more or less than one page", at() === 1);
  await pause(400);
  wheel(-120);
  await pause(80);
  check("the wheel does not turn back", at() === 0);
}

// Keys.
key("ArrowRight");
await pause(60);
const sel = () => tiles().findIndex((x) => x.getAttribute("aria-selected") === "true");
check("the first arrow does not choose the first app", sel() === 0);
key("ArrowRight");
await pause(60);
check("an arrow does not go on", sel() === 1);
key("End");
await pause(500);
check("End is not the last app", at() === Math.max(0, tabs().length - 1) && sel() === tiles().length - 1);

// Search, and what Enter starts.
const want = tiles()[sel()].title;
await type(want);
check(`"${want}" is not found first`, tiles()[0]?.title === want);
await type("zzqqzz");
check("nothing found, and it does not say so", !tiles().length && area().textContent.includes("zzqqzz"));
key("Escape");
await pause(80);
check("Esc does not empty the search first", $("input").value === "" && box().style.opacity === "1");
await type(want);
const hides = calls("grid_hide").length;
const before = bench.calls.length;
key("Enter");
check("Enter does not close it", await until(() => calls("grid_hide").length === hides + 1));
await pause(80);
check("Enter does not start the app", bench.calls.slice(before).some(([c]) => c === "app_launch"));

await again();
check("the last search is still there", $("input").value === "");
key("Escape");
check("Esc does not close it", await until(() => calls("grid_hide").length === hides + 2));
await again();
box().parentElement.dispatchEvent(new win.MouseEvent("mousedown", { bubbles: true }));
check("a click outside does not close it", await until(() => calls("grid_hide").length === hides + 3));
return { bad };
