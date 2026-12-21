// Makes joints smooth that are meant to be. Where a line and a curve, or two
// curves, meet at a very flat corner (1 to 13 degrees), icon sets have a rounding
// error of their own: nothing at 20 px, an edge at 6000. Every point stays where
// it is; only the direction in which the curve leaves it is turned to continue
// what comes before. Paths without such a joint are returned untouched.

const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** "M1 2h3a…" as absolute segments: {k: "M" | "L" | "C" | "Z", p: [from, …, to]}. */
function segments(d) {
  const out = [];
  let at = [0, 0], start = [0, 0], last = null;
  for (const [, letter, rest] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const low = letter.toLowerCase();
    const n = [];
    // An arc's two flags may be written without a space after them.
    const re = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi;
    let i = 0;
    while (i < rest.length) {
      if (low === "a" && (n.length % 7 === 3 || n.length % 7 === 4)) {
        const f = /[\s,]*([01])/y;
        f.lastIndex = i;
        n.push(Number(f.exec(rest)[1]));
        i = f.lastIndex;
        continue;
      }
      re.lastIndex = i;
      const m = re.exec(rest);
      if (!m) break;
      n.push(Number(m[0]));
      i = re.lastIndex;
    }
    const abs = letter !== low;
    const P = (x, y) => (abs ? [x, y] : [at[0] + x, at[1] + y]);
    const line = (to) => {
      if (Math.hypot(to[0] - at[0], to[1] - at[1]) > 1e-6) out.push({ k: "L", p: [at, to] });
      at = to;
    };
    if (low === "z") {
      line(start);
      out.push({ k: "Z" });
      last = null;
      continue;
    }
    for (let j = 0; j < n.length; j += ARGS[low]) {
      const a = n.slice(j, j + ARGS[low]);
      let handle = null;
      if (low === "m" && j === 0) {
        at = start = P(a[0], a[1]);
        out.push({ k: "M", p: [at] });
      } else if (low === "m" || low === "l") line(P(a[0], a[1]));
      else if (low === "h") line([abs ? a[0] : at[0] + a[0], at[1]]);
      else if (low === "v") line([at[0], abs ? a[0] : at[1] + a[0]]);
      else if (low === "c" || low === "s") {
        const c1 = low === "c" ? P(a[0], a[1]) : last?.k === "c" ? [2 * at[0] - last.at[0], 2 * at[1] - last.at[1]] : at;
        const [c2, to] = low === "c" ? [P(a[2], a[3]), P(a[4], a[5])] : [P(a[0], a[1]), P(a[2], a[3])];
        out.push({ k: "C", p: [at, c1, c2, to] });
        handle = { k: "c", at: c2 };
        at = to;
      } else if (low === "q" || low === "t") {
        const q = low === "q" ? P(a[0], a[1]) : last?.k === "q" ? [2 * at[0] - last.at[0], 2 * at[1] - last.at[1]] : at;
        const to = low === "q" ? P(a[2], a[3]) : P(a[0], a[1]);
        const mix = (e) => [e[0] + (2 / 3) * (q[0] - e[0]), e[1] + (2 / 3) * (q[1] - e[1])];
        out.push({ k: "C", p: [at, mix(at), mix(to), to] });
        handle = { k: "q", at: q };
        at = to;
      } else if (low === "a") {
        const to = P(a[5], a[6]);
        out.push(...arc(at, a, to));
        at = to;
      }
      last = handle;
    }
  }
  return out;
}

