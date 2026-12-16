// Validate every UI pack (themes/*/theme.json) against themes/schema.json and
// check that the assets it references exist. Exit code = number of invalid packs.
//
//   node scripts/themes/validate.mjs [themesDir]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const require = createRequire(path.join(root, "app", "package.json"));
const Ajv2020 = require("ajv/dist/2020").default;

const dir = path.resolve(process.argv[2] ?? path.join(root, "themes"));
const schema = JSON.parse(fs.readFileSync(path.join(root, "themes", "schema.json"), "utf8"));
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);

let bad = 0;
for (const id of fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory())) {
  const file = path.join(dir, id, "theme.json");
  const problems = [];
  let pack;
  try {
    pack = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    problems.push(`cannot read theme.json: ${e.message}`);
  }
  if (pack) {
    if (!validate(pack)) problems.push(...validate.errors.map((e) => `${e.instancePath || "/"} ${e.message}`));
    if (pack.id !== id) problems.push(`id "${pack.id}" must match its folder name "${id}"`);
    for (const asset of [pack.preview, pack.appearance?.wallpaper].filter(Boolean)) {
      if (!fs.existsSync(path.join(dir, id, asset))) problems.push(`missing asset ${asset}`);
    }
  }
  if (problems.length) {
    bad++;
    console.log(`✗ ${id}`);
    for (const p of problems) console.log(`    ${p}`);
  } else {
    console.log(`✓ ${id} (${pack.name} ${pack.version})`);
  }
}
process.exit(bad);
