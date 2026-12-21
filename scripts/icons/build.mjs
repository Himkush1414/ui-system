// The icon set. Main family: Fluent UI System Icons (Microsoft, MIT), the npm
// package pinned in app/package.json; which ones we use, and under which name,
// is in family.json. Where it has nothing, ours in app/src/icons/own. This script
//   1. copies the family's icons, tidies ours, and checks the shared grid,
//   2. writes app/src/lib/iconShapes.ts (what the Icon component draws),
//   3. writes docs/icons.html, the preview page, and docs/ICONS.md with the
//      source and licence of every icon.
//
//   node scripts/icons/build.mjs            write
//   node scripts/icons/build.mjs --check    fail if anything is out of date
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { smooth } from "./smooth.mjs";
import svgo from "../../app/node_modules/svgo/dist/svgo-node.cjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const dir = `${root}app/src/icons/`;
const check = process.argv.includes("--check");
const stale = [];
const put = (file, text) => {
  let old = null;
  try {
    old = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  } catch {}
  if (old === text) return;
  if (check) stale.push(file.slice(root.length));
  else writeFileSync(file, text);
};

const FAMILY = '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24">';
const OWN = '<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" viewBox="0 0 24 24">';
const icons = {};
const from = {};

// 1. The family: copied from the pinned package. No point is moved; where a
// curve meets a line a few degrees off, its handle is turned (smooth.mjs), the
// size is left out and the colour set to the text's.
const { icons: family } = JSON.parse(readFileSync(new URL("family.json", import.meta.url), "utf8"));
const pack = `${root}app/node_modules/@fluentui/svg-icons/`;
const version = JSON.parse(readFileSync(`${pack}package.json`, "utf8")).version;
const PLAIN = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="24" height="24" viewBox="0 0 24 24">((?:<path d="[MmLlHhVvCcSsQqTtAaZz\d\s.,-]+"\/>)+)<\/svg>$/;
function take(name, base, form) {
  const file = `${base}_24_${form}`;
  const m = PLAIN.exec(readFileSync(`${pack}icons/${file}.svg`, "utf8").trim());
  if (!m) throw new Error(`${file}: more than plain paths; look at it before using it`);
  const own = m[1].replace(/ d="([^"]+)"/g, (_, d) => ` d="${smooth(d)}"`);
  // Written shorter (relative, three decimals): nothing is turned into arcs or
  // lines, so the curves stay what they are.
  const short = (svg) => svgo.optimize(svg, { floatPrecision: 3, plugins: [{ name: "convertPathData", params: { makeArcs: false, straightCurves: false, convertToQ: false, smartArcRounding: false } }] }).data;
  icons[name] = own === m[1] ? `${FAMILY}${m[1]}</svg>` : short(`${FAMILY}${own}</svg>`);
  from[name] = file;
}
for (const [name, v] of Object.entries(family)) {
  const base = v.replace(/^=|\+$/g, "");
  take(name, base, v.startsWith("=") ? "filled" : "regular");
  if (v.endsWith("+")) take(`${name}-fill`, base, "filled");
}

