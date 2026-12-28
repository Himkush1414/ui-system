// The real pages, tested in Edge without a window (nothing appears on the
// screen, the app does not run, the demo's invented data only). Built once,
// then up to three at a time. Run by scripts/dev/check.sh.
//
//   node scripts/test/pages.mjs [name ...]      (Windows' node, for Edge)
//
// names, contrast   each control has a name, each text enough contrast, on
//                   every page of Settings and the notch, dark and light
//                   (pages/a11y.js)
// eyes, drop, ...   pages/<name>.js: what someone does there, and its result
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { freemem, tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const shots = fileURLToPath(new URL("../readme/web-shots.mjs", import.meta.url));
const file = (name) => fileURLToPath(new URL(`pages/${name}.js`, import.meta.url));
const run = promisify(execFile);
const seen = (r) => (r.seen < 40 ? [`only ${r.seen} controls seen`] : r.problems);
// Five invented apps in the folder of the floating dock.
const FOLDER = encodeURIComponent(`window.folder:${JSON.stringify(["mail", "calendar", "photos", "terminal", "notes"].map((k) => ({ key: k, name: k, target: `demo:${k}`, icon: `demo:${k}` })))}`);
const RUNS = {
  ...Object.fromEntries(["dark", "light"].flatMap((modes) => [
    [`settings-${modes}`, { view: "settings", size: "900x800", modes, script: "a11y", scenes: ["settings~"], bad: seen }],
    [`notch-${modes}`, { size: "1000x420", modes, script: "a11y", scenes: ["notch~&notch=open&tab=music&cfg=look:auto"], bad: seen }],
  ])),
  // Two orbs for eyes, the Drop around an orb, and the Prism.
  orbs: { size: "1000x420", script: "orbs", scenes: ["gone~&notch=closed&style=attached&cfg=face.on:true;face.kind:orb", "drop~&notch=closed&style=drop", "prism-eyes~&notch=closed&style=prism&cfg=face.on:true;face.kind:orb"], bad: (r) => r.bad },
  // The developer page: invented projects, and nothing asked while it is off.
  agents: { size: "1000x420", script: "agents", scenes: ["on~&notch=open&tab=agents&cfg=agents.on:true;tiles:[\"music\",\"agents\"]", "off~&notch=open&tab=agents&cfg=tiles:[\"music\",\"agents\"]"], bad: (r) => r.bad },
  // Batteries of invented devices: they come, tell their charge, and leave.
  "rings-bar": { view: "topbar", size: "1600x900", script: "rings", scenes: ["bar~&battery=0", "bar-pc~", "bar-window~&barcfg=look:window&battery=0"], bad: (r) => r.bad },
  "rings-home": { view: "settings", size: "1000x760", script: "rings", scenes: ["home~&battery=0"], bad: (r) => r.bad },
  "rings-notch": { size: "1000x420", script: "rings", scenes: ["controls~&notch=open&tab=controls&battery=0&cfg=messages.devices:false", "mac~&notch=open&tab=controls&style=mac&battery=0&cfg=messages.devices:false"], bad: (r) => r.bad },
  "rings-dock": { view: "dock", size: "1600x900", preset: "full-mac", script: "rings", scenes: ["dock~&dockcfg=style:window&battery=0", "dock~&dockcfg=style:pro&battery=0"], bad: (r) => r.bad },
  music: { size: "1000x420", script: "music", scenes: ["music~&notch=open&tab=music", "music-mac~&notch=open&tab=music&style=mac"], bad: (r) => r.bad },
  lyrics: { size: "1000x420", script: "lyrics", scenes: ["lyrics~&notch=open&tab=music", "lyrics-mac~&notch=open&tab=music&style=mac"], bad: (r) => r.bad },
  eyes: { size: "1000x420", script: "eyes", scenes: ["eyes~&notch=open"], bad: (r) => r.bad },
  power: { size: "1000x420", script: "power", scenes: ["power~&notch=open&live=1&tab=controls"], bad: (r) => r.bad },
  weather: { size: "1000x420", script: "weather", scenes: ["weather~&notch=open&tab=weather"], bad: (r) => r.bad },
  home: { size: "1000x420", script: "home", scenes: ["home~&notch=open&tab=home&cfg=home.scene:mix"], bad: (r) => r.bad },
  song: { size: "1000x420", script: "song", scenes: ["song~&notch=closed&cfg=messages.song:false"], bad: (r) => r.bad },
  away: { size: "1000x420", script: "away", scenes: ["away~&notch=closed&live=1", "restart~&notch=closed&live=1&cfg=away.on:true"], bad: (r) => r.bad },
  // The background is there in every frame of opening and closing.
  ...Object.fromEntries(["attached", "floating", "side", "deck", "bead", "mac", "full", "drop", "prism"].map((s) => [`motion-${s}`, { size: "1000x420", script: "motion", scenes: [`${s}~&notch=closed&cfg=style:${s};paint.back:aurora;idle:always;messages.song:false`], bad: (r) => r.bad }])),
  popups: { view: "popup", size: "1200x800", script: "popups", scenes: ["volume", "control-center", "notification-center"].map((k) => `${k}~&popup=${k}`), bad: (r) => r.bad },
  ...Object.fromEntries([1, 1.25, 1.5, 2].map((scale) => [`control-${scale * 100}`, { view: "popup", size: "1200x800", scale, modes: "dark,light", script: "control", scenes: ["control~&popup=control-center"], bad: (r) => r.bad }])),
  tabs: { size: "1000x420", script: "tabs", scenes: ["tabs~&notch=open&tab=setup"], bad: (r) => r.bad },
  players: { size: "1000x420", script: "players", scenes: ["players~&notch=open&tab=home"], bad: (r) => r.bad },
  // Home's rows at every scaling of Windows.
  ...Object.fromEntries([1, 1.25, 1.5, 2].map((scale) => [`fit-${scale * 100}`, { size: "1000x560", scale, script: "fit", scenes: ["fit~&notch=open&tab=home"], bad: (r) => r.bad }])),
  // Cut, over one another or off the middle: every page, at every scaling.
  ...Object.fromEntries([[1, "style:floating"], [1.25, "look:auto"], [1.5, "style:side"], [2, "style:deck"], [1.5, "layout:list", "-list"], [1.25, "sizes.attached.openW:440;sizes.attached.openH:210", "-small"]].map(([scale, cfg, more = ""]) => [`pixels-${scale * 100}${more}`, { size: "1000x420", scale, script: "pixels", scenes: [`pixels~&notch=open&tab=music&cfg=${cfg}`], bad: (r) => r.bad }])),
  ...Object.fromEntries([[1, "900x800"], [1.5, "640x700"]].map(([scale, size]) => [`pixels-settings-${scale * 100}`, { view: "settings", size, scale, modes: "light", script: "pixels", scenes: ["pixels~"], bad: (r) => r.bad }])),
  "pixels-panels": { view: "popup", size: "1600x900", scale: 1.25, script: "pixels", scenes: ["control-center", "controls", "volume", "network", "bluetooth", "notifications", "privacy", "notification-center", "dock-quick", "dock-widgets", "dock-folder&dockcfg=" + FOLDER, "topbar-quick", "system"].map((k) => `${k.split("&")[0]}~&popup=${k}`), bad: (r) => r.bad },
  "pixels-launcher": { view: "launcher", size: "640x430", scale: 1.5, modes: "dark,light", script: "pixels", scenes: ["launcher~"], bad: (r) => r.bad },
  "pixels-bar": { view: "topbar", size: "1600x900", scale: 1.5, script: "pixels", scenes: ["bar~"], bad: (r) => r.bad },
  corners: { view: "settings", size: "900x800", script: "corners", scenes: ["corners~"], bad: (r) => r.bad },
  update: { view: "settings", size: "1000x760", script: "update", scenes: ["new~&update=1", "manual~&update=1&manual=1", "none~"], bad: (r) => r.bad },
  whose: { view: "settings", size: "1000x760", script: "whose", scenes: ["whose~"], bad: (r) => r.bad },
  places: { view: "settings", size: "1000x760", script: "places", scenes: ["places~"], bad: (r) => r.bad },
  waiting: { view: "settings", size: "1000x760", script: "waiting", scenes: ["waiting~"], bad: (r) => r.bad },
  storage: { view: "settings", size: "1000x760", script: "storage", scenes: ["storage~"], bad: (r) => r.bad },
  me: { view: "settings", size: "1000x760", script: "me", scenes: ["me~"], bad: (r) => r.bad },
  // Beside a notch: nothing under it. And the switch of its page in Settings.
  ...Object.fromEntries([["1280x720"], ["1920x1080"]].map(([size]) => [`bar-notch-${size.split("x")[0]}`, { view: "topbar", size, script: "barnotch", scenes: ["bar~&beside=notch"], bad: (r) => r.bad }])),
  "bar-use": { view: "settings", size: "1000x760", script: "baruse", scenes: ["use~"], bad: (r) => r.bad },
  ...Object.fromEntries([["900x800", "dark"], ["640x700", "light"]].map(([size, modes]) => [`dock-rows-${size.split("x")[0]}`, { view: "settings", size, modes, script: "dockrows", scenes: ["rows~"], bad: (r) => r.bad }])),
  // Every icon in the middle of its tab, at every scaling.
  ...Object.fromEntries([1, 1.25, 1.5, 2].flatMap((scale) => [["panel", { view: "popup", size: "1200x800", scenes: ["panel~&popup=controls"] }], ["bar", { view: "topbar", size: "1600x900", scenes: ["bar~", "bar~&barcfg=look:window"] }]].map(([name, t]) => [`centre-${name}-${scale * 100}`, { ...t, scale, script: "centre", bad: (r) => r.bad }]))),
  "hide-bar": { view: "topbar", size: "1600x900", script: "hide", scenes: ["bar~", "notch~&beside=notch"], bad: (r) => r.bad },
  "hide-dock": { view: "dock", size: "1600x900", preset: "full-mac", script: "hide", scenes: ["dock~"], bad: (r) => r.bad },
  "dock-window": { view: "dock", size: "1600x900", preset: "full-mac", script: "dockwindow", scenes: ["dock~&dockcfg=style:window"], bad: (r) => r.bad },
  "bar-window": { view: "topbar", size: "1600x900", script: "barwindow", scenes: ["bar~&barcfg=look:window"], bad: (r) => r.bad },
  ...Object.fromEntries([1, 1.25, 1.5, 2].flatMap((scale) => [["launcher", "680x460"], ["dock", "1600x900"], ["overview", "1600x900"]].map(([view, size]) => [`align-${view}-${scale * 100}`, { view, size, scale, preset: "full-mac", modes: scale === 1.5 ? "light" : "dark", script: "align", scenes: ["align~"], bad: (r) => r.bad }]))),
  "app-grid": { view: "appgrid", size: "1920x1040", script: "appgrid", scenes: ["grid~"], bad: (r) => r.bad },
  "app-grid-small": { view: "appgrid", size: "1024x700", scale: 1.25, modes: "light", script: "appgrid", scenes: ["grid~"], bad: (r) => r.bad },
  wings: { view: "wings", size: "1920x1040", script: "wings", scenes: ["wings~"], bad: (r) => r.bad },
  "wings-150": { view: "wings", size: "1280x720", scale: 1.5, modes: "light", script: "wings", scenes: ["wings~"], bad: (r) => r.bad },
  side: { view: "side", size: "1920x1040", script: "side", scenes: ["side~"], bad: (r) => r.bad },
  "side-150": { view: "side", size: "1024x600", scale: 1.5, modes: "light", script: "side", scenes: ["side~"], bad: (r) => r.bad },
  overview: { view: "overview", size: "1600x900", script: "overview", scenes: ["overview~"], bad: (r) => r.bad },
  mac: { size: "1000x700", script: "mac", scenes: ["mac~&notch=open&tab=home&cfg=style:mac;messages.song:false"], bad: (r) => r.bad },
  full: { size: "1000x700", script: "full", scenes: ["full~&notch=open&tab=home&cfg=style:full;messages.song:false;face.on:true"], bad: (r) => r.bad },
  sky: { size: "1000x420", script: "sky", scenes: ["closed~&notch=closed", "open~&notch=open&tab=weather", "mac~&notch=open&tab=home&cfg=style:mac"], bad: (r) => r.bad },
  // Every shape with every way to arrange its pages.
  ...Object.fromEntries(["attached", "floating", "side", "deck", "bead", "mac", "full", "drop", "prism"].map((s) => [`layouts-${s}`, { size: "1000x700", script: "layouts", scenes: [`${s}~&notch=open&tab=music&cfg=style:${s};messages.song:false`], bad: (r) => r.bad }])),
  // "hello", and shrinking to the eyes, in every shape.
  ...Object.fromEntries(["attached", "floating", "side", "deck", "bead", "mac", "full", "drop", "prism"].map((s) => [`rest-${s}`, { size: "1000x420", script: "rest", scenes: [`${s}~&notch=closed&live=1&cfg=style:${s};messages.song:false`], bad: (r) => r.bad }])),
  // A picture of one's own and clear glass, with and without a graphics card.
  ...Object.fromEntries([["own", ""], ["own-plain", "&nogl=1"]].map(([name, q]) => [name, { size: "1100x460", script: "own", scenes: [`${name}~&notch=closed&cfg=messages.song:false${q}`], bad: (r) => r.bad }])),
  react: { size: "1000x420", script: "react", scenes: ["react~&notch=closed&cfg=messages.song:false"], bad: (r) => r.bad },
  idle: { size: "1000x420", script: "idle", scenes: ["idle~&notch=closed&cfg=messages.song:false"], bad: (r) => r.bad },
  // Dots under what runs, and under nothing else.
  ...Object.fromEntries([[100, 1, "1920x1080"], [125, 1.25, "1536x864"], [150, 1.5, "1280x720"], [200, 2, "1440x810"]].map(([n, scale, size]) => [`dock-pro-${n}`, { view: "dock", size, scale, preset: "full-mac", script: "prodock", scenes: ["dock~&dockcfg=style:pro"], bad: (r) => r.bad }])),
  ...Object.fromEntries(["pro", "window", "glass", "shelf", "attached", "bar", "tiles", "line", "bare"].map((s) => [`dots-${s}`, { view: "dock", size: "1600x900", preset: "full-mac", script: "dots", scenes: [`dots~&dockcfg=style:${s}`], bad: (r) => r.bad }])),
  // Everything on a dock can be moved, in every style, at each edge and scaling.
  ...Object.fromEntries([...["pro", "window", "glass", "shelf", "attached", "bar", "tiles", "line", "bare"].map((s) => [s, `style:${s}`]), ["left", "style:glass;position:left"], ["right", "style:tiles;position:right"], ["pro-left", "style:pro;position:left;iconSizeVh:3.5;gap:0.05"], ["window-right", "style:window;position:right"], ["150", "style:pro", 1.5]].map(([name, cfg, scale = 1]) => [`reorder-${name}`, { view: "dock", size: scale > 1 ? "1280x720" : "1600x900", scale, modes: name === "150" ? "light" : "dark", preset: "full-mac", script: "reorder", scenes: [`${name}~&dockcfg=${cfg}`], bad: (r) => r.bad }])),
  // An app or a file dragged from another program onto the dock.
  ...Object.fromEntries([["glass", "style:glass"], ["pro", "style:pro"], ["left", "style:tiles;position:left"]].map(([name, cfg]) => [`pin-${name}`, { view: "dock", size: "1600x900", preset: "full-mac", script: "pin", scenes: [`pin~&dockcfg=${encodeURIComponent(cfg)}`], bad: (r) => r.bad }])),
  "settings-order": { view: "settings", size: "1000x760", script: "resetorder", scenes: ["order~"], bad: (r) => r.bad },
  // The dock of liquid glass, at each edge.
  ...Object.fromEntries(["bottom", "left", "right"].map((p) => [`aura-${p}`, { view: "dock", size: "1600x900", preset: "full-mac", script: "aura", scenes: [`aura~&aura=1&dockcfg=style:aura;position:${p}`], bad: (r) => r.bad }])),
  // The dock's layout: every style, size, spacing, edge, scaling and number of things.
  ...Object.fromEntries([[100, 1, "1920x1080"], [125, 1.25, "1536x864"], [150, 1.5, "1280x720"], [200, 2, "1440x810"]].flatMap(([n, scale, size]) => ["bottom", "left", "right"].map((p) => [`dock-sweep-${p}-${n}`, { view: "dock", size, scale, preset: "full-mac", script: "docksweep", scenes: [`sweep~&dockcfg=position:${p}`], bad: (r) => (r.seen < 350 ? [`only ${r.seen} docks seen`] : r.bad) }]))),
  // The same while a panel of the dock is open: that is where its sliders are.
  ...Object.fromEntries(["glass,shelf,attached,bar,tiles", "line,bare,window,pro"].flatMap((only, k) => ["bottom", "left"].map((p) => [`dock-open-${p}-${k + 1}`, { view: "dock", size: "1536x864", scale: 1.25, preset: "full-mac", script: "docksweep", scenes: [`open~&open=1&only=${only}&dockcfg=position:${p}`], bad: (r) => (r.seen < 40 ? [`only ${r.seen} docks seen`] : r.bad) }]))),
  ...Object.fromEntries([["900x800", "dark"], ["1000x760", "light"]].map(([size, modes]) => [`dock-live-${modes}`, { view: "settings", size, modes, script: "docklive", scenes: ["live~"], bad: (r) => r.bad }])),
  // More than fits at the smallest size: the wheel shows the rest.
  ...Object.fromEntries([["left", "style:pro;position:left", "1280x720", 1.5], ["bottom", "style:window", "900x700", 1]].map(([name, cfg, size, scale]) => [`dock-scroll-${name}`, { view: "dock", size, scale, preset: "full-mac", script: "dockscroll", scenes: [`scroll~&dockcfg=${cfg}`], bad: (r) => r.bad }])),
  // A slider is pulled: in every frame all of it is inside.
  ...Object.fromEntries(["bottom", "left", "right"].map((p) => [`dock-resize-${p}`, { view: "dock", size: "1536x864", scale: 1.25, preset: "full-mac", script: "dockresize", scenes: [`resize~&dockcfg=position:${p}`], bad: (r) => r.bad }])),
  "dock-styles": { view: "dock", size: "1600x900", preset: "full-mac", script: "dockstyles", scenes: ["dock~"], bad: (r) => r.bad },
  drop: { size: "1000x420", script: "drop", scenes: ["drop~&notch=closed&live=1&empty=1"], bad: (r) => r.bad },
};

// --resume <hash of the app and of web-shots.mjs> <list>: what passed is written
// down there with all it depends on (those, its own script, how it is run) and
// not run again while none of it has changed. So a run that had to stop goes on.
const wanted = process.argv.slice(2);
const [, hash, list] = wanted[0] === "--resume" ? wanted.splice(0, 3) : [];
const known = list && existsSync(list) ? (JSON.parse(readFileSync(list, "utf8")).keys ?? {}) : {};
const keyOf = (name) => createHash("sha1").update([hash, readFileSync(file(RUNS[name].script), "utf8"), JSON.stringify(RUNS[name]), String(RUNS[name].bad)].join("\n")).digest("hex");
const passed = new Set(list ? Object.keys(RUNS).filter((n) => known[n] === keyOf(n)) : []);
const [FLOOR, PATIENCE, BROWSERS] = [3, 5 * 60_000, 3];
/** Under this the last one that was started is ended, and runs again later. */
const TIGHT = 3;
/** GB more for each that runs, before another starts: others here work in bursts of 3 to 5 GB. */
const SPARE = 2.5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A name, or the start of several ("layouts" is every layouts-...).
const chosen = Object.entries(RUNS).filter(([n]) => !wanted.length || wanted.some((w) => n === w || n.startsWith(`${w}-`)));
const todo = chosen.filter(([n]) => !passed.has(n));
if (!chosen.length) throw new Error(`no such test: ${wanted.join(", ")}`);
// The long ones first, so that none of them is left alone at the end.
const LONG = ["settings", "layouts", "pixels", "eyes", "rest", "mac", "full", "away", "idle", "react", "motion", "song", "notch"];
const rank = ([n]) => (LONG.findIndex((l) => n.startsWith(l)) + 1 || 99);
todo.sort((a, b) => rank(a) - rank(b));
const out = mkdtempSync(join(tmpdir(), "dream-pages-"));
const dist = join(out, "dist");
const server = createServer();
let [bad, done, controls, late, rest] = [0, 0, 0, 0, 0];
let [short, ends] = [false, 0];
const atFirst = freemem() / 2 ** 30;
let low = atFirst;
const [t0, early] = [Date.now(), passed.size];
const took = [];
const fault = (name, what) => (bad++, console.log(`  FAIL ${name}: ${what}`));
try {
  const app = fileURLToPath(new URL("../../app/", import.meta.url));
  await run(process.execPath, [join(app, "node_modules/vite/bin/vite.js"), "build", "--logLevel", "error", "--outDir", dist, "--emptyOutDir"], { cwd: app });
  // The built pages, for this PC only.
  const kinds = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".json": "application/json" };
  server.on("request", (q, r) => {
    const name = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^[\\/]+/, "") || "index.html";
    if (name.includes("..") || !existsSync(join(dist, name))) return r.writeHead(404).end();
    r.writeHead(200, { "content-type": kinds[extname(name)] ?? "application/octet-stream" }).end(readFileSync(join(dist, name)));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address();
  // What failed among many others is run once more, alone, at the end: on a busy
  // PC a page can be late. Failing again is a failure; the first one is told
  // either way.
  const again = [];
  /** The tests that run now, oldest first; and those ended to make room. */
  const [children, given] = [[], new Set()];
  const one = async ([name, t], alone = false) => {
    const from = Date.now();
    const wrong = [];
    const fail = (where, what) => wrong.push([where, what]);
    let [ran, seenHere] = [0, 0];
    const args = [shots, "--view", t.view ?? "showcase", "--out", out, "--dist", dist, "--port", String(port), "--served", "--size", t.size, "--preset", t.preset ?? "mac-top-bar", "--scale", String(t.scale ?? 1), "--modes", t.modes ?? "dark", "--wait", "700", "--then-file", file(t.script), ...t.scenes];
    const going = run(process.execPath, args, { timeout: 80_000 });
    going.child.name = name;
    children.push(going.child);
    const r = await going.catch((e) => ({ stdout: `${e.stdout ?? ""}\n  ERROR ${e.killed ? "took more than 80 s" : (e.stderr ?? e)}` }));
    children.splice(children.indexOf(going.child), 1);
    if (given.delete(name)) return void queue.push([name, t]);
    const lines = r.stdout.split(/\r?\n/);
    for (const l of lines.filter((l) => /^ {2}ERROR|nothing drawn/.test(l))) fail(name, l.trim());
    const answers = lines.filter((l) => /^ {3}\S+ \{/.test(l)).map((l) => JSON.parse(l.slice(l.indexOf("{"))));
    const modes = (t.modes ?? "dark").split(",");
    if (answers.length !== modes.length * t.scenes.length) fail(name, "the page did not answer");
    answers.forEach((a, k) => {
      ran++;
      seenHere += a.seen ?? 0;
      if (a.ms) console.log(`  ${name}: ${a.ms.join(" / ")} ms a picture (median / 95 %)`);
      for (const p of t.bad(a)) fail(`${name}, ${modes[Math.floor(k / t.scenes.length)]}`, p);
    });
    took.push([Math.round((Date.now() - from) / 1000), name]);
    if (!wrong.length || alone) [done, controls] = [done + ran, controls + seenHere];
    if (!wrong.length) {
      passed.add(name);
      if (list) writeFileSync(list, JSON.stringify({ keys: Object.assign(known, { [name]: keyOf(name) }) }));
      return;
    }
    if (alone) return wrong.forEach(([where, what]) => fault(where, what));
    again.push([[name, t], wrong]);
  };
  // Up to three tests, each with its one browser, and never with less than 3 GB of
  // memory free: this PC has others at work, and they come first
  // (docs/STANDING-RULES.md, 7). A second and a third start only with SPARE GB
  // more for each that runs. When somebody else needs memory meanwhile, the youngest
  // of several is ended, with its browser, and runs again later. Under 3 GB nothing starts; when it stays so for five
  // minutes it stops, and says so. What fails beside others runs again alone.
  const queue = [...todo];
  const free = () => freemem() / 2 ** 30;
  let since = 0;
  const room = () => {
    const now = free();
    low = Math.min(low, now);
    if (now >= FLOOR) since = 0;
    else if (Date.now() - (since ||= Date.now()) > PATIENCE) short = true;
    return now >= FLOOR;
  };
  let gave = 0;
  const watch = setInterval(() => {
    low = Math.min(low, free());
    // Never the last one: it is what gets done at all. Ten seconds for it to help.
    if (free() >= TIGHT || children.length < 2 || Date.now() - gave < 10_000) return;
    const last = children.findLast((c) => !given.has(c.name));
    if (!last) return;
    [gave, ends] = [Date.now(), ends + 1];
    given.add(last.name);
    execFile("taskkill", ["/PID", String(last.pid), "/T", "/F"], () => {});
  }, 500);
  const running = new Set();
  while ((queue.length || running.size) && !short) {
    const enough = room();
    if (queue.length && enough && running.size < BROWSERS && free() >= FLOOR + SPARE * running.size) {
      const job = one(queue.shift()).finally(() => running.delete(job));
      running.add(job);
      // Its browser takes its memory before the next is thought about.
      await sleep(4000);
    } else await Promise.race([...running, sleep(2000)]);
  }
  await Promise.all(running);
  clearInterval(watch);
  for (const [item, wrong] of again) {
    while (!short && !room()) await sleep(2000);
    if (short) break;
    console.log(`  LATE ${item[0]}, run again alone after: ${wrong.map(([, what]) => what).slice(0, 3).join("; ")}`);
    await one(item, true);
  }
  late = again.length;
  if (short) rest = chosen.filter(([n]) => !passed.has(n)).length;
} finally {
  server.close();
  rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
console.log(`  longest: ${took.sort((a, b) => b[0] - a[0]).slice(0, 6).map(([s, n]) => `${n} ${s} s`).join(", ")}`);
console.log(`  free memory: ${atFirst.toFixed(1)} GB before, ${low.toFixed(1)} at the lowest, ${(freemem() / 2 ** 30).toFixed(1)} after${ends ? `, ${ends} test(s) ended to make room` : ""}; ${Math.round((Date.now() - t0) / 1000)} s${early ? `; ${early} passed before, unchanged since` : ""}`);
if (short) console.log(`pages: STOPPED, free memory stayed under ${FLOOR} GB; ${rest} not passed yet`);
else console.log(bad ? `pages: ${bad} FAIL` : `pages: PASS (${chosen.map(([n]) => n).join(", ")}; ${done} runs, ${controls} controls${late ? `, ${late} run twice` : ""})`);
process.exit(short ? 3 : bad ? 1 : 0);
