// Home-card style choices: every option's patch must be a real setting (the
// app keeps only keys that exist in its defaults) and, applied, must read back
// as that option. Pure, no Windows calls.
//
//   node scripts/test/styles.test.mjs      (Node 22.18+; app/node_modules installed)
import assert from "node:assert/strict";
import { register } from "node:module";

// The app's sources import "./ipc" without an extension (Vite resolves it):
// let Node try ".ts" for such relative imports.
const hook = `export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) {
    if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c);
    throw e;
  }
}`;
register("data:text/javascript," + encodeURIComponent(hook));
// ipc.ts adds error listeners when loaded; nothing is sent in this test.
globalThis.window ??= { addEventListener() {} };
const { STYLES } = await import("../../app/src/lib/moduleStyles.ts");
const { MODULES } = await import("../../app/src/lib/modules.ts");
const { DOCK_STYLES } = await import("../../app/src/lib/dock.ts");
const { DEFAULTS, merge, resolve } = await import("../../app/src/lib/settings.ts");

// Every key of `patch` exists in `base`, at every depth.
function known(base, patch, path = "") {
  for (const [k, v] of Object.entries(patch)) {
    assert.ok(base && typeof base === "object" && k in base, `unknown setting ${path}${k}`);
    if (v && typeof v === "object" && !Array.isArray(v)) known(base[k], v, `${path}${k}.`);
  }
}

let n = 0;
for (const [id, st] of Object.entries(STYLES)) {
  const info = MODULES.find((m) => m.id === id);
  assert.ok(info?.built, `${id}: style for a module that is not built`);
  assert.ok(st.options.length >= 2, `${id}: fewer than two choices`);
  assert.ok(st.options.some((o) => o.id === st.current(DEFAULTS)), `${id}: the default matches no choice`);
  for (const o of st.options) {
    known(DEFAULTS, o.patch);
    // From each other option too, so every switch reads back right.
    for (const from of st.options) {
      const s = merge(merge(DEFAULTS, from.patch), o.patch);
      assert.equal(st.current(s), o.id, `${id}: ${from.id} -> ${o.id} reads back as ${st.current(s)}`);
      n++;
    }
  }
}
// A value where a group belongs (a file changed by hand): that group keeps its
// defaults, and what is beside it still counts. Every group of every module.
{
  const whole = resolve({ theme: "mac-classic", overrides: {} }, []).settings;
  const isGroup = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  const groups = (o, at = []) => Object.entries(o).flatMap(([k, v]) => (isGroup(v) ? [[...at, k], ...groups(v, [...at, k])] : []));
  const at = (o, path) => path.reduce((x, k) => x?.[k], o);
  for (const path of groups(whole)) for (const wrong of [true, "x", 7, [1]]) {
    const overrides = path.reduceRight((v, k) => ({ [k]: v }), wrong);
    const got = at(resolve({ theme: "mac-classic", overrides }, []).settings, path);
    assert.deepEqual(got, at(whole, path), `${path.join(".")} = ${JSON.stringify(wrong)}`);
  }
  assert.equal(resolve({ theme: "mac-classic", overrides: { dock: { away: true, style: "pro" } } }, []).settings.dock.style, "pro");
}
// The Aura dock is not offered now (lib/dock.ts): who chose it has the floating
// dock, and what was chosen for it is kept for when it comes back.
{
  const groups = [{ id: "1", name: "Work", after: "", items: [] }];
  const { aura, style } = resolve({ theme: "mac-classic", overrides: { dock: { style: "aura", aura: { coloured: false, glass: 0.9, light: 1, runningOnly: true, groups, orb: { size: 1.1, preset: "ink" } } } } }, []).settings.dock;
  assert.equal(style, "window");
  assert.ok(!DOCK_STYLES.some((x) => x.id === "aura") && DOCK_STYLES.length === 9);
  assert.deepEqual([aura.icons, aura.runningOnly, aura.groups, aura.orb.size, aura.orb.preset, aura.orb.on], ["colour", true, groups, 1.1, "ink", true]);
  assert.ok(!("coloured" in aura || "glass" in aura || "light" in aura));
}
console.log(`styles: ${Object.keys(STYLES).length} modules, ${n} switches PASS`);
