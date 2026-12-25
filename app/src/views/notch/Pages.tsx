// The open notch: the row of icons, and the page under it. The wheel or two
// fingers sideways over the row (sideways anywhere) go to the next page.
import { STORE } from "../../lib/flavour";
import { AgentsPage } from "./Agents";
import { useCallback, useEffect, useRef, useState, type WheelEvent } from "react";
import type { MediaState, Notices, PowerState, UiTimer } from "../../lib/ipc";
import { TILES, styleOf, type NotchTile } from "../../lib/notch";
import type { Settings } from "../../lib/settings";
import { Icon, type IconName } from "../parts/Icon";
import type { Message } from "./Closed";
import { CalendarPage, NotesPage } from "./Days";
import { AlertsPage, ControlsPage, DesktopsPage, TimersPage, ToolsPage } from "./Doing";
import { FullFrame } from "./Full";
import { GridPage } from "./Grid";
import { HomePage } from "./Home";
import { MacFrame } from "./Mac";
import { ScreenTimePage, SearchPage, SystemPage } from "./Info";
import { WeatherPage } from "./Weather";
import { MusicPage } from "./Music";
import { SetupPage, type SetupTarget } from "./Setup";
import { ClipboardPage, LaunchPage, ShelfPage, useShelfDrop } from "./Things";
import { Countdown, PowerAsk } from "./Power";
import type { PowerId } from "../../lib/power";
import { Safe } from "./Safe";
import { RoundButton, ring, soft, softer, useHost, useStrip } from "./ui";

/** A page of the notch, its Home, its own settings behind the gear, or the grid
 *  of all of them (only where the content is arranged that way). */
export type NotchTab = NotchTile | "home" | "setup" | "grid";

export type PagesProps = {
  n: Settings["notch"];
  tiles: NotchTile[];
  tab: NotchTab;
  onTab: (t: NotchTab) => void;
  setup: SetupTarget | null;
  onSetup: (section: string, label?: string) => void;
  media: MediaState | null;
  timers: UiTimer[];
  notices: Notices;
  history: Message[];
  onClearHistory: () => void;
  power: PowerState | null;
  focus: boolean;
  onFocus: (on: boolean) => void;
  over: boolean;
  /** "Hide" and "Show" on Home. */
  onAway: (on: boolean) => void;
  /** Choosing and arranging the tiles of the cut-out notch's Home. */
  edit: boolean;
  onEdit: (on: boolean) => void;
  /** A scene was tapped: Home shows its buttons until the notch closes. */
  homePlain: boolean;
  onHomePlain: () => void;
};

/** Sideways movement in wheel "pixels" that turns a page, and the rest after
 *  one: a touchpad goes on sending for a while after the fingers left. */
const TURN = 70;
const REST_MS = 260;

/** The pages, and over them the five seconds before the PC is shut down. */
export function Pages(p: PagesProps) {
  const [asked, setAsked] = useState<PowerId | null>(null);
  return (
    <PowerAsk.Provider value={setAsked}>
      <div className="relative size-full">
        <div inert={!!asked} className="size-full transition-opacity duration-150" style={{ opacity: asked ? 0 : 1 }}>
          <Leaves {...p} />
        </div>
        {asked && <Countdown key={asked} id={asked} onDone={() => setAsked(null)} />}
      </div>
    </PowerAsk.Provider>
  );
}

