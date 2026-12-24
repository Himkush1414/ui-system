// Dots stand under apps that run, and under nothing else: in every dock style,
// at rest, after the icons slid (an app opened or closed), and after a drag.
// Invented pins and windows only.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const app = (key, hwnds) => ({ key, aumid: null, exe: `demo:${key}`, name: key, windows: hwnds.map((h) => ({ hwnd: h, title: key, minimized: false, on_current_desktop: true, onCurrentDesktop: true })) });
const run = async (apps, ms = 1500) => (bench.emit("apps-changed", apps), await pause(ms));
/** The keys of what has a dot that can be seen. */
const dots = () => [...doc.querySelectorAll("[data-dot]")].filter((e) => +win.getComputedStyle(e).opacity > 0.02).map((e) => e.dataset.dot.replace(/#\d+$/, "")).sort();
const all = () => new Set([...doc.querySelectorAll("[data-dot]")].map((e) => e.dataset.dot));
const same = (name, want) => {
  const [is, should] = [[...new Set(dots())].join(), [...want].sort().join()];
  check(`${name}: dots under "${is}", running "${should}"`, is === should);
};
await pause(700);
const pins = [...all()].filter((k) => !k.startsWith("§"));
check(`pinned apps to look at: ${pins.length}`, pins.length > 3);
const one = pins[0], two = pins[2];
const style = new URLSearchParams(win.location.search).get("dockcfg")?.replace("style:", "") ?? "glass";
bench.set({ overrides: { dock: { style, showUiSystem: true, showTrash: true, showRunningDots: true } } });
await run([]);
same("nothing runs", []);
await run([app(one, [11])]);
same("one pinned app runs", [one]);
await run([app(one, [11]), app("invented", [12])]);
same("an app that is not pinned opened, everything slid", [one, "invented"]);
await run([app(two, [13]), app("invented", [12])]);
same("one closed, another opened", [two, "invented"]);
await run([app(two, [13])]);
same("the one that is not pinned closed", [two]);
await run([]);
same("all closed", []);

// An icon is carried to another place and let go.
await run([app(one, [11])]);
const pics = [...doc.querySelectorAll("img")].filter((i) => i.width > 20 && !doc.querySelector("[role=group][aria-label*=widgets]")?.contains(i));
const [a, b] = [pics[1], pics[3]].map((i) => i.getBoundingClientRect());
const send = (type, x, y, on) => on.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, buttons: type === "pointerup" ? 0 : 1, bubbles: true }));
const [y, from, to] = [a.top + a.height / 2, a.left + a.width / 2, b.left + b.width / 2 + 6];
send("pointerdown", from, y, pics[1]);
for (let i = 1; i <= 10; i++) send("pointermove", from + ((to - from) * i) / 10, y, win), await pause(16);
send("pointerup", to, y, win);
send("pointermove", 5, 5, win);
doc.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
await pause(1500);
same("after a drag", [one]);
return { bad };
