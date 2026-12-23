// How much of the song has played: a small aurora along the flat bottom edge of
// the closed notch reaches that far (lib/aurora.ts; on "Bead" along its lower
// arc). It swells with the loudness of what the speakers play and with nothing
// else of the sound. Painted 30 times a second only while it plays and can be
// seen; gone 2 s after a pause. A length the player does not tell leaves it
// out: never a guess.
import { useEffect, useMemo, useRef, useState } from "react";
import { ipc, on, type MediaState } from "../../lib/ipc";
import { lengthKnown, songAt, steady } from "../../lib/song";
import { hear, paint, placeOf, silent, sumsFor } from "../../lib/aurora";
import { mix, type Rgb } from "../../lib/colour";
import type { NotchShape } from "../../lib/notch";
import type { Settings } from "../../lib/settings";

/** Is there something to show on the closed notch? */
export const hasLine = (n: Settings["notch"], media: MediaState | null | undefined): media is MediaState => n.songLine.on && n.songLine.style !== "wave" && !!media?.title && lengthKnown(media);
/** A new song starts anew instead of running back. */
export const songKey = (m: MediaState) => `${m.app}|${m.title}|${m.artist}|${m.duration}`;

/** Paused: it stays this long, then fades. */
const LINGER_MS = 2000;
const FRAME_MS = 33;
/** Calm: only its length changes, once a second. */
const CALM_MS = 1000;
/** Nobody has touched the PC for a while: it goes, and looks this often. */
const LOOK_MS = 10_000;
const LOOK_AGAIN_MS = 2000;

/** `off`: nobody can see it. `calm`: a glow that stands still ("Reduce motion",
 *  battery saver). */
export function SongAurora({ media, shape, round, k, tones, off, calm }: { media: MediaState; shape: NotchShape; round: boolean; k: number; tones: Rgb[]; off: boolean; calm: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { cx, y, w, h, r, s } = shape;
  const place = useMemo(() => placeOf({ cx, y, w, h, r, s }, round, k), [cx, y, w, h, r, s, round, k]);
  const [away, setAway] = useState(false);
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const un = on<boolean>("away-changed", setAway);
    return () => void un.then((f) => f());
  }, []);
  const seen = media.playing && !off && !away;
  useEffect(() => {
    if (!seen) return;
    const look = () => void ipc.someoneThere().then((there) => setIdle(there === false), () => {});
    look();
    const t = window.setInterval(look, idle ? LOOK_AGAIN_MS : LOOK_MS);
    return () => clearInterval(t);
  }, [seen, idle]);

  const kept = useRef({ shown: null as number | null, when: 0, t: Math.random() * 60, heard: silent(), tones: null as Rgb[] | null });
  const wanted = useRef(tones);
  wanted.current = tones;
  const running = seen && !idle;
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g || !place || off || away) return;
    const st = kept.current;
    const picture = g.createImageData(place.w, place.h);
    const sums = sumsFor(place);
    let [frame, busy, live, last] = [0, false, true, performance.now()];
    let peak: number | null = null;
    const draw = () => {
      const now = performance.now();
      const dt = Math.min(200, now - last);
      last = now;
      const clock = Date.now();
      st.shown = steady(st.shown, songAt(media, clock), st.when ? clock - st.when : 0, media.playing, media.rate || 1);
      st.when = clock;
      if (!calm && media.playing) {
        // Every second frame is enough: the waves follow it softly.
        if (frame++ % 2 === 0 && !busy) {
          busy = true;
          void ipc.audioPeak().then((v) => (peak = v), () => {}).finally(() => (busy = false));
        }
        hear(st.heard, peak, dt);
        peak = null;
        st.t += (dt / 1000) * (0.75 + 0.6 * st.heard.swell);
      }
      // Another picture's colours come softly.
      const goal = wanted.current;
      st.tones = calm || !st.tones || st.tones.length !== goal.length ? goal : st.tones.map((c, i) => mix(c, goal[i], 1 - Math.exp(-dt / 350)));
      const share = Math.min(1, Math.max(0, st.shown / media.duration));
      paint(picture.data, place, sums, { t: st.t, share, swell: calm ? 0.45 : st.heard.swell, kick: calm ? 0 : st.heard.kick, tones: st.tones }, k);
      g.putImageData(picture, 0, 0);
      const told = share.toFixed(3);
      if (el.dataset.songLine !== told) el.dataset.songLine = told;
    };
    draw();
    if (!running) return;
    const t = window.setInterval(() => live && draw(), calm ? CALM_MS : FRAME_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [media, place, running, calm, off, away, k]);
  if (!place) return null;
  return (
    <canvas
      ref={canvas}
      aria-hidden
      data-song-line="0"
      width={place.w}
      height={place.h}
      className="pointer-events-none absolute"
      style={{ left: place.left, top: place.top, width: place.w, height: place.h, opacity: running ? 1 : 0, transition: running ? "opacity 600ms ease" : `opacity 600ms ease ${media.playing ? 0 : LINGER_MS}ms`, animation: calm ? undefined : "uis-notch-in 700ms ease backwards" }}
    />
  );
}
