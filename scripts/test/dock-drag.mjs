// The driver of dock-drag.ps1: asks the test's own dock where its things are and
// tells the script what the hand does. One line for each step (DO <n> <what> ...);
// the script answers in a file, and says "stop" when somebody is at the PC.
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";

const [port, ack, conf, list, pinsFile, dropped] = process.argv.slice(2);
// Said on the ordinary way out: PowerShell stops at anything on the other one.
process.on("uncaughtException", (e) => (console.log(`FAIL ${String(e?.stack ?? e).split("\n").slice(0, 3).join(" | ")}`), process.exit(1)));
const pins = JSON.parse(readFileSync(pinsFile, "utf8").replace(/^\uFEFF/, ""));
const until = async (what, f, ms = 25000) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(200)) {
    const v = await f().catch(() => null);
    if (v) return v;
  }
  throw new Error(`waited for ${what}`);
};
const target = await until("the dock", async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page" && /view=dock\b/.test(x.url)));
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
const wait = new Map();
let id = 0;
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) wait.get(d.id)?.(d), wait.delete(d.id);
};
const dock = async (expression) => {
  const n = ++id;
  const answer = new Promise((ok) => wait.set(n, ok));
  ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true } }));
  const d = await answer;
  if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description ?? d.result.exceptionDetails.text);
  return d.result?.result?.value;
};
let step = 0, fails = 0, checks = 0;
const hand = async (...what) => {
  const n = ++step;
  console.log(`DO ${n} ${what.join(" ")}`);
  const said = await until(`the hand: ${what[0]}`, async () => {
    const t = existsSync(ack) && readFileSync(ack, "utf8").trim();
    return t && t.startsWith(`${n} `) && t.slice(`${n} `.length);
  }, 15000);
  if (said === "stop") throw new Error("somebody is at the PC: stopped");
  return said;
};
const check = (name, ok, detail = "") => (checks++, ok || (fails++, console.log(`FAIL ${name}  ${detail}`)));
const untouched = async (name) => { const n = await hand("NOTE"); check(name, n === "same", `Notepad: ${n}`); };
const where = () => dock(`
  const k = devicePixelRatio, mid = (b) => [(screenX + b.left + b.width / 2) * k, (screenY + b.top + b.height / 2) * k];
  const box = document.querySelector(".fixed.inset-0").firstElementChild.firstElementChild.getBoundingClientRect();
  return { win: [screenX * k, screenY * k, innerWidth * k, innerHeight * k], deep: Math.min(box.width, box.height) * k,
    held: document.querySelectorAll("[data-held]").length, spot: +getComputedStyle(document.querySelector("[data-spot]")).opacity,
    items: [...document.querySelectorAll("[data-item]")].map((e) => [e.dataset.item, ...mid(e.getBoundingClientRect())]) }`);
const saved = () => JSON.parse(readFileSync(conf, "utf8")).pinned.map((p) => p.key);
const short = (l) => l.map((k) => pins.find((p) => p.key === k)?.name ?? "?").join(" ");
const [note, first, second] = pins.map((p) => p.key);

