// Free and Pro: nothing is locked today; when selling begins only Pro names ask
// for a licence, and a trial ends by itself. The Store build names no installer.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { PRO, SELLING, allowed } = await import("../../app/src/lib/plan.ts");
let bad = 0;
const is = (what, ok) => ok || (bad++, console.log(`  plan: FAIL ${what}`));
is("nothing is sold yet", SELLING === false);
for (const f of PRO) {
  is(`${f} is open now`, allowed(f, { pro: false }, 0));
  is(`${f} asks for Pro once selling`, !allowed(f, { pro: false }, 10, true));
  is(`${f} with Pro`, allowed(f, { pro: true }, 10, true));
  is(`${f} in the trial`, allowed(f, { pro: false, trialUntil: 11 }, 10, true) && !allowed(f, { pro: false, trialUntil: 10 }, 10, true));
}
is("an unknown name is never locked", allowed("safety.off", { pro: false }, 0, true));
// Safety, privacy and accessibility are never for sale.
is("no safety for sale", !PRO.some((f) => /safe|restore|privacy|access|off$/.test(f)));

const manifest = readFileSync(join(root, "packaging/store/AppxManifest.xml"), "utf8");
const caps = [...manifest.matchAll(/Capability Name="([^"]+)"/g)].map((m) => m[1]).sort();
is(`capabilities are the justified ones (${caps})`, caps.join() === "internetClient,radios,runFullTrust,userNotificationListener");
const doc = readFileSync(join(root, "docs/STORE_READINESS.md"), "utf8");
for (const c of caps) is(`${c} is justified in STORE_READINESS.md`, doc.includes(`\`${c}\``));
is("starts with Windows only when asked", /StartupTask[^>]*Enabled="false"/.test(manifest));
is("same task name in the app", readFileSync(join(root, "app/src-tauri/src/autostart.rs"), "utf8").includes(manifest.match(/TaskId="(\w+)"/)[1]));
const listing = readFileSync(join(root, "packaging/store/listing/en-us.md"), "utf8");
const terms = listing.split("**Search terms**")[1].split("\n\n")[1].split(",");
is(`at most seven search terms (${terms.length})`, terms.length <= 7);
is("features fit", [...listing.matchAll(/^- (.+)$/gm)].every((m) => m[1].length <= 200) && listing.match(/^- /gm).length <= 20);
is("no other company's names in the listing", !/\b(apple|mac|macos|iphone|dynamic island|pixelperch)\b/i.test(listing));
console.log(`plan: ${PRO.length} Pro names, ${caps.length} capabilities, listing within limits ${bad ? "FAIL" : "PASS"}`);
process.exit(bad ? 1 : 0);
