// The open notch shaped like a camera cut-out (lib/notch.ts, "mac"): its Home is
// one row of tiles that someone chooses and arranges (lib/macTiles.ts); every
// other page is the same as in the other types, between two arrows.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { LOGO_SMALL } from "../../lib/brand";
import { PAGE_LIGHT } from "../../lib/backgrounds";
import { hex, readable, rgb } from "../../lib/colour";
import { ipc, type MediaState } from "../../lib/ipc";
import { CELLS, KINDS, MAC_TILES, fitting, moved, places as placesOf, usedBy, type Board, type MacTile, type TileInfo, type TileKind } from "../../lib/macTiles";
import { TILES, clock, dateText, span, type NotchTile } from "../../lib/notch";
import { quickList } from "../../lib/quick";
import type { Reminder } from "../../lib/remind";
import { setOverride, useLive, type Settings } from "../../lib/settings";
import { useAudio, useClock, useHeld } from "../../lib/shellHooks";
import { songAt } from "../../lib/song";
import { places as cities } from "../../lib/weather";
import { Icon } from "../parts/Icon";
import { Buddy } from "./Buddy";
import { isReminders } from "./Days";
import { BatteryRing } from "./Hello";
import { PlayerDots, usePlayers } from "./Music";
import type { PagesProps } from "./Pages";
import { usePowerAsk } from "./Power";
import { Safe } from "./Safe";
import { QuickButton } from "./Setup";
import { useWeather } from "./Weather";
import { AppIcon, Chip, LineSlider, RoundButton, ring, soft, softer, useHost, useKept } from "./ui";

type N = Settings["notch"];
const save = (n: N, patch: Partial<N["mac"]>) => void setOverride(["notch", "mac"], { ...n.mac, ...patch });
const boardsOf = (n: N): Board[] => (Array.isArray(n.mac.boards) ? n.mac.boards.filter((b) => b && Array.isArray(b.tiles)) : []);

