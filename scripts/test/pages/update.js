// The update banner with a made-up newer version: nothing is fetched before
// Download is pressed; progress, ready, failed; a copy without a key only has
// the link; no news, no banner and no badge.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const q = new URLSearchParams(win.location.search);
const news = q.get("update") === "1", manual = q.get("manual") === "1";
const did = (c) => bench.calls.filter(([x]) => x === c).length;
const banner = () => doc.querySelector('[aria-label="Update"]');
const press = async (label) => ([...banner().querySelectorAll("button")].find((b) => b.textContent === label)?.click(), await pause(120));
const tell = async (stage, more = {}) => (bench.emit("update-progress", { stage, done: 0, size: 0, version: "0.2.0", error: null, ...more }), await pause(120));
const go = async (label) => ([...doc.querySelectorAll("nav button, aside button")].find((b) => b.textContent.startsWith(label)).click(), await pause(300));
await pause(500);
if (!news) {
  check("no news: no banner, no badge", !banner() && !doc.querySelector('[aria-label="Update available"]'));
  await go("General");
  [...doc.querySelectorAll("button")].find((b) => b.textContent === "Check for updates").click();
  await pause(200);
  check("checked when asked", did("update_check") === 1 && /You have the newest version/.test(doc.querySelector("main").textContent) && !banner());
  return { bad };
}
check("the banner on Home", /New version 0\.2\.0 available\. Download\?/.test(banner()?.textContent));
check("a badge", !!doc.querySelector('[aria-label="Update available"]'));
check("nothing was fetched by itself", !did("update_download") && !did("update_finish"));
if (manual) {
  const names = [...banner().querySelectorAll("button")].map((b) => b.textContent);
  check(`only the link (${names})`, names.join() === "What is new");
  return { bad };
}
await go("General");
await press("Download");
check("Download asks for it once", did("update_download") === 1);
await tell("downloading", { done: 25, size: 100 });
const bar = banner().querySelector('[role="progressbar"]');
check(`progress (${banner().textContent})`, /25 %/.test(banner().textContent) && bar?.getAttribute("aria-valuenow") === "25");
await press("Stop");
check("can be stopped", did("update_stop") === 1);
await tell("failed", { error: "The download is damaged. Nothing was changed; try again." });
check("a failure in words, and again", /damaged/.test(banner().textContent) && /Try again/.test(banner().textContent));
await tell("checking", { done: 100, size: 100 });
check("checking", /Checking the signature/.test(banner().textContent));
await tell("ready");
check("ready, still not installed", /Restart to finish/.test(banner().textContent) && !did("update_finish"));
await press("Restart to finish");
check("finishes when pressed", did("update_finish") === 1);
return { bad };
