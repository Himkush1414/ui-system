// The song: its picture and player, buttons, volume, and the wavy line that
// runs with the player's own clock.
import { EASE } from "../../lib/motion";
import { useId, useEffect, useRef, useState } from "react";
import { DEMO, ipc, type MediaState } from "../../lib/ipc";
import { hex, livelies, readable, type Rgb } from "../../lib/colour";
import { clock, dateText, span, type EyesKind } from "../../lib/notch";
import { WAVE, songAt, steady, wavePath } from "../../lib/song";
import { useAudio, useClock, useHeld, volumeWaves } from "../../lib/shellHooks";
import { Icon } from "../parts/Icon";
import { AppIcon, LineSlider, RoundButton, Tile, ring, useHost } from "./ui";
import { Buddy } from "./Buddy";
import { LyricsView } from "./Lyrics";
import { BesideSong } from "./Beside";
import type { Beside } from "../../lib/beside";

const NONE: Rgb[] = [];
/** The liveliest colours of the song's picture, at most `most`. */
export function useArtColours(art: string | null | undefined, wanted: boolean, most: number): Rgb[] {
  const [c, setC] = useState(NONE);
  useEffect(() => {
    setC(NONE);
    if (!art || !wanted) return;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 28;
      const g = canvas.getContext("2d", { willReadFrequently: true });
      if (!g || !alive) return;
      g.drawImage(img, 0, 0, 28, 28);
      setC(livelies(g.getImageData(0, 0, 28, 28).data, most));
    };
    img.src = art;
    return () => {
      alive = false;
    };
  }, [art, wanted, most]);
  return c;
}
/** The first of them, made readable on `on`. */
export function useArtAccent(art: string | null | undefined, on: Rgb, wanted: boolean): string | null {
  const [c] = useArtColours(art, wanted, 1);
  return c ? hex(readable(c, on)) : null;
}

/** The song's picture, blurred, behind what is about it (its box needs
 *  `relative isolate overflow-hidden`). One picture fades into the next. */
export function ArtGlow({ art }: { art: string | null | undefined }) {
  const { reduce } = useHost();
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(120deg,#3a2a66,#1f3d63)]">
      {art && <img key={art.length + art.slice(-40)} src={art} alt="" draggable={false} className="absolute inset-[-18%] h-[136%] w-[136%] max-w-none object-cover" style={{ filter: "blur(22px) saturate(1.5)", animation: reduce ? undefined : "uis-notch-fade 420ms ease both" }} />}
      <span className="absolute inset-0 bg-black/45" />
    </span>
  );
}

/** Someone who reads along finds the words again when the notch opens next. */
let reads = DEMO && new URLSearchParams(location.search).get("words") === "1";

