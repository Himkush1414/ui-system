// Pages that do things: timers and focus, tools, desktops, notifications and
// the controls. Every switch is real or opens the Windows page that has it.
import { Around, useWireless } from "../parts/Rings";
import { useEffect, useMemo, useState } from "react";
import { ipc, type Notices, type PowerState, type UiTimer } from "../../lib/ipc";
import { age, span } from "../../lib/notch";
import { useAudio, useBrightness, useClock, useHeld, useNet, volumeWaves, wifiBars } from "../../lib/shellHooks";
import { useDesktops } from "../parts/DesktopStrip";
import { Icon, type IconName } from "../parts/Icon";
import { BatteryPill, Wifi } from "../parts/StatusIcons";
import { AppIcon, Chip, LineSlider, RoundButton, Solid, Tile, ring, soft, softer, useHost, useStrip } from "./ui";
import { PowerMenu } from "./Power";
import { Sign, type Message } from "./Closed";

// ------------------------------------------------------------------ timers

const PRESETS = [1, 5, 10, 15, 25, 60];

export function TimersPage({ timers, focus, onFocus }: { timers: UiTimer[]; focus: boolean; onFocus: (on: boolean) => void }) {
  const now = useClock(true).getTime();
  const [minutes, setMinutes] = useState(20);
  const [error, setError] = useState<string | null>(null);
  const start = (m: number, label = m === 60 ? "1 hour" : `${m} min`) => {
    setError(null);
    void ipc.timerAdd(m * 60_000, label).catch((e) => setError(String(e)));
  };
  return (
    <div className="grid h-full grid-cols-[212px_minmax(0,1fr)] gap-[12px]">
      <div className="flex min-h-0 flex-col justify-between gap-[7px]">
        <div className="grid grid-cols-3 gap-[6px]">
          {PRESETS.map((m) => (
            <button key={m} type="button" onClick={() => start(m)} className={`h-[36px] soft-10 text-[12.5px] font-medium tabular-nums ${soft} ${softer} ${ring}`}>
              {m === 60 ? "1 h" : `${m} min`}
            </button>
          ))}
        </div>
        <div className={`flex h-[38px] items-center soft-13 px-[4px] ${soft}`}>
          <RoundButton icon="minus" label="Less" size={28} onClick={() => setMinutes((v) => Math.max(1, v - (v > 10 ? 5 : 1)))} />
          <span className="flex-1 text-center text-[13.5px] font-semibold tabular-nums">{minutes} min</span>
          <RoundButton icon="plus" label="More" size={28} onClick={() => setMinutes((v) => Math.min(600, v + (v >= 10 ? 5 : 1)))} />
          <RoundButton icon="play" label={`Start ${minutes} minutes`} size={28} iconSize={14} solid onClick={() => start(minutes)} />
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={focus}
          onClick={() => {
            if (!focus) start(25, "Focus");
            onFocus(!focus);
          }}
          className={`flex h-[44px] items-center gap-[10px] soft-13 px-[12px] text-left ${ring} ${focus ? "bg-[var(--uis-accent-fill)] text-white" : `${soft} ${softer}`}`}
        >
          <Icon name="focus" size={19} />
          <span className="min-w-0 leading-[1.25]">
            <span className="block text-[12.5px] font-semibold">{focus ? "Focus is on" : "Focus"}</span>
            <span className="block truncate text-[11.5px] opacity-85">{focus ? "Only timers and reminders speak" : "25 min, no messages here"}</span>
          </span>
        </button>
      </div>
      <Tile className="min-h-0 p-[6px]">
        <div className="uis-scroll h-full overflow-y-auto">
          {error && <p className="px-[10px] py-[8px] text-[12.5px]">{error}</p>}
          {!timers.length && !error && <p className="flex h-full items-center justify-center text-[12.5px] opacity-70">No timer is running</p>}
          {timers.map((t) => {
            const left = t.ends ? t.ends - now : t.left;
            const part = Math.min(1, Math.max(0, left / t.total));
            return (
              <div key={t.id} className="flex items-center gap-[12px] px-[8px] py-[6px]">
                <svg width={34} height={34} viewBox="0 0 34 34" aria-hidden className="shrink-0 -rotate-90">
                  <circle cx={17} cy={17} r={14} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={3.5} />
                  <circle cx={17} cy={17} r={14} fill="none" stroke="var(--n-accent)" strokeWidth={3.5} strokeLinecap="round" strokeDasharray={`${part * 88} 88`} style={{ transition: "stroke-dasharray 1s linear" }} />
                </svg>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold leading-tight tabular-nums">{span(left)}</div>
                  <div className="truncate text-[12.5px] opacity-75">{t.label}</div>
                </div>
                <RoundButton icon={t.ends ? "pause" : "play"} label={t.ends ? "Pause" : "Go on"} size={28} iconSize={15} onClick={() => void ipc.timerDo(t.id, t.ends ? "pause" : "resume")} />
                <RoundButton icon="close" label="Cancel the timer" size={28} iconSize={14} onClick={() => void ipc.timerDo(t.id, "cancel")} />
              </div>
            );
          })}
        </div>
      </Tile>
    </div>
  );
}

