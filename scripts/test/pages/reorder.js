// Dragging things along the dock: pinned apps, running ones, single windows of
// a browser, our own sign, the Recycle Bin and the widgets. Invented apps and
// windows, made-up pointer events; what a drag must never do is counted too.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(r));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const query = new URLSearchParams(win.location.search).get("dockcfg") ?? "";
const pos = /position:(\w+)/.exec(query)?.[1] ?? "bottom";
const flat = pos === "bottom";
const style = /style:(\w+)/.exec(query)?.[1] ?? "glass";
const family = style === "pro" || style === "window";
const w = (hwnd, title) => ({ hwnd, title, minimized: false, onCurrentDesktop: true });
const app = (key, ...wins) => ({ key, aumid: null, exe: `demo:${key}`, name: key, windows: wins });
const web = { key: "demo:web", name: "Browser", exe: "C:\\demo\\chromium.exe", aumid: null, windows: [w(901, "Weather - Browser"), w(902, "News - Browser"), w(903, "Maps - Browser")] };
bench.profiles = { 901: { id: "P1", name: "Alex", picture: null }, 902: { id: "P2", name: "Work", picture: null }, 903: { id: "P3", name: "Home", picture: null } };
const all = [app("notes", w(11, "Ideas")), app("one", w(21, "One")), app("two", w(22, "Two")), web];
const run = async (apps, ms = 700) => (bench.emit("apps-changed", apps), await pause(ms));
await pause(700);
await run(all, 1000);

const root = () => doc.querySelector(".fixed.inset-0");
const icons = () => [...doc.querySelectorAll("[data-item]")];
const icon = (key) => icons().find((e) => e.dataset.item === key);
const at = (r) => (flat ? r.left + r.width / 2 : r.top + r.height / 2);
const middle = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
/** What is seen, from the left (or the top). */
const order = () => icons().map((e) => [e.dataset.item, at(e.getBoundingClientRect())]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
const calls = (re) => bench.calls.filter(([c]) => re.test(c)).length;
const TOUCHES = /^(window_(activate|minimize|close)|app_launch|app_reveal|settings_open|popup_open)/;
const saved = () => bench.calls.filter(([c]) => c === "set_config").at(-1)?.[1].patch;
let kind = "mouse";
const ev = (type, x, y, on = win, buttons = 1) => on.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 71, pointerType: kind, isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons, bubbles: true }));
/** Along the dock and away from its edge, as x and y. */
const go = ([x, y], along, off) => (pos === "bottom" ? [x + along, y - off] : pos === "left" ? [x + off, y + along] : [x - off, y + along]);
const between = async (el, from, to, steps, ms = 12) => {
  for (let i = 1; i <= steps; i++) ev("pointermove", from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps), await pause(ms);
};
const away = () => {
  const [x, y] = pos === "bottom" ? [5, 5] : pos === "left" ? [root().clientWidth - 5, 5] : [5, 5];
  ev("pointermove", x, y, win, 0);
  doc.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
};
/** Takes `el` and holds it `along` px further and `off` px out of the dock. */
const hold = async (el, along, off = 0, steps = 9) => {
  const from = middle(el);
  ev("pointerdown", ...from, el);
  await pause(90);
  const to = go(from, along, off);
  await between(el, from, to, steps);
  await pause(40);
  return to;
};
const drag = async (el, along, off = 0, settle = 650) => {
  const to = await hold(el, along, off);
  ev("pointerup", ...to, win, 0);
  away();
  await pause(settle);
};
const step = () => { const p = icons().filter((e) => !e.dataset.item.startsWith("\u00a7")).map((e) => at(e.getBoundingClientRect())).sort((a, b) => a - b); return p[2] - p[1]; };
/** At rest: nothing in the hand, nothing half seen, evenly spaced, in the glass. */
const calm = (name) => {
  check(`${name}: something is still in the hand`, !doc.querySelector("[data-held]"));
  check(`${name}: the landing place still shows`, +win.getComputedStyle(doc.querySelector("[data-spot]")).opacity < 0.02);
  check(`${name}: an icon is faded`, icons().every((e) => +win.getComputedStyle(e).opacity === 1));
  const r = icons().map((e) => e.getBoundingClientRect()).sort((a, b) => (flat ? a.left - b.left : a.top - b.top));
  const line = r.map((x) => (flat ? x.bottom : pos === "left" ? x.left : x.right));
  check(`${name}: not in line (${Math.min(...line)} to ${Math.max(...line)})`, Math.max(...line) - Math.min(...line) < 0.6);
  check(`${name}: icons differ in size`, Math.max(...r.map((x) => x.width)) - Math.min(...r.map((x) => x.width)) < 0.6);
  const gaps = r.slice(1).map((x, i) => (flat ? x.left - r[i].right : x.top - r[i].bottom));
  check(`${name}: icons overlap (${gaps.map((x) => x.toFixed(1)).join(" ")})`, Math.min(...gaps) > 0);
};
const same = (name, is, want) => check(`${name}: ${is.join(" ")} instead of ${want.join(" ")}`, is.join() === want.join());
const put = (list, key, by) => { const l = [...list], i = l.indexOf(key); l.splice(i, 1); l.splice(i + by, 0, key); return l; };
away();
await pause(400);
calm("at the start");
const first = order();
check(`apps to look at: ${first.join(" ")}`, first.includes("one") && first.includes("two") && first.filter((k) => k.startsWith("demo:web")).length === (family ? 3 : 1));
const touched = calls(TOUCHES);

