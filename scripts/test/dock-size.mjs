// The driver of dock-size.ps1: talks to the test's own WebView over its debugging
// port. Pulls the sliders on the Dock page of Settings, step by step, and asks the
// script for a picture of the dock after each.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const [port, out, list] = process.argv.slice(2);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = async () => (await fetch(`http://127.0.0.1:${port}/json`)).json();
const until = async (what, f, ms = 25000) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(300)) {
    const v = await f().catch(() => null);
    if (v) return v;
  }
  throw new Error(`waited for ${what}`);
};
async function page(what, match) {
  const t = await until(what, async () => (await targets()).find((x) => x.type === "page" && match(x.url)));
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, no) => ((ws.onopen = r), (ws.onerror = no)));
  let id = 0;
  const wait = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) wait.get(d.id)?.(d), wait.delete(d.id);
  };
  return async (expression) => {
    const n = ++id;
    const answer = new Promise((r) => wait.set(n, r));
    ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true } }));
    const d = await answer;
    if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description ?? d.result.exceptionDetails.text);
    return d.result?.result?.value;
  };
}
let fails = 0, done = 0;
const no = (t) => (fails++, console.log(`FAIL ${t}`));
const dock = await page("the dock", (u) => /view=dock\b/.test(u));
await until("the dock's icons", () => dock(`return document.querySelectorAll("[data-item]").length > 3`));
await dock(`await window.__TAURI_INTERNALS__.invoke("settings_open", { page: "dock" }).catch(() => {})`);
const settings = await page("Settings", (u) => /view=settings/.test(u) || !/view=/.test(u));
await until("its sliders", () => settings(`
  if (!document.querySelector("[data-live]")) [...document.querySelectorAll("nav button, aside button")].find((b) => /^Dock/.test((b.textContent || b.title).trim()))?.click();
  return !!document.querySelector("[data-live]")`));

/** A slider of the page, as a hand moves it: a value with each frame. */
const pull = (label, to) => settings(`
  const row = [...document.querySelectorAll("input[type=range]")].find((i) => (i.getAttribute("aria-label") || i.closest("[data-row]")?.dataset.row || i.closest("label,div")?.parentElement?.textContent || "").includes(${JSON.stringify(label)}));
  if (!row) throw new Error("no slider ${label}");
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const from = +row.value, end = ${to === "most" ? "+row.max" : to === "least" ? "+row.min" : to};
  for (let k = 1; k <= 24; k++) { set.call(row, from + (end - from) * k / 24); row.dispatchEvent(new Event("input", { bubbles: true })); await new Promise((r) => setTimeout(r, 16)); }
  row.dispatchEvent(new Event("change", { bubbles: true }));
  return +row.value`);
const patch = (o) => dock(`await window.__TAURI_INTERNALS__.invoke("set_config", { patch: { overrides: { dock: ${JSON.stringify(o)} } } })`);
/** Where the page has it, in real pixels of the screen. */
const where = () => dock(`
  const k = devicePixelRatio, r = (e) => { const b = e.getBoundingClientRect(); return [b.left * k, b.top * k, b.right * k, b.bottom * k]; };
  const box = document.querySelector(".fixed.inset-0").firstElementChild.firstElementChild;
  const seen = (e) => getComputedStyle(e).visibility !== "hidden";
  const blank = [...document.querySelectorAll("[data-item]")].filter(seen).filter((e) => e.getBoundingClientRect().width > 12 && !e.querySelector("svg") && ![...e.querySelectorAll("img")].some((i) => i.complete && i.naturalWidth > 0)).length;
  const w = document.querySelector("[role=group][aria-label*=widgets]");
  return { blank, k, at: [screenX * k, screenY * k], win: [innerWidth * k, innerHeight * k], dock: r(box), items: [...document.querySelectorAll("[data-item]")].filter(seen).map(r), widgets: w ? [...w.children].map(r) : [], buttons: [...document.querySelectorAll("button[aria-label]")].map((b) => b.getAttribute("aria-label")), screen: [screen.width * k, screen.height * k] }`);