export function MusicPage({ media, eyes, art, colours, lyrics, beside }: { beside: Beside; /** The button for the words. */ lyrics: boolean; media: MediaState | null; eyes: EyesKind; art: boolean; /** The played part in flowing colours. */ colours: boolean }) {
  const { reduce } = useHost();
  const swipe = usePlayers(media);
  // On its own dark, blurred picture, whatever the notch's colours are.
  const accent = useArtAccent(media?.art, TILE_GROUND, art);
  const [words, setWords] = useState(reads);
  const read = (v: boolean) => setWords((reads = v));
  if (!media?.title) return <Quiet eyes={eyes} />;
  if (words && lyrics) return <LyricsView media={media} onClose={() => read(false)} />;
  const many = (media.players?.length ?? 0) > 1;
  if (beside !== "full")
    return (
      <div className="flex h-full flex-col gap-[5px]">
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-[8px]">
          <div data-picture ref={swipe.tile} {...swipe.props} data-wheel={many || undefined} className="relative isolate flex min-h-0 min-w-0 touch-none flex-col justify-between gap-[4px] overflow-hidden soft-24 px-[14px] pb-[7px] pt-[13px] text-white shadow-[inset_0_0_0_var(--line)_rgba(255,255,255,.12)]" style={{ ["--n-accent" as string]: accent ?? "#fff" }}>
            <ArtGlow art={media.art} />
            <div className="flex min-h-[44px] flex-1 items-center gap-[13px]">
              <Art media={media} small />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold leading-[1.25] tracking-[-.01em]">{media.title}</div>
                <div className="mt-[1px] truncate text-[12.5px] font-medium opacity-85">{media.artist || " "}</div>
              </div>
            </div>
            <div className="flex shrink-0 items-center justify-center gap-[4px]"><Buttons media={media} /></div>
            <Progress media={media} reduce={reduce} colours={colours} />
          </div>
          <BesideSong want={beside} media={media} lyrics={lyrics} onRead={() => read(true)} onPick={swipe.go} />
        </div>
        <PlayerDots media={media} onPick={swipe.go} />
      </div>
    );
  return (
    <div className="flex h-full flex-col gap-[5px]">
    <div data-picture ref={swipe.tile} {...swipe.props} data-wheel={many || undefined} className={`relative isolate flex min-h-0 flex-1 touch-none flex-col justify-between gap-[4px] overflow-hidden soft-24 px-[14px] pb-[7px] pt-[12px] text-white shadow-[inset_0_0_0_var(--line)_rgba(255,255,255,.12)]`} style={{ ["--n-accent" as string]: accent ? `color-mix(in srgb, ${accent} 42%, white)` : "#fff" }}>
      <ArtGlow art={media.art} />
      <div className="flex min-h-0 flex-1 items-center gap-[18px]">
        <Art media={media} />
        <div className="flex min-w-0 flex-1 flex-col gap-[9px]">
          <div>
            <div className="truncate text-[17px] font-semibold leading-[1.25] tracking-[-.01em]">{media.title}</div>
            <div className="mt-[2px] truncate text-[13.5px] font-medium opacity-85">{media.artist || " "}</div>
          </div>
          <div className="flex items-center gap-[4px]">
            <Buttons media={media} />
            {lyrics && <RoundButton icon="captions" label="Lyrics" size={32} iconSize={17} onClick={() => read(true)} />}
            <span className="ml-[10px] flex min-w-0 flex-1"><Volume /></span>
          </div>
        </div>
      </div>
      <Progress media={media} reduce={reduce} colours={colours} />
    </div>
      <PlayerDots media={media} onPick={swipe.go} />
    </div>
  );
}

/** Shuffle, back, play, on, repeat: only those this player knows. */
function Buttons({ media }: { media: MediaState }) {
  return (
    <>
      {media.canShuffle && <RoundButton icon="shuffle" label={media.shuffle ? "Shuffle is on" : "Shuffle"} size={32} iconSize={17} on={!!media.shuffle} onClick={() => void ipc.mediaDo("shuffle")} />}
      <RoundButton icon="previous" label="Previous" size={40} iconSize={27} disabled={!media.canPrevious} onClick={() => void ipc.mediaDo("previous")} />
      <RoundButton icon={media.playing ? "pause" : "play"} label={media.playing ? "Pause" : "Play"} size={46} iconSize={33} onClick={() => void ipc.mediaDo("play-pause")} />
      <RoundButton icon="next" label="Next" size={40} iconSize={27} disabled={!media.canNext} onClick={() => void ipc.mediaDo("next")} />
      {media.canRepeat && <RoundButton icon={media.repeat === "track" ? "repeat-one" : "repeat"} label={{ none: "Repeat", list: "Repeating all", track: "Repeating this song" }[media.repeat ?? "none"]} size={32} iconSize={17} on={!!media.repeat && media.repeat !== "none"} onClick={() => void ipc.mediaDo("repeat")} />}
    </>
  );
}

/** One dot for each player, the shown one longer. A click goes there. */
export function PlayerDots({ media, onPick }: { media: MediaState; onPick: (id: number) => void }) {
  if ((media.players?.length ?? 0) < 2) return null;
  return (
    <div role="radiogroup" aria-label="Players" className="flex h-[12px] shrink-0 items-center justify-center gap-[2px]">
      {media.players!.map((p, i) => (
        <button key={p.id} type="button" role="radio" aria-checked={p.id === media.player} aria-label={`Player ${i + 1}${p.playing ? ", playing" : ""}`} title={`Player ${i + 1}${p.playing ? ", playing" : ""}. Or pull the song aside`} onClick={() => onPick(p.id)} className={`flex size-[16px] items-center justify-center rounded-full ${ring}`}>
          <span className={`block h-[6px] rounded-full bg-current transition-[width,opacity] duration-200 ${p.id === media.player ? "w-[14px]" : "w-[6px] opacity-40"}`} />
        </button>
      ))}
    </div>
  );
}

