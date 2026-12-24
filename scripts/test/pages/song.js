// The aurora on the closed notch, in every type: on the flat bottom edge, right,
// forward only, still while paused, back on a new song, out for a stream, moved
// by a made-up loudness, asleep when nobody can see it.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const set = async (notch, ms = 120) => {
  bench.set({ overrides: { notch } });
  await pause(ms);
};
const base = { title: "One", artist: "Demo", playing: true, app: "demo:music", art: null, position: 50_000, duration: 200_000, canNext: true, canPrevious: true, canSeek: true, rate: 1, shuffle: null, canShuffle: false, repeat: null, canRepeat: false, players: [], player: 1 };
const play = async (m, ms = 200) => {
  bench.emit("media-changed", { ...base, at: Date.now(), ...m });
  await pause(ms);
};
const line = () => doc.querySelector("[data-song-line]");
const share = () => (line() ? Number(line().dataset.songLine) : null);
const near = (a, b, d = 0.012) => a !== null && Math.abs(a - b) <= d;
await set({ messages: { song: false } }, 600);
/** What is painted: the columns and rows with any light, in the page's px. */
const lit = () => {
  const el = line();
  if (!el) return null;
  const { data, width, height } = el.getContext("2d").getImageData(0, 0, el.width, el.height);
  const b = el.getBoundingClientRect();
  let [l, r, up, max, sum] = [1e9, -1, 1e9, 0, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const a = data[4 * (y * width + x) + 3];
      sum += a;
      if (a > max) max = a;
      if (a > 6) [l, r, up] = [Math.min(l, x), Math.max(r, x), Math.min(up, y)];
    }
  return { left: b.left + l, right: b.left + r + 1, top: b.top + up, bottom: b.bottom, max, sum, box: b };
};
const button = () => doc.querySelector('button[aria-label$="Open the notch"]').getBoundingClientRect();
for (const style of ["attached", "floating", "side", "deck", "bead", "mac", "full", "drop", "prism"])
  for (const look of ["aurora", "edge"]) { // "edge": Edge glow, saved by an older version
    await set({ style, songLine: { on: true, style: look } }, 350);
    await play({}, 90);
    check(`${style}, ${look}: a quarter (${share()})`, near(share(), 0.25));
    await play({ position: 199_000 }, 90);
    const [p, b] = [lit(), button()];
    const corner = style === "bead" ? 0 : 6;
    check(`${style}, ${look}: on the bottom edge (${JSON.stringify([p, b])})`, p && p.max > 40 && p.max < 215 && Math.abs(p.bottom - b.bottom) <= 1.5 && p.left >= b.left + corner && p.right <= b.right - corner);
    check(`${style}, ${look}: in its middle`, Math.abs(p.box.left + p.box.width / 2 - (b.left + b.width / 2)) <= 1);
    check(`${style}, ${look}: below the time (${p.top} of ${b.top} to ${b.bottom})`, style === "bead" || p.top > b.top + b.height * 0.55);
  }
