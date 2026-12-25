// The Control Centre, to the pixel: each piece of glass is where its tile is
// (it was measured while the panel still slid in, and stayed 7 px too high),
// every icon is in the middle of its tile both ways, and the round buttons
// below stand evenly.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const near = (what, a, b, by = 0.6) => Math.abs(a - b) <= by || bad.push(`${what}: ${a.toFixed(2)} and ${b.toFixed(2)}`);
const box = (el) => el.getBoundingClientRect();
const midX = (r) => r.left + r.width / 2;
const midY = (r) => r.top + r.height / 2;
for (const again of [false, true]) {
  if (again) {
    // Closed and opened once more, as people do.
    doc.defaultView.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await pause(420);
    bench.emit("popup-open", null);
  }
  await pause(700);
  const tiles = [...doc.querySelectorAll("[data-glass]")];
  const glass = bench.calls.filter(([c]) => c === "glass_items").at(-1)?.[1].items ?? [];
  if (tiles.length < 9 || glass.length !== tiles.length) { bad.push(`${tiles.length} tiles, ${glass.length} pieces of glass`); continue; }
  tiles.forEach((t, i) => {
    const [r, g] = [box(t), glass[i]];
    const name = `${again ? "again, " : ""}${(t.getAttribute("aria-label") ?? t.textContent).slice(0, 22)}`;
    near(`${name}: its glass from the left`, g.x, r.left);
    near(`${name}: its glass from the top`, g.y, r.top);
    near(`${name}: its glass is as wide`, g.w, r.width);
    near(`${name}: its glass is as high`, g.h, r.height);
    const pill = t.querySelector(":scope > button[aria-pressed]");
    const sign = (pill ?? t).querySelector("svg");
    if (pill) {
      const d = box(pill);
      near(`${name}: the round switch in the middle`, midY(d), midY(r));
      near(`${name}: as much room beside it as above`, d.left - r.left, d.top - r.top);
      near(`${name}: its icon in the switch, across`, midX(box(sign)), midX(d));
      near(`${name}: its icon in the switch, down`, midY(box(sign)), midY(d));
      near(`${name}: its words in the middle`, midY(box(pill.nextElementSibling)), midY(r), 1);
      if (r.height - d.height > 0.36 * d.height) bad.push(`${name}: too high for its switch (${r.height} for ${d.height})`);
    } else if (t.tagName === "BUTTON") {
      near(`${name}: its icon across`, midX(box(sign)), midX(r));
      near(`${name}: its icon down`, midY(box(sign)), midY(r));
    } else {
      near(`${name}: as much room below as above`, r.bottom - box(t.lastElementChild).bottom, box(t.firstElementChild).top - r.top, 0.6);
    }
  });
  const round = tiles.filter((t) => t.tagName === "BUTTON").map(box);
  const pills = tiles.filter((t) => t.querySelector(":scope > button[aria-pressed]")).map(box);
  const between = pills[1].left - pills[0].right;
  if (round.length !== 4) bad.push(`${round.length} round buttons`);
  round.slice(1).forEach((r, i) => near(`room between round button ${i + 1} and ${i + 2}`, r.left - round[i].right, between));
  near("the round buttons in the middle of the panel", (round[0].left + round.at(-1).right) / 2, (pills[0].left + pills[1].right) / 2);
}
return { bad };
