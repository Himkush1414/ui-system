// Any shape as a piece of glass: from its mask (how much of each pixel it
// covers) to how thick the glass is there and which way it leans. The notch, an
// app's icon and the halves of a dock all come through here. Our own sums, no
// page and no graphics card (scripts/test/liquid.test.mjs).

const FAR = 1e12;
/** Squared distances along one line to the nearest seed (Felzenszwalb and
 *  Huttenlocher's lower envelope of parabolas), in place. */
function line(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** For every pixel how far inside it is, in pixels; 0 outside. `mask`: 0 to 255.
 *  What lies past the picture's border counts as outside, unless `open` says
 *  that side goes on (the notch at the screen's edge). */
export function inside(mask: ArrayLike<number>, w: number, h: number, open: { top?: boolean } = {}): Float32Array {
  // One pixel of outside all round.
  const [W, H] = [w + 2, h + 2];
  const g = new Float64Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > 127) g[(y + 1) * W + x + 1] = FAR;
  if (open.top) for (let x = 0; x < w; x++) if (mask[x] > 127) g[x + 1] = FAR;
  const n = Math.max(W, H);
  const [f, d, v, z] = [new Float64Array(n), new Float64Array(n), new Int32Array(n), new Float64Array(n + 1)];
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = g[y * W + x];
    line(f, H, d, v, z);
    for (let y = 0; y < H; y++) g[y * W + x] = d[y];
  }
  const out = new Float32Array(w * h);
  for (let y = 1; y <= h; y++) {
    for (let x = 0; x < W; x++) f[x] = g[y * W + x];
    line(f, W, d, v, z);
    for (let x = 1; x <= w; x++) {
      const m = mask[(y - 1) * w + x - 1];
      // The edge lies inside a pixel: its cover says where.
      out[(y - 1) * w + x - 1] = m > 127 ? Math.max(0, Math.sqrt(Math.min(d[x], FAR)) - 1.5 + m / 255) : 0;
    }
  }
  return out;
}

/** How high the glass stands `t` (0 edge, 1 flat) of the way in: the curve of
 *  every corner in the app, a superellipse of exponent 2.5. */
export const rise = (t: number) => (t >= 1 ? 1 : t <= 0 ? 0 : (1 - (1 - t) ** 2.5) ** 0.4);

function blur(a: Float32Array, w: number, h: number, r: number) {
  if (r < 1) return a;
  const pass = (from: Float32Array, to: Float32Array, n: number, m: number, step: number, next: number) => {
    for (let j = 0; j < m; j++) {
      const at = j * next;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += from[at + Math.min(n - 1, Math.max(0, i)) * step];
      for (let i = 0; i < n; i++) {
        to[at + i * step] = sum / (2 * r + 1);
        sum += from[at + Math.min(n - 1, i + r + 1) * step] - from[at + Math.max(0, i - r) * step];
      }
    }
  };
  const b = new Float32Array(a.length);
  pass(a, b, w, h, 1, w);
  pass(b, a, h, w, w, 1);
  return a;
}

export type Field = { w: number; h: number; /** RGBA: which way it leans (x, y; 128 is flat), how far in from the rim (255: past it), how much of the pixel. */ data: Uint8ClampedArray };
/** The glass over a mask; `bevel`: how wide its rounded rim is, in pixels. */
export function fieldOf(mask: ArrayLike<number>, w: number, h: number, bevel: number, open: { top?: boolean } = {}): Field {
  const d = inside(mask, w, h, open);
  const high = new Float32Array(w * h);
  for (let i = 0; i < high.length; i++) high[i] = rise(d[i] / bevel);
  // Where two rims meet there is a crease; glass has none.
  const soft = blur(blur(high, w, h, Math.round(bevel / 7)), w, h, Math.round(bevel / 7));
  // Counted in whole pixels it has steps along a curve.
  const even = blur(Float32Array.from(d, (v) => Math.min(v, bevel)), w, h, 1);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const [l, r] = [x ? i - 1 : i, x < w - 1 ? i + 1 : i];
      const [u, b] = [y ? i - w : i, y < h - 1 ? i + w : i];
      // Towards the outside is where it falls. Never more than 1 long.
      let [nx, ny] = [((soft[l] - soft[r]) * bevel) / 3.2, ((soft[u] - soft[b]) * bevel) / 3.2];
      const len = Math.hypot(nx, ny);
      if (len > 1) [nx, ny] = [nx / len, ny / len];
      data[i * 4] = 128 + nx * 127;
      data[i * 4 + 1] = 128 + ny * 127;
      data[i * 4 + 2] = (Math.min(even[i], d[i] + 0.5) / bevel) * 255;
      data[i * 4 + 3] = mask[i];
    }
  return { w, h, data };
}
