// The dock, the search launcher and the window overview, to the pixel, at every
// scaling: what must stand on one line does, icons are as large as their
// neighbours and lie on whole pixels, corners follow each other, shadows end
// inside the window, and names are whole and in the middle.
const win = doc.defaultView;
const q = new URLSearchParams(location.search);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
const near = (what, a, b, by = 0.6) => Math.abs(a - b) <= by || bad.push(`${what}: ${a.toFixed(2)} and ${b.toFixed(2)}`);
const box = (el) => el.getBoundingClientRect();
const mid = (r) => r.left + r.width / 2;
const words = (el) => {
  const r = doc.createRange();
  r.selectNodeContents(el);
  return box(r);
};
await pause(900);
const view = q.get("view");
if (view === "launcher") {
  const field = doc.querySelector("input");
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value").set.call(field, "s");
  field.dispatchEvent(new win.Event("input", { bubbles: true }));
  await pause(700);
  const card = doc.querySelector("[role=dialog]");
  const rows = [...doc.querySelectorAll("[role=option]")];
  if (rows.length < 4) bad.push(`only ${rows.length} results`);
  const sign = box(card.querySelector("svg"));
  for (const r of rows.slice(0, 8)) {
    const pic = box(r.firstElementChild);
    near("the search sign over the icons", mid(sign), mid(pic));
    near("what is typed over the names", box(field).left, words(r.querySelector("span.truncate")).left, 1);
    near("an icon in the middle of its row", pic.top + pic.height / 2, box(r).top + box(r).height / 2);
  }
  const head = [...card.querySelectorAll("div")].find((d) => /^Apps$/i.test(d.textContent));
  near("a heading over the icons", words(head).left, box(rows[0].firstElementChild).left, 1);
  // Round inside round: the outer corner less the room between them.
  // A soft corner begins 1.2 radii out (lib/shape.ts).
  const radius = (el) => parseFloat(win.getComputedStyle(el).borderTopLeftRadius) / (/^(round)?$/.test(win.getComputedStyle(el).cornerTopLeftShape ?? "") ? 1 : 1.2);
  near("the corners of the chosen row", radius(rows[0]), radius(card) - (box(rows[0]).left - box(card).left));
  // How far a shadow goes: its blur and its spread, less where it is moved to.
  for (const s of win.getComputedStyle(card).boxShadow.split(/,(?![^(]*\))/).filter((x) => !/inset/.test(x))) {
    const [x, y, blur, spread] = s.match(/-?[\d.]+px/g).map(parseFloat);
    const [c, room] = [box(card), blur + spread];
    if (c.left < room - x - 0.6 || win.innerWidth - c.right < room + x - 0.6 || win.innerHeight - c.bottom < room + y - 0.6) bad.push(`a shadow is cut at the window's edge: ${s.trim()}`);
  }
} else if (view === "overview") {
  const pics = [...doc.querySelectorAll(".soft-8")].map(box).sort((a, b) => a.top - b.top || a.left - b.left);
  if (pics.length !== 6) bad.push(`${pics.length} windows`);
  const gaps = pics.slice(1).flatMap((r, i) => (Math.abs(r.top - pics[i].top) < 1 ? [r.left - pics[i].right] : []));
  near("the room between windows", Math.max(...gaps), Math.min(...gaps), 0.1);
  near("the row in the middle of the screen", pics[0].left, win.innerWidth - pics[2].right, 1.1);
  for (const r of pics) {
    const to = { bubbles: true, clientX: mid(r), clientY: r.top + 20, view: win };
    doc.elementFromPoint(to.clientX, to.clientY).dispatchEvent(new win.MouseEvent("mousemove", to));
    await pause(140);
    const name = doc.querySelector(".truncate");
    if (!name) { bad.push("a window without its name"); continue; }
    if (name.scrollWidth > name.clientWidth) bad.push(`a name is cut: ${name.textContent}`);
    const pill = box(name.parentElement);
    near("a name under the middle of its window", mid(pill), mid(r), 1);
    if (pill.top < r.bottom + 8 || pics.some((p) => p.top > r.bottom && p.top < pill.bottom)) bad.push("a name lies on a window");
  }
} else {
  const all = [...doc.querySelectorAll(".cursor-default")].filter((e) => win.getComputedStyle(e).position === "absolute");
  const pics = all.map((e) => e.querySelector("img")).filter(Boolean);
  if (pics.length < 6) bad.push(`only ${pics.length} icons`);
  const side = (e) => Math.max(box(e).width, box(e).height);
  // The demo's icons fill 92 % of their picture, as the app makes every icon.
  const logo = pics.find((p) => /logo/.test(p.src) || /^data:image\/svg/.test(p.src) && p === pics.at(-1));
  if (!logo) bad.push("our own icon is not there");
  else near("our icon as large as the others", side(logo), side(pics[0]) * 0.92, side(pics[0]) * 0.09);
  for (const e of all) {
    const r = box(e);
    for (const v of [r.left, r.top]) if (Math.abs(v * win.devicePixelRatio - Math.round(v * win.devicePixelRatio)) > 0.06) bad.push(`an icon between two pixels: ${(v * win.devicePixelRatio).toFixed(2)}`);
  }
  const line = all.map((e) => box(e).bottom);
  near("the icons on one line", Math.max(...line), Math.min(...line), 0.1);
}
return { bad: [...new Set(bad)].slice(0, 10) };
