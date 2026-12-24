// The Agents tab's words and order (app/src/lib/agents.ts). Invented projects.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keep, projectsOf, summary, when } from "../../app/src/lib/agents.ts";
const a = { running: true, projects: [{ name: "One", ago: 4, place: "" }, { name: "Two", ago: 119, place: "" }, { name: "Three", ago: 121, place: "Ubuntu" }] };
assert.deepEqual(projectsOf(a).map((p) => p.active), [true, true, false]);
assert.deepEqual(projectsOf(a, 3).map((p) => p.active), [true, false, false], "time goes on between two looks");
assert.deepEqual(summary(projectsOf(a)), { title: "3 projects", text: "2 active, 1 idle" });
assert.deepEqual(summary(projectsOf({ ...a, projects: a.projects.slice(2) })), { title: "1 project", text: "1 idle" });
assert.deepEqual(projectsOf(null), []);
assert.deepEqual([3, 42, 61, 3599, 7300].map(when), ["just now", "42 s ago", "1 min ago", "59 min ago", "2 h ago"]);
assert.equal(keep("Ubuntu/Three", projectsOf(a)), 2);
assert.equal(keep("/gone", projectsOf(a)), 0);
// What it may do, held to the letter: it opens, writes and logs nothing.
const rust = readFileSync(new URL("../../app/src-tauri/src/agents.rs", import.meta.url), "utf8").split("#[cfg(test)]")[0].replace(/^\s*\/\/.*$/gm, "");
for (const no of ["File::", "fs::read(", "read_to_string", "fs::write", "OpenOptions", "OpenProcess", "TerminateProcess", "SendInput", "log::", "println", "remove_", "create_dir", "settings.json", "emit("]) assert.ok(!rust.includes(no), `agents.rs has ${no}`);
assert.equal(rust.match(/Command::new/g).length, 1, "only Windows' list of running Linuxes is asked");
console.log("agents: active, idle, order kept; opens, writes and logs nothing PASS");
