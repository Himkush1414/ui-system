// The cut-out notch: Home with its tiles, arranging them, the arrows between
// the pages, what it shows closed, and hello at the start.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const q = (s) => doc.querySelector(s);
const by = (label) => [...doc.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label);
const box = (el) => el.getBoundingClientRect();
let mine = { style: "mac" };
const set = async (notch, ms = 200) => {
  mine = { ...mine, ...notch };
  bench.set({ overrides: { notch: mine } });
  await pause(ms);
};
await pause(500);

// ---- Home
const tiles = () => [...doc.querySelectorAll("[data-tile]")];
check(`Home shows ${tiles().length} tiles`, tiles().length === 5);
const row = box(q("[data-tiles]"));
for (const t of tiles()) {
  const b = box(t);
  check(`${t.dataset.tile} is inside`, b.left >= row.left - 1 && b.right <= row.right + 1 && b.bottom <= row.bottom + 1);
  for (const x of t.querySelectorAll("button, span")) {
    const r = box(x);
    if (r.width && r.height && !x.closest("[aria-hidden]")) check(`${t.dataset.tile}: "${x.textContent.slice(0, 18)}" reaches out by ${Math.max(r.bottom - b.bottom, b.top - r.top).toFixed(1)}`, r.bottom <= b.bottom + 4 && r.top >= b.top - 4 && r.right <= b.right + 4);
  }
}
for (let i = 1; i < tiles().length; i++) check("tiles side by side", box(tiles()[i]).left >= box(tiles()[i - 1]).right - 1);
check("the song's name", /Morning Light/.test(q('[data-tile="music"]')?.textContent ?? ""));

// ---- arranging
by("Choose and arrange the tiles").click();
await pause(500);
check("it says how much is used", /29 of 29 cells used/.test(doc.body.textContent));
check("all tiles to choose from", doc.querySelectorAll("button[aria-pressed]").length > 15);
const boards = () => bench.calls.filter(([c]) => c === "set_config").map(([, a]) => a?.patch?.overrides?.notch?.mac?.boards).filter(Boolean).at(-1);
[...doc.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Take away: Search")?.click();
await pause(300);
check("a tile goes", tiles().length === 4 && !q('[data-tile="page:search"]') && boards()?.[0].tiles.length === 4);
[...doc.querySelectorAll("button[aria-pressed=false]")].find((b) => /^Tools/.test(b.textContent))?.click();
await pause(300);
check("another comes", !!q('[data-tile="page:tools"]') && tiles().length === 5);
check("no room for more", [...doc.querySelectorAll("button[aria-pressed=false]")].filter((b) => !b.disabled && /cells/.test(b.textContent)).length === 0);
// Pulled over the others to the end.
const music = q('[data-tile="music"]');
const m = box(music);
const point = (type, x) => music.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: m.top + 20 }));
music.setPointerCapture = () => {};
point("pointerdown", m.left + 30);
await pause(50);
point("pointermove", m.left + 330);
await pause(50);
point("pointermove", row.right + 40);
await pause(120);
check("it follows the cursor", box(music).left > row.left + 300);
point("pointerup", row.right + 40);
await pause(400);
check(`pulled to the end: ${boards()?.[0].tiles}`, boards()?.[0].tiles.at(-1) === "music" && box(q('[data-tile="music"]')).right <= row.right + 2);
q('[data-tile="music"]').dispatchEvent(new win.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
await pause(300);
check("and one back with the arrow key", boards()?.[0].tiles.at(-2) === "music");
by("Done").click();
await pause(400);
check("done", !by("Done") && !/cells used/.test(doc.body.textContent));

// ---- the other set of tiles, the pages and the arrows
[...doc.querySelectorAll('[role="radio"]')].find((b) => b.textContent === "Work").click();
await pause(300);
check("the second set", !!q('[data-tile="timer"]') && !!q('[data-tile="notes"]'));
by("Next page").click();
await pause(400);
check("the arrow goes to the first page", !!q('[role="tab"][aria-selected="true"][aria-label="Music"]') && !!by("Home"));
by("Next page").click();
await pause(400);
check("and to the second", !!q('[role="tab"][aria-selected="true"][aria-label="Search"]'));
by("Previous page").click();
await pause(400);
[...doc.querySelectorAll('button[aria-label="Home"]')].at(-1).click();
await pause(400);
check("and back to Home", !!q("[data-tiles]"));
for (const id of ["calendar", "timers", "system", "launch", "controls", "setup"]) {
  bench.emit("dev-notch", `open:${id}`);
  await pause(350);
  const panel = q('[role="tabpanel"]');
  const p = panel && box(panel);
  check(`${id} has room`, p && p.height > 190 && p.width > 560);
}
// Empty and strange lists.
await set({ mac: { boards: [{ name: "Mine", tiles: ["nonsense", "eyes", "eyes", "clock", "volume", "quick"] }] } });
bench.emit("dev-notch", "open:home");
await pause(500);
check("unknown and double tiles are left out", tiles().map((t) => t.dataset.tile).join() === "eyes,clock,volume,quick");
await set({ mac: { boards: "junk" } });
check("no tiles at all: still a Home", !!q("[data-tiles]") && /pencil/.test(doc.body.textContent));
await set({ mac: {} });

// ---- every size: the tiles stay inside
for (const size of [{ openW: 660, openH: 210 }, { openW: 440, openH: 210 }, { openW: 900, openH: 266 }, { openW: 760, openH: 224 }]) {
  await set({ mac: {}, sizes: { mac: size } }, 450);
  const shape = bench.calls.filter(([c]) => c === "notch_shape").at(-1)[1].shape;
  for (const t of tiles()) for (const x of t.querySelectorAll("button, img")) {
    const r = box(x);
    if (r.width) check(`${size.openW} wide, ${t.dataset.tile}: inside the notch`, r.left >= shape.cx - shape.w / 2 && r.right <= shape.cx + shape.w / 2 && r.bottom <= shape.h);
  }
}
await set({ sizes: {} });

// ---- closed
bench.emit("dev-notch", "closed");
await pause(500);
const button = () => q('button[aria-label$="Open the notch"]');
const shown = () => button().querySelector(":scope > span:last-child").textContent;
check(`closed with a song: ${shown()}`, /Morning Light/.test(shown()) && !/\d:\d\d/.test(shown()));
await set({ mac: { closed: "time" } }, 300);
check("or the time", /\d:\d\d/.test(shown()));
await set({ face: { on: true } }, 300);
check("with the eyes in it", !!button().querySelector('[data-mark="eyes"] svg'));

// ---- hello
await set({ mac: {}, face: { on: false } });
win.dispatchEvent(new win.Event("uis-hello"));
await pause(950);
check("the time first", !doc.querySelector('svg[aria-label="hello"]') || +getComputedStyle(doc.querySelector('svg[aria-label="hello"]').parentElement).opacity === 0);
await pause(1700);
const word = () => doc.querySelector('svg[aria-label="hello"]');
const pen = () => Number.parseFloat(getComputedStyle(word().querySelector("path")).strokeDashoffset);
const a = word() ? pen() : 0;
await pause(500);
check(`the pen writes: ${a}, then ${word() ? pen() : "gone"}`, word() && a > 0.1 && a < 0.95 && pen() < a - 0.1);
await pause(2300);
check("and it is gone", !word() || +getComputedStyle(word().parentElement).opacity === 0);
const failed = bench.calls.filter(([c, x]) => c === "ui_log" && /failed/.test(x?.msg ?? "")).map(([, x]) => x.msg);
check(`failed on the way: ${failed[0]}`, !failed.length);
return { bad };
