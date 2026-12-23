// The moving skies, backgrounds of the whole notch (views/notch/SkyBack.tsx):
// painted on a canvas, from the closed notch's size to the largest open one,
// always the same stars, everything from the time alone, so nothing is stored
// and nothing drifts apart.

export type SkyId = "none" | "stars" | "galaxy" | "milkyway" | "falling" | "nebula" | "aurora" | "fireflies" | "snow" | "bubbles";
export const SKY_KINDS: { id: SkyId; label: string }[] = [
  { id: "none", label: "None" }, { id: "stars", label: "Stars" }, { id: "galaxy", label: "Galaxy" }, { id: "milkyway", label: "Milky Way" }, { id: "falling", label: "Falling" },
  { id: "nebula", label: "Nebula" }, { id: "aurora", label: "Aurora" }, { id: "fireflies", label: "Fireflies" }, { id: "snow", label: "Snow" }, { id: "bubbles", label: "Bubbles" },
];
/** The ground each is painted on, its middle and its rim. */
export const GROUND: Record<Exclude<SkyId, "none">, [string, string]> = {
  stars: ["#141b3d", "#05060f"], galaxy: ["#2a1748", "#07050f"], milkyway: ["#17203f", "#04050d"], falling: ["#152048", "#05070f"], nebula: ["#2b1240", "#080512"],
  aurora: ["#0c2b33", "#04080f"], fireflies: ["#10291d", "#040a08"], snow: ["#2c4166", "#0c1424"], bubbles: ["#0c4260", "#041420"],
};

type Ctx = Pick<CanvasRenderingContext2D, "fillStyle" | "globalAlpha" | "fillRect" | "beginPath" | "arc" | "fill" | "createRadialGradient" | "createLinearGradient" | "globalCompositeOperation" | "strokeStyle" | "lineWidth" | "stroke" | "moveTo" | "lineTo" | "clearRect" | "save" | "restore" | "translate" | "rotate" | "scale" | "lineCap">;

