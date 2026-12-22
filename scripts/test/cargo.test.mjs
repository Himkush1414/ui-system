// One list of Windows features for all our programs, or the build folder fills
// the disk with copies of that library (Cargo.toml, docs/BUGS.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const at = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const root = at("Cargo.toml");
const members = [...root.match(/^members = \[(.*)\]/m)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
assert.ok(members.length >= 4);
let users = 0;
for (const m of members) {
  const own = at(`${m}/Cargo.toml`);
  const part = own.match(/^\[dependencies\.windows\]\n([^[]*)/m);
  assert.ok(!/^windows\s*=/m.test(own), `${m}: windows belongs in the workspace's list`);
  if (!part) continue;
  users++;
  assert.equal(part[1].trim().split("\n")[0], "workspace = true", m);
  assert.ok(!/features|version/.test(part[1]), `${m}: no features of its own for windows`);
}
const list = [...root.match(/\[workspace\.dependencies\.windows\][\s\S]*?features = \[([\s\S]*?)\]/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
assert.deepEqual(list, [...new Set(list)].sort(), "sorted, each once");
assert.match(root, /\[profile\.dev\.package\."\*"\]\ndebug = false/, "no debug info for dependencies");
console.log(`cargo: ${users} programs share one list of ${list.length} Windows features PASS`);
