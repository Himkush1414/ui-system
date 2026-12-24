// The shared motion values (app/src/lib/motion.ts): sound, coming quicker than
// going, and used by both sides: a page's slide and Windows' glass under it get
// the same curve.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CLOSING, EASE, EASES, MOTION, OPENING, css, timed } from "../../app/src/lib/motion.ts";

const bezier = ([x1, y1, x2, y2], x) => {
  const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 40; i++) at(x1, x2, (lo + hi) / 2) < x ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
  return at(y1, y2, lo);
};
/** How long until it is 90 % there (ms). */
const nearly = ({ ms, curve }) => { for (let t = 0; t <= ms; t++) if (bezier(curve, t / ms) >= 0.9) return t; };
for (const [name, m] of Object.entries(MOTION)) {
  assert.ok(m.ms >= 100 && m.ms <= 320, `${name}: ${m.ms} ms`);
  assert.ok(m.curve[0] >= 0 && m.curve[0] <= 1 && m.curve[2] >= 0 && m.curve[2] <= 1, `${name}: a curve in time`);
  let last = 0;
  for (let i = 0; i <= 100; i++) { const v = bezier(m.curve, i / 100); assert.ok(v >= last - 1e-6 && v <= 1.0001, `${name}: never back`); last = v; }
}
for (const [come, go] of [["show", "hide"], ["pop", "gone"]]) {
  assert.ok(MOTION[come].ms < MOTION[go].ms && nearly(MOTION[come]) < nearly(MOTION[go]), `${come} is quicker than ${go}`);
  assert.ok(bezier(MOTION[come].curve, 16.7 / MOTION[come].ms) > 0.2, `${come}: seen in the first frame`);
}
/** The same for a spring: the first time it is 90 % there. */
const arrives = ({ w, z }) => {
  for (let t = 0; t < 1000; t++) {
    const s = t / 1000;
    const wd = w * Math.sqrt(Math.max(0, 1 - z * z));
    const left = z >= 0.999 ? (1 + w * s) * Math.exp(-w * s) : Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s));
    if (left <= 0.1) return t;
  }
};
assert.ok(arrives(OPENING) < arrives(CLOSING), `the notch opens (${arrives(OPENING)} ms) quicker than it closes (${arrives(CLOSING)} ms)`);
assert.equal(timed(MOTION.show, { speed: 2, reduceMotion: false }), 130);
assert.equal(timed(MOTION.show, { speed: 2, reduceMotion: true }), 0);
assert.equal(css([0.4, 0, 0.2, 1]), "cubic-bezier(0.4,0,0.2,1)");
// One set of curves: the same in CSS, and none written anywhere else.
const sheet = readFileSync(new URL("../../app/src/styles.css", import.meta.url), "utf8");
for (const [k, c] of Object.entries(EASES)) assert.ok(new RegExp(`--ease-${k}: cubic-bezier\\(${c.join(", ").replaceAll(".", "\\.")}\\);`).test(sheet), `--ease-${k} in styles.css`);
const src = new URL("../../app/src/", import.meta.url);
for (const f of readdirSync(src, { recursive: true }).map((x) => String(x).replaceAll("\\", "/"))) {
  if (!/\.(tsx?|css)$/.test(f) || f === "lib/motion.ts") continue;
  const text = readFileSync(new URL(f, src), "utf8");
  const own = [...text.matchAll(/cubic-bezier\([\d., ]+\)/g)].length;
  assert.equal(own, f === "styles.css" ? Object.keys(EASES).length : 0, `${f}: a curve of its own (use lib/motion.ts)`);
  for (const [, k] of text.matchAll(/var\(--ease-(\w+)\)/g)) assert.ok(k in EASE, `${f}: --ease-${k}`);
}
// Every slide of the glass names its curve, out of the shared ones.
let slides = 0;
for (const f of ["Dock", "TopBar", "Popup"]) {
  const src = readFileSync(new URL(`../../app/src/views/${f}.tsx`, import.meta.url), "utf8");
  for (const [call] of src.matchAll(/glass(Slide|Fade)\([^;]*\);/g)) { slides++; assert.match(call, /MOTION\.\w+\.curve|way\.curve|curveOf\(/, `${f}: ${call}`); }
}
assert.ok(slides >= 9);
console.log(`motion: shared values sound, ${slides} slides of the glass use them, notch ${arrives(OPENING)}/${arrives(CLOSING)} ms PASS`);
