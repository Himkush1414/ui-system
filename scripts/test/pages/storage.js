// Settings > General, memory and storage, with made-up numbers: every part has
// a row, the rows add up to the total, and Clear caches says what it freed.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const asked = () => bench.calls.filter(([c]) => c === "footprint").length;
await pause(300);
check("not measured on other pages", asked() === 0);
[...doc.querySelectorAll("nav button, aside button")].find((b) => b.textContent.trim() === "General").click();
await pause(500);
const cells = (part) => [...doc.querySelector(`[data-part="${part}"]`).querySelectorAll('[role="cell"]')].slice(1).map((c) => c.textContent);
const num = (s) => (/^[\d.]+ MB$/.test(s) ? parseFloat(s) : 0);
const parts = [...doc.querySelectorAll("[data-part]")].map((r) => r.dataset.part);
for (const p of ["Notch", "Dock", "Voice assistant", "Shared by all", "total"]) check(`a row for ${p}`, parts.includes(p));
for (const i of [0, 1]) {
  const sum = parts.filter((p) => p !== "total").reduce((a, p) => a + num(cells(p)[i]), 0);
  check(`column ${i} adds up (${sum} of ${cells("total")[i]})`, Math.abs(sum - num(cells("total")[i])) <= 2);
}
const button = () => [...doc.querySelectorAll("button")].find((b) => /^Clear /.test(b.textContent));
check(`says how much (${button()?.textContent})`, button()?.textContent === "Clear 62 MB");
button().click();
await pause(300);
check("cleared, and says so", bench.calls.some(([c]) => c === "caches_clear") && /61 MB freed/.test(doc.querySelector("main").textContent));
check("measured again", /^Clear 1\.0 MB/.test(button().textContent));
[...doc.querySelectorAll("nav button, aside button")].find((b) => b.textContent.trim() === "Home").click();
await pause(200);
const n = asked();
await pause(5600);
check("rests once the page is gone", asked() === n);
return { bad };
