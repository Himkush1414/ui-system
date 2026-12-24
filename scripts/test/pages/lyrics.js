// The song's words: the right line at the right time, seeking by a click, one's
// own scrolling, plain text, none at all, and that it sleeps between two lines
// and while nothing plays. Our own invented lines only.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const button = (label) => [...doc.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label);
const view = () => doc.querySelector("[data-lyrics]");
const sung = () => view()?.querySelector("[aria-current=true]");
const song = (o = {}) => bench.emit("media-changed", { title: "Morning Light", artist: "Demo Artist", playing: true, app: "demo:music", art: null, position: 0, duration: 200_000, at: Date.now(), canNext: true, canPrevious: true, canSeek: true, rate: 1, ...o });
const calls = (cmd) => bench.calls.filter(([c]) => c === cmd);
await pause(700);
bench.lyrics = "[00:00.50]One\n[00:02.00]Two\n[00:03.60]Three\n[01:00.00]Four\n" + Array.from({ length: 20 }, (_, i) => `[02:${10 + i}.00]Line ${i} which is so long that it has to go over two rows in the notch, I should think`).join("\n");
song();
await pause(200);
check("there is no button for lyrics", !!button("Lyrics"));
button("Lyrics")?.click();
await pause(900);
if (!view()) return { bad: [...bad, "the view does not open"] };
check(`asked for ${JSON.stringify(calls("lyrics_find").at(-1)?.[1])}`, calls("lyrics_find").at(-1)?.[1].title === "Morning Light" && Object.keys(calls("lyrics_find").at(-1)[1]).join() === "title,artist");
check(`at 1.1 s: ${sung()?.textContent}`, sung()?.textContent === "One");
await pause(1300);
check(`at 2.4 s: ${sung()?.textContent}`, sung()?.textContent === "Two");
await pause(1500);
check(`at 3.9 s: ${sung()?.textContent}`, sung()?.textContent === "Three");
const place = () => { const b = view().querySelector("[data-words]").getBoundingClientRect(), r = sung().getBoundingClientRect(); return (r.top + r.height / 2 - b.top) / b.height; };
await pause(650);
check(`the line stands at ${place().toFixed(2)}`, Math.abs(place() - 0.42) < 0.06);
// Left and right, nothing over another, nothing outside.
{
  const v = view().getBoundingClientRect(), w = view().querySelector("[data-words]").getBoundingClientRect();
  const left = [...view().querySelectorAll("button")].map((b) => b.getBoundingClientRect());
  check("a button is over the words", left.every((r) => r.right <= w.left && r.bottom <= v.bottom && r.top >= v.top));
  check(`the words have ${Math.round((w.width / v.width) * 100)} % of it`, w.width > v.width * 0.5 && w.right <= v.right);
}
// Between two lines nothing of the page changes.
let changes = 0;
const seen = new MutationObserver((l) => (changes += l.length));
seen.observe(view(), { subtree: true, childList: true, attributes: true, characterData: true });
await pause(900);
check(`${changes} changes of the page between two lines`, changes === 0);
// A click on a line goes there; the player answers.
[...view().querySelectorAll("[role=listitem]")].find((e) => e.textContent === "Four").click();
await pause(60);
check(`seek: ${JSON.stringify(calls("media_do").at(-1)?.[1])}`, JSON.stringify(calls("media_do").at(-1)?.[1]).includes("60000"));
song({ position: 135_000 });
await pause(900);
check(`after the seek: ${sung()?.textContent.slice(0, 7)}`, sung()?.textContent.startsWith("Line 5 "));
check(`it stands at ${place().toFixed(2)} after the seek`, Math.abs(place() - 0.42) < 0.06);
// Someone looks around: it waits for them.
const words = view().querySelector("[data-words]");
const at = () => new DOMMatrix(win.getComputedStyle(words.firstElementChild).transform).m42;
const from = at();
words.dispatchEvent(new WheelEvent("wheel", { deltaY: 160, bubbles: true, cancelable: true }));
await pause(1400);
check(`scrolled by ${Math.round(from - at())}`, Math.abs(from - at() - 160) < 3);
// Paused: the ground rests, and no loudness is asked for.
song({ position: 136_000, playing: false });
await pause(400);
const asked = calls("audio_peak").length;
await pause(900);
check(`paused, asked ${calls("audio_peak").length - asked} times how loud it is`, calls("audio_peak").length === asked);
// Plain text is only read; none says so and offers the folder.
bench.lyrics = "First\nSecond\n\nThird";
song({ title: "Another" });
await pause(500);
check("plain text", view().querySelector("[data-words]")?.dataset.words === "plain" && !sung() && view().querySelectorAll("[role=listitem]").length === 4);
bench.lyrics = null;
song({ title: "A third" });
await pause(500);
check(`none: ${view().dataset.lyrics}`, view().dataset.lyrics === "none" && view().textContent.includes("No lyrics") && !!view().textContent.match(/Choose a folder/));
[...view().querySelectorAll("button")].find((b) => b.textContent === "Choose a folder")?.click();
await pause(60);
check("the folder cannot be chosen", calls("lyrics_choose").length === 1);
// And back to the player, gently.
button("Close the lyrics").click();
await pause(90);
check("it goes at once", !!view());
await pause(400);
check("it does not go", !view() && !!button("Lyrics"));
bench.set({ overrides: { notch: { lyrics: false } } });
await pause(300);
check("switched off, its button stays", !button("Lyrics"));
return { bad };
