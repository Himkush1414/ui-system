// Runs inside the demo notch: nothing here can reach Windows (lib/demo.ts
// answers every call). The power menu and its five seconds.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const button = (label) => [...doc.querySelectorAll("button")].find((b) => b.textContent.trim() === label && !b.closest("[inert]"));
const asked = () => doc.querySelector('[role="alertdialog"]');
const done = () => bench.calls.filter(([c]) => c === "sys_action").map(([, a]) => a.name);
const menu = async () => {
  if (!button("Shut down")) button("Power")?.click();
  await pause(260);
};
const begin = async (label) => {
  await menu();
  button(label)?.click();
  await pause(150);
};
// The cursor rests on the notch.
const rest = () => doc.defaultView.dispatchEvent(new PointerEvent("pointermove", { clientX: doc.defaultView.innerWidth / 2, clientY: 120, bubbles: true }));
rest();
const open = async () => {
  doc.querySelector('button[aria-label$="Open the notch"]')?.click();
  await pause(300);
  doc.querySelector('button[role="tab"][aria-label="Controls"]')?.click();
  await pause(250);
};
await open();
bench.calls.length = 0;
await menu();
check("all five are there", ["Shut down", "Restart", "Sleep", "Lock", "Sign out"].every(button));
check("nothing happens by opening the menu", done().length === 0);
for (const label of ["Shut down", "Restart", "Sleep", "Lock", "Sign out"]) {
  await begin(label);
  check(`${label}: asks first`, asked() && /5/.test(asked().textContent) && done().length === 0);
  check(`${label}: Cancel has the focus`, doc.activeElement?.textContent.trim() === "Cancel");
  check(`${label}: the rest cannot be reached`, !button("Power"));
  button("Cancel")?.click();
  await pause(60);
  check(`${label}: Cancel calls it off`, !asked());
}
await begin("Restart");
doc.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await pause(60);
check("Esc calls it off and the notch stays", !asked() && !!doc.querySelector('[role="tablist"]'));
// A game or a film fills the screen: the notch goes, and the countdown with it.
await begin("Shut down");
await pause(1000);
bench.emit("fullscreen", true);
await pause(5200);
check("a notch that goes away calls it off", !asked() && done().length === 0);
bench.emit("fullscreen", false);
await open();
await begin("Sleep");
button("Sleep now")?.click();
await pause(400);
check("'now' does it at once, once", done().join() === "sleep");
await open();
bench.calls.length = 0;
await begin("Shut down");
await pause(4500);
check("still nothing just before the end", done().length === 0 && !!asked());
await pause(1000);
check("after five seconds exactly once", done().join() === "shutdown");
await pause(1200);
check("and not again", done().length === 1);
return { bad };
