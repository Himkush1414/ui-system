// Tells the notch of a running test copy about a made-up song, through its web
// view's debugging port on this PC (song-live.ps1 opens it). Prints whether the
// aurora is there, and what the page asked the app for in the next 5 seconds.
//
//   node scripts/perf/song-page.mjs <port>
const list = await (await fetch(`http://127.0.0.1:${process.argv[2]}/json`)).json();
const page = list.find((x) => /notch/.test(x.url));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
const waiting = new Map();
const asked = {};
let id = 0;
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) waiting.get(d.id)(d.result);
  else if (d.method === "Network.requestWillBeSent") {
    const what = d.params.request.url.split("/").at(-1).slice(0, 40);
    asked[what] = (asked[what] ?? 0) + 1;
  }
};
const cmd = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
const song = { title: "Our own test song", artist: "Nobody", app: "demo:music", art: null, playing: true, position: 20_000, duration: 200_000, rate: 1 };
const js = `(async () => {
  const T = window.__TAURI_INTERNALS__;
  const now = await T.invoke("media_state");
  await T.invoke("plugin:event|emit", { event: "media-changed", payload: { ...now, ...${JSON.stringify(song)}, at: Date.now() } });
  await new Promise((r) => setTimeout(r, 1500));
  return document.querySelectorAll("[data-song-line]").length;
})()`;
const r = await cmd("Runtime.evaluate", { expression: js, awaitPromise: true, returnByValue: true });
await cmd("Network.enable");
await new Promise((r) => setTimeout(r, 5000));
console.log(`  aurora on the page: ${r.result?.value}; asked in 5 s: ${JSON.stringify(asked)}`);
ws.close();
