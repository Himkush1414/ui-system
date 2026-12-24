// Security rules that must never slip: the content security policy, the
// window permissions (least privilege), and no remote content or eval in the
// pages. Reads the files; touches nothing.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

// ---------------------------------------------------------------- CSP
const conf = JSON.parse(read("app/src-tauri/tauri.conf.json"));
const csp = Object.fromEntries(
  conf.app.security.csp
    .split(";")
    .map((d) => d.trim().split(/\s+/))
    .filter((d) => d[0])
    .map(([k, ...v]) => [k, v]),
);
assert.ok(csp["default-src"], "a default-src");
assert.deepEqual(csp["script-src"], ["'self'"], "scripts from the app only");
assert.deepEqual(csp["object-src"], ["'none'"]);
assert.deepEqual(csp["base-uri"], ["'none'"]);
for (const [k, v] of Object.entries(csp)) {
  assert.ok(!v.includes("'unsafe-eval'"), `${k}: no eval`);
  assert.ok(!v.includes("*"), `${k}: no wildcard`);
  for (const src of v) assert.ok(!/^https?:\/\/(?!(ipc|asset)\.localhost)/.test(src), `${k}: no remote origin (${src})`);
}
assert.ok(!(csp["script-src"] ?? []).includes("'unsafe-inline'"), "no inline scripts");
assert.ok(!conf.app.withGlobalTauri, "the Tauri API is not put on window");
const scope = conf.app.security.assetProtocol?.scope ?? [];
for (const s of scope) assert.ok(/^\$(LOCALDATA|APPDATA)\/UISystem\/\*\*$|^\$RESOURCE\/\*\*$/.test(s), `asset scope limited to UI's own folders: ${s}`);

// ---------------------------------------------------------------- capabilities
const capDir = new URL("app/src-tauri/capabilities/", root);
const caps = readdirSync(capDir).map((f) => JSON.parse(readFileSync(new URL(f, capDir), "utf8")));
const allowed = new Set([
  "core:event:default",
  "core:app:allow-version",
  "core:window:allow-close",
  "core:window:allow-minimize",
  "core:window:allow-toggle-maximize",
  "core:window:allow-internal-toggle-maximize",
  "core:window:allow-is-maximized",
  "core:window:allow-start-dragging",
  "core:window:allow-start-resize-dragging",
]);
const windowControls = [...allowed].filter((p) => p.startsWith("core:window:") || p === "core:app:allow-version");
for (const c of caps) {
  assert.ok(!c.remote, `${c.identifier}: no remote URLs get access`);
  for (const p of c.permissions) {
    const id = typeof p === "string" ? p : p.identifier;
    assert.ok(allowed.has(id), `${c.identifier}: "${id}" is not on the least-privilege list`);
    if (windowControls.includes(id)) assert.deepEqual([...c.windows].sort(), ["settings"], `${c.identifier}: window controls only for Settings`);
  }
}
// Every kind of window UI makes can use events (the screen saver could not: fixed).
const evWindows = caps.filter((c) => c.permissions.includes("core:event:default")).flatMap((c) => c.windows);
for (const w of ["settings", "launcher", "appgrid", "dock-*", "topbar-*", "notch-*", "wings-*", "side-*", "popup-*", "float-*", "overview-*", "saver-*"]) assert.ok(evWindows.includes(w), `${w} can use events`);

// ---------------------------------------------------------------- pages
function* files(dir) {
  for (const f of readdirSync(dir)) {
    const p = new URL(f, dir);
    if (statSync(p).isDirectory()) yield* files(new URL(f + "/", dir));
    else if (/\.(tsx?|html)$/.test(f)) yield p;
  }
}
let n = 0;
for (const f of [...files(new URL("app/src/", root)), new URL("app/index.html", root)]) {
  const s = readFileSync(f, "utf8");
  const name = f.pathname.split("/app/")[1];
  n++;
  assert.ok(!/\beval\s*\(|new Function\s*\(|dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\s*\(/.test(s), `${name}: no eval or raw HTML`);
  assert.ok(!/<script[^>]+src=["']https?:|<link[^>]+href=["']https?:|@import\s+url\(["']?https?:/.test(s), `${name}: no remote scripts or styles`);
  for (const m of s.matchAll(/https?:\/\/[^\s"'`)]+/g)) {
    const u = m[0];
    const ok = /^https?:\/\/(ipc|asset)\.localhost/.test(u) || u.startsWith("http://www.w3.org/") || u.startsWith("https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/");
    // Shown or opened, never fetched by a page: the CSP allows no connection.
    const shown = (name === "src/lib/demo.ts" && u.startsWith("https://example.org/")) || (name === "src/views/notch/Weather.tsx" && u === "https://www.met.no/en");
    assert.ok(ok || shown, `${name}: unexpected URL ${u}`);
  }
}
console.log(`security: CSP, ${caps.length} capability files, ${n} page files PASS`);
