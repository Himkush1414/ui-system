// A picture behind the notch and clear glass: drawn in every type, readable
// everywhere, bent only where there is glass, and nothing is drawn while
// nothing changes. Then the frame: wheel, drag, keys, reset, remove.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const w = doc.defaultView;
const bench = w.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const plain = location.search.includes("nogl");
const asked = [];
bench.backs = ["000000000000000a", "0000000000000001"];
let picture = { id: "000000000000000a", x: 0.6, y: 0.5, zoom: 1.4, blur: 0, dim: 0.1, tint: "" };
const set = async (notch, ms = 260) => {
  bench.set({ overrides: { notch } });
  await pause(ms);
};
const until = async (f, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(20)) if (f()) return true;
  return false;
};
const part = (name) => doc.querySelector(`[data-part="${name}"] canvas[data-own]`);
/** Colours of the middle of a canvas: the brightest, and how many there are. */
const look = (c) => {
  const [W, H] = [c.width, c.height];
  const px = c.getContext("2d").getImageData(Math.round(W * 0.2), Math.round(H * 0.3), Math.round(W * 0.6), Math.round(H * 0.4)).data;
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  let [top, sum, holes] = [0, 0, 0];
  const kinds = new Set();
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 250) holes++;
    top = Math.max(top, 0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2]));
    sum += px[i] + px[i + 1] + px[i + 2];
    kinds.add(((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4));
  }
  return { white: 1.05 / (top + 0.05), sum, kinds: kinds.size, holes };
};
await set({ activity: "off", face: { on: true, kind: "normal" }, picture }, 100);
for (const style of ["attached", "floating", "side", "deck", "bead", "mac", "full", "drop", "prism"])
  for (const [back, lens] of [["picture", false], ["picture", true], ["aurora", true]]) {
    await set({ style, paint: { back, shut: "same", lens, solid: false, gradient: "none" } }, 60);
    const name = `${style}, ${back}${lens ? ", clear glass" : ""}`;
    if (!(await until(() => part("closed") && part("open") && look(part("open")).kinds > 3, 1500))) {
      bad.push(`${name}: nothing is drawn`);
      continue;
    }
    for (const p of ["closed", "open"]) {
      const l = look(part(p));
      check(`${name}, ${p}: white text has only ${l.white.toFixed(1)}`, l.white >= 4.3);
      check(`${name}, ${p}: holes`, !l.holes);
      if (lens) check(`${name}, ${p}: drawn ${part(p).dataset.lens}`, part(p).dataset.lens === (plain ? "plain" : "gl"));
    }
  }
// An all-white picture is the hardest.
await set({ style: "floating", picture: { ...picture, id: "0000000000000001", dim: 0 }, paint: { back: "picture", lens: false } }, 700);
check(`white picture: ${look(part("closed")).white.toFixed(1)}`, look(part("closed")).white >= 4.4);
// Nothing changes: nothing is drawn.
await set({ picture, paint: { back: "picture", lens: true } }, 900);
const before = w.uisDrawn ?? 0;
await pause(1500);
check(`${(w.uisDrawn ?? 0) - before} drawings while nothing changed`, (w.uisDrawn ?? 0) === before);
if (!plain) check("clear glass was never drawn", before > 0);
// The frame.
doc.querySelector('button[aria-label$="Open the notch"]').click();
await until(() => doc.querySelector('[role="tablist"]'), 1500);
doc.querySelector('button[aria-label="Notch settings"], [role="tab"][aria-label="Settings"], [role="tab"][aria-label="Notch settings"]')?.click();
await until(() => [...doc.querySelectorAll('[role="tab"]')].some((t) => t.textContent.trim() === "Colour and glass"), 1500);
[...doc.querySelectorAll('[role="tab"]')].find((t) => t.textContent.trim() === "Colour and glass")?.click();
if (await until(() => doc.querySelector('[role="application"]'), 2000)) {
  const crop = () => doc.querySelector('[role="application"]');
  const saved = () => bench.calls.filter((c) => c.cmd === "set_config").map((c) => c.args?.patch?.overrides?.notch?.picture).filter(Boolean);
  const place = () => crop().querySelector("path").getAttribute("transform");
  let was = place();
  const wheel = new w.WheelEvent("wheel", { deltaY: -240, bubbles: true, cancelable: true });
  crop().dispatchEvent(wheel);
  await pause(60);
  check("the wheel does not zoom", place() !== was);
  check("the wheel scrolls the list as well", wheel.defaultPrevented);
  await pause(450);
  was = place();
  const r = crop().getBoundingClientRect();
  crop().setPointerCapture = () => {};
  const at = (type, x, y) => crop().dispatchEvent(new w.PointerEvent(type, { bubbles: true, pointerId: 1, clientX: r.x + x, clientY: r.y + y }));
  at("pointerdown", 100, 60);
  for (let i = 0; i < 20; i++) at("pointermove", 100 - i * 4, 60 - i), await pause(8);
  at("pointerup", 24, 41);
  await pause(120);
  check("a drag does not move the frame", place() !== was);
  was = place();
  crop().dispatchEvent(new w.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  await pause(400);
  check("an arrow key does not move it", place() !== was);
  // Thrown far out: it stays inside the picture.
  at("pointerdown", 100, 60);
  at("pointermove", 9000, -9000);
  at("pointerup", 9000, -9000);
  await pause(300);
  const [fx, fy] = place().match(/translate\(([-\d.]+) ([-\d.]+)\)/).slice(1).map(Number);
  check(`the frame left the picture: ${place()}`, fx >= -0.5 && fy >= -0.5 && fx < 1280 && fy < 800);
  doc.querySelectorAll('button[aria-label="Remove this picture"]')[0].click();
  check("a removed picture is still behind it", await until(() => !crop() && !doc.querySelector('canvas[data-own="picture"]:not([data-lens])'), 1500));
} else bad.push("there is no frame to move");
return { bad };