/** The style, the edge, and the three pinned things as they were at the start. */
const dress = async (style, position) => {
  await dock(`await window.__TAURI_INTERNALS__.invoke("set_config", { patch: { pinned: ${JSON.stringify(pins)}, overrides: { dock: { style: "${style}", position: "${position}", order: [] } } } })`);
  await pause(1500);
};
for (const one of list.split(",")) {
  const [style, position = "bottom"] = one.split(":");
  const flat = position === "bottom";
  await dress(style, position);
  const at = async (key) => (await where()).items.find((x) => x[0] === key)?.slice(1).map(Math.round);
  const order = async () => (await where()).items.filter((x) => pins.some((p) => p.key === x[0])).sort((a, b) => (flat ? a[1] - b[1] : a[2] - b[2])).map((x) => x[0]);
  const rest = async () => {
    const w = await where();
    await hand("LINE", Math.round(flat ? w.win[0] + w.win[2] / 2 : w.win[0] + w.win[2] / 2 + (position === "left" ? 700 : -700)), Math.round(flat ? w.win[1] - 260 : w.win[1] + w.win[3] / 2), 10);
    await pause(900);
  };
  const same = (a, b) => a.join() === b.join();
  /** The pointer on `key` (icons grow under it, so it looks twice), and pressed. */
  const take = async (key) => {
    for (let i = 0; i < 2; i++) await hand("LINE", ...(await at(key)), 10), await pause(260);
    const said = await hand("DOWN");
    if (said !== "ok") throw new Error(`${one}: something else lies over the dock`);
    await pause(140);
    return at(key);
  };
  await rest();
  const start = await where();
  const [a, b] = [await at(note), await at(second)];
  check(`${one}: the three pinned things are there`, a && b && same(await order(), [note, first, second]), short(await order()));

  // 1. To another place.
  let from = await take(note);
  await hand("LINE", from[0] + (flat ? b[0] - a[0] + 6 : 0), from[1] + (flat ? 0 : b[1] - a[1] + 6), 24);
  await pause(350);
  let w = await where();
  check(`${one}: it is not in the hand`, w.held === 1 && w.spot > 0.5, `held ${w.held}, landing place ${w.spot}`);
  check(`${one}: Esc is not listened for while it is carried`, (await hand("FREE")) === "taken");
  await hand("SHOT", `${one.replace(":", "-")}-carried`, ...w.win.map(Math.round));
  await hand("UP");
  await pause(300);
  await rest();
  const moved = [first, second, note];
  check(`${one}: it was not moved`, same(await order(), moved), short(await order()));
  check(`${one}: the new order was not saved`, same(saved(), moved), short(saved()));
  await untouched(`${one}: Notepad was touched`);

  // 2. The same, but Esc, with the button still down; then the button.
  from = await take(first);
  await hand("LINE", from[0] + (flat ? b[0] - a[0] + 6 : 0), from[1] + (flat ? 0 : b[1] - a[1] + 6), 24);
  await pause(300);
  check(`${one}: nothing to cancel`, (await where()).held === 1);
  if ((await hand("ESC")) !== "ok") throw new Error(`${one}: the stage has not the keyboard`);
  await pause(400);
  w = await where();
  check(`${one}: Esc: it is still in the hand`, w.held === 0 && w.spot < 0.02, `held ${w.held}, landing place ${w.spot}`);
  check(`${one}: Esc is still ours after it`, (await hand("FREE")) === "free");
  await hand("UP");
  await pause(300);
  await rest();
  check(`${one}: Esc: the order is another`, same(await order(), moved) && same(saved(), moved), `${short(await order())} / ${short(saved())}`);
  await untouched(`${one}: Esc: letting go opened something`);
  const now = await where();
  check(`${one}: Esc: not at rest again`, now.items.length === start.items.length && Math.abs(now.deep - start.deep) < 1.5, `${now.items.length} things, ${now.deep.toFixed(1)} deep, before ${start.items.length}, ${start.deep.toFixed(1)}`);

  // 3. The dock works as before: off it, one pinned thing less.
  from = await take(second);
  const out = Math.round(start.deep * 2.4);
  await hand("LINE", from[0] + (flat ? 10 : position === "left" ? out : -out), from[1] - (flat ? out : -10), 24);
  await pause(350);
  await hand("UP");
  await pause(300);
  await rest();
  await pause(500);
  check(`${one}: off the dock, and it is still pinned`, same(saved(), [first, note]), short(saved()));
  await untouched(`${one}: Notepad was touched by that`);
  console.log(`${one}: done`);
}
// A file out of a real Explorer window, onto the last of these docks.
if (dropped !== "-") {
  const name = "from Explorer", key = dropped.toLowerCase();
  const said = await hand("EXPLORER");
  if (said === "none") throw new Error(`${name}: its window or the file in it was not found`);
  const [x, y] = said.split(" ").map(Number);
  const before = saved();
  await hand("LINE", x, y, 12);
  if ((await hand("GRAB")) !== "ok") throw new Error(`${name}: something else lies over its window`);
  await pause(150);
  const w = await where();
  const box = w.items.filter((i) => pins.some((p) => p.key === i[0])).map((i) => i.slice(1));
  const to = [Math.round((box[0][0] + box[1][0]) / 2), Math.round((box[0][1] + box[1][1]) / 2)];
  await hand("LINE", x + 40, y + 30, 10);
  await hand("LINE", ...to, 40);
  await pause(500);
  await hand("SHOT", "explorer-over", ...w.win.map(Math.round));
  await hand("UP");
  await pause(1500);
  const now = saved();
  check(`${name}: it was not pinned`, now.length === before.length + 1 && now.some((k) => k.toLowerCase() === key), `${before.length} pinned things before, ${now.length} after`);
  check(`${name}: the file was moved or changed`, existsSync(dropped) && readFileSync(dropped, "utf8").trim() === "dropped");
  check(`${name}: what was pinned changed its order`, now.filter((k) => before.includes(k)).join() === before.join());
  await untouched(`${name}: Notepad was touched`);
  console.log(`${name}: done`);
}
console.log(`${checks} checks, ${fails} wrong`);
ws.close();
process.exit(fails ? 1 : 0);
