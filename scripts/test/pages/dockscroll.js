// More things than the screen has room for, even at the smallest size: the dock
// is as long as it may be, the wheel shows the rest, what is out of sight takes no
// click, an icon can be carried to where was no room to see, and nothing is ever
// outside of the dock.
const win = doc.defaultView;
const bench = win.uisDemo;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const flat = !/position:(left|right)/.test(win.location.search);
const span = (r) => (flat ? [r.left, r.right] : [r.top, r.bottom]);
const names = Array.from({ length: 34 }, (_, i) => `s${i}`);
bench.set({ pinned: names.map((key) => ({ key, name: key, target: "demo:files", icon: "files" })) });
bench.emit("apps-changed", []);
await pause(1500);
const root = () => doc.querySelector(".fixed.inset-0");
const dock = () => span(root().firstElementChild.firstElementChild.getBoundingClientRect());
const seen = () => [...doc.querySelectorAll("[data-item]")].filter((e) => win.getComputedStyle(e).visibility !== "hidden").map((e) => ({ key: e.dataset.item, el: e, at: span(e.getBoundingClientRect()) })).sort((a, b) => a.at[0] - b.at[0]);
const inside = (when) => {
  const [a, b] = dock();
  check(`${when}: something is outside`, seen().every((x) => x.at[0] >= a - 0.6 && x.at[1] <= b + 0.6));
  check(`${when}: things overlap`, seen().every((x, i, l) => !i || x.at[0] >= l[i - 1].at[1] - 0.6));
  check(`${when}: longer than the screen`, a >= 0 && b <= (flat ? win.innerWidth : win.innerHeight));
};
const wheel = async (by) => {
  for (let k = 0; k < 6; k++) root().dispatchEvent(new WheelEvent("wheel", { deltaY: by / 6, bubbles: true })), await pause(20);
  await pause(600);
};
check("it does not scroll", root().hasAttribute("data-scrolls"));
inside("at the start");
const first = seen().map((x) => x.key);
check(`at the start: ${first.join(" ")}`, first[0] === "s0" && !first.includes("\u00a7trash") && first.length > 5);
await wheel(4000);
inside("at the end");
const last = seen().map((x) => x.key);
check(`at the end: ${last.join(" ")}`, last.at(-1) === "\u00a7trash" && !last.includes("s0"));
// Halfway there is something on both sides.
await wheel(-300);
inside("on the way");
await wheel(-9000);
check("back at the start", seen()[0].key === "s0");
// The second one, carried to the far end and held there: the rest comes by.
const ev = (type, x, y, on = win, buttons = 1) => on.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType: "mouse", isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons, bubbles: true }));
const it = seen()[1];
const r = it.el.getBoundingClientRect();
const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
ev("pointerdown", x, y, it.el);
await pause(90);
const end = dock()[1] - 12;
for (let i = 1; i <= 12; i++) flat ? ev("pointermove", x + ((end - x) * i) / 12, y) : ev("pointermove", x, y + ((end - y) * i) / 12), await pause(16);
await pause(2600);
check(`carried to the end: ${seen().map((x) => x.key).slice(-4).join(" ")}`, seen().some((x) => x.key === "s33"));
flat ? ev("pointerup", end, y, win, 0) : ev("pointerup", x, end, win, 0);
await pause(900);
doc.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
await pause(500);
inside("after it was let go");
const pins = bench.calls.filter(([c]) => c === "set_config").at(-1)?.[1].patch.pinned?.map((p) => p.key) ?? [];
check(`it is not far along: ${pins.indexOf("s1")}`, pins.indexOf("s1") > 20 && pins.length === names.length);
check("something is still in the hand", !doc.querySelector("[data-held]"));
return { bad };
