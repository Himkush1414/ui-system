// The dock in every type, and the ways its icons arrive: the glass is where the
// icons are, marks and mirror are right, and each arrival is really seen, at
// the start, when it is picked, and when an app opens.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
// Its window is only as high as the dock needs: another height for another style.
const { width: W } = doc.querySelector(".fixed.inset-0").getBoundingClientRect();
let H = 0;
const last = (cmd) => bench.calls.filter(([c]) => c === cmd).at(-1)?.[1];
const set = async (o, ms = 60) => (bench.set({ overrides: { dock: o } }), await pause(ms));
// The apps' own icons; pictures in the widgets (a song's cover) are dockwindow.js's.
const pics = () => [...doc.querySelectorAll("img")].filter((i) => i.width > 20 && !i.closest("[role=group][aria-label*=widgets]")).map((i) => i.getBoundingClientRect());
const arriving = () => doc.getAnimations().filter((a) => /^uis-dock-/.test(a.animationName));
await pause(900);
for (const style of ["glass", "shelf", "attached", "bar", "tiles", "line", "bare", "window"]) {
  await set({ style }, 260);
  H = doc.querySelector(".fixed.inset-0").getBoundingClientRect().height;
  const [x, y, w, h] = last("glass_place").rect;
  const icons = pics();
  const [left, right] = [Math.min(...icons.map((r) => r.left)), Math.max(...icons.map((r) => r.right))];
  const foot = Math.max(...icons.map((r) => r.bottom));
  check(`${style}: no icons (${icons.length}, ${Math.round(left)} to ${Math.round(right)} of ${W}, foot ${Math.round(foot)} of ${H})`, icons.length > 4 && left > 0 && right < W && foot <= H);
  if (style === "bare" || style === "tiles") check(`${style}: has glass`, h === 0);
  else check(`${style}: icons beside the glass (${[x, w, left, right].map(Math.round)})`, x <= left + 1 && x + w >= right - 1);
  if (style === "bar") check(`bar: not the whole width ${[x, y, w, h, W, H]}`, x <= 0 && x + w >= W && y + h >= H - 1);
  if (style === "line") check("line: it is not under the icons", h < 6 && y >= foot);
  if (style === "shelf") check(`shelf: the icons do not stand on it (${Math.round(y)}, ${Math.round(foot)}, ${Math.round(y + h)})`, y < foot && y + h > foot + 8);
  check(`${style}: mirror`, !!doc.querySelector("[style*='box-reflect']") === (style === "shelf"));
  // A pass of the pointer and away: at rest again exactly where it was.
  const over = icons[Math.floor(icons.length / 2)];
  const mid = [over.left + over.width / 2, over.top + over.height / 2];
  win.dispatchEvent(new PointerEvent("pointermove", { clientX: mid[0], clientY: mid[1], bubbles: true }));
  await pause(260);
  check(`${style}: does not grow under the pointer`, Math.max(...pics().map((r) => r.width)) > icons[0].width * 1.15);
  doc.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
  win.dispatchEvent(new PointerEvent("pointermove", { clientX: mid[0], clientY: 5, bubbles: true }));
  await pause(420);
  const [x2, , w2] = last("glass_place").rect;
  check(`${style}: the glass is elsewhere afterwards (${[x, x2, w, w2, icons[0].left, pics()[0].left, icons.length, pics().length].map((v) => Math.round(v * 10) / 10)})`, Math.abs(x2 - x) < 1 && Math.abs(w2 - w) < 1 && Math.abs(pics()[0].left - icons[0].left) < 1);
}
await set({ style: "glass" }, 200);
for (const appear of ["rise", "drop", "pop", "fade"]) {
  await set({ icons: { appear } }, 120);
  const now = arriving();
  check(`${appear}: not seen when picked (${now.length})`, now.length > 4 && now.every((a) => a.animationName === `uis-dock-${appear}`));
  const late = now.map((a) => a.effect.getTiming().delay);
  check(`${appear}: all at the same time`, new Set(late).size > 4);
  await pause(1500);
  check(`${appear}: still going on`, arriving().length === 0);
  check(`${appear}: an icon stayed away`, pics().every((r) => r.width > 20) && ![...doc.querySelectorAll("img")].some((i) => +win.getComputedStyle(i.closest("span.block") ?? i).opacity < 1));
}
// An app that opens later arrives alone.
const more = { key: "demo:new", name: "New", exe: null, aumid: null, windows: [{ hwnd: 991, title: "New", minimized: false, onCurrentDesktop: true }] };
bench.emit("apps-changed", [more]);
await pause(90);
check(`a new app: ${arriving().length} arrive`, arriving().length <= 1);
await pause(2300);
check("a new app without a picture never shows", ![...doc.querySelectorAll("span.block")].some((s) => win.getComputedStyle(s).opacity === "0"));
await set({ icons: { appear: "none" } }, 200);
check("At once: something moves", arriving().length === 0);
return { bad };
