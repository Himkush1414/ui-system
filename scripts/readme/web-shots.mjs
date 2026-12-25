// web-shots.mjs: pictures of the demo desktop made by Edge without a window,
// in a temporary profile of its own that is removed after. Nothing appears on
// the screen, the app does not run, and the pages show invented data only
// (app/src/lib/demo.ts). For checking designs and movement quickly; the
// README's pictures come from the app itself (shots.ps1).
//
//   node scripts/readme/web-shots.mjs --out <folder> [--build] [--dist <folder>] [--port 4179] [--size 1000x420]
//     [--scale 1] [--modes dark,light] [--view showcase] [--wait 900]
//     [--then "<script>" | --then-file <file>] [--times 0,100,200] name~query name~query ...
//
// --then runs in the page's notch before the picture; --times takes several
// pictures, that many ms after it. --dist: the built pages, if not app/dist.
// (Windows' node, for Edge.)
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && !!args.splice(i, 1);
};
const app = fileURLToPath(new URL("../../app/", import.meta.url));
const out = resolve(opt("out", "shots"));
const [w, h] = opt("size", "1000x420").split("x").map(Number);
const scale = Number(opt("scale", 1));
const modes = opt("modes", "dark").split(",");
const view = opt("view", "showcase");
const preset = opt("preset", "mac-top-bar");
const wait = Number(opt("wait", 900));
const port = opt("port", "4179");
const served = flag("served");
const thenFile = opt("then-file", "");
const then = thenFile ? readFileSync(thenFile, "utf8") : opt("then", "");
const times = opt("times", "0").split(",").map(Number);
const vite = join(app, "node_modules/vite/bin/vite.js");
const dist = resolve(opt("dist", join(app, "dist")));
if (flag("build")) execFileSync(process.execPath, [vite, "build", "--logLevel", "error", "--outDir", dist, "--emptyOutDir"], { cwd: app, stdio: "inherit" });
const edge = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles].map((d) => join(d ?? "", "Microsoft/Edge/Application/msedge.exe")).find(existsSync);
if (!edge) throw new Error("Edge is not installed");
mkdirSync(out, { recursive: true });
for (const d of readdirSync(tmpdir()).filter((d) => /^dream-(shots|pages)-\w{6}$/.test(d))) {
  // Left by a run of this script more than an hour ago.
  try {
    if (Date.now() - statSync(join(tmpdir(), d)).mtimeMs > 3600_000) rmSync(join(tmpdir(), d), { recursive: true, force: true });
  } catch {}
}
const own = mkdtempSync(join(tmpdir(), "dream-shots-"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// --served: the caller has the pages on that port already.
const server = served ? null : spawn(process.execPath, [vite, "preview", "--outDir", dist, "--port", port, "--strictPort", "--host", "127.0.0.1"], { cwd: app, stdio: "ignore" });
const browser = spawn(edge, ["--headless=new", "--hide-scrollbars", "--no-first-run", "--disable-extensions", "--disable-sync", `--user-data-dir=${own}`, "--remote-debugging-port=0", `--window-size=${w},${h}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });

let failed = false;
try {
  const url = await new Promise((ok, no) => {
    let text = "";
    browser.stderr.on("data", (d) => {
      text += d;
      const m = /DevTools listening on (ws:\S+)/.exec(text);
      if (m) ok(m[1]);
    });
    setTimeout(() => no(new Error("Edge did not start")), 15000);
  });
  const base = url.replace("ws://", "http://").split("/devtools")[0];
  const page = (await (await fetch(`${base}/json`)).json()).find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) waiting.get(m.id)?.(m);
    else if (m.method === "Runtime.exceptionThrown") {
      failed = true;
      console.log("  ERROR", m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    }
  };
  const send = (method, params = {}) =>
    new Promise((ok, no) => {
      // A page that hangs is an error, not a wait without end.
      const late = setTimeout(() => no(new Error(`${method}: no answer in ${params.awaitPromise ? 60 : 15} s, the page hangs (${params.url ?? "the last page"})`)), params.awaitPromise ? 60_000 : 15_000);
      waiting.set(++id, (m) => (clearTimeout(late), m.error ? no(new Error(m.error.message)) : ok(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  // Pages that ask Tauri itself (window buttons, version) get quiet answers.
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__TAURI_INTERNALS__ ??= { metadata: { currentWindow: { label: "settings" }, currentWebview: { label: "settings", windowLabel: "settings" } }, transformCallback: () => 0, convertFileSrc: (p) => p, invoke: async (c) => (c === "plugin:app|version" ? "0.0.0" : null) }; window.__TAURI_EVENT_PLUGIN_INTERNALS__ ??= { unregisterListener() {} };`,
  });
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  for (let i = 0; i < 40; i++) if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => sleep(150))) break;
  for (const mode of modes)
    for (const scene of args) {
      const [name, query = ""] = scene.split(/~(.*)/s);
      await send("Page.navigate", { url: `http://127.0.0.1:${port}/index.html?view=${view}&demo=1${/(^|&)scene=/.test(query) ? "" : "&scene=desktop"}&mode=${mode}&w=${w}&h=${h}&preset=${preset}${query}` });
      // The page has drawn something (the notch's own page, if there is one).
      const drawn = `new Promise((ok) => { const t0 = Date.now(); const look = () => { const f = document.querySelector('iframe[title="notch"]'); const d = f ? f.contentDocument : ${/[?&]notch=/.test(query) ? "null" : "document"}; if (d?.querySelector("#root > *") || Date.now() - t0 > 30000) ok(!!d?.querySelector("#root > *")); else setTimeout(look, 50); }; look(); })`;
      if (!(await send("Runtime.evaluate", { expression: drawn, awaitPromise: true, returnByValue: true })).result.value) console.log(`  ${name}: nothing drawn after 30 s`);
      await sleep(wait);
      if (then) {
        const code = `(async () => { const doc = document.querySelector('iframe[title="notch"]')?.contentDocument ?? document; ${then} })()`;
        const r = await send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) console.log("  ERROR in --then:", r.exceptionDetails.exception?.description);
        else if (r.result.value !== undefined) console.log("  ", name, JSON.stringify(r.result.value));
      }
      const t0 = Date.now();
      for (const t of times) {
        await sleep(Math.max(0, t0 + t - Date.now()));
        const shot = await send("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(out, `${name}${times.length > 1 ? `-${String(t).padStart(4, "0")}` : ""}-${mode}.png`), Buffer.from(shot.data, "base64"));
      }
    }
  console.log(`  ${args.length * modes.length * times.length} pictures in ${out}`);
  await send("Browser.close").catch(() => {});
} finally {
  server?.kill();
  await sleep(500);
  // It and everything it started, by its id: a browser must never stay behind.
  try {
    execFileSync("taskkill", ["/PID", String(browser.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {} // It had gone by itself.
  await sleep(400);
  // Edge may hold a file a moment longer: the next run takes it away then.
  try {
    rmSync(own, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  } catch {}
}
process.exit(failed ? 1 : 0);
