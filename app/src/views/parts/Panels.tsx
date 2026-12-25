// Popup panels: network, Bluetooth, sound and the control center
// (DESIGN_SPEC §4). Toggles here change the real setting; where Windows offers
// no API for a switch, the tile opens the matching Settings page instead and
// says so with an arrow, never pretending to toggle.

import { Icon } from "./Icon";
import { useEffect, useState, type ReactNode } from "react";
import { ipc, on, type WifiNetwork } from "../../lib/ipc";
import { useAudio, useHeld, useNet, usePower, volumeWaves, wifiBars } from "../../lib/shellHooks";
import { GlassSlider } from "./GlassSlider";
import { Menu, type Action } from "./menu";
import { Bell, Bluetooth, Ethernet, Gear, Mirror, Moon, Saver, Switches, Volume, Wifi } from "./StatusIcons";

type PanelProps = { dark: boolean; onRun: (a: Action) => void };

const sub = (dark: boolean) => (dark ? "text-white/[.72]" : "text-black/[.72]");
const Hr = ({ dark, className = "" }: { dark: boolean; className?: string }) => <div className={`mx-[10px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"} ${className}`} />;

/** iOS-style switch, accent when on. */
function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="relative h-[20px] w-[34px] shrink-0 rounded-full outline-none transition-colors duration-200 disabled:opacity-40"
      style={{ background: on ? "var(--uis-accent)" : "rgba(127,127,127,.38)" }}
    >
      <span className="absolute top-[2px] size-[16px] rounded-full bg-white shadow-[var(--lift-1)] transition-[left] duration-200" style={{ left: on ? 16 : 2 }} />
    </button>
  );
}

/** A glass icon: a small lens of light over the box's blur. On: the accent
 *  colour seen through the same glass. Drawn in the page (the box's own blur is
 *  the system's; nothing outside the box is blurred). */
export function glassIcon(on: boolean) {
  return {
    color: on ? "#fff" : undefined,
    background: on
      ? "linear-gradient(180deg, rgba(255,255,255,.32) 0%, rgba(255,255,255,0) 55%), var(--uis-accent)"
      : "linear-gradient(180deg, rgba(255,255,255,.3) 0%, rgba(255,255,255,.08) 55%, rgba(255,255,255,.14) 100%)",
    boxShadow: "inset 0 var(--line) 0 rgba(255,255,255,.5), inset 0 -1px 0 rgba(0,0,0,.12), 0 0 0 var(--hair) rgba(255,255,255,.22), var(--lift-1)",
  } as const;
}

/** Round icon button: accent when on, glass when off. */
function Circle({ on, children, onClick, label, size = 28 }: { on: boolean; children: ReactNode; onClick?: () => void; label: string; size?: number }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className="flex shrink-0 items-center justify-center rounded-full outline-none transition-colors duration-150"
      style={{ width: size, height: size, ...glassIcon(on) }}
    >
      {children}
    </button>
  );
}

function useError() {
  const [err, setErr] = useState<string | null>(null);
  const guard = (p: Promise<unknown>) => p.then(() => setErr(null)).catch((e) => setErr(String(e)));
  return { err, guard };
}