const { sin, cos, PI } = Math;
/** 0 to 1, always the same for the same number. */
export const lot = (i: number) => {
  const x = sin(i * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
const part = (x: number) => x - Math.floor(x);

function dot(g: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  g.globalAlpha = Math.max(0, Math.min(1, alpha));
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, 2 * PI);
  g.fill();
}
/** Soft light. */
function cloud(g: Ctx, x: number, y: number, r: number, rgb: string, alpha: number) {
  const l = g.createRadialGradient(x, y, 0, x, y, r);
  l.addColorStop(0, `rgba(${rgb},${alpha})`);
  l.addColorStop(0.5, `rgba(${rgb},${alpha * 0.42})`);
  l.addColorStop(1, `rgba(${rgb},0)`);
  g.globalAlpha = 1;
  g.fillStyle = l;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function stars(g: Ctx, w: number, h: number, t: number, count: number, drift: number, seed = 0) {
  const size = w > 160 ? 1.4 : 1;
  for (let i = 0; i < count; i++) {
    const deep = 0.35 + 0.65 * lot(i + seed);
    const x = part(lot(i * 3 + 1 + seed) - (t * drift * deep) / w) * w;
    dot(g, x, lot(i * 3 + 2 + seed) * h, (0.35 + 0.55 * deep) * size, i % 5 ? "#ffffff" : "#ffe3b0", (0.35 + 0.65 * deep) * (0.72 + 0.28 * sin(t * (0.9 + 2 * lot(i + 50)) + i)));
  }
}

/** One picture of sky `id` at `t` seconds, `w` by `h` px. `veil`: how much of the
 *  ground's colour is laid over it in the end, for text on it. */
export function paintSky(g: Ctx, id: SkyId, w: number, h: number, t: number, veil = 0) {
  if (id === "none") return;
  // More of everything on more room, though never as much more as the room is.
  const wide = Math.sqrt((w * h) / 2240);
  const many = (n: number) => Math.round(n * Math.min(4.5, Math.max(1, 1 + (wide - 1) * 0.5)));
  const size = Math.min(1.5, Math.max(1, 1 + (wide - 1) * 0.08));
  const [cx, cy, m] = [w / 2, h / 2, Math.min(w, h)];
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  const ground = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.6);
  ground.addColorStop(0, GROUND[id][0]);
  ground.addColorStop(1, GROUND[id][1]);
  g.fillStyle = ground;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "lighter";
  if (id === "stars") stars(g, w, h, t, many(34), 3.2);
  else if (id === "galaxy") {
    const large = wide > 2;
    cloud(g, cx, cy, m * (large ? 0.62 : 0.75), "190,130,255", large ? 0.4 : 0.6);
    cloud(g, cx, cy, m * (large ? 0.17 : 0.3), "255,214,170", large ? 0.5 : 0.85);
    // Two arms of soft lights that turn slowly.
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.35);
    g.scale(1, 0.48);
    for (let arm = 0; arm < 2; arm++)
      for (let i = 0, n = large ? 150 : 15; i < n; i++) {
        const at = (i * 15) / n;
        const a = at * 0.36 + arm * PI + t * 0.22;
        const r = (0.1 + at * 0.052) * w * 0.62;
        // On a large sky an arm is made of many small stars, a little apart, in a soft light.
        if (large) {
          const [ox, oy] = [(lot(i * 2 + arm * 311) - 0.5) * m * 0.3, (lot(i * 2 + 1 + arm * 311) - 0.5) * m * 0.3];
          if (i % 12 === 0) cloud(g, cos(a) * r, sin(a) * r, m * 0.24, i % 36 ? "124,104,255" : "255,130,200", 0.2 - at * 0.009);
          dot(g, cos(a) * r + ox, sin(a) * r + oy, 0.5 + 0.9 * lot(i + 5), i % 3 ? "#b9adff" : "#ffc4e6", 0.85 - at * 0.035);
        } else dot(g, cos(a) * r, sin(a) * r, m * (0.09 - at * 0.0028), i % 3 ? "#8f7dff" : "#ff9fd8", 0.5 - at * 0.022);
      }
    g.restore();
    stars(g, w, h, t, many(14), 0.6, 9);
  } else if (id === "milkyway") {
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.42);
    for (let i = 0; i < 9; i++) cloud(g, (part(i / 9 - t * 0.012) - 0.5) * w * 1.3, sin(i * 2.4) * m * 0.09, m * (0.36 + 0.12 * lot(i)), i % 3 === 1 ? "255,196,168" : "150,170,255", 0.3);
    for (let i = 0; i < many(46); i++) dot(g, (part(lot(i) - t * 0.012) - 0.5) * w * 1.3, (lot(i + 90) - 0.5) * (lot(i + 40) + 0.35) * m * 0.62, (0.3 + 0.35 * lot(i + 7)) * size, "#ffffff", 0.35 + 0.5 * lot(i + 3));
    g.restore();
    stars(g, w, h, t, many(12), 0.5, 20);
  } else if (id === "falling") {
    stars(g, w, h, t, many(20), 0.7, 4);
    g.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      // Each has its own pause; a new place every time.
      const at = t / (2.6 + i * 1.3) + i * 0.37;
      const [go, turn] = [part(at) * 2.2, Math.floor(at)];
      if (go > 1) continue;
      const [x, y] = [(0.25 + 0.9 * lot(turn * 7 + i)) * w - go * w * 0.6, (lot(turn * 5 + i) * 0.5 - 0.1) * h + go * h * 0.95];
      const l = g.createLinearGradient(x, y, x + w * 0.2, y - h * 0.32);
      l.addColorStop(0, "rgba(255,255,255,1)");
      l.addColorStop(1, "rgba(150,190,255,0)");
      g.globalAlpha = sin(PI * go);
      g.strokeStyle = l;
      g.lineWidth = 1.1 * size;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w * 0.2, y - h * 0.32);
      g.stroke();
    }
  } else if (id === "nebula") {
    const lights = ["255,84,150", "120,92,255", "64,190,255", "255,150,84"];
    lights.forEach((c, i) => cloud(g, cx + cos(t * 0.17 * (i % 2 ? 1 : -1) + i * 1.7) * w * 0.27, cy + sin(t * 0.23 + i * 2.1) * h * 0.24, m * (0.62 + 0.1 * sin(t * 0.4 + i)), c, 0.5));
    stars(g, w, h, t, many(16), 0.5, 30);
  } else if (id === "aurora") {
    stars(g, w, h, t, many(10), 0.3, 12);
    // The same folds on every width: a few more of them on a large one.
    const [step, u] = [Math.max(2, w / 260), (70 / w) * Math.min(2.4, Math.max(1, wide * 0.4))];
    ["72,255,178", "74,190,255", "190,110,255"].forEach((c, k) => {
      for (let x = 0; x <= w + step; x += step) {
        const y = h * (0.62 - k * 0.12) + sin(x * u * 0.09 + t * (0.7 + k * 0.2) + k * 2) * h * 0.12 + sin(x * u * 0.21 - t * 0.5) * h * 0.05;
        const tall = h * (0.42 + 0.18 * sin(x * u * 0.13 + t * 0.9 + k));
        const l = g.createLinearGradient(0, y - tall, 0, y);
        l.addColorStop(0, `rgba(${c},0)`);
        // Soft at its lower edge too, so its columns never show as steps.
        l.addColorStop(0.8, `rgba(${c},0.17)`);
        l.addColorStop(1, `rgba(${c},0)`);
        g.globalAlpha = 1;
        g.fillStyle = l;
        // Each lies half over the next one: no edge between them.
        g.fillRect(x - step, y - tall, 2 * step, tall);
      }
    });
  } else if (id === "fireflies") {
    for (let i = 0; i < many(11); i++) {
      const [x, y] = [(0.5 + 0.46 * sin(t * (0.18 + 0.1 * lot(i)) + i * 2.4)) * w, (0.5 + 0.42 * sin(t * (0.25 + 0.12 * lot(i + 20)) + i * 1.3)) * h];
      const on = Math.max(0, sin(t * (0.9 + 0.7 * lot(i + 9)) + i * 1.9));
      cloud(g, x, y, m * (wide > 2 ? 0.08 : 0.15), "214,255,110", 0.6 * on);
      dot(g, x, y, 0.7 * size, "#fbffd0", 0.25 + 0.75 * on);
    }
  } else if (id === "snow") {
    for (let i = 0; i < many(26); i++) {
      const deep = 0.35 + 0.65 * lot(i);
      dot(g, part(lot(i + 60) + 0.025 * sin(t * 0.8 + i)) * w, part(lot(i + 80) + (t * 5.5 * deep) / h) * h, (0.5 + 0.8 * deep) * size, "#ffffff", 0.3 + 0.55 * deep);
    }
  } else {
    for (let i = 0; i < many(12); i++) {
      const up = part(lot(i) + (t * (0.05 + 0.09 * lot(i + 5))));
      const r = (1 + 2.2 * lot(i + 33)) * size * size;
      const [x, y] = [(0.06 + 0.88 * lot(i + 12)) * w + sin(t + i) * 1.5, h * (1.1 - 1.2 * up)];
      g.globalAlpha = 0.75 * sin(PI * up);
      g.strokeStyle = "#a9ecff";
      g.lineWidth = 0.6;
      g.beginPath();
      g.arc(x, y, r, 0, 2 * PI);
      g.stroke();
      dot(g, x - r * 0.35, y - r * 0.35, r * 0.22, "#ffffff", 0.9 * sin(PI * up));
    }
    cloud(g, cx, h, m * 0.9, "60,190,230", 0.25);
  }
  g.globalCompositeOperation = "source-over";
  if (veil > 0) {
    g.globalAlpha = veil;
    g.fillStyle = GROUND[id][1];
    g.fillRect(0, 0, w, h);
  }
  g.globalAlpha = 1;
}
