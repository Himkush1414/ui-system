// Behaviour test with mocked Windows calls. The real views are bundled and
// every click is run against a fake Tauri bridge that only records the
// backend command; nothing reaches Windows. Then the Rust side is read to
// check each recorded command and action name is one it really handles.
//
// Checks: every Control Centre tile, every popup and dock menu row, every hot
// corner choice; restart, shut down and sign out only after a confirmation;
// nothing ever empties the Recycle Bin; every command the UI can send exists.
import { settingsIndexPlugin } from "../../app/settings-index.ts";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = new URL("../../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const require = createRequire(new URL("app/package.json", root));
const { build } = await import(pathToFileURL(require.resolve("rolldown")).href);

// ---------------------------------------------------------------- bundle
// Into app/node_modules so react and @tauri-apps resolve from the app.
const outDir = fileURLToPath(new URL("app/node_modules/.cache/uis-behaviour/", root));
mkdirSync(outDir, { recursive: true });
await build({
  input: fileURLToPath(new URL("scripts/test/behaviour.entry.ts", root)),
  external: [/^react/, /^@tauri-apps\//],
  logLevel: "silent",
  transform: { define: { "import.meta.env.VITE_FLAVOUR": '"direct"', "import.meta.env.VITE_MAKER": '"Tester"' } },
  plugins: [
    settingsIndexPlugin(false),
    {
      name: "assets",
      // Vite's ?url and CSS imports: a name, nothing.
      resolveId(id) {
        if (id.endsWith("?url") || id.endsWith(".css")) return "\0asset:" + id;
      },
      load(id) {
        if (id.startsWith("\0asset:")) return id.endsWith(".css") ? "export {};" : `export default ${JSON.stringify(id.slice(7))};`;
      },
    },
  ],
  output: { file: outDir + "bundle.mjs", format: "esm", codeSplitting: false },
});

// ---------------------------------------------------------------- mock bridge
const calls = [];
const replies = { get_config: { pinned: [{ key: "notes", name: "Notes", target: "notes.exe", icon: "" }], overrides: {} } };
globalThis.window = globalThis;
// Just enough browser for the views to load (no rendering happens).
const events = new EventTarget();
for (const k of ["addEventListener", "removeEventListener", "dispatchEvent"]) globalThis[k] = events[k].bind(events);
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.document ??= { documentElement: { style: { setProperty() {} }, dataset: {}, classList: { toggle() {}, add() {}, remove() {} } }, addEventListener() {}, removeEventListener() {}, visibilityState: "visible" };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (cmd, args) => {
    calls.push([cmd, args ?? {}]);
    return replies[cmd] ?? null;
  },
  transformCallback: () => 0,
  unregisterCallback: () => {},
};
const UI = await import(pathToFileURL(outDir + "bundle.mjs").href + "?t=" + Date.now());

// ---------------------------------------------------------------- the Rust side
const libRs = read("app/src-tauri/src/lib.rs");
const handlerList = libRs.slice(libRs.indexOf("generate_handler!["), libRs.indexOf("])", libRs.indexOf("generate_handler![")));
const handlers = new Set([...handlerList.matchAll(/^\s+(?:[\w:]+::)?(\w+),?$/gm)].map((m) => m[1]));
const actionsRs = read("app/src-tauri/src/system/actions.rs");
const planBody = actionsRs.slice(actionsRs.indexOf("pub fn plan("), actionsRs.indexOf("/// Do it."));
const sysNames = new Set([...planBody.matchAll(/^\s+"([a-z-]+)" =>/gm)].map((m) => m[1]));
const cornersRs = read("app/src-tauri/src/corners.rs");
const fireBody = cornersRs.slice(cornersRs.indexOf("fn fire("), cornersRs.indexOf("#[cfg(test)]"));
const cornerNative = new Set([...fireBody.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]));
const topBar = read("app/src/views/TopBar.tsx");
const cornerPage = topBar.slice(topBar.indexOf('"corner-action"'), topBar.indexOf('"corner-action"') + 1500);
assert.ok(handlers.size > 50, `found ${handlers.size} registered commands`);
assert.ok(sysNames.size > 20, `found ${sysNames.size} action names`);

