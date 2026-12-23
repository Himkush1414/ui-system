// The closed notch while nobody touches it: the time or the date steps aside
// and comes back, at once when the cursor is there; the notch keeps its size
// and is never empty. Then every design, and hands only when they have
// something to do. Long waits are cut short here.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const w = doc.defaultView;
const bench = w.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const later = w.setTimeout.bind(w);
w.setTimeout = (f, ms, ...a) => later(f, ms > 10_500 ? 150 : ms, ...a);
const dice = w.Math.random;
const set = async (notch, ms = 200) => {
  bench.set({ overrides: { notch } });
  await pause(ms);
};
const row = () => doc.querySelector("[data-mark]")?.parentElement?.closest("button")?.querySelector("span.relative.flex.h-full");
const scene = () => row()?.dataset.scene ?? "";
const marks = () => Object.fromEntries([...doc.querySelectorAll("[data-mark]")].map((m) => [m.dataset.mark, { seen: +w.getComputedStyle(m).opacity > 0.5, box: m.getBoundingClientRect() }]));
const until = async (f, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(20)) if (f()) return true;
  return false;
};
const base = { messages: { song: false }, clock: { date: "short" }, face: { on: true, kind: "fox", back: "none", follow: false }, activity: "off" };
await set({ ...base, style: "attached" }, 500);
await pause(500);
check("Off: nothing happens", !scene());
const wide = row().offsetWidth;
// One after the other, whichever comes.
w.Math.random = () => 0.31 + 0.68 * dice();
await set({ activity: "lively" }, 0);
const seen = new Set();
for (let i = 0; i < 9 && seen.size < 4; i++) {
  if (!(await until(scene, 2500))) {
    bad.push("no scene came");
    break;
  }
  const s = scene();
  seen.add(s);
  await pause(720);
  const m = marks();
  if (scene() === s) {
    if (s === "time" || s === "date") check(`${s}: it is still there`, !m[s].seen);
    else {
      check(`${s}: the date is still there`, !m.date.seen);
      check(`${s}: the time is not at that side`, s === "left" ? m.time.box.x < m.eyes.box.x : m.time.box.x > m.eyes.box.x);
      check(`${s}: the time is not small`, m.time.box.width < 0.8 * [...doc.querySelectorAll('[data-mark="time"]')][0].offsetWidth);
    }
    check(`${s}: empty`, Object.values(m).filter((x) => x.seen).length >= 2 || (m.eyes.seen && s !== "time") || m.eyes.seen);
    check(`${s}: the notch changed its size`, Math.abs(row().offsetWidth - wide) <= 1);
  }
  await until(() => !scene(), 3500);
}
check(`only ${[...seen].join(", ")}`, seen.size >= 3);
// The cursor comes: everything is back at once.
await until(scene, 2500);
doc.querySelector('button[aria-label$="Open the notch"]').dispatchEvent(new w.PointerEvent("pointermove", { bubbles: true }));
check("the cursor does not bring it back at once", await until(() => !scene(), 120));
await pause(260);
check("not everything is back", Object.values(marks()).every((m) => m.seen));
// Only a time: it never goes.
await set({ activity: "off" }, 300);
await set({ face: { on: false }, clock: { date: "none" }, activity: "lively" }, 100);
await pause(900);
check("the time went although it is alone", !scene() && marks().time?.seen);
// Nobody is there: it rests.
bench.idle = true;
await set({ face: { on: true, kind: "panda" }, clock: { date: "short" } }, 100);
await pause(900);
check("it goes on although nobody is there", !scene());
bench.idle = false;
await set({ activity: "off" }, 100);
// At rest there are no hands, in any design.
w.setTimeout = later;
w.Math.random = () => 0.99;
await pause(3600); // What was still going on ends.
for (const kind of ["wide", "robot", "cat", "smiley", "glasses", "ghost", "pixel", "ninja", "dragon", "visor", "astro", "alien", "fox", "panda"]) {
  await set({ face: { kind } }, 60);
  check(`${kind} is not there`, !!doc.querySelector(`[data-eyes="${kind}"]`));
  check(`${kind}: hands at rest`, [...doc.querySelectorAll("[data-hand-at]")].every((h) => h.dataset.handAt === ""));
}
// Someone who had the owl has the normal eyes.
await set({ face: { kind: "owl" } }, 120);
check("the owl is not Normal", !doc.querySelector('[data-eyes]:not([data-eyes="normal"])') && !!doc.querySelector("[data-mood]"));
w.Math.random = dice;
return { bad };
