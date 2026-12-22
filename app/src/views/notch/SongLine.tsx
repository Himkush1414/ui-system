// How much of the song has played: the closed notch's own bottom edge glows that
// far, on "Bead" its whole rim. Nothing without a song; gone 2 s after a pause. One step a second, eased by CSS;
// nothing at all while paused, hidden, locked or asleep. A length the player
// does not tell leaves the line out: never a guess.
import { useEffect, useRef, useState } from "react";
import { on, type MediaState } from "../../lib/ipc";
import { lengthKnown, songAt, steady } from "../../lib/song";
import { edgeOf, type NotchShape } from "../../lib/notch";
import type { Settings } from "../../lib/settings";


/** Is there an edge to light? */
export const hasLine = (n: Settings["notch"], media: MediaState | null | undefined): media is MediaState => n.songLine.on && n.songLine.style !== "wave" && !!media?.title && lengthKnown(media);
/** A new song starts a new line instead of running back. */
export const songKey = (m: MediaState) => `${m.app}|${m.title}|${m.artist}|${m.duration}`;

const STEP_MS = 1000;
/** 0 to 1, a step a second while it plays and can be seen. */
function useShare(media: MediaState, still: boolean): number {
  const at = useRef<{ ms: number; when: number } | null>(null);
  const [share, setShare] = useState(() => songAt(media, Date.now()) / media.duration);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const un = on<boolean>("away-changed", setAway);
    return () => void un.then((f) => f());
  }, []);
  const rest = still || away;
  useEffect(() => {
    if (rest) return;
    const step = () => {
      const now = Date.now();
      const was = at.current;
      const ms = steady(was?.ms ?? null, songAt(media, now), was ? now - was.when : 0, media.playing, media.rate || 1);
      at.current = { ms, when: now };
      setShare(Math.min(1, Math.max(0, ms / media.duration)));
    };
    step();
    if (!media.playing) return;
    const t = window.setInterval(step, STEP_MS);
    return () => clearInterval(t);
  }, [media, rest]);
  return share;
}

/** Paused: it stays this long, then fades. */
const LINGER_MS = 2000;
/** The closed notch's own bottom edge, glowing as far as the song has played. It
 *  lies on the outline itself, so the glass cuts its outer half away: a thin bar
 *  that is part of the edge, on every type (all around on "Bead"). */
export function SongEdge({ media, shape, round, k, color, still, reduce }: { media: MediaState; shape: NotchShape; round: boolean; k: number; color: string | null; still: boolean; reduce: boolean }) {
  const share = useShare(media, still);
  const points = edgeOf(shape, round).map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const bar = (width: number, opacity: number) => (
    <polyline points={points} pathLength={1} strokeWidth={width * k} strokeOpacity={opacity} strokeDasharray={`${share.toFixed(4)} 2`} style={{ transition: reduce ? undefined : "stroke-dasharray 320ms ease-out" }} />
  );
  return (
    <svg aria-hidden data-song-line={share.toFixed(4)} className="pointer-events-none absolute inset-0 size-full overflow-visible" fill="none" stroke={color ?? "var(--n-accent)"} strokeLinejoin="round" style={{ opacity: media.playing ? 1 : 0, transition: media.playing ? "opacity 300ms ease" : `opacity 500ms ease ${LINGER_MS}ms`, animation: reduce ? undefined : "uis-notch-in 500ms ease backwards" }}>
      {bar(11, 0.16)}
      {bar(7, 0.28)}
      {bar(3, 1)}
    </svg>
  );
}
