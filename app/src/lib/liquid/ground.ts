// The notch's backgrounds drawn into a canvas, for the glass that bends them:
// the same lights as lib/backgrounds.ts has in CSS, the gradients and the skies.
import { hex, type Rgb } from "../colour";
import { paintSky, type SkyId } from "../skies";

export type Ground =
  | { kind: "back"; id: string; colors: Rgb[] }
  | { kind: "gradient"; from: string; to: string }
  | { kind: "sky"; sky: SkyId; t: number };

const clear = (c: Rgb) => `rgba(${c.map(Math.round).join(",")},0)`;

export function paintGround(g: CanvasRenderingContext2D, w: number, h: number, b: Ground) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (b.kind === "sky") return paintSky(g, b.sky, w, h, b.t, 0.42);
  if (b.kind === "gradient") {
    // CSS' 115 degrees.
    const a = ((115 - 90) * Math.PI) / 180;
    const half = (Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))) / 2;
    const l = g.createLinearGradient(w / 2 - Math.cos(a) * half, h / 2 - Math.sin(a) * half, w / 2 + Math.cos(a) * half, h / 2 + Math.sin(a) * half);
    l.addColorStop(0, b.from);
    l.addColorStop(1, b.to);
    g.fillStyle = l;
    return g.fillRect(0, 0, w, h);
  }
  const [ground, a, c = b.colors[1], d = a] = b.colors;
  g.fillStyle = hex(ground);
  g.fillRect(0, 0, w, h);
  /** A light: where and how wide, in parts of the whole. */
  const light = (x: number, y: number, rx: number, ry: number, col: Rgb) => {
    g.save();
    g.translate(x * w, y * h);
    g.scale(rx * w, ry * h);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    r.addColorStop(0, hex(col));
    r.addColorStop(0.5, `rgba(${col.map(Math.round).join(",")},.45)`);
    r.addColorStop(1, clear(col));
    g.fillStyle = r;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  if (b.id === "aurora") {
    light(0.22, 0.1, 0.5, 1.1, a);
    light(0.82, 0.3, 0.46, 1.1, c);
    light(0.55, 1.1, 0.42, 1, d);
  } else if (b.id === "ember") {
    light(0.22, 1.08, 0.62, 0.86, a);
    light(0.84, 1.12, 0.58, 0.8, c);
  } else {
    light(0.06, 0, 0.68, 1.05, a);
    light(1, 1, 0.72, 1.1, c);
  }
}
