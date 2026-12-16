// The top bar: no background, white text with a soft shadow (DESIGN_SPEC §2).
// Left: glyph (Start), bold active app name. Right: status items and clock.
// Every item does the real thing or opens the matching Windows page.

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { ipc } from "../lib/ipc";
import { applyCssVars, useLive, type Settings, type StatusItem } from "../lib/settings";
import { useApps, useAudio, useClock, useMonitor, useNet, usePopupState, usePower, volumeWaves, wifiBars } from "../lib/shellHooks";
import { BatteryPill, Bell, Bluetooth, Chevron, Ethernet, Glyph, Switches, Volume, Wifi } from "./parts/StatusIcons";

/** Items that have a real backend in this build; others are not drawn. */
const AVAILABLE: StatusItem[] = ["tray", "notifications", "bluetooth", "volume", "wifi", "battery", "controlCenter", "clock"];

export default function TopBar() {
  const live = useLive();
  const mon = useMonitor();
  useEffect(() => {
    if (live) applyCssVars(live.settings);
  }, [live?.settings]);
  if (!live || !mon) return null;
  const mode = live.settings.topbar.mode;
  if (mode === "hidden" || mode === "island") return <Gone />;
  return <Bar s={live.settings} width={mon.width} height={mon.height} />;
}

/** Hidden: give the space back and stay out of the way. */
function Gone() {
  useEffect(() => {
    ipc.reserve("top", 0);
    ipc.place(0, 0, 1, 1, false);
  }, []);
  return null;
}

function Bar({ s, width, height }: { s: Settings; width: number; height: number }) {
  const h = Math.round((s.topbar.heightVh / 100) * height);
  const { apps, fg } = useApps();
  const power = usePower();
  const audio = useAudio();
  const net = useNet();
  const popup = usePopupState();
  const t = s.topbar;

  useEffect(() => {
    ipc.place(0, 0, width, h);
    ipc.hit([[0, 0, width, h]]);
    ipc.reserve("top", h);
  }, [width, h]);

  // The app name follows the foreground window; our own windows don't count.
  const lastName = useRef("File Explorer");
  const name = fg?.name && fg.name !== "UI System" ? fg.name : lastName.current;
  lastName.current = name === "Desktop" ? "File Explorer" : name;
  const fgApp = useMemo(() => apps.find((a) => a.key === fg?.key), [apps, fg]);

  const items = t.items
    .filter((i) => AVAILABLE.includes(i))
    .filter((i) => i !== "battery" || power?.hasBattery)
    .filter((i) => i !== "volume" || audio?.available)
    .filter((i) => i !== "bluetooth" || net?.bluetoothPresent)
    .filter((i) => i !== "wifi" || net);

  const left = (
    <>
      <Item
        pressed={popup.open === "system"}
        label="Start"
        onClick={() => ipc.action("start")}
        onContext={(el) => popup.toggle("system", el)}
        pad={9}
      >
        <Glyph size={15} />
      </Item>
      {t.showAppName && (
        <Item
          pressed={popup.open === "app"}
          label={`${lastName.current} menu`}
          onClick={(el) =>
            popup.toggle("app", el, {
              name: lastName.current,
              hwnd: fg?.hwnd ?? 0,
              hwnds: fgApp?.windows.map((w) => w.hwnd) ?? [],
              exe: fgApp?.exe ?? null,
            })
          }
        >
          <span className="font-bold tracking-[-0.005em]">{lastName.current}</span>
        </Item>
      )}
    </>
  );

  const right = items.map((it) => {
    switch (it) {
      case "tray":
        return (
          <Item key={it} label="Show hidden icons" onClick={() => ipc.action("tray")}>
            <Chevron size={16} />
          </Item>
        );
      case "notifications":
        return (
          <Item key={it} label="Notifications" onClick={() => ipc.action("notifications")}>
            <Bell size={16} />
          </Item>
        );
      case "volume":
        return audio ? (
          <Item
            key={it}
            pressed={popup.open === "volume"}
            label={`Volume ${Math.round(audio.level * 100)}%${audio.muted ? ", muted" : ""}`}
            onClick={(el) => popup.toggle("volume", el)}
            onWheel={(dy) => ipc.audioSet(Math.max(0, Math.min(1, audio.level + (dy < 0 ? 0.02 : -0.02))))}
          >
            <Volume size={17} level={volumeWaves(audio)} muted={audio.muted || audio.level <= 0.001} />
          </Item>
        ) : null;
      case "wifi":
        return net ? (
          <Item key={it} pressed={popup.open === "network"} label={netLabel(net)} onClick={(el) => popup.toggle("network", el)}>
            {net.wifiPresent && (net.wifiConnected || !hasWired(net)) ? (
              <Wifi size={17} level={wifiBars(net.signal)} off={net.wifiOn === false || !net.wifiConnected} />
            ) : net.connectivity === "none" ? (
              <Wifi size={17} off />
            ) : (
              <Ethernet size={16} />
            )}
          </Item>
        ) : null;
      case "bluetooth":
        return net ? (
          <Item key={it} pressed={popup.open === "bluetooth"} label={`Bluetooth ${net.bluetoothOn ? "on" : "off"}`} onClick={(el) => popup.toggle("bluetooth", el)}>
            <Bluetooth size={16} off={!net.bluetoothOn} />
          </Item>
        ) : null;
      case "battery":
        return power ? (
          <Item key={it} pressed={popup.open === "battery"} label={`Battery ${power.percent ?? ""}%`} onClick={(el) => popup.toggle("battery", el, power)}>
            <BatteryPill percent={power.percent ?? 0} charging={power.charging} saver={power.saver} height={13} />
          </Item>
        ) : null;
      case "controlCenter":
        return (
          <Item key={it} pressed={popup.open === "control-center"} label="Control Center" onClick={(el) => popup.toggle("control-center", el)}>
            <Switches size={16} />
          </Item>
        );
      case "clock":
        return <Clock key={it} s={s} />;
      default:
        return null;
    }
  });

  const mode = t.mode;
  return (
    <div
      className="fixed inset-x-0 top-0 flex select-none items-center text-white"
      style={{
        height: h,
        fontSize: t.fontSize * s.appearance.textScale,
        textShadow: t.textShadow ? "0 1px 3px rgba(0,0,0,.45), 0 0 1px rgba(0,0,0,.30)" : undefined,
        filter: t.textShadow ? "drop-shadow(0 1px 1.5px rgba(0,0,0,.35))" : undefined,
        paddingLeft: 19 - 9,
        paddingRight: 14 - 7,
      }}
    >
      {mode === "right" ? (
        <>
          <div className="flex-1" />
          <div className="flex items-center">{left}</div>
          <div className="w-2" />
          <div className="flex items-center">{right}</div>
        </>
      ) : mode === "left" ? (
        <>
          <div className="flex items-center">{left}</div>
          <div className="w-2" />
          <div className="flex items-center">{right}</div>
          <div className="flex-1" />
        </>
      ) : (
        <>
          <div className="flex items-center">{left}</div>
          <div className="flex-1" />
          <div className="flex items-center">{right}</div>
        </>
      )}
    </div>
  );
}

