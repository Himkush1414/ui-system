// Known-vulnerability check for every dependency, Rust and npm, against OSV
// (osv.dev, which carries the RustSec advisories `cargo audit` uses and the
// GitHub advisories `npm audit` uses). Sends only public package names and
// versions. Exit 1 if any advisory applies that is not listed, with a reason,
// in scripts/audit/accepted.json.
//   node scripts/audit/osv.mjs
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

const pkgs = [];
for (const block of read("Cargo.lock").split("[[package]]").slice(1)) {
  const name = block.match(/^name = "([^"]+)"/m)?.[1];
  const version = block.match(/^version = "([^"]+)"/m)?.[1];
  const source = block.match(/^source = "([^"]+)"/m)?.[1] ?? "";
  if (name && version && source.startsWith("registry+")) pkgs.push({ ecosystem: "crates.io", name, version });
}
const lock = JSON.parse(read("app/package-lock.json"));
for (const [path, p] of Object.entries(lock.packages ?? {})) {
  if (!path || !p.version || p.link) continue;
  pkgs.push({ ecosystem: "npm", name: path.split("node_modules/").pop(), version: p.version, dev: !!p.dev });
}
const accepted = JSON.parse(read("scripts/audit/accepted.json"));

// An advisory accepted because its crate is not in the Windows build is
// accepted only while that is true: cargo is asked every time.
function inWindowsBuild(crate) {
  const r = spawnSync("cargo", ["tree", "--workspace", "--target", "x86_64-pc-windows-msvc", "--prefix", "none"], {
    cwd: fileURLToPath(root), encoding: "utf8", maxBuffer: 1 << 26,
  });
  if (r.status !== 0) throw new Error(`cargo tree failed: ${r.stderr || r.error}`);
  return r.stdout.split(/\r?\n/).some((l) => l.startsWith(`${crate} v`));
}
for (const [id, a] of Object.entries(accepted)) {
  if (a.notInWindowsBuild && inWindowsBuild(a.notInWindowsBuild)) {
    console.log(`  ${id}: ${a.notInWindowsBuild} is now in the Windows build, no longer accepted`);
    delete accepted[id];
  }
}

const found = [];
for (let i = 0; i < pkgs.length; i += 500) {
  const batch = pkgs.slice(i, i + 500);
  const res = await fetch("https://api.osv.dev/v1/querybatch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ queries: batch.map((p) => ({ package: { ecosystem: p.ecosystem, name: p.name }, version: p.version })) }),
  });
  if (!res.ok) throw new Error(`osv.dev answered ${res.status}`);
  const { results } = await res.json();
  results.forEach((r, k) => {
    for (const v of r.vulns ?? []) found.push({ ...batch[k], id: v.id });
  });
}
// Details (summary, informational or not) for what was found.
for (const f of found) {
  const v = await (await fetch(`https://api.osv.dev/v1/vulns/${f.id}`)).json();
  f.summary = v.summary ?? v.details?.split("\n")[0] ?? "";
  f.informational = v.database_specific?.informational ?? null;
}
const crates = pkgs.filter((p) => p.ecosystem === "crates.io").length;
console.log(`osv: ${crates} Rust crates, ${pkgs.length - crates} npm packages checked`);
let open = 0;
for (const f of found) {
  const why = accepted[f.id]?.why;
  const tag = f.informational ? ` [${f.informational}]` : "";
  console.log(`  ${why ? "accepted" : "OPEN    "} ${f.id} ${f.ecosystem}/${f.name} ${f.version}${f.dev ? " (dev only)" : ""}${tag}: ${f.summary}${why ? ` -- ${why}` : ""}`);
  if (!why) open++;
}
console.log(open ? `osv: ${open} open advisory(ies)` : "osv: no open advisories PASS");
process.exit(open ? 1 : 0);