export function MacFrame({ p, at, go, panel, dots }: { p: PagesProps; at: number; go: (i: number) => void; panel: ReactNode; /** The pages, as dots. */ dots: ReactNode }) {
  const { n, tab, tiles, onTab, media, edit, onEdit } = p;
  const { reduce, dark } = useHost();
  const home = tab === "home";
  const [board, setBoard] = useState(0);
  const now = useClock(false);
  const label = tab === "setup" ? "Notch settings" : TILES.find((t) => t.id === tab)?.label.split(" and ")[0] ?? "";
  const [first, ...more] = label.split(" ");
  const own = tab !== "setup" && !home ? PAGE_LIGHT[tab] : undefined;
  const status = (
    <span className="flex shrink-0 items-center gap-[9px] whitespace-nowrap text-[13px]">
      {p.power?.hasBattery && p.power.percent !== null && <BatteryRing power={p.power} size={16} />}
      <span className="font-medium opacity-80">{dateText(now, "short")}</span>
      <span className="pl-[7px] font-semibold tabular-nums">{clock(now, { hours: n.clock.hours })}</span>
    </span>
  );
  const small = (icon: Parameters<typeof RoundButton>[0]["icon"], text: string, onClick: () => void, on = false) => <RoundButton icon={icon} label={text} size={26} iconSize={15} on={on} onClick={onClick} />;
  const arrow = (way: -1 | 1, text: string, onClick: () => void) => (
    <button type="button" aria-label={text} title={text} onClick={onClick} className={`absolute top-1/2 z-10 flex h-[62px] w-[24px] -translate-y-1/2 items-center justify-center rounded-[10px] opacity-55 transition-[opacity,background] hover:opacity-100 ${softer} ${ring} ${way < 0 ? "left-[5px]" : "right-[5px]"}`}>
      <Icon name={way < 0 ? "left" : "right"} size={15} />
    </button>
  );
  return (
    <div className="relative flex size-full flex-col text-[13px]" style={{ padding: "7px 30px 12px" }}>
      {/* The song's own colour comes up from below. */}
      {home && !edit && media?.playing && n.paint.art && <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-[linear-gradient(to_top,color-mix(in_srgb,var(--n-accent)_30%,transparent),transparent)]" />}
      <div className="relative flex h-[34px] shrink-0 items-center justify-between gap-[10px]">
        <span className="flex min-w-0 flex-1 items-center gap-[3px]">
          <button type="button" aria-label="Home" title="Home" onClick={() => (onEdit(false), onTab("home"))} className={`-ml-[4px] mr-[8px] flex h-[30px] min-w-0 items-center gap-[9px] rounded-[9px] px-[4px] text-[14.5px] font-semibold ${ring}`}>
            {home && <img src={LOGO_SMALL} alt="" draggable={false} width={22} height={22} className="rounded-[6px]" />}
            <span className="truncate">
              {home ? (edit ? "Edit Home" : "Home") : first}
              {!home && more.length > 0 && <span style={{ color: own ? hex(readable(rgb(own)!, dark ? [22, 22, 26] : [246, 246, 249])) : "var(--n-accent)" }}> {more.join(" ")}</span>}
            </span>
          </button>
          {home && small(edit ? "check" : "edit", edit ? "Done" : "Choose and arrange the tiles", () => onEdit(!edit), edit)}
          {!edit && small("settings", tab === "setup" ? "Back" : "Notch settings", () => onTab(tab === "setup" ? "home" : "setup"), tab === "setup")}
          {home && !edit && small(n.away.on ? "eye" : "eye-off", n.away.on ? "Keep the notch on the screen" : "Hide the notch. The cursor at the top centre of the screen brings it back", () => p.onAway(!n.away.on))}
        </span>
        {status}
        {/* In the middle, but on Home at the right, as there is no name to balance. */}
        {!home && (
          <span className="flex flex-1 justify-end">
            {media?.playing && tab !== "music" && (
              <button type="button" aria-label={`Playing: ${media.title}`} title={media.title ?? undefined} onClick={() => onTab("music")} className={`flex h-[24px] items-end gap-[2px] rounded-[8px] px-[7px] pb-[6px] text-[var(--n-accent)] ${softer} ${ring}`}>
                {[0.5, 0.85, 1, 0.65, 0.45].map((h, i) => <span key={i} className="block w-[2.2px] origin-bottom rounded-full bg-current" style={{ height: 12 * h, animation: reduce ? undefined : `uis-notch-bar ${600 + i * 110}ms ease-in-out ${i * 70}ms infinite alternate` }} />)}
              </button>
            )}
          </span>
        )}
      </div>
      {home ? (
        <Safe name="home">
          <Home p={p} at={Math.min(board, Math.max(0, boardsOf(n).length - 1))} onBoard={setBoard} />
        </Safe>
      ) : (
        <>
          {panel}
          <div className="flex h-[17px] shrink-0 items-end justify-center">{dots}</div>
        </>
      )}
      {!home && tab !== "setup" && arrow(-1, at <= 0 ? "Home" : "Previous page", () => (at <= 0 ? onTab("home") : go(at - 1)))}
      {!edit && tab !== "setup" && at < tiles.length - 1 && arrow(1, "Next page", () => go(at + 1))}
    </div>
  );
}

// -------------------------------------------------------------------- Home

function Home({ p, at, onBoard }: { p: PagesProps; at: number; onBoard: (i: number) => void }) {
  const { n, edit } = p;
  const { reduce, hold } = useHost();
  const boards = boardsOf(n);
  const board = boards[at] ?? { name: "Daily", tiles: [] };
  const list = fitting(board.tiles);
  const rowRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; dx: number; x: number } | null>(null);
  const change = (tiles: string[]) => save(n, { boards: boards.length ? boards.map((b, i) => (i === at ? { ...b, tiles } : b)) : [{ name: board.name, tiles }] });
  const rest = placesOf(list);
  const cells = (px: number) => (px / Math.max(1, rowRef.current?.getBoundingClientRect().width ?? 1)) * CELLS;
  const order = drag ? moved(list, drag.from, rest[drag.from] + list[drag.from].cells / 2 + cells(drag.dx)) : list;
  const spots = placesOf(order);
  const end = (e: PointerEvent) => {
    if (!drag) return;
    hold(false);
    if (e.type === "pointerup" && order.some((t, i) => t !== list[i])) change(order.map((t) => t.id));
    setDrag(null);
  };
  const keys = (e: KeyboardEvent, i: number) => {
    if (!edit) return;
    const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (way && list[i + way]) {
      const next = list.map((t) => t.id as string);
      [next[i], next[i + way]] = [next[i + way], next[i]];
      change(next);
    } else if (e.key === "Delete") change(list.filter((_, j) => j !== i).map((t) => t.id));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <>
      <div ref={rowRef} data-tiles role="group" aria-label={`${board.name}: your tiles`} className={`relative mt-[7px] ${edit ? "h-[136px] shrink-0" : "min-h-0 flex-1"}`}>
        {!list.length && <span className="flex h-full items-center justify-center text-[13px] opacity-70">No tiles. {edit ? "Add some below." : "The pencil adds some."}</span>}
        {list.map((t, i) => {
          const held = drag?.from === i;
          const x = held ? rest[i] : spots[order.indexOf(t)];
          return (
            <div
              key={t.id}
              data-tile={t.id}
              tabIndex={edit ? 0 : undefined}
              aria-label={edit ? `${t.label}. Arrow keys move it, Delete takes it away` : undefined}
              onKeyDown={(e) => keys(e, i)}
              onPointerDown={(e) => {
                if (!edit || e.button !== 0 || (e.target as HTMLElement).closest("[data-off]")) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                hold(true);
                setDrag({ from: i, dx: 0, x: e.clientX });
              }}
              onPointerMove={(e) => held && setDrag({ ...drag, dx: e.clientX - drag.x })}
              onPointerUp={end}
              onPointerCancel={end}
              className={`absolute bottom-0 top-0 rounded-[16px] ${edit ? `cursor-grab touch-none active:cursor-grabbing ${ring}` : ""}`}
              style={{
                left: `${(x / CELLS) * 100}%`,
                width: `calc(${(t.cells / CELLS) * 100}% - ${edit ? 6 : 0}px)`,
                transform: held ? `translateX(calc(${drag.dx}px / var(--zoom, 1))) scale(1.03)` : undefined,
                zIndex: held ? 2 : undefined,
                opacity: held ? 0.85 : 1,
                boxShadow: edit ? `inset 0 0 0 1.5px color-mix(in srgb, ${t.color} 75%, transparent)${held ? ", 0 10px 26px rgba(0,0,0,.45)" : ""}` : undefined,
                transition: reduce ? undefined : `box-shadow 200ms ease, opacity 160ms ease${held ? "" : ", left 250ms cubic-bezier(.2,.9,.3,1.05)"}`,
              }}
            >
              <div inert={edit} className={edit ? "size-full overflow-hidden" : "size-full"} style={{ padding: edit ? "13px 10px 8px" : "2px 7px 2px 0", zoom: edit ? 0.86 : undefined }}>
                <Safe name={`tile, ${t.id}`}><TileBody id={t.id} t={t} p={p} /></Safe>
              </div>
              {edit && (
                <>
                  <span aria-hidden className="absolute left-1/2 top-[3px] flex -translate-x-1/2 gap-[2.5px] opacity-70">{[0, 1, 2].map((d) => <span key={d} className="size-[3px] rounded-full bg-current" />)}</span>
                  <button type="button" data-off aria-label={`Take away: ${t.label}`} title={`Take away: ${t.label}`} onClick={() => change(list.filter((x) => x !== t).map((x) => x.id))} className={`absolute -right-[7px] -top-[7px] flex size-[19px] items-center justify-center rounded-full bg-[#c8322b] text-white shadow-[0_1px_4px_rgba(0,0,0,.5)] transition-transform hover:scale-110 active:scale-95 ${ring}`}>
                    <Icon name="close" size={10} />
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {edit ? (
        <Chooser list={list} onChange={change} />
      ) : (
        <div className="relative flex h-[30px] shrink-0 items-end justify-between">
          <span role="radiogroup" aria-label="Tiles" className="flex gap-[4px]">
            {boards.map((b, i) => (
              <button key={i} type="button" role="radio" aria-checked={i === at} onClick={() => onBoard(i)} className={`h-[24px] rounded-full px-[13px] text-[12.5px] font-semibold transition-colors ${ring} ${i === at ? "bg-[color-mix(in_srgb,var(--uis-accent)_52%,transparent)]" : `opacity-80 ${softer}`}`}>
                {b.name}
              </button>
            ))}
          </span>
        </div>
      )}
    </>
  );
}

/** Below the tiles in edit mode: how much room is used, and all there are. */
function Chooser({ list, onChange }: { list: TileInfo[]; onChange: (tiles: string[]) => void }) {
  const [kind, setKind] = useState<"all" | TileKind>("all");
  const { reduce } = useHost();
  const ids = list.map((t) => t.id as string);
  const used = usedBy(ids);
  return (
    <div className="flex min-h-0 flex-1 flex-col pt-[11px]" style={reduce ? undefined : { animation: "uis-notch-fade 260ms ease 60ms both" }}>
      <div aria-hidden className="flex h-[3px] shrink-0 gap-[2px] overflow-hidden rounded-full bg-[color-mix(in_srgb,currentColor_12%,transparent)]">
        {list.map((t) => <span key={t.id} className="block rounded-full transition-[width] duration-200" style={{ width: `${(t.cells / CELLS) * 100}%`, background: t.color }} />)}
      </div>
      <div className="flex h-[25px] shrink-0 items-end justify-between text-[11.5px] opacity-75">
        <span className="tabular-nums">{used} of {CELLS} cells used</span>
        <span>{CELLS - used < 4 ? "Full. Take one away to make room." : "Drag a tile to move it."}</span>
      </div>
      <div className="mt-[8px] flex h-[28px] shrink-0 items-center gap-[4px]">
        <span className="mr-[10px] text-[13.5px] font-semibold">Add a tile</span>
        {KINDS.map((k) => <Chip key={k.id} on={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</Chip>)}
      </div>
      <div className="uis-scroll mt-[8px] grid min-h-0 flex-1 auto-rows-[76px] grid-cols-6 gap-[8px] overflow-y-auto pb-[4px]">
        {MAC_TILES.filter((t) => kind === "all" || t.kind === kind).map((t) => {
          const on = ids.includes(t.id);
          const room = used + t.cells <= CELLS;
          return (
            <button key={t.id} type="button" aria-pressed={on} disabled={!on && !room} title={t.hint} onClick={() => onChange(on ? ids.filter((x) => x !== t.id) : [...ids, t.id])} className={`flex min-w-0 flex-col justify-between rounded-[13px] p-[9px] text-left transition-[background,opacity,transform] active:scale-[.97] disabled:opacity-45 ${soft} ${softer} ${ring}`} style={{ boxShadow: on ? `inset 0 0 0 1.5px color-mix(in srgb, ${t.color} 70%, transparent)` : undefined }}>
              <span className="flex min-w-0 items-center gap-[7px]">
                <span className="shrink-0" style={{ color: t.color }}><Icon name={t.icon} size={16} fill /></span>
                <span className="truncate text-[12px] font-semibold">{t.label}</span>
              </span>
              <span className="truncate text-[10.5px] opacity-70">{t.hint}</span>
              <span className="flex items-center justify-between text-[10.5px]">
                <span className="tabular-nums opacity-70">{t.cells} cells</span>
                <span className="font-semibold" style={{ color: on ? `color-mix(in srgb, ${t.color} 72%, currentColor)` : undefined }}>{on ? "In use" : room ? "Add" : "No room"}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- tiles

function TileBody({ id, t, p }: { id: MacTile; t: TileInfo; p: PagesProps }) {
  if (id.startsWith("page:")) return <Sign t={t} onOpen={() => p.onTab(id.slice(5) as NotchTile)} />;
  switch (id) {
    case "music": return <Song media={p.media} onOpen={() => p.onTab("music")} />;
    case "weather": return <Outside n={p.n} onOpen={() => p.onTab("weather")} onPick={() => p.onSetup("weather", "City")} />;
    case "calendar": return <Days onOpen={() => p.onTab("calendar")} color={t.color} />;
    case "timer": return <Focus p={p} color={t.color} />;
    case "notes": return <Note color={t.color} onOpen={() => p.onTab("notes")} />;
    case "system": return <Load onOpen={() => p.onTab("system")} />;
    case "volume": return <Loud color={t.color} />;
    case "clock": return <Hands />;
    case "eyes": return <Eyes n={p.n} playing={!!p.media?.playing} />;
    case "quick": return <Buttons p={p} />;
    default: return null;
  }
}

const body = "flex size-full min-w-0 flex-col justify-center";
const whole = `rounded-[13px] text-left transition-colors ${softer} ${ring}`;

function Sign({ t, onOpen }: { t: TileInfo; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`Open: ${t.label}`} className={`${body} ${whole} items-center gap-[9px]`}>
      <span className="flex size-[38px] items-center justify-center rounded-[11px]" style={{ background: `color-mix(in srgb, ${t.color} 88%, black)`, color: "#fff" }}>
        <Icon name={t.icon} size={21} fill />
      </span>
      <span className="max-w-full truncate text-[12.5px] font-semibold">{t.label}</span>
    </button>
  );
}

function Song({ media, onOpen }: { media: MediaState | null; onOpen: () => void }) {
  const swipe = usePlayers(media);
  const line = useRef<HTMLSpanElement>(null);
  // Once a second is enough for a line this short; paused, it stands.
  useEffect(() => {
    if (!media) return;
    const draw = () => {
      if (line.current) line.current.style.width = `${media.duration > 0 ? Math.min(100, (songAt(media, Date.now()) / media.duration) * 100) : 0}%`;
    };
    draw();
    if (!media.playing) return;
    const t = window.setInterval(draw, 1000);
    return () => clearInterval(t);
  }, [media]);
  if (!media?.title)
    return (
      <button type="button" onClick={onOpen} className={`${body} ${whole} !flex-row items-center !justify-start gap-[14px]`}>
        <span className={`flex aspect-square h-full max-h-[104px] shrink-0 items-center justify-center rounded-[18px] ${soft}`}><Icon name="music" size={34} fill /></span>
        <span className="min-w-0">
          <span className="block text-[14.5px] font-semibold">Nothing plays</span>
          <span className="mt-[3px] block text-[12px] leading-[1.35] opacity-70">Start a song in any app.</span>
        </span>
      </button>
    );
  const many = (media.players?.length ?? 0) > 1;
  return (
    <div ref={swipe.tile} {...swipe.props} data-song data-wheel={many || undefined} className="flex size-full min-w-0 touch-none items-center gap-[13px]">
      <button type="button" data-pull aria-label={`${media.title}${media.artist ? `, ${media.artist}` : ""}. Open the music page`} onClick={onOpen} className={`relative aspect-square h-full max-h-[108px] shrink-0 rounded-[19px] ${ring}`}>
        {media.art ? <img src={media.art} alt="" draggable={false} className="size-full rounded-[19px] object-cover" /> : <span className={`flex size-full items-center justify-center rounded-[19px] ${soft}`}><Icon name="music" size={34} fill /></span>}
        {media.app && <span className="absolute -bottom-[3px] -right-[3px] rounded-[9px] bg-[rgba(18,18,22,.9)] p-[3px]"><AppIcon source={media.app} size={20} /></span>}
      </button>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-bold leading-[1.3]">{media.title}</span>
        <span className="truncate text-[12.5px] opacity-65">{media.artist || " "}</span>
        <span aria-hidden className="mt-[9px] block h-[3px] overflow-hidden rounded-full bg-[color-mix(in_srgb,currentColor_20%,transparent)]"><span ref={line} className="block h-full rounded-full bg-[var(--n-accent)]" style={{ transition: "width 1s linear" }} /></span>
        <span className="-ml-[7px] mt-[5px] flex items-center gap-[1px]">
          <RoundButton icon="previous" label="Previous" size={32} iconSize={20} disabled={!media.canPrevious} onClick={() => void ipc.mediaDo("previous")} />
          <RoundButton icon={media.playing ? "pause" : "play"} label={media.playing ? "Pause" : "Play"} size={36} iconSize={25} onClick={() => void ipc.mediaDo("play-pause")} />
          <RoundButton icon="next" label="Next" size={32} iconSize={20} disabled={!media.canNext} onClick={() => void ipc.mediaDo("next")} />
        </span>
        {many && <span className="-mb-[10px]"><PlayerDots media={media} onPick={swipe.go} /></span>}
      </span>
    </div>
  );
}

function Outside({ n, onOpen, onPick }: { n: N; onOpen: () => void; onPick: () => void }) {
  const { data, city } = useWeather(n.weather, 0);
  const set = n.weather.on && cities(n.weather).length > 0;
  return (
    <button type="button" onClick={set ? onOpen : onPick} aria-label={data && city ? `${city.name}: ${Math.round(data.now.temp)} degrees, ${data.now.sky.text}. Open the weather` : "Choose a city"} className={`${body} ${whole} pl-[10px]`}>
      <span className="text-[11.5px] opacity-65">Weather</span>
      <span className="mt-[6px] flex items-center gap-[8px]">
        <Icon name={data?.now.sky.icon ?? "weather"} size={29} fill />
        <span className="text-[31px] font-bold leading-none tabular-nums tracking-[-.03em]">{data ? `${Math.round(data.now.temp)}°` : "--°"}</span>
      </span>
      <span className="mt-[9px] w-full truncate text-[12.5px] font-semibold">{data ? data.now.sky.text : set ? "Not here yet" : "Choose a city"}</span>
      <span className="w-full truncate text-[11.5px] opacity-65">{city?.name ?? "It is off"}</span>
    </button>
  );
}

function Days({ onOpen, color }: { onOpen: () => void; color: string }) {
  const now = useClock(false);
  const [list] = useKept<Reminder[]>("reminders", [], isReminders);
  const day = (d: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
  const today = list.filter((r) => !r.done && new Date(r.at).toDateString() === now.toDateString()).sort((a, b) => a.at - b.at);
  const bright = `color-mix(in srgb, ${color} 72%, currentColor)`;
  return (
    <div className={`${body} pl-[8px]`}>
      <button type="button" onClick={onOpen} aria-label={`${dateText(now, "long")}. Open the calendar`} className={`flex min-w-0 items-end gap-[10px] ${whole}`}>
        <span className="pb-[7px] text-[16px] font-bold">{now.toLocaleDateString([], { month: "short" })}</span>
        <span aria-hidden className="flex flex-1 items-end justify-center gap-[7px] tabular-nums">
          {[-2, -1, 0, 1, 2].map((d) => d === 0 ? (
            <span key={d} className="flex flex-col items-center leading-none" style={{ color: bright }}>
              <span className="text-[9px] font-semibold uppercase">{now.toLocaleDateString([], { weekday: "short" })}</span>
              <span className="mt-[4px] text-[22px] font-bold">{now.getDate()}</span>
              <span className="mt-[3px] size-[3px] rounded-full bg-current" />
            </span>
          ) : <span key={d} className="pb-[7px] text-[13.5px]" style={{ opacity: Math.abs(d) === 1 ? 0.6 : 0.3 }}>{day(d).getDate()}</span>)}
        </span>
      </button>
      <span className="mt-[11px] truncate text-[12px] opacity-75">{today[0] ? `${clock(new Date(today[0].at))}  ${today[0].text}` : "Nothing for today"}</span>
      <button type="button" onClick={onOpen} className={`-ml-[6px] mt-[5px] h-[24px] self-start rounded-full px-[6px] text-[12px] font-semibold ${softer} ${ring}`} style={{ color: bright }}>+ Add a reminder</button>
    </div>
  );
}

function Focus({ p, color }: { p: PagesProps; color: string }) {
  const t = p.timers[0];
  const now = useClock(!!t?.ends).getTime();
  const left = t ? (t.ends ? t.ends - now : t.left) : 25 * 60_000;
  const part = t ? Math.min(1, Math.max(0, left / t.total)) : 1;
  const bright = `color-mix(in srgb, ${color} 80%, currentColor)`;
  return (
    <div className={`${body} items-center gap-[8px]`}>
      <button type="button" onClick={() => p.onTab("timers")} aria-label="Open the timers" className={`relative flex size-[78px] items-center justify-center rounded-full ${ring}`}>
        <svg aria-hidden viewBox="0 0 78 78" className="absolute inset-0 -rotate-90" fill="none" stroke={color} strokeWidth={5} strokeLinecap="round">
          <circle cx={39} cy={39} r={35} strokeOpacity={0.22} />
          <circle cx={39} cy={39} r={35} strokeDasharray={`${part * 219.9} 219.9`} style={{ transition: "stroke-dasharray 1s linear" }} />
        </svg>
        <span className="text-[17px] font-semibold tabular-nums" style={{ color: bright }}>{span(left)}</span>
      </button>
      <span className="flex gap-[4px]">
        {t ? (
          <>
            <RoundButton icon={t.ends ? "pause" : "play"} label={t.ends ? "Pause" : "Go on"} size={26} iconSize={14} onClick={() => void ipc.timerDo(t.id, t.ends ? "pause" : "resume")} />
            <RoundButton icon="close" label="Cancel the timer" size={26} iconSize={13} onClick={() => void ipc.timerDo(t.id, "cancel")} />
          </>
        ) : <Chip on onClick={() => void ipc.timerAdd(25 * 60_000, "Focus").then(() => p.onFocus(true)).catch(() => {})}>Start</Chip>}
      </span>
    </div>
  );
}

const isNotes = (v: unknown): v is { id: number; text: string; at: number }[] => Array.isArray(v) && v.every((x) => x && typeof x.text === "string");
function Note({ onOpen, color }: { onOpen: () => void; color: string }) {
  const [notes] = useKept("notes", [], isNotes);
  const text = notes.find((x) => x.text.trim())?.text.trim();
  return (
    <button type="button" onClick={onOpen} className={`${body} ${whole} !justify-start gap-[7px] p-[9px]`}>
      <span className="flex items-center gap-[6px] text-[11.5px] font-semibold" style={{ color: `color-mix(in srgb, ${color} 80%, currentColor)` }}><Icon name="notes" size={14} fill /> Note</span>
      <span className={`line-clamp-4 whitespace-pre-line text-[12.5px] leading-[1.4] ${text ? "" : "opacity-65"}`}>{text ?? "Write your first one."}</span>
    </button>
  );
}

function Load({ onOpen }: { onOpen: () => void }) {
  const [u, setU] = useState<{ cpu: number; memory: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const ask = () => void ipc.usage().then((x) => alive && setU(x)).catch(() => {});
    ask();
    const t = window.setInterval(ask, 2000);
    return () => ((alive = false), clearInterval(t));
  }, []);
  const ringOf = (name: string, v: number | undefined, color: string) => (
    <span className="flex flex-col items-center gap-[7px]">
      <span className="relative flex size-[54px] items-center justify-center">
        <svg aria-hidden viewBox="0 0 54 54" className="absolute inset-0 -rotate-90" fill="none" stroke={color} strokeWidth={4.5} strokeLinecap="round">
          <circle cx={27} cy={27} r={23.5} strokeOpacity={0.22} />
          <circle cx={27} cy={27} r={23.5} strokeDasharray={`${((v ?? 0) / 100) * 147.7} 147.7`} style={{ transition: "stroke-dasharray 500ms ease" }} />
        </svg>
        <span className="text-[13px] font-semibold tabular-nums">{v === undefined ? "" : `${Math.round(v)}%`}</span>
      </span>
      <span className="text-[11px] opacity-75">{name}</span>
    </span>
  );
  return (
    <button type="button" aria-label="Open the system monitor" onClick={onOpen} className={`${body} ${whole} !flex-row items-center gap-[14px]`}>
      {ringOf("Processor", u?.cpu, "#47c98a")}
      {ringOf("Memory", u?.memory, "#5aa9f5")}
    </button>
  );
}

function Loud({ color }: { color: string }) {
  const audio = useAudio();
  const [level, setLevel] = useHeld(audio?.level ?? 0, (v) => void ipc.audioSet(v));
  return (
    <div className={`${body} gap-[10px] px-[10px]`}>
      <span className="flex items-center justify-between">
        <RoundButton icon={audio?.muted ? "mute" : "volume"} label={audio?.muted ? "Unmute" : "Mute"} size={34} iconSize={20} onClick={() => void ipc.audioSet(undefined, !audio?.muted)} />
        <span className="text-[22px] font-bold tabular-nums">{Math.round(level * 100)}</span>
      </span>
      <span className="flex" style={{ ["--n-accent" as string]: color }}><LineSlider label="Volume" accent value={level} onChange={setLevel} /></span>
    </div>
  );
}

function Hands() {
  const now = useClock(true);
  const [h, m, s] = [now.getHours() % 12, now.getMinutes(), now.getSeconds()];
  const hand = (deg: number, y: number, w: number, color = "currentColor"): ReactNode => <path d={`M50 ${w < 2 ? 58 : 50}V${y}`} stroke={color} strokeWidth={w} strokeLinecap="round" transform={`rotate(${deg} 50 50)`} />;
  return (
    <div className={`${body} items-center`}>
      <svg role="img" aria-label={clock(now)} viewBox="0 0 100 100" className="h-full max-h-[112px] w-full">
        <circle cx={50} cy={50} r={48} fill="currentColor" fillOpacity={0.09} />
        {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M50 6v${i % 3 ? 4 : 8}`} stroke="currentColor" strokeOpacity={i % 3 ? 0.4 : 0.85} strokeWidth={i % 3 ? 1.6 : 2.6} strokeLinecap="round" transform={`rotate(${i * 30} 50 50)`} />)}
        {hand((h + m / 60) * 30, 27, 5)}
        {hand((m + s / 60) * 6, 15, 3.4)}
        {hand(s * 6, 11, 1.4, "var(--n-accent)")}
        <circle cx={50} cy={50} r={3.4} fill="currentColor" />
      </svg>
    </div>
  );
}

function Eyes({ n, playing }: { n: N; playing: boolean }) {
  const { reduce } = useHost();
  return (
    <div className={`${body} items-center`}>
      <Buddy kind={n.face.kind} music={n.face.music && playing} height={72} mood={playing ? "happy" : "calm"} look={[0, 0]} brows={n.face.brows} color={n.face.color} lively={!reduce} />
    </div>
  );
}

function Buttons({ p }: { p: PagesProps }) {
  const live = useLive();
  const ask = usePowerAsk();
  if (!live) return null;
  return (
    <div role="group" aria-label="Quick actions" className="grid size-full grid-cols-3 place-content-center place-items-center gap-[11px]">
      {quickList(p.n.quick).filter((q) => q.id !== "shutdown").slice(0, 5).map((q) => <QuickButton key={q.id} q={q} live={live} focus={p.focus} onFocus={p.onFocus} small />)}
      <button type="button" aria-label="Shut down" title="Shut down this PC, after five seconds with a Cancel" onClick={() => ask("shutdown")} className={`flex size-[30px] items-center justify-center rounded-full bg-[color-mix(in_srgb,#e5484d_30%,transparent)] transition-colors hover:bg-[#c8322b] hover:text-white ${ring}`}>
        <Icon name="power" size={16} />
      </button>
    </div>
  );
}

