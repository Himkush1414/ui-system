// An app or a file dragged from another program onto the dock (drops.rs): room
// is made where it is held, it is pinned there, and Undo. Invented apps, and the
// events the program sends.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const query = new URLSearchParams(win.location.search).get("dockcfg") ?? "";
const pos = /position:(\w+)/.exec(query)?.[1] ?? "bottom";
const flat = pos === "bottom";
const icons = () => [...doc.querySelectorAll("[data-item]")];
const at = (el) => { const r = el.getBoundingClientRect(); return flat ? r.left + r.width / 2 : r.top + r.height / 2; };
const list = () => icons().sort((a, b) => at(a) - at(b));
const order = () => list().map((e) => e.dataset.item);
const same = (name, is, want) => check(`${name}: ${is.join(" ")} instead of ${want.join(" ")}`, is.join() === want.join());
const saved = () => bench.calls.findLast(([c]) => c === "set_config")?.[1].patch;
const saves = () => bench.calls.filter(([c]) => c === "set_config").length;
const spot = () => +win.getComputedStyle(doc.querySelector("[data-spot]")).opacity;
const last = (c, f = () => true) => bench.calls.findLast(([n, a]) => n === c && f(a))?.[1];
const pin = (key) => ({ key, name: key, target: `demo:${key}`, icon: `demo:${key}` });
const hold = async (main) => {
  bench.emit("drop-over", true);
  for (const d of [40, 20, 8, 0]) bench.emit("drop-at", flat ? [main + d, 700] : [30, main + d]), await pause(30);
  await pause(450);
};
await pause(1200);
const before = order();
check("the dock takes no drops", Array.isArray(last("drop_area")?.rect) && Array.isArray(last("edge_watch", (a) => a.id === "dock-drag")?.rect));
// Between the second and the third.
const [b, c] = [at(list()[1]), at(list()[2])];
const n = saves();
await hold((b + c) / 2);
check("no landing place", spot() > 0.5);
check("no room is made", at(list()[2]) - at(list()[1]) > 1.6 * (c - b));
same("held: the others", order(), before);
check("held: something was saved", saves() === n);
bench.emit("drop-pins", [pin("plan")]);
await pause(700);
const want = [...before.slice(0, 2), "plan", ...before.slice(2)];
same("dropped", order(), want);
check("the landing place stays", spot() < 0.02);
check("it is not among the saved pinned apps", saved().pinned.some((p) => p.key === "plan" && p.target === "demo:plan"));
check("no Undo", /plan pinned/.test(doc.querySelector("[data-undo]")?.textContent ?? ""));
doc.querySelector("[data-undo] button")?.click();
await pause(600);
same("undone", order(), before);
// It leaves again: nothing happens, and the dock is as it was.
const m = saves();
await hold(b);
bench.emit("drop-over", false);
await pause(600);
same("it left", order(), before);
check("it left: something was saved, or the place shows", saves() === m && spot() < 0.02);
// Nothing in it that can be pinned.
await hold(b);
bench.emit("drop-pins", []);
await pause(500);
same("nothing in it", order(), before);
check("nothing in it: saved, or the place shows", saves() === m && spot() < 0.02);
// One that is pinned already goes there; two at once; never behind the Recycle Bin.
await hold(at(list().at(-1)) + 300);
bench.emit("drop-pins", [pin(before[0]), pin("one"), pin("one"), pin("two")]);
await pause(700);
same("three, at the end", order(), [...before.slice(1, -1), before[0], "one", "two", before.at(-1)]);
check("pinned twice", new Set(saved().pinned.map((p) => p.key)).size === saved().pinned.length);
// The notice that it is over never came: closed by itself.
await hold(b);
bench.emit("edge-left", "dock-drag");
await pause(2000);
check("the landing place is stuck", spot() < 0.02);
// Switched off, it takes nothing.
bench.set({ overrides: { dock: { reorder: { pin: false } } } });
await pause(300);
check("switched off: still takes drops", last("drop_area").rect === null && last("edge_watch", (a) => a.id === "dock-drag").rect === null);
return { bad };