// ------------------------------------------------------------------ network
export function NetworkPanel({ dark, onRun, onBack }: PanelProps & { onBack?: () => void }) {
  const net = useNet();
  const [nets, setNets] = useState<WifiNetwork[] | null>(null);
  const { err, guard } = useError();
  const wifiOn = net?.wifiOn ?? net?.wifiPresent ?? false;

  useEffect(() => {
    if (!net?.wifiPresent || !wifiOn) return;
    const list = (scan: boolean) => void ipc.wifiNetworks(scan).then(setNets).catch(() => setNets([]));
    list(true);
    // What the adapter found since: the first list is what it remembered.
    const un = on("wifi-scanned", () => list(false));
    return () => void un.then((f) => f());
  }, [net?.wifiPresent, wifiOn, net?.ssid]);

  return (
    <div className="w-[286px] pb-[5px] pt-[10px]">
      <div className="flex items-center justify-between px-[14px]">
        <span className="flex items-center gap-[6px] font-semibold">
          {onBack && (
            <button type="button" aria-label="Back" onClick={onBack} className={`-ml-[4px] soft-6 px-[4px] ${dark ? "hover:bg-white/10" : "hover:bg-black/5"}`}>
              <Icon name="left" size={14} />
            </button>
          )}
          {net?.wifiPresent ? "Wi-Fi" : "Network"}
        </span>
        {net?.wifiPresent && net.wifiOn !== null && <Switch on={wifiOn} label="Wi-Fi" onChange={(v) => guard(ipc.radioSet("wifi", v))} />}
      </div>
      {err && <div className="px-[14px] pt-[4px] text-[12.5px] text-[#FF453A]">{err}</div>}

      {net && !net.wifiPresent && (
        <div className="flex items-center gap-[10px] px-[14px] pb-[8px] pt-[10px]">
          <Circle on={net.connectivity !== "none"} label="Wired network">
            <Ethernet size={15} />
          </Circle>
          <div>
            <div>Ethernet</div>
            <div className={`text-[12.5px] ${sub(dark)}`}>
              {net.connectivity === "internet" ? "Connected" : net.connectivity === "none" ? "Not connected" : "Connected, no internet"}
            </div>
          </div>
        </div>
      )}

      {net?.wifiPresent && wifiOn && (
        <div className="uis-scroll max-h-[300px] overflow-y-auto px-[5px] pb-[4px] pt-[8px]">
          {nets === null && <div className={`px-[9px] py-[4px] text-[12.5px] ${sub(dark)}`}>Looking for networks…</div>}
          {nets?.length === 0 && <div className={`px-[9px] py-[4px] text-[12.5px] ${sub(dark)}`}>No networks found</div>}
          {nets?.map((n) => (
            <button
              key={n.ssid}
              type="button"
              onClick={() => guard(n.connected ? ipc.wifiDisconnect() : ipc.wifiConnect(n.ssid))}
              className={`flex h-[32px] w-full items-center gap-[10px] soft-6 px-[9px] text-left ${dark ? "hover:bg-white/10" : "hover:bg-black/5"}`}
            >
              <Circle on={n.connected} label={n.ssid} size={24}>
                <Wifi size={13} level={wifiBars(n.signal)} />
              </Circle>
              <span className="flex-1 truncate">{n.ssid}</span>
              {n.secure && <span aria-label="Secured" className={`flex ${sub(dark)}`}><Icon name="lock" size={12} /></span>}
              {n.connected && <span className={`text-[11.5px] ${sub(dark)}`}>Disconnect</span>}
            </button>
          ))}
        </div>
      )}
      <Hr dark={dark} className="mt-[4px]" />
      <Menu rows={[{ label: "Network & Internet Settings…", action: { do: "settings", page: "ms-settings:network" } }]} dark={dark} onRun={onRun} />
    </div>
  );
}

// ---------------------------------------------------------------- bluetooth
export function BluetoothPanel({ dark, onRun }: PanelProps) {
  const net = useNet();
  const { err, guard } = useError();
  return (
    <div className="w-[286px] pb-[5px] pt-[10px]">
      <div className="flex items-center justify-between px-[14px] pb-[8px]">
        <span className="font-semibold">Bluetooth</span>
        {net?.bluetoothOn !== null && net?.bluetoothOn !== undefined && (
          <Switch on={net.bluetoothOn} label="Bluetooth" onChange={(v) => guard(ipc.radioSet("bluetooth", v))} />
        )}
      </div>
      {err && <div className="px-[14px] pb-[6px] text-[12.5px] text-[#FF453A]">{err}</div>}
      <Hr dark={dark} />
      <Menu rows={[{ label: "Bluetooth & Devices Settings…", action: { do: "settings", page: "ms-settings:bluetooth" } }]} dark={dark} onRun={onRun} />
    </div>
  );
}

