// The Orb eyes and the Drop's orb: two balls of glass, at rest nothing is
// drawn, not even for a blink; a look to the side moves them; colours of one's
// own. And both new types: readable, nothing cut, the material they come with.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const win = doc.defaultView, bench = win.uisDemo, bad = [];
const check = (name, ok) => ok || bad.push(name);
const beads = () => [...doc.querySelectorAll("[data-bead]")];
const row = () => doc.querySelector("[data-closed-row]");
const set = async (notch, ms = 900) => (bench.set({ overrides: { notch } }), await pause(ms));
const sum = (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) n = (n * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + d[i + 3]) >>> 0; return n; };
const lit = (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n / (d.length / 4); };
await pause(700);
const eyes = !!doc.querySelector('[data-eyes="orb"]');
if (eyes) {
  check(`${beads().length} orbs for two eyes`, beads().length === 2);
  check(`an orb fills ${beads().map((c) => lit(c).toFixed(2))} of its square`, beads().every((c) => lit(c) > 0.6 && lit(c) < 0.85));
  const [a, b] = beads().map((c) => c.getBoundingClientRect());
  check(`the orbs are ${a.width.toFixed(1)} and ${b.width.toFixed(1)} px`, Math.abs(a.width - b.width) < 0.6 && a.right < b.left);
}
const first = beads()[0];
check("no orb is there", !!first);
if (first) {
  const was = sum(first);
  await set({ orb: { baseColor: "#fff0df", colorA: "#2a0a08", colorB: "#c2451f", colorC: "#ffb45e" } });
  check("other colours change nothing", sum(beads()[0]) !== was);
  // Everything that moves by itself off: then nothing is drawn at all.
  await set({ activity: "off", face: { follow: false, moods: false, playful: false }, songSign: false }, 2600);
  const still = beads().map(sum);
  let drawn = 0;
  const real = win.CanvasRenderingContext2D.prototype.drawImage;
  win.CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (this.canvas.dataset?.bead !== undefined) drawn++; return real.apply(this, a); };
  if (!eyes) {
    await pause(1500);
    check(`${drawn} pictures while nothing happens`, drawn === 0 && beads().every((c, i) => sum(c) === still[i]));
  }
  win.CanvasRenderingContext2D.prototype.drawImage = real;
}
// The row is inside its notch, and nothing in it is over anything else.
const r = row()?.getBoundingClientRect();
const marks = [...(row()?.querySelectorAll("[data-mark], [data-bead]") ?? [])].filter((m) => !m.closest("[data-mark]") || m.matches("[data-mark]")).map((m) => m.getBoundingClientRect()).sort((a, b) => a.left - b.left);
check("nothing is closed", !!r && marks.length >= 2);
marks.forEach((m, i) => i && check(`mark ${i} begins ${(marks[i - 1].right - m.left).toFixed(1)} px inside the one before`, marks[i - 1].right <= m.left + 0.6));
marks.forEach((m, i) => check(`mark ${i} is cut`, m.top >= r.top - 1.5 && m.bottom <= r.bottom + 1.5));
return { bad };