// Every command the UI can send names a registered command.
const ipcSrc = read("app/src/lib/ipc.ts");
const sent = new Set([...ipcSrc.matchAll(/invoke(?:<[^>]*>)?\("(\w+)"/g)].map((m) => m[1]));
for (const c of sent) assert.ok(handlers.has(c), `ipc.ts sends "${c}", which the app does not register`);

// A synchronous command runs inside the web view's own callback on the main
// thread: a window made in there never finishes, and a wait there stops every
// page (the freeze of 21 Dec 2026). Those that do either are async.
{
  const { readdirSync } = await import("node:fs");
  const dir = new URL("app/src-tauri/src/", root);
  const slow = /WebviewWindowBuilder|\.build\(\)|settings_window\(|ensure_window\(|shell_open\(|ShellExecute|\bopen\(&?(?:app|page)|overview::open\(|saver::open\(|shell::(?:ensure|create)\(|launcher::toggle\(|\.join\(\)\.|recv\(\)|sleep\(|\bShowWindow\(HWND/;
  let sync = 0;
  for (const f of readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".rs"))) {
    const src = readFileSync(new URL(f.replaceAll("\\", "/"), dir), "utf8").replaceAll("\r\n", "\n");
    for (const m of src.matchAll(/#\[tauri::command\]\n(?:pub )?fn (\w+)[\s\S]*?\n}\n/g)) {
      sync++;
      // What it hands to a thread of its own is not its problem.
      if (m[1] === "dev_stuck") continue; // stuck on purpose, debug builds only
      const own = m[0].replace(/std::thread::spawn\([\s\S]*?\n    }\);/g, "");
      assert.ok(!slow.test(own), `${f}: ${m[1]} is synchronous but does "${own.match(slow)?.[0]}"`);
    }
  }
  assert.ok(sync > 40, `looked at ${sync} commands`);
  const open = libRs.replaceAll("\r\n", "\n").match(/pub fn open_settings\([\s\S]*?\n}\n/)[0];
  assert.ok(open.includes("later_on_main") && !/builder/i.test(open), "Settings opens outside the callback");
}

/** Run one action; return the commands it sent. */
async function press(a) {
  calls.length = 0;
  await UI.run(a);
  return calls.map(([c, args]) => [c, args]);
}
/** What a single action must send, by kind. */
function expectFor(a, got, where) {
  const cmds = got.map(([c]) => c);
  for (const c of cmds) assert.ok(handlers.has(c), `${where}: "${c}" is not a registered command`);
  switch (a.do) {
    case "sys":
      assert.deepEqual(got, [["sys_action", { name: a.name }]], where);
      assert.ok(sysNames.has(a.name), `${where}: action "${a.name}" is unknown to the backend`);
      break;
    case "settings":
      assert.deepEqual(got, [["sys_open_settings", { page: a.page }]], where);
      assert.ok(a.page.startsWith("ms-settings:"), `${where}: only Windows Settings pages open`);
      break;
    case "launch":
      assert.deepEqual(cmds, ["app_launch"], where);
      assert.equal(got[0][1].target, a.target, where);
      break;
    case "activate":
    case "cycle":
      assert.ok(cmds.every((c) => c === "window_activate"), where);
      break;
    case "show-all":
      assert.ok(cmds.length > 0 && cmds.every((c) => c === "window_activate"), where);
      break;
    case "minimize":
    case "hide":
      assert.ok(cmds.every((c) => c === "window_minimize"), where);
      break;
    case "close":
    case "quit":
      assert.ok(cmds.length > 0 && cmds.every((c) => c === "window_close"), where);
      break;
    case "pin":
    case "unpin":
    case "icon-scale":
      assert.deepEqual(cmds, ["get_config", "set_config"], where);
      break;
    case "reveal":
    case "ui-settings":
    case "uis-off":
      assert.equal(cmds.length, 1, where);
      break;
    default:
      assert.fail(`${where}: no expectation for "${a.do}"`);
  }
}
const ran = new Set();

// ---------------------------------------------------------------- Control Centre
let tiles = 0;
for (const c of UI.CATALOG) {
  if (!c.act) continue;
  expectFor(c.act, await press(c.act), `Control Centre "${c.label}"`);
  ran.add(c.act.do);
  tiles++;
}

// ---------------------------------------------------------------- menus
const win = (hwnd, title, minimized = false) => ({ hwnd, title, minimized, onCurrentDesktop: true });
const pin = { key: "notes", name: "Notes", target: "notes.exe", icon: "" };
const dock = (over) => ({ name: "Notes", target: "notes.exe", exe: "C:\\Apps\\notes.exe", pinned: true, pin, windows: [win(11, "Ideas - Notes"), win(12, "List - Notes", true)], fgHwnd: 11, scale: 1.16, ...over });
const browser = { ...dock({ name: "Browser", exe: "C:\\Apps\\chrome.exe" }), profiles: [{ id: "a", name: "Work", picture: null }, { id: "b", name: "Home", picture: null }] };
const menus = {
  system: {},
  app: { name: "Notes", hwnd: 11, hwnds: [11, 12], exe: "C:\\Apps\\notes.exe" },
  "dock-app": dock(),
  "dock-app (not kept, no windows)": dock({ name: "Files", pinned: false, pin: { ...pin, key: "files", name: "Files" }, windows: [], fgHwnd: null, scale: 1 }),
  "dock-app (browser)": browser,
  "dock-profiles": browser,
  "dock-uis": {},
  "dock-trash": { items: 3 },
  battery: { hasBattery: true, percent: 80, charging: false, pluggedIn: false, saver: false, secondsLeft: 5400 },
};
let rows = 0;
const confirmed = [];
for (const [name, data] of Object.entries(menus)) {
  const kind = name.split(" ")[0];
  const list = UI.menuFor({ kind, anchor: [0, 0, 1, 1], data, opener: "test", backdrop: false, monitor: [0, 0] });
  assert.ok(list.length > 0, `menu ${name} has rows`);
  for (const r of list) {
    if (!r.action) continue;
    const where = `menu ${name} "${r.label}"`;
    if (r.action.do === "confirm") {
      // The popup shows a card first; only its button sends the action.
      assert.ok(UI.CONFIRM[r.action.what], `${where}: has a confirmation card`);
      confirmed.push(r.action.what);
      continue;
    }
    expectFor(r.action, await press(r.action), where);
    ran.add(r.action.do);
    rows++;
  }
}
assert.deepEqual(confirmed.sort(), ["restart", "shutdown", "signout"], "restart, shut down and sign out ask first");
for (const w of confirmed) assert.ok(sysNames.has(w), `the confirmation's "${w}" is a backend action`);

// Session-ending actions never go straight from a row: only through a card.
for (const [name, data] of Object.entries(menus)) {
  const list = UI.menuFor({ kind: name.split(" ")[0], anchor: [0, 0, 1, 1], data, opener: "test", backdrop: false, monitor: [0, 0] });
  for (const r of list) assert.ok(!(r.action?.do === "sys" && ["restart", "shutdown", "signout"].includes(r.action.name)), `menu ${name} "${r.label}" skips the confirmation`);
}

// ---------------------------------------------------------------- Recycle Bin
const trash = UI.menuFor({ kind: "dock-trash", anchor: [0, 0, 1, 1], data: { items: 3 }, opener: "dock", backdrop: false, monitor: [0, 0] });
assert.deepEqual(trash.filter((r) => r.action).map((r) => r.label), ["Open"], "the Recycle Bin menu only opens it");
for (const c of handlers) assert.ok(!/empty|purge|delete_file|recycle_clear/i.test(c), `no command empties or deletes: "${c}"`);
for (const n of sysNames) assert.ok(!/empty|delete/i.test(n), `no action empties or deletes: "${n}"`);

// ---------------------------------------------------------------- hot corners
for (const [v, label] of UI.CORNER_ACTIONS) {
  if (v === "none") continue;
  const handled = cornerNative.has(v) || cornerPage.includes(`"${v}"`);
  assert.ok(handled, `hot corner "${label}" (${v}) is handled by corners.rs or the top bar`);
  if (["start", "lock", "sleep", "task-view"].includes(v)) assert.ok(sysNames.has(v), `hot corner ${v} is a backend action`);
}
assert.ok(fireBody.includes("dry_apply()"), "hot corners honour the dry run");

// ---------------------------------------------------------------- effects
// React calls whatever an effect answers as its clean-up. scrollTo and its
// kind answer with a promise now, and the error took the whole notch away. So
// a one-line effect answers nothing (void), a clean-up, or sets a state.
for (const f of readdirSync(new URL("app/src/", root), { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
  const text = read(`app/src/${f.replaceAll("\\", "/")}`);
  for (const [, body] of text.matchAll(/use(?:Layout)?Effect\(\(\) => ([^{\n][^\n]*)/g))
    assert.ok(/^(void |\(\) => |set[A-Z]\w*\()/.test(body), `${f}: an effect answers with something that may not be a clean-up: ${body.slice(0, 80)}`);
}

// ---------------------------------------------------------------- dry run
// The Rust side: actions and radios log instead of acting in a dry run.
assert.ok(/pub async fn sys_action[\s\S]{0,200}if dry\(\)/.test(actionsRs), "sys_action checks the dry run first");
assert.ok(/pub async fn radio_set[\s\S]{0,400}actions::dry\(\)/.test(read("app/src-tauri/src/system/net.rs")), "Wi-Fi/Bluetooth toggles check the dry run");

for (const k of ["sys", "settings", "launch", "activate", "cycle", "minimize", "close", "quit", "reveal", "pin", "unpin", "icon-scale", "show-all", "hide", "ui-settings", "uis-off"])
  assert.ok(ran.has(k), `action kind "${k}" was exercised`);

console.log(`behaviour: ${tiles} Control Centre tiles, ${rows} menu rows, ${UI.CORNER_ACTIONS.length - 1} hot corners, ${sent.size} commands wired PASS`);