// -------------------------------------------------------------------- sound
export function SoundPanel({ dark, onRun }: PanelProps) {
  const a = useAudio();
  if (!a) return <div className="h-[120px] w-[286px]" />;
  const muted = a.muted || a.level <= 0.001;
  return (
    <div className="w-[286px] pb-[5px] pt-[10px]">
      <div className="flex items-baseline justify-between px-[14px]">
        <span className="font-semibold">Sound</span>
        <span className={`text-[12.5px] tabular-nums ${sub(dark)}`}>{muted ? "Muted" : `${Math.round(a.level * 100)}%`}</span>
      </div>
      <div className="px-[14px] pb-[10px] pt-[8px]">
        <VolumeSlider dark={dark} />
      </div>
      <Hr dark={dark} />
      <div className="px-[14px] pb-[2px] pt-[7px]">
        <div className={`text-[11.5px] font-semibold ${sub(dark)}`}>Output</div>
        <div className="mt-[3px] flex items-center gap-[8px]">
          <Circle on label="Output device" size={22}>
            <Volume size={13} level={2} />
          </Circle>
          <span className="truncate">{a.device || "Default output"}</span>
        </div>
      </div>
      <Hr dark={dark} className="mt-[7px]" />
      <Menu rows={[{ label: "Sound Settings…", action: { do: "settings", page: "ms-settings:sound" } }]} dark={dark} onRun={onRun} />
    </div>
  );
}

function VolumeSlider({ dark, height }: { dark: boolean; height?: number }) {
  const a = useAudio();
  const [level, setLevel] = useHeld(!a || a.muted ? 0 : a.level, (v) => void ipc.audioSet(v));
  if (!a) return null;
  const muted = a.muted || a.level <= 0.001;
  return (
    <GlassSlider
      dark={dark}
      label="Output volume"
      height={height}
      value={level}
      onChange={setLevel}
      icon={
        <button type="button" aria-label={muted ? "Unmute" : "Mute"} className="pointer-events-auto flex" onPointerDown={(e) => e.stopPropagation()} onClick={() => ipc.audioSet(undefined, !a.muted)}>
          <Volume size={15} level={volumeWaves(a)} muted={muted} />
        </button>
      }
    />
  );
}

// ----------------------------------------------------------- control center


/** macOS 26 control disc: white with the glyph in the accent colour when on,
 *  clear glass with a plain glyph when off (reference/zoom/ccopen.png). */
function ccDisc(on: boolean, dark: boolean) {
  return on
    ? { background: "#fff", color: "var(--uis-accent, #0A84FF)", boxShadow: "var(--lift-1)" }
    : { background: dark ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.07)", color: dark ? "#fff" : "rgba(0,0,0,.78)", boxShadow: `inset 0 0 0 var(--hair) ${dark ? "rgba(255,255,255,.28)" : "rgba(0,0,0,.08)"}` };
}

/** A capsule control (two columns): its own glass, a round switch and two lines. */
function CcPill(props: { dark: boolean; on: boolean; icon: ReactNode; title: string; sub?: string | null; label: string; onDisc?: () => void; onText?: () => void }) {
  const { dark } = props;
  return (
    <div data-glass={24} className="col-span-2 flex h-[48px] min-w-0 items-center gap-[9px] rounded-full pl-[6px] pr-[12px]">
      <button type="button" aria-label={props.label} aria-pressed={props.on} onClick={props.onDisc ?? props.onText} className="flex size-[36px] shrink-0 items-center justify-center rounded-full outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-white/50" style={ccDisc(props.on, dark)}>
        {props.icon}
      </button>
      <button type="button" onClick={props.onText ?? props.onDisc} className="min-w-0 flex-1 text-left outline-none" tabIndex={-1}>
        <div className="truncate text-[12.5px] font-semibold leading-tight">{props.title}</div>
        {props.sub && <div className={`truncate text-[11.5px] leading-tight ${sub(dark)}`}>{props.sub}</div>}
      </button>
    </div>
  );
}

/** A round control: its own glass, the icon only (its name on hover). */
function CcRound({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" data-glass={24} aria-label={label} title={label} onClick={onClick} className="flex size-[48px] items-center justify-center rounded-full outline-none transition-[filter] hover:brightness-125 focus-visible:ring-2 focus-visible:ring-white/50">
      {icon}
    </button>
  );
}

