// One corner for the whole app (lib/shape.ts): the same curve in the pages'
// styles, in the notch's outline and in Windows' glass (shape.rs), and one scale.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CORNERS, CURVE, REACH, TYPE, hairlines } from "../../app/src/lib/shape.ts";
import { outline } from "../../app/src/lib/notch.ts";

const read = (f) => readFileSync(new URL(`../../app/${f}`, import.meta.url), "utf8");
const n = 2 ** CURVE;
assert.equal(n, 2.5);
const css = read("src/styles.css");
assert.ok(css.includes(`corner-shape: superellipse(${CURVE.toFixed(4)});`) && css.includes(`* ${REACH}px`), "styles.css has another curve");
const rust = read("src-tauri/src/shape.rs");
assert.ok(rust.includes(`REACH: f64 = ${REACH};`) && rust.includes("2.0 + 0.5 * (reach / r - 1.0) / (REACH - 1.0)"), "shape.rs has another curve");
// The notch's corner lies on the same curve: |x|^n + |y|^n = 1 from its square's far corner.
const [w, h, r] = [400, 200, 30];
const reach = r * REACH;
const corner = outline({ cx: w / 2, y: 0, w, h, r, s: 0 }).filter(([x, y]) => x < reach - 0.01 && y < reach - 0.01);
assert.ok(corner.length > 8);
for (const [x, y] of corner) assert.ok(Math.abs(((reach - x) / reach) ** n + ((reach - y) / reach) ** n - 1) < 1e-6, `${x}, ${y}`);
// Nothing has a corner of its own.
let used = 0;
const src = new URL("../../app/src/", import.meta.url);
for (const f of readdirSync(src, { recursive: true }).map((x) => String(x).replaceAll("\\", "/"))) {
  if (!f.endsWith(".tsx")) continue;
  const s = readFileSync(new URL(f, src), "utf8");
  for (const [, v] of s.matchAll(/\brounded-\[([\d.]+)px\]/g)) assert.ok(Number(v) < 2, `${f}: rounded-[${v}px] (use soft-<n>)`);
  for (const [, v] of s.matchAll(/\bsoft-(\d+)\b/g)) assert.ok(CORNERS.includes(Number(v)) && ++used, `${f}: soft-${v} is not on the scale`);
  // Type, lines and shadows come from their tables too.
  for (const [, v] of s.matchAll(/\btext-\[([\d.]+)px\]/g)) assert.ok(TYPE.includes(Number(v)) || Number(v) > 30, `${f}: text-[${v}px] is not on the scale`);
  assert.doesNotMatch(s, /0[ _]0[ _]0[ _](1|0?\.5)px[ _]|inset[ _]0[ _](1|0?\.5)px[ _]0[ _]/, `${f}: a line in px (use --line or --hair)`);
  assert.doesNotMatch(s, /(?<!drop-shadow\()(?<![\d.])0[ _]\d+px[ _]\d+px[ _]rgba\(0,0,0,\.\d+\)(?!\))/, `${f}: a shadow of its own (use --lift-1 to 4)`);
}
// A line is a whole number of pixels at every scaling, zoomed or not.
for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3]) for (const k of [1, 0.9, 1.3]) {
  const l = hairlines(dpr, k);
  const px = (v) => parseFloat(v) * k * dpr;
  assert.ok(Math.abs(px(l["--hair"]) - 1) < 1e-3 && Math.abs(px(l["--line"]) - Math.floor(dpr)) < 1e-3, `${dpr}, ${k}: ${JSON.stringify(l)}`);
}
console.log(`shape: one curve in three places, ${used} corners on a scale of ${CORNERS.length} PASS`);