// A pinned app, two places on. While it is carried: it is under the pointer,
// the others have made room, and the place it will land shows.
{
  const key = first[1], s = step(), el = icon(key);
  const to = await hold(el, 2 * s + 4);
  const [x, y] = middle(icon(key));
  check(`carried: it is ${Math.hypot(x - to[0], y - to[1]).toFixed(1)} px off the pointer`, Math.hypot(x - to[0], y - to[1]) < 0.35 * s);
  check("carried: the landing place does not show", +win.getComputedStyle(doc.querySelector("[data-spot]")).opacity > 0.5);
  await pause(260);
  same("carried: the others", order().filter((k) => k !== key), first.filter((k) => k !== key));
  const spot = doc.querySelector("[data-spot]").getBoundingClientRect();
  check("carried: something stands on the landing place", icons().filter((e) => e !== icon(key)).every((e) => Math.abs(at(e.getBoundingClientRect()) - at(spot)) > 0.8 * s));
  check("Esc is not listened for", bench.calls.findLast(([c]) => c === "dock_carry")?.[1].on === true);
  ev("pointerup", ...to, win, 0);
  // At once, before anything was saved, and it stays so.
  await frame(); await frame();
  const quick = order();
  away();
  await pause(700);
  same("a pinned app moved two places", order(), put(first, key, 2));
  same("just after it was let go", quick, order());
  check("Esc is still listened for", bench.calls.findLast(([c]) => c === "dock_carry")?.[1].on === false);
  same("the saved pinned apps", saved().pinned.map((p) => p.key), order().filter((k) => saved().pinned.some((p) => p.key === k)));
  calm("after one drag");
}
// One that only runs: among the pinned apps, not pinned by it, back at its place
// when it is opened again.
{
  const before = order(), s = step();
  const by = before.indexOf("one") - 1;
  await drag(icon("one"), -by * s - 4);
  same("an app that only runs", order(), put(before, "one", -by));
  check("it was pinned by that", !saved().pinned?.some((p) => p.key === "one"));
  const now = order();
  await run(all.filter((a) => a.key !== "one"));
  same("it closed", order(), now.filter((k) => k !== "one"));
  await run(all);
  same("it opened again", order(), now);
}
// A single window of a browser, with its profile.
if (family) {
  const before = order();
  const by = before.indexOf("demo:web#903") - 3;
  // To where the fourth of them stands (small steps are not whole pixels).
  await drag(icon("demo:web#903"), at(icon(before[3]).getBoundingClientRect()) - at(icon("demo:web#903").getBoundingClientRect()) - 4);
  same("a browser window", order(), put(before, "demo:web#903", -by));
  check("a title was saved", !/Maps|News|Weather/.test(JSON.stringify(saved())));
  // All closed; later the same three people again, in other windows.
  const whose = () => icons().filter((e) => e.dataset.item.startsWith("demo:web")).sort((a, b) => at(a.getBoundingClientRect()) - at(b.getBoundingClientRect())).map((e) => e.querySelector("[data-who]")?.dataset.who);
  const people = whose();
  await run(all.slice(0, 3));
  Object.assign(bench.profiles, { 951: bench.profiles[903], 952: bench.profiles[901], 953: bench.profiles[902] });
  await run([...all.slice(0, 3), { ...web, windows: [w(951, "A - Browser"), w(952, "B - Browser"), w(953, "C - Browser")] }], 1200);
  same("whose windows, opened again", whose(), people);
  await run(all, 900);
}
// Our own sign, and the Recycle Bin with its line.
{
  const before = order(), s = step();
  await drag(icon("\u00a7uis"), -2 * s - 4);
  same("our own sign", order(), put(before, "\u00a7uis", -2));
  await drag(icon("\u00a7trash"), -1.9 * s - 10);
  check(`the Recycle Bin: ${order().join(" ")}`, order().at(-1) !== "\u00a7trash");
  await drag(icon("\u00a7trash"), 6 * s);
  check(`the Recycle Bin, back at the end: ${order().join(" ")}`, order().at(-1) === "\u00a7trash");
  await drag(icon(order()[0]), 60 * s);
  check(`nothing goes behind the Recycle Bin: ${order().join(" ")}`, order().at(-1) === "\u00a7trash");
  calm("after the Recycle Bin");
}
// Off the dock: what only runs goes back, what is pinned goes, and Undo.
{
  const before = order(), s = step();
  await drag(icon("two"), 0.4 * s, 2 * s);
  same("a running app let go off the dock", order(), before);
  check("Undo for nothing", !doc.querySelector("[data-undo]"));
  const key = before.find((k) => !k.startsWith("\u00a7") && !["one", "two", "notes"].includes(k) && !k.startsWith("demo:web"));
  const pins = calls(/^set_config$/);
  const to = await hold(icon(key), 0.4 * s, 2 * s);
  check(`the word at it: "${doc.querySelector(".text-ellipsis.rounded-full").textContent}"`, doc.querySelector(".text-ellipsis.rounded-full").textContent === "Remove");
  ev("pointerup", ...to, win, 0);
  away();
  await pause(700);
  same("a pinned app let go off the dock", order(), before.filter((k) => k !== key));
  check("it is not saved", calls(/^set_config$/) === pins + 1);
  const pill = doc.querySelector("[data-undo]");
  check("no Undo", !!pill);
  const r = pill?.getBoundingClientRect(), page = root().getBoundingClientRect();
  check("Undo is cut", !!r && r.left >= 0 && r.top >= 0 && r.right <= page.right && r.bottom <= page.bottom);
  const hit = bench.calls.findLast(([c]) => c === "shell_hit")[1].rects;
  check("Undo cannot be clicked", hit.some(([x, y, a, b]) => r.left >= x - 1 && r.top >= y - 1 && r.right <= x + a + 1 && r.bottom <= y + b + 1));
  pill?.querySelector("button").click();
  await pause(700);
  same("undone", order(), before);
  check("Undo stays", !doc.querySelector("[data-undo]"));
  calm("after Undo");
}
// Esc, a lost pointer, an app that closes in the hand: back, and never stuck.
{
  const before = order(), s = step();
  const ends = {
    Esc: () => bench.emit("carry-stop", null),
    "a lost pointer": () => root().dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: 71, bubbles: true })),
    "a cancelled pointer": (to) => ev("pointercancel", ...to, win, 0),
  };
  for (const [name, stop] of Object.entries(ends)) {
    const saves = calls(/^set_config$/);
    const to = await hold(icon(before[1]), 3 * s);
    stop(to);
    await pause(30);
    ev("pointerup", ...to, win, 0);
    icon(before[1]).click();
    away();
    await pause(650);
    same(name, order(), before);
    check(`${name}: something was saved`, calls(/^set_config$/) === saves);
    calm(name);
  }
  await hold(icon("two"), -2 * s);
  await run(all.filter((a) => a.key !== "two"), 300);
  check("an app that closed in the hand is still held", !doc.querySelector("[data-held]"));
  ev("pointerup", 5, 5, win, 0);
  away();
  await run(all);
  same("it opened again", order(), before);
  calm("after it closed in the hand");
  // An app opens while another is carried: the drag goes on.
  const to = await hold(icon(before[1]), 1 * s + 4);
  await run([...all, app("three", w(23, "Three"))], 400);
  check("another app opened: the drag ended", icon(before[1]).dataset.held === "1");
  ev("pointerup", ...to, win, 0);
  away();
  await run(all);
  const now = order().filter((k) => k !== before[1]);
  same("the others, after one opened meanwhile", now, before.filter((k) => k !== before[1]));
}
// None of all that pressed, closed or started anything.
check(`drags did something to apps: ${bench.calls.filter(([c]) => TOUCHES.test(c)).slice(touched).map(([c]) => c).join(" ")}`, calls(TOUCHES) === touched);

