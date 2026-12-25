// The Aura dock: marks only under what runs, apps come and go, magnification,
// the drag to another place and off the dock, hiding and coming back, its own
// panel, and that a dock at rest draws only its orb. Invented apps only.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const [W, H] = [win.innerWidth, win.innerHeight];
const app = (key, hwnds) => ({ key, aumid: null, exe: `demo:${key}`, name: key, windows: hwnds.map((h) => ({ hwnd: h, title: key, minimized: false, onCurrentDesktop: true })) });
const run = async (apps, ms = 900) => (bench.emit("apps-changed", apps), await pause(ms));
const now = () => win.uisAura;
const icon = (key) => now().icons.find((x) => x.key === key);
const long = () => now().shape.to - now().shape.from;
const calls = (cmd) => bench.calls.filter(([c]) => c === cmd);
const side = new URLSearchParams(win.location.search).get("dockcfg") ?? "";
const upright = !side.includes("position:") || side.includes("position:bottom");
const mid = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const pic = (key) => doc.querySelector(`[data-pic="${CSS.escape(key)}"] img`);
const el = (key) => doc.querySelector(`[data-tile="${CSS.escape(key)}"]`);
const move = (x, y) => win.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, pointerId: 1, bubbles: true }));
const leave = () => (bench.cursor = [5, 5], move(...(upright ? [5, 5] : [W / 2, 3])), doc.documentElement.dispatchEvent(new PointerEvent("pointerleave")));
const set = async (dock, ms = 500) => (bench.set({ overrides: { dock } }), await pause(ms));

