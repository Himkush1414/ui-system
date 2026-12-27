// Settings, Top Bar: its switch, whatever made the bar go away.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
await pause(700);
[...doc.querySelectorAll("nav button, [role=tab], aside button")].find((b) => b.textContent.trim() === "Top Bar")?.click();
await pause(500);
const sw = () => doc.querySelector('[role=switch][aria-label="Use the top bar"]');
const is = () => sw()?.getAttribute("aria-checked");
const preview = () => /Off/.test(doc.querySelector("[data-preview=topbar]")?.textContent ?? "");
const press = async () => (sw()?.click(), await pause(400));
check("no switch", !!sw());
check(`at first: ${is()}`, is() === "true" && !preview());
await press();
check(`switched off: ${is()}`, is() === "false" && preview());
await press();
check(`and on again: ${is()}`, is() === "true" && !preview());
// Off in the way it was before: the layout said so, and the module was on.
bench.set({ overrides: { topbar: { mode: "hidden" } } });
await pause(300);
check("the old Off is not shown as off", is() === "false");
await press();
check(`the old Off does not go: ${is()}`, is() === "true" && !preview());
// Both at once.
bench.set({ overrides: { topbar: { mode: "hidden" } }, modules: { topBar: { enabled: false } } });
await pause(300);
await press();
check(`both: ${is()}`, is() === "true" && !preview());
// It waits for a yes since the start.
bench.set({ held: { taskbar: false, bar: true } });
await pause(300);
check("waiting is shown as on", is() === "false");
await press();
check("waiting: On does not bring it back", is() === "true" && bench.calls.some(([c]) => c === "held_release"));
// The other two of this page that are modules of their own.
bench.set({ held: { taskbar: false, bar: false } });
[...doc.querySelectorAll("button")].find((b) => /^Advanced/.test(b.textContent.trim()) && b.getAttribute("aria-expanded") !== "true")?.click();
await pause(400);
for (const [name, id] of [["Notification Center from the right edge", "rightPanel"], ["Grab the desktop to switch desktops", "grabDesktops"]]) {
  bench.set({ modules: { [id]: { enabled: false } } });
  await pause(250);
  const one = () => doc.querySelector(`[role=switch][aria-label="${name}"]`);
  const on = () => one()?.getAttribute("aria-checked");
  check(`${name}: not shown as off (${on()})`, on() === "false");
  one()?.click();
  await pause(300);
  check(`${name}: does not go on`, on() === "true");
  one()?.click();
  await pause(300);
  check(`${name}: does not go off`, on() === "false");
}
return { bad };
