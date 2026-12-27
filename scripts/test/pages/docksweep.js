// The dock's layout, swept: every size, spacing, edge of the screen and number of
// things, with and without widgets, folder and browser windows. In each case all of it is
// inside the dock, the dock is as long as what is in it, nothing lies over
// anything, every control can be clicked, and the glass Windows draws is where
// the page says. `&open=1`: the same while a panel of the dock is open (its
// sliders are there), where the glass once stayed behind.
const win = doc.defaultView;
const bench = win.uisDemo;
const ask = new URLSearchParams(win.location.search);
const open = ask.get("open") === "1";
const styles = (ask.get("only") ?? "glass,shelf,attached,bar,tiles,line,bare,window,pro").split(",");
const dpr = win.devicePixelRatio || 1;
const frames = (n) => new Promise((done) => { const go = () => (n-- > 0 ? win.requestAnimationFrame(go) : done()); go(); });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------- what Windows would draw (glass.rs)
const native = { rect: null, track: null, window: null, hit: [] };
const ends = (t, p, a) => {
  const map = (u) => {
    if (a <= 0) return u;
    const d = (u - p) / t.pitch, k = Math.min(Math.abs(d), t.reach);
    return u + Math.sign(d) * a * t.pitch * (k / 2 + (t.reach / (2 * Math.PI)) * Math.sin((Math.PI * k) / t.reach));
  };
  let [s, e] = [map(t.restStart), map(t.restStart + t.restLen)];
  const by = Math.max(0, 4 - s) - Math.max(0, e - (t.mainLen - 4));
  return [s + by, e + by];
};
const tracked = (t) => {
  const [s, e] = ends(t, t.pointer ?? t.restStart, (t.m - 1) * t.target);
  return t.pos === "bottom" ? [s, t.h - t.margin - t.dockH, e - s, t.dockH] : t.pos === "left" ? [t.margin, s, t.dockH, e - s] : [t.w - t.margin - t.dockH, s, t.dockH, e - s];
};
const hear = ([cmd, a]) => {
  if (cmd === "glass_place" && !a.panel) (native.rect = a.rect), (native.track = null);
  else if (cmd === "shell_place") native.window = [a.x, a.y, a.w, a.h];
  else if (cmd === "shell_hit") native.hit = a.rects;
  else if (cmd === "glass_track") {
    const t = a.track;
    // Nothing magnified and asked to settle: Windows' side does nothing at all.
    if (!t) native.track = null;
    else if (native.track || t.target > 0) (native.track = t.target > 0 ? t : null), (native.rect = tracked(t));
  }
};
bench.calls.forEach(hear);
let told = 0;
const push = bench.calls.push.bind(bench.calls);
bench.calls.push = (...c) => ((told += c.length), c.forEach(hear), push(...c));