// ------------------------------------------------------------------- tools

/** `away`: Windows has no public switch for it, so its own page opens. */
function Big({ icon, label, title, on, onClick, disabled, away }: { icon: IconName; label: string; title?: string; on?: boolean; onClick: () => void; disabled?: boolean; away?: boolean }) {
  return (
    <button
      type="button"
      role={on === undefined ? undefined : "switch"}
      aria-checked={on}
      aria-label={away ? `${title ?? label}, opens Windows' settings` : (title ?? label)}
      title={away ? `${title ?? label}: opens Windows' settings` : title}
      disabled={disabled}
      onClick={onClick}
      className={`relative flex min-h-0 min-w-0 flex-col justify-between soft-13 p-[10px] text-left transition-[background,transform] duration-150 active:scale-[.97] disabled:opacity-40 ${ring} ${on ? "bg-[var(--uis-accent-fill)] text-white" : `${soft} ${softer}`}`}
    >
      <Icon name={icon} size={20} fill={on} />
      {away && (
        <span className="absolute right-[9px] top-[9px] opacity-50">
          <Icon name="external" size={12} />
        </span>
      )}
      <span className="w-full truncate text-[12.5px] font-medium leading-[1.25]">{label}</span>
    </button>
  );
}

export function ToolsPage({ focus, onFocus }: { focus: boolean; onFocus: (on: boolean) => void }) {
  const { close } = useHost();
  const [muted, setMuted] = useState<boolean | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void ipc.mic().then(setMuted).catch(() => setMuted(null)), []);
  // The keys go to the window behind once the notch is out of the way.
  const act = (name: string) => {
    close();
    void ipc.action(name).catch(() => {});
  };
  return (
    <div className="grid h-full grid-cols-4 grid-rows-3 gap-[8px]">
      <Big icon="screenshot" label="Screenshot" title="Screenshot of an area, a window or the screen" onClick={() => act("snip")} />
      <Big icon="record" label="Record screen" onClick={() => act("screen-record")} />
      <Big
        icon={muted ? "mic-off" : "mic"}
        label={error ? "Not possible" : muted === null ? "No microphone" : muted ? "Mic is muted" : "Mute mic"}
        title={error ?? (muted ? "The microphone is muted for every app" : "Mute the microphone for every app")}
        on={!!muted}
        disabled={muted === null || muted === undefined}
        onClick={() =>
          void ipc
            .micMute(!muted)
            .then(setMuted)
            .catch((e) => setError(String(e)))
        }
      />
      <Big icon="focus" label={focus ? "Focus is on" : "Focus"} on={focus} onClick={() => onFocus(!focus)} />
      <Big icon="calculator" label="Calculator" onClick={() => void ipc.launch("calculator:").then(close).catch(() => {})} />
      <Big icon="smile" label="Emoji" onClick={() => act("emoji")} />
      <Big icon="captions" label="Live captions" onClick={() => act("live-captions")} />
      <Big icon="search" label="Magnifier" onClick={() => act("magnifier")} />
      <Big icon="moon" label="Do Not Disturb" away onClick={() => void ipc.openSettingsPage("ms-settings:notifications").then(close)} />
      <Big icon="nightlight" label="Night light" away onClick={() => void ipc.openSettingsPage("ms-settings:nightlight").then(close)} />
      <Big icon="system" label="Task Manager" onClick={() => act("task-manager")} />
      <Big icon="lock" label="Lock this PC" onClick={() => act("lock")} />
    </div>
  );
}

// ---------------------------------------------------------------- desktops

