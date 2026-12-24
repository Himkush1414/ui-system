// Settings: seven places at most in the sidebar, their pages as tabs, search
// that goes to the very page, and "Reset this page" with an exact Undo.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const side = () => [...doc.querySelectorAll("aside nav button")];
const go = async (label) => (side().find((b) => b.textContent.trim() === label).click(), await pause(200));
const tab = async (id) => (doc.querySelector(`nav [data-page="${id}"]`).click(), await pause(200));
const title = () => doc.querySelector("main h1")?.textContent;
const button = (text) => [...doc.querySelectorAll("main button")].find((b) => b.textContent.trim() === text && b.checkVisibility());
await pause(400);
check(`places: ${side().map((b) => b.textContent.trim()).join(", ")}`, side().map((b) => b.textContent.trim()).join() === "Home,Notch,Dock,Top Bar,Modules,General");
const titles = [];
for (const b of side().map((x) => x.textContent.trim())) {
  await go(b);
  const tabs = [...doc.querySelectorAll("nav [data-page]")].map((x) => x.dataset.page);
  check(`one tab alone on ${b}`, tabs.length !== 1);
  for (const id of tabs.length ? tabs : [null]) {
    if (id) await tab(id);
    if (b !== "Home") titles.push(title() ?? id);
    check(`${b}/${id}: one place and one tab are chosen`, side().filter((x) => x.getAttribute("aria-current")).length === 1 && doc.querySelectorAll('nav [data-page][aria-current="page"]').length === (id ? 1 : 0));
    check(`${b}/${id}: the page starts at its top`, doc.querySelector("main .uis-scroll").scrollTop === 0);
  }
}
check(`every page once: ${titles.join(", ")}`, new Set(titles).size === 12);

// The search goes to the page of a place, not to its first.
const find = async (text) => {
  const f = doc.querySelector('input[aria-label="Search settings"]');
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value").set.call(f, text);
  f.dispatchEvent(new Event("input", { bubbles: true }));
  await pause(200);
};
await find("accent colour");
doc.querySelector('[aria-label="Search results"] button').click();
await pause(400);
check(`search opens ${title()}`, title() === "Appearance" && doc.querySelector('nav [data-page="appearance"]').getAttribute("aria-current") === "page");

// Reset: off while nothing changed, asks once, keeps the folder, Undo is exact.
await go("Dock");
const over = () => win.JSON.stringify(bench.calls.filter(([c]) => c === "set_config").map(([, a]) => a.patch.overrides));
bench.set({ overrides: { dock: { gap: 0.55, style: "shelf", window: { folder: [{ key: "notes", name: "Notes", target: "demo:notes", icon: "demo:notes" }] } } } });
await pause(250);
const shelf = () => doc.querySelector('[role="radio"][data-row="Shelf"]').getAttribute("aria-checked") === "true";
check("nothing to reset though it was changed", !button("Reset this page\u2026").disabled && shelf());
button("Reset this page\u2026").click();
await pause(100);
check("it does not ask", !!button("Reset") && !!button("Keep mine") && shelf());
button("Reset").click();
await pause(300);
check("not as designed", !shelf() && /"style":null/.test(over()) && !/"folder":null/.test(over()));
check("no Undo", !!button("Undo"));
button("Undo").click();
await pause(300);
check("Undo is not exact", shelf());
return { bad };
