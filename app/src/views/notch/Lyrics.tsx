// The song with its words: picture, name and buttons at the left, the lines at
// the right, the one that is sung in full light. The words come from files of
// the person's own (lyrics.rs). It wakes when the next line begins, not once a
// frame; the ground behind is a picture of 48 x 27 pixels, ten times a second.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ipc, on, type MediaState } from "../../lib/ipc";
import type { Rgb } from "../../lib/colour";
import { MOOD, lineAt, mood, parseLyrics, quiet, untilNext, type Lyrics } from "../../lib/lyrics";
import { lengthKnown, songAt } from "../../lib/song";
import { Icon } from "../parts/Icon";
import { RoundButton, ring, useHost } from "./ui";
import { useArtColours } from "./Music";

const NIGHT: Rgb[] = [[58, 42, 102], [31, 61, 99], [66, 40, 74]];
/** How long the view takes to go. */
const GONE_MS = 220;

type Found = { state: "looking" } | { state: "none"; folder: string | null } | { state: "there"; words: Lyrics };
export function useLyrics(title: string, artist: string, wanted = true): Found {
  const [found, setFound] = useState<Found>({ state: "looking" });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const un = on("lyrics-folder", () => setAgain((n) => n + 1));
    return () => void un.then((f) => f());
  }, []);
  useEffect(() => {
    let alive = true;
    setFound({ state: "looking" });
    if (!wanted) return;
    void (async () => {
      const text = await ipc.lyricsFind(title, artist).catch(() => null);
      const words = text ? parseLyrics(text) : null;
      const folder = words?.lines.length ? null : await ipc.lyricsFolder().catch(() => null);
      if (alive) setFound(words?.lines.length ? { state: "there", words } : { state: "none", folder });
    })();
    return () => void (alive = false);
  }, [title, artist, again, wanted]);
  return found;
}

export function LyricsView({ media, onClose }: { media: MediaState; onClose: () => void }) {
  const { reduce } = useHost();
  const [going, setGoing] = useState(false);
  const found = useLyrics(media.title ?? "", media.artist ?? "");
  const close = () => {
    if (going) return;
    setGoing(true);
    window.setTimeout(onClose, reduce ? 0 : GONE_MS);
  };
  return (
    <div
      data-lyrics={found.state}
      className="relative isolate flex h-full min-h-0 gap-[18px] overflow-hidden soft-24 p-[14px] text-white shadow-[inset_0_0_0_var(--hair)_rgba(255,255,255,.12)]"
      style={reduce ? undefined : going ? { opacity: 0, transform: "scale(.985)", transition: `opacity ${GONE_MS}ms var(--ease-move), transform ${GONE_MS}ms var(--ease-move)` } : { animation: "uis-notch-in 300ms var(--ease-out) both" }}
      onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), close())}
    >
      <Ground media={media} still={reduce || going} />
      <div className="flex w-[34%] min-w-[150px] max-w-[230px] shrink-0 flex-col justify-center gap-[9px]">
        <span className="block aspect-square max-h-[112px] min-h-0 shrink self-start">
          {media.art ? <img src={media.art} alt="" draggable={false} className="block size-full soft-13 object-cover shadow-[var(--lift-3)]" /> : <span className="flex size-[96px] items-center justify-center soft-13 bg-white/10"><Icon name="music" size={34} fill /></span>}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold leading-[1.25]">{media.title}</span>
          <span className="block truncate text-[12.5px] font-medium opacity-80">{media.artist || " "}</span>
        </span>
        <span className="flex items-center gap-[2px]">
          <RoundButton icon="previous" label="Previous" size={32} iconSize={21} disabled={!media.canPrevious} onClick={() => void ipc.mediaDo("previous")} />
          <RoundButton icon={media.playing ? "pause" : "play"} label={media.playing ? "Pause" : "Play"} size={36} iconSize={26} onClick={() => void ipc.mediaDo("play-pause")} />
          <RoundButton icon="next" label="Next" size={32} iconSize={21} disabled={!media.canNext} onClick={() => void ipc.mediaDo("next")} />
          <span className="flex-1" />
          <RoundButton icon="captions" label="Close the lyrics" size={30} iconSize={17} on onClick={close} />
        </span>
      </div>
      {found.state === "there" ? <Words key={`${media.title}|${media.artist}`} words={found.words} media={media} reduce={reduce} /> : found.state === "none" ? <NoWords folder={found.folder} /> : <span className="flex-1" />}
    </div>
  );
}

