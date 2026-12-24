// Every shape of the notch with every way to arrange its content: the pages can
// all be reached, each has its room, and nothing lies outside the notch.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const by = (label, within = doc) => [...within.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label && b.checkVisibility({ opacityProperty: true }));
const style = new URLSearchParams(location.search).get("cfg").match(/style:(\w+)/)[1];
const set = async (notch, ms) => (bench.set({ overrides: { notch } }), await pause(ms));
const go = async (page, ms = 260) => (bench.emit("dev-notch", `open:${page}`), await pause(ms));
const shape = () => bench.calls.filter(([c]) => c === "notch_shape").at(-1)[1].shape;
let seen = 0;
const outside = () => {
  const s = shape();
  const out = [];
  for (const b of doc.querySelectorAll("button, [role=tabpanel]")) {
    if (!b.checkVisibility({ opacityProperty: true }) || b.closest(".uis-scroll, .uis-scroll-x")) continue;
    const r = b.getBoundingClientRect();
    if (r.width < 2) continue;
    seen++;
    if (r.left < s.cx - s.w / 2 - 1 || r.right > s.cx + s.w / 2 + 1 || r.bottom > s.y + s.h + 1) out.push(`"${(b.getAttribute("aria-label") || b.textContent).slice(0, 24)}" is outside the notch`);
  }
  return out;
};
/** Nothing lies outside once the page is at rest (a busy PC takes longer to
 *  draw it; what is still outside after 3 s stays there). */
const inside = async (what) => {
  let out = outside();
  for (let i = 0; i < 30 && out.length; i++) await pause(100), (out = outside());
  bad.push(...out.map((o) => `${what}: ${o}`));
};
await set({ style, messages: { song: false } }, 400);
const own = {};
for (const arrange of ["own", "top", "side", "below", "board", "list", "tiles"]) {
  await set({ style, layout: arrange }, 200);
  const at = `${style}, ${arrange}`;
  for (const page of ["home", "music", "weather", "setup"]) {
    await go(page);
    await inside(`${at}, ${page}`);
    const panel = doc.querySelector('[role="tabpanel"]')?.getBoundingClientRect();
    if (page !== "home" || panel) check(`${at}, ${page}: ${panel ? `${Math.round(panel.width)} x ${Math.round(panel.height)}` : "no page"}`, panel && panel.width >= 480 && panel.height >= 180);
  }
  if (arrange === "tiles") {
    by("All pages")?.click();
    await pause(260);
    const tiles = [...doc.querySelectorAll("[data-grid] button")];
    check(`${at}: ${tiles.length} tiles`, tiles.length === 17);
    await inside(`${at}, the grid`);
    tiles.find((b) => b.getAttribute("aria-label") === "Tools")?.click();
    await pause(260);
    check(`${at}: a tile does not open its page`, doc.querySelector('[role="tabpanel"]')?.getAttribute("aria-label") === "Tools");
    by("Next page")?.click();
    await pause(260);
    check(`${at}: the arrow does not turn the page`, doc.querySelector('[role="tabpanel"]')?.getAttribute("aria-label") === "Desktops");
  } else if (arrange !== "own" && arrange !== "board") {
    const tabs = doc.querySelectorAll('[role="tablist"][aria-label="Notch pages"] [role="tab"]');
    check(`${at}: ${tabs.length} pages`, tabs.length === 15);
    [...tabs].find((b) => b.getAttribute("aria-label") === "Tools").click();
    await pause(200);
    check(`${at}: the page does not open`, doc.querySelector('[role="tabpanel"]')?.getAttribute("aria-label") === "Tools");
  }
  own[arrange] = [shape().w, shape().h].map(Math.round).join("x");
}
// One this version does not know: as the shape has it.
await set({ style, layout: "gone" }, 200);
await go("music");
check("an unknown layout", `${Math.round(shape().w)}x${Math.round(shape().h)}` === own.own);
return { bad: [...new Set(bad)].slice(0, 12), seen, own };
