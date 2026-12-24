// The idle Home's scenes and the closed clock's styles: each draws something,
// in every notch type; a tap brings the buttons; what has nothing to show
// gives way to the plain time.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const set = async (notch, ms = 120) => {
  bench.set({ overrides: { notch } });
  await pause(ms);
};
const scene = () => doc.querySelector("[data-scene]");
await pause(300);
check("mix starts with a scene", !!scene());
for (const id of ["drift", "orbit", "dots", "waves", "song", "buddy", "sky"]) {
  await set({ home: { scene: id } }, 250);
  check(`${id} is shown`, scene()?.dataset.scene === id);
  const box = scene()?.getBoundingClientRect();
  check(`${id} tells the time`, /\d+:\d\d/.test(scene()?.textContent ?? ""));
  const time = [...(scene()?.querySelectorAll("span") ?? [])].filter((s) => /^\d+:\d\d/.test(s.textContent) && getComputedStyle(s).fontWeight === "600").at(-1)?.getBoundingClientRect();
  check(`${id}: the time is inside`, box && time && time.top >= box.top - 1 && time.bottom <= box.bottom + 1);
}
await set({ home: { scene: "sky" }, weather: { on: false } }, 300);
check("no weather: the time instead of the sky", scene()?.dataset.scene === "drift");
scene().click();
await pause(150);
check("a tap brings the classic Home", !scene() && /\d+:\d\d/.test(doc.body.textContent));
const button = () => doc.querySelector('button[aria-label$="Open the notch"]');
for (const style of ["attached", "floating", "side", "nonsense", "deck", "bead", "mac", "full", "drop", "prism"])
  for (const face of ["text", "big", "analog", "compass", "tape", "ring", "flip", "minimal"]) {
    await set({ style, clock: { face } }, 40);
    const inner = button()?.querySelector(":scope > span:last-child");
    check(`${style}, ${face}: is drawn and names the time`, inner?.childElementCount > 0 && /\d+:\d\d/.test(button().getAttribute("aria-label")));
    if (style === "bead" || !inner) continue;
    const tall = inner.getBoundingClientRect().height / doc.defaultView.devicePixelRatio;
    check(`${style}, ${face}: ${tall.toFixed(0)} px is too tall`, tall < (style === "mac" ? 41 : 40));
  }
const failed = bench.calls.filter(([c, a]) => c === "ui_log" && /failed/.test(a?.msg ?? "")).map(([, a]) => a.msg);
check(`failed on the way: ${failed[0]}`, !failed.length);
return { bad };