await set({ style: "attached", songLine: { style: "aurora" } });
await play({ position: 50_000 });
const from = share();
await pause(2300);
check(`it moves on (${from} to ${share()})`, share() > from + 0.007 && share() < from + 0.02);
await play({ position: 150_000 });
check("a seek is followed", near(share(), 0.75));
await play({ position: 20_000 });
check("also backwards", near(share(), 0.1));
await play({ position: 100_000, playing: false });
const held = share();
await pause(1300);
const glow = () => Number(doc.defaultView.getComputedStyle(line()).opacity);
check(`paused: still, and there for a moment (${glow()})`, near(held, 0.5) && share() === held && glow() === 1);
await pause(1700);
check(`gone after two seconds (${glow()})`, glow() === 0);
await play({ position: 100_000 }, 400);
await pause(400);
check("playing again: back", glow() === 1);
// It moves with a made-up loudness, calmly without one.
const watch = async (ms) => {
  const all = [];
  for (let t = 0; t < ms; t += 40) all.push(lit().sum), await pause(40);
  return (Math.max(...all) - Math.min(...all)) / Math.max(...all);
};
const drum = doc.defaultView.setInterval(() => bench.emit("beat", { strength: 0.9, period: 500 }), 500);
await play({ position: 150_000 }, 1500);
const loud = await watch(1600);
doc.defaultView.clearInterval(drum);
await pause(6500);
const calm = await watch(1200);
check(`it swells with the music (${loud.toFixed(2)}), and is calm without a signal (${calm.toFixed(2)})`, loud > 0.18 && calm > 0.002 && calm < loud / 2);
/** Does the app listen for beats now? The level itself is never asked for. */
const ears = () => !!bench.calls.filter(([c]) => c === "audio_beat").at(-1)?.[1]?.on;
check("the loudness is not asked for again and again", !bench.calls.some(([c]) => c === "audio_peak"));
bench.idle = true;
await pause(100);
bench.emit("away-changed", true);
await pause(60);
bench.emit("away-changed", false);
await pause(900);
const still0 = lit().sum;
await pause(700);
check(`nobody there: gone and at rest (${glow()}, listens ${ears()})`, glow() === 0 && !ears() && lit().sum === still0);
bench.idle = false;
await pause(2900);
check("back when someone is", glow() === 1 && ears());
await play({ position: 100_000 }, 400);
await set({ songLine: { style: "wave" } });
check("Wave: nothing on the closed notch", !line());
await set({ songLine: { style: "aurora" } });
const old = line();
await play({ title: "Two", position: 0 });
check("a new song starts a new line", near(share(), 0) && line() !== old);
for (const odd of [{ duration: 0 }, { duration: 9e12 }, { position: 0, at: 0 }, { title: null }]) {
  await play(odd);
  check(`no line for ${JSON.stringify(odd)}`, !line());
}
await play({});
bench.emit("away-changed", true);
await pause(100);
const slept = share();
await pause(1300);
check("locked: nothing moves", share() === slept);
bench.emit("away-changed", false);
await pause(200);
check("and back at the right place", near(share(), 0.257));
bench.emit("fullscreen", true);
await pause(500);
const hidden = share();
await pause(1300);
check("hidden: nothing moves", share() === hidden);
bench.emit("fullscreen", false);
await set({ songLine: { on: false } });
check("off is off", !line());
// The backgrounds: only when open, unless asked for; "Album" only with a song.
const back = () => doc.querySelector("[data-back]");
/** Seen now: in the part (open or closed) that is shown. */
const seen = () => [...doc.querySelectorAll("[data-part]")].some((p) => p.style.opacity === "1" && p.querySelector("[data-back]")?.style.opacity === "1");
await set({ paint: { back: "none" } });
check("black has nothing on it", !back());
for (const id of ["glass", "graphite", "aurora", "stars", "lagoon", "ember", "plum", "moss"]) {
  await set({ paint: { back: id } }, 50);
  check(`${id}: not on the closed notch`, back()?.dataset.back === id && !seen());
}
await set({ paint: { back: "plum", gradientClosed: true } });
check("on the closed notch too, when asked for", seen());
const cover = Object.assign(doc.createElement("canvas"), { width: 28, height: 28 });
Object.assign(cover.getContext("2d"), { fillStyle: "#d03060" }).fillRect(0, 0, 28, 28);
await play({ art: cover.toDataURL() });
await set({ paint: { back: "album" } }, 300);
check("album: the song's colour", seen());
await play({ art: cover.toDataURL(), playing: false });
check("album: paused, it fades to black", back() && !seen());
await set({ paint: { back: "nonsense" } });
check("an unknown background is black", !back() && !!doc.querySelector('button[aria-label$="Open the notch"]'));
await play({ position: 90_000 });
await set({ songLine: { on: true, style: "wave" } });
bench.emit("dev-notch", "open:music");
await pause(900);
check("Wave: the player's line in colours", !!doc.querySelector("[data-wave=colours]"));
const failed = bench.calls.filter(([c, a]) => c === "ui_log" && /failed/.test(a?.msg ?? "")).map(([, a]) => a.msg);
check(`failed on the way: ${failed[0]}`, !failed.length);
return { bad };
