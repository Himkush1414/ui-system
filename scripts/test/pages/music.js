// The Music page in two halves (lib/beside.ts), with an invented song: which
// right half is shown and when, that nothing is cut off or lies over another,
// that its buttons do what they say, and that it asks for the loudness only
// while something plays.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const calls = (cmd) => bench.calls.filter(([c]) => c === cmd);
const half = () => doc.querySelector("[data-beside]");
const kind = () => half()?.dataset.beside;
const button = (label, el = doc) => [...el.querySelectorAll("button")].find((b) => b.getAttribute("aria-label")?.startsWith(label));
const PLAYERS = [{ id: 7, app: "demo:music", playing: true }, { id: 9, app: "demo:browser", playing: false }];
const song = (o = {}) => bench.emit("media-changed", { title: "Morning Light", artist: "Demo Artist", playing: true, app: "demo:music", art: null, position: 20_000, duration: 200_000, at: Date.now(), canNext: true, canPrevious: true, canSeek: true, canShuffle: true, canRepeat: true, shuffle: false, repeat: "none", rate: 1, players: PLAYERS.slice(0, 1), player: 7, ...o });
const want = async (beside, lyrics = true) => (bench.set({ overrides: { notch: { music: { beside }, lyrics, messages: { song: false } } } }), await pause(420));
/** Everything in both halves is inside its own half, and the halves are alike. */
const fits = (name) => {
  const a = doc.querySelector("[data-picture]")?.getBoundingClientRect(), b = half()?.getBoundingClientRect();
  if (!a || !b) return void bad.push(`${name}: a half is missing`);
  check(`${name}: halves of ${Math.round(a.width)} and ${Math.round(b.width)}`, Math.abs(a.width - b.width) < 1.5 && Math.abs(a.height - b.height) < 1.5 && a.right <= b.left);
  for (const [box, at] of [[doc.querySelector("[data-picture]"), a], [half(), b]])
    for (const el of box.querySelectorAll("button, [role=slider], canvas")) {
      if (el.closest("[data-words]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < at.left - 0.5 || r.right > at.right + 0.5 || r.top < at.top - 0.5 || r.bottom > at.bottom + 0.5)) bad.push(`${name}: ${el.getAttribute("aria-label") ?? el.tagName} sticks out`);
    }
};
await pause(500);
bench.lyrics = null;
song({ title: "No words" });
await want("auto");
check(`no words, yet it shows ${kind()}`, kind() === "sound");
fits("sound");
const c = half().querySelector("[data-levels] canvas");
if (!c) return { bad: [...bad, "no bars"] };
const lit = () => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 100; return n; };
check("the bars are not drawn at the screen's own pixels", c.width === Math.round(c.getBoundingClientRect().width * win.devicePixelRatio));
let had = calls("audio_peak").length;
await pause(1000);
check(`${calls("audio_peak").length - had} questions a second`, calls("audio_peak").length - had >= 8 && calls("audio_peak").length - had <= 24);
const loud = lit();
song({ title: "No words", playing: false });
await pause(2600);
had = calls("audio_peak").length;
const dots = lit();
await pause(500);
check("paused, it still asks", calls("audio_peak").length === had);
check(`paused: ${dots} lit pixels, playing ${loud}`, dots > 0 && dots <= loud && lit() === dots);
button("Plays on", half())?.click();
await pause(40);
check("the output is no way to Windows' own page", calls("sys_open_settings").at(-1)?.[1].page === "ms-settings:sound");
check("no volume", !!half().querySelector('[role="slider"]'));
// Words that run with the song take the place by themselves; plain ones do not.
bench.lyrics = "[00:00.50]One\n[00:19.00]Two\n[00:40.00]Three";
song({ title: "With words" });
await pause(700);
check(`timed words, yet ${kind()}`, kind() === "lyrics" && half().querySelector("[aria-current=true]")?.textContent === "Two");
fits("lyrics");
bench.lyrics = "Only\nto read";
song({ title: "Plain words" });
await pause(500);
check(`plain words by themselves: ${kind()}`, kind() === "sound");
await want("lyrics");
check("asked for, plain words are not shown", kind() === "lyrics" && half().textContent.includes("to read"));
button("Lyrics", half()).click();
await pause(700);
check("the button does not open the words over the whole page", !!doc.querySelector("[data-lyrics]") && !half());
button("Close the lyrics").click();
await pause(600);
check("and not back", !!half());
await want("lyrics", false);
check(`lyrics off: ${kind()}`, kind() === "sound" && !button("Lyrics"));
// Several players.
await want("players");
check(`one player: ${kind()}`, kind() === "sound");
song({ players: PLAYERS });
await pause(400);
check(`two players: ${kind()}`, kind() === "players" && button("", half()) && half().querySelectorAll('[aria-label="Every player"] button').length === 2);
fits("players");
half().querySelectorAll('[aria-label="Every player"] button')[1].click();
await pause(60);
check("a click does not choose the player", calls("media_choose").at(-1)?.[1].id === 9);
// As it was before.
await want("full");
check("full width is not full", !half() && doc.querySelector("[data-picture]").getBoundingClientRect().width > 400 && !!button("Lyrics"));
return { bad };
