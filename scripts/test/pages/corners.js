// Settings > Hot Corners: every action can be picked for every corner and stays,
// also when the module was off (then it comes on) and when one action needs
// another module. `~&off=1`-less: the bench's settings really change.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
[...doc.querySelectorAll("aside nav button")].find((b) => b.textContent.trim() === "Modules").click();
await new Promise((r) => setTimeout(r, 200));
doc.querySelector('nav [data-page="corners"]').click();
await wait(150);
const picks = () => [...doc.querySelectorAll("main select[aria-label$=corner]")].filter((e) => e.offsetParent);
const shown = () => picks().map((e) => e.value).join();
const toggle = () => doc.querySelector('main [role="switch"]');
check(`the four defaults are shown (${shown()})`, shown() === "screensaver,start,sleep,overview");
// The module off: what was picked is still what one sees.
bench.set({ modules: { hotCorners: { enabled: false } } });
await wait(80);
check(`off: still shown (${shown()})`, shown() === "screensaver,start,sleep,overview");
check("off: the page says so", /Off: nothing happens/.test(doc.querySelector("main").textContent));
const set = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, "value").set;
const all = [...picks()[0].options].map((o) => o.value);
check(`twelve actions (${all.length})`, all.length === 12);
for (let i = 0; i < 4; i++)
  for (const a of all) {
    bench.set({ modules: { hotCorners: { enabled: false } } });
    await wait(5);
    set.call(picks()[i], a);
    picks()[i].dispatchEvent(new win.Event("change", { bubbles: true }));
    await wait(25);
    check(`corner ${i + 1}, ${a}: stays (${picks()[i].value})`, picks()[i].value === a);
    const sent = bench.calls.filter(([c]) => c === "set_config").at(-1)[1].patch;
    check(`corner ${i + 1}, ${a}: saved, and hot corners on`, Object.values(sent.overrides.hotCorners)[0] === a && (a === "none") === !sent.modules?.hotCorners?.enabled);
  }
// One that needs a module which is off says so, with a way to turn it on.
bench.set({ overrides: { hotCorners: { tl: "overview", tr: "none", bl: "none", br: "none" } }, modules: { hotCorners: { enabled: true }, windowOverview: { enabled: false } } });
await wait(80);
const on = [...doc.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Turn on" && b.offsetParent);
check("an action whose module is off says what it needs", !!on);
on?.click();
await wait(80);
check("and turns it on", ![...doc.querySelectorAll("main button")].some((b) => b.textContent.trim() === "Turn on" && b.offsetParent));
return { bad };
