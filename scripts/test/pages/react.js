// Clicks on the notch: every one opens or closes it at once, whatever the eyes
// do; many fast ones make them dizzy, and that passes.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const w = doc.defaultView;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const until = async (f, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(20)) if (f()) return true;
  return false;
};
const set = (face) => w.uisDemo.set({ overrides: { notch: { idle: "always", activity: "off", messages: { song: false }, face: { on: true, kind: "normal", ...face } } } });
const dizzy = () => !!doc.querySelector("[data-dizzy]");
const press = (el) => {
  const r = el.getBoundingClientRect();
  const at = { bubbles: true, clientX: r.x + r.width * 0.8, clientY: r.y + r.height / 2 };
  el.dispatchEvent(new w.PointerEvent("pointerdown", at));
  el.dispatchEvent(new w.PointerEvent("pointerup", at));
  el.click();
};
const opener = () => doc.querySelector('button[aria-label$="Open the notch"]');
const isOpen = () => !!doc.querySelector('[role="tablist"]') && +w.getComputedStyle(opener().parentElement).opacity < 0.5;
const close = () => doc.querySelector("[data-ink]").dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
set({ playful: true });
await pause(500);
for (let i = 0; i < 3; i++) {
  press(opener());
  check(`click ${i}: it does not open`, await until(isOpen, 1500));
  close();
  check(`${i}: it does not close`, await until(() => !isOpen(), 1500));
  await pause(700);
}
check("dizzy without a reason", !dizzy());
for (const kind of ["normal", "halo", "orb", "wide", "cat"]) {
  set({ playful: true, kind });
  await pause(150);
  const area = doc.querySelector("[data-ink]");
  for (let i = 0; i < 7; i++) press(area), await pause(40);
  check(`${kind}: not dizzy after seven fast clicks`, await until(dizzy, 300));
  check(`${kind}: an eye is missing`, !!doc.querySelector(`[data-eyes="${kind}"], [data-mood]`));
  press(opener());
  check(`${kind}: dizzy, and the click does not open it`, await until(isOpen, 1500));
  close();
  await until(() => !isOpen(), 1500);
  check(`${kind}: dizzy for ever`, await until(() => !dizzy(), 4200));
}
set({ playful: false, kind: "normal" });
await pause(150);
for (let i = 0; i < 9; i++) press(doc.querySelector("[data-ink]")), await pause(30);
check("Off: dizzy all the same", !dizzy());
return { bad };
