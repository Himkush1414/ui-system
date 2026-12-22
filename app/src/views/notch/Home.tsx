// The notch's Home: the time in large, the weather, and the song in a curved
// card when something plays, always below the person's quick buttons (the notch
// is a row taller then: lib/notch.ts, ROW). It is what the notch opens on when it has not been used for a while (lib/notch.ts, pageFor).
import { useState, type ReactNode } from "react";
import type { MediaState } from "../../lib/ipc";
import { ipc } from "../../lib/ipc";
import { clock, dateText, type NotchTile } from "../../lib/notch";
import { quickList } from "../../lib/quick";
import { useLive, type Settings } from "../../lib/settings";
import { useClock } from "../../lib/shellHooks";
import { Icon } from "../parts/Icon";
import { places } from "../../lib/weather";
import { PlaceDots, useWeather } from "./Weather";
import { ArtGlow, PlayerDots, usePlayers } from "./Music";
import { Scenes } from "./Scenes";
import { QuickButton } from "./Setup";
import { usePowerAsk } from "./Power";
import { AppIcon, RoundButton, ring, soft, softer, useStrip } from "./ui";

type Props = { n: Settings["notch"]; media: MediaState | null; onTab: (t: NotchTile) => void; onSetup: (section: string, label?: string) => void; focus: boolean; onFocus: (on: boolean) => void; onAway: (on: boolean) => void; /** A tapped scene: the buttons, until the notch closes. */ plain: boolean; onPlain: () => void };

/** The classic Home, or a scene until someone taps it. */
export function HomePage(p: Props) {
  return (
    <div className="relative size-full">
      {p.n.home.scene === "classic" || p.plain ? (
        <Classic {...p} />
      ) : (
        <>
          <Scenes n={p.n} media={p.media} onAway={p.onPlain} />
          <AwayButton away={p.n.away.on} onAway={p.onAway} over />
        </>
      )}
    </div>
  );
}

/** Sends the notch away until the cursor comes to the top centre, or keeps it. */
function AwayButton({ away, onAway, over }: { away: boolean; onAway: (on: boolean) => void; /** In the corner of a scene. */ over?: boolean }) {
  return (
    <button
      type="button"
      title={away ? "Keep the notch on the screen" : "Hide the notch. The cursor at the top centre of the screen brings it back"}
      onClick={() => onAway(!away)}
      className={`flex h-[24px] shrink-0 items-center gap-[5px] rounded-full pl-[8px] pr-[10px] text-[11px] font-medium transition-[opacity,transform,background] duration-150 active:scale-[.95] ${ring} ${over ? "absolute bottom-[9px] right-[9px] bg-[color-mix(in_srgb,var(--n-pupil)_72%,transparent)] opacity-90 hover:opacity-100" : `${soft} ${softer}`}`}
    >
      <Icon name={away ? "eye" : "eye-off"} size={13} /> {away ? "Show" : "Hide"}
    </button>
  );
}

function Classic({ n, media, onTab, onSetup, focus, onFocus, onAway }: Props) {
  const now = useClock(false);
  const live = useLive();
  const swipe = usePlayers(media);
  // The time without "am" at the same size: it is the figures that are large.
  const [, digits, half] = /^(.*?\d)\s*(\D*)$/.exec(clock(now, { hours: n.clock.hours })) ?? ["", clock(now), ""];
  return (
    <div className="flex h-full flex-col justify-between gap-[8px]">
      <div className="flex min-h-0 flex-1 items-center justify-between gap-[16px] px-[4px]">
        <div className="min-w-0">
          <div className="flex items-baseline gap-[8px] whitespace-nowrap">
            <span className="text-[74px] font-semibold leading-[.92] tabular-nums tracking-[-.055em]" style={{ backgroundImage: "linear-gradient(180deg, currentColor 35%, color-mix(in srgb, currentColor 55%, var(--n-accent)))", backgroundClip: "text", WebkitTextFillColor: "transparent" }}>
              {digits}
            </span>
            {half && <span className="text-[17px] font-semibold opacity-70">{half}</span>}
          </div>
          <div className="mt-[6px] flex h-[24px] items-center gap-[12px] pl-[3px]">
            <span className="truncate text-[13.5px] font-medium opacity-80">{dateText(now, "long")}</span>
            <AwayButton away={n.away.on} onAway={onAway} />
          </div>
        </div>
        {n.tiles.includes("weather") && <Outside n={n} onOpen={() => onTab("weather")} onPick={() => onSetup("weather", "City")} />}
      </div>
      {live && (
        <Buttons>
          {quickList(n.quick).filter((q) => q.id !== "shutdown").map((q) => (
            <QuickButton key={q.id} q={q} live={live} focus={focus} onFocus={onFocus} small />
          ))}
          <ShutDown />
        </Buttons>
      )}
      {media?.title && (
        <div className="flex shrink-0 flex-col gap-[5px]">
          <SongCard media={media} swipe={swipe} onOpen={() => onTab("music")} />
          <PlayerDots media={media} onPick={swipe.go} />
        </div>
      )}
    </div>
  );
}

