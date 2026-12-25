// In the demo desktop: so many invented apps run in the dock (window name
// "dock"), the second one in front. For pictures: web-shots.mjs --then-file.
const frame = [...document.querySelectorAll("iframe")].find((f) => f.title === "dock");
const bench = frame?.contentWindow.uisDemo;
// &paper=white (any CSS background): that behind it, for what glass does there.
const paper = new URLSearchParams(location.search).get("paper");
if (paper) {
  const e = Object.assign(document.createElement("div"), { style: `position:absolute;inset:0;background:${paper}` });
  frame.parentElement.children[0].after(e);
}
const many = Number(new URLSearchParams(location.search).get("run") ?? 3);
const keys = ["browser", "mail", "music", "notes", "files", "photos", "calendar", "terminal"].slice(0, many);
bench?.emit("apps-changed", keys.map((k, i) => ({ key: k, aumid: null, exe: `demo:${k}`, name: k[0].toUpperCase() + k.slice(1), windows: [{ hwnd: 50 + i, title: k, minimized: false, on_current_desktop: true, onCurrentDesktop: true }] })));
await new Promise((r) => setTimeout(r, 1800));
return { frame: !!frame, dots: [...(frame?.contentDocument.querySelectorAll("[data-dot]") ?? [])].filter((e) => +getComputedStyle(e).opacity > 0.1).length };
