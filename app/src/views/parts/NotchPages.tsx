// What the notch shows (docs/NOTCH_SPEC.md 3.4): the closed clock, the short
// messages, and the open pages. Laid out for 560 x 260; Notch.tsx scales it.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ipc, type MediaState, type Notices, type PowerState, type UiTimer } from "../../lib/ipc";
import { useIcon } from "../../lib/icons";
import { useAudio, useClock, useNet, volumeWaves, wifiBars } from "../../lib/shellHooks";
import { TILES, age, clock, span, type NotchTile } from "../../lib/notch";
import { useDesktops } from "./DesktopStrip";
import { BatteryPill, Bell, Bluetooth, Desktops, Gear, Lock, Moon, NightLight, Pause, Play, Skip, Snip, Sun, Switches, Timer, Volume, Wifi } from "./StatusIcons";

export type Message = {
  id: number;
  at: number;
  kind: "song" | "timer" | "battery" | "notice";
  title: string;
  text: string;
  tab: NotchTile;
  /** An app, for its icon. */
  icon?: string;
  /** The notification it is about. */
  notice?: number;
};

const ring = "outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]";

// ------------------------------------------------------------------ closed

export function ClosedNotch({ k, eyes, awake, playing, reduce, onOpen }: { k: number; eyes: boolean; awake: boolean; playing: boolean; reduce: boolean; onOpen: () => void }) {
  const now = useClock(false);
  return (
    <button type="button" aria-label={`${clock(now)}. Open the notch`} onClick={onOpen} className="flex size-full cursor-default items-center justify-center outline-none" style={{ gap: 9 * k }}>
      {eyes && <Eyes k={k} awake={awake} reduce={reduce} />}
      <span className="font-semibold tabular-nums tracking-[-.01em]" style={{ fontSize: 13.5 * k }}>
        {clock(now)}
      </span>
      {playing && <Bars k={k} />}
    </button>
  );
}

/** Our own little fellow: two eyes that blink now and then, and look up when
 *  the cursor comes. */
function Eyes({ k, awake, reduce }: { k: number; awake: boolean; reduce: boolean }) {
  const [shut, setShut] = useState(false);
  useEffect(() => {
    if (reduce) return;
    let t = 0;
    const blink = () => {
      setShut(true);
      t = window.setTimeout(() => {
        setShut(false);
        t = window.setTimeout(blink, 3500 + Math.random() * 5000);
      }, 130);
    };
    t = window.setTimeout(blink, 2500);
    return () => clearTimeout(t);
  }, [reduce]);
  const eye = {
    width: 6 * k,
    height: 10.5 * k,
    borderRadius: 3 * k,
    background: "currentColor",
    transform: `translateY(${awake ? -1.5 * k : 0}px) scaleY(${shut ? 0.12 : awake ? 1.12 : 1})`,
    transition: "transform 90ms ease",
  };
  return (
    <span aria-hidden className="flex" style={{ gap: 4 * k }}>
      <span style={eye} />
      <span style={eye} />
    </span>
  );
}

function Bars({ k }: { k: number }) {
  return (
    <span aria-hidden className="flex items-end" style={{ gap: 2 * k, height: 11 * k }}>
      {[0.55, 1, 0.7].map((h, i) => (
        <span key={i} className="rounded-full bg-[var(--uis-accent)]" style={{ width: 2.5 * k, height: `${h * 100}%` }} />
      ))}
    </span>
  );
}

export function MessageLine({ m, k, onClick }: { m: Message; k: number; onClick: (m: Message) => void }) {
  return (
    <button type="button" onClick={() => onClick(m)} className="flex size-full cursor-default items-center text-left outline-none" style={{ gap: 12 * k, padding: `0 ${18 * k}px`, fontSize: 13 * k }}>
      <span className="shrink-0">{m.icon ? <AppIcon source={m.icon} size={26 * k} /> : <KindSign kind={m.kind} size={22 * k} />}</span>
      <span className="min-w-0 flex-1 leading-[1.35]">
        <span className="block truncate font-semibold">{m.title}</span>
        <span className="block truncate opacity-75">{m.text}</span>
      </span>
    </button>
  );
}

