// The wide notch: its row of buttons, the lines about what goes on, the four
// faces and the tiles they grow into, the plus, and the faces someone chooses.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const q = (s) => doc.querySelector(s);
const all = (s) => [...doc.querySelectorAll(s)];
const seen = (el) => !!el && el.checkVisibility({ opacityProperty: true });
const by = (label) => all("button").find((b) => (b.getAttribute("aria-label") ?? "").startsWith(label) && seen(b));
const box = (el) => el.getBoundingClientRect();
let mine = { style: "full" };
const set = async (notch, ms = 250) => ((mine = { ...mine, ...notch }), bench.set({ overrides: { notch: mine } }), await pause(ms));
const shape = () => bench.calls.filter(([c]) => c === "notch_shape").at(-1)[1].shape;
const inside = (what) => {
  const s = shape();
  for (const b of all("button")) {
    if (!seen(b) || b.closest("[inert]")) continue;
    const r = box(b);
    if (r.width < 2) continue;
    if (r.left < s.cx - s.w / 2 || r.right > s.cx + s.w / 2 || r.top < 0 || r.bottom > s.h) bad.push(`${what}: "${b.getAttribute("aria-label") || b.textContent}" reaches out`);
  }
};
await pause(600);

// ---- Home
check(`open it is ${(shape().w / shape().h).toFixed(2)} : 1`, shape().w / shape().h > 4);
for (const name of ["Home", "Messages", "New, and all pages", "Notch settings", "Volume"]) check(`no button "${name}"`, by(name));
inside("Home");
const faces = () => all("[data-watch]");
check(`${faces().length} faces`, faces().length === 4);
check("a song plays: a happy face", q('[data-watch="music"] [data-face]')?.dataset.face === "happy");
check("the lines name the timer and the song", /Tea/.test(doc.body.textContent) && /Morning Light/.test(doc.body.textContent));
const small = box(q('[data-watch="timers"]'));
// ---- a face grows into its tile, over the others, and goes back
for (const { dataset } of faces()) {
  const it = () => q(`[data-watch="${dataset.watch}"]`);
  it().querySelector("button").click();
  await pause(480);
  const r = box(it());
  const room = box(q("[data-faces]"));
  check(`${dataset.watch}: grows to all of its room`, Math.abs(r.width - room.width) < 2 && Math.abs(r.height - room.height) < 2);
  check(`${dataset.watch}: the others wait`, faces().filter((f) => f !== it()).every((f) => f.inert && !seen(f)));
  for (const b of it().querySelectorAll("button, span")) {
    const x = box(b);
    if (x.width > 1 && seen(b) && (x.right > r.right + 1 || x.bottom > r.bottom + 1 || x.left < r.left - 1)) check(`${dataset.watch}: "${b.textContent.slice(0, 20)}" is cut`, false);
  }
  inside(dataset.watch);
  it().querySelector("button").click();
  await pause(420);
}
check("small again", Math.abs(box(q('[data-watch="timers"]')).width - small.width) < 1.5 && faces().every(seen));
// Turned round on the way: no jump, it ends where it was sent last.
q('[data-watch="music"] button').click();
await pause(90);
q('[data-watch="music"] button').click();
await pause(480);
check("turned round halfway", faces().every(seen));
// ---- the speaker's bar
by("Volume").click();
await pause(380);
check("the bar of the volume", seen(by("Mute") ?? by("Unmute")));
inside("volume");
by("Volume").click();
await pause(300);
// ---- the plus
by("New, and all pages").click();
await pause(320);
inside("plus");
const tabs = all('[role="tablist"][aria-label="Notch pages"] [role="tab"]');
check(`${tabs.length} pages behind the plus`, tabs.length === 15);
tabs.find((t) => t.getAttribute("aria-label") === "Tools").click();
await pause(500);
check("a page opens, not as wide and deeper", q('[role="tabpanel"]')?.getAttribute("aria-label") === "Tools" && shape().w / shape().h < 3);
check("the four faces are in the row", all("[data-face]").filter(seen).length >= 4);
inside("Tools");
by("Next page").click();
await pause(300);
check("the arrow turns the page", q('[role="tabpanel"]')?.getAttribute("aria-label") === "Desktops");
by("Home").click();
await pause(500);
check("back on Home", faces().length === 4);
// ---- which faces: chosen, and nothing where there is no battery
await set({ full: { faces: ["reminders", "sound", "music", "timers"] } });
check("the faces someone chose", faces().map((f) => f.dataset.watch).join() === "reminders,sound,music,timers");
await set({ full: { faces: ["nonsense"] } });
check("names it does not know", faces().length === 4);
// ---- closed: as wide as set, with all four and the time
bench.emit("dev-notch", "closed");
await pause(700);
const line = q("[data-wide]");
check("closed: four faces", line?.querySelectorAll("[data-face]").length === 4);
const [l, s] = [box(line), shape()];
check(`closed: ${Math.round(l.width)} in ${Math.round(s.w)}`, l.left >= s.cx - s.w / 2 && l.right <= s.cx + s.w / 2 && s.w / s.h > 8);
const failed = bench.calls.filter(([c, a]) => c === "ui_log" && /failed/.test(a?.msg ?? "")).map(([, a]) => a.msg);
check(`failed on the way: ${failed[0]}`, !failed.length);
return { bad: [...new Set(bad)].slice(0, 12) };
