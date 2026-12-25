// Settings > Dock: which browser windows have a profile, and why one has not.
// Made-up windows and profiles only.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const dot = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><circle cx='5' cy='5' r='5'/></svg>";
const w = (hwnd, title) => ({ hwnd, title, minimized: false, onCurrentDesktop: true });
const app = (name, exe, windows) => ({ key: exe, name, exe: `C:\\Test\\${exe}`, icon: null, windows });
bench.apps = [
  app("Browser", "chrome.exe", [w(910, "Weather"), w(911, "News"), w(912, "Private"), w(914, "Gone")]),
  app("Notes", "notepad.exe", [w(915, "Ideas")]),
];
bench.profiles = { 910: { id: "Default", name: "Alex", picture: dot }, 911: { id: "Profile 1", name: "Work (made up)", picture: null }, 914: { miss: "closed" } };
await pause(300);
[...doc.querySelectorAll("aside nav button")].find((b) => b.textContent.trim() === "Dock").click();
await pause(200);
bench.set({ overrides: { dock: { style: "window" } } });
await pause(500);
const text = () => doc.querySelector("main").innerText;
const button = (t) => [...doc.querySelectorAll("main button")].find((b) => b.textContent.trim() === t);
button("Look again")?.click();
await pause(300);
check(`the numbers: ${text().match(/\d+ windows? found[^.]*/)?.[0]}`, /4 windows found, 2 matched to a profile/.test(text()));
const asked = bench.calls.filter(([c]) => c === "profile_report").at(-1)?.[1].hwnds;
check(`asked about ${asked}`, asked?.join() === "910,911,912,914");
check("the list is open by itself", !doc.querySelector("[data-profile-report]"));
button("Show the list")?.click();
await pause(150);
const rows = [...(doc.querySelector("[data-profile-report]")?.children ?? [])];
check(`${rows.length} rows`, rows.length === 4);
check("the picture, and a letter without one", !!rows[0]?.querySelector("img") && !rows[1]?.querySelector("img") && rows[1]?.textContent.includes("Work"));
check("no reason for the silent one", /tells Windows nothing/.test(rows[2]?.textContent ?? ""));
check("no reason for the closed one", /just closed/.test(rows[3]?.textContent ?? ""));
check("a window's title is shown", !/Weather|News|Gone/.test(doc.querySelector("[data-profile-report]")?.textContent ?? ""));
bench.apps = [app("Notes", "notepad.exe", [w(915, "Ideas")])];
button("Look again").click();
await pause(300);
check("no browser open", /No browser window is open/.test(text()));
return { bad };
