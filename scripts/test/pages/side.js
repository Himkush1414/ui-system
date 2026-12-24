// The side panel: small and in the middle at rest, one shape with the edge,
// clicks only on it, it closes when the pointer goes, and everything in it works.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const until = async (f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms; await pause(40)) if (f()) return true; return false; };
const calls = (c) => bench.calls.filter(([x]) => x === c);
const last = (c) => calls(c).at(-1)?.[1];
const by = (label) => [...doc.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent).trim().startsWith(label));
const hit = () => last("shell_hit")?.rects ?? [];
const place = () => last("shell_place");
const H = win.innerHeight;
const W = win.innerWidth;
const set = async (side, ms = 700) => (bench.set({ overrides: { side } }), await pause(ms));
const panel = () => doc.querySelector("[data-panel]");
// The outline that is drawn, in the window.
const outline = () => {
  const p = panel().style.clipPath.match(/path\("M(.*)Z"\)/)?.[1].split("L").map((x) => x.trim().split(" ").map(Number)) ?? [];
  const [xs, ys] = [p.map((a) => a[0]), p.map((a) => a[1])];
  return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
};

check("nothing takes clicks at first", await until(() => hit().length === 1 && hit()[0][2] < 20));
for (const edge of ["right", "left"]) {
  await set({ edge });
  const [x, y, w, h] = hit()[0];
  const p = place();
  const [at, mid] = [edge === "right" ? x + w : x, p.y + y + h / 2];
  check(`${edge}: at rest it is more than a small dot (${w} x ${h})`, w <= 14 && h <= 70);
  check(`${edge}: not in the middle`, Math.abs(mid - H / 2) < 2);
  check(`${edge}: not on the edge`, edge === "right" ? Math.abs(p.x + p.w - W) < 1 && Math.abs(at - p.w) < 1 : p.x === 0 && at === 0);
  by("Open the side panel").click();
  check(`${edge}: it does not open`, await until(() => hit().length === 3 && hit()[0][2] >= 220 && by("Side panel settings")));
  await pause(500);
  const o = outline();
  const [hx, hy, hw, hh] = hit()[0];
  check(`${edge}: clicks elsewhere than it is`, Math.abs(hw - 300) < 1 && (edge === "right" ? Math.abs(o.l - hx) < 1 : Math.abs(o.r - hw) < 1) && hy >= o.t - 1 && hy + hh <= o.b + 1);
  check(`${edge}: reaches the corners`, p.y + hy > H * 0.08 && p.y + hy + hh < H * 0.92);
  for (const b of doc.querySelectorAll("[data-panel] button, [data-panel] [role=slider]")) {
    if (b.closest("[inert]")) continue;
    const r = b.getBoundingClientRect();
    if (r.width && (r.left < hx - 0.6 || r.right > hx + hw + 0.6)) bad.push(`${edge}: "${b.getAttribute("aria-label") || b.textContent}" reaches out`);
  }
  for (const b of doc.querySelectorAll("[data-panel] button span"))
    if (b.children.length === 0 && b.textContent && !/truncate/.test(b.className) && b.scrollWidth > b.clientWidth + 1 && b.clientWidth) bad.push(`${edge}: "${b.textContent}" is cut`);
  // The pointer is somewhere else: it goes by itself, but not while pinned.
  bench.emit("dev-side", "close");
  check(`${edge}: does not close`, await until(() => hit()[0][2] < 20));
}

// The demo's pointer is far away: it never was on it, so it stays open.
bench.emit("dev-side", "open");
await until(() => by("Side panel settings"));
await pause(500);
const slider = doc.querySelector('[role=slider][aria-label="Volume"]');
check("no volume", slider);
slider?.dispatchEvent(new win.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
check("the volume does nothing", await until(() => calls("audio_set").length));
by("Mute the microphone")?.click();
check("the microphone does nothing", await until(() => last("mic_mute")?.on === true));
by("Add")?.click();
check("no list of apps", await until(() => doc.querySelector("input") && by("Calculator")));
by("Calculator")?.click();
await until(() => by("Calculator")?.getAttribute("aria-pressed") === "true");
by("Back").click();
check("the app was not added", await until(() => by("Remove Calculator")));
await pause(300);
doc.querySelector('[title="Calculator"]').click();
check("the app does not start", await until(() => /calc/i.test(last("app_launch")?.target ?? "")));
by("Remove Calculator").click();
check("the app was not removed", await until(() => !by("Remove Calculator")));
by("Side panel settings").click();
check("no settings of its own", await until(() => doc.querySelector('[role=radiogroup][aria-label="Screen edge"]')));
[...doc.querySelectorAll("[role=radio]")].find((b) => b.textContent === "Hide").click();
bench.emit("dev-side", "close");
check("hidden: something is left", await until(() => hit().length === 0 && last("edge_watch")?.rect));
await pause(400);
const o = outline();
check(`hidden: it can still be seen (${o.r.toFixed(1)})`, o.r <= 0.05 || o.l >= place().w - 0.05);
bench.emit("edge-hit", "side");
check("hidden: it does not come", await until(() => hit().length === 1));
bench.emit("fullscreen", true);
check("over a full-screen app", await until(() => hit().length === 0));
bench.emit("fullscreen", false);
await set({ show: "always" });

// A dock on the same edge keeps it.
bench.set({ modules: { dock: { enabled: true } }, overrides: { dock: { position: "left" } } });
check("over the dock", await until(() => place().x > 0));
return { bad };
