// Module test matrix for the frontend side (docs/FEATURES.md): every
// combination of every module, both values of the taskbar option. Pure: no
// Windows calls (the Rust side has its own matrix with a mocked Windows,
// app/src-tauri/src/modules.rs).
//
//   node scripts/test/modules.test.mjs      (Node 22.18+ runs .ts directly)
import assert from "node:assert/strict";
import { forStore, presetsForStore, MODULES, OFF_BY_DEFAULT, PRESETS, activeMap, applyModules, hidesTaskbar, isActive, isOn, matchPreset, present, presetModules } from "../../app/src/lib/modules.ts";

const base = () => ({
  dock: { enabled: true },
  topbar: { mode: "macbook", items: ["privacy", "tray", "notifications", "controls", "volume", "controlCenter", "clock"] },
  hotCorners: { tl: "screensaver", tr: "start", bl: "strip", br: "overview" },
  reveal: { rightEdge: true },
  gestures: { grabDesktop: true },
  active: activeMap(undefined),
});

const ids = MODULES.map((m) => m.id);
let n = 0;
for (const replace of [false, true]) {
  for (let bits = 0; bits < 1 << ids.length; bits++) {
    const m = {};
    ids.forEach((id, i) => (m[id] = { enabled: !!(bits & (1 << i)) }));
    m.dock.replaceTaskbar = replace;
    const s = applyModules(base(), m);
    const a = s.active;
    // Only the Dock (with its option) ever hides the taskbar.
    assert.equal(hidesTaskbar(m), m.dock.enabled && replace);
    // Each module's settings follow its switch (and what it lives inside).
    assert.equal(s.dock.enabled, a.dock);
    assert.equal(s.topbar.mode === "hidden", !a.topBar);
    assert.equal(s.topbar.items.includes("clock"), a.clock);
    assert.equal(s.topbar.items.includes("controlCenter"), a.controlCentre);
    assert.equal(s.reveal.rightEdge, a.rightPanel);
    assert.equal(s.gestures.grabDesktop, a.grabDesktops);
    // Hot corners: off = all quiet; on = Windows' own actions always kept,
    // UI System's only with their module.
    if (!a.hotCorners) assert.deepEqual([s.hotCorners.tl, s.hotCorners.tr, s.hotCorners.bl, s.hotCorners.br], ["none", "none", "none", "none"]);
    else {
      assert.equal(s.hotCorners.tr, "start", "Windows' own corner action works without other modules");
      assert.equal(s.hotCorners.tl, a.screensaver ? "screensaver" : "none");
      assert.equal(s.hotCorners.br, a.windowOverview ? "overview" : "none");
      assert.equal(s.hotCorners.bl, a.desktopStrip ? "strip" : "none");
    }
    // Hot corners, the right edge and the grab never need the Top Bar.
    if (m.hotCorners.enabled) assert.ok(a.hotCorners);
    if (m.rightPanel.enabled) assert.ok(a.rightPanel);
    if (m.grabDesktops.enabled) assert.ok(a.grabDesktops);
    // Modules not built yet never turn on.
    for (const x of MODULES.filter((x) => !x.built)) assert.equal(a[x.id], false);
    // The input is never changed.
    assert.equal(base().dock.enabled, true);
    n++;
  }
}
// Old settings without modules: everything built counts as on except the
// new launcher (new modules are Off by default).
for (const x of MODULES) assert.equal(isOn(undefined, x.id), x.built && !OFF_BY_DEFAULT.includes(x.id), x.id);

// Presets: one click sets every module exactly; each is recognised again;
// only the dock presets hide the taskbar.
const seen = new Set();
for (const p of PRESETS) {
  const m = presetModules(p.id);
  assert.equal(matchPreset(m), p.id, p.id);
  assert.equal(hidesTaskbar(m), p.replaceTaskbar && p.on.includes("dock"), p.id);
  for (const x of MODULES) assert.equal(isOn(m, x.id), x.built && p.on.includes(x.id), `${p.id} ${x.id}`);
  for (const id of p.on) if (MODULES.find((x) => x.id === id).needs) assert.ok(isActive(m, id), `${p.id}: ${id} is on but cannot show`);
  const key = JSON.stringify(m);
  assert.ok(!seen.has(key), `${p.id} duplicates another preset`);
  seen.add(key);
}
assert.equal(matchPreset({ ...presetModules("minimal"), hotCorners: { enabled: true } }), "custom");
assert.equal(hidesTaskbar(presetModules("mac-top-bar")), false);
assert.equal(hidesTaskbar(presetModules("windows-extras")), false);
// Held back since the start: not there, and still switched on.
{
  const m = presetModules("full-mac");
  const both = present(m, { taskbar: true, bar: true });
  assert.ok(isOn(both, "dock") && !hidesTaskbar(both) && !isActive(both, "clock") && !isOn(both, "topBar") && isOn(both, "hotCorners"));
  assert.ok(hidesTaskbar(m) && isOn(m, "topBar"));
  assert.equal(present(m, undefined), m);
  assert.equal(present(m, { taskbar: false, bar: false }), m);
  assert.ok(isOn(present({}, { taskbar: true, bar: false }), "dock"));
}
// The Store flavour: no grab gesture, nothing that touches the taskbar.
{
  const list = forStore(MODULES);
  assert.equal(list.length, MODULES.length - 1);
  assert.ok(list.every((m) => m.id !== "grabDesktops" && m.taskbar === "never" && !m.options.some((o) => /taskbar/i.test(o))));
  const sets = presetsForStore(PRESETS);
  assert.ok(sets.length === PRESETS.length && sets.every((p) => !p.replaceTaskbar && !p.on.includes("grabDesktops") && !/in place of/.test(p.summary)));
}
console.log(`modules: ${n} combinations and ${PRESETS.length} presets PASS`);
