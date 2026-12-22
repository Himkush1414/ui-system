// How much of the song has played, as a quiet line under the closed notch's
// time and date; on "Bead" it is its ring. One step a second, eased by CSS;
// nothing at all while paused, hidden, locked or asleep. A length the player
// does not tell leaves the line out: never a guess.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { on, type MediaState } from "../../lib/ipc";
import { lengthKnown, songAt, steady } from "../../lib/song";
import type { Settings } from "../../lib/settings";

type Look = Settings["notch"]["songLine"]["style"];
type Props = { media: MediaState; look: Look; k: number; still: boolean; reduce: boolean };

/** Is there a line to draw? */
export const hasLine = (n: Settings["notch"], media: MediaState | null | undefined): media is MediaState => n.songLine.on && !!media?.title && lengthKnown(media);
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

const DOT = 5;
export function SongLine({ media, look, k, still, reduce, low }: Props & { /** Under the chip of "Deck": nearer the edge, clear of the round ends. */ low?: boolean }) {
  const share = useShare(media, still);
  const tall = (look === "glow" ? (low ? 4 : 7) : look === "dotted" ? 2.5 : 1.8) * k;
  const dots: CSSProperties = look === "dotted" ? { maskImage: `radial-gradient(circle at center, #000 ${0.95 * k}px, transparent ${1.25 * k}px)`, maskSize: `${DOT * k}px 100%`, maskRepeat: "round no-repeat" } : {};
  const paint = look === "glow" ? "radial-gradient(50% 50% at 50% 50%, var(--n-accent), transparent) 0 0 / 100% 100%, linear-gradient(transparent 36%, var(--n-accent) 42%, var(--n-accent) 58%, transparent 64%)" : "var(--n-accent)";
  return (
    <span aria-hidden data-song-line={share.toFixed(4)} className="pointer-events-none absolute block overflow-hidden rounded-full" style={{ height: tall, left: low ? 8 * k : 0, right: low ? 8 * k : 0, bottom: look === "glow" ? 0 : (low ? 1 : 2.5) * k, opacity: media.playing ? 0.62 : 0.34, transition: "opacity 400ms ease", animation: reduce ? undefined : "uis-notch-in 500ms ease backwards", ...dots }}>
      <span className="absolute inset-x-0 rounded-full bg-current opacity-20" style={look === "glow" ? { height: 1.5 * k, top: "calc(50% - .75px)" } : { height: "100%" }} />
      <span className="absolute inset-0 rounded-full" style={{ background: paint, transform: `translateX(${((share - 1) * 100).toFixed(3)}%)`, transition: reduce ? undefined : "transform 320ms ease-out" }} />
    </span>
  );
}

const AROUND = 2 * Math.PI * 10.6;
const RING_DOTS = 20;
/** The same on the bead's ring, from twelve o'clock (inside its 24 x 24 drawing). */
export function SongRing({ media, look, still, reduce }: Omit<Props, "k">) {
  const share = useShare(media, still);
  const full = Math.round(share * RING_DOTS);
  const dash = look === "dotted" ? `${`0.01 ${(AROUND / RING_DOTS - 0.01).toFixed(3)} `.repeat(full)}0 ${AROUND.toFixed(2)}` : `${(share * AROUND).toFixed(2)} ${(AROUND * 2).toFixed(2)}`;
  const arc = (width: number, opacity: number) => <circle cx={12} cy={12} r={10.6} stroke="var(--n-accent)" strokeWidth={width} strokeOpacity={opacity} strokeDasharray={dash} style={{ transition: reduce || look === "dotted" ? undefined : "stroke-dasharray 320ms ease-out" }} />;
  return (
    <g data-song-line={share.toFixed(4)} transform="rotate(-90 12 12)" style={{ opacity: media.playing ? 1 : 0.5, transition: "opacity 400ms ease" }}>
      <circle cx={12} cy={12} r={10.6} stroke="currentColor" strokeOpacity={0.2} strokeWidth={1.6} />
      {look === "glow" && arc(3.4, 0.3)}
      {(look !== "dotted" || full > 0) && arc(look === "dotted" ? 1.9 : 1.6, 1)}
    </g>
  );
}