export function DesktopsPage() {
  const d = useDesktops();
  const strip = useStrip();
  const [walls, setWalls] = useState<{ image: string | null; color: string | null }[]>([]);
  useEffect(() => void ipc.desktopsWalls(Math.ceil(180 * devicePixelRatio)).then(setWalls).catch(() => {}), [d]);
  if (!d) return null;
  return (
    <div {...strip.list} className="uis-scroll-x flex h-full items-center gap-[14px] overflow-x-auto px-[2px]">
      {d.desktops.map((x, i) => (
        <button key={x.id || i} type="button" aria-label={`Go to ${x.name}`} aria-current={d.current === i} onClick={() => void ipc.desktopSwitch(i)} className={`group w-[164px] shrink-0 soft-13 text-center ${ring} ${i === 0 ? "ml-auto" : ""} ${i === d.desktops.length - 1 ? "mr-auto" : ""}`}>
          <span
            className="block aspect-[16/10] w-full soft-13 bg-cover bg-center transition-transform duration-200 group-hover:scale-[1.02]"
            style={{
              backgroundImage: walls[i]?.image ? `url("${walls[i].image}")` : undefined,
              backgroundColor: walls[i]?.color ?? "color-mix(in srgb, currentColor 12%, transparent)",
              boxShadow: d.current === i ? "0 0 0 2px var(--n-accent)" : "0 0 0 var(--line) color-mix(in srgb, currentColor 18%, transparent)",
            }}
          />
          <span className={`mt-[9px] block truncate text-[12.5px] ${d.current === i ? "font-semibold" : "opacity-80"}`}>{x.name}</span>
        </button>
      ))}
    </div>
  );
}

// ----------------------------------------------------------- notifications