function KindSign({ kind, size }: { kind: Message["kind"]; size: number }) {
  if (kind === "timer") return <Timer size={size} />;
  if (kind === "notice") return <Bell size={size} />;
  if (kind === "battery") return <Sun size={size} />;
  return <Play size={size} />;
}

function AppIcon({ source, size }: { source: string; size: number }) {
  const url = useIcon(source);
  return url ? <img src={url} alt="" width={size} height={size} className="block" /> : <span className="block rounded-[28%] bg-current opacity-20" style={{ width: size, height: size }} />;
}

// -------------------------------------------------------------------- open

type PageProps = {
  dark: boolean;
  media: MediaState | null;
  timers: UiTimer[];
  notices: Notices;
  history: Message[];
  power: PowerState | null;
  onTab: (t: NotchTile) => void;
  onClearHistory: () => void;
  reduce: boolean;
};

/** Four bars of sound. */
function NowSign({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden>
      <path d="M2.5 6.5v3M6.2 3v10M9.8 5v6M13.5 6.7v2.6" />
    </svg>
  );
}

const TAB_ICONS: Record<NotchTile, ReactNode> = {
  now: <NowSign size={17} />,
  controls: <Switches size={17} />,
  desktops: <Desktops size={17} />,
  timers: <Timer size={17} />,
  alerts: <Bell size={16} />,
};

export function NotchPages(p: PageProps & { tiles: NotchTile[]; tab: NotchTile }) {
  const { tiles, tab } = p;
  const count = p.notices.items.length + p.history.length;
  return (
    <div className="flex size-full flex-col text-[13px]" style={{ padding: "6px 16px 14px" }}>
      <div role="tablist" aria-label="Notch pages" className="flex h-[34px] shrink-0 items-center gap-[4px]">
        {tiles.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === tab}
            aria-label={TILES.find((x) => x.id === t)?.label.split(" (")[0]}
            onClick={() => p.onTab(t)}
            className={`relative flex h-[28px] w-[38px] items-center justify-center rounded-[10px] transition-opacity duration-150 ${ring} ${t === tab ? "opacity-100" : "opacity-55 hover:opacity-90"}`}
          >
            {TAB_ICONS[t]}
            {t === tab && <span className="absolute bottom-[-1px] size-[3.5px] rounded-full bg-current" />}
            {t === "alerts" && count > 0 && <span className="absolute right-[9px] top-[5px] size-[6px] rounded-full bg-[var(--uis-accent)]" />}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" aria-label="Notch settings" onClick={() => void ipc.settingsJump("notch", "Shape")} className={`flex h-[28px] w-[34px] items-center justify-center rounded-[10px] opacity-55 transition-opacity hover:opacity-90 ${ring}`}>
          <Gear size={16} />
        </button>
      </div>
      <div key={tab} role="tabpanel" className="min-h-0 flex-1 pt-[8px]" style={p.reduce ? undefined : { animation: "uis-notch-page 160ms ease both" }}>
        {tab === "now" && <NowPage {...p} />}
        {tab === "controls" && <ControlsPage {...p} />}
        {tab === "desktops" && <DesktopsPage {...p} />}
        {tab === "timers" && <TimersPage {...p} />}
        {tab === "alerts" && <AlertsPage {...p} />}
      </div>
    </div>
  );
}

function Tile({ children, dark, className = "" }: { children: ReactNode; dark: boolean; className?: string }) {
  return (
    <div className={`rounded-[16px] ${className}`} style={{ background: dark ? "rgba(255,255,255,.085)" : "rgba(0,0,0,.055)" }}>
      {children}
    </div>
  );
}

