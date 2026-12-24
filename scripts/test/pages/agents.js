// The Agents page: what it counts, moving between projects by click, drag and
// wheel, the same project kept when the order changes, and silence while off.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const asked = () => bench.calls.filter(([c]) => c === "agents_look").length;
const button = (label) => [...doc.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label);
await pause(900);
const text = () => doc.querySelector("[role=tabpanel]")?.textContent ?? "";
if (text().includes("Agents is off")) {
  await pause(400);
  check(`asked ${asked()} times while off`, asked() === 0);
  return { bad };
}
const card = () => doc.querySelector("[data-card]");
const name = () => card()?.querySelector("span.font-semibold")?.textContent;
check("the page is not there", !!card());
if (!card()) return { bad };
check("the count", text().includes("3 projects") && text().includes("2 active, 1 idle"));
check(`first: ${name()}`, name() === "Garden planner");
button("Next project").click();
await pause(380);
check(`next: ${name()}`, name() === "Recipe box");
const box = card().getBoundingClientRect();
const point = (type, x) => card().dispatchEvent(new win.PointerEvent(type, { bubbles: true, clientX: box.left + x, clientY: box.top + 20, pointerId: 1 }));
point("pointerdown", 160); point("pointerup", 60);
await pause(380);
check(`after a drag to the left: ${name()}`, name() === "Kite shop");
card().dispatchEvent(new win.WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -60 }));
await pause(380);
check(`after the wheel: ${name()}`, name() === "Recipe box");
check("the wheel turned the notch's page", !!card());
// The other two change places: the one on show stays.
bench.agents = { running: true, projects: [{ name: "Kite shop", ago: 1, place: "" }, { name: "Recipe box", ago: 300, place: "Ubuntu" }] };
await pause(5300);
check(`after a new look: ${name()}`, name() === "Recipe box");
check("the count after a new look", text().includes("2 projects") && text().includes("1 active, 1 idle"));
const v = doc.querySelector("[role=tabpanel]").getBoundingClientRect();
check("something is outside the page", [...doc.querySelectorAll("[role=tabpanel] button, [role=tabpanel] p")].every((e) => { const r = e.getBoundingClientRect(); return r.right <= v.right + 1 && r.bottom <= v.bottom + 1; }));
return { bad };
