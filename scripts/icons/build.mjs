// Our icon set: every app/src/icons/*.svg is drawn by us on one 24 px grid
// (1.75 px lines, round ends, currentColor). This script
//   1. optimises them with SVGO and checks that they keep to the grid,
//   2. writes app/src/lib/iconShapes.ts (what the Icon component draws),
//   3. writes docs/icons.html, the preview page, and docs/ICONS.md.
//
//   node scripts/icons/build.mjs            write
//   node scripts/icons/build.mjs --check    fail if anything is out of date
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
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

const HEAD = '<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" viewBox="0 0 24 24">';
const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
const icons = {};
for (const f of files) {
  const name = f.slice(0, -4);
  const { data } = svgo.optimize(readFileSync(dir + f, "utf8"), {
    multipass: true,
    floatPrecision: 2,
    // The mask ids stay (the Icon component makes them unique), and the
    // attributes every icon shares stay on <svg>.
    plugins: [{ name: "preset-default", params: { overrides: { cleanupIds: false, moveGroupAttrsToElems: false, removeUnknownsAndDefaults: false } } }],
  });
  if (!data.startsWith(HEAD)) throw new Error(`${f}: not on the shared grid (24 px, 1.75 px lines, currentColor):\n${data.slice(0, 200)}`);
  if (/<(image|text|style|script|use|foreignObject)\b|href=|url\((?!#i-)/i.test(data)) throw new Error(`${f}: only plain shapes`);
  if (/#(?!i-|fff\b|000\b)[0-9a-f]{3,8}\b/i.test(data)) throw new Error(`${f}: a fixed colour`);
  if (data.length > 1600) throw new Error(`${f}: ${data.length} bytes`);
  icons[name] = data;
  put(dir + f, data);
}
const names = Object.keys(icons);
const lines = names.filter((n) => !n.endsWith("-fill"));
const filled = new Set(names.filter((n) => n.endsWith("-fill")).map((n) => n.slice(0, -5)));
for (const n of filled) if (!icons[n]) throw new Error(`${n}-fill has no outline icon`);

// The shapes as data, [tag, attributes, children]: the page makes real SVG
// elements of them, so no raw HTML is ever put into it.
const camel = (k) => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
function shapes(data) {
  const top = [];
  const open = [top];
  for (const [, end, tag, attrs, self] of data.slice(HEAD.length, -"</svg>".length).matchAll(/<(\/?)([a-z]+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/gi)) {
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

<!-- Made by scripts/icons/build.mjs from app/src/icons. Do not edit. -->

${lines.length} icons, ${filled.size} of them also filled for the active state. All drawn by us for this app;
none is taken from another set. The preview page is [icons.html](icons.html) (16, 20, 24, 32 and 48 px).

![The set in Dark](images/icons-dark.png)
![The set in Light](images/icons-light.png)

## Rules

* One 24 x 24 grid. Round shapes reach 17.5 px across, square ones 17, so they look the same size.
* Lines 1.75 px, round ends and corners. A dot is a 2.1 px line of no length.
* \`currentColor\` only, so an icon takes the colour of its text in Light, Dark and high contrast.
* The filled form keeps the outline; what is inside is cut out, never drawn in a second colour.
* No raster pictures, fonts, scripts or links in a file. SVGO keeps two decimals.
* \`node scripts/icons/build.mjs\` optimises, checks and rebuilds these pages; \`npm test\` fails when they are out of date.

| Icon | Filled | Icon | Filled | Icon | Filled |
|---|---|---|---|---|---|
${Array.from({ length: Math.ceil(lines.length / 3) }, (_, r) => `| ${[0, 1, 2].map((c) => lines[r * 3 + c]).map((n) => (n ? `${n} | ${filled.has(n) ? "yes" : ""}` : " | ")).join(" | ")} |`).join("\n")}
`,
);

if (stale.length) {
  console.error(`icons: out of date, run node scripts/icons/build.mjs\n  ${stale.join("\n  ")}`);
  process.exit(1);
}
console.log(`icons: PASS (${lines.length} icons, ${filled.size} filled)`);