/** The buttons in one row; too many of them are pulled or wheeled sideways. */
function Buttons({ children }: { children: ReactNode }) {
  const pull = useStrip();
  return (
    <div {...pull.list} data-buttons role="group" aria-label="Quick actions" className="uis-scroll-x flex h-[34px] shrink-0 items-center gap-[10px] overflow-x-auto px-[2px]">
      {children}
    </div>
  );
}

/** Always the last one. Five seconds with a Cancel come first (Power.tsx). */
function ShutDown() {
  const ask = usePowerAsk();
  return (
    <button type="button" title="Shut down this PC, after five seconds with a Cancel" onClick={() => ask("shutdown")} className={`flex h-[30px] shrink-0 items-center gap-[6px] rounded-full bg-[color-mix(in_srgb,#e5484d_26%,transparent)] pl-[10px] pr-[13px] text-[11.5px] font-medium transition-[background,transform] duration-150 hover:bg-[#c8322b] hover:text-white active:scale-[.96] ${ring}`}>
      <Icon name="power" size={15} /> Shut down
    </button>
  );
}

/** The weather in a few words; or how to have it, once, quietly. */
function Outside({ n, onOpen, onPick }: { n: Settings["notch"]; onOpen: () => void; onPick: () => void }) {
  const list = places(n.weather);
  const [at, setAt] = useState(0);
  const { data, city } = useWeather(n.weather, Math.min(at, Math.max(0, list.length - 1)));
  if (!n.weather.on || !city)
    return (
      <button type="button" onClick={onPick} className={`flex shrink-0 items-center gap-[8px] rounded-full px-[14px] py-[8px] text-[12px] font-medium opacity-70 transition-opacity hover:opacity-100 ${soft} ${ring}`}>
        <Icon name="weather" size={17} /> Choose a city
      </button>
    );
  if (!data) return null;
  const today = data.days[0];
  return (
    <span className="flex min-w-0 max-w-[52%] flex-col items-center gap-[2px]">
    <button type="button" aria-label={`${city.name}: ${Math.round(data.now.temp)} degrees, ${data.now.sky.text}. Open the weather`} onClick={onOpen} className={`flex min-w-0 max-w-full items-center gap-[13px] rounded-[20px] py-[7px] pl-[10px] pr-[13px] text-left transition-colors ${softer} ${ring}`}>
      <span className="shrink-0 text-[var(--n-accent)]">
        <Icon name={data.now.sky.icon} size={44} />
      </span>
      <span className="min-w-0">
        <span className="flex items-baseline gap-[8px]">
          <span className="text-[30px] font-semibold leading-none tabular-nums tracking-[-.03em]">{Math.round(data.now.temp)}°</span>
          {today && (
            <span className="whitespace-nowrap text-[12px] tabular-nums opacity-75">
              {Math.round(today.hi)}° / {Math.round(today.lo)}°
            </span>
          )}
        </span>
        <span className="mt-[4px] block truncate text-[12.5px] font-semibold">{city.name}</span>
        <span className="block truncate text-[12px] opacity-75">{data.now.sky.text}</span>
      </span>
    </button>
    <PlaceDots list={list} at={at} onAt={setAt} />
    </span>
  );
}

/** One long, round card lit by the song's own picture. */
function SongCard({ media, onOpen, swipe }: { media: MediaState; onOpen: () => void; /** Pulled aside: the next player. */ swipe: ReturnType<typeof usePlayers> }) {
  const many = (media.players?.length ?? 0) > 1;
  return (
    <div data-song ref={swipe.tile} {...swipe.props} data-wheel={many || undefined} className="relative isolate flex h-[74px] touch-none shrink-0 items-center gap-[13px] overflow-hidden rounded-[37px] pl-[9px] pr-[16px] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,.14)]">
      <ArtGlow art={media.art} />
      <button type="button" aria-label={`${media.title}${media.artist ? `, ${media.artist}` : ""}. Open the music page`} data-pull onClick={onOpen} className={`flex min-w-0 flex-1 items-center gap-[13px] rounded-[30px] text-left ${ring}`}>
        <span className="relative size-[56px] shrink-0">
          {media.art ? (
            <img src={media.art} alt="" draggable={false} className="size-full rounded-full object-cover shadow-[0_3px_12px_rgba(0,0,0,.4)]" />
          ) : (
            <span className="flex size-full items-center justify-center rounded-full bg-white/15">
              <Icon name="music" size={24} fill />
            </span>
          )}
          {media.app && (
            <span className="absolute -bottom-[2px] -right-[2px] rounded-full bg-[rgba(20,20,24,.85)] p-[3px]">
              <AppIcon source={media.app} size={14} />
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-semibold leading-[1.3]">{media.title}</span>
          {media.artist && <span className="block truncate text-[12.5px] opacity-85">{media.artist}</span>}
        </span>
      </button>
      <span className="flex shrink-0 items-center gap-[2px]">
        <RoundButton icon="previous" label="Previous" size={36} iconSize={22} disabled={!media.canPrevious} onClick={() => void ipc.mediaDo("previous")} />
        <RoundButton icon={media.playing ? "pause" : "play"} label={media.playing ? "Pause" : "Play"} size={44} iconSize={30} onClick={() => void ipc.mediaDo("play-pause")} />
        <RoundButton icon="next" label="Next" size={36} iconSize={22} disabled={!media.canNext} onClick={() => void ipc.mediaDo("next")} />
      </span>
    </div>
  );
}