function Item(props: {
  children: ReactNode;
  label: string;
  pressed?: boolean;
  pad?: number;
  onClick?: (el: HTMLElement) => void;
  onContext?: (el: HTMLElement) => void;
  onWheel?: (deltaY: number) => void;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      className="group relative flex h-full items-center outline-none"
      style={{ paddingLeft: props.pad ?? 7, paddingRight: props.pad ?? 7 }}
      onClick={(e) => props.onClick?.(e.currentTarget)}
      onWheel={props.onWheel ? (e) => props.onWheel!(e.deltaY) : undefined}
      onContextMenu={(e) => {
        e.preventDefault();
        props.onContext?.(e.currentTarget);
      }}
    >
      <span
        className={`pointer-events-none absolute inset-x-[1px] top-1/2 h-[22px] -translate-y-1/2 rounded-[6px] transition-colors duration-100 ${
          props.pressed ? "bg-white/20" : "bg-white/0 group-hover:bg-white/[.13] group-active:bg-white/20"
        }`}
      />
      <span className="relative flex items-center leading-none">{props.children}</span>
    </button>
  );
}

function Clock({ s }: { s: Settings }) {
  const c = s.topbar.clock;
  const now = useClock(c.showSeconds);
  const text = useMemo(() => {
    const parts: string[] = [];
    if (c.showWeekday) parts.push(now.toLocaleDateString(undefined, { weekday: "short" }));
    if (c.showDate) parts.push(`${now.getDate()} ${now.toLocaleDateString(undefined, { month: "short" })}`);
    parts.push(now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: c.showSeconds ? "2-digit" : undefined }));
    return parts.join(" ");
  }, [now, c.showWeekday, c.showDate, c.showSeconds]);
  return (
    <Item label="Date and time, notifications" onClick={() => ipc.action("notifications")}>
      <span className="font-medium tabular-nums tracking-[-0.003em]">{text}</span>
    </Item>
  );
}

/** Connected by cable (or by something other than Wi-Fi). */
const hasWired = (n: import("../lib/ipc").NetState) => n.connectivity !== "none" && !n.wifiConnected;

function netLabel(n: import("../lib/ipc").NetState) {
  if (n.wifiConnected) return `Wi-Fi: ${n.ssid}, ${n.signal}%`;
  if (n.connectivity === "none") return "Not connected";
  return n.connectivity === "internet" ? "Connected, internet access" : "Connected, no internet";
}