const TILE_GROUND: Rgb = [40, 34, 44];

/** Drag the tile aside, or two fingers sideways on it, for the next player.
 *  Its buttons, the volume and the song's line keep their own presses; a press
 *  on something marked data-pull is a click until it has moved PULL px. */
const PULL = 6;
export function usePlayers(media: MediaState | null) {
  const { reduce } = useHost();
  const tile = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; at: number; pulls: boolean } | null>(null);
  const pulled = useRef(false);
  const side = useRef({ sum: 0, free: 0 });
  const all = media?.players ?? [];
  const now = all.findIndex((p) => p.id === media?.player);
  const move = (dx: number, ms: number) => {
    const el = tile.current;
    if (!el) return;
    el.style.transition = ms ? `transform ${ms}ms var(--ease-move), opacity ${ms}ms ease` : "none";
    el.style.transform = dx ? `translateX(${dx}px)` : "";
    el.style.opacity = dx ? String(Math.max(0.35, 1 - Math.abs(dx) / 420)) : "";
  };
  // The new player's song comes in from the side it was pulled from.
  const coming = useRef(0);
  useEffect(() => {
    const way = coming.current;
    coming.current = 0;
    if (!way || reduce) return move(0, 0);
    move(0, 0);
    tile.current?.animate([{ transform: `translateX(${way * 90}px)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 260, easing: EASE.move });
  }, [media?.player, reduce]);
  const go = (id: number) => {
    const to = all.findIndex((p) => p.id === id);
    if (to < 0 || to === now) return;
    coming.current = Math.sign(to - now);
    void ipc.mediaChoose(id);
  };
  const step = (way: number) => {
    const to = all[now + way];
    if (to) go(to.id);
    return !!to;
  };
  const end = (e: React.PointerEvent) => {
    const f = from.current;
    from.current = null;
    if (!f) return;
    if (!f.pulls) return;
    const dx = e.clientX - f.x;
    const fast = Math.abs(dx) / Math.max(1, e.timeStamp - f.at) > 0.5;
    const turned = e.type === "pointerup" && (Math.abs(dx) > 90 || (fast && Math.abs(dx) > 24)) && step(dx < 0 ? 1 : -1);
    if (!turned) move(0, 220);
  };
  const props = {
    onPointerDown: (e: React.PointerEvent) => {
      pulled.current = false;
      if (all.length < 2 || e.button !== 0 || (e.target as HTMLElement).closest("button:not([data-pull]), [role=slider]")) return;
      from.current = { x: e.clientX, at: e.timeStamp, pulls: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const f = from.current;
      if (!f) return;
      if (!(e.buttons & 1)) return end(e);
      const dx = e.clientX - f.x;
      if (!f.pulls) {
        if (Math.abs(dx) < PULL) return;
        f.pulls = pulled.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      // Nobody on that side: it gives only a little.
      move(all[now + (dx < 0 ? 1 : -1)] ? dx : dx * 0.18, 0);
    },
    onPointerUp: end,
    onPointerCancel: end,
    // It was a pull, not a click on what lay under it.
    onClickCapture: (e: React.MouseEvent) => {
      if (!pulled.current) return;
      pulled.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onWheel: (e: React.WheelEvent) => {
      const s = side.current;
      if (all.length < 2 || e.timeStamp < s.free || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      s.sum += e.deltaX;
      if (Math.abs(s.sum) < 70) return;
      step(Math.sign(s.sum));
      s.sum = 0;
      s.free = e.timeStamp + 400;
    },
  };
  return { tile, props, go };
}

export function Volume() {
  const audio = useAudio();
  const [level, setLevel] = useHeld(audio?.level ?? 0, (v) => void ipc.audioSet(v));
  if (!audio?.available) return null;
  const waves = volumeWaves(audio);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-[4px]">
      <RoundButton icon={audio.muted ? "mute" : waves === 0 ? "volume0" : waves === 1 ? "volume1" : "volume"} label={audio.muted ? "Unmute" : "Mute"} size={30} iconSize={18} onClick={() => void ipc.audioSet(undefined, !audio.muted)} />
      <LineSlider
        label="Volume"
        accent
        value={level}
        onChange={setLevel}
      />
    </span>
  );
}

/** Nothing plays: the time, large, with our fellow keeping company. */
function Quiet({ eyes }: { eyes: EyesKind }) {
  const now = useClock(false);
  const { reduce } = useHost();
  return (
    <div className="flex h-full items-center justify-center gap-[34px]">
      <Buddy kind={eyes} music={false} height={64} mood="calm" look={[0, 0]} brows lively={!reduce} />
      <div>
        <div className="text-[44px] font-semibold leading-none tabular-nums tracking-[-.03em]">{clock(now)}</div>
        <div className="mt-[8px] text-[13.5px] opacity-80">{dateText(now, "long")}</div>
        <div className="mt-[12px] text-[12.5px] opacity-70">Play something in any app and it shows here.</div>
      </div>
    </div>
  );
}

/** The song's picture with the player's small icon in its corner. */
function Art({ media, small }: { media: MediaState; small?: boolean }) {
  return (
    <span className={`relative block aspect-square h-full shrink-0 ${small ? "max-h-[76px] min-h-[44px]" : "max-h-[132px] min-h-[72px]"}`}>
      {media.art ? (
        <img src={media.art} alt="" draggable={false} className="block size-full soft-16 object-cover shadow-[var(--lift-3)]" />
      ) : (
        <Tile className="flex size-full items-center justify-center text-[var(--n-accent)]">
          <Icon name="music" size={36} fill />
        </Tile>
      )}
      {media.app && (
        <span className="absolute -bottom-[7px] -right-[7px] soft-10 bg-[rgba(20,20,24,.88)] p-[3px]">
          <AppIcon source={media.app} size={24} />
        </span>
      )}
    </span>
  );
}

/** Drawn once a frame from the player's position and rate, only while it is
 *  seen and moves. Nothing of React runs then. */
function Progress({ media, reduce, colours }: { media: MediaState; reduce: boolean; colours: boolean }) {
  const flow = useRef<SVGLinearGradientElement>(null);
  const paint = `song-${useId().replace(/\W/g, "")}`;
  const box = useRef<HTMLDivElement>(null);
  const wave = useRef<SVGPathElement>(null);
  const rest = useRef<SVGPathElement>(null);
  const knob = useRef<SVGRectElement>(null);
  const gone = useRef<HTMLSpanElement>(null);
  const left = useRef<HTMLSpanElement>(null);
  const state = useRef({ shown: null as number | null, swing: 0, phase: 0, width: 0, drag: null as number | null, song: "" });
  const live = media.duration <= 0;

  useEffect(() => {
    const st = state.current;
    const song = `${media.title}|${media.artist}|${media.duration}`;
    if (song !== st.song) [st.song, st.shown] = [song, null];
    const el = box.current;
    if (!el) return;
    let frame = 0;
    let last = performance.now();
    const draw = (t: number) => {
      const dt = Math.min(100, t - last);
      last = t;
      const target = st.drag ?? songAt(media, Date.now());
      st.shown = st.drag ?? steady(st.shown, target, dt, media.playing, media.rate || 1);
      const goal = media.playing && !reduce ? 1 : 0;
      st.swing += (goal - st.swing) * (1 - Math.exp(-dt / 110));
      if (Math.abs(goal - st.swing) < 0.005) st.swing = goal;
      st.phase = (st.phase + dt / WAVE.periodMs) % 1;
      const w = st.width;
      const x = live ? w : 2 + (w - 4) * Math.min(1, st.shown / media.duration);
      wave.current?.setAttribute("d", wavePath(live ? w : Math.max(0, x - WAVE.gap - 2), st.phase, st.swing));
      // The colours move on with the song, not by themselves.
      flow.current?.setAttribute("gradientTransform", `translate(${((st.shown / 45) % 260).toFixed(1)} 0)`);
      if (!live) {
        const from = x + WAVE.gap + 2;
        rest.current?.setAttribute("d", from < w ? `M${from.toFixed(1)} 0H${w.toFixed(1)}` : "");
        knob.current?.setAttribute("transform", `translate(${(x - 2).toFixed(2)} 0)`);
        const [a, b] = [span(Math.floor(st.shown / 1000) * 1000), `-${span(Math.ceil((media.duration - st.shown) / 1000) * 1000)}`];
        if (gone.current && gone.current.textContent !== a) gone.current.textContent = a;
        if (left.current && left.current.textContent !== b) left.current.textContent = b;
      }
      el.setAttribute("aria-valuenow", String(Math.round(st.shown / 1000)));
      // Paused, and the line has come to rest: nothing more to draw.
      if (media.playing || st.swing !== goal || st.drag !== null || Math.abs(target - st.shown) > 20) frame = requestAnimationFrame(draw);
      else frame = 0;
    };
    const go = () => {
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    };
    const size = new ResizeObserver(() => {
      st.width = el.clientWidth;
      go();
    });
    size.observe(el);
    st.width = el.clientWidth;
    el.addEventListener("pointermove", go);
    el.addEventListener("pointerdown", go);
    go();
    return () => {
      size.disconnect();
      el.removeEventListener("pointermove", go);
      el.removeEventListener("pointerdown", go);
      cancelAnimationFrame(frame);
    };
  }, [media, reduce, live]);

  const at = (x: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - r.left - 2) / (r.width - 4))) * media.duration;
  };
  const seek = (ms: number) => {
    // Shown there at once; the player's own report follows.
    state.current.shown = ms;
    void ipc.mediaDo("seek", Math.round(ms));
  };
  const can = media.canSeek && !live;
  return (
    <div className="shrink-0">
      <div
        ref={box}
        role="slider"
        tabIndex={can ? 0 : -1}
        aria-label="Position in the song"
        aria-valuemin={0}
        aria-valuemax={Math.round(media.duration / 1000)}
        aria-disabled={!can}
        className={`relative h-[22px] soft-6 ${ring}`}
        onPointerDown={(e) => {
          if (!can) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          state.current.drag = at(e.clientX);
        }}
        onPointerMove={(e) => {
          if (state.current.drag !== null) state.current.drag = at(e.clientX);
        }}
        onPointerUp={() => {
          const d = state.current.drag;
          state.current.drag = null;
          if (d !== null) seek(d);
        }}
        onPointerCancel={() => (state.current.drag = null)}
        onKeyDown={(e) => {
          const d = { ArrowRight: 5000, ArrowUp: 5000, ArrowLeft: -5000, ArrowDown: -5000 }[e.key];
          if (d && can) seek(Math.min(media.duration, Math.max(0, songAt(media, Date.now()) + d)));
        }}
      >
        <svg className="absolute inset-0 size-full overflow-visible" fill="none" strokeWidth={3.3} strokeLinecap="round" aria-hidden>
          <g transform="translate(0 11)">
            <path ref={rest} stroke="currentColor" strokeOpacity={0.22} />
            {colours && (
              <linearGradient ref={flow} id={paint} gradientUnits="userSpaceOnUse" x1={0} x2={260} spreadMethod="repeat">
                {["#ff6b8b", "#ffb35c", "#6fe3a5", "#5cc8ff", "#b58cff", "#ff6b8b"].map((c, i) => <stop key={i} offset={i / 5} stopColor={c} />)}
              </linearGradient>
            )}
            <path ref={wave} data-wave={colours ? "colours" : undefined} stroke={colours ? `url(#${paint})` : "var(--n-accent)"} style={{ opacity: media.playing ? 1 : 0.75, transition: "opacity 200ms ease" }} />
            {!live && <rect ref={knob} y={-8} width={4} height={16} rx={2} fill="currentColor" />}
          </g>
        </svg>
      </div>
      <div className="mt-[1px] flex justify-between text-[11.5px] tabular-nums opacity-75">
        <span ref={gone}>{live ? "Live" : ""}</span>
        <span ref={left} />
      </div>
    </div>
  );
}
