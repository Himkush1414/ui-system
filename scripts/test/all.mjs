// `npm test` (from app/): every Node test in scripts/test (*.test.mjs) and the
// docs-in-sync and icon checks, one line each. None of them touches Windows. The Rust
// side is `cargo test --workspace`; scripts\test\pure.ps1 runs both.
import { readdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const runs = readdirSync(here)
  .filter((f) => f.endsWith(".test.mjs"))
  .sort()
  .map((f) => [f, [here + f]]);
runs.push(["docs", [fileURLToPath(new URL("../docs/features.mjs", import.meta.url)), "--check"]]);
runs.push(["icons", [fileURLToPath(new URL("../icons/build.mjs", import.meta.url)), "--check"]]);

// Side by side, a few at a time; told in their order.
const failed = [];
const told = [];
const one = (args) =>
  new Promise((done) => {
    const c = spawn(process.execPath, args);
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => done([code, out.trim().split(/\r?\n/)]));
  });
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(6, Math.max(2, availableParallelism() - 2)) }, async () => {
    while (next < runs.length) {
      const i = next++;
      const [name, args] = runs[i];
      const [code, lines] = await one(args);
      if (code) failed.push(name);
      told[i] = code ? `  FAIL ${name}\n${lines.slice(0, 12).map((l) => `    ${l}`).join("\n")}` : `  ${lines.at(-1)}`;
    }
  }),
);
console.log(told.join("\n"));
console.log(failed.length ? `npm test: FAILED (${failed.join(", ")})` : `npm test: all ${runs.length} PASS`);
process.exit(failed.length ? 1 : 0);