/** A circle's arc as curves of a quarter turn at most (0.03 % of its radius off). */
function arc([x1, y1], [rx0, ry0, turn, large, sweep], [x2, y2]) {
  if (x1 === x2 && y1 === y2) return [];
  const f = (turn * Math.PI) / 180, cos = Math.cos(f), sin = Math.sin(f);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const u = cos * dx + sin * dy, v = cos * dy - sin * dx;
  let rx = Math.abs(rx0), ry = Math.abs(ry0);
  const over = (u / rx) ** 2 + (v / ry) ** 2;
  if (over > 1) [rx, ry] = [rx * Math.sqrt(over), ry * Math.sqrt(over)];
  const den = (rx * v) ** 2 + (ry * u) ** 2;
  const g = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, ((rx * ry) ** 2 - den) / den));
  const cu = (g * rx * v) / ry, cv = (-g * ry * u) / rx;
  const cx = cos * cu - sin * cv + (x1 + x2) / 2, cy = sin * cu + cos * cv + (y1 + y2) / 2;
  const t1 = Math.atan2((v - cv) / ry, (u - cu) / rx);
  let dt = Math.atan2((-v - cv) / ry, (-u - cu) / rx) - t1;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 0.02));
  const h = (4 / 3) * Math.tan(dt / parts / 4);
  const at = (t) => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const way = (t) => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  const out = [];
  for (let i = 0; i < parts; i++) {
    const a = t1 + (dt * i) / parts, b = t1 + (dt * (i + 1)) / parts;
    const [p, q, dp, dq] = [i ? at(a) : [x1, y1], i === parts - 1 ? [x2, y2] : at(b), way(a), way(b)];
    out.push({ k: "C", p: [p, [p[0] + h * dp[0], p[1] + h * dp[1]], [q[0] - h * dq[0], q[1] - h * dq[1]], q] });
  }
  return out;
}

const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9;
/** The direction a segment leaves or arrives in. */
const leaves = (s) => angle(s.p[0], s.p.slice(1).find((q) => !same(q, s.p[0])) ?? s.p.at(-1));
const arrives = (s) => angle(s.p.slice(0, -1).findLast((q) => !same(q, s.p.at(-1))) ?? s.p[0], s.p.at(-1));
const turned = ([x, y], [cx, cy], t) => [cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t), cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t)];

/** Turn the handles at one joint so that `b` continues `a`. True if it did. */
function join(a, b) {
  if (a.k === "L" && b.k === "L") return false;
  let t = leaves(b) - arrives(a);
  t = Math.atan2(Math.sin(t), Math.cos(t));
  const deg = Math.abs(t) * (180 / Math.PI);
  if (deg < 1 || deg > 13) return false;
  const share = a.k === "L" ? 0 : b.k === "L" ? 1 : 0.5;
  if (share) a.p[2] = turned(a.p[2], a.p[3], t * share);
  if (share < 1) b.p[1] = turned(b.p[1], b.p[0], -t * (1 - share));
  return true;
}

const num = (v) => {
  const s = (Math.round(v * 1000) / 1000).toString().replace(/^(-?)0\./, "$1.");
  return s === "-0" ? "0" : s;
};
const pair = (q) => {
  const [x, y] = q.map(num);
  return x + (y.startsWith("-") ? "" : " ") + y;
};

export function smooth(d) {
  const all = segments(d);
  let changed = false;
  for (let i = 0, first = 0; i < all.length; i++) {
    if (all[i].k === "M") first = i + 1;
    const end = !all[i + 1] || all[i + 1].k === "M";
    if (all[i].p && all[i].k !== "M" && all[i + 1]?.p && all[i + 1].k !== "M") changed = join(all[i], all[i + 1]) || changed;
    // Round the corner back to the start of a closed shape (fills always are).
    const lastDrawn = all[i].k === "Z" ? all[i - 1] : end ? all[i] : null;
    if (lastDrawn?.p && all[first]?.p && lastDrawn !== all[first] && lastDrawn.k !== "M" && same(lastDrawn.p.at(-1), all[first].p[0])) changed = join(lastDrawn, all[first]) || changed;
  }
  if (!changed) return d;
  return all.map((s) => (s.k === "Z" ? "z" : s.k === "M" ? `M${pair(s.p[0])}` : `${s.k}${s.p.slice(1).map(pair).join(" ").replace(/ -/g, "-")}`)).join("");
}
