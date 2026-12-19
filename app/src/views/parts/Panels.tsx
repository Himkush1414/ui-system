// Popup panels: network, Bluetooth, sound and the control center
// (DESIGN_SPEC §4). Toggles here change the real setting; where Windows offers
// no API for a switch, the tile opens the matching Settings page instead and
// says so with an arrow, never pretending to toggle.

import { useEffect, useState, type ReactNode } from "react";
import { ipc, type WifiNetwork } from "../../lib/ipc";
import { useAudio, useNet, usePower, volumeWaves, wifiBars } from "../../lib/shellHooks";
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
      <span className="absolute top-[2px] size-[16px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.3)] transition-[left] duration-200" style={{ left: on ? 16 : 2 }} />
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
    boxShadow: "inset 0 1px 0 rgba(255,255,255,.5), inset 0 -1px 0 rgba(0,0,0,.12), 0 0 0 .5px rgba(255,255,255,.22), 0 1px 3px rgba(0,0,0,.22)",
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
    ipc.wifiNetworks().then(setNets);
  }, [net?.wifiPresent, wifiOn, net?.ssid]);

  return (
    <div className="w-[286px] pb-[5px] pt-[10px]">
      <div className="flex items-center justify-between px-[14px]">
        <span className="flex items-center gap-[6px] font-semibold">
          {onBack && (
            <button type="button" aria-label="Back" onClick={onBack} className={`-ml-[4px] rounded-[5px] px-[4px] ${dark ? "hover:bg-white/10" : "hover:bg-black/5"}`}>
              ‹
            </button>
          )}
          {net?.wifiPresent ? "Wi-Fi" : "Network"}
        </span>
        {net?.wifiPresent && net.wifiOn !== null && <Switch on={wifiOn} label="Wi-Fi" onChange={(v) => guard(ipc.radioSet("wifi", v))} />}
      </div>
      {err && <div className="px-[14px] pt-[4px] text-[12px] text-[#FF453A]">{err}</div>}

      {net && !net.wifiPresent && (
        <div className="flex items-center gap-[10px] px-[14px] pb-[8px] pt-[10px]">
          <Circle on={net.connectivity !== "none"} label="Wired network">
            <Ethernet size={15} />
          </Circle>
          <div>
            <div>Ethernet</div>
            <div className={`text-[12px] ${sub(dark)}`}>
              {net.connectivity === "internet" ? "Connected" : net.connectivity === "none" ? "Not connected" : "Connected, no internet"}
            </div>
          </div>
        </div>
      )}

      {net?.wifiPresent && wifiOn && (
        <div className="uis-scroll max-h-[300px] overflow-y-auto px-[5px] pb-[4px] pt-[8px]">
          {nets === null && <div className={`px-[9px] py-[4px] text-[12px] ${sub(dark)}`}>Looking for networks…</div>}
          {nets?.length === 0 && <div className={`px-[9px] py-[4px] text-[12px] ${sub(dark)}`}>No networks found</div>}
          {nets?.map((n) => (
            <button
              key={n.ssid}
              type="button"
              onClick={() => guard(n.connected ? ipc.wifiDisconnect() : ipc.wifiConnect(n.ssid))}
              className={`flex h-[32px] w-full items-center gap-[10px] rounded-[6px] px-[9px] text-left ${dark ? "hover:bg-white/10" : "hover:bg-black/5"}`}
            >
              <Circle on={n.connected} label={n.ssid} size={24}>
                <Wifi size={13} level={wifiBars(n.signal)} />
              </Circle>
              <span className="flex-1 truncate">{n.ssid}</span>
              {n.secure && <span className={`text-[11px] ${sub(dark)}`}>🔒︎</span>}
              {n.connected && <span className={`text-[11px] ${sub(dark)}`}>Disconnect</span>}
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
      {err && <div className="px-[14px] pb-[6px] text-[12px] text-[#FF453A]">{err}</div>}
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
        <span className={`text-[12px] tabular-nums ${sub(dark)}`}>{muted ? "Muted" : `${Math.round(a.level * 100)}%`}</span>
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

function VolumeSlider({ dark }: { dark: boolean }) {
  const a = useAudio();
  if (!a) return null;
  const muted = a.muted || a.level <= 0.001;
  return (
    <GlassSlider
      dark={dark}
      label="Output volume"
      value={a.muted ? 0 : a.level}
      onChange={(v) => ipc.audioSet(v)}
      icon={
        <button type="button" aria-label={muted ? "Unmute" : "Mute"} className="pointer-events-auto flex" onPointerDown={(e) => e.stopPropagation()} onClick={() => ipc.audioSet(undefined, !a.muted)}>
          <Volume size={15} level={volumeWaves(a)} muted={muted} />
        </button>
      }
    />
  );
}

// ----------------------------------------------------------- control center
function Tile({ children, dark, className = "", onClick, label }: { children: ReactNode; dark: boolean; className?: string; onClick?: () => void; label?: string }) {
  const cls = `rounded-[14px] border ${dark ? "border-white/[.16] bg-white/[.10]" : "border-black/[.07] bg-white/[.45]"} ${className}`;
  return onClick ? (
    <button type="button" aria-label={label} onClick={onClick} className={`${cls} text-left outline-none transition-[filter] hover:brightness-110`}>
      {children}
    </button>
  ) : (
    <div className={cls}>{children}</div>
  );
}

/** A tile that opens a Windows page (no API for a real switch). */
function LinkTile({ dark, icon, label, onClick }: { dark: boolean; icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <Tile dark={dark} onClick={onClick} label={`${label} (opens Settings)`} className="flex h-[64px] flex-col items-center justify-center gap-[5px]">
      <span className="flex size-[26px] items-center justify-center">{icon}</span>
      <span className="max-w-[60px] truncate text-[10.5px] font-medium leading-none">{label}</span>
    </Tile>
  );
}

export function ControlCenter({ dark, onRun }: PanelProps) {
  const net = useNet();
  const power = usePower();
  const audio = useAudio();
  const [page, setPage] = useState<"main" | "network">("main");
  const { err, guard } = useError();
  if (page === "network") return <NetworkPanel dark={dark} onRun={onRun} onBack={() => setPage("main")} />;

  const wifiText = !net?.wifiPresent ? null : net.wifiOn === false ? "Off" : net.wifiConnected ? net.ssid : "Not connected";
  const wired = net && !net.wifiPresent;
  return (
    <div className="w-[306px] p-[10px]">
      <div className="grid grid-cols-4 gap-[10px]">
        {/* Connectivity: real radio switches. */}
        <Tile dark={dark} className="col-span-2 row-span-2 flex flex-col justify-center gap-[10px] px-[10px] py-[10px]">
          {net?.wifiPresent && (
            <div className="flex items-center gap-[8px]">
              <Circle on={!!net.wifiOn} label="Wi-Fi" onClick={() => guard(ipc.radioSet("wifi", !net.wifiOn))}>
                <Wifi size={15} level={wifiBars(net.signal)} />
              </Circle>
              <button type="button" className="min-w-0 text-left" onClick={() => setPage("network")}>
                <div className="text-[12px] font-semibold leading-tight">Wi-Fi</div>
                <div className={`truncate text-[11px] leading-tight ${sub(dark)}`}>{wifiText}</div>
              </button>
            </div>
          )}
          {wired && (
            <div className="flex items-center gap-[8px]">
              <Circle on={net.connectivity !== "none"} label="Network" onClick={() => setPage("network")}>
                <Ethernet size={15} />
              </Circle>
              <button type="button" className="min-w-0 text-left" onClick={() => setPage("network")}>
                <div className="text-[12px] font-semibold leading-tight">Network</div>
                <div className={`truncate text-[11px] leading-tight ${sub(dark)}`}>{net.connectivity === "none" ? "Offline" : "Ethernet"}</div>
              </button>
            </div>
          )}
          {net?.bluetoothPresent && net.bluetoothOn !== null && (
            <div className="flex items-center gap-[8px]">
              <Circle on={!!net.bluetoothOn} label="Bluetooth" onClick={() => guard(ipc.radioSet("bluetooth", !net.bluetoothOn))}>
                <Bluetooth size={15} />
              </Circle>
              <div className="min-w-0">
                <div className="text-[12px] font-semibold leading-tight">Bluetooth</div>
                <div className={`truncate text-[11px] leading-tight ${sub(dark)}`}>{net.bluetoothOn ? "On" : "Off"}</div>
              </div>
            </div>
          )}
          {audio?.available && (
            <div className="flex items-center gap-[8px]">
              <Circle on={!audio.muted} label={audio.muted ? "Unmute" : "Mute"} onClick={() => ipc.audioSet(undefined, !audio.muted)}>
                <Volume size={15} level={volumeWaves(audio)} muted={audio.muted} />
              </Circle>
              <div className="min-w-0">
                <div className="text-[12px] font-semibold leading-tight">Sound</div>
                <div className={`truncate text-[11px] leading-tight ${sub(dark)}`}>{audio.muted ? "Muted" : "On"}</div>
              </div>
            </div>
          )}
        </Tile>
        <Tile dark={dark} onClick={() => ipc.action("notifications")} label="Notifications" className="col-span-2 flex h-[64px] items-center gap-[8px] px-[10px]">
          <Circle on={false} label="Notifications">
            <Bell size={15} />
          </Circle>
          <span className="text-[12px] font-semibold leading-tight">Notifications</span>
        </Tile>
        <Tile dark={dark} onClick={() => ipc.openSettingsPage("ms-settings:nightlight")} label="Night light (opens Settings)" className="col-span-2 flex h-[64px] items-center gap-[8px] px-[10px]">
          <Circle on={false} label="Night light">
            <Moon size={15} />
          </Circle>
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold leading-tight">Night light</span>
            <span className={`block text-[11px] leading-tight ${sub(dark)}`}>Settings ›</span>
          </span>
        </Tile>

        <Tile dark={dark} className="col-span-4 px-[10px] pb-[10px] pt-[8px]">
          <div className="pb-[7px] text-[12px] font-semibold">Sound</div>
          <VolumeSlider dark={dark} />
        </Tile>

        <LinkTile dark={dark} icon={<Mirror size={18} />} label="Project" onClick={() => onRun({ do: "sys", name: "project" })} />
        {power?.hasBattery ? (
          <LinkTile dark={dark} icon={<Saver size={18} />} label="Energy" onClick={() => onRun({ do: "settings", page: "ms-settings:batterysaver" })} />
        ) : (
          <LinkTile dark={dark} icon={<Saver size={18} />} label="Power" onClick={() => onRun({ do: "settings", page: "ms-settings:powersleep" })} />
        )}
        <LinkTile dark={dark} icon={<Gear size={18} />} label="Settings" onClick={() => onRun({ do: "sys", name: "settings" })} />
        <LinkTile dark={dark} icon={<Switches size={18} />} label="More" onClick={() => onRun({ do: "sys", name: "quick-settings" })} />
      </div>
      {err && <div className="px-[4px] pt-[8px] text-[12px] text-[#FF453A]">{err}</div>}
    </div>
  );
}