// 2. Ours (app/src/icons/own), where the family has nothing: the same grid and
// weight, tidied by SVGO with three decimals.
for (const f of readdirSync(`${dir}own/`).filter((f) => f.endsWith(".svg")).sort()) {
  const name = f.slice(0, -4);
  if (icons[name]) throw new Error(`${f}: the family has one of that name`);
  const { data } = svgo.optimize(readFileSync(`${dir}own/${f}`, "utf8"), {
    multipass: true,
    floatPrecision: 3,
    plugins: [{ name: "preset-default", params: { overrides: { cleanupIds: false, moveGroupAttrsToElems: false, removeUnknownsAndDefaults: false } } }],
  });
  if (!data.startsWith(OWN)) throw new Error(`${f}: not on the shared grid (24 px, 1.5 px lines, currentColor):\n${data.slice(0, 200)}`);
  if (/<(image|text|style|script|use|foreignObject)\b|href=|url\((?!#i-)/i.test(data)) throw new Error(`${f}: only plain shapes`);
  if (/#(?!i-|fff\b|000\b)[0-9a-f]{3,8}\b/i.test(data)) throw new Error(`${f}: a fixed colour`);
  if (data.length > 1600) throw new Error(`${f}: ${data.length} bytes`);
  icons[name] = data;
  from[name] = "own";
  put(`${dir}own/${f}`, data);
}
for (const n of Object.keys(icons)) if (from[n] !== "own") put(`${dir}${n}.svg`, icons[n]);
for (const f of readdirSync(dir)) if (f.endsWith(".svg") && !icons[f.slice(0, -4)]) throw new Error(`${f}: not in family.json, and ours belong in icons/own`);
const names = Object.keys(icons).sort();
const lines = names.filter((n) => !n.endsWith("-fill"));
const filled = new Set(names.filter((n) => n.endsWith("-fill")).map((n) => n.slice(0, -5)));
for (const n of filled) if (!icons[n]) throw new Error(`${n}-fill has no outline icon`);

// The shapes as data, [tag, attributes, children]: the page makes real SVG
// elements of them, so no raw HTML is ever put into it.
const camel = (k) => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
function shapes(data) {
  const top = [];
  // Ours are lines: the group says so, and everything else is filled.
  const ours = data.startsWith(OWN);
  const open = [top];
  if (ours) {
    top.push(["g", { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: "1.5" }, []]);
    open.push(top[0][2]);
  }
  for (const [, end, tag, attrs, self] of data.slice((ours ? OWN : FAMILY).length, -"</svg>".length).matchAll(/<(\/?)([a-z]+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/gi)) {
    if (end) {
      open.pop();
      continue;
    }
    const node = [tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [camel(k), v]))];
    open.at(-1).push(node);
    if (!self) open.push((node[2] = []));
  }
  return top;
}
put(
  `${root}app/src/lib/iconShapes.ts`,
  `// Made by scripts/icons/build.mjs from app/src/icons. Do not edit.\nexport type Shape = [tag: string, attrs: Record<string, string>, children?: Shape[]];\nexport type IconName =\n${lines.map((n) => `  | "${n}"`).join("\n")};\nexport const SHAPES: Record<string, Shape[]> = {\n${names.map((n) => `  "${n}": ${JSON.stringify(shapes(icons[n]))},`).join("\n")}\n};\n`,
);

// ---------------------------------------------------------------- preview
const SIZES = [16, 20, 24, 32, 48];
let id = 0;
const svg = (name, size) => icons[name].replaceAll(/i-([a-z0-9-]+)/g, `i-$1-${++id}`).replace("<svg ", `<svg width="${size}" height="${size}" `);
const card = (n) =>
  `<figure>${SIZES.map((s) => svg(n, s)).join("")}${filled.has(n) ? `<span>${[20, 32].map((s) => svg(`${n}-fill`, s)).join("")}</span>` : ""}<figcaption>${n}</figcaption></figure>`;
const pane = (mode) => `<section class="${mode}"><h2>${mode === "dark" ? "Dark" : "Light"}</h2><div>${lines.map(card).join("")}</div></section>`;
put(
  `${root}docs/icons.html`,
  `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Dream UI icons</title>
<!-- Made by scripts/icons/build.mjs from app/src/icons. Do not edit. -->
<style>
body{margin:0;font:13px/1.4 Inter,"Segoe UI",sans-serif}
section{padding:24px 28px}
.dark{background:#16151c;color:#f4f3f8}.light{background:#f5f5f8;color:#1c1b22}
h2{margin:0 0 14px;font-size:18px;font-weight:600}
section div{display:grid;grid-template-columns:repeat(auto-fill,minmax(278px,1fr));gap:8px}
figure{margin:0;display:flex;align-items:center;gap:11px;height:62px;padding:0 12px;border-radius:12px;position:relative;background:color-mix(in srgb,currentColor 5%,transparent)}
figure span{display:flex;align-items:center;gap:8px;margin-left:auto;color:#8f6cff}
figcaption{position:absolute;left:12px;bottom:2px;font-size:10px;opacity:.7}
svg{flex:none;display:block}
</style>
<h1 hidden>Dream UI icons</h1>
${pane("dark")}
${pane("light")}
`,
);
put(
  `${root}docs/ICONS.md`,
  `# Icons

<!-- Made by scripts/icons/build.mjs from scripts/icons/family.json and app/src/icons/own. Do not edit. -->

${lines.length} icons, ${filled.size} of them also filled for the active state.

* **Main family:** [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) ${version},
  Microsoft Corporation, **MIT**, from the npm package \`@fluentui/svg-icons\` (exact version pinned, a build tool
  only; the notice is in THIRD_PARTY_NOTICES.txt). Every icon has an outline and a filled form of the same shape.
* **Ours**, where it has nothing: ${names.filter((n) => from[n] === "own").join(", ")}. Also drawn by us, in code: the song's
  wave, the notch's eyes, the battery with its charge, the Recycle Bin of the dock, the app's logo.

![The set in Dark](images/icons-dark.png)
![The set in Light](images/icons-light.png)

## How the family was chosen

![Candidates beside the reference](images/icons-comparison.png)

Judged at the size and weight of the reference for the notch's 14 tiles. Fluent has every meaning, in the same
rounded shapes and line weight, a filled form of each icon, and is what Windows 11 itself looks like. Phosphor (MIT),
Lucide (ISC), Tabler (MIT), Iconoir (MIT), Heroicons (MIT) and Material Symbols (Apache-2.0) were each good, but
heavier, sharper or without some of the shapes. Remix Icon was left out for its licence: since January 2026 its own
"Remix Icon License", although npm still says Apache-2.0. \`morphicons\` was not used: four months old, one
maintainer, and the two morphs we want are a few lines of our own.

## Rules

* One 24 x 24 grid, lines 1.5 px, round ends and corners.
* \`currentColor\` only, so an icon takes the colour of its text in Light, Dark and high contrast.
* The family's shapes are never optimised or redrawn, and no point is moved. Where one of its curves meets a line a few
  degrees off (seen from about 1000 px up), \`smooth.mjs\` turns the curve's handle so that it runs on. Ours keep three decimals.
* No icon fonts, raster pictures, scripts or links. Icons are inline SVG; only the ones listed here are in the app.
* \`node scripts/icons/build.mjs\` checks and rebuilds these pages; \`npm test\` fails when they are out of date.
* \`scripts/icons/quality.py\` draws every icon small and very large and looks for seams, gaps and rough edges.
* The preview page is [icons.html](icons.html) (16, 20, 24, 32 and 48 px).

| Icon | Source | Filled | Licence |
|---|---|---|---|
${lines.map((n) => `| ${n} | ${from[n] === "own" ? "ours" : `Fluent \`${from[n].replace(/_24_\w+$/, "")}\``} | ${filled.has(n) ? "yes" : from[n].endsWith("_filled") ? "only" : ""} | ${from[n] === "own" ? "ours" : "MIT"} |`).join("\n")}
`,
);

if (stale.length) {
  console.error(`icons: out of date, run node scripts/icons/build.mjs\n  ${stale.join("\n  ")}`);
  process.exit(1);
}
console.log(`icons: PASS (${lines.length} icons, ${filled.size} filled, Fluent ${version})`);
