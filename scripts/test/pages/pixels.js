// Runs inside our pages (scripts/readme/web-shots.mjs --then-file), on every page
// of Settings, or of the notch and its settings: what is a pixel off. Text cut by
// its box, text over text, things past the edge of the page, icons that are not in
// the middle of their button, and a word lower than its neighbour in a row. (An icon
// at half a pixel is not one: the browser draws it on whole ones, compared 22 Dec 2026.)
const q = new URLSearchParams(location.search);
const win = doc.defaultView;
const dpr = win.devicePixelRatio;
const wait = (n) => new Promise((r) => setTimeout(r, n));
/** Until nothing has been added to the page for a while (a busy PC is slow). */
const settled = async (ms) => {
  await wait(ms);
  let [was, same] = [-1, 0];
  for (let i = 0; i < 40 && same < 3; i++) {
    const now = doc.body.querySelectorAll("*").length + doc.body.textContent.length;
    same = now === was ? same + 1 : 0;
    was = now;
    await wait(40);
  }
};
const problems = new Set();
let seen = 0;
const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest("[inert]");
const words = (el) => (el.getAttribute?.("aria-label") || el.textContent || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
const clips = (e) => /hidden|clip|auto|scroll/.test(win.getComputedStyle(e).overflow);
function look(page) {
  const say = (what) => problems.add(`${page}: ${what}`);
  const frame = (doc.querySelector('[role="tabpanel"]') ?? doc.querySelector("main") ?? doc.body).getBoundingClientRect();
  // ---- text
  const texts = [];
  const walk = doc.createTreeWalker(doc.body, win.NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!/[\p{L}\p{N}]/u.test(n.textContent) || !el || /^(SCRIPT|STYLE|OPTION|TEXTAREA)$/.test(el.tagName) || el.closest("svg") || !shown(el)) continue;
    const range = doc.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || el.closest(".sr-only")) continue;
    seen++;
    // The letters themselves, without the air above and below them.
    const px = parseFloat(win.getComputedStyle(el).fontSize);
    const lines = Math.max(1, Math.round(r.height / parseFloat(win.getComputedStyle(el).lineHeight) || 1));
    const ink = lines === 1 ? { left: r.left, right: r.right, top: r.top + r.height / 2 - px * 0.42, bottom: r.top + r.height / 2 + px * 0.42 } : r;
    let [box, cut] = [ink, false];
    for (let e = el; e && e !== doc.body; e = e.parentElement) {
      if (!clips(e)) continue;
      const s = win.getComputedStyle(e);
      const b = e.getBoundingClientRect();
      const scrolls = (axis) => /auto|scroll/.test(s[`overflow${axis}`]);
      const inside = { left: Math.max(box.left, b.left), right: Math.min(box.right, b.right), top: Math.max(box.top, b.top), bottom: Math.min(box.bottom, b.bottom) };
      if (inside.right <= inside.left || inside.bottom <= inside.top) { box = null; break; }
      // The words of a song run out of sight softly, above and below.
      if (!scrolls("Y") && !el.closest("[data-words]") && !cut && (ink.top < b.top - 0.75 || ink.bottom > b.bottom + 0.75) && lines === 1) { say(`cut above or below by ${Math.max(b.top - ink.top, ink.bottom - b.bottom).toFixed(1)} px: "${words(el)}"`); cut = true; }
      if (!scrolls("X") && !cut && s.textOverflow !== "ellipsis" && (ink.left < b.left - 1 || ink.right > b.right + 1) && !e.querySelector(":scope [style*='animation']")) { say(`cut at the side by ${Math.max(b.left - ink.left, ink.right - b.right).toFixed(1)} px: "${words(el)}"`); cut = true; }
      box = inside;
      // It ends in "…" there: nothing of it goes further.
      if (s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none") cut = true;
      if (scrolls("X") || scrolls("Y")) cut = true;
    }
    if (!box) continue;
    texts.push({ ...box, el, n });
  }
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const [a, b] = [texts[i], texts[j]];
      const [x, y] = [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
      // Words of one paragraph share its lines.
      if (a.el.contains(b.el) || b.el.contains(a.el) || a.el.parentElement === b.el.parentElement && /inline/.test(win.getComputedStyle(a.el).display)) continue;
      if (x > 2 && y > 2 && !a.el.closest("[data-layers]") && !b.el.closest("[data-layers]")) say(`"${words(a.el)}" lies over "${words(b.el)}" by ${x.toFixed(0)} x ${y.toFixed(0)} px`);
    }
  // ---- controls
  for (const el of doc.querySelectorAll('button, [role="switch"], [role="slider"], input, textarea')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    seen++;
    if (el.closest("main, [role='tabpanel']") && !el.closest(".uis-scroll-x, [data-wheel]") && (r.left < frame.left - 1.5 || r.right > frame.right + 1.5)) say(`past the side of the page: "${words(el)}"`);
    const pics = [...el.children].filter((c) => c.tagName === "svg");
    if (el.tagName === "BUTTON" && pics.length === 1 && el.children.length === 1 && !el.textContent.trim()) {
      const p = pics[0].getBoundingClientRect();
      const [dx, dy] = [p.left + p.width / 2 - r.left - r.width / 2, p.top + p.height / 2 - r.top - r.height / 2];
      if (Math.abs(dx) > 0.55 || Math.abs(dy) > 0.55) say(`icon off the middle by ${dx.toFixed(2)}, ${dy.toFixed(2)} px: "${words(el)}"`);
    }
    // An icon and one line of text beside it: on the same middle.
    if (el.tagName === "BUTTON" && pics.length === 1 && win.getComputedStyle(el).flexDirection === "row" && /flex/.test(win.getComputedStyle(el).display)) {
      const t = texts.find((x) => el.contains(x.el) && x.bottom - x.top < 24 && [...el.querySelectorAll("*")].length < 14);
      const all = texts.filter((x) => el.contains(x.el));
      const p = pics[0].getBoundingClientRect();
      if (t && all.length === 1 && Math.abs((t.top + t.bottom) / 2 - p.top - p.height / 2) > 1.1) say(`icon and word are ${((t.top + t.bottom) / 2 - p.top - p.height / 2).toFixed(2)} px apart in height: "${words(el)}"`);
    }
  }
}
const nameOf = (b) => (b.getAttribute("aria-label") || b.textContent).trim();
if (q.get("view") === "settings") {
  const pages = [];
  for (const place of doc.querySelectorAll("aside nav button")) {
    place.click();
    await settled(120);
    const tabs = [...doc.querySelectorAll("nav [data-page]")];
    pages.push(...(tabs.length ? tabs.map((x) => [place, x.dataset.page]) : [[place, null]]));
  }
  for (const [place, id] of pages) {
    place.click();
    await settled(id ? 60 : 220);
    const b = id ? doc.querySelector(`nav [data-page="${id}"]`) : place;
    if (id) b.click(), await settled(220);
    for (const f of doc.querySelectorAll('[data-fold] > button[aria-expanded="false"]')) f.click();
    await settled(120);
    look(nameOf(b));
  }
} else if (!doc.querySelector('button[role="tab"][aria-label]')) {
  // A panel, a menu, the dock, the launcher: the whole of it is one page.
  await wait(300);
  const typed = q.get("view") === "launcher" ? ["12*4", "dis", "no", "zzzz"] : [null];
  for (const t of typed) {
    if (t) {
      const field = doc.querySelector("input");
      Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, "value").set.call(field, t);
      field.dispatchEvent(new win.Event("input", { bubbles: true }));
      await settled(350);
    }
    look(t ? `"${t}"` : (q.get("popup") ?? q.get("view")));
  }
} else {
  const tab = (t) => doc.querySelector(`button[role="tab"][aria-label="${t}"]`);
  for (const t of [...doc.querySelectorAll('button[role="tab"][aria-label]')].map(nameOf)) {
    tab(t)?.click();
    await settled(330);
    look(t);
    const inner = [...(doc.querySelector('[role="tabpanel"]')?.querySelectorAll('[role="tablist"][aria-orientation="vertical"] [role="tab"]') ?? [])];
    for (const b of inner) {
      b.click();
      await settled(140);
      look(`${t}, ${nameOf(b)}`);
    }
  }
}
const pages = q.get("view") === "settings" || q.get("notch");
if (seen < (pages ? 700 : 1)) problems.add(`only ${seen} things looked at at ${dpr * 100} %`);
return { seen, bad: [...problems].slice(0, 12) };
