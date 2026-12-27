// The Pro dock: its parts in their place at every scaling, nine dots that open
// its own settings and never the app, quick tiles, recent apps that come and
// go, its own folder, and nothing of it in the floating dock it grew from.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const last = (cmd) => bench.calls.filter(([c]) => c === cmd).at(-1)?.[1];
const count = (cmd) => bench.calls.filter(([c]) => c === cmd).length;
const set = async (o, ms = 250) => (bench.set({ overrides: { dock: o } }), await pause(ms));
const group = () => doc.querySelector("[role=group][aria-label*=widgets]");
const parts = () => [...group().children].map((e) => e.getBoundingClientRect());
const button = (label) => [...group().querySelectorAll("button")].find((x) => x.getAttribute("aria-label")?.startsWith(label));
await pause(900);

const [x, y, w, h] = last("glass_place").rect;
const p = parts();
check(`parts: ${p.length}`, p.length === 7);
check("a part is outside the glass", p.every((r) => r.left >= x && r.right <= x + w && r.top >= y && r.bottom <= y + h));
check("two parts overlap", p.every((r, i) => !i || r.left >= p[i - 1].right + 2));
check(`it does not fit the screen: ${x} ${w}`, x > 2 && x + w < win.innerWidth - 2);
const inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
for (const el of group().querySelectorAll("span, button")) {
  if (el.childElementCount || !el.textContent.trim()) continue;
  check(`"${el.textContent}" is cut`, p.some((t) => inside(el.getBoundingClientRect(), t)));
}
// The small tiles stand in the middle of theirs; one with nothing in it has a
// single quiet symbol there.
const centred = (name, count) => {
  const box = group().querySelector(`[aria-label="${name}"]`), b = box.getBoundingClientRect(), k = [...box.children].map((e) => e.getBoundingClientRect());
  const [l, r, t, u] = [Math.min(...k.map((q) => q.left)) - b.left, b.right - Math.max(...k.map((q) => q.right)), Math.min(...k.map((q) => q.top)) - b.top, b.bottom - Math.max(...k.map((q) => q.bottom))];
  check(`${name}: ${k.length} in it, off its middle: ${[l, r, t, u].map((v) => v.toFixed(1))}`, k.length === count && Math.abs(l - r) < 1 && Math.abs(t - u) < 1 && l > 2);
};
centred("Quick tiles", 4);
centred("Recent apps", 1);
// Nine dots: its own settings, right there.
button("This dock").click();
await pause(100);
check(`nine dots open ${last("popup_open")?.kind}`, last("popup_open")?.kind === "dock-own" && !count("settings_open"));
bench.emit("popup-closed", null);
await pause(350);
button("Search").click();
await pause(60);
check("search opens nothing", count("launcher_open") === 1);
button("Show the desktop").click();
button("Turn the sound off").click();
button("Snip").click();
await pause(100);
check("quick tiles do nothing", last("quick_do")?.name === "desktop" && last("audio_set")?.muted === true && last("sys_action")?.name === "snip");
check("the sound's tile does not tell it is off", !!button("Sound is off"));

// Recent: closed and not kept in the dock; there again, it leaves.
const app = (key) => ({ key, aumid: null, exe: `demo:${key}`, name: key, windows: [{ hwnd: 40 + key.length, title: key, minimized: false, onCurrentDesktop: true }] });
const recent = () => [...group().querySelectorAll('[aria-label="Recent apps"] button')].map((b) => b.title);
bench.emit("apps-changed", [app("notes"), app("sketch"), app("podcast")]);
await pause(200);
bench.emit("apps-changed", [app("podcast")]);
await pause(300);
check(`recent: ${recent()}`, recent().join() === "sketch");
centred("Recent apps", 4);
group().querySelector('[aria-label="Recent apps"] button')?.click();
await pause(60);
check("a recent app is not started", last("app_launch")?.target === "demo:sketch");
bench.emit("apps-changed", [app("podcast"), app("sketch")]);
await pause(200);
check("it runs and is still recent", !recent().length);

// Its folder is its own: the floating dock's stays as it was.
const pin = { key: "notes", name: "Notes", target: "demo:notes", icon: "demo:notes" };
await set({ pro: { folder: [pin] } });
check("its folder does not show the app", group().querySelectorAll("[data-folder] img").length === 1);
await set({ style: "window" }, 500);
check("the floating dock changed", group().children.length === 5 && !group().querySelectorAll("[data-folder] img").length && !!button("Search and start apps") && !!button("Choose widgets") && !group().querySelector('[aria-label="Quick tiles"]'));
await set({ style: "pro", position: "left" }, 500);
check("no widgets at the side", group()?.children.length > 4 && [...group().children].every((e, i, a) => !i || e.getBoundingClientRect().top >= a[i - 1].getBoundingClientRect().bottom));
return { bad };