await set({ style: "aura" }, 1500);
check("it is not there", !!now() && now().form > 0.99);
if (!now()) return { bad };
check(`glass drawn ${doc.querySelector("[data-aura]").dataset.drawn}`, doc.querySelector("[data-aura]").dataset.drawn === "glass" && doc.querySelector("[data-orb]").dataset.drawn === "gl");
await run([]);
const pins = now().icons.map((x) => x.key).filter((k) => !k.startsWith("\u00a7"));
check(`pinned apps: ${pins.length}`, pins.length > 3);
const marks = () => now().icons.filter((x) => x.mark > 0.02).map((x) => x.key).sort().join();
check(`marks while nothing runs: ${marks()}`, marks() === "");
const short = long();
await run([app(pins[0], [11]), app("invented", [12])]);
check(`marks under ${marks()}`, marks() === [pins[0], "invented"].sort().join());
check(`it did not get longer: ${short} ${long()}`, long() > short + 10);
await run([app(pins[0], [11])]);
check("it did not get short again", Math.abs(long() - short) < 1 && !icon("invented"));
// Every icon has its button where it is drawn, and none is on the orb.
for (const x of now().icons) {
  const [bx, by] = mid(el(x.key));
  const at = upright ? bx : by;
  check(`the button of ${x.key} is ${Math.abs(at - x.x).toFixed(1)} px off`, Math.abs(at - x.x) < 1);
  check(`${x.key} is on the orb`, Math.abs(x.x - now().shape.orb.x) > now().shape.orb.r + x.size / 2);
}
// The icons are the other docks' own: their colours, on whole pixels, and the
// orb is no larger than an icon with its room.
const dprs = win.devicePixelRatio, whole = (v) => Math.abs(v * dprs - Math.round(v * dprs)) < 0.02;
for (const k of pins) {
  const q = doc.querySelector(`[data-pic="${CSS.escape(k)}"] > .cursor-default`)?.getBoundingClientRect();
  check(`${k} is off its pixels: ${q?.left}, ${q?.top}, ${q?.width}`, !!q && whole(q.left) && whole(q.top) && Math.abs(q.width - now().m.s) < 0.1);
  check(`${k} has lost its colours`, !!pic(k) && !win.getComputedStyle(pic(k)).filter.includes("grayscale"));
}
check(`the orb is large: ${now().m.orb * 2} beside icons of ${now().m.s}`, now().m.orb * 2 <= now().m.s * 1.3 && now().shape.orb.ring > now().shape.orb.r + 6);
// One for each window of a browser.
await run([app(pins[0], [11]), { ...app("chrome", [31, 32]), exe: "C:\\x\\chrome.exe" }]);
check(`windows of a browser: ${now().icons.filter((x) => x.key.startsWith("chrome")).length}`, now().icons.filter((x) => x.key.startsWith("chrome")).length === 2);
await run([app(pins[0], [11])]);
check("the window that closed is still drawn", !doc.querySelector('[data-pic^="chrome"]'));
// The pointer grows what it is on; when it goes, all is as it was.
const before = JSON.stringify(now().icons.map((x) => [x.key, Math.round(x.x)]));
const [hx, hy] = mid(el(pins[1]));
bench.cursor = [hx, hy];
for (let i = 0; i < 6; i++) move(hx + (i % 2) * 0.2, hy), await pause(16);
await pause(450);
check(`magnified to ${(icon(pins[1]).size / now().m.s).toFixed(2)}`, icon(pins[1]).size / now().m.s > 1.28);
const tip = [...doc.querySelectorAll("div")].find((d) => d.style.height === "28px");
check(`its name does not show: "${tip?.textContent}"`, tip && tip.style.opacity === "1" && tip.textContent.length > 0);
leave();
await pause(700);
check("not as it was after the pointer went", JSON.stringify(now().icons.map((x) => [x.key, Math.round(x.x)])) === before);
// At rest the glass is not drawn: only the orb, at no more than 20 a second, and
// with music, which moves the orb alone, at no more than 40.
const [orb, body] = [doc.querySelector("[data-orb]"), doc.querySelector("[data-aura]")];
let [orbs, bodies] = [0, 0];
for (const [c, add] of [[orb, () => orbs++], [body, () => bodies++]]) {
  // (The orb is a picture from its shader; the glass is filled and lined.)
  const g = c.getContext("2d"), what = c === orb ? "drawImage" : "clearRect", real = g[what].bind(g);
  g[what] = (...a) => (add(), real(...a));
}
// (What the pointer left behind fades for a second.)
await pause(700);
[orbs, bodies] = [0, 0];
await pause(1000);
check(`with music (${orb.dataset.orb}): glass drawn ${bodies} times, orb ${orbs} in a second`, orb.dataset.orb === "music" && bodies === 0 && orbs > 8 && orbs <= 42);
bench.emit("media-changed", { title: null, artist: null, playing: false, app: null, art: null, position: 0, duration: 0, at: Date.now() });
await pause(1700);
[orbs, bodies] = [0, 0];
await pause(1000);
check(`at rest (${orb.dataset.orb}): glass drawn ${bodies} times, orb ${orbs} in a second`, orb.dataset.orb === "idle" && bodies === 0 && orbs > 4 && orbs <= 21);
// Nobody there for a while: it comes to rest, and then nothing at all is drawn.
await pause(8600);
[orbs, bodies] = [0, 0];
await pause(1000);
check(`left alone: glass drawn ${bodies} times, orb ${orbs} in a second`, orbs === 0 && bodies === 0);
// Carried to another place: the order is saved, and nothing is lost.
const carry = async (key, to, end = "pointerup") => {
  const b = el(key);
  b.setPointerCapture = () => {};
  const [x, y] = mid(b);
  b.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, pointerId: 1, button: 0, buttons: 1, bubbles: true }));
  for (let i = 1; i <= 14; i++) move(x + ((to[0] - x) * i) / 14, y + ((to[1] - y) * i) / 14), await pause(14);
  await pause(180);
  win.dispatchEvent(new PointerEvent(end, { clientX: to[0], clientY: to[1], pointerId: 1, button: 0, bubbles: true }));
};
const saved = () => calls("set_config").map(([, a]) => a.patch?.pinned).filter(Boolean).at(-1)?.map((p) => p.key);
const [tx, ty] = mid(el(pins[2]));
await carry(pins[0], upright ? [tx + 9, ty] : [tx, ty + 9]);
leave();
await pause(900);
check(`the order saved is ${saved()}`, saved()?.length === pins.length && saved().indexOf(pins[0]) === 2);
check("it is not drawn in the new order", [...now().icons].sort((a, b) => a.x - b.x).map((x) => x.key).filter((k) => pins.includes(k)).join() === saved().join());
// Off the dock: it is taken out.
const p = now().m.s * 2;
const [ox, oy] = mid(el(pins[1]));
await carry(pins[1], side.includes("left") ? [ox + p, oy] : side.includes("right") ? [ox - p, oy] : [ox, oy - p]);
leave();
await pause(900);
check("dragged off, but still pinned", !saved().includes(pins[1]) && !icon(pins[1]));
// A press that is no drag starts the app, once.
const n = calls("app_launch").length;
el(pins[3]).click();
await pause(300);
check("a click does not start it", calls("app_launch").length === n + 1);
check(`the orb is ${orb.dataset.orb} while it starts`, orb.dataset.orb === "thinking");
await run([app(pins[3], [21])], 200);
check(`the orb is ${orb.dataset.orb} once it is there`, orb.dataset.orb === "success");
await pause(1500);
check(`the orb is ${orb.dataset.orb} after it`, ["idle", "music"].includes(orb.dataset.orb));
bench.emit("orb-busy", ["launcher", true]);
await pause(80);
check("search is open, the orb does not search", orb.dataset.orb === "searching");
bench.emit("orb-busy", ["launcher", false]);
// Hidden: it dissolves, clicks go through, its edge calls it back.
await set({ away: { on: true } }, 900);
check(`hidden, but there: ${now().form}`, now().form < 0.01 && calls("shell_hit").at(-1)[1].rects.length === 0);
check("its edge is not watched", !!calls("edge_watch").at(-1)[1].rect);
bench.emit("edge-hit", "dock");
await pause(800);
check("its edge does not call it back", now().form > 0.99 && calls("shell_hit").at(-1)[1].rects.length === 1);
await set({ away: { on: false } }, 300);
// The slab of another style does not stay behind it.
// (What is said to Windows is kept for the outlines alone.)
check(`old glass: ${JSON.stringify(calls("glass_place").at(-1)?.[1]?.rect)}`, calls("glass_place").at(-1)?.[1].rect[0] < -50);
// Held over another and let go: they share a tile. Then a third, then its panel.
const drop = async (from, onto) => {
  const e = el(from), [x, y] = mid(e), [tx, ty] = mid(el(onto));
  const at = (px, py) => ({ clientX: px, clientY: py, pointerId: 1, button: 0, bubbles: true });
  e.setPointerCapture = () => {};
  e.dispatchEvent(new PointerEvent("pointerdown", at(x, y)));
  for (let i = 1; i <= 6; i++) win.dispatchEvent(new PointerEvent("pointermove", at(x + ((tx - x) * i) / 6, y + ((ty - y) * i) / 6))), await pause(16);
  // The others may have made room on the way: to where it is now.
  for (let i = 0; i < 5; i++) { const [nx, ny] = mid(el(onto)); win.dispatchEvent(new PointerEvent("pointermove", at(nx, ny))); await pause(120); }
  await pause(420);
  win.dispatchEvent(new PointerEvent("pointerup", at(tx, ty)));
  await pause(900);
};
const here = now().icons.map((x) => x.key).filter((k) => !k.startsWith("\u00a7"));
await drop(here[1], here[2]);
let tile = [...doc.querySelectorAll("[data-group]")];
check(`one tile for two: ${tile.map((t) => t.dataset.group)}`, tile.length === 1 && tile[0].dataset.group === "2" && !el(here[1]) && !el(here[2]));
if (tile.length) {
  await drop(here[4], tile[0].dataset.tile);
  tile = [...doc.querySelectorAll("[data-group]")];
  check(`three in it: ${tile.map((t) => t.dataset.group)}`, tile[0]?.dataset.group === "3" && !el(here[4]));
  tile[0]?.click();
  await pause(120);
  check("the group does not open", calls("popup_open").at(-1)?.[1].kind === "dock-folder" && !!calls("popup_open").at(-1)[1].data.group);
  bench.emit("popup-closed", null);
  await set({ aura: { groups: [] } }, 900);
  check("ungrouped, its apps are not back", here.slice(1, 5).every((k) => el(k)));
}
// The "i" keeps it there, or lets it go from under windows.
doc.querySelector('[role="switch"][aria-label="Always show the dock"]').click();
await pause(200);
check("the i does not pin it", calls("set_config").at(-1)[1].patch.overrides.dock.stay === true);
doc.querySelector('[role="switch"][aria-label="Always show the dock"]').click();
await pause(200);
// The nine dots open its own settings, not the app.
const opened = calls("popup_open").length;
el("\u00a7panel").click();
await pause(150);
check(`the nine dots open ${JSON.stringify(calls("popup_open").at(-1)?.[1]?.kind)}`, calls("popup_open").length === opened + 1 && calls("popup_open").at(-1)[1].kind === "dock-own" && !calls("open_ui_settings").length);
bench.emit("popup-closed", null);
// Only what runs; without the orb; the orb at the left.
await set({ aura: { runningOnly: true } }, 900);
check(`running only: ${now().icons.map((x) => x.key)}`, now().icons.filter((x) => !x.key.startsWith("\u00a7")).map((x) => x.key).join() === pins[3]);
await set({ aura: { runningOnly: false, orb: { on: false } } }, 900);
check("no orb: the glass is one piece", now().shape.orb.ring === 0 && !doc.querySelector("[data-orb]"));
await set({ aura: { orb: { on: true, at: "left" } } }, 900);
check("the orb is not at the left", now().icons.every((x) => x.x > now().shape.orb.x + now().shape.orb.r));
return { bad };
