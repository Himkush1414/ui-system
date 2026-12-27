// The status wings: their glass and their clicks are exactly the two pills,
// they follow the notch, step aside when it opens, and every sign does its job.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const until = async (f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms; await pause(40)) if (f()) return true; return false; };
const calls = (c) => bench.calls.filter(([x]) => x === c);
const last = (c) => calls(c).at(-1)?.[1];
const pill = (side) => doc.querySelector(`[data-wing=${side}]`);
const box = (side) => pill(side).getBoundingClientRect();
const names = (side) => [...pill(side).querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
const out = () => pill("left").parentElement.hasAttribute("inert");
const W = win.innerWidth;
const notch = (state, w = 220, h = 32) => bench.emit("notch-now", { monitor: 0, state, cx: W / 2, w, y: 0, h });
const near = (a, b, d = 0.8) => Math.abs(a - b) <= d;

bench.set({ overrides: { wings: { show: "auto" } } });
check("they were there before the notch said anything", await until(() => out()));
notch("closed");
check("they did not come with the notch", await until(() => !out() && box("left").width > 20 && box("right").width > 20));
await pause(400);

const placed = (what) => {
  const dpr = win.devicePixelRatio;
  const place = last("shell_place");
  const glass = last("glass_items").items;
  const hit = last("shell_hit").rects;
  for (const [i, side] of ["left", "right"].entries()) {
    const r = box(side);
    check(`${what}: ${side}, glass elsewhere`, near(glass[i].x, r.left) && near(glass[i].y, r.top) && near(glass[i].w, r.width) && near(glass[i].h, r.height));
    check(`${what}: ${side}, clicks elsewhere`, hit.length === 2 && near(hit[i][0], r.left) && near(hit[i][2], r.width));
    const x = (r.left + place.x) * dpr;
    check(`${what}: ${side}, not on whole pixels`, Math.abs(x - Math.round(x)) < 0.03);
    for (const b of pill(side).querySelectorAll("button")) {
      const q = b.getBoundingClientRect();
      check(`${what}: ${b.getAttribute("aria-label")} is cut`, q.left >= r.left - 0.6 && q.right <= r.right + 0.6 && q.top >= r.top - 0.6 && q.bottom <= r.bottom + 0.6 && b.scrollWidth <= b.clientWidth + 1);
    }
  }
};
placed("closed");
check("a shadow, where the window is cut to the pills", last("glass_items").look.shadow === 0);
const was = box("left").right;
notch("message", 380, 40);
check("they did not make room for a message", await until(() => box("left").right < was - 60));
await pause(350);
placed("message");
notch("open", 640, 300);
check("they stay beside the open notch", await until(() => out()));
check("clicks are taken while they are away", (await until(() => last("shell_hit").rects.length === 0)));
notch("closed");
check("they did not come back", await until(() => !out()));
notch("hidden");
check("the notch went, they stayed", await until(() => out()));

// Always; full screen; only at the edge.
bench.set({ overrides: { wings: { show: "always" } } });
check("always: not there", await until(() => !out()));
bench.emit("fullscreen", true);
check("over a full-screen app", await until(() => out()));
bench.emit("fullscreen", false);
bench.set({ overrides: { wings: { show: "hide" } } });
check("at the edge: there without being asked", await until(() => out() && last("edge_watch")?.rect));
bench.emit("edge-hit", "wings");
check("at the edge: did not come", await until(() => !out()));
check("at the edge: did not go again", await until(() => out(), 6000));

// Every sign, on either side, at every size.
bench.set({ overrides: { wings: { show: "always", left: ["mic", "sound", "battery", "clock"], right: ["network", "bluetooth", "media", "controls"] } } });
await until(() => names("left").length >= 3 && names("right").length >= 3);
for (const size of [0.85, 1, 1.25]) {
  bench.set({ overrides: { wings: { size } } });
  await pause(500);
  placed(`size ${size}`);
}
const press = async (label, cmd, ok = () => true) => {
  const b = [...doc.querySelectorAll("[data-wing] button")].find((x) => x.getAttribute("aria-label").startsWith(label));
  if (!b) return void bad.push(`no ${label}`);
  const n = calls(cmd).length;
  b.click();
  check(`${label} does nothing`, await until(() => calls(cmd).length > n && ok(last(cmd))));
};
await press("Microphone is on", "mic_mute", (a) => a.on === true);
for (const [label, kind] of [["Volume", "volume"], ["Bluetooth", "bluetooth"], ["Time", "notifications"], ["Controls", "control-center"]]) {
  await press(label, "popup_open", (a) => a.kind === kind);
  const r = [...doc.querySelectorAll("[data-wing] button")].find((x) => x.getAttribute("aria-label").startsWith(label)).getBoundingClientRect();
  check(`${label}: its panel is elsewhere`, near(last("popup_open").anchor[0], r.left + last("shell_place").x, 1.5));
  bench.emit("popup-closed", { kind });
  await pause(60);
}
bench.set({ overrides: { wings: { left: [], right: ["controls"] } } });
check("an empty pill is there", await until(() => last("shell_hit").rects.length === 1));
return { bad };
