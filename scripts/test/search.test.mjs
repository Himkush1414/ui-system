// Settings search: the index read from Settings.tsx finds the rows of every
// page, and searching finds the rows people look for. Pure, no Windows calls.
//
//   node scripts/test/search.test.mjs      (Node 22.18+ runs .ts directly)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildIndex, search } from "../../app/src/lib/searchIndex.ts";

const src = readFileSync(new URL("../../app/src/views/Settings.tsx", import.meta.url), "utf8");
const index = buildIndex(src);
const rows = index.filter((h) => h.kind === "row");

// Every row with a fixed label ("…" or `…`) is in the index; rows labelled
// from data (status items, first-run module list) are not settings to find.
// (The first-run screen is not a page: its rows are left out.)
const pagesSrc = src.split(/^(?=function )/m).filter((f) => !f.startsWith("function FirstRun(")).join("");
const inSource = (pagesSrc.match(/<Row\s+(?:key=\{[^}]*\}\s+)?label=(?:"[^"]+"|\{`)/g) ?? []).length;
assert.equal(rows.length, inSource, `index has ${rows.length} rows, source has ${inSource}`);
for (const p of ["general", "packs", "dock", "topbar", "topright", "corners", "appearance", "motion", "about"]) {
  assert.ok(rows.some((h) => h.page === p), `no rows for page ${p}`);
}
assert.ok(rows.every((h) => h.label.length > 1 && !h.label.includes("${")), "a label is empty or raw code");

const first = (q) => search(index, q)[0];
const finds = (q, page, label) => {
  const hits = search(index, q);
  assert.ok(hits.some((h) => h.page === page && h.label.startsWith(label)), `"${q}" does not find ${page}: ${label} (got ${hits.slice(0, 4).map((h) => `${h.page}: ${h.label}`).join("; ")})`);
};
finds("taskbar", "general", "Replace the Windows taskbar with the Dock");
finds("taskbar", "dock", "Replace the Windows taskbar");
finds("magnif", "dock", "Magnification");
finds("seconds", "topbar", "Show seconds");
finds("start with windows", "general", "Start with Windows");
finds("contrast", "appearance", "Increase contrast");
finds("uninstall", "about", "Uninstall");
finds("import", "general", "Import a profile");
finds("export profile", "general", "Export a profile");
assert.ok(search(index, "zzzz-nothing").length === 0, "nonsense finds something");
// Hints are prose: no ids from the code (a conditional hint once began "dock ...").
const gen = rows.find((h) => h.label === "Replace the Windows taskbar with the Dock");
assert.ok(gen && gen.hint.startsWith("Only the Dock"), `hint is "${gen?.hint.slice(0, 30)}"`);
assert.equal(first("increase contrast").label, "Increase contrast", "exact label is not first");
console.log(`search: ${rows.length} rows, ${index.length - rows.length} section titles indexed; queries PASS`);
