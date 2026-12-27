// The floating dock with its widgets: where they are, that nothing grows over
// them, that an app goes into the folder and what a browser's windows become.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const last = (cmd) => bench.calls.filter(([c]) => c === cmd).at(-1)?.[1];
const set = async (o, ms = 200) => (bench.set({ overrides: { dock: o } }), await pause(ms));
const size = doc.querySelector(".fixed.inset-0").getBoundingClientRect();
const [W, H] = [size.width, size.height];
const group = () => doc.querySelector("[role=group][aria-label*=widgets]");
const pics = () => [...doc.querySelectorAll("img")].filter((i) => !group()?.contains(i) && i.width > 20).map((i) => i.getBoundingClientRect());
const tip = () => doc.querySelector(".text-ellipsis.rounded-full").textContent;
const icons = () => doc.querySelectorAll('[class*="brightness-[.6]"]').length;
const move = (x, y) => win.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
await pause(900);

const parts = () => [...group().children].map((e) => e.getBoundingClientRect());
const glass = () => last("glass_place").rect;
{
  const p = parts();
  const [x, y, w, h] = glass();
  check(`widgets: ${p.length}`, p.length === 5);
  check("a widget is outside the glass", p.every((r) => r.left >= x && r.right <= x + w && r.top >= y && r.bottom <= y + h));
  check("two widgets overlap", p.every((r, i) => !i || r.left >= p[i - 1].right + 2));
  check("an icon is over the widgets", Math.min(...pics().map((r) => r.left)) > p.at(-1).right + 2);
  check(`the glass is attached (${y + h} of ${H})`, y + h < H - 3);
  check("it does not fit the screen", x > 4 && x + w < W - 4);
  check("icons are not smaller than half the slab and a bit", pics().every((r) => r.height < h * 0.62));
  // Text inside its own tile.
  for (const el of group().querySelectorAll("span, button")) {
    if (el.childElementCount || !el.textContent.trim()) continue;
    const r = el.getBoundingClientRect();
    const tile = p.find((t) => r.left >= t.left - 1 && r.right <= t.right + 1 && r.top >= t.top - 1 && r.bottom <= t.bottom + 1);
    check(`"${el.textContent}" is cut`, !!tile);
  }
}
// Nothing grows while the pointer is over the widgets; the icons do under it.
const rest = pics().map((r) => r.width);
const mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
move(...mid(parts()[2]));
await pause(350);
check("icons grow while the pointer is over the music", pics().every((r, i) => Math.abs(r.width - rest[i]) < 0.6));
move(...mid(pics()[3]));
await pause(350);
check("icons do not grow under the pointer", Math.max(...pics().map((r) => r.width)) > rest[0] * 1.15);
check("the widgets do not make room", parts()[0].left < glass()[0] + 2 && parts().at(-1).right < Math.min(...pics().map((r) => r.left)) + 1);
move(W / 2, 3);
doc.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
await pause(450);

// Its buttons.
const press = async (label) => {
  const b = [...group().querySelectorAll("button")].find((x) => x.getAttribute("aria-label").startsWith(label));
  if (!b) return bad.push(`no button "${label}"`);
  b.click();
  await pause(80);
};
const count = (cmd) => bench.calls.filter(([c]) => c === cmd).length;
await press("Search and start apps");
check("the start button opens nothing", count("launcher_open") === 1);
await press("Pause");
await press("Next");
check("the song's buttons", count("media_do") === 2);
await press("Choose widgets");
check("+ opens nothing", last("popup_open")?.kind === "dock-widgets");
bench.emit("popup-closed", null);
await pause(120);

// A song without a length shows no time; none at all says so.
bench.emit("media-changed", { title: "Radio", artist: "", playing: true, app: "demo:music", art: null, position: 5000, duration: 0, at: Date.now(), canNext: false, canPrevious: false, canSeek: false, rate: 1 });
await pause(120);
check("a time without a length", !/\d:\d\d/.test(parts() && group().children[2].textContent));
bench.emit("media-changed", { title: null, artist: null, playing: false, app: null, art: null, position: 0, duration: 0, at: 0, canNext: false, canPrevious: false, canSeek: false, rate: 1 });
await pause(120);
check("nothing plays: not said", group().children[2].textContent.includes("Nothing plays"));

// What is in the folder is not in the dock too, and back without the folder.
const before = pics().length;
const pin = { key: "notes", name: "Notes", target: "demo:notes", icon: "demo:notes" };
{
  await set({ window: { folder: [pin] } });
  check(`the folder's app is still in the dock (${pics().length} of ${before})`, pics().length === before - 1);
  check("the folder does not show it", group().querySelectorAll("[data-folder] img").length === 1);
  await set({ window: { folder: [pin], widgets: ["launcher", "clock"] } });
  check("without the folder its app is gone", pics().length === before && group().children.length === 2);
  await set({ window: { folder: [pin], widgets: [] } });
  check("no widgets, but a place for them", !group() && pics().length === before);
  await set({ window: { folder: [], widgets: ["launcher", "clock", "music", "battery", "folder"] } });
}