function RoundButton({ children, label, onClick, disabled, size = 34, solid }: { children: ReactNode; label: string; onClick: () => void; disabled?: boolean; size?: number; solid?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex shrink-0 items-center justify-center rounded-full transition-[background,opacity,transform] duration-150 active:scale-[.93] disabled:opacity-30 ${ring} ${solid ? "bg-[var(--uis-accent)] text-white" : "hover:bg-[color-mix(in_srgb,currentColor_14%,transparent)]"}`}
      style={{ width: size, height: size }}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- now

function NowPage({ media, dark, timers, onTab, reduce }: PageProps) {
  const now = useClock(true);
  const next = timers.filter((t) => t.ends > 0).sort((a, b) => a.ends - b.ends)[0];
  const side = (
    <Tile dark={dark} className="flex h-full flex-col justify-between p-[16px]">
      <div>
        <div className="text-[34px] font-semibold leading-none tabular-nums tracking-[-.03em]">{clock(now)}</div>
        <div className="mt-[8px] text-[13px] opacity-80">{now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</div>
      </div>
      {next ? (
        <button type="button" onClick={() => onTab("timers")} className={`flex items-center gap-[8px] self-start rounded-full py-[2px] tabular-nums ${ring}`}>
          <Timer size={15} />
          <span className="font-medium">{span(next.ends - now.getTime())}</span>
          <span className="max-w-[90px] truncate opacity-75">{next.label}</span>
        </button>
      ) : (
        <span className="text-[12px] opacity-65">{media ? "" : "Nothing is playing"}</span>
      )}
    </Tile>
  );
  if (!media)
    return (
      <div className="grid h-full grid-cols-[212px_1fr] gap-[10px]">
        {side}
        <Tile dark={dark} className="p-[14px]">
          <Month now={now} />
        </Tile>
      </div>
    );
  return (
    <div className="grid h-full grid-cols-[1fr_188px] gap-[10px]">
      <Tile dark={dark} className="flex min-w-0 flex-col justify-between p-[14px]">
        <div className="flex min-w-0 items-center gap-[14px]">
          <Art media={media} />
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 text-[15px] font-semibold leading-[1.25]">{media.title}</div>
            {media.artist && <div className="mt-[3px] truncate text-[13px] opacity-75">{media.artist}</div>}
          </div>
        </div>
        <Progress media={media} now={now.getTime()} reduce={reduce} />
        <div className="flex items-center justify-center gap-[14px]">
          <RoundButton label="Previous" disabled={!media.canPrevious} onClick={() => void ipc.mediaDo("previous")}>
            <Skip size={18} back />
          </RoundButton>
          <RoundButton label={media.playing ? "Pause" : "Play"} size={42} solid onClick={() => void ipc.mediaDo("play-pause")}>
            {media.playing ? <Pause size={20} /> : <Play size={20} />}
          </RoundButton>
          <RoundButton label="Next" disabled={!media.canNext} onClick={() => void ipc.mediaDo("next")}>
            <Skip size={18} />
          </RoundButton>
        </div>
      </Tile>
      {side}
    </div>
  );
}

/** This month, today marked (weeks start as this PC's language has them). */
function Month({ now }: { now: Date }) {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } };
  const start = (locale.getWeekInfo?.().firstDay ?? 1) % 7;
  const [y, m] = [now.getFullYear(), now.getMonth()];
  const lead = (new Date(y, m, 1).getDay() - start + 7) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells = [...Array(lead).fill(0), ...Array.from({ length: days }, (_, i) => i + 1)] as number[];
  return (
    <div className="flex h-full flex-col">
      <div className="mb-[6px] text-[13px] font-semibold">{now.toLocaleDateString([], { month: "long", year: "numeric" })}</div>
      <div className="grid flex-1 grid-cols-7 content-between text-center text-[11.5px] tabular-nums">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="opacity-70">
            {new Date(2023, 0, 1 + ((start + i) % 7)).toLocaleDateString([], { weekday: "narrow" })}
          </span>
        ))}
        {cells.map((d, i) => (
          <span key={i} aria-current={d === now.getDate() ? "date" : undefined} className={`mx-auto flex h-[19px] w-[24px] items-center justify-center rounded-full ${d === now.getDate() ? "bg-[var(--uis-accent)] font-semibold text-white" : ""}`}>
            {d || ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The song's picture with the player's small icon in its corner. */
function Art({ media }: { media: MediaState }) {
  return (
    <span className="relative block size-[64px] shrink-0">
      {media.art ? (
        <img src={media.art} alt="" className="block size-full rounded-[12px] object-cover" />
      ) : (
        <span className="flex size-full items-center justify-center rounded-[12px] bg-[color-mix(in_srgb,var(--uis-accent)_38%,transparent)]">
          <Play size={24} />
        </span>
      )}
      {media.app && (
        <span className="absolute -bottom-[5px] -right-[5px]">
          <AppIcon source={media.app} size={22} />
        </span>
      )}
    </span>
  );
}

const WAVE = 22;
function Progress({ media, now, reduce }: { media: MediaState; now: number; reduce: boolean }) {
  const at = media.playing && media.at ? media.position + (now - media.at) : media.position;
  const part = media.duration > 0 ? Math.min(1, Math.max(0, at / media.duration)) : 0;
  const line = useRef<HTMLDivElement>(null);
  if (media.duration <= 0) return <div className="text-center text-[12px] opacity-65">Live</div>;
  const seek = (x: number) => {
    const r = line.current?.getBoundingClientRect();
    if (r && media.canSeek) void ipc.mediaDo("seek", Math.round(Math.min(1, Math.max(0, (x - r.left) / r.width)) * media.duration));
  };
  const wave = `M0 5${Array.from({ length: 24 }, () => `q${WAVE / 4} -4.5 ${WAVE / 2} 0t${WAVE / 2} 0`).join("")}`;
  return (
    <div className="flex items-center gap-[10px] text-[11.5px] tabular-nums">
      <span className="opacity-80">{span(Math.min(at, media.duration))}</span>
      <div
        ref={line}
        role="slider"
        tabIndex={media.canSeek ? 0 : -1}
        aria-label="Position in the song"
        aria-valuemin={0}
        aria-valuemax={Math.round(media.duration / 1000)}
        aria-valuenow={Math.round(at / 1000)}
        className={`relative h-[16px] flex-1 rounded-full ${ring}`}
        onPointerDown={(e) => seek(e.clientX)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") void ipc.mediaDo("seek", Math.max(0, at + (e.key === "ArrowRight" ? 5000 : -5000)));
        }}
      >
        <span className="absolute left-0 right-0 top-[7px] h-[2px] rounded-full bg-current opacity-25" />
        <span className="absolute left-0 top-[3px] h-[10px] overflow-hidden text-[var(--uis-accent)]" style={{ width: `${part * 100}%` }}>
          <svg width={WAVE * 24} height={10} aria-hidden style={media.playing && !reduce ? { animation: `uis-notch-wave 1.6s linear infinite` } : undefined}>
            <path d={media.playing ? wave : `M0 5H${WAVE * 24}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          </svg>
        </span>
        <span className="absolute top-[1px] h-[14px] w-[4px] -translate-x-1/2 rounded-full bg-current" style={{ left: `${part * 100}%` }} />
      </div>
      <span className="opacity-80">{span(media.duration)}</span>
    </div>
  );
}

