// docs/FEATURES.md and the README's module list, made from the app's own
// module list (app/src/lib/modules.ts) and quick styles (moduleStyles.ts), so
// they say exactly what the app has.
//
//   node scripts/docs/features.mjs           write both
//   node scripts/docs/features.mjs --check   exit 1 if either is out of date
import { readFileSync, writeFileSync } from "node:fs";
import { CATEGORIES, MODULES, PRESETS, presetModules, isOn } from "../../app/src/lib/modules.ts";
import { STYLES } from "../../app/src/lib/moduleStyles.ts";

const root = new URL("../../", import.meta.url);
const name = (id) => MODULES.find((m) => m.id === id)?.name ?? id;
const taskbar = (m) => (m.taskbar === "option" ? "Only with its own option, **Replace the Windows taskbar** (off for new installs)" : "Never");
const status = (m) => (!m.built ? (m.id === "launcher" ? "Coming next" : "Coming later") : ["launcher", "notch", "wallpaper"].includes(m.id) ? "Off by default" : "Built");

function features() {
  const out = [];
  out.push("# Features", "");
  out.push("<!-- Made by scripts/docs/features.mjs from app/src/lib/modules.ts. Edit there, then run it. -->", "");
  out.push(
    "Every feature of Dream UI is a module with its own On/Off switch, a quick style",
    "choice on its Home card, and its full options on its Settings page. Any",
    "combination works. Only the Dock, and only with its own **Replace the",
    "Windows taskbar** option, ever hides the Windows taskbar; with the Dock off",
    "the taskbar is never touched. Turning a module off removes everything it",
    "made (windows, hooks, watchers), and turning Dream UI off puts Windows back",
    "exactly as it was.",
    "",
  );
  out.push("| Module | Category | Status | Touches the taskbar |", "|---|---|---|---|");
  for (const m of MODULES) out.push(`| ${m.name} | ${m.category} | ${status(m)} | ${m.taskbar === "option" ? "Only with its option" : "Never"} |`);
  out.push("");
  out.push("## Presets", "", "One click on Home (or in the first-run setup) sets every module; **Undo** puts the previous set back.", "");
  for (const p of PRESETS) {
    const on = MODULES.filter((m) => isOn(presetModules(p.id), m.id)).map((m) => m.name);
    out.push(`* **${p.name}:** ${p.summary} Modules on: ${on.join(", ") || "none"}.`);
  }
  out.push("* **Custom:** any other combination, chosen one by one.", "");
  for (const c of CATEGORIES) {
    const mods = MODULES.filter((m) => m.category === c);
    if (!mods.length) continue;
    out.push(`## ${c}`, "");
    for (const m of mods) {
      out.push(`### ${m.name}`, "");
      out.push(m.summary, "");
      out.push(`* **Status:** ${status(m)}.`);
      out.push(`* **Touches the Windows taskbar:** ${taskbar(m)}.`);
      if (m.needs?.length) out.push(`* **Shows inside:** ${m.needs.map(name).join(" and ")} (it waits while that is off).`);
      const st = STYLES[m.id];
      if (st) out.push(`* **Quick style on its card (${st.label}):** ${st.options.map((o) => o.name).join(", ")}.`);
      out.push("* **Options:**");
      for (const o of m.options) out.push(`  * ${o}`);
      out.push("");
    }
  }
  return out.join("\n");
}

function readmeSection() {
  const out = ["<!-- modules:start (made by scripts/docs/features.mjs; details in docs/FEATURES.md) -->", ""];
  out.push("| Module | What it does | Touches the taskbar |", "|---|---|---|");
  for (const m of MODULES) {
    const what = m.built ? m.summary : `${m.summary.replace(/ Coming (later|next)\.$/, "")} *(coming ${m.id === "launcher" ? "next" : "later"})*`;
    out.push(`| **${m.name}** | ${what} | ${m.taskbar === "option" ? "Only with its own option" : "Never"} |`);
  }
  out.push("", "<!-- modules:end -->");
  return out.join("\n");
}

const check = process.argv.includes("--check");
let stale = [];
const featuresPath = new URL("docs/FEATURES.md", root);
const want = features() + "\n";
let have = "";
try {
  have = readFileSync(featuresPath, "utf8");
} catch {}
if (have !== want) check ? stale.push("docs/FEATURES.md") : writeFileSync(featuresPath, want);

const readmePath = new URL("README.md", root);
const readme = readFileSync(readmePath, "utf8");
const re = /<!-- modules:start[\s\S]*?<!-- modules:end -->/;
if (!re.test(readme)) {
  console.error("README.md has no <!-- modules:start --> ... <!-- modules:end --> markers");
  process.exit(1);
}
const next = readme.replace(re, readmeSection());
if (next !== readme) check ? stale.push("README.md") : writeFileSync(readmePath, next);

if (check && stale.length) {
  console.error(`out of date: ${stale.join(", ")} (run node scripts/docs/features.mjs)`);
  process.exit(1);
}
console.log(check ? "features: docs in sync with the app PASS" : "features: wrote docs/FEATURES.md and the README module list");
