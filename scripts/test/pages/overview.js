// The window overview over the blurred wallpaper: there when it opens, blurred
// once (a live blur of the whole screen made its first frames late), gone on Esc.
const win = doc.defaultView;
const bench = win.uisDemo;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
const check = (name, ok) => ok || bad.push(name);
await pause(700);
const back = () => doc.querySelector("canvas");
check("no wallpaper", !!back() && back().width === 192);
const c = back()?.getContext("2d").getImageData(96, 50, 1, 1).data;
check("an empty wallpaper", !!c && c[3] > 250);
check("a live blur is back", ![...doc.querySelectorAll("*")].some((e) => /blur/.test(win.getComputedStyle(e).filter)));
check("the windows' pictures were not asked for", bench.calls.some(([x]) => x === "overview_show"));
win.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
await pause(60);
check("Esc does not close it", bench.calls.some(([x]) => x === "overview_close"));
bench.emit("overview-hidden", null);
await pause(60);
check("something stays", !back());
bench.emit("overview-open", null);
await pause(500);
check("it does not open again", !!back());
return { bad };
