// The release checklist: refuses until the weather contact is a real one.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { checklist, contactProblem } from "../release/checklist.mjs";

for (const bad of ["", "PLACEHOLDER-FILL-IN-BEFORE-RELEASE\n", "somebody", "two words", "https://a.example.com/", "http://dream.app", "x@example.org", "someone@gmail.com", "1+x@users.noreply.github.com", "https://dream.app\r\nX: 1", "hi@d\u00e9am.app"]) assert(contactProblem(bad), `accepted: ${bad}`);
for (const good of ["https://dream-ui.app/contact", "support@dream-ui.app\n"]) assert.equal(contactProblem(good), "", good);
assert(contactProblem("https://dream-ui.app/zorbl", ["zorbl"]), "a personal word is refused");
const text = readFileSync(new URL("../../app/src-tauri/data/weather-contact.txt", import.meta.url), "utf8");
assert.equal(checklist().length > 0, contactProblem(text) !== "", "the checklist and the file agree");
const sh = readFileSync(new URL("../dev/release.sh", import.meta.url), "utf8");
assert(sh.indexOf("release/checklist.mjs") > 0 && sh.indexOf("release/checklist.mjs") < sh.indexOf("tauri build"), "release.sh asks first");
console.log(`release checklist: PASS (${checklist().length ? "blocked until the weather contact is filled in" : "ready"})`);
