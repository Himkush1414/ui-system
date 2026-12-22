// Sliders change only when the person means it (docs/BUGS.md, brightness).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
const src = new URL("../../app/src/", import.meta.url);
const files = readdirSync(src, { recursive: true }).map((f) => String(f).replaceAll("\\", "/")).filter((f) => /\.tsx?$/.test(f));
const code = Object.fromEntries(files.map((f) => [f, readFileSync(new URL(f, src), "utf8")]));

// A drag that began elsewhere and passes over a slider does not move it.
for (const [f, name] of [["views/notch/ui.tsx", "LineSlider"], ["views/parts/GlassSlider.tsx", "GlassSlider"]]) {
  const body = code[f].slice(code[f].indexOf(`function ${name}`)).split("\nexport ")[0];
  assert.match(body, /onPointerMove=\{\(e\) => e\.currentTarget\.hasPointerCapture/, `${name}: only its own press`);
}
// One place asks for brightness to change: the hook's own setter.
const asks = files.filter((f) => code[f].includes("ipc.brightnessSet("));
assert.deepEqual(asks, ["lib/shellHooks.ts"]);
const users = files.filter((f) => /onChange=\{bright\.set\}/.test(code[f]));
assert.equal(users.length, 2);
for (const f of users) assert.match(code[f], /onChange=\{bright\.set\}\s+wheel=\{false\}/, `${f}: the wheel never changes the brightness`);
for (const f of files) for (const m of code[f].matchAll(/useEffect\([\s\S]{0,400}?bright\.set\(/g)) assert.fail(`${f}: an effect sets the brightness: ${m[0].slice(0, 80)}`);
console.log(`sliders: ${users.length} brightness sliders, only their own press PASS`);