function Leaves(p: PagesProps) {
  const { tiles, tab, onTab } = p;
  const { reduce } = useHost();
  const { icons } = styleOf(p.n.style, p.n.layout);
  const [way, setWay] = useState(0);
  const at = tiles.indexOf(tab as NotchTile);
  const go = useCallback(
    (i: number) => {
      // Before the first page is Home, where that is one of the row.
      if (i === -1 && at === 0 && icons === "arrows") return (setWay(-1), onTab("home"));
      if (i < 0 || i >= tiles.length || i === at) return;
      setWay(Math.sign(i - at));
      onTab(tiles[i]);
    },
    [tiles, at, onTab, icons],
  );
  const turn = useRef({ sum: 0, last: 0, free: 0 });
  const wheel = (e: WheelEvent, row: boolean) => {
    const t = turn.current;
    const inside = (e.target as HTMLElement).closest("[data-wheel]");
    const px = e.deltaMode === 1 ? 30 : 1;
    const side = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    const d = (side ? e.deltaX : row ? e.deltaY : 0) * px;
    if (!d || (inside && !row)) return;
    if (e.timeStamp - t.last > 200) t.sum = 0;
    t.last = e.timeStamp;
    if (e.timeStamp < t.free) return;
    t.sum += d;
    if (Math.abs(t.sum) < TURN) return;
    go(at + Math.sign(t.sum));
    t.sum = 0;
    t.free = e.timeStamp + REST_MS;
  };
  // The page the gear goes back to.
  const before = useRef<NotchTab | null>(null);
  if (tab !== "setup") before.current = tab;
  const pull = useStrip();
  const strip = pull.list.ref;
  useEffect(() => {
    // Braces: scrollIntoView may answer with a promise, which is no clean-up.
    strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);
  const count = p.notices.items.length + p.history.length;
  const [board, setBoard] = useState(false);
  useEffect(() => setBoard(false), [tab]);
  const name = tab === "setup" ? "Notch settings" : tab === "home" ? "Home" : TILES.find((x) => x.id === tab)?.label;
  const dot = <span className="absolute bottom-0 size-[3.5px] rounded-full bg-current" style={reduce ? undefined : { animation: "uis-notch-pop 200ms ease both" }} />;
  const news = <span className="absolute right-[calc(50%-11px)] top-[5px] size-[6px] rounded-full bg-[var(--n-accent)]" />;
  // Home and the gear, at the two ends of the icons.
  const end = (id: "home" | "setup", more = "") => {
    const on = tab === id;
    return (
      <button type="button" aria-label={id === "home" ? "Home" : "Notch settings"} title={id === "home" ? "Home" : "Notch settings"} aria-pressed={on} onClick={() => onTab(id === "home" ? "home" : on ? (before.current ?? tiles[0]) : "setup")} className={`relative flex h-[32px] w-[30px] shrink-0 items-center justify-center soft-10 transition-opacity ${on ? "opacity-100" : "opacity-60 hover:opacity-95"} ${ring} ${more}`}>
        <Icon name={id === "home" ? "home" : "settings"} size={18} fill={on} />
        {on && icons === "top" && <span className="absolute bottom-0 size-[3.5px] rounded-full bg-current" />}
      </button>
    );
  };
  const one = (id: NotchTile, i: number, more: string, named = false) => {
    const t = TILES.find((x) => x.id === id)!;
    const active = id === tab;
    return (
      <button key={id} type="button" role="tab" tabIndex={active || (i === 0 && at < 0) ? 0 : -1} aria-selected={active} aria-label={t.label} title={t.label} onClick={() => go(i)} className={`relative flex h-[32px] items-center justify-center soft-10 transition-[opacity,transform] duration-150 active:scale-[.9] ${ring} ${active ? "opacity-100" : "opacity-60 hover:opacity-95"} ${more}`}>
        <Icon name={t.icon} size={19} fill={active} />
        {named && active && <span className="whitespace-nowrap pl-[7px] text-[12.5px] font-semibold">{t.label.split(" ")[0]}</span>}
        {active && icons === "top" && dot}
        {id === "alerts" && count > 0 && !active && news}
      </button>
    );
  };
  const keys = (e: React.KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowLeft: -1, ...(icons === "side" ? { ArrowDown: 2, ArrowUp: -2 } : icons === "list" ? { ArrowDown: 1, ArrowUp: -1 } : {}) }[e.key];
    if (!d) return;
    e.preventDefault();
    const to = Math.min(tiles.length - 1, Math.max(0, at + d));
    go(to);
    strip.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };
  const row = { role: "tablist", "aria-label": "Notch pages", onKeyDown: keys, onWheel: (e: WheelEvent) => wheel(e, true) };
  const outer = (e: WheelEvent) => !strip.current?.contains(e.target as Node) && wheel(e, false);
  const panel = (
      <div key={tab} role="tabpanel" aria-label={tab === "setup" ? "Notch settings" : tab === "home" ? "Home" : TILES.find((x) => x.id === tab)?.label} className={`min-h-0 min-w-0 flex-1 ${icons === "side" || icons === "list" ? "" : icons === "below" ? "pb-[9px] pt-[3px]" : "pt-[8px]"}`} style={reduce ? undefined : { ["--way" as string]: way, animation: "uis-notch-page 220ms var(--ease-move) both" }}>
        <Safe name={tab}>
        {tab === "home" && icons !== "arrows" && icons !== "bar" && <HomePage n={p.n} media={p.media} onTab={onTab} onSetup={p.onSetup} focus={p.focus} onFocus={p.onFocus} onAway={p.onAway} plain={p.homePlain} onPlain={p.onHomePlain} />}
        {tab === "music" && <MusicPage media={p.media} eyes={p.n.face.kind} art={p.n.paint.art} colours={p.n.songLine.on && p.n.songLine.style === "wave"} lyrics={p.n.lyrics} beside={p.n.music.beside} />}
        {tab === "search" && <SearchPage />}
        {tab === "calendar" && <CalendarPage />}
        {tab === "notes" && <NotesPage />}
        {tab === "clipboard" && <ClipboardPage />}
        {tab === "shelf" && <ShelfPage over={p.over} />}
        {tab === "timers" && <TimersPage timers={p.timers} focus={p.focus} onFocus={p.onFocus} />}
        {tab === "weather" && <WeatherPage n={p.n} />}
        {tab === "system" && <SystemPage />}
        {tab === "screentime" && <ScreenTimePage on={p.n.screentime.on} />}
        {!STORE && tab === "agents" && <AgentsPage on={p.n.agents.on} />}
        {tab === "launch" && <LaunchPage />}
        {tab === "tools" && <ToolsPage focus={p.focus} onFocus={p.onFocus} />}
        {tab === "desktops" && <DesktopsPage />}
        {tab === "alerts" && <AlertsPage notices={p.notices} history={p.history} nameOnly={p.n.messages.nameOnly} onClearHistory={p.onClearHistory} onSetup={p.onSetup} />}
        {tab === "setup" && <SetupPage n={p.n} focus={p.focus} onFocus={p.onFocus} target={p.setup} />}
        {tab === "controls" && <ControlsPage power={p.power} />}
        </Safe>
      </div>
  );
  // The page that is on: lit in the accent.
  const on = "bg-[linear-gradient(180deg,color-mix(in_srgb,var(--n-accent)_46%,transparent),color-mix(in_srgb,var(--n-accent)_26%,transparent))] shadow-[inset_0_0_0_var(--hair)_color-mix(in_srgb,var(--n-accent)_60%,transparent),0_2px_8px_color-mix(in_srgb,var(--n-accent)_22%,transparent)]";
  if (icons === "arrows")
    return (
      <div className="size-full" onWheel={outer}>
        <MacFrame
          p={p}
          at={at}
          go={go}
          panel={panel}
          dots={
            <div {...row} ref={strip} className="flex h-[16px] items-center">
              {tiles.map((id, i) => {
                const t = TILES.find((x) => x.id === id)!;
                return (
                  <button key={id} type="button" role="tab" tabIndex={id === tab || (i === 0 && at < 0) ? 0 : -1} aria-selected={id === tab} aria-label={t.label} title={t.label} onClick={() => go(i)} className={`group flex h-[16px] items-center justify-center rounded-full px-[3px] ${ring}`}>
                    <span className={`block h-[5px] rounded-full bg-current transition-[width,opacity] duration-200 ${id === tab ? "w-[24px]" : id === "alerts" && count > 0 ? "w-[5px] !bg-[var(--n-accent)]" : "w-[5px] opacity-35 group-hover:opacity-80"}`} />
                  </button>
                );
              })}
            </div>
          }
        />
      </div>
    );
  if (icons === "bar")
    return (
      <div className="size-full" onWheel={outer}>
        <FullFrame p={p} at={at} go={go} body={panel} bind={{ ...row, ref: strip }} />
      </div>
    );
  if (icons === "side")
    return (
      <div className="flex size-full gap-[13px] text-[13.5px]" style={{ padding: "10px 16px 13px 11px" }} onWheel={outer}>
        <div className={`flex w-[74px] shrink-0 flex-col soft-16 p-[4px] shadow-[inset_0_var(--line)_0_color-mix(in_srgb,currentColor_14%,transparent)] ${soft}`}>
          <div {...row} ref={strip} aria-orientation="vertical" className="uis-scroll grid min-h-0 flex-1 auto-rows-[minmax(23px,1fr)] grid-cols-2 overflow-y-auto">
            {tiles.map((id, i) => one(id, i, `!h-full ${id === tab ? on : ""}`))}
          </div>
          <div className="flex h-[29px] shrink-0 justify-between">
            {end("home", `!h-full !w-[33px] ${tab === "home" ? on : ""}`)}
            {end("setup", `!h-full !w-[33px] ${tab === "setup" ? on : ""}`)}
          </div>
        </div>
        {panel}
      </div>
    );
  if (icons === "list") {
    const line = (id: NotchTab, label: string, icon: IconName, tabIs: boolean) => {
      const active = id === tab;
      return (
        <button key={id} type="button" {...(tabIs ? { role: "tab", "aria-selected": active, tabIndex: active || (id === tiles[0] && at < 0) ? 0 : -1 } : { "aria-pressed": active })} aria-label={id === "setup" ? "Notch settings" : label} onClick={() => (tabIs ? go(tiles.indexOf(id as NotchTile)) : id === "setup" && active ? onTab(before.current ?? tiles[0]) : onTab(id))} className={`relative flex h-[28px] shrink-0 scroll-my-[26px] items-center gap-[9px] soft-10 px-[8px] text-left text-[12.5px] transition-[background,opacity] duration-150 ${ring} ${active ? `font-semibold ${on}` : `opacity-75 hover:opacity-100 ${softer}`}`}>
          <Icon name={icon} size={17} fill={active} />
          <span className="truncate">{label}</span>
          {id === "alerts" && count > 0 && !active && <span className="ml-auto size-[6px] shrink-0 rounded-full bg-[var(--n-accent)]" />}
        </button>
      );
    };
    return (
      <div className="flex size-full gap-[13px] text-[13.5px]" style={{ padding: "10px 16px 13px 11px" }} onWheel={outer}>
        <div className={`flex w-[136px] shrink-0 flex-col gap-[2px] soft-16 p-[4px] shadow-[inset_0_var(--line)_0_color-mix(in_srgb,currentColor_14%,transparent)] ${soft}`}>
          {line("home", "Home", "home", false)}
          <div role="tablist" aria-label="Notch pages" aria-orientation="vertical" onKeyDown={keys} ref={strip} data-wheel className="uis-scroll flex min-h-0 flex-1 flex-col gap-[1px] overflow-y-auto">
            {tiles.map((id) => {
              const t = TILES.find((x) => x.id === id)!;
              return line(id, t.label.split(" and ")[0], t.icon, true);
            })}
          </div>
          {line("setup", "Settings", "settings", false)}
        </div>
        {panel}
      </div>
    );
  }
  if (icons === "tiles")
    return tab === "grid" ? (
      <div className="size-full text-[13.5px]" style={{ padding: "13px 14px 14px" }}><Safe name="grid"><GridPage p={p} /></Safe></div>
    ) : (
      <div className="flex size-full flex-col text-[13.5px]" style={{ padding: "7px 16px 13px" }} onWheel={outer}>
        <div className="flex h-[34px] shrink-0 items-center gap-[2px]">
          <button type="button" aria-label="All pages" onClick={() => onTab("grid")} className={`-ml-[4px] flex h-[32px] min-w-0 items-center gap-[8px] rounded-full pl-[8px] pr-[13px] text-[15px] font-semibold tracking-[-.01em] ${softer} ${ring}`}>
            <span className="flex text-[var(--n-accent)]"><Icon name="tiles" size={18} fill={false} /></span>
            <span className="truncate">{name}</span>
          </button>
          <span className="flex-1" />
          {at >= 0 && <RoundButton icon="left" label="Previous page" size={30} iconSize={15} disabled={at === 0} onClick={() => go(at - 1)} />}
          {at >= 0 && <RoundButton icon="right" label="Next page" size={30} iconSize={15} disabled={at === tiles.length - 1} onClick={() => go(at + 1)} />}
          {end("setup")}
        </div>
        {panel}
      </div>
    );
  if (icons === "below")
    return (
      <div className="flex size-full flex-col text-[13.5px]" style={{ padding: "13px 18px 9px" }} onWheel={outer}>
        {panel}
        <div className={`mx-auto flex h-[38px] max-w-full shrink-0 items-center rounded-full px-[5px] shadow-[inset_0_var(--line)_0_color-mix(in_srgb,currentColor_14%,transparent)] ${soft}`}>
          {end("home", `!rounded-full ${tab === "home" ? on : ""}`)}
          <div {...pull.list} {...row} className="uis-scroll-x flex h-full min-w-0 items-center overflow-x-auto">
            {tiles.map((id, i) => one(id, i, `!h-[28px] shrink-0 !rounded-full ${id === tab ? `px-[10px] ${on}` : "w-[25px]"}`, true))}
          </div>
          {end("setup", `!rounded-full ${tab === "setup" ? on : ""}`)}
        </div>
      </div>
    );
  if (icons === "board")
    return (
      <div className="flex size-full flex-col text-[13.5px]" style={{ padding: "10px 24px 18px" }} onWheel={outer}>
        <div className="flex h-[36px] shrink-0 items-center gap-[2px]">
          <button type="button" aria-expanded={board} aria-label="All pages" onClick={() => setBoard(!board)} className={`-ml-[8px] flex h-[34px] min-w-0 items-center gap-[9px] rounded-full pl-[9px] pr-[13px] text-[15px] font-semibold tracking-[-.01em] ${softer} ${ring}`} title="All pages">
            <span className="flex text-[var(--n-accent)]"><Icon name="tiles" size={19} fill={false} /></span>
            <span className="truncate">{board ? "All pages" : name}</span>
          </button>
          <span className="flex-1" />
          <RoundButton icon="left" label="Previous page" size={30} iconSize={15} disabled={at === 0} onClick={() => go(at < 0 ? 0 : at - 1)} />
          <RoundButton icon="right" label="Next page" size={30} iconSize={15} disabled={at === tiles.length - 1} onClick={() => go(at < 0 ? 0 : at + 1)} />
          {end("home")}
          {end("setup")}
        </div>
        {board ? (
          <div {...row} ref={strip} className="uis-scroll mt-[8px] grid min-h-0 flex-1 auto-rows-fr grid-cols-5 gap-[5px] overflow-y-auto" onWheel={undefined}>
            {tiles.map((id) => {
              const t = TILES.find((x) => x.id === id)!;
              return (
                <button key={id} type="button" role="tab" aria-selected={id === tab} onClick={() => (id === tab ? setBoard(false) : onTab(id))} className={`relative flex min-h-[50px] min-w-0 flex-col items-center justify-center gap-[4px] soft-16 px-[4px] text-[11.5px] transition-transform active:scale-[.95] ${ring} ${id === tab ? on : softer}`}>
                  <Icon name={t.icon} size={20} fill={id === tab} />
                  <span className="w-full truncate text-center">{t.label.split(" and ")[0]}</span>
                  {id === "alerts" && count > 0 && <span className="absolute right-[calc(50%-15px)] top-[8px] size-[6px] rounded-full bg-[var(--n-accent)]" />}
                </button>
              );
            })}
          </div>
        ) : (
          panel
        )}
      </div>
    );
  return (
    <div className="flex size-full flex-col text-[13.5px]" style={{ padding: "5px 16px 13px" }} onWheel={outer}>
      <div className="flex h-[36px] shrink-0 items-center">
        {end("home", "mr-[2px]")}
        <div {...pull.list} {...row} className="uis-scroll-x flex h-full min-w-0 flex-1 items-center justify-between overflow-x-auto">
          {tiles.map((id, i) => one(id, i, "min-w-[29px] flex-1"))}
        </div>
        {end("setup", "ml-[2px]")}
      </div>
      {panel}
    </div>
  );
}

export { useShelfDrop };
