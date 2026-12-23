// The Window Bar: tabs of the open apps beside the Windows sign, signs at the
// right, and arranging it: drag, take away, bring back, done.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const set = async (o, ms = 200) => (bench.set({ overrides: { topbar: o } }), await pause(ms));
const bar = () => doc.querySelector("[data-window-bar]");
const pieces = () => [...doc.querySelectorAll("[data-piece]")];
const ids = () => pieces().map((p) => p.dataset.piece);
const box = (id) => doc.querySelector(`[data-piece="${id}"]`).getBoundingClientRect();
const last = (re) => bench.calls.findLast(([c]) => re.test(c));
await pause(700);
const W = doc.querySelector("[data-bar]").getBoundingClientRect().width;
const buttons = () => [...doc.querySelectorAll("[data-bar] button")].map((b) => ({ x: b.getBoundingClientRect().left, name: b.getAttribute("aria-label") })).sort((a, b) => a.x - b.x);
check(`the Windows sign is not first (${buttons()[0].name})`, buttons()[0].name === "Start" && buttons()[0].x < 24);
check(`tabs: ${ids().filter((i) => i.startsWith("tab:")).join()}`, ids().filter((i) => i.startsWith("tab:")).length === 3);
check("the tabs are not at the left", ids().filter((i) => i.startsWith("tab:")).every((i) => box(i).right < W / 2));
check("a sign is at the left", ids().filter((i) => !i.startsWith("tab:")).every((i) => box(i).left > W / 2));
check("the clock is not the last", ids().at(-1) === "clock" && box("clock").right > W - 30);
const inside = () => pieces().every((p, i, all) => !i || p.getBoundingClientRect().left >= all[i - 1].getBoundingClientRect().right - 1);
check("signs overlap", inside());
// A tab does what the dock's icon does.
doc.querySelector('[data-piece^="tab:"] button').click();
await pause(60);
check("a tab does nothing", /activate|minimize/.test(last(/activate|minimize/)?.[0] ?? ""));

// Arranging it.
bench.emit("topbar-edit", true);
await pause(200);
check("edit: no Done", [...bar().querySelectorAll("button")].some((b) => b.textContent === "Done"));
const before = bench.calls.length;
pieces()[0].querySelector("button")?.click();
const drag = async (id, to, steps = 14) => {
  const at = () => doc.querySelector(`[data-piece="${id}"]`);
  const el = at();
  const r = el.getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  bar().setPointerCapture = () => {};
  const ev = (type, cx) => (type === "pointerdown" ? el : bar()).dispatchEvent(new PointerEvent(type, { clientX: cx, clientY: y, pointerId: 4, button: 0, buttons: 1, bubbles: true }));
  ev("pointerdown", x);
  for (let k = 1; k <= steps; k++) {
    ev("pointermove", x + ((to - x) * k) / steps);
    // Looked at when it is drawn: on a busy PC a frame takes longer than 16 ms.
    for (let f = 0; f < 2; f++) await new Promise((r) => doc.defaultView.requestAnimationFrame(r));
    const now = at().getBoundingClientRect();
    const off = Math.abs(now.left + now.width / 2 - (x + ((to - x) * k) / steps));
    if (off > 3) bad.push(`${id} is ${Math.round(off)} px from the pointer`);
  }
  ev("pointerup", to);
  await pause(350);
};
const right = () => ids().filter((i) => !i.startsWith("tab:"));
const was = right();
await drag("wifi", box("volume").left - 4);
check(`wifi before the volume: ${right().join()}`, right().indexOf("wifi") < right().indexOf("volume") && right().length === was.length);
check("the order is not kept", last(/config/)?.[1]?.patch?.overrides?.topbar?.window?.items?.length >= was.length);
await drag("clock", box(ids()[2]).right + 60);
check("the clock is not at the left", box("clock").left < W / 2 && box("clock").left > box(ids().filter((i) => i.startsWith("tab:")).at(-1)).right - 2);
const tabs = ids().filter((i) => i.startsWith("tab:"));
await drag(tabs[0], box(tabs[2]).right);
check(`tabs in a new order: ${ids().join()}`, ids().filter((i) => i.startsWith("tab:")).at(-1) === tabs[0]);
check("signs overlap after it", inside());
doc.querySelector('[data-piece="bluetooth"] button[aria-label^="Take"]').click();
await pause(300);
check("taken away, still there", !ids().includes("bluetooth"));
[...bar().querySelectorAll("button")].find((b) => b.textContent === "Signs").click();
await pause(60);
check("Signs opens nothing", last(/popup_open/)?.[1]?.kind === "topbar-items");
[...bar().querySelectorAll("button")].find((b) => b.textContent === "Done").click();
await pause(200);
check("Done: still arranging", !bar().dataset.edit && !doc.querySelector('[aria-label^="Take"]'));

// Many apps: names go first, then the last ones go behind a sign.
const many = (n) => Array.from({ length: n }, (_, i) => ({ key: `demo:${i}`, name: `App number ${i}`, exe: `demo:${i}`, aumid: null, windows: [{ hwnd: 500 + i, title: "x", minimized: false, onCurrentDesktop: true }] }));
for (const n of [0, 6, 14, 40]) {
  bench.emit("apps-changed", many(n));
  await pause(260);
  const t = [...doc.querySelectorAll('[data-piece^="tab:"]')].map((e) => e.getBoundingClientRect());
  const signs = right().filter((i) => i !== "clock").map(box).filter((r) => r.left > W / 2);
  check(`${n} apps run into the signs`, !t.length || Math.max(...t.map((r) => r.right)) < Math.min(...signs.map((r) => r.left)) - 20);
  if (n === 40) check("40 apps: no sign for the rest", /\+\d+/.test(bar().textContent));
  if (n === 6) check("6 apps: a tab is missing", t.length === 6);
}
await set({ look: "plain" }, 300);
check("the plain bar has tabs", !bar() && !pieces().length && buttons()[0].name === "Start");
return { bad };
