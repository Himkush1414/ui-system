// The Microsoft Store flavour: builds it, lays the package out, packs it with
// Windows' own library (tools/uis-pack) and reads it back. Nothing is signed
// or installed. Output: target/store-package/ (never committed).
//
//   node scripts/store/build.mjs [--debug] [--layout-only]
//
// Checks on the way: no installer or updater text in the package, only the
// files we expect, and the four-part version ends in 0 (the Store's rule).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checklist } from "../release/checklist.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const debug = process.argv.includes("--debug");
const target = join(root, "target", "store");
const out = join(root, "target", "store-package");
const layout = join(out, "layout");
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { stdio: "inherit", cwd: root, ...opt });
const fail = (m) => {
  console.error(`store: ${m}`);
  process.exit(1);
};

for (const t of checklist()) console.warn(`store: NOT FOR UPLOAD YET: ${t}`);

const env = { ...process.env, VITE_FLAVOUR: "store", CARGO_TARGET_DIR: target };
const profile = debug ? [] : ["--release"];
run("cargo", ["build", "-p", "ui-system-watchdog", ...profile], { env });
run(process.execPath, [join(root, "app/node_modules/@tauri-apps/cli/tauri.js"), "build", "--no-bundle", ...(debug ? ["--debug"] : []), "--features", "store"], { env, cwd: join(root, "app") });
run("cargo", ["build", "-p", "uis-pack"], { env });

const bin = join(target, debug ? "debug" : "release");
// Our own earlier output only.
if (existsSync(out)) rmSync(out, { recursive: true });
mkdirSync(layout, { recursive: true });
for (const f of ["ui-system.exe", "ui-system-watchdog.exe"]) cpSync(join(bin, f), join(layout, f));
cpSync(join(root, "themes"), join(layout, "themes"), { recursive: true });
for (const f of ["LICENSE", "THIRD_PARTY_NOTICES.txt", "PRIVACY.md"]) if (existsSync(join(root, f))) cpSync(join(root, f), join(layout, f));
cpSync(join(root, "packaging/store/Assets"), join(layout, "Assets"), { recursive: true });

const id = JSON.parse(readFileSync(join(root, "packaging/store/identity.json"), "utf8"));
if (!/^[1-9]\d*\.\d+\.\d+\.0$/.test(id.version)) fail(`version ${id.version}: must start above 0 and end in .0`);
const product = JSON.parse(readFileSync(join(root, "app/src-tauri/tauri.conf.json"), "utf8")).productName;
const xml = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const manifest = readFileSync(join(root, "packaging/store/AppxManifest.xml"), "utf8").replace(/\{\{(\w+)\}\}/g, (_, k) => xml(k === "product" ? product : id[k] ?? fail(`identity.json has no ${k}`)));
writeFileSync(join(layout, "AppxManifest.xml"), manifest);

// Nothing of the other flavour may be inside: no script to install or remove,
// no address to fetch an update from.
const exe = readFileSync(join(layout, "ui-system.exe"));
for (const s of ["raw.githubusercontent.com", "/releases/latest", "uninstall.ps1", "windhawk"]) {
  for (const enc of ["latin1", "utf16le"]) if (exe.includes(Buffer.from(s, enc))) fail(`the Store build still holds "${s}"`);
}
// Left out on purpose (docs/STORE-READINESS.md): no mouse hook of ours, no option
// to hide the taskbar anywhere in the pages.
if (exe.includes("SetWindowsHookExW")) fail("the Store build still has a mouse or keyboard hook");
// The pages are packed inside the program: read them where they were built.
const pages = join(root, "app/dist/assets");
const js = readdirSync(pages).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(pages, f), "utf8")).join("\n");
if (js.length < 100_000) fail("the built pages were not found");
for (const s of ["Replace the Windows taskbar with the Dock", "Grab the desktop to switch", "raw.githubusercontent.com", "uninstall.ps1"]) if (js.includes(s)) fail(`the Store pages still hold "${s}"`);
const names = [];
const walk = (d, p = "") => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f), `${p}${f}/`) : names.push(p + f)));
walk(layout);
const odd = names.filter((n) => /\.(exe|dll|ps1|bat|cmd|vbs|msi|js|py)$/i.test(n) && !["ui-system.exe", "ui-system-watchdog.exe"].includes(n));
if (odd.length) fail(`unexpected program files: ${odd.join(", ")}`);

if (process.argv.includes("--layout-only")) {
  console.log(`store: layout ready, ${names.length} files`);
} else {
  const pack = join(target, "debug", "uis-pack.exe");
  const msix = join(out, `${product.replaceAll(" ", "")}_${id.version}_x64.msix`);
  run(pack, ["pack", layout, msix]);
  const report = execFileSync(pack, ["check", msix], { encoding: "utf8" });
  console.log(report.split("\n").filter((l) => !l.startsWith("file ")).join("\n").trim());
  if (id.name.startsWith("Placeholder")) console.log("store: identity.json still holds placeholders (they come from Partner Center)");
  console.log(`store: PASS ${msix.slice(root.length + 1)}`);
}