// An app dragged onto the folder goes in, stays pinned, and a reorder keeps it.
{
  const all = [...doc.querySelectorAll('[class*="brightness-[.6]"]')];
  const el = all[2];
  const [x, y] = mid(el.getBoundingClientRect());
  const [fx, fy] = mid(group().querySelector("[data-folder]").getBoundingClientRect());
  el.setPointerCapture = () => {};
  const ev = (type, cx, cy, on = win) => on.dispatchEvent(new PointerEvent(type, { clientX: cx, clientY: cy, pointerId: 5, button: 0, buttons: 1, bubbles: true }));
  ev("pointerdown", x, y, el);
  for (let k = 1; k <= 12; k++) (ev("pointermove", x + ((fx - x) * k) / 12, y + ((fy - y) * k) / 12), await pause(16));
  await pause(60);
  check("held over the folder: not shown", !!group().querySelector("[data-folder][data-over]") && tip() === "Into Apps");
  ev("pointerup", fx, fy);
  await pause(700);
  const said = last("config_set") ?? bench.calls.findLast(([c]) => /config/.test(c))?.[1];
  const patch = said?.patch ?? said;
  check(`dropped on the folder: ${JSON.stringify(patch)?.slice(0, 160)}`, patch?.overrides?.dock?.window?.folder?.length === 1);
  check("the dropped app is still in the dock", icons() === all.length - 1 && group().querySelectorAll("[data-folder] img").length === 1);
  check("the folder still looks held over", !group().querySelector("[data-over]"));
  await set({ window: { folder: [] } }, 400);
  check("out again, it is not back", icons() === all.length);
}

// Each window of a browser (made up here) has an icon, named after its window.
const windows = ["Weather - Browser", "News - Browser", "Maps - Browser"].map((title, i) => ({ hwnd: 900 + i, title, minimized: false, onCurrentDesktop: true }));
const web = { key: "demo:web", name: "Browser", exe: "C:\\demo\\chromium.exe", aumid: null, windows };
bench.emit("apps-changed", []);
await pause(300);
const none = icons();
bench.emit("apps-changed", [web]);
await pause(400);
check(`a browser's three windows: ${icons() - none} icons`, icons() - none === 3);
// The names under the pointer, one after another.
const seen = new Set();
const [gx, , gw] = glass();
for (let x = parts().at(-1).right + 10; x < gx + gw; x += 16) {
  move(x, mid(pics()[0])[1]);
  await pause(45);
  seen.add(tip());
}
check(`names of the windows (${[...seen].join(", ")})`, ["Weather", "News", "Maps"].every((n) => seen.has(n)));
// Whose windows they are: a picture, a letter, and one nobody is known for.
{
  const dot = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><circle cx='5' cy='5' r='5'/></svg>";
  check("a badge before anyone is known", !doc.querySelector("[data-who]"));
  bench.profiles = { 910: { id: "Default", name: "Alex", picture: dot }, 911: { id: "Profile 1", name: "Work (made up)", picture: null } };
  const w = (hwnd, title) => ({ hwnd, title, minimized: false, onCurrentDesktop: true });
  bench.emit("apps-changed", [{ ...web, windows: [w(910, "Weather - Browser - Alex"), w(911, "News - Browser"), w(912, "Maps - Browser - Alex"), w(913, "Songs - Browser")] }]);
  await pause(500);
  const whos = () => [...doc.querySelectorAll("[data-who]")];
  check(`badges: ${whos().map((e) => e.dataset.who).join(", ")}`, whos().map((e) => e.dataset.who).join() === "Default,Profile 1,Default");
  check("the picture, and a letter without one", !!whos()[0].querySelector("img") && whos()[1].textContent === "W" && !whos()[1].querySelector("img"));
  for (const e of whos()) {
    const b = e.getBoundingClientRect(), i = e.parentElement.getBoundingClientRect();
    check("a badge is off its icon", b.right > i.left + i.width * 0.7 && b.bottom > i.top + i.height * 0.7 && b.right < i.right + i.width * 0.1 && b.bottom < i.bottom + i.height * 0.1);
  }
  seen.clear();
  const [x0, , w0] = glass();
  for (let x = parts().at(-1).right + 10; x < x0 + w0; x += 14) (move(x, mid(pics()[0])[1]), await pause(45), seen.add(tip()));
  check(`names with their profiles (${[...seen].join(", ")})`, ["Weather  \u00b7  Alex", "News  \u00b7  Work", "Maps  \u00b7  Alex", "Songs"].every((n) => seen.has(n)));
}
move(W / 2, 3);
doc.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
// Pinned: a window in its place does not send it away; smart hide does.
{
  const pin = () => [...group().querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Always show the dock");
  const gone = () => new DOMMatrix(win.getComputedStyle(doc.querySelector(".fixed.inset-0 > div")).transform).m42 > 20;
  bench.emit("dock-covered", true);
  await pause(700);
  check("smart hide: it stays under a window", gone() && pin().getAttribute("aria-checked") === "false");
  bench.emit("dock-covered", false);
  await pause(700);
  pin().click();
  await pause(300);
  bench.emit("dock-covered", true);
  await pause(700);
  check("pinned: it goes all the same", !gone() && pin().getAttribute("aria-checked") === "true");
  pin().click();
  await pause(700);
  check("smart hide again: it does not go", gone());
  bench.emit("dock-covered", false);
  await pause(700);
  check("the window has gone: the dock is not back", !gone());
}
await set({ window: { perWindow: false } }, 400);
check(`one icon for all of them: ${icons() - none}`, icons() - none === 1);

// At a side of the screen: the same widgets, under one another.
await set({ position: "left" }, 400);
check("no widgets at the side", group()?.children.length > 2 && [...group().children].every((e, i, a) => !i || e.getBoundingClientRect().top >= a[i - 1].getBoundingClientRect().bottom));
return { bad };
