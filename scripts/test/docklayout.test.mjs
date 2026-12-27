// The one layout of every dock (lib/dock.ts), in every combination there is:
// each style, each step of the size and spacing sliders, each edge, scaling and
// number of things, with and without widgets. In all of them everything is inside
// the dock, nothing overlaps, the dock is as long as what is in it and on the
// screen, and a slider never has the opposite effect. (The page itself is swept by
// pages/docksweep.js; this one is quick, so it leaves no step out.)
import { DOCK_STYLES, LEAST, drawnOf, geometry, placesOf, toward } from "../../app/src/lib/dock.ts";

const ALL = { window: ["launcher", "clock", "music", "battery", "folder"], pro: ["launcher", "clock", "music", "quick", "recent", "battery", "folder"] };
const base = { magnification: { enabled: true, scale: 1.33, range: 1.7 }, showRunningDots: true, radius: 0.4, gap: 0.3, padding: 0.27, edgeMarginVh: 0.85, bounce: true, iconSizeVh: 6 };
const of = (d, widgets) => ({ dock: { ...base, ...d, window: { widgets: widgets ? ALL.window : [], widgetOrder: [], clock: "flip", folder: [] }, pro: { widgets: widgets ? ALL.pro : [], widgetOrder: [], clock: "flip", folder: [] } } });
const SCREENS = [[1, 1920, 1080], [1.25, 1920, 1080], [1.5, 1920, 1080], [2, 2880, 1620]];
const steps = (a, b, by) => Array.from({ length: Math.round((b - a) / by) + 1 }, (_, i) => Math.round((a + i * by) * 1000) / 1000);
const [SIZES, GAPS, PADS] = [steps(3.5, 10, 0.1), steps(0.05, 0.7, 0.01), steps(0.1, 0.5, 0.04)];
// 1, 5, 12 and 30 things; the browser's windows are things as the others are. Some of another size.
const COUNTS = [1, 5, 12, 30].map((n) => Array.from({ length: n + (n > 1 ? 1 : 0) }, (_, i) => (n > 1 && i === n - 1 ? { line: true } : { scale: n === 12 && i === 3 ? 1.3 : n === 12 && i === 5 ? 0.7 : 1 })));
let [n, wrong] = [0, 0];
const said = new Map();
const no = (what, where) => {
  wrong++;
  if (!said.has(what)) said.set(what, where());
};
function look(g, d, mon, things, widgets, where) {
  n++;
  const flat = d.position === "bottom";
  const long = flat ? mon.width : mon.height;
  const free = flat ? 8 : 40;
  const { dock: [a, b], widgets: w, things: t } = placesOf(g, long);
  if (a < free - 0.01 || b > long - free + 0.01) no("longer than the screen", where);
  const all = [...w, ...t.filter(Boolean)];
  for (let i = 0; i < all.length; i++) {
    if (all[i][0] < a - 0.01 || all[i][1] > b + 0.01) return no("something is outside of the dock", where);
    if (i && all[i][0] < all[i - 1][1] - 0.01) return no("two things overlap", where);
  }
  if (w.length !== (widgets && (d.style === "window" || d.style === "pro") ? ALL[d.style].length : 0)) no("a widget is missing", where);
  const scrolls = g.view < g.content - 0.5;
  if (scrolls && g.s > LEAST) no("it scrolls and could be smaller", where);
  if (!scrolls && t.some((x) => !x)) no("something is hidden", where);
  // Its ends: the padding, and nothing more.
  if (Math.abs(all[0][0] - a - (w.length ? g.row.inset : g.pad)) > 0.01 || (!scrolls && Math.abs(b - all.at(-1)[1] - g.pad) > 0.51)) no("empty space at an end", where);
  // Across it: the largest icon and the widgets are between its sides.
  if (g.padBottom + g.most > g.dockH + 0.01 || g.row.high > g.dockH) no("an icon is thicker than the dock", where);
  if (g.margin + g.dockH > g.zoneH || g.zoneH > (flat ? mon.height : mon.width) + 0.01) no("the window cuts the dock", where);
  // Under the pointer the icons grow, and it is still on the screen.
  if (g.long + (g.M - 1) * g.reach * (g.s + g.pitchGap) > long - 2 * free + 0.1) no("too long under the pointer", where);
}
for (const [dpr, pw, ph] of SCREENS) {
  const mon = { width: pw / dpr, height: ph / dpr };
  for (const { id: style } of DOCK_STYLES)
    for (const position of ["bottom", "left", "right"])
      for (const things of COUNTS)
        for (const widgets of style === "window" || style === "pro" ? [true, false] : [false]) {
          const say = (iconSizeVh, gap) => () => `${style} ${position}, ${things.length} things${widgets ? " and widgets" : ""}, size ${iconSizeVh}, spacing ${gap}, ${dpr * 100} %`;
          let before = [];
          for (const iconSizeVh of SIZES) {
            const row = [];
            for (const gap of GAPS) {
              const d = { style, position, iconSizeVh, gap };
              const g = geometry(of(d, widgets), mon, things, dpr, true);
              look(g, d, mon, things, widgets, say(iconSizeVh, gap));
              // More spacing: never a shorter dock (a pixel of the display for each thing,
              // where it is made to fit), and longer as long as there is room.
              const [left, under] = [row.at(-1), before[row.length]];
              if (left && g.long < left.long - 1.01) no(`more spacing made it shorter`, say(iconSizeVh, gap));
              if (left && !g.full && !left.full && things.length > 1 && !widgets && g.long <= left.long) no("more spacing did nothing", say(iconSizeVh, gap));
              if (under && g.s < under.s - 0.001) no("a larger size made the icons smaller", say(iconSizeVh, gap));
              row.push(g);
            }
            before = row;
          }
          // Padding, and on the way from one size to another: a layout at each moment.
          const from = geometry(of({ style, position, iconSizeVh: 3.5, gap: 0.05 }, widgets), mon, things, dpr, true);
          for (const padding of PADS) {
            const d = { style, position, iconSizeVh: 7, gap: 0.4, padding };
            const g = geometry(of(d, widgets), mon, things, dpr, true);
            look(g, d, mon, things, widgets, () => `padding ${padding}, ${say(7, 0.4)()}`);
            let at = drawnOf(from);
            const goal = drawnOf(g);
            for (let k = 0; k < 60 && at !== goal; k++) {
              at = toward(at, goal, 0.3);
              if (at.padBottom + g.most * (at.s / g.s) > at.dockH + 0.6 || at.lead > at.dockH * 12 || at.pad < 0) no("outside while it grows", say(7, 0.4));
            }
            if (at !== goal) no("it never arrives", say(7, 0.4));
          }
        }
}
for (const [what, where] of said) console.log(`  docklayout: ${what}; first ${where}`);
if (wrong) throw new Error(`docklayout: ${wrong} of ${n} wrong`);
console.log(`docklayout: ${n} docks, every step of size and spacing, 3 edges, 4 scalings, 1 to 30 things PASS`);
