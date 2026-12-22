// checklist.mjs: what must be true before anything is released. Changes nothing.
//
//   node scripts/release/checklist.mjs
//
// Asked by scripts/dev/release.sh (before it publishes) and by
// scripts/store/build.mjs (a warning: a package to try out may be built).
// The rest of the list, for people: docs/STORE-READINESS.md.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (f) => (existsSync(new URL(`../../${f}`, import.meta.url)) ? readFileSync(new URL(`../../${f}`, import.meta.url), "utf8") : "");
const PRIVATE_MAIL = /@(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|proton|protonmail|pm|gmx|aol|zoho|mail|yandex|qq|163)\.|users\.noreply\.github\.com/i;

/** Why the weather contact cannot be released with; "" when it can. */
export function contactProblem(text, personal = []) {
  const c = text.trim();
  if (!c || /placeholder/i.test(c)) return "is still the placeholder";
  if (/\s/.test(c) || !/^[\x21-\x7e]+$/.test(c)) return "must be one web address or one e-mail address";
  if (!/^https:\/\/[^/@]+\.[^/@]+/.test(c) && !/^[^@/:]+@[^@/:]+\.[a-z]{2,}$/i.test(c)) return "must be an https web page or an e-mail address";
  if (/example\.(com|org|net)/i.test(c)) return "is an example address";
  if (PRIVATE_MAIL.test(c) || personal.some((p) => c.toLowerCase().includes(p))) return "looks like a private address; use one of the product";
  return "";
}

export function checklist() {
  const personal = read(".ship-denylist").split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => l.toLowerCase());
  const todo = [];
  const contact = contactProblem(read("app/src-tauri/data/weather-contact.txt"), personal);
  if (contact) todo.push(`Weather contact ${contact}. MET Norway asks for one. Put it in app/src-tauri/data/weather-contact.txt: a web page or an e-mail address of the product, not a private one.`);
  return todo;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const todo = checklist();
  for (const t of todo) console.error(`release checklist: BLOCKED: ${t}`);
  if (todo.length) process.exit(1);
  console.log("release checklist: ready");
}
