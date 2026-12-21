// `npm test` (from app/): every Node test in scripts/test (*.test.mjs) and the
// docs-in-sync and icon checks, one line each. None of them touches Windows. The Rust
// side is `cargo test --workspace`; scripts\test\pure.ps1 runs both.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const runs = readdirSync(here)
  .filter((f) => f.endsWith(".test.mjs"))
  .sort()
  .map((f) => [f, [here + f]]);
runs.push(["docs", [fileURLToPath(new URL("../docs/features.mjs", import.meta.url)), "--check"]]);
runs.push(["icons", [fileURLToPath(new URL("../icons/build.mjs", import.meta.url)), "--check"]]);

let failed = [];
for (const [name, args] of runs) {
  const r = spawnSync(process.execPath, args, { encoding: "utf8" });
  const lines = `${r.stdout}${r.stderr}`.trim().split(/\r?\n/);
  if (r.status === 0) console.log(`  ${lines.at(-1)}`);
  else {
    failed.push(name);
    console.log(`  FAIL ${name}\n${lines.slice(0, 12).map((l) => `    ${l}`).join("\n")}`);
  }
}
console.log(failed.length ? `npm test: FAILED (${failed.join(", ")})` : `npm test: all ${runs.length} PASS`);
process.exit(failed.length ? 1 : 0);
