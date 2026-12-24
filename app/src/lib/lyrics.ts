// Song texts: `.lrc` with its times, or plain text. Pure: tested in Node.
import type { Rgb } from "./colour";

export type Line = { /** Ms from the song's start; null: the text has no times. */ at: number | null; text: string };
export type Lyrics = { timed: boolean; lines: Line[] };

const TIME = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const MOST = 1500;
export function parseLyrics(source: string): Lyrics {
  const rows = source.split(/\r\n|\r|\n/).slice(0, MOST);
  const offset = Number(source.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im)?.[1] ?? 0);
  const timed: { at: number; text: string }[] = [];
  const plain: string[] = [];
  for (const row of rows) {
    const times = [...row.matchAll(TIME)];
    // Times for single words are for karaoke; the line is enough here.
    const text = row.replace(TIME, "").replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, "").replace(/\s+/g, " ").trim();
    if (times.length) {
      for (const [, m, s, f = ""] of times) timed.push({ at: Math.max(0, Number(m) * 60_000 + Number(s) * 1000 + Number(f.padEnd(3, "0")) - offset), text });
    } else if (!/^\s*\[[a-z#]+:.*\]\s*$/i.test(row)) plain.push(text);
  }
  if (timed.some((l) => l.text)) {
    timed.sort((a, b) => a.at - b.at);
    // One mark without words is a pause; more of them in a row are still one.
    return { timed: true, lines: timed.filter((l, i) => l.text || (i > 0 && timed[i - 1].text)) };
  }
  while (plain.length && !plain[0]) plain.shift();
  while (plain.length && !plain.at(-1)) plain.pop();
  return { timed: false, lines: plain.filter((t, i) => t || plain[i - 1]).map((text) => ({ at: null, text })) };
}

/** The line that is sung at `t`; -1 before the first. */
export function lineAt(lines: Line[], t: number): number {
  let [lo, hi] = [0, lines.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((lines[mid].at ?? 0) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
/** Ms until the next line begins; null: that was the last. */
export const untilNext = (lines: Line[], n: number, t: number): number | null => (n + 1 < lines.length ? Math.max(0, (lines[n + 1].at ?? 0) - t) : null);

const lum = (c: Rgb) => c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
/** A cover's colour as a quiet ground: its hue, half its strength, and dark
 *  enough for white text (at least 6:1). */
export function quiet(c: Rgb): Rgb {
  const grey = 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2];
  let out = c.map((v) => grey + (v - grey) * 0.62) as Rgb;
  for (let i = 0; i < 40 && lum(out) > 0.125; i++) out = out.map((v) => v * 0.93) as Rgb;
  return out.map(Math.round) as Rgb;
}

/** The ground's look at a moment: three soft lights of the cover's colours that
 *  wander, a little brighter when it is louder. Few pixels, drawn large. */
export const MOOD = { w: 48, h: 27, fps: 10 };
export function mood(px: Uint8ClampedArray, colours: Rgb[], t: number, level: number): void {
  const [a, b, c] = [0, 1, 2].map((i) => colours[i % colours.length]);
  const spots = [[a, 0.22 + 0.13 * Math.sin(t * 0.11), 0.3 + 0.2 * Math.cos(t * 0.09)], [b, 0.78 + 0.14 * Math.cos(t * 0.08), 0.34 + 0.22 * Math.sin(t * 0.1)], [c, 0.5 + 0.24 * Math.sin(t * 0.07 + 2), 0.9 + 0.12 * Math.cos(t * 0.12)]] as const;
  const lift = 0.8 + 0.2 * Math.max(0, Math.min(1, level));
  for (let y = 0; y < MOOD.h; y++)
    for (let x = 0; x < MOOD.w; x++) {
      const [u, v] = [x / (MOOD.w - 1), y / (MOOD.h - 1)];
      let [r, g, bl, sum] = [a[0] * 0.25, a[1] * 0.25, a[2] * 0.25, 0.45];
      for (const [k, sx, sy] of spots) {
        const w = Math.exp(-((u - sx) ** 2 * 5 + (v - sy) ** 2 * 3.4));
        r += k[0] * w;
        g += k[1] * w;
        bl += k[2] * w;
        sum += w;
      }
      const i = (y * MOOD.w + x) * 4;
      px[i] = (r / sum) * lift;
      px[i + 1] = (g / sum) * lift;
      px[i + 2] = (bl / sum) * lift;
      px[i + 3] = 255;
    }
}
