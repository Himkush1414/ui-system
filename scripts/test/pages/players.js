// Two pretend players: dots under the song, a pull or a click for the other one,
// and every button means the one that is shown. On Home and on the Music page.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const calls = (c) => bench.calls.filter(([x]) => x === c).map(([, a]) => a);
const PLAYERS = [{ id: 7, app: "demo:music", playing: true }, { id: 9, app: "demo:browser", playing: true }];
const songs = { 7: { title: "Song of seven", position: 50_000, app: "demo:music" }, 9: { title: "Song of nine", position: 150_000, app: "demo:browser" } };
const show = async (id, players = PLAYERS) => {
  bench.emit("media-changed", { artist: "Demo", playing: true, art: null, at: Date.now(), duration: 200_000, canNext: true, canPrevious: true, canSeek: true, rate: 1, shuffle: null, canShuffle: false, repeat: null, canRepeat: false, ...songs[id], players, player: id });
  await pause(320);
};
const dots = () => [...doc.querySelectorAll('[role="radiogroup"][aria-label="Players"] [role="radio"]')];
const tile = () => doc.querySelector("[data-song], [data-picture]");
const pull = async (dx, from = tile()) => {
  const r = from.getBoundingClientRect();
  const [x, y] = [r.left + r.width * 0.45, r.top + r.height * 0.4];
  const at = doc.elementFromPoint(x, y);
  const send = (type, d, buttons) => at.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX: x + d, clientY: y, button: type === "pointermove" ? -1 : 0, buttons, isPrimary: true }));
  // A made-up press cannot be captured: the tile hears it anyway.
  const el = tile();
  el.setPointerCapture = () => {};
  send("pointerdown", 0, 1);
  for (let i = 1; i <= 8; i++) { send("pointermove", (dx * i) / 8, 1); await pause(12); }
  send("pointerup", dx, 0);
  at.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x + dx, clientY: y }));
  await pause(60);
};
const tab = async (name) => {
  doc.querySelector(`button[aria-label="${name}"]`).click();
  await pause(350);
};
await pause(300);
for (const page of ["Home", "Music"]) {
  await tab(page);
  await show(7);
  check(`${page}: two dots, the first is shown`, dots().length === 2 && dots()[0].getAttribute("aria-checked") === "true");
  let had = calls("media_choose").length;
  await pull(-140);
  check(`${page}: pulled left, the next player`, calls("media_choose").length === had + 1 && calls("media_choose").at(-1).id === 9);
  check(`${page}: a pull is not a click`, doc.querySelector('[role="tabpanel"]').getAttribute("aria-label") === page);
  await show(9);
  check(`${page}: its song, the second dot`, tile().textContent.includes("Song of nine") && dots()[1].getAttribute("aria-checked") === "true");
  had = calls("media_choose").length;
  await pull(-140);
  check(`${page}: nobody further on that side`, calls("media_choose").length === had);
  await pull(9);
  check(`${page}: a small movement changes nothing`, calls("media_choose").length === had);
  await pull(140);
  check(`${page}: pulled right, back again`, calls("media_choose").at(-1).id === 7 && calls("media_choose").length === had + 1);
  // The app moves on before anything else is asked: the buttons name no player,
  // they mean the one that is chosen (media.rs), so each choice comes first.
  await show(7);
  had = calls("media_choose").length;
  dots()[1].click();
  await pause(60);
  check(`${page}: a click on the dot`, calls("media_choose").length === had + 1 && calls("media_choose").at(-1).id === 9);
  await show(9);
  for (const [label, action] of [["Pause", "play-pause"], ["Next", "next"], ["Previous", "previous"]]) {
    had = calls("media_choose").length;
    tile().querySelector(`button[aria-label="${label}"]`).click();
    await pause(40);
    check(`${page}: ${label}, and still the same player`, calls("media_do").at(-1)?.action === action && calls("media_choose").length === had);
  }
  if (page === "Music") {
    const line = doc.querySelector('[role="slider"][aria-label="Position in the song"]');
    check(`its own position (${line.getAttribute("aria-valuenow")} s)`, Math.abs(Number(line.getAttribute("aria-valuenow")) - 150) <= 2);
  }
  await show(7, PLAYERS.slice(0, 1));
  check(`${page}: one player, no dots`, dots().length === 0);
}
const failed = calls("ui_log").filter((a) => /failed/.test(a?.msg ?? ""));
check(`failed on the way: ${failed[0]?.msg}`, !failed.length);
return { bad };
