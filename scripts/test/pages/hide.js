// "Hide" and "Show" of the dock and the top bar, with a pretend cursor: away,
// called by their own edge, gone again, click-through while hidden, kept by
// "Show", and the Windows sign at the left in every layout.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView;
const bench = win.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const params = new URLSearchParams(win.location.search);
const dock = params.get("view") === "dock";
const [name, id] = dock ? ["dock", "dock"] : ["topbar", "top"];
const [W, H] = [win.innerWidth, win.innerHeight];
const last = (cmd, f = () => true) => bench.calls.filter(([c, a]) => c === cmd && f(a)).at(-1)?.[1];
/** No region at all: every click goes to what is behind. */
const through = () => last("shell_hit")?.rects?.length === 0;
const edge = (which = id) => last("edge_watch", (a) => a.id === which);
const at = (x, y) => win.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
const leave = () => doc.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
const set = async (o, ms = 60) => (bench.set({ overrides: { [name]: o } }), await pause(ms));
/** Slid out of the window by its page. */
const slid = () => {
  const el = dock ? doc.querySelector("[style*='will-change']") : doc.querySelector("[data-bar]");
  return /translate3d\((?!0px, 0px)/.test(el.style.transform);
};
const inside = dock ? [W / 2, H - 30] : [W / 2 - 200, 10];
const outside = dock ? [W / 2, 5] : [W / 2, H - 2];
await pause(900);
check("there at first", !through() && !slid());
at(...outside);
await set({ away: { on: true } }, 700);
check(`hidden: gone, and clicks go through (${slid()}, ${JSON.stringify(last("shell_hit"))})`, slid() && through());
check(`its edge is watched, after 150 ms (${JSON.stringify(edge())})`, edge()?.rect && edge().delayMs === 150 && edge().edge === (dock ? "bottom" : "top") && edge().px === 8);
if (!dock) {
  check("the bottom edge does not call it", !edge("bottom")?.rect);
  if (params.get("beside")) {
    const [a, b] = [edge("top").rect, edge("top-right").rect];
    check(`the top centre is the notch's (${a}, ${b})`, a[0] + a[2] <= W * 0.31 && b[0] >= W * 0.69);
  } else check("without a notch the whole edge", edge("top").rect[2] === W && !edge("top-right")?.rect);
  bench.emit("dock-hold", { mon: 0, revealed: true, active: true });
  await pause(200);
  check("the dock coming out leaves it hidden", slid());
  bench.emit("dock-hold", { mon: 0, revealed: false, active: false });
}
at(...inside);
await pause(150);
check("moving where it was does not bring it", slid());
bench.emit("edge-hit", id);
await pause(420);
check("its edge brings it", !slid() && !through());
at(...inside);
await pause(1000);
check("it stays under the cursor", !slid());
at(...outside);
leave();
await pause(380);
check("it waits a moment", !slid());
await pause(900);
check("and goes", slid() && through());
bench.emit("edge-hit", id);
await pause(100);
at(...outside);
bench.emit("edge-left", id);
await pause(1300);
check("called but not used: it goes again", slid() && through());
bench.emit("dock-covered", true);
await pause(100);
bench.emit("dock-covered", false);
await pause(500);
check("a window coming and going does not bring it", slid());
await set({ away: { leave: 1500 } });
bench.emit("edge-hit", id);
await pause(450);
at(...inside);
at(...outside);
leave();
await pause(1100);
check("the wait can be longer", !slid());
await set({ away: { on: false } }, 700);
check("Show keeps it", !slid() && !through());
if (!dock)
  for (const mode of ["macbook", "left", "right"]) {
    await set({ mode }, 250);
    const all = [...doc.querySelectorAll("[data-bar] button")].map((b) => ({ x: b.getBoundingClientRect().left, name: b.getAttribute("aria-label") })).sort((a, b) => a.x - b.x);
    check(`${mode}: the Windows sign is the first, at the left (${all[0].name}, ${all[0].x})`, all[0].name === "Start" && all[0].x < 24 && /menu$/.test(all[1].name));
  }
const failed = bench.calls.filter(([c, a]) => c === "ui_log" && /failed|error/i.test(a?.msg ?? "")).map(([, a]) => a.msg);
check(`failed on the way: ${failed[0]}`, !failed.length);
return { bad };
