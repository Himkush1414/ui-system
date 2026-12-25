// The right half of the Music page (lib/beside.ts): the words of the song, how
// it sounds and where, or the other players. Quiet beside the song: no picture
// of its own, one colour, and nothing moves while nothing plays.
import { useEffect, useRef } from "react";
import { ipc, type MediaState } from "../../lib/ipc";
import { Levels, barAt, playerName, shownBeside, type Beside } from "../../lib/beside";
import { useAudio } from "../../lib/shellHooks";
import { usePx } from "../parts/Crisp";
import { Icon } from "../parts/Icon";
import { NoWords, Words, useLyrics } from "./Lyrics";
import { AppIcon, RoundButton, ring, softer, useHost } from "./ui";
import { Volume } from "./Music";

export function BesideSong({ want, media, lyrics, onRead, onPick }: { want: Beside; media: MediaState; lyrics: boolean; onRead: () => void; onPick: (id: number) => void }) {
  const { reduce } = useHost();
  const asks = lyrics && (want === "auto" || want === "lyrics");
  const found = useLyrics(media.title ?? "", media.artist ?? "", asks);
  const words = found.state === "there" ? (found.words.timed ? "timed" : "plain") : found.state;
  const what = shownBeside(!lyrics && want === "lyrics" ? "sound" : want, words, media.players?.length ?? 0);
  return (
    <div data-beside={what} className="relative flex min-h-0 min-w-0 flex-col overflow-hidden soft-24 bg-[color-mix(in_srgb,currentColor_7%,transparent)] shadow-[inset_0_0_0_var(--hair)_color-mix(in_srgb,currentColor_10%,transparent)]">
      <div key={what} className="flex min-h-0 flex-1 flex-col" style={reduce ? undefined : { animation: "uis-notch-fade 260ms ease both" }}>
        {what === "lyrics" ? (
          <div className="flex min-h-0 flex-1 py-[4px] pl-[16px] pr-[12px]">
            {found.state === "there" ? <Words key={`${media.title}|${media.artist}`} words={found.words} media={media} reduce={reduce} small /> : found.state === "none" ? <NoWords folder={found.folder} small /> : null}
          </div>
        ) : (
          <>
            {what === "players" ? <Players media={media} onPick={onPick} /> : <Bars on={media.playing && !reduce} />}
            <Output />
          </>
        )}
      </div>
      {lyrics && <span className="absolute right-[7px] top-[7px]"><RoundButton icon="captions" label="Lyrics" size={28} iconSize={16} onClick={onRead} /></span>}
    </div>
  );
}

/** Volume, and where it is heard. */
function Output() {
  const audio = useAudio();
  if (!audio?.available) return null;
  return (
    <div className="flex shrink-0 flex-col gap-[1px] px-[12px] pb-[9px]">
      <Volume />
      <button type="button" aria-label={`Plays on ${audio.device}. Windows' sound settings`} title="Windows' sound settings" onClick={() => void ipc.openSettingsPage("ms-settings:sound").catch(() => {})} className={`flex h-[24px] min-w-0 items-center gap-[7px] rounded-full px-[8px] text-left text-[11.5px] ${softer} ${ring}`}>
        <Icon name={/head|ear|bud|airpod/i.test(audio.device) ? "headphones" : "volume1"} size={14} />
        <span className="min-w-0 flex-1 truncate opacity-75">{audio.device || "Output"}</span>
        <span className="opacity-45"><Icon name="right" size={11} /></span>
      </button>
    </div>
  );
}

function Players({ media, onPick }: { media: MediaState; onPick: (id: number) => void }) {
  return (
    <div role="group" aria-label="Every player" className="flex min-h-0 flex-1 flex-col justify-center gap-[2px] overflow-y-auto px-[8px] pt-[8px]">
      {media.players!.slice(0, 5).map((p, i) => {
        const on = p.id === media.player;
        return (
          <button key={p.id} type="button" aria-pressed={on} onClick={() => onPick(p.id)} className={`flex h-[32px] shrink-0 items-center gap-[10px] soft-10 px-[8px] text-left ${ring} ${on ? "bg-[color-mix(in_srgb,currentColor_12%,transparent)]" : softer}`}>
            {p.app ? <AppIcon source={p.app} size={20} /> : <Icon name="music" size={18} />}
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{playerName(p.app, i + 1)}</span>
            <span className="pr-[2px] text-[11.5px] opacity-65">{p.playing ? "Playing" : "Paused"}</span>
          </button>
        );
      })}
    </div>
  );
}

const [WIDE, GAP] = [3, 4];
/** The output level of the last second, from the middle outwards. It asks how
 *  loud it is 20 times a second and draws once a frame, only while it plays and
 *  can be seen; then the bars sink to a line of dots and nothing runs. */
function Bars({ on }: { on: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const levels = useRef(new Levels());
  const px = usePx();
  useEffect(() => {
    const [el, c] = [box.current, canvas.current];
    const g = c?.getContext("2d");
    if (!el || !c || !g) return;
    const L = levels.current;
    let frame = 0;
    let busy = false;
    let quiet = 0;
    const draw = () => {
      frame = 0;
      const [w, h] = [c.width, c.height];
      const [bar, step] = [Math.max(2, Math.round(WIDE * px)), Math.max(3, Math.round((WIDE + GAP) * px))];
      const n = Math.max(1, Math.floor((w + step - bar) / step) - (Math.floor((w + step - bar) / step) % 2 ? 0 : 1));
      const from = Math.round((w - n * step + step - bar) / 2);
      const now = performance.now();
      g.clearRect(0, 0, w, h);
      g.fillStyle = getComputedStyle(el).color;
      let tallest = 0;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const v = barAt(L, now, i, n);
        tallest = Math.max(tallest, v);
        // An even number of pixels more than a dot: it stays in the middle.
        const high = bar + 2 * Math.round((v * (h - bar)) / 2);
        g.roundRect(from + i * step, (h - high) / 2, bar, high, bar / 2);
      }
      g.fill();
      if (on || tallest > 0.01) frame = requestAnimationFrame(draw);
    };
    const size = new ResizeObserver(() => {
      const high = Math.round(el.clientHeight * px);
      const of = Math.round(WIDE * px);
      c.width = Math.round(el.clientWidth * px);
      // As odd or even as a bar is wide, so the row of dots is not between two rows.
      c.height = Math.max(1, high - ((high - of) % 2 ? 1 : 0));
      c.style.width = `${c.width / px}px`;
      c.style.height = `${c.height / px}px`;
      if (!frame) draw();
    });
    size.observe(el);
    const ask = window.setInterval(() => {
      if (document.hidden) return;
      if (!on) {
        // It rings out, then the clock stops too.
        L.add(performance.now(), 0);
        if (++quiet > 40) clearInterval(ask);
        return;
      }
      if (busy) return;
      busy = true;
      void ipc.audioPeak().catch(() => 0).then((p) => (L.add(performance.now(), p), (busy = false)));
    }, 50);
    if (!frame) draw();
    return () => (size.disconnect(), clearInterval(ask), cancelAnimationFrame(frame));
  }, [on, px]);
  return <div ref={box} aria-hidden data-levels className="mx-[16px] mb-[2px] mt-[14px] flex min-h-0 flex-1 items-center text-[var(--n-accent)]"><canvas ref={canvas} className="block" /></div>;
}
