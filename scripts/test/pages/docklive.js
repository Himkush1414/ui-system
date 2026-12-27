// The small dock in Settings follows the sliders as the real one does (both are
// drawn from lib/dock.ts): longer, thicker, at each edge, all of it inside.
const win = doc.defaultView;
const bench = win.uisDemo;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
const check = (name, ok) => ok || bad.push(name);
await pause(700);
[...doc.querySelectorAll("nav button, aside button")].find((b) => /^Dock/.test((b.textContent || b.getAttribute("aria-label") || b.title).trim()))?.click();
await pause(500);
const set = async (o) => (bench.set({ overrides: { dock: o } }), await pause(260));
const box = () => doc.querySelector("[data-live]");
check("no picture of the dock on its page", !!box());
if (!box()) return { bad };
const now = () => {
  const said = JSON.parse(box().dataset.live);
  const rect = (e) => e.getBoundingClientRect();
  return { ...said, glass: rect(box().querySelector("[data-live-glass]")), items: [...box().querySelectorAll("[data-live-item]")].map(rect), widgets: [...box().querySelectorAll("[data-live-widget]")].map(rect), all: rect(box()) };
};
for (const style of ["glass", "pro", "window"])
  for (const position of ["bottom", "left", "right"]) {
    const flat = position === "bottom";
    const where = `${style} ${position}`;
    await set({ style, position, iconSizeVh: 5, gap: 0.1, padding: 0.2 });
    const a = now();
    const inside = (n) => [...n.items, ...n.widgets].every((r) => r.left >= n.glass.left - 1 && r.right <= n.glass.right + 1 && r.top >= n.glass.top - 1 && r.bottom <= n.glass.bottom + 1);
    check(`${where}: something is outside of it`, inside(a) && a.items.length > 3);
    check(`${where}: not in the middle of the edge`, flat ? Math.abs(a.glass.left - a.all.left - (a.all.right - a.glass.right)) < 2 && a.glass.left >= a.all.left : Math.abs(a.glass.top - a.all.top - (a.all.bottom - a.glass.bottom)) < 2);
    check(`${where}: no widgets`, style === "glass" ? !a.widgets.length : a.widgets.length > 4);
    check(`${where}: not at its edge`, flat ? a.all.bottom - a.glass.bottom < 12 : position === "left" ? a.glass.left - a.all.left < 12 : a.all.right - a.glass.right < 12);
    check(`${where}: not as long as it says`, Math.abs((flat ? a.glass.width : a.glass.height) - a.long * a.k) < 1.5);
    await set({ gap: 0.5 });
    const b = now();
    check(`${where}: more space does not make it longer`, inside(b) && (b.long > a.long || b.size < a.size));
    await set({ gap: 0.1, padding: 0.5 });
    check(`${where}: padding does not make it thicker`, inside(now()) && now().thick > a.thick);
  }
await set({ style: "glass", position: "bottom", iconSizeVh: 3.5, gap: 0.05 });
const small = now();
await set({ iconSizeVh: 8 });
check("a larger size does not show", now().items[0].width > small.items[0].width * 1.5 && now().thick > small.thick * 1.5);
return { bad };
