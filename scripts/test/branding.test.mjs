// The product's name has one home (productName in tauri.conf.json). The
// scripts people run on their own (install, uninstall) cannot read it, so
// their copy is compared here. Names that restore depends on must not change.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const name = JSON.parse(read("app/src-tauri/tauri.conf.json")).productName;

for (const p of ["scripts/install.ps1", "scripts/uninstall.ps1"]) {
  assert.equal(read(p).match(/^\s*\$Name = '([^']+)'/m)?.[1], name, `${p}: $Name is the product's name`);
}
assert.ok(read("app/index.html").includes(`<title>${name}</title>`), "page title");
assert.ok(read("app/src/lib/launcherRank.ts").includes(`"${name} settings"`), "launcher group");
assert.ok(read("README.md").includes(`alt="${name}:`), "README header");

// Never renamed: folders, registry values, process and shortcut ownership.
assert.ok(read("app/src-tauri/tauri.conf.json").includes('"identifier": "app.uisystem.desktop"'), "identifier");
assert.ok(read("app/src-tauri/Cargo.toml").includes('name = "ui-system"'), "process name");
assert.ok(read("watchdog/Cargo.toml").includes('name = "ui-system-watchdog"'), "watchdog name");
const install = read("scripts/install.ps1"), uninstall = read("scripts/uninstall.ps1");
for (const s of ["UISystem", "UISystemRecover", "UI.lnk", "UI System.lnk"]) {
  assert.ok(install.includes(s) && uninstall.includes(s), `install and uninstall still know "${s}"`);
}
// The installer (NSIS) and the script take away the same files of ours.
const setup = read("packaging/windows/installer.nsi");
const own = uninstall.match(/\$ownFiles = (.+)/)[1].match(/'[^']+'/g).map((x) => x.slice(1, -1));
assert.ok(own.length > 8 && own.concat("backup.json", "clipboard.bin", "screentime.json", "lyrics-folder.bin", "heartbeat", "watchdog.json").every((f) => setup.includes(`\\${f}"`)), "installer.nsi removes what uninstall.ps1 removes");
for (const s of ["UISystem", "UISystemRecover", "UISystemRecovery", '"UI"', '"UI System"', "Programs\\UISystem"]) assert.ok(setup.includes(s), `the installer still knows ${s}`);
assert.ok(/^RequestExecutionLevel user\r?$/m.test(setup) && /^SetCompress off\r?$/m.test(setup), "no administrator rights, nothing packed");
assert.ok(!/powershell|cmd\.exe|inetc|NSISdl|nsExec/i.test(setup), "the installer starts no shell and downloads nothing");
// What virus scanners distrust most, and nobody needs: not in the program either.
for (const f of ["app/src/views/Settings.tsx", "packaging/windows/release-notes.md"]) assert.ok(!/\|\s*iex|\birm\b/.test(read(f)), `${f}: no script piped from the internet`);
for (const t of ["light", "dark"]) {
  const svg = `assets/brand/readme-header-${t}.svg`;
  assert.ok(statSync(new URL(`../../${svg}`, import.meta.url)).size < 1.5e6, "header under 1.5 MB");
  assert.ok(!/<script|href="http/.test(read(svg)), "header has no scripts and loads nothing");
}
console.log(`branding: "${name}" everywhere, old technical names kept PASS`);
