// Home in every type of notch: the buttons in one row above the song, all of
// them there, nothing over anything, with no song, one player and two.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const bench = doc.defaultView.uisDemo;
const bad = [];
const check = (name, ok) => ok || bad.push(name);
const song = (players) => bench.emit("media-changed", { title: players ? "A song with quite a long name that goes on" : null, artist: "Demo", playing: true, app: "demo:music", art: null, position: 5000, at: Date.now(), duration: 200_000, canNext: true, canPrevious: true, canSeek: true, rate: 1, shuffle: null, canShuffle: false, repeat: null, canRepeat: false, players: [7, 9].slice(0, players).map((id) => ({ id, app: null, playing: true })), player: 7 });
const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
await pause(300);
const sizes = [{ openW: 560, openH: 260 }, { openW: 500, openH: 232 }, { openW: 700, openH: 325 }, { openW: 440, openH: 210 }];
let looked = 0;
for (const style of ["attached", "floating", "side", "deck", "bead", "drop", "prism"])
  for (const size of sizes)
    for (const players of [0, 1, 2]) {
      const quick = size.openW === 440 ? ["snip", "screensaver", "desktop", "off", "lock", "mic", "focus", "emoji"] : ["snip", "screensaver", "desktop", "off"];
      bench.set({ overrides: { notch: { style, quick, sizes: { [style]: size } } } });
      song(players);
      await pause(430);
      looked++;
      const where = `${style} ${size.openW}, ${players} players`;
      const row = doc.querySelector("[data-buttons]");
      const buttons = [...(row?.querySelectorAll("button") ?? [])];
      if (buttons.length !== quick.length + 1) { bad.push(`${where}: ${buttons.length} buttons`); continue; }
      check(`${where}: Shut down is the last`, /Shut down/.test(buttons.at(-1).textContent));
      const page = doc.querySelector('[role="tabpanel"]').getBoundingClientRect();
      const r = row.getBoundingClientRect();
      const tile = doc.querySelector("[data-song]")?.getBoundingClientRect();
      check(`${where}: a song is there or not`, !!tile === players > 0);
      const zoom = r.height / 34;
      const time = [...doc.querySelectorAll('[role="tabpanel"] span')].find((s) => /^\d+:\d\d$/.test(s.textContent.trim()))?.getBoundingClientRect();
      check(`${where}: the whole row on the page`, r.top >= page.top - 1 && r.bottom <= page.bottom + 1 && Math.abs(r.height / zoom - 34) < 0.5);
      check(`${where}: the row is below the time`, time && time.top >= page.top - 5 * zoom && time.bottom - 9 * zoom <= r.top + 0.5);
      if (tile) check(`${where}: the row is above the song, all of it seen`, r.bottom <= tile.top + 0.5 && tile.bottom <= page.bottom + 1);
      if (tile) check(`${where}: no button on the song`, buttons.every((b) => !over(b.getBoundingClientRect(), tile)));
      // Each can be reached: seen at once, or after pulling the row aside.
      for (const b of buttons) {
        b.scrollIntoView({ block: "nearest", inline: "nearest" });
        const x = b.getBoundingClientRect();
        if (x.left < r.left - 1 || x.right > r.right + 1 || x.top < r.top || x.bottom > r.bottom) bad.push(`${where}: "${b.title}" is cut`);
      }
      const dots = doc.querySelector('[role="radiogroup"][aria-label="Players"]')?.getBoundingClientRect();
      check(`${where}: dots for two`, !!dots === players > 1 && (!dots || (dots.top >= tile.bottom - 0.5 && dots.bottom <= page.bottom + 2 * zoom)));
      // What Windows lets through to us is as large as what is drawn.
      const hit = bench.calls.filter(([c]) => c === "notch_hit").at(-1)?.[1].shapes?.[0];
      const lowest = (dots ?? tile ?? r).bottom;
      check(`${where}: inside the clickable shape`, !hit || hit.y + hit.h >= lowest);
    }
// The button only asks; Cancel calls it off.
const acted = () => bench.calls.filter(([c, a]) => c === "system_action" || (c === "action" && a)).length;
const before = acted();
[...doc.querySelectorAll("[data-buttons] button")].at(-1).click();
await pause(300);
const ask = doc.querySelector('[role="alertdialog"]');
check("Shut down asks first", /Cancel/.test(ask?.textContent ?? ""));
[...(ask?.querySelectorAll("button") ?? [])].find((b) => b.textContent.trim() === "Cancel")?.click();
await pause(200);
check("Cancel calls it off", !doc.querySelector('[role="alertdialog"]') && acted() === before);
const failed = bench.calls.filter(([c, a]) => c === "ui_log" && /failed/.test(a?.msg ?? "")).map(([, a]) => a.msg);
check(`failed on the way: ${failed[0]}`, !failed.length);
return { bad: bad.slice(0, 14), seen: looked };
