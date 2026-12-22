// The notch's quick actions: a fixed list. Whatever the settings hold, a button
// can only be one of these, and every one of them exists on the other side.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUICK, QUICK_GROUPS, QUICK_MAX, quickList, quickOf } from "../../app/src/lib/quick.ts";
import { countdown, POWER, WAIT_MS } from "../../app/src/lib/power.ts";
import { MODULES } from "../../app/src/lib/modules.ts";

const file = (p) => readFileSync(new URL(`../../app/${p}`, import.meta.url), "utf8");
const actions = file("src-tauri/src/system/actions.rs");
const own = file("src-tauri/src/quick.rs");
const settings = file("src/views/Settings.tsx");
const icons = file("src/lib/iconShapes.ts");

assert.equal(new Set(QUICK.map((q) => q.id)).size, QUICK.length, "ids are unique");
for (const q of QUICK) {
  assert.ok(QUICK_GROUPS.includes(q.group) && q.label.length < 40, q.id);
  assert.ok(icons.includes(`"${q.icon}":`) || icons.includes(`  ${q.icon}:`), `${q.id}: no icon ${q.icon}`);
  const w = q.way;
  if (w.sys) assert.ok(actions.includes(`"${w.sys}" =>`), `${q.id}: Windows action ${w.sys} does not exist`);
  else if (w.own) assert.ok(own.includes(`"${w.own}" => Own::`), `${q.id}: ${w.own} does not exist`);
  else if (w.module) assert.ok(MODULES.some((m) => m.id === w.module && m.built), q.id);
  else if (w.page) assert.ok(settings.includes(`{ id: "${w.page}", label:`), q.id);
  else if (w.power) assert.ok(POWER.some((p) => p.id === w.power) && actions.includes(`"${w.power}" =>`), q.id);
  else assert.ok(["off", "focus", "mic", "play"].includes(w.notch), q.id);
}
// What ends the session of the person or of the app asks first.
for (const id of ["off", "restore"]) assert.ok(quickOf(id).sure, id);
// The PC's own power: only through the five seconds, never straight away.
for (const id of ["restart", "shutdown", "signout", "sleep"]) assert.ok(quickOf(id).way.power === id && !QUICK.some((q) => q.way.sys === id), id);
assert.deepEqual([0, 1, 999, 1000, 4000, 4999].map((ms) => countdown(ms, 100).left), [5, 5, 5, 4, 1, 1]);
assert.equal(countdown(WAIT_MS, 100), "go");
assert.equal(countdown(WAIT_MS + 60_000, 60_000), "cancel", "after the PC slept nothing is done");
assert.equal(countdown(-5, 100), "cancel", "nor when the clock was set back");

// Anything else in the settings is dropped: commands, paths, wrong types.
for (const bad of [null, undefined, "snip", 7, {}, [["snip"]], ["cmd /c calc", "C:\\\\x.exe", "https://example.org", "__proto__", "constructor", 3, null, { id: "snip" }]]) assert.deepEqual(quickList(bad), [], JSON.stringify(bad));
assert.deepEqual(quickList(["snip", "nope", "snip", "off"]).map((q) => q.id), ["snip", "off"]);
assert.equal(quickList(QUICK.map((q) => q.id)).length, QUICK_MAX);
console.log(`quick actions: ${QUICK.length} on the list, nothing else gets through, PASS`);
