/** Frame timing for docs/PERFORMANCE.md: the gaps between animation frames
 *  over a stretch of time. A gap longer than 1.5 times the usual one is a
 *  frame the display showed without a new picture (a "long" frame). */

export type FrameStats = { frames: number; seconds: number; fps: number; medianMs: number; p95Ms: number; maxMs: number; long: number };

const round = (n: number) => Math.round(n * 100) / 100;

export function summarize(gaps: number[], seconds: number): FrameStats {
  const s = [...gaps].sort((a, b) => a - b);
  const at = (q: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0);
  const median = at(0.5);
  return {
    frames: gaps.length,
    seconds: round(seconds),
    fps: seconds > 0 ? round(gaps.length / seconds) : 0,
    medianMs: round(median),
    p95Ms: round(at(0.95)),
    maxMs: round(s.length ? s[s.length - 1] : 0),
    long: gaps.filter((g) => g > median * 1.5).length,
  };
}

/** Watch frames for `ms`; `during` runs alongside (the animations to time). */
export function probe(ms: number): Promise<FrameStats> {
  return new Promise((done) => {
    const gaps: number[] = [];
    let last = 0;
    let first = 0;
    const tick = (t: number) => {
      if (!first) first = t;
      else gaps.push(t - last);
      last = t;
      if (t - first < ms) requestAnimationFrame(tick);
      else done(summarize(gaps, (t - first) / 1000));
    };
    requestAnimationFrame(tick);
  });
}
