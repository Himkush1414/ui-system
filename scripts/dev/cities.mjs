// cities.mjs: builds app/src-tauri/data/cities.tsv, the list the notch's
// weather picks a city from without asking anybody. Run by hand, rarely:
//
//   node scripts/dev/cities.mjs <cities15000.txt>
//
// The file is in https://download.geonames.org/export/dump/cities15000.zip:
// GeoNames, CC BY 4.0. Changed by us: fewer columns, two decimals, places that
// no longer exist left out, other names only for large cities and only in
// Latin letters, and any line the secret scan would stop (none, with the cells
// in .ship-allowlist). Biggest city first, so the first match is the likely one.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const rows = readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean).map((l) => l.split("\t"));
const list = new URL("../../.ship-denylist", import.meta.url);
const stopped = (existsSync(list) ? readFileSync(list, "utf8") : "").split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => l.toLowerCase());
const ours = "app/src-tauri/data/cities.tsv";
const allow = new URL("../../.ship-allowlist", import.meta.url);
const cells = new Set((existsSync(allow) ? readFileSync(allow, "utf8") : "").split(/\r?\n/).map((l) => l.split("\t")).filter((c) => c.length === 2 && c[0] === ours && c[1]).map((c) => c[1].toLowerCase()));
const passes = (l) => {
  const rest = l.toLowerCase().split("\t").filter((c) => !cells.has(c)).join("\t");
  return !stopped.some((d) => rest.includes(d));
};
const zones = [];
const zone = (z) => (zones.includes(z) ? zones.indexOf(z) : zones.push(z) - 1);
const lines = rows
  .filter((r) => !["PPLH", "PPLQ", "PPLW"].includes(r[7]))
  .sort((a, b) => Number(b[14]) - Number(a[14]) || Number(a[0]) - Number(b[0]))
  .map((r) => {
    const [name, plain] = [r[1], fold(r[1])];
    const others = new Set(fold(r[2]) === plain ? [] : [fold(r[2])]);
    if (Number(r[14]) >= 250_000)
      for (const a of r[3].split(",")) if (/^[A-Za-z\u00c0-\u024f][A-Za-z\u00c0-\u024f -]{3,17}$/.test(a) && !plain.startsWith(fold(a))) others.add(fold(a));
    others.delete(plain);
    // Only states of the USA have letters people know; elsewhere it is a number.
    const region = r[8] === "US" && /^[A-Z]{2}$/.test(r[10]) ? r[10] : "";
    return [name, plain === name.toLowerCase() ? "" : plain, r[8], region, Number(r[4]).toFixed(2), Number(r[5]).toFixed(2), zone(r[17]), [...others].join("|")].join("\t");
  })
  .filter(passes);
// Smaller places people asked for, from GeoNames' own file of the country
// (same licence). Two of one name: with the letters of their state.
for (const [name, other, country, state, lat, lon, tz] of [
  ["Dhaula Ku\u0101n", "dhola kuan", "IN", "HP", "30.50", "77.48", "Asia/Kolkata"],
  ["Dhaula Ku\u0101n", "dhola kuan", "IN", "DL", "28.59", "77.17", "Asia/Kolkata"],
])
  lines.push([name, fold(name), country, state, lat, lon, zone(tz), other].join("\t"));
const out = fileURLToPath(new URL("../../app/src-tauri/data/cities.tsv", import.meta.url));
writeFileSync(out, `${zones.join("|")}\n${lines.join("\n")}\n`);
console.log(`cities: ${lines.length} cities, ${zones.length} time zones, ${(readFileSync(out).length / 1024).toFixed(0)} KB`);