// A click is a click, also when the hand slips a little.
{
  const el = icon("one");
  const [x, y] = middle(el);
  const before = order(), saves = calls(/^set_config$/), n = calls(/^window_(activate|minimize)/);
  ev("pointerdown", x, y, el);
  ev("pointermove", x + 7, y + 1);
  ev("pointerup", x + 7, y + 1, win, 0);
  el.click();
  await pause(250);
  check("a quick click that slips 7 px is no click", calls(/^window_(activate|minimize)/) === n + 1);
  same("a quick click that slips 7 px moves something", order(), before);
  check("a click saved something", calls(/^set_config$/) === saves);
  away();
  await pause(400);
}
// A finger.
{
  kind = "touch";
  const before = order(), s = step();
  await drag(icon(before[0]), 1 * s + 6);
  same("a finger", order(), put(before, before[0], 1));
  check("a finger scrolls instead", win.getComputedStyle(icon(before[0])).touchAction === "none");
  kind = "mouse";
}
// Many, quickly, one after the other without a rest.
{
  const names = [...order()].sort();
  let seed = 11;
  const rnd = (n) => ((seed = (seed * 48271) % 2147483647), seed % n);
  const s = step();
  for (let n = 0; n < 24; n++) {
    const list = icons();
    const el = list[rnd(list.length)];
    const from = middle(el), to = go(from, (rnd(13) - 6) * s, 0);
    ev("pointerdown", ...from, el);
    ev("pointermove", ...go(from, 3, 0));
    if (n % 3) await frame();
    for (let k = 1; k < 4; k++) ev("pointermove", from[0] + ((to[0] - from[0]) * k) / 3, from[1] + ((to[1] - from[1]) * k) / 3);
    if (n % 2) await frame();
    n % 7 ? ev("pointerup", ...to, win, 0) : bench.emit("carry-stop", null);
    if (n % 5 === 0) await pause(30);
  }
  ev("pointerup", 5, 5, win, 0);
  away();
  await pause(1100);
  same("after 24 quick drags, all there", [...order()].sort(), names);
  calm("after 24 quick drags");
  const kept = order();
  await run(all.slice(0, 3));
  await run(all, 1000);
  same("their order is kept", order(), kept);
}
// The widgets, among themselves; one taken off, and Undo.
if (family) {
  const group = () => doc.querySelector("[role=group][aria-label*=widgets]");
  const list = () => [...group().children];
  const lefts = () => list().map((e) => e.getBoundingClientRect()[flat ? "left" : "top"]);
  const n = list().length;
  const clicks = calls(/^(media_do|launcher_open|grid_open|popup_open|audio_set|quick_do|sys_action)/);
  const clock = list()[1], wide = list()[2].getBoundingClientRect()[flat ? "width" : "height"];
  await drag(clock, wide * 0.9 + 10);
  check(`a widget: ${JSON.stringify(saved())}`, saved().overrides.dock[style].widgetOrder?.indexOf("clock") > 1);
  check("widgets overlap or are out of order", lefts().every((x, i, a) => !i || x > a[i - 1] + 5) && list().length === n && !doc.querySelector("[data-held]"));
  const order2 = JSON.stringify(saved().overrides.dock[style].widgetOrder);
  // By a button on it: moved, and the button not pressed.
  const button = list()[1].querySelector("button");
  if (button) await drag(button, -wide * 0.5, 0);
  check("a widget's button was pressed by a drag", calls(/^(media_do|launcher_open|grid_open|popup_open|audio_set|quick_do|sys_action)/) === clicks);
  await drag(list()[2], 20, 90);
  check(`a widget taken off: ${list().length} of ${n}`, list().length === n - 1 && !!doc.querySelector("[data-undo]"));
  doc.querySelector("[data-undo] button")?.click();
  await pause(500);
  check("and back", list().length === n);
  check("the order of the widgets was empty", order2.length > 10);
  calm("after the widgets");
}
// Switched off: nothing moves, and a click is still a click.
{
  bench.set({ overrides: { dock: { reorder: { on: false } } } });
  await pause(300);
  const before = order(), n = calls(/^window_(activate|minimize)/), s = step();
  await drag(icon(before[1]), 2 * s);
  same("switched off", order(), before);
  icon("two").click();
  await pause(200);
  check("switched off: no click", calls(/^window_(activate|minimize)/) > n);
  bench.set({ overrides: { dock: { reorder: { on: true } } } });
  // "Reset order": as it came.
  bench.set({ overrides: { dock: { order: [], window: { widgetOrder: [] }, pro: { widgetOrder: [] } } } });
  await pause(700);
  check("the order is not as it came", order().indexOf("one") > order().indexOf("notes") && order().at(-2) === "\u00a7uis");
}
return { bad };
