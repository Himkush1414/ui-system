// An icon as something our glass can be made of: its picture, cut to what is in
// it, how it leans at its rim, and how light and dark it is. Kept per picture.
import { fieldOf, type Field } from "./field";

export type Glyph = { key: string; art: HTMLCanvasElement; field: Field; /** Its darkest and lightest, 0-1. */ range: [number, number] };
const N = 144;
const known = new Map<string, Promise<Glyph | null>>();

function made(key: string, from: CanvasImageSource, w: number, h: number): Glyph | null {
  const look = document.createElement("canvas");
  look.width = look.height = N;
  const g = look.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(from, 0, 0, w, h, 0, 0, N, N);
  let px: Uint8ClampedArray;
  try {
    px = g.getImageData(0, 0, N, N).data;
  } catch {
    return null;
  }
  let [x0, y0, x1, y1] = [N, N, -1, -1];
  for (let i = 0; i < N * N; i++)
    if (px[i * 4 + 3] > 40) {
      const [x, y] = [i % N, (i / N) | 0];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  if (x1 < x0) return null;
  // All of the same size: what is in it fills the tile, with a hair of air.
  const side = Math.max(x1 - x0 + 1, y1 - y0 + 1);
  const art = document.createElement("canvas");
  art.width = art.height = N;
  const a = art.getContext("2d", { willReadFrequently: true })!;
  a.imageSmoothingQuality = "high";
  const k = (N * 0.95) / side;
  const [cx, cy] = [(x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2];
  a.setTransform(k, 0, 0, k, N / 2 - cx * k, N / 2 - cy * k);
  a.drawImage(from, 0, 0, w, h, 0, 0, N, N);
  const data = a.getImageData(0, 0, N, N).data;
  const mask = new Uint8ClampedArray(N * N);
  const tones: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    mask[i] = data[i * 4 + 3];
    if (mask[i] > 128 && i % 3 === 0) tones.push(0.3 * data[i * 4] + 0.55 * data[i * 4 + 1] + 0.15 * data[i * 4 + 2]);
  }
  tones.sort((p, q) => p - q);
  const tone = (t: number) => (tones[Math.floor(t * (tones.length - 1))] ?? 0) / 255;
  const range: [number, number] = [tone(0.03), tone(0.97)];
  // All of one shade: a light glass of its own.
  if (range[1] - range[0] < 0.06) range[0] = Math.max(0, range[1] - 0.6);
  return { key, art, field: fieldOf(mask, N, N, 15), range };
}

export function glyphOf(key: string, url: string): Promise<Glyph | null> {
  const has = known.get(key);
  if (has) return has;
  const p = new Promise<Glyph | null>((done) => {
    const img = new Image();
    // Icons come from their own address: only so may their pixels be read.
    img.crossOrigin = "anonymous";
    img.onload = () => done(made(key, img, img.naturalWidth || N, img.naturalHeight || N));
    img.onerror = () => done(null);
    img.src = url;
  });
  known.set(key, p);
  // One that could not be read is tried again when it is next wanted.
  void p.then((g) => g ?? known.delete(key));
  return p;
}
/** Of our own drawing, on a square of 100. */
export function drawnGlyph(key: string, paint: (g: CanvasRenderingContext2D) => void, range?: [number, number]): Promise<Glyph | null> {
  const has = known.get(key);
  if (has) return has;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  g.scale(N / 100, N / 100);
  paint(g);
  const is = made(key, c, N, N);
  if (is && range) is.range = range;
  const p = Promise.resolve(is);
  known.set(key, p);
  return p;
}

/** The bin, empty or with something in it. */
export const bin = (full: boolean) => (g: CanvasRenderingContext2D) => {
  if (full) {
    g.fillStyle = "#fff";
    for (const [x, y, r, a] of [[37, 24, 15, 0.3], [60, 21, 16, -0.4], [50, 15, 12, 0.9]]) {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.beginPath();
      g.roundRect(-r, -r * 0.8, r * 2, r * 1.6, 4);
      g.fill();
      g.restore();
    }
  }
  g.fillStyle = "#c9ced9";
  g.beginPath();
  g.roundRect(12, 25, 76, 12, 6);
  g.fill();
  g.fillStyle = "#9aa1b0";
  g.beginPath();
  g.moveTo(19, 41);
  g.lineTo(81, 41);
  g.lineTo(76, 88);
  g.quadraticCurveTo(75, 96, 67, 96);
  g.lineTo(33, 96);
  g.quadraticCurveTo(25, 96, 24, 88);
  g.closePath();
  g.fill();
  g.strokeStyle = "#e9edf5";
  g.lineWidth = 4.5;
  g.lineCap = "round";
  for (const [a, b] of [[38, 40.5], [50, 50], [62, 59.5]]) {
    g.beginPath();
    g.moveTo(a, 52);
    g.lineTo(b, 84);
    g.stroke();
  }
};
/** An app without a readable picture: its first letter, never an empty place. */
export const letter = (name: string) => (g: CanvasRenderingContext2D) => {
  g.fillStyle = "#5b6172";
  g.beginPath();
  g.roundRect(0, 0, 100, 100, 27);
  g.fill();
  g.fillStyle = "#fff";
  g.font = "600 54px 'Segoe UI Variable Display', 'Segoe UI', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText([...name.trim()][0]?.toUpperCase() ?? "?", 50, 54);
};
/** Nine beads. */
export const beads = (g: CanvasRenderingContext2D) => {
  g.fillStyle = "#fff";
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.roundRect(8 + (i % 3) * 30, 8 + ((i / 3) | 0) * 30, 24, 24, 9);
    g.fill();
  }
};
/** A group: a tray with its first four. */
export const tray = (four: (CanvasImageSource | null)[], dark: boolean) => (g: CanvasRenderingContext2D) => {
  g.fillStyle = dark ? "#33363f" : "#a4a9b6";
  g.beginPath();
  g.roundRect(0, 0, 100, 100, 27);
  g.fill();
  g.imageSmoothingQuality = "high";
  four.forEach((art, i) => {
    const [x, y] = [14 + (i % 2) * 38, 14 + ((i / 2) | 0) * 38];
    if (art) return g.drawImage(art, x, y, 34, 34);
    g.fillStyle = "#7d8494";
    g.beginPath();
    g.roundRect(x, y, 34, 34, 9);
    g.fill();
  });
};
