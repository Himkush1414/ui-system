// Search launcher, pure parts: the calculator (never evaluates code), the
// ranking, the settings index it shares with Settings, and the page names.
//   node scripts/test/launcher.test.mjs      (Node 22.18+ runs .ts directly)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calc, formatNumber } from "../../app/src/lib/calc.ts";
import { rankLauncher, score } from "../../app/src/lib/launcherRank.ts";
import { buildIndex } from "../../app/src/lib/searchIndex.ts";
import { WINDOWS_SETTINGS } from "../../app/src/lib/winSettings.ts";

// Calculator
const eq = (s, v) => assert.equal(calc(s), v, s);
eq("1+2", 3); eq("2*3+4", 10); eq("2*(3+4)", 14); eq("2^10", 1024); eq("2^3^2", 512);
eq("10/4", 2.5); eq("-3+5", 2); eq("50%*200", 100); eq("1,5*2", 3); eq("3 x 4", 12);
assert.equal(formatNumber(calc("0.1+0.2")), "0.3");
for (const s of ["42", "abc", "1+", "(1+2", "alert(1)", "1+2;", "process.exit()", "", "+", "1/0"]) assert.equal(calc(s), null, `not a sum: ${s}`);

// Ranking
assert.ok(score("Visual Studio Code", "vsc") > 0, "initials");
assert.ok(score("Notepad", "note") > score("Sticky Notes", "note"), "start of name first");
assert.equal(score("Calculator", "xyz"), 0);
const apps = [
  { name: "Notepad", target: "shell:AppsFolder\\n" },
  { name: "Sticky Notes", target: "shell:AppsFolder\\s" },
  { name: "Visual Studio Code", target: "shell:AppsFolder\\v" },
  { name: "Calculator", target: "shell:AppsFolder\\c" },
];
const src = readFileSync(new URL("../../app/src/views/Settings.tsx", import.meta.url), "utf8");
const ui = buildIndex(src);
const pages = { home: "Home", general: "General", dock: "Dock", topbar: "Top Bar", appearance: "Appearance", about: "About" };
let r = rankLauncher("note", apps, ui, WINDOWS_SETTINGS, pages);
assert.equal(r[0].title, "Notepad"); assert.equal(r[0].kind, "app");
r = rankLauncher("bluetooth", apps, ui, WINDOWS_SETTINGS, pages);
assert.ok(r.some((x) => x.kind === "windows" && x.target === "ms-settings:bluetooth"), "Windows page found");
r = rankLauncher("magnification", apps, ui, WINDOWS_SETTINGS, pages);
assert.ok(r.some((x) => x.kind === "setting" && x.page === "dock"), "UI setting found");
assert.equal(rankLauncher("   ", apps, ui, WINDOWS_SETTINGS, pages).length, 0);
assert.ok(WINDOWS_SETTINGS.every((w) => /^ms-settings:[a-z-]+$/.test(w.uri)), "only plain ms-settings links");

// The launcher's page names match the Settings sidebar.
const names = readFileSync(new URL("../../app/src/lib/settingsSearch.ts", import.meta.url), "utf8");
for (const m of src.matchAll(/\{ id: "(\w+)", label: "([^"]+)", color:/g)) assert.ok(names.includes(`${m[1]}: "${m[2]}"`), `page name ${m[1]}`);
console.log("launcher: calculator, ranking and page names PASS");