// ------------------------------------------------------------------ one case
const root = () => doc.querySelector(".fixed.inset-0");
const pos = (ask.get("dockcfg") ?? "").match(/position:(\w+)/)?.[1] ?? "bottom";
const flat = pos === "bottom";
const [MW, MH] = [Number(ask.get("w")), Number(ask.get("h"))];
const box = (r) => ({ a: flat ? r.left : r.top, b: flat ? r.right : r.bottom, lo: flat ? r.top : r.left, hi: flat ? r.bottom : r.right });
const rectBox = ([x, y, w, h]) => box({ left: x, top: y, right: x + w, bottom: y + h });
const counts = {}, first = {};
let [cases, ran] = [0, 0];
const tell = (what, where, more = "") => {
  counts[what] = (counts[what] ?? 0) + 1;
  first[what] ??= `${where}${more ? `: ${more}` : ""}`;
};
const r1 = (v) => Math.round(v * 10) / 10;
const look = (where, o) => {
  cases++;
  const at = root();
  if (!at) return tell("no dock", where), null;
  const wrap = at.firstElementChild;
  const dock = box(wrap.firstElementChild.getBoundingClientRect());
  const shown = (el) => { const s = win.getComputedStyle(el); return s.visibility !== "hidden" && +s.opacity > 0.05; };
  const icons = [...doc.querySelectorAll("[data-item]")].filter(shown).map((el) => ({ el, ...box(el.getBoundingClientRect()) }));
  const lines = [...wrap.children].filter((el) => !el.dataset.item && !el.dataset.dot && !el.hasAttribute("data-spot") && /rgba?\(/.test(el.style.background) && !el.className.includes("rounded") && shown(el)).map((el) => ({ el, line: true, ...box(el.getBoundingClientRect()) }));
  const group = doc.querySelector("[role=group][aria-label*=widgets]");
  const tiles = [...(group?.children ?? [])].map((el) => ({ el, tile: true, ...box(el.getBoundingClientRect()) }));
  if (!icons.length) return tell("no icons", where), null;
  const size = Math.max(...icons.map((r) => r.b - r.a));
  const small = Math.min(...icons.map((r) => r.b - r.a));
  const all = [...tiles, ...icons, ...lines].sort((p, q) => p.a - q.a);
  const thick = dock.hi - dock.lo;
  const own = o.style === "window" || o.style === "pro";

  // Everything is inside.
  for (const r of all) {
    if (r.a < dock.a - 0.6 || r.b > dock.b + 0.6) tell(`${r.tile ? "a widget" : "an icon"} sticks out at an end of the dock`, where, `${[r.a, r.b, dock.a, dock.b].map(r1)}`);
    if (!open && !r.line && (r.lo < dock.lo - 0.6 || r.hi > dock.hi + 0.6)) tell(`${r.tile ? "a widget" : "an icon"} sticks out of the dock's side`, where, `${[r.lo, r.hi, dock.lo, dock.hi].map(r1)}`);
  }
  // Nothing on anything.
  for (let i = 1; i < all.length; i++) if (all[i].a < all[i - 1].b - 0.6) tell("two things overlap", where, `${[all[i - 1].a, all[i - 1].b, all[i].a].map(r1)}`);
  // As long as what is in it.
  if (!open && !o.scrolls) {
    const pad = Math.max(o.padding * size, 0.1 * thick) + 2.5;
    if (all[0].a - dock.a > pad || dock.b - all.at(-1).b > pad) tell("empty space at an end", where, `${r1(all[0].a - dock.a)} and ${r1(dock.b - all.at(-1).b)}, ${r1(pad)} allowed`);
    for (let i = 1; i < all.length; i++) {
      const room = all[i].a - all[i - 1].b;
      const max = (all[i].tile ? 0.1 * thick : all[i - 1].tile ? 0.36 * thick : all[i].line || all[i - 1].line ? 0.5 * size : o.gap * size) + 3;
      if (room > max) tell("a hole between two things", where, `${r1(room)}, ${r1(max)} allowed`);
    }
    const inner = pos === "bottom" ? Math.min(...icons.map((r) => r.lo)) - dock.lo : pos === "left" ? dock.hi - Math.max(...icons.map((r) => r.hi)) : Math.min(...icons.map((r) => r.lo)) - dock.lo;
    if (inner > (own ? 0.5 : o.padding) * size + 2.5) tell("empty space over the icons", where, `${r1(inner)} over ${r1(size)}`);
  }
  // On the screen, and the window it is drawn in as well.
  const w = native.window;
  if (dock.a < -0.6 || dock.b > (flat ? MW : MH) + 0.6) tell("the dock is longer than the screen", where, `${[dock.a, dock.b].map(r1)}`);
  if (!w) tell("no window", where);
  else {
    if (w[0] < -0.6 || w[1] < -0.6 || w[0] + w[2] > MW + 0.6 || w[1] + w[3] > MH + 0.6) tell("its window is off the screen", where, `${w.map(r1)}`);
    const cross = flat ? w[3] : w[2];
    if (dock.lo < -0.6 || dock.hi > cross + 0.6) tell("the dock is cut by its window", where, `${[dock.lo, dock.hi, cross].map(r1)}`);
  }
  // The glass Windows draws.
  if (!native.rect) tell("no glass", where);
  else {
    const g = rectBox(native.rect);
    const wide = o.style === "bar";
    if (wide ? g.a > 0.6 || g.b < (flat ? MW : MH) - 0.6 : Math.abs(g.a - dock.a) > 1.1 || Math.abs(g.b - dock.b) > 1.1) tell("the glass is not where the icons are", where, `glass ${[g.a, g.b].map(r1)}, dock ${[dock.a, dock.b].map(r1)}, icons ${[all[0].a, all.at(-1).b].map(r1)}`);
    if (["glass", "window", "pro"].includes(o.style) && (Math.abs(g.lo - dock.lo) > 1.1 || Math.abs(g.hi - dock.hi) > 1.1)) tell("the glass is not as thick as the dock", where, `glass ${[g.lo, g.hi].map(r1)}, dock ${[dock.lo, dock.hi].map(r1)}`);
  }
  // Its controls: all there, large enough, and a click reaches them.
  if (own && o.widgets) {
    if (!group) tell("no widgets, no nine dots, no i", where);
    for (const name of o.style === "pro" ? ["This dock: how it looks", "Search", "Always show the dock"] : ["Search and start apps", "Choose widgets", "Always show the dock"]) {
      const b = group?.querySelector(`button[aria-label="${name}"]`);
      if (!b) { tell(`"${name}" is not there`, where); continue; }
      const r = b.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      if (Math.min(r.width, r.height) < 7) tell(`"${name}" is too small`, where, `${r1(r.width)} x ${r1(r.height)}`);
      if (!b.contains(doc.elementFromPoint(x, y))) tell(`"${name}" cannot be clicked`, where, `${[x, y].map(r1)}`);
      if (!native.hit.some(([hx, hy, hw, hh]) => x >= hx && x <= hx + hw && y >= hy && y <= hy + hh)) tell(`Windows lets a click through "${name}"`, where);
    }
    if (group && tiles.length !== o.widgets) tell("a widget is missing", where, `${tiles.length} of ${o.widgets}`);
    for (const t of tiles)
      for (const el of t.el.querySelectorAll("button, img, svg")) {
        if (el.closest("[aria-hidden]") && el.tagName === "IMG") continue;
        const r = box(el.getBoundingClientRect());
        if (r.b - r.a > 0 && (r.a < t.a - 1.2 || r.b > t.b + 1.2 || r.lo < t.lo - 1.2 || r.hi > t.hi + 1.2)) tell("something in a widget sticks out of it", where, `${el.tagName} ${el.getAttribute("aria-label") ?? ""} ${[r.a, r.b, r.lo, r.hi, t.a, t.b, t.lo, t.hi].map(r1)}`);
      }
  }
  return { length: dock.b - dock.a, size, small, thick };
};

// ------------------------------------------------------------------ the sweep
const app = (i) => ({ key: `sweep${i}`, name: `App ${i}`, target: `demo:files`, icon: ["files", "notes", "mail", "music", "photos"][i % 5] });
const web = { key: "demo:web", name: "Browser", exe: "C:\\demo\\chromium.exe", aumid: null, windows: Array.from({ length: 4 }, (_, i) => ({ hwnd: 900 + i, title: `Page ${i} - Browser`, minimized: false, onCurrentDesktop: true })) };
const W_ALL = ["launcher", "clock", "music", "battery", "folder"];
const P_ALL = ["launcher", "clock", "music", "quick", "recent", "battery", "folder"];
const folder = ["mail", "calendar", "photos"].map((k) => ({ key: `in-${k}`, name: k, target: `demo:${k}`, icon: `demo:${k}` }));
const move = (x, y) => win.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
const sizes = open ? [3.5, 5, 7, 10] : [3.5, 6, 10];
const gaps = open ? [0.05, 0.3, 0.7] : [0.05, 0.3, 0.7];
const long = (flat ? MW : MH);
await pause(900);
for (const style of styles) {
  const own = style === "window" || style === "pro";
  for (const count of open ? [5] : [1, 5, 12, 30])
    for (const widgets of own ? [true, false] : [false]) {
      if (open && style === "pro" && !widgets) continue;
      // 1: nothing but one app. More: the bin, our own icon, and a browser with four windows.
      const extra = count === 1 ? 0 : 2;
      const browser = own && count > 5;
      const n = count - extra - (browser ? 4 : 0);
      bench.set({ pinned: Array.from({ length: n }, (_, i) => app(i)), overrides: { animations: { reduceMotion: !open }, dock: { style, position: pos, magnification: { enabled: true, scale: 1.33, range: 1.7 }, showTrash: count > 1, showUiSystem: count > 1, window: { widgets: widgets ? W_ALL : [], folder: widgets ? folder : [], perWindow: true }, pro: { widgets: widgets ? P_ALL : [], folder: widgets ? folder : [], perWindow: true }, iconSizeVh: 6, gap: 0.3, padding: 0.27 } } });
      bench.emit("apps-changed", browser ? [web] : []);
      await frames(4);
      if (open) {
        await pause(120);
        // As someone does it: onto the dock, and its panel opens there.
        const el = doc.querySelector("[data-own]") ?? doc.querySelector("[data-item]");
        const r = el.getBoundingClientRect();
        move(r.left + r.width / 2, r.top + r.height / 2);
        await pause(260);
        if (el.dataset.item) el.dispatchEvent(new MouseEvent("contextmenu", { clientX: r.left + 5, clientY: r.top + 5, bubbles: true, cancelable: true }));
        else el.click();
        await pause(60);
      }
      const seen = {};
      for (const iconSizeVh of sizes)
        for (const gap of gaps) {
          bench.set({ overrides: { dock: { iconSizeVh, gap } } });
          await (open ? pause(420) : frames(3));
          // Until the page has said all it had to say, and nothing moves (on a busy
          // PC the magnification may still be on its way back). At most a second.
          const still = () => `${told} ${[...doc.querySelectorAll("[data-item]")].map((e) => { const r = e.getBoundingClientRect(); return `${r1(r.left)},${r1(r.top)},${r1(r.width)}`; })}`;
          for (let k = 0, same = 0, before = ""; k < 60 && same < (open ? 3 : 1); k++) {
            await frames(1);
            const now = still();
            same = now === before ? same + 1 : 0;
            before = now;
          }
          ran++;
          const where = `${style} ${pos}, ${count} things${widgets ? " and widgets" : ""}, size ${iconSizeVh}, spacing ${gap}, ${dpr * 100} %${open ? ", its panel open" : ""}`;
          const got = look(where, { style, gap, padding: 0.27, widgets: widgets ? (style === "pro" ? P_ALL : W_ALL).length : 0, scrolls: !!doc.querySelector("[data-scrolls]") });
          if (got) seen[`${iconSizeVh}/${gap}`] = got;
        }
      // The sliders do something, until the dock is as long as the screen.
      if (!open && style !== "bar") {
        // As long as it may be: 8 px free at each end, the top bar's room beside a
        // dock at a side, and what the icons need to grow under the pointer (0.33 of
        // their size, 3.4 of them).
        const full = (g) => g.length > long - 16 - (flat ? 0 : 64) - 0.33 * 3.4 * g.size - 2;
        for (const s of sizes)
          for (let k = 1; k < gaps.length && count > 1; k++) {
            const [a, b] = [seen[`${s}/${gaps[k - 1]}`], seen[`${s}/${gaps[k]}`]];
            if (a && b && !full(b) && !full(a) && b.length <= a.length + 0.5) tell("more spacing, and the dock is no longer", `${style} ${pos}, ${count} things${widgets ? " and widgets" : ""}, size ${s}, ${dpr * 100} %`, `${r1(a.length)}, then ${r1(b.length)}`);
          }
        for (const g of gaps)
          for (let k = 1; k < sizes.length; k++) {
            const [a, b] = [seen[`${sizes[k - 1]}/${g}`], seen[`${sizes[k]}/${g}`]];
            if (a && b && !full(b) && !full(a) && b.size <= a.size + 0.5) tell("a larger size, and the icons are no larger", `${style} ${pos}, ${count} things${widgets ? " and widgets" : ""}, spacing ${g}, ${dpr * 100} %`, `${r1(a.size)}, then ${r1(b.size)}, dock ${r1(b.length)} of ${long}`);
          }
      }
      if (open) {
        bench.emit("popup-closed", null);
        move(long / 2, flat ? 2 : MH / 2);
        doc.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
        await pause(260);
      }
    }
}
return { bad: Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([what, n]) => `${n} of ${cases}: ${what}; first ${first[what]}`), seen: ran };
