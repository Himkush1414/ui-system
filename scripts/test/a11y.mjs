// Can everybody read and reach it? Every page of Settings and of the notch, in
// dark and light, in Edge without a window (nothing appears on the screen, the
// app does not run): each control must have a name, each text enough contrast.
// The rules: pages/a11y.js. Run by scripts/dev/check.sh.
//
//   node scripts/test/a11y.mjs      (Windows' node, for Edge)
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const shots = fileURLToPath(new URL("../readme/web-shots.mjs", import.meta.url));
const rules = fileURLToPath(new URL("pages/a11y.js", import.meta.url));
const out = mkdtempSync(join(tmpdir(), "dream-a11y-"));
let [bad, seen, runs] = [0, 0, 0];
try {
  for (const [view, size, scene] of [["settings", "900x800", "settings~"], ["showcase", "1000x420", "notch~&notch=open&tab=music&cfg=notch.look:auto"]]) {
    const args = [shots, "--view", view, "--out", out, "--dist", join(out, "dist"), "--size", size, "--modes", "dark,light", "--wait", "1200", "--then-file", rules, scene];
    if (!runs) args.push("--build");
    const text = execFileSync(process.execPath, args, { encoding: "utf8", timeout: 90_000 });
    const found = text.split(/\r?\n/).filter((l) => l.includes('{"seen"')).map((l) => JSON.parse(l.slice(l.indexOf('{"seen"'))));
    if (found.length !== 2) throw new Error(`${view}: the pages did not answer\n${text}`);
    found.forEach((r, i) => {
      runs++;
      seen += r.seen;
      if (r.seen < 40) throw new Error(`${view}: only ${r.seen} controls seen`);
      for (const p of r.problems) console.log(`  FAIL ${view}, ${["dark", "light"][i]}: ${p}`);
      bad += r.problems.length;
    });
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
console.log(bad ? `a11y: ${bad} FAIL` : `a11y: PASS (${seen} controls, dark and light)`);
process.exit(bad ? 1 : 0);