/**
 * Control Centre in the macOS 26 form (the video at t = 20 s): no panel box;
 * every control floats as its own piece of glass. Capsules for switches, a wide
 * tile for the volume, round buttons below. What is in it is Windows' own:
 * network or Wi-Fi, Bluetooth, sound, notifications, night light.
 */
export function ControlCenter({ dark, onRun }: PanelProps) {
  const net = useNet();
  const power = usePower();
  const audio = useAudio();
  const [page, setPage] = useState<"main" | "network">("main");
  const { err, guard } = useError();
  if (page === "network")
    return (
      <div data-glass={18} className="w-[316px] overflow-hidden soft-20">
        <NetworkPanel dark={dark} onRun={onRun} onBack={() => setPage("main")} />
      </div>
    );

  const wifiText = !net?.wifiPresent ? null : net.wifiOn === false ? "Off" : net.wifiConnected ? net.ssid : "Not connected";
  const wired = net && !net.wifiPresent;
  return (
    <div className="w-[316px]">
      <div className="grid grid-cols-4 gap-[12px]" style={{ gridTemplateColumns: "repeat(4, 70px)" }}>
        {net?.wifiPresent && (
          <CcPill dark={dark} on={!!net.wifiOn} icon={<Wifi size={16} level={wifiBars(net.signal)} />} title="Wi-Fi" sub={wifiText} label="Wi-Fi" onDisc={() => guard(ipc.radioSet("wifi", !net.wifiOn))} onText={() => setPage("network")} />
        )}
        {wired && (
          <CcPill dark={dark} on={net.connectivity !== "none"} icon={<Ethernet size={16} />} title="Network" sub={net.connectivity === "none" ? "Offline" : "Ethernet"} label="Network" onText={() => setPage("network")} />
        )}
        {net?.bluetoothPresent && net.bluetoothOn !== null && (
          <CcPill dark={dark} on={!!net.bluetoothOn} icon={<Bluetooth size={16} />} title="Bluetooth" sub={net.bluetoothOn ? "On" : "Off"} label="Bluetooth" onDisc={() => guard(ipc.radioSet("bluetooth", !net.bluetoothOn))} />
        )}
        {audio?.available && (
          <CcPill dark={dark} on={!audio.muted} icon={<Volume size={16} level={volumeWaves(audio)} muted={audio.muted} />} title="Sound" sub={audio.muted ? "Muted" : "On"} label={audio.muted ? "Unmute" : "Mute"} onDisc={() => ipc.audioSet(undefined, !audio.muted)} />
        )}
        <CcPill dark={dark} on={false} icon={<Bell size={16} />} title="Notifications" label="Notifications" onDisc={() => ipc.action("notifications")} />
        <CcPill dark={dark} on={false} icon={<Moon size={16} />} title="Night light" sub="Settings ›" label="Night light (opens Settings)" onDisc={() => ipc.openSettingsPage("ms-settings:nightlight")} />

        <div data-glass={22} className="col-span-4 soft-24 px-[14px] py-[11px]">
          <div className="mb-[8px] text-[12.5px] font-semibold leading-[18px]">Sound</div>
          <VolumeSlider dark={dark} height={18} />
        </div>

        <div className="col-span-4 flex justify-center gap-[12px]">
        <CcRound icon={<Mirror size={19} />} label="Project (Win P)" onClick={() => onRun({ do: "sys", name: "project" })} />
        {power?.hasBattery ? (
          <CcRound icon={<Saver size={19} />} label="Energy (opens Settings)" onClick={() => onRun({ do: "settings", page: "ms-settings:batterysaver" })} />
        ) : (
          <CcRound icon={<Saver size={19} />} label="Power (opens Settings)" onClick={() => onRun({ do: "settings", page: "ms-settings:powersleep" })} />
        )}
        <CcRound icon={<Gear size={19} />} label="Windows Settings" onClick={() => onRun({ do: "sys", name: "settings" })} />
        <CcRound icon={<Switches size={19} />} label="Windows quick settings" onClick={() => onRun({ do: "sys", name: "quick-settings" })} />
        </div>
      </div>
      {err && <div className="px-[4px] pt-[8px] text-[12.5px] text-[#FF453A]">{err}</div>}
    </div>
  );
}