export function Words({ words, media, reduce, small }: { words: Lyrics; media: MediaState; reduce: boolean; /** In half a page. */ small?: boolean }) {
  // Without a place in the song nobody knows which line it is: they are read.
  const runs = words.timed && lengthKnown(media);
  const { lines } = words;
  const [now, setNow] = useState(() => (runs ? lineAt(lines, songAt(media, Date.now())) : -1));
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** Someone scrolls: it follows the song again a little after they stop. */
  const [hands, setHands] = useState(false);
  const [down, setDown] = useState(0);
  const rest = useRef(0);
  const first = useRef(true);

  useEffect(() => {
    if (!runs) return;
    let t = 0;
    const look = () => {
      const at = songAt(media, Date.now()) + 60;
      const n = lineAt(lines, at);
      setNow(n);
      const wait = media.playing ? untilNext(lines, n, at) : null;
      if (wait !== null) t = window.setTimeout(look, Math.min(60_000, wait / (media.rate || 1) + 12));
    };
    look();
    return () => clearTimeout(t);
  }, [media, lines, runs]);

  // The line that is sung stands a little above the middle.
  const place = () => {
    const [b, l] = [box.current, list.current];
    if (!b || !l) return;
    const el = l.children[Math.max(0, now)] as HTMLElement | undefined;
    if (el) setDown(Math.round(b.clientHeight * 0.42 - (el.offsetTop + el.offsetHeight / 2)));
  };
  useLayoutEffect(() => {
    if (runs && !hands) place();
  }, [now, hands, runs]);
  useEffect(() => {
    if (!box.current) return;
    const size = new ResizeObserver(() => runs && !hands && place());
    size.observe(box.current);
    return () => size.disconnect();
  });
  useEffect(() => {
    const t = window.setTimeout(() => (first.current = false), 50);
    return () => (clearTimeout(t), clearTimeout(rest.current));
  }, []);
  const wheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const [b, l] = [box.current!, list.current!];
    setHands(true);
    setDown((d) => Math.max(b.clientHeight * 0.6 - l.offsetHeight, Math.min(b.clientHeight * 0.42, d - e.deltaY)));
    clearTimeout(rest.current);
    if (runs) rest.current = window.setTimeout(() => setHands(false), 3500);
  };
  const seek = runs && media.canSeek;
  return (
    <div ref={box} data-words={runs ? "timed" : "plain"} onWheel={wheel} role="list" aria-label="Lyrics" tabIndex={0} className={`relative min-w-0 flex-1 overflow-hidden soft-10 ${ring}`} style={{ maskImage: "linear-gradient(transparent, #000 20%, #000 74%, transparent)" }}
      onKeyDown={(e) => {
        const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        wheel({ stopPropagation: () => {}, deltaY: d * 44 } as React.WheelEvent);
      }}
    >
      <div ref={list} className="absolute inset-x-0 top-0" style={{ transform: `translateY(${runs || hands ? down : 26}px)`, transition: reduce || first.current ? undefined : hands ? "transform 120ms var(--ease-land)" : "transform 560ms var(--ease-move)" }}>
        {lines.map((l, i) => {
          const far = runs ? Math.abs(i - now) : 0;
          return (
            <div
              key={i}
              role="listitem"
              aria-current={runs && i === now ? "true" : undefined}
              onClick={() => seek && l.at !== null && void ipc.mediaDo("seek", l.at)}
              className={`origin-left pr-[10px] ${small ? "py-[3px] text-[15px]" : "py-[4px] text-[17px]"} font-semibold leading-[1.3] tracking-[-.01em] ${seek && l.at !== null ? "cursor-pointer" : ""}`}
              style={{ opacity: !runs ? 0.94 : i === now ? 1 : /* Never under 4.5:1, light or dark. */ hands ? 0.8 : Math.max(0.66, 0.8 - far * 0.05), transform: runs && i !== now ? "scale(.965)" : undefined, transition: reduce ? undefined : "opacity 420ms ease, transform 420ms var(--ease-move)" }}
            >
              {l.text || <span aria-label="Music" className="tracking-[.3em] opacity-70">•••</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Nothing for this song: said plainly, with the one thing that helps. */
export function NoWords({ folder, small }: { folder: string | null; small?: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-[8px]">
      <span className={`${small ? "text-[15px]" : "text-[17px]"} font-semibold`}>No lyrics</span>
      <span className="max-w-[300px] text-[12.5px] leading-[1.45] opacity-80">
        {folder ? `Nothing for this song in “${folder}”. Name the file “Artist - Title.lrc” or “.txt”.` : "Choose a folder with .lrc or .txt files of your own. Nothing is looked up on the internet."}
      </span>
      <button type="button" onClick={() => void ipc.lyricsChoose()} className={`mt-[2px] h-[28px] soft-10 bg-[color-mix(in_srgb,currentColor_15%,transparent)] px-[13px] text-[12.5px] font-medium transition-colors hover:bg-[color-mix(in_srgb,currentColor_25%,transparent)] ${ring}`}>{folder ? "Another folder" : "Choose a folder"}</button>
    </div>
  );
}

function Ground({ media, still }: { media: MediaState; still: boolean }) {
  const c = useRef<HTMLCanvasElement>(null);
  const got = useArtColours(media.art, true, 3);
  const colours = useMemo(() => (got.length ? got : NIGHT).map(quiet), [got]);
  const at = useRef({ t: Math.random() * 60, level: 0.3 });
  const runs = media.playing && !still;
  useEffect(() => {
    const g = c.current?.getContext("2d");
    if (!g) return;
    const px = g.createImageData(MOOD.w, MOOD.h);
    const S = at.current;
    const draw = () => (mood(px.data, colours, S.t, S.level), g.putImageData(px, 0, 0));
    draw();
    if (!runs) return;
    let busy = false;
    let peak = S.level;
    let n = 0;
    const t = window.setInterval(() => {
      if (document.hidden) return;
      // How loud, a few times a second; it follows slowly, or it would flicker.
      if (n++ % 3 === 0 && !busy) (busy = true), void ipc.audioPeak().catch(() => 0).then((p) => ((peak = p), (busy = false)));
      S.t += 1 / MOOD.fps;
      S.level += (peak - S.level) * 0.08;
      draw();
    }, 1000 / MOOD.fps);
    return () => clearInterval(t);
  }, [colours, runs]);
  return <canvas ref={c} aria-hidden width={MOOD.w} height={MOOD.h} className="absolute inset-0 -z-10 size-full" />;
}
