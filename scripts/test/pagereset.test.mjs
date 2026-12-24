// Settings, "Reset this page" (app/src/lib/pageReset.ts): takes back that page
// alone, keeps what someone made, and Undo is exact.
//   node scripts/test/pagereset.test.mjs
import assert from "node:assert/strict";
import { PAGE_SETTINGS, pageReset } from "../../app/src/lib/pageReset.ts";

const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
/** As config.rs merges: null deletes. */
const merge = (b, p) => {
  const out = { ...(isObj(b) ? b : {}) };
  for (const [k, v] of Object.entries(p)) v === null ? delete out[k] : (out[k] = isObj(v) ? merge(out[k], v) : v);
  return out;
};
const all = {
  notch: { style: "mac", layout: "list", clipboard: { on: true, keep: 30 }, weather: { on: true, city: { name: "Test" } } },
  dock: { style: "window", gap: 0.5, window: { clock: "analog", folder: [{ key: "a" }], folderName: "Mine" } },
  topbar: { heightVh: 3, items: ["wifi"], dropdown: { size: 1.1 } },
  reveal: { zonePx: 4 },
  hotCorners: { tl: "lock" },
  appGrid: { mode: "full" },
  wings: { show: "always", left: ["clock"] },
  side: { edge: "left", apps: [{ name: "A", target: "a" }] },
  wallpaper: { source: "dunes" },
  appearance: { mode: "dark", accent: "#fff" },
  animations: { speed: 2 },
  launcher: { hotkey: "ctrl+space" },
};
for (const page of Object.keys(PAGE_SETTINGS)) {
  const parts = pageReset(page, all);
  assert.ok(parts, page);
  const after = parts.reduce((o, x) => merge(o, x.patch), all);
  assert.notDeepEqual(after, all, page);
  assert.equal(pageReset(page, after), null, `${page}: twice is once`);
  assert.deepEqual(parts.reduce((o, x) => merge(o, x.undo), after), all, `${page}: undo is exact`);
  assert.deepEqual(after.launcher, all.launcher);
  const own = new Set(PAGE_SETTINGS[page].of.map((x) => x.split(".")[0]));
  for (const k of Object.keys(all)) if (!own.has(k)) assert.deepEqual(after[k], all[k], `${page} touches ${k}`);
}
const after = (page) => pageReset(page, all).reduce((o, x) => merge(o, x.patch), all);
assert.deepEqual(after("dock").dock, { window: { folder: [{ key: "a" }], folderName: "Mine" } });
assert.deepEqual(after("notch").notch, { clipboard: all.notch.clipboard, weather: all.notch.weather });
assert.deepEqual(after("topbar").topbar, { items: ["wifi"], dropdown: { size: 1.1 } });
assert.deepEqual(after("topright").topbar, { heightVh: 3 });
for (const none of [undefined, null, {}, { dock: undefined }]) assert.equal(pageReset("dock", none), null);
assert.equal(pageReset("general", all), null);
console.log(`pagereset: ${Object.keys(PAGE_SETTINGS).length} pages PASS`);