async function look(name, style, pos) {
  await pause(1100);
  const w = await where();
  const flat = pos === "bottom";
  const [l, t, r, b] = w.dock;
  done++;
  // Under the pointer icons grow out of a dock, away from the edge: that is meant.
  const more = name.includes("pointer") ? 60 * w.k : 1.5;
  const off = [...w.items, ...w.widgets].filter((x) => x[0] < l - (pos === "right" ? more : 1.5) || x[1] < t - (flat ? more : 1.5) || x[2] > r + (pos === "left" ? more : 1.5) || x[3] > b + 1.5);
  if (w.blank) no(`${name}: ${w.blank} apps without a picture`);
  if (off.length) no(`${name}: ${off.length} things are outside of the dock`);
  if ((style === "pro" || style === "window") && !w.widgets.length) no(`${name}: no widgets`);
  if (style === "pro" || style === "window") for (const need of [/widgets|this dock/i, /always show|pin/i]) if (!w.buttons.some((x) => need.test(x))) no(`${name}: no button ${need}`);
  if ((flat ? [l, r] : [t, b]).some((v) => v < -1 || v > (flat ? w.win[0] : w.win[1]) + 1)) no(`${name}: longer than its window`);
  // The picture: the whole depth of the dock's window.
  const file = join(out, `${name}.txt`);
  rmSync(file, { force: true });
  // Along the whole edge, and across it from the edge of the screen to 40 px over the dock.
  const far = Math.round(40 * w.k);
  const [x0, y0] = [flat ? 0 : pos === "left" ? 0 : Math.max(0, l - far), flat ? Math.max(0, t - far) : 0].map(Math.round);
  const [x1, y1] = [flat ? w.win[0] : pos === "left" ? r + far : w.win[0], flat ? w.win[1] : w.win[1]].map(Math.round);
  // Looked at: a line near the dock's inner side, and one between the first two icons.
  const [i, j] = [...w.items].sort((p, q) => (flat ? p[0] - q[0] : p[1] - q[1]));
  const cut = j ? (flat ? i[2] + j[0] : i[3] + j[1]) / 2 : flat ? (i[2] + r) / 2 : (i[3] + b) / 2;
  const [px, py] = flat ? [cut, t + (b - t) * 0.5] : [l + (r - l) * 0.5, cut];
  console.log(`SHOT ${name} ${Math.round(w.at[0] + x0)} ${Math.round(w.at[1] + y0)} ${x1 - x0} ${y1 - y0} ${Math.round(px - x0)} ${Math.round(py - y0)}`);
  await until(`the picture ${name}`, async () => existsSync(file) && readFileSync(file, "utf8").trim(), 8000);
  const text = readFileSync(file, "utf8").trim();
  if (text === "stop") throw new Error("somebody is back at the PC: stopped");
  const s = text.split(" ").map(Number);
  // "bare", "line" and "tiles" have no glass that spans it; there the icons are what shows.
  // The shelf's is low, under the icons, which are all that is seen at half height.
  const glass = !["bare", "line", "tiles", "bar", "shelf"].includes(style);
  const [a, z] = flat ? [s[0] + x0, s[2] + x0] : [s[1] + y0, s[3] + y0];
  const [pa, pz] = flat ? [l, r] : [t, b];
  if (glass && (Math.abs(a - pa) > 14 * w.k || Math.abs(z - pz) > 14 * w.k)) no(`${name}: on the screen it is ${a} to ${z}, the page has ${Math.round(pa)} to ${Math.round(pz)}`);
  // Across: the same, where the glass is as thick as the dock.
  if (["glass", "window", "pro", "attached"].includes(style)) {
    const [c, e] = flat ? [s[1] + y0, s[3] + y0] : [s[0] + x0, s[2] + x0];
    const [pc, pe] = flat ? [t, b] : [l, r];
    if (Math.abs(c - pc) > 8 * w.k || Math.abs(e - pe) > 12 * w.k) no(`${name}: across, on the screen it is ${c} to ${e}, the page has ${Math.round(pc)} to ${Math.round(pe)}`);
  }
  return w;
}
/** The pointer: on the stage, or on the dock's icons. */
async function point(on) {
  const w = await where();
  const [x, y] = on ? [(w.dock[0] + w.dock[2]) / 2 + 0.2 * (w.dock[2] - w.dock[0]), (w.dock[1] + w.dock[3]) / 2] : [w.screen[0] / 2 - w.at[0], w.screen[1] * 0.4 - w.at[1]];
  console.log(`POINT ${Math.round(w.at[0] + x)} ${Math.round(w.at[1] + y)}`);
  await pause(500);
}
try {
  await point(false);
  for (const style of list.split(",")) {
    await patch({ style, position: "bottom", iconSizeVh: 5, gap: 0.2, padding: 0.25 });
    const long = (w) => w.dock[2] - w.dock[0], thick = (w) => w.dock[3] - w.dock[1];
    await pause(700);
    await pull("Icon size", "least");
    const small = await look(`${style}-size-least`, style, "bottom");
    await pull("Icon size", "most");
    const large = await look(`${style}-size-most`, style, "bottom");
    if (style !== "bar" && long(large) <= long(small)) no(`${style}: a larger size, and it is no longer`);
    if (large.items[0][2] - large.items[0][0] <= small.items[0][2] - small.items[0][0]) no(`${style}: a larger size, and the icons are no larger`);
    if (!["line", "bare", "tiles"].includes(style) && thick(large) <= thick(small)) no(`${style}: a larger size, and it is no thicker`);
    // The pointer on the dock, its icons grown, while the slider moves.
    await point(true);
    await pull("Icon size", "least");
    await look(`${style}-pointer-size-least`, style, "bottom");
    await pull("Icon size", "most");
    await look(`${style}-pointer-size-most`, style, "bottom");
    await point(false);
    await pull("Icon size", 5);
    await pull("Space between icons", "least");
    const tight = await look(`${style}-space-least`, style, "bottom");
    await pull("Space between icons", "most");
    const airy = await look(`${style}-space-most`, style, "bottom");
    if (style !== "bar" && long(airy) <= long(tight)) no(`${style}: more space, and it is no longer`);
    await pull("Space between icons", 0.2);
    for (const pos of ["left", "right"]) {
      await patch({ position: pos });
      await look(`${style}-${pos}`, style, pos);
      await pull("Icon size", "most");
      await look(`${style}-${pos}-size-most`, style, pos);
      await pull("Icon size", 5);
    }
    console.log(`${style}: ${done} looked at, ${fails} wrong so far`);
  }
} catch (e) {
  no(e.message);
}
console.log(`${done} pictures, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