// ----------------------------------------------------------- controls

/** A thin line with a round knob; drag, wheel or arrow keys. */
function LineSlider({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const track = useRef<HTMLDivElement>(null);
  const v = Math.min(1, Math.max(0, value));
  const at = (x: number) => {
    const r = track.current?.getBoundingClientRect();
    if (r) onChange(Math.min(1, Math.max(0, (x - r.left - 8) / (r.width - 16))));
  };
  return (
    <div
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={`relative h-[22px] min-w-0 flex-1 rounded-full ${ring}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e.clientX);
      }}
      onPointerMove={(e) => e.buttons & 1 && at(e.clientX)}
      onWheel={(e) => onChange(Math.min(1, Math.max(0, v + (e.deltaY < 0 ? 0.02 : -0.02))))}
      onKeyDown={(e) => {
        const d = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key];
        if (d) onChange(Math.min(1, Math.max(0, v + d)));
      }}
    >
      <span className="absolute left-0 right-0 top-[9px] h-[4px] rounded-full bg-current opacity-20" />
      <span className="absolute left-0 top-[9px] h-[4px] rounded-full bg-[var(--uis-accent)]" style={{ width: `calc(8px + (100% - 16px) * ${v})` }} />
      <span className="absolute top-[3px] size-[16px] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,.45)]" style={{ left: `calc((100% - 16px) * ${v})` }} />
    </div>
  );
}

function ControlsPage({ dark, power }: PageProps) {
  const audio = useAudio();
  const net = useNet();
  const [level, setLevel] = useState<number | null>(null);
  const [bright, setBright] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void ipc.brightness().then(setBright).catch(() => {}), []);
  useEffect(() => setLevel(null), [audio]);
  const volume = level ?? audio?.level ?? 0;
  const radio = (kind: "wifi" | "bluetooth", on: boolean) => {
    setError(null);
    void ipc.radioSet(kind, on).catch((e) => setError(String(e)));
  };
  return (
    <div className="grid h-full grid-cols-[1fr_1fr] gap-[10px]">
      <Tile dark={dark} className="flex flex-col justify-between p-[14px]">
        <div>
          <div className="mb-[2px] flex justify-between text-[12px]">
            <span className="truncate opacity-80">{audio?.available ? audio.device : "No sound device"}</span>
            <span className="tabular-nums">{Math.round(volume * 100)} %</span>
          </div>
          <div className="flex items-center gap-[8px]">
            <RoundButton label={audio?.muted ? "Unmute" : "Mute"} size={28} disabled={!audio?.available} onClick={() => void ipc.audioSet(undefined, !audio?.muted)}>
              <Volume size={18} level={audio ? volumeWaves(audio) : 0} muted={audio?.muted} />
            </RoundButton>
            <LineSlider
              label="Volume"
              value={volume}
              onChange={(v) => {
                setLevel(v);
                void ipc.audioSet(v, v > 0 && audio?.muted ? false : undefined);
              }}
            />
          </div>
        </div>
        <div>
          <div className="mb-[2px] flex justify-between text-[12px]">
            <span className="opacity-80">Brightness</span>
            <span className="tabular-nums">{bright === null ? "Not adjustable here" : `${bright} %`}</span>
          </div>
          <div className={`flex items-center gap-[8px] ${bright === null ? "pointer-events-none opacity-35" : ""}`}>
            <span className="flex size-[28px] items-center justify-center">
              <Sun size={18} />
            </span>
            <LineSlider
              label="Brightness"
              value={(bright ?? 0) / 100}
              onChange={(v) => {
                const p = Math.round(v * 100);
                setBright(p);
                void ipc.brightnessSet(p).catch(() => {});
              }}
            />
          </div>
        </div>
        <div className="flex h-[22px] items-center gap-[8px] text-[12.5px]">
          {power?.hasBattery && power.percent !== null ? (
            <>
              <BatteryPill percent={power.percent} charging={power.charging} saver={power.saver} height={13} />
              <span className="truncate opacity-80">{power.charging ? "Charging" : power.secondsLeft ? `${Math.floor(power.secondsLeft / 3600)} h ${Math.round((power.secondsLeft % 3600) / 60)} min left` : power.pluggedIn ? "Plugged in" : "On battery"}</span>
            </>
          ) : (
            <span className="truncate opacity-70">{error ?? "On mains power"}</span>
          )}
        </div>
      </Tile>
      <div className="grid grid-cols-2 grid-rows-3 gap-[8px]">
        <SwitchTile dark={dark} label="Wi-Fi" on={!!net?.wifiOn} disabled={!net?.wifiPresent || net.wifiOn === null} icon={<Wifi size={17} level={net ? wifiBars(net.signal) : 0} off={!net?.wifiOn} />} onClick={() => radio("wifi", !net?.wifiOn)} />
        <SwitchTile dark={dark} label="Bluetooth" on={!!net?.bluetoothOn} disabled={!net?.bluetoothPresent || net.bluetoothOn === null} icon={<Bluetooth size={16} off={!net?.bluetoothOn} />} onClick={() => radio("bluetooth", !net?.bluetoothOn)} />
        <OpenTile dark={dark} label="Do Not Disturb" icon={<Moon size={16} />} onClick={() => void ipc.openSettingsPage("ms-settings:notifications")} />
        <OpenTile dark={dark} label="Night light" icon={<NightLight size={17} />} onClick={() => void ipc.openSettingsPage("ms-settings:nightlight")} />
        <OpenTile dark={dark} label="Screenshot" icon={<Snip size={17} />} onClick={() => void ipc.action("snip")} />
        <OpenTile dark={dark} label="Lock" icon={<Lock size={16} />} onClick={() => void ipc.action("lock")} />
      </div>
    </div>
  );
}

/** A real switch: on fills the tile with the accent and moves its knob. */
function SwitchTile({ label, icon, on, disabled, onClick, dark }: { label: string; icon: ReactNode; on: boolean; disabled?: boolean; onClick: () => void; dark: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-w-0 flex-col justify-between rounded-[14px] p-[9px] text-left transition-[background] duration-200 disabled:opacity-40 ${ring} ${on ? "text-white" : ""}`}
      style={{ background: on ? "color-mix(in srgb, var(--uis-accent) 88%, #000)" : dark ? "rgba(255,255,255,.085)" : "rgba(0,0,0,.055)" }}
    >
      <span className="flex w-full items-center justify-between">
        {icon}
        <span className="relative h-[14px] w-[24px] rounded-full transition-[background] duration-200" style={{ background: on ? "rgba(255,255,255,.95)" : "color-mix(in srgb, currentColor 30%, transparent)" }}>
          <span className="absolute top-[2px] size-[10px] rounded-full transition-[left,background] duration-200" style={{ left: on ? 12 : 2, background: on ? "var(--uis-accent)" : "#fff" }} />
        </span>
      </span>
      <span className="truncate text-[12px] font-medium">{label}</span>
    </button>
  );
}

function OpenTile({ label, icon, onClick, dark }: { label: string; icon: ReactNode; onClick: () => void; dark: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-w-0 flex-col justify-between rounded-[14px] p-[9px] text-left transition-[filter] duration-150 hover:brightness-125 active:scale-[.98] ${ring}`}
      style={{ background: dark ? "rgba(255,255,255,.085)" : "rgba(0,0,0,.055)" }}
    >
      {icon}
      <span className="truncate text-[12px] font-medium">{label}</span>
    </button>
  );
}

// ----------------------------------------------------------- desktops

function DesktopsPage({ dark }: PageProps) {
  const d = useDesktops();
  const [walls, setWalls] = useState<{ image: string | null; color: string | null }[]>([]);
  useEffect(() => void ipc.desktopsWalls(Math.ceil(170 * devicePixelRatio)).then(setWalls).catch(() => {}), [d]);
  if (!d) return null;
  return (
    <div className="uis-scroll-x flex h-full items-center gap-[12px] overflow-x-auto px-[2px]">
      {d.desktops.map((x, i) => (
        <button key={x.id || i} type="button" aria-label={`Go to ${x.name}`} aria-current={d.current === i} onClick={() => void ipc.desktopSwitch(i)} className={`group w-[158px] shrink-0 rounded-[14px] text-center ${ring}`}>
          <span
            className="block h-[96px] w-full rounded-[12px] bg-cover bg-center transition-transform duration-200 group-hover:scale-[1.02]"
            style={{
              backgroundImage: walls[i]?.image ? `url("${walls[i].image}")` : undefined,
              backgroundColor: walls[i]?.color ?? (dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.1)"),
              boxShadow: d.current === i ? "0 0 0 2px var(--uis-accent)" : "0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)",
            }}
          />
          <span className={`mt-[9px] block truncate text-[12.5px] ${d.current === i ? "font-semibold" : "opacity-80"}`}>{x.name}</span>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------- timers

const PRESETS = [1, 5, 10, 15, 25, 60];

function TimersPage({ timers, dark }: PageProps) {
  const now = useClock(true).getTime();
  const [minutes, setMinutes] = useState(5);
  const [error, setError] = useState<string | null>(null);
  const start = (m: number) => {
    setError(null);
    void ipc.timerAdd(m * 60_000, m === 60 ? "1 hour" : `${m} min`).catch((e) => setError(String(e)));
  };
  return (
    <div className="grid h-full grid-cols-[206px_1fr] gap-[10px]">
      <Tile dark={dark} className="flex flex-col justify-between p-[12px]">
        <div className="grid grid-cols-3 gap-[6px]">
          {PRESETS.map((m) => (
            <button key={m} type="button" onClick={() => start(m)} className={`rounded-[10px] bg-[color-mix(in_srgb,currentColor_10%,transparent)] py-[8px] text-[13px] font-medium tabular-nums transition-colors hover:bg-[color-mix(in_srgb,currentColor_18%,transparent)] ${ring}`}>
              {m === 60 ? "1 h" : `${m} min`}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <RoundButton label="Less" size={30} onClick={() => setMinutes((v) => Math.max(1, v - (v > 10 ? 5 : 1)))}>
            <span className="text-[18px] leading-none">−</span>
          </RoundButton>
          <span className="text-[14px] font-semibold tabular-nums">{minutes} min</span>
          <RoundButton label="More" size={30} onClick={() => setMinutes((v) => Math.min(600, v + (v >= 10 ? 5 : 1)))}>
            <span className="text-[18px] leading-none">+</span>
          </RoundButton>
        </div>
        <button type="button" onClick={() => start(minutes)} className={`rounded-full bg-[var(--uis-accent)] py-[6px] text-[13px] font-semibold text-white ${ring}`}>
          Start
        </button>
      </Tile>
      <Tile dark={dark} className="min-h-0 p-[6px]">
        <div className="uis-scroll h-full overflow-y-auto">
          {error && <p className="px-[10px] py-[8px] text-[12px]">{error}</p>}
          {!timers.length && !error && <p className="flex h-full items-center justify-center text-[12.5px] opacity-70">No timer is running</p>}
          {timers.map((t) => {
            const left = t.ends ? t.ends - now : t.left;
            const part = Math.min(1, Math.max(0, left / t.total));
            return (
              <div key={t.id} className="flex items-center gap-[12px] px-[8px] py-[7px]">
                <svg width={34} height={34} viewBox="0 0 34 34" aria-hidden className="shrink-0 -rotate-90">
                  <circle cx={17} cy={17} r={14} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={3.5} />
                  <circle cx={17} cy={17} r={14} fill="none" stroke="var(--uis-accent)" strokeWidth={3.5} strokeLinecap="round" strokeDasharray={`${part * 88} 88`} />
                </svg>
                <div className="min-w-0 flex-1">
                  <div className="text-[16px] font-semibold leading-tight tabular-nums">{span(left)}</div>
                  <div className="truncate text-[12px] opacity-75">{t.label}</div>
                </div>
                <RoundButton label={t.ends ? "Pause" : "Go on"} size={30} onClick={() => void ipc.timerDo(t.id, t.ends ? "pause" : "resume")}>
                  {t.ends ? <Pause size={15} /> : <Play size={15} />}
                </RoundButton>
                <RoundButton label="Cancel the timer" size={30} onClick={() => void ipc.timerDo(t.id, "cancel")}>
                  <Cross />
                </RoundButton>
              </div>
            );
          })}
        </div>
      </Tile>
    </div>
  );
}

const Cross = () => (
  <svg width={12} height={12} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
    <path d="M2 2l8 8M10 2l-8 8" />
  </svg>
);

// ------------------------------------------------------------- alerts

function AlertsPage({ notices, history, dark, onClearHistory }: PageProps) {
  const now = useClock(false).getTime();
  const count = notices.items.length + history.length;
  const ask = notices.access !== "allowed";
  return (
    <div className="flex h-full flex-col gap-[6px]">
      <div className="flex h-[24px] shrink-0 items-center justify-between px-[4px]">
        <span className="font-semibold">{count ? `${count} ${count === 1 ? "alert" : "alerts"}` : "No alerts"}</span>
        {count > 0 && (
          <button
            type="button"
            onClick={() => {
              onClearHistory();
              void ipc.noticeHide(notices.items.map((i) => i.id));
            }}
            className={`rounded-full px-[10px] py-[3px] text-[12px] font-medium hover:bg-[color-mix(in_srgb,currentColor_12%,transparent)] ${ring}`}
          >
            Clear this list
          </button>
        )}
      </div>
      <Tile dark={dark} className="min-h-0 flex-1 p-[6px]">
        <div className="uis-scroll h-full overflow-y-auto">
          {history.map((m) => (
            <div key={m.id} className="flex items-center gap-[12px] px-[8px] py-[6px]">
              <span className="flex w-[26px] justify-center">
                <KindSign kind={m.kind} size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{m.title}</span>
                <span className="block truncate text-[12px] opacity-75">{m.text}</span>
              </span>
              <span className="text-[11.5px] tabular-nums opacity-70">{age(m.at, now)}</span>
            </div>
          ))}
          {notices.items.map((i) => (
            <div key={i.id} className="group flex items-center gap-[4px] rounded-[10px] hover:bg-[color-mix(in_srgb,currentColor_8%,transparent)]">
              <button type="button" aria-label={`Open ${i.app}`} onClick={() => void ipc.noticeOpen(i.id).catch(() => {})} className={`flex min-w-0 flex-1 items-center gap-[12px] rounded-[10px] px-[8px] py-[6px] text-left ${ring}`}>
                <AppIcon source={i.aumid} size={26} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{i.title || i.app}</span>
                  <span className="block truncate text-[12px] opacity-75">{i.body.replace(/\n/g, "  ") || i.app}</span>
                </span>
                <span className="text-[11.5px] tabular-nums opacity-70">{age(i.at, now)}</span>
              </button>
              <RoundButton label="Take off this list" size={26} onClick={() => void ipc.noticeHide([i.id])}>
                <Cross />
              </RoundButton>
            </div>
          ))}
          {ask && (
            <div className="flex items-center justify-between gap-[12px] px-[10px] py-[8px] text-[12.5px]">
              <span className="opacity-80">{notices.access === "off" ? "Notifications of your apps can show here too, if you allow it." : notices.access === "denied" ? "Windows does not allow reading notifications. Its privacy settings can change that." : "This Windows does not let apps read notifications."}</span>
              {notices.access === "off" && (
                <button type="button" onClick={() => void ipc.settingsJump("notch", "Notifications of your apps")} className={`shrink-0 rounded-full bg-[var(--uis-accent)] px-[12px] py-[5px] font-medium text-white ${ring}`}>
                  Settings
                </button>
              )}
              {notices.access === "denied" && (
                <button type="button" onClick={() => void ipc.openSettingsPage("ms-settings:privacy-notifications")} className={`shrink-0 rounded-full bg-[var(--uis-accent)] px-[12px] py-[5px] font-medium text-white ${ring}`}>
                  Open
                </button>
              )}
            </div>
          )}
        </div>
      </Tile>
    </div>
  );
}
