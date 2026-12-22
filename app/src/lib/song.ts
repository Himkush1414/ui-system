// Where the song is, and the wavy line that shows it. Pure: tested in Node.
import type { MediaState } from "./ipc";

/** Where the player says it is now: Windows gives a position, when that was,
 *  and how fast it plays. */
export function songAt(m: Pick<MediaState, "position" | "duration" | "at" | "playing" | "rate">, now: number): number {
  const gone = m.playing && m.at ? Math.max(0, now - m.at) * (m.rate || 1) : 0;
  const at = m.position + gone;
  return m.duration > 0 ? Math.min(m.duration, Math.max(0, at)) : Math.max(0, at);
}

/** Does the player really say how long it is, and where it is? Streams give no
 *  length or an endless one, and some give a length but never a position. */
export const lengthKnown = (m: Pick<MediaState, "position" | "duration" | "at">): boolean => m.duration > 1000 && m.duration < 12 * 3_600_000 && (m.at > 0 || m.position > 0);

/** What is shown runs by itself and only drifts towards the player's word, so
 *  a late or rounded report never makes it jump. A real seek (more than 1.5 s
 *  away) is followed at once. */
export function steady(shown: number | null, target: number, dt: number, playing: boolean, rate = 1): number {
  if (shown === null || Math.abs(target - shown) > 1500) return target;
  const next = playing ? shown + dt * rate : shown;
  const back = target - next;
  // Never backwards while it plays: it waits instead.
  const step = back * (1 - Math.exp(-dt / 400));
  return playing ? Math.max(shown, next + step) : next + step;
}

/** The line: 17 px a wave, 3.2 high, flat at its start and before the handle. */
export const WAVE = { length: 17, height: 3.8, taper: 10, periodMs: 1400, gap: 6 };

/** An SVG path from 0 to `width` around y = 0. `swing` 0 is a flat line. */
export function wavePath(width: number, phase: number, swing: number): string {
  if (width <= 0.5) return "";
  if (swing < 0.01) return `M0 0H${width.toFixed(1)}`;
  const smooth = (v: number) => {
    const t = Math.min(1, Math.max(0, v));
    return t * t * (3 - 2 * t);
  };
  const y = (x: number) => Math.sin((x / WAVE.length) * 2 * Math.PI - phase * 2 * Math.PI) * WAVE.height * swing * smooth(x / WAVE.taper) * smooth((width - x) / WAVE.taper);
  // Points a fifth of a wave apart, joined by curves through their middles.
  const n = Math.max(2, Math.ceil(width / (WAVE.length / 5)));
  const at = (i: number): [number, number] => [(width * i) / n, y((width * i) / n)];
  let d = `M0 0`;
  for (let i = 1; i < n; i++) {
    const [x0, y0] = at(i);
    const [x1, y1] = at(i + 1);
    d += `Q${x0.toFixed(1)} ${y0.toFixed(2)} ${((x0 + x1) / 2).toFixed(1)} ${((y0 + y1) / 2).toFixed(2)}`;
  }
  return `${d}L${width.toFixed(1)} 0`;
}
