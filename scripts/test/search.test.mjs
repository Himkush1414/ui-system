// Settings search: the index read from Settings.tsx finds the rows of every
// page, and searching finds the rows people look for. Pure, no Windows calls.
//
//   node scripts/test/search.test.mjs      (Node 22.18+ runs .ts directly)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildIndex, forFlavour, search } from "../../app/src/lib/searchIndex.ts";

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

// Each flavour finds only what it has; between them nothing is lost.
const has = (store, q) => search(buildIndex(forFlavour(src, store)), q).map((h) => h.label);
for (const q of ["Replace the Windows taskbar with the Dock", "Check for updates by itself", "Grab the desktop"]) {
  assert.ok(has(false, q).length, `direct: "${q}" is gone`);
  assert.equal(has(true, q).filter((l) => l.startsWith(q)).length, 0, `Store: "${q}" is offered`);
}
const labels = (store) => buildIndex(forFlavour(src, store)).filter((h) => h.kind === "row").map((h) => `${h.page}/${h.label}`);
const both = new Set([...labels(true), ...labels(false)]);
assert.deepEqual([...new Set(rows.map((h) => `${h.page}/${h.label}`))].filter((l) => !both.has(l)), [], "a row neither flavour has");
assert.ok(labels(true).length > 60 && !/STORE (&&|\?) *[(<]/.test(forFlavour(src, true)), "the Store's pages were cut too short");

// The notch's own settings (views/notch/Setup.tsx) are found as well, each in
// its section, and every row in the file is in the index.
const setup = readFileSync(new URL("../../app/src/views/notch/Setup.tsx", import.meta.url), "utf8");
const own = buildIndex(setup);
const sections = own.filter((h) => h.kind === "section");
const setupRows = own.filter((h) => h.kind === "row");
assert.equal(setupRows.length, (setup.match(/<Row label="/g) ?? []).length, "a row of the notch's settings is not found");
assert.equal(new Set(own.map((h) => h.page)).size, sections.length, "every section has a name and every row a section");
assert.ok(own.every((h) => h.page.startsWith("notch:")));
for (const [q, page, label] of [["clipboard history", "notch:clip", "Keep a clipboard history"], ["eyebrows", "notch:eyes", "Eyebrows"], ["gradient", "notch:look", "Gradient"], ["quick", "notch:quick", "Quick actions"], ["notifications", "notch:messages", "Notifications of your apps"]])
  assert.ok(search(own, q).some((h) => h.page === page && h.label === label), `"${q}" does not find ${page}: ${label}`);
// Nothing was lost on the way out of the Settings app: every option of the
// notch is still set from one of the two places.
const defaults = readFileSync(new URL("../../app/src/lib/settings.ts", import.meta.url), "utf8");
const block = defaults.slice(defaults.indexOf("\n  notch: {"), defaults.indexOf("\n  /** Live wallpaper"));
const keys = [...block.matchAll(/^    (\w+):/gm)].map((m) => m[1]);
assert.ok(keys.length > 20, `only ${keys.length} options read`);
const setAt = (k) => setup.includes(`set(["${k}"`) || src.includes(`["notch", "${k}"`);
assert.deepEqual(keys.filter((k) => !setAt(k)), [], "options nobody can reach");
const nested = { face: ["on", "music", "size", "brows", "follow", "moods", "playful", "color"], picture: ["blur", "dim", "tint"], paint: ["solid", "lens", "bend", "hue", "haze", "closed", "open", "gradient", "from", "to", "shut", "art"], motion: ["kind", "speed", "strength", "colors", "closed"], clipboard: ["on", "keep", "remember", "clearOnLock", "maxMb"], messages: ["song", "timer", "battery", "notices", "nameOnly"], clock: ["hours", "seconds", "date"], weather: ["on", "units"], home: ["on", "after"], screentime: ["on"] };
for (const [k, all] of Object.entries(nested)) for (const x of all) assert.ok(setup.includes(`["${k}", "${x}"]`), `notch.${k}.${x} cannot be set any more`);

console.log(`search: ${rows.length} rows, ${index.length - rows.length} section titles indexed; queries PASS`);
