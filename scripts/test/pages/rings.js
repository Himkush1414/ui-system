// The battery rings: none without a battery or a device, they come and leave
// where they belong, and the room closes again. Invented devices only.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const rings = () => [...doc.querySelectorAll("[data-ring]")];
const mine = () => rings().filter((r) => r.dataset.ring !== "pc");
const say = (l) => bench.emit("wireless-changed", l);
const ears = { id: "w1", name: "Demo Headphones", kind: "headphones", percent: 74 }, mouse = { id: "w2", name: "Demo Mouse", kind: "mouse", percent: 15 }, box = { id: "w3", name: "Demo Speaker", kind: "speaker", percent: null };
await pause(900);
const wide = () => doc.documentElement.scrollWidth;
const first = mine().length;
check(`${first} rings before anything is connected`, first === 0);
const was = wide();
say([ears]);
await pause(1100);
check(`${mine().length} rings for one device`, mine().length >= 1);
const r = mine()[0]?.getBoundingClientRect();
check(`the ring is ${r && Math.round(r.width)} x ${r && Math.round(r.height)}`, r && r.width > 10 && Math.abs(r.width - r.height) < 1);
check(`it says "${mine()[0]?.getAttribute("aria-label")}"`, mine()[0]?.getAttribute("aria-label") === "Demo Headphones, 74 %");
const arc = mine()[0]?.querySelectorAll("circle")[1];
check(`the arc is ${arc?.getAttribute("stroke-dasharray")}`, Math.abs(parseFloat(arc?.getAttribute("stroke-dasharray") ?? "0") / (2 * Math.PI * 17) - 0.74) < 0.01);
say([ears, mouse, box]);
await pause(1100);
check(`${mine().length} rings for three devices`, mine().length >= 3);
const at = mine().slice(0, 3).map((e) => e.getBoundingClientRect());
check("two rings are over each other", at.every((a, i) => at.every((b, j) => i === j || a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5)));
check("one without a charge shows an arc", !mine().find((e) => e.dataset.ring === "w3")?.querySelectorAll("circle")[1]);
// One leaves: it is still there for a moment, then its room closes.
say([ears, box]);
await pause(120);
check("it is gone at once", !!doc.querySelector('[data-ring="w2"][data-gone]'));
await pause(900);
check("it stays", !doc.querySelector('[data-ring="w2"]'));
say([]);
await pause(1100);
check(`${mine().length} rings after all have left`, mine().length === 0);
check(`the page is ${wide()} wide, before ${was}`, wide() === was);
return { bad };