export function AlertsPage({ notices, history, nameOnly, onClearHistory, onSetup }: { notices: Notices; history: Message[]; nameOnly: boolean; onClearHistory: () => void; onSetup: (section: string, label?: string) => void }) {
  const now = useClock(false).getTime();
  const { close } = useHost();
  const count = notices.items.length + history.length;
  const apps = useMemo(() => {
    const m = new Map<string, Notices["items"]>();
    for (const i of notices.items) m.set(i.aumid, [...(m.get(i.aumid) ?? []), i]);
    return [...m.values()].sort((a, b) => b[0].at - a[0].at);
  }, [notices.items]);
  const ask = notices.access !== "allowed";
  return (
    <div className="flex h-full flex-col gap-[6px]">
      <div className="flex h-[24px] shrink-0 items-center justify-between pl-[4px]">
        <span className="font-semibold">{count ? `${count} ${count === 1 ? "notification" : "notifications"}` : "No notifications"}</span>
        {count > 0 && (
          <Chip
            onClick={() => {
              onClearHistory();
              void ipc.noticeHide(notices.items.map((i) => i.id));
            }}
          >
            Clear this list
          </Chip>
        )}
      </div>
      <div className="uis-scroll min-h-0 flex-1 space-y-[7px] overflow-y-auto">
        {history.length > 0 && (
          <Tile className="py-[4px]">
            {history.map((m) => (
              <div key={m.id} className="flex items-center gap-[12px] px-[12px] py-[5px]">
                <span className="flex w-[24px] justify-center">
                  <Sign m={m} size={18} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[12.5px]">
                  <span className="font-medium">{m.title}</span>
                  <span className="pl-[8px] opacity-75">{m.text}</span>
                </span>
                <span className="text-[11.5px] tabular-nums opacity-70">{age(m.at, now)}</span>
              </div>
            ))}
          </Tile>
        )}
        {apps.map((items) => (
          <Tile key={items[0].aumid} className="pb-[4px]">
            <div className="flex h-[30px] items-center gap-[8px] pl-[12px] pr-[5px]">
              <AppIcon source={items[0].aumid} size={18} />
              <span className="flex-1 truncate text-[12.5px] font-semibold">{items[0].app}</span>
              <RoundButton icon="alerts-off" label={`Windows' settings for notifications`} size={24} iconSize={14} onClick={() => void ipc.openSettingsPage("ms-settings:notifications")} />
              <RoundButton icon="close" label={`Take ${items[0].app} off this list`} size={24} iconSize={12} onClick={() => void ipc.noticeHide(items.map((i) => i.id))} />
            </div>
            {items.slice(0, 6).map((i) => (
              <button key={i.id} type="button" aria-label={`Open ${i.app}`} onClick={() => void ipc.noticeOpen(i.id).then(close).catch(() => {})} className={`flex w-full items-center gap-[10px] soft-10 px-[12px] py-[4px] text-left ${ring} ${softer}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium">{nameOnly ? "Notification" : i.title || i.app}</span>
                  {!nameOnly && i.body && <span className="block truncate text-[12.5px] opacity-75">{i.body.replace(/\n/g, "  ")}</span>}
                </span>
                <span className="text-[11.5px] tabular-nums opacity-70">{age(i.at, now)}</span>
              </button>
            ))}
          </Tile>
        ))}
        {ask && (
          <div className="flex items-center justify-between gap-[12px] soft-13 px-[12px] py-[9px] text-[12.5px]">
            <span className="opacity-80">{notices.access === "off" ? "Notifications of your apps can show here too, if you allow it." : notices.access === "denied" ? "Windows does not allow reading notifications. Its privacy settings can change that." : "This Windows does not let apps read notifications. Our own messages still show."}</span>
            {notices.access === "off" && <Solid onClick={() => onSetup("messages", "Notifications of your apps")}>Settings</Solid>}
            {notices.access === "denied" && <Solid onClick={() => void ipc.openSettingsPage("ms-settings:privacy-notifications")}>Open</Solid>}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- controls

function remaining(seconds: number): string {
  const [h, m] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60)];
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(" ");
}

export function ControlsPage({ power }: { power: PowerState | null }) {
  const devices = useWireless(!!useHost().wireless);
  const audio = useAudio();
  const net = useNet();
  const bright = useBrightness();
  const percent = bright.state?.percent ?? null;
  const [error, setError] = useState<string | null>(null);
  const { close } = useHost();
  const [volume, setVolume] = useHeld(audio?.level ?? 0, (v) => void ipc.audioSet(v));
  const waves = audio ? volumeWaves(audio) : 0;
  const radio = (kind: "wifi" | "bluetooth", on: boolean) => {
    setError(null);
    void ipc.radioSet(kind, on).catch((e) => setError(String(e)));
  };
  const page = (p: string) => void ipc.openSettingsPage(p).then(close);
  const [menu, setMenu] = useState(false);
  return (
    <div className="grid h-full grid-cols-2 gap-[12px]">
      <Tile className="flex flex-col justify-between p-[13px]">
        <div>
          <div className="mb-[2px] flex justify-between gap-[8px] text-[12.5px]">
            <span className="truncate opacity-80">{audio?.available ? audio.device : "No sound device"}</span>
            <span className="shrink-0 tabular-nums">{Math.round(volume * 100)} %</span>
          </div>
          <div className="flex items-center gap-[7px]">
            <RoundButton icon={audio?.muted ? "mute" : waves === 0 ? "volume0" : waves === 1 ? "volume1" : "volume"} label={audio?.muted ? "Unmute" : "Mute"} size={28} iconSize={18} disabled={!audio?.available} onClick={() => void ipc.audioSet(undefined, !audio?.muted)} />
            <LineSlider
              label="Volume"
              value={volume}
              onChange={setVolume}
            />
          </div>
        </div>
        <div>
          <div className="mb-[2px] flex justify-between text-[12.5px]">
            <span className="opacity-80">Brightness</span>
            <span className="tabular-nums">{bright.state === undefined ? "" : percent === null ? "This display does not allow it" : bright.state?.refused ? "The display did not keep it" : `${Math.round(bright.value * 100)} %`}</span>
          </div>
          <div className={`flex items-center gap-[7px] ${percent === null ? "opacity-35" : ""}`} inert={percent === null}>
            <span className="flex size-[28px] items-center justify-center">
              <Icon name="brightness" size={18} />
            </span>
            <LineSlider
              label="Brightness"
              value={bright.value}
              onChange={bright.set}
              wheel={false}
            />
          </div>
        </div>
        <div className="flex h-[28px] items-center gap-[8px] text-[12.5px]">
          {power?.hasBattery && power.percent !== null ? (
            <>
              <BatteryPill percent={power.percent} charging={power.charging} saver={power.saver} height={13} />
              <span className="truncate opacity-80">{error ?? (power.charging ? "Charging" : power.secondsLeft ? `${remaining(power.secondsLeft)} left` : power.pluggedIn ? "Plugged in" : "On battery")}</span>
            </>
          ) : (
            (error || !devices?.length) && <span className="truncate opacity-70">{error ?? "On mains power"}</span>
          )}
          <Around size={22} />
          <span className="flex-1" />
          <button type="button" aria-expanded={menu} onClick={() => setMenu(!menu)} title="Shut down, restart, sleep, lock, sign out" className={`flex h-[28px] shrink-0 items-center gap-[6px] rounded-full px-[11px] text-[12.5px] font-medium transition-[background,transform] duration-150 active:scale-[.95] ${ring} ${menu ? "bg-[color-mix(in_srgb,currentColor_24%,transparent)]" : `${soft} ${softer}`}`}>
            <Icon name="power" size={15} /> Power
          </button>
        </div>
      </Tile>
      {menu ? (
        <PowerMenu onBack={() => setMenu(false)} />
      ) : (
      <div className="grid grid-cols-3 grid-rows-[1.15fr_1fr_1fr] gap-[8px]">
        <Radio label="Wi-Fi" note={net?.wifiConnected ? (net.ssid ?? "Connected") : net?.wifiOn ? "Not connected" : "Off"} on={!!net?.wifiOn} disabled={!net?.wifiPresent || net.wifiOn === null} icon={net?.wifiOn ? <Wifi size={18} level={net ? wifiBars(net.signal) : 0} /> : <Icon name="wifi-off" size={19} />} onClick={() => radio("wifi", !net?.wifiOn)} onMore={() => page("ms-settings:network-wifi")} />
        <Big icon="screenshot" label="Capture" title="Screenshot" onClick={() => { close(); void ipc.action("snip"); }} />
        <Radio label="Bluetooth" note={net?.bluetoothOn ? "On" : "Off"} on={!!net?.bluetoothOn} disabled={!net?.bluetoothPresent || net.bluetoothOn === null} icon={<Icon name={net?.bluetoothOn ? "bluetooth" : "bluetooth-off"} size={19} />} onClick={() => radio("bluetooth", !net?.bluetoothOn)} onMore={() => page("ms-settings:bluetooth")} />
        <Big icon="lock" label="Lock" onClick={() => void ipc.action("lock")} />
        <Small icon="airplane" label="Airplane mode" onClick={() => page("ms-settings:network-airplanemode")} />
        <Small icon="bolt" label="Energy saver" onClick={() => page("ms-settings:batterysaver")} />
        <Small icon="accessibility" label="Accessibility" onClick={() => page("ms-settings:easeofaccess")} />
      </div>
      )}
    </div>
  );
}

/** A page of Windows' settings: there is no public way to switch it from here. */
function Small({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={`${label}, opens Windows' settings`} title={`${label}: opens Windows' settings`} onClick={onClick} className={`flex min-h-0 min-w-0 flex-col items-center justify-center gap-[3px] soft-13 px-[3px] ${ring} ${soft} ${softer}`}>
      <Icon name={icon} size={18} />
      <span className="w-full truncate text-center text-[10.5px]">{label}</span>
    </button>
  );
}

/** A real switch, with a small door to its list of networks or devices. */
function Radio({ label, note, icon, on, disabled, onClick, onMore }: { label: string; note: string; icon: React.ReactNode; on: boolean; disabled?: boolean; onClick: () => void; onMore: () => void }) {
  return (
    <span className={`col-span-2 flex min-w-0 overflow-hidden soft-13 transition-colors duration-200 ${on ? "bg-[var(--uis-accent-fill)] text-white" : soft} ${disabled ? "opacity-40" : ""}`}>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick} className={`flex min-w-0 flex-1 items-center gap-[9px] soft-13 pl-[11px] text-left ${ring}`}>
        {icon}
        <span className="min-w-0 leading-[1.25]">
          <span className="block truncate text-[12.5px] font-medium">{label}</span>
          <span className={`block truncate text-[11.5px] ${on ? "" : "opacity-85"}`}>{note}</span>
        </span>
      </button>
      <button type="button" aria-label={`${label} settings`} onClick={onMore} className={`flex w-[26px] items-center justify-center border-l border-[color-mix(in_srgb,currentColor_18%,transparent)] ${ring}`}>
        <Icon name="right" size={13} fill />
      </button>
    </span>
  );
}
