// Settings, Dock: one dock per row, all nine, each with its picture, and a click
// takes it. Also in a narrow window: nothing is cut or pushed out.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
await pause(700);
[...doc.querySelectorAll("nav button, [role=tab], aside button")].find((b) => [b.textContent.trim(), b.getAttribute("aria-label"), b.title].includes("Dock"))?.click();
await pause(600);
const rows = () => [...doc.querySelectorAll("[data-dock]")];
check(`${rows().length} docks`, rows().length === 9);
for (const r of rows()) {
  const [b, img] = [r.getBoundingClientRect(), r.querySelector("img")];
  const p = img.getBoundingClientRect();
  check(`${r.dataset.dock}: no picture`, img.complete && img.naturalWidth === 760 && p.width > 150);
  check(`${r.dataset.dock}: its picture is pulled out of shape (${(p.width / p.height).toFixed(2)})`, Math.abs(p.width / p.height - 760 / 97) < 0.2);
  check(`${r.dataset.dock}: something is outside its row`, [...r.children].every((c) => { const q = c.getBoundingClientRect(); return q.left >= b.left - 0.5 && q.right <= b.right + 0.5 && q.top >= b.top - 0.5 && q.bottom <= b.bottom + 0.5; }));
}
const tops = rows().map((r) => r.getBoundingClientRect().top);
check("not one below the other", tops.every((y, i) => !i || y > tops[i - 1] + 30));
for (const id of ["pro", "bare", "glass"]) {
  doc.querySelector(`[data-dock=${id}]`).click();
  await pause(250);
  check(`${id} was not taken`, bench.calls.findLast(([c]) => c === "set_config")?.[1].patch.overrides?.dock?.style === id);
  check(`${id} is not marked`, rows().filter((r) => r.getAttribute("aria-checked") === "true").map((r) => r.dataset.dock).join() === id);
}
rows()[0].scrollIntoView({ block: "center" });
return { bad };
