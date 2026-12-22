// The open notch: the row of icons, and the page under it. The wheel or two
// fingers sideways over the row (sideways anywhere) go to the next page.
import { Component, useCallback, useEffect, useRef, useState, type ReactNode, type WheelEvent } from "react";
import { ipc, type MediaState, type Notices, type PowerState, type UiTimer } from "../../lib/ipc";
import { TILES, type NotchTile } from "../../lib/notch";
import type { Settings } from "../../lib/settings";
import { Icon } from "../parts/Icon";
import type { Message } from "./Closed";
import { CalendarPage, NotesPage } from "./Days";
import { AlertsPage, ControlsPage, DesktopsPage, TimersPage, ToolsPage } from "./Doing";
import { HomePage } from "./Home";
import { ScreenTimePage, SearchPage, SystemPage, WeatherPage } from "./Info";
import { MusicPage } from "./Music";
import { SetupPage, type SetupTarget } from "./Setup";
import { ClipboardPage, LaunchPage, ShelfPage, useShelfDrop } from "./Things";
import { Chip, Empty, ring, useHost, useStrip } from "./ui";

/** A page of the notch, its Home, or its own settings behind the gear. */
export type NotchTab = NotchTile | "home" | "setup";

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
};

/** A page that fails says so; the notch and its other pages go on. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: Error) {
    void ipc.log(`notch page failed: ${e.name}: ${e.message}`.slice(0, 300));
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Empty icon="refresh" title="This page stopped working" action={<Chip on onClick={() => this.setState({ failed: false })}>Try again</Chip>}>
        The other pages still work.
      </Empty>
    );
  }
}

/** Sideways movement in wheel "pixels" that turns a page, and the rest after
 *  one: a touchpad goes on sending for a while after the fingers left. */
const TURN = 70;
const REST_MS = 260;

export function Pages(p: PagesProps) {
  const { tiles, tab, onTab } = p;
  const { reduce } = useHost();
  const [way, setWay] = useState(0);
  const at = tiles.indexOf(tab as NotchTile);
  const go = useCallback(
    (i: number) => {
      if (i < 0 || i >= tiles.length || i === at) return;
      setWay(Math.sign(i - at));
      onTab(tiles[i]);
    },
    [tiles, at, onTab],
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
  return (
    <div className="flex size-full flex-col text-[13px]" style={{ padding: "5px 16px 13px" }} onWheel={(e) => !strip.current?.contains(e.target as Node) && wheel(e, false)}>
      <div className="flex h-[36px] shrink-0 items-center">
        <button type="button" aria-label="Home" title="Home" aria-pressed={tab === "home"} onClick={() => onTab("home")} className={`relative mr-[2px] flex h-[32px] w-[30px] shrink-0 items-center justify-center rounded-[10px] transition-opacity ${tab === "home" ? "opacity-100" : "opacity-60 hover:opacity-95"} ${ring}`}>
          <Icon name="home" size={18} fill={tab === "home"} />
          {tab === "home" && <span className="absolute bottom-0 size-[3.5px] rounded-full bg-current" />}
        </button>
        <div
          {...pull.list}
          role="tablist"
          aria-label="Notch pages"
          className="uis-scroll-x flex h-full min-w-0 flex-1 items-center justify-between overflow-x-auto"
          onWheel={(e) => wheel(e, true)}
          onKeyDown={(e) => {
            const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (d) {
              e.preventDefault();
              go(at + d);
              strip.current?.querySelectorAll<HTMLElement>('[role="tab"]')[at + d]?.focus();
            }
          }}
        >
          {tiles.map((id, i) => {
            const t = TILES.find((x) => x.id === id)!;
            const active = id === tab;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                aria-label={t.label}
                title={t.label}
                onClick={() => go(i)}
                className={`relative flex h-[32px] min-w-[29px] flex-1 items-center justify-center rounded-[10px] transition-[opacity,transform] duration-150 active:scale-[.9] ${ring} ${active ? "opacity-100" : "opacity-60 hover:opacity-95"}`}
              >
                <Icon name={t.icon} size={19} fill={active} />
                {active && <span className="absolute bottom-0 size-[3.5px] rounded-full bg-current" style={reduce ? undefined : { animation: "uis-notch-pop 200ms ease both" }} />}
                {id === "alerts" && count > 0 && !active && <span className="absolute right-[calc(50%-11px)] top-[5px] size-[6px] rounded-full bg-[var(--n-accent)]" />}
              </button>
            );
          })}
        </div>
        <button type="button" aria-label="Notch settings" title="Notch settings" aria-pressed={tab === "setup"} onClick={() => onTab(tab === "setup" ? (before.current ?? tiles[0]) : "setup")} className={`relative ml-[2px] flex h-[32px] w-[30px] shrink-0 items-center justify-center rounded-[10px] transition-opacity ${tab === "setup" ? "opacity-100" : "opacity-60 hover:opacity-95"} ${ring}`}>
          <Icon name="settings" size={18} fill={tab === "setup"} />
          {tab === "setup" && <span className="absolute bottom-0 size-[3.5px] rounded-full bg-current" />}
        </button>
      </div>
      <div key={tab} role="tabpanel" aria-label={tab === "setup" ? "Notch settings" : tab === "home" ? "Home" : TILES.find((x) => x.id === tab)?.label} className="min-h-0 flex-1 pt-[8px]" style={reduce ? undefined : { ["--way" as string]: way, animation: "uis-notch-page 220ms cubic-bezier(.2,.9,.3,1) both" }}>
        <Safe>
        {tab === "home" && <HomePage n={p.n} media={p.media} onTab={onTab} onSetup={p.onSetup} focus={p.focus} onFocus={p.onFocus} />}
        {tab === "music" && <MusicPage media={p.media} eyes={p.n.face.kind} art={p.n.paint.art} />}
        {tab === "search" && <SearchPage />}
        {tab === "calendar" && <CalendarPage />}
        {tab === "notes" && <NotesPage />}
        {tab === "clipboard" && <ClipboardPage />}
        {tab === "shelf" && <ShelfPage over={p.over} />}
        {tab === "timers" && <TimersPage timers={p.timers} focus={p.focus} onFocus={p.onFocus} />}
        {tab === "weather" && <WeatherPage n={p.n} />}
        {tab === "system" && <SystemPage />}
        {tab === "screentime" && <ScreenTimePage on={p.n.screentime.on} />}
        {tab === "launch" && <LaunchPage />}
        {tab === "tools" && <ToolsPage focus={p.focus} onFocus={p.onFocus} />}
        {tab === "desktops" && <DesktopsPage />}
        {tab === "alerts" && <AlertsPage notices={p.notices} history={p.history} nameOnly={p.n.messages.nameOnly} onClearHistory={p.onClearHistory} onSetup={p.onSetup} />}
        {tab === "setup" && <SetupPage n={p.n} focus={p.focus} onFocus={p.onFocus} target={p.setup} />}
        {tab === "controls" && <ControlsPage power={p.power} />}
        </Safe>
      </div>
    </div>
  );
}

export { useShelfDrop };
