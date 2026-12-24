// Runs inside our pages (scripts/readme/web-shots.mjs --then-file): walks every
// page of Settings, or of the notch, and returns what a person could not read
// or reach: controls without a name, and text with too little contrast (WCAG
// 2.2 AA: 4.5, or 3 for large text; what is switched off is exempt).
const q = new URLSearchParams(location.search);
const win = doc.defaultView;
// What our glass looks like with nothing special behind it. The notch is dark
// glass in light mode too, unless its look is light: its own ink tells.
const root = doc.querySelector("[data-ink]");
const light = root ? root.dataset.ink === "dark" : q.get("mode") === "light";
const GROUND = light ? [240, 241, 245] : [34, 34, 39];
const wait = (n) => new Promise((r) => setTimeout(r, n));
// Any colour the browser knows (oklab, color-mix), as numbers.
const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
const known = new Map();
const rgba = (c) => {
  if (!known.has(c)) {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = "#000";
    pen.fillStyle = c;
    pen.fillRect(0, 0, 1, 1);
    const d = pen.getImageData(0, 0, 1, 1).data;
    known.set(c, [d[0], d[1], d[2], d[3] / 255]);
  }
  return known.get(c);
};
const over = (top, a, under) => under.map((u, i) => top[i] * a + u * (1 - a));
const lum = (c) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const shown = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('[aria-hidden="true"], [inert]');
};
const nameOf = (el) => {
  const by = (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((i) => doc.getElementById(i)?.textContent ?? "").join(" ");
  const img = [...el.querySelectorAll("[aria-label], img[alt], svg title")].map((x) => x.getAttribute("aria-label") ?? x.getAttribute("alt") ?? x.textContent).join(" ");
  return (el.getAttribute("aria-label") || by || el.labels?.[0]?.textContent || el.textContent || el.getAttribute("title") || el.getAttribute("placeholder") || img || "").trim();
};
const problems = new Map();
let seen = 0;
let skipped = 0;
function look(page) {
  for (const el of doc.querySelectorAll('button, a[href], input, textarea, select, [role="button"], [role="switch"], [role="slider"], [role="radio"], [role="tab"], [role="menuitem"]')) {
    if (!shown(el)) continue;
    seen++;
    if (!nameOf(el)) problems.set(`${page}: no name: <${el.tagName.toLowerCase()}${el.getAttribute("role") ? ` role=${el.getAttribute("role")}` : ""}> in "${(el.parentElement?.closest("[data-row], label, section, div")?.textContent ?? "").trim().slice(0, 50)}"`, 0);
  }
  const walk = doc.createTreeWalker(doc.body, win.NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent.trim();
    const el = n.parentElement;
    if (!/[\p{L}\p{N}]/u.test(text) || !el || /^(SCRIPT|STYLE)$/.test(el.tagName) || !shown(el)) continue;
    if (el.closest(':disabled, [aria-disabled="true"], [data-off]')) continue;
    const s = win.getComputedStyle(el);
    if (s.webkitTextFillColor === "rgba(0, 0, 0, 0)") continue;
    const layers = [];
    let fade = 1;
    let picture = false;
    for (let e = el; e; e = e.parentElement) {
      const c = win.getComputedStyle(e);
      fade *= Number(c.opacity);
      if (c.backgroundImage !== "none") picture = true;
      const b = rgba(c.backgroundColor);
      if (b[3] > 0) layers.push(b);
      if (b[3] === 1) break;
    }
    // On a picture, or on the tile made of one (data-picture).
    if (picture || el.closest("[data-picture]")) { skipped++; continue; }
    if (fade < 0.35) continue;
    let bg = GROUND;
    for (const b of layers.reverse()) bg = over(b, b[3], bg);
    const c = rgba(s.color);
    const px = parseFloat(s.fontSize);
    const need = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
    const got = ratio(over(c, c[3] * fade, bg), bg);
    if (got < need - 0.05) problems.set(`${page}: contrast ${got.toFixed(1)} of ${need}: "${text.slice(0, 44)}" (${s.color} on ${bg.map(Math.round)}, ${px} px${fade < 1 ? `, opacity ${fade.toFixed(2)}` : ""})`, got);
  }
}
if (q.get("view") === "settings") {
  // Every place in the sidebar, and every page of it.
  const pages = [];
  for (const place of doc.querySelectorAll("aside nav button")) {
    place.click();
    await wait(260);
    const tabs = [...doc.querySelectorAll("nav [data-page]")];
    pages.push(...(tabs.length ? tabs.map((x) => [place, x.dataset.page]) : [[place, null]]));
  }
  if (pages.length !== 14) problems.set(`settings: ${pages.length} pages of 14`, 0);
  for (const [place, id] of pages) {
    place.click();
    await wait(id ? 60 : 260);
    const b = id ? doc.querySelector(`nav [data-page="${id}"]`) : place;
    if (id) b.click(), await wait(260);
    for (const f of doc.querySelectorAll('[data-fold] > button[aria-expanded="false"]')) f.click();
    await wait(120);
    look(nameOf(b));
  }
} else {
  const tabs = [...doc.querySelectorAll('button[role="tab"][aria-label]')].map((b) => b.getAttribute("aria-label"));
  for (const t of tabs.length ? tabs : [""]) {
    if (t) doc.querySelector(`button[role="tab"][aria-label="${t}"]`)?.click();
    await wait(330);
    look(t || "page");
  }
}
return { seen, pictures: skipped, problems: [...problems.keys()] };
