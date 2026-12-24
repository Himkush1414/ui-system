// Any type of notch: "hello" at the start, and shrinking to the eyes when nobody
// uses it. One scene for each type. Long waits are cut short here.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const style = new URLSearchParams(location.search).get("cfg").match(/style:(\w+)/)[1];
const later = win.setTimeout.bind(win);
win.setTimeout = (f, ms, ...a) => later(f, ms >= 30_000 ? 200 : ms, ...a);
const set = async (notch, ms = 250) => (bench.set({ overrides: { notch } }), await pause(ms));
const shape = () => bench.calls.filter(([c]) => c === "notch_shape").at(-1)[1].shape;
const until = async (f, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(20)) if (f()) return true;
  return false;
};
const seen = (el) => {
  if (!el?.checkVisibility()) return false;
  let o = 1;
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= +win.getComputedStyle(e).opacity;
  return o > 0.5;
};
const base = { style, idle: "always", activity: "off", messages: { song: false }, face: { on: false, kind: "normal" } };
await set(base, 500);
const at = shape();

// ---- hello
win.dispatchEvent(new win.Event("uis-hello"));
check(`${style}: the word never comes`, await until(() => seen(doc.querySelector('svg[aria-label="hello"]')), 3000));
// The word is there at once, the glass grows to it.
let before = 0;
await until(() => { const h = shape().h, rests = h === before; before = h; return rests && h > at.h * 1.2; }, 1200);
const word = shape();
check(`${style}: no room for the word: ${word.w} x ${word.h}`, word.h > at.h * 1.2 && Math.abs(word.w / word.h - 3) < 0.1);
const back = doc.querySelector('[data-part="closed"]').getBoundingClientRect(), room = doc.querySelector('svg[aria-label="hello"]').parentElement.getBoundingClientRect();
check(`${style}: the background ends inside the greeting`, back.left <= room.left + 0.5 && back.right >= room.right - 0.5 && back.bottom >= room.bottom - 0.5);
const line = doc.querySelector('svg[aria-label="hello"]').getBoundingClientRect();
check(`${style}: the word is cut`, line.left >= word.cx - word.w / 2 && line.right <= word.cx + word.w / 2 && line.top >= word.y && line.bottom <= word.y + word.h);
check(`${style}: it does not end`, await until(() => Math.abs(shape().h - at.h) < 0.5, 4000));

// ---- shrinking
await pause(500);
check(`${style}: it shrinks though it is off`, Math.abs(shape().h - at.h) < 0.5);
await set({ ...base, shrink: { on: true, after: 60 } }, 0);
check(`${style}: it does not shrink`, await until(() => shape().h < at.h * 0.85, 2500));
await pause(350);
const small = shape();
const tiny = [...doc.querySelectorAll('button[aria-label="Open the notch"]')].find(seen);
const eyes = tiny?.querySelector("svg")?.getBoundingClientRect();
check(`${style}: its eyes are not there`, eyes?.width > 6);
check(`${style}: its eyes are cut`, eyes && eyes.left >= small.cx - small.w / 2 && eyes.right <= small.cx + small.w / 2 && eyes.top >= small.y - 1 && eyes.bottom <= small.y + small.h + 1);
// The cursor: everything is back at once. Counted in pictures drawn, so that a
// busy PC does not decide it (12 are 200 ms; notch-live.ps1 -Rest has the time).
let drawn = 0;
const count = () => (drawn++, win.requestAnimationFrame(count));
win.requestAnimationFrame(count);
tiny?.dispatchEvent(new win.PointerEvent("pointermove", { bubbles: true, clientX: small.cx, clientY: small.y + 6 }));
const back2 = await until(() => Math.abs(shape().h - at.h) < 0.5, 4000);
const took = drawn;
check(`${style}: the cursor does not bring it back at once (${back2 ? `${took} pictures` : "never"})`, back2 && took <= 12);
win.setTimeout = later;
await set({ ...base, shrink: { on: false, after: 60 } }, 100);
return { bad, took };
