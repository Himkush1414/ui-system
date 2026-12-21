// Third-party licence notices for everything that ships in the app: the Rust
// crates linked into the Windows build, the npm packages bundled into the
// pages, and code ported from other projects (scripts/audit/ported/*.txt).
// Writes THIRD_PARTY_NOTICES.txt. Fails on a licence that is not on the
// allowed list below (GPL, AGPL and LGPL never are).
//   node scripts/audit/licences.mjs           write the file
//   node scripts/audit/licences.mjs --check   fail if the file is out of date
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const OUT = join(root, "THIRD_PARTY_NOTICES.txt");
const ALLOWED = new Set([
  "MIT", "MIT-0", "Apache-2.0", "Apache-2.0 WITH LLVM-exception", "BSD-2-Clause", "BSD-3-Clause", "0BSD", "ISC", "Zlib",
  "Unlicense", "CC0-1.0", "Unicode-3.0", "OFL-1.1", "MPL-2.0", "BSL-1.0",
]);
// Which one is taken when a package offers a choice.
const PREFER = ["MIT", "MIT-0", "Zlib", "BSD-3-Clause", "0BSD", "Apache-2.0", "Unlicense", "CC0-1.0"];

/** "(MIT OR Apache-2.0) AND Unicode-3.0" -> ["MIT", "Unicode-3.0"], or null if not allowed. */
export function choose(expression) {
  const parts = expression.replace(/[()]/g, "").split(/ AND /);
  const taken = [];
  for (const part of parts) {
    const options = part.split(/ OR |\s*\/\s*/).map((s) => s.trim());
    const ok = options.filter((o) => ALLOWED.has(o));
    if (!ok.length) return null;
    taken.push(PREFER.find((p) => ok.includes(p)) ?? ok[0]);
  }
  return [...new Set(taken)];
}

/** The licence files in a package folder that match the licences taken. */
function texts(dir, taken) {
  const files = readdirSync(dir).filter((f) => /^(licen[sc]e|copying|copyright|unlicense|notice)/i.test(f) && !/\.(rs|html)$/i.test(f));
  const named = { MIT: /mit/i, "Apache-2.0": /apache/i, Zlib: /zlib/i, "BSD-3-Clause": /bsd/i, Unlicense: /unlicense/i };
  const special = files.filter((f) => Object.values(named).some((r) => r.test(f)));
  const pick = files.filter((f) => !special.includes(f) || taken.some((t) => named[t]?.test(f)));
  return pick
    .map((f) => join(dir, f))
    .filter((p) => { try { return readFileSync(p).length > 40; } catch { return false; } })
    .map((p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trim());
}

function rustPackages() {
  const r = spawnSync("cargo", ["metadata", "--format-version", "1", "--filter-platform", "x86_64-pc-windows-msvc"], {
    cwd: root, encoding: "utf8", maxBuffer: 1 << 28,
  });
  if (r.status !== 0) throw new Error(`cargo metadata failed: ${r.stderr || r.error}`);
  const meta = JSON.parse(r.stdout);
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  // Only what is linked in: normal dependencies, not build scripts or tests.
  const seen = new Set();
  const walk = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) walk(d.pkg);
  };
  meta.workspace_members.forEach(walk);
  return [...seen].map((id) => byId.get(id)).filter((p) => p.source).map((p) => ({
    kind: "Rust crate", name: p.name, version: p.version, licence: p.license ?? "", dir: dirname(p.manifest_path),
    url: p.repository ?? `https://crates.io/crates/${p.name}`, authors: p.authors.map((a) => a.replace(/\s*<[^>]*>/, "")),
  }));
}

function npmPackages() {
  const lock = JSON.parse(readFileSync(join(root, "app/package-lock.json"), "utf8")).packages;
  const out = [];
  for (const [path, p] of Object.entries(lock)) {
    const name = path.split("node_modules/").pop();
    // Tailwind is a build tool, but its base styles end up in our stylesheet.
    if (!path || p.optional || p.peer || (p.dev && name !== "tailwindcss")) continue;
    const dir = join(root, "app", path);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    let repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
    if (repo && /^[\w.-]+\/[\w.-]+$/.test(repo)) repo = `https://github.com/${repo}`; // npm's short form
    out.push({
      kind: "npm package", name, version: p.version, licence: pkg.license ?? "", dir,
      url: (repo ?? `https://www.npmjs.com/package/${name}`).replace(/^git\+/, "").replace(/\.git$/, ""),
      authors: [typeof pkg.author === "string" ? pkg.author.replace(/\s*<[^>]*>/, "") : pkg.author?.name].filter(Boolean),
    });
  }
  return out;
}

export function build() {
  const all = [...rustPackages(), ...npmPackages()].sort((a, b) => a.name.localeCompare(b.name, "en") || a.version.localeCompare(b.version));
  const bad = [];
  const groups = new Map(); // licence text -> packages
  for (const p of all) {
    p.taken = choose(p.licence);
    if (!p.taken) { bad.push(`${p.name} ${p.version}: "${p.licence}"`); continue; }
    const found = texts(p.dir, p.taken);
    // No file in the package: say so, name the authors, and point at the
    // standard text (MIT is spelled out because it asks for the text itself).
    if (!found.length) {
      const who = p.authors.join(", ") || `the ${p.name} authors`;
      found.push(p.taken.includes("MIT")
        ? readFileSync(join(root, "scripts/audit/mit.txt"), "utf8").trim().replace("<HOLDER>", who)
        : `Licensed under ${p.taken.join(" AND ")} by ${who}. Full text: https://spdx.org/licenses/${p.taken[0]}.html`);
    }
    for (const t of found) groups.set(t, [...(groups.get(t) ?? []), p]);
  }
  if (bad.length) throw new Error(`licences not on the allowed list:\n  ${bad.join("\n  ")}`);

  const line = "=".repeat(78);
  const out = [
    "THIRD-PARTY NOTICES", "",
    "This app contains or is built from the work of others, listed here with their",
    "licences. Made by scripts/audit/licences.mjs; do not edit by hand.", "",
    "Packages under MPL-2.0 are used unmodified; their source is at the address given.", "",
  ];
  const ported = join(root, "scripts/audit/ported");
  if (existsSync(ported)) for (const f of readdirSync(ported).filter((f) => f.endsWith(".txt")).sort()) {
    out.push(line, readFileSync(join(ported, f), "utf8").replace(/\r\n/g, "\n").trim(), "");
  }
  out.push(line, "PACKAGES", "");
  for (const p of all) out.push(`${p.name} ${p.version} (${p.kind}), ${p.taken.join(" AND ")}`, `    ${p.url}`);
  out.push("");
  for (const [text, pkgs] of groups) out.push(line, `Applies to: ${[...new Set(pkgs.map((p) => `${p.name} ${p.version}`))].join(", ")}`, "", text, "");
  return { text: `${out.join("\n").trimEnd()}\n`, count: all.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { text, count } = build();
  if (process.argv.includes("--check")) {
    const now = existsSync(OUT) ? readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") : "";
    if (now !== text) { console.log("licences: THIRD_PARTY_NOTICES.txt is out of date; run node scripts/audit/licences.mjs"); process.exit(1); }
    console.log(`licences: ${count} packages, all on allowed licences, notices up to date PASS`);
  } else {
    writeFileSync(OUT, text);
    console.log(`licences: wrote THIRD_PARTY_NOTICES.txt (${count} packages, ${Math.round(text.length / 1024)} KB)`);
  }
}
