// The Controls (top bar, four circles; recording t = 47 s): controls that float
// on their own with no panel box, each a piece of glass (native: glass_items),
// over a light blur of what is behind that fades out with no visible edge.
// Every control does a real Windows thing: a radio switch, the volume, the
// display's brightness (DDC/CI), Windows' own shortcuts and tools, or the
// matching Settings page. The plus circle edits: add, remove, drag to reorder.
// And the privacy panel behind the indicator (macOS 27.3).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ipc, type GlassLook, type MediaState, type PrivacyState } from "../../lib/ipc";
import { useIcon } from "../../lib/icons";
import { useAudio, useNet, volumeWaves } from "../../lib/shellHooks";
import { a11yGlassPage, DEFAULTS, useLive } from "../../lib/settings";
import { GlassSlider } from "./GlassSlider";
import { glassIcon } from "./Panels";
import type { Action } from "./menu";
import {
  Balance, Bell, Bluetooth, Calculator, Captions, Cast, Clipboard, Filters, Keyboard, Lock, Magnifier, Mic, Minus, Mirror, Moon,
  NightLight, Pause, Play, Plus, Record, Skip, Smile, Snip, Sun, Timer, Volume, Wifi,
} from "./StatusIcons";

type Props = { dark: boolean; onRun: (a: Action) => void };

const UNIT = 52;
const GAP = 12;
/** Room around the controls for the haze to fade out in. */
const PAD = 30;

type Size = "s" | "m" | "l";
type Ctl = { id: string; label: string; size: Size; icon?: ReactNode; text?: string; act?: Action };

const sys = (name: string): Action => ({ do: "sys", name });
const page = (p: string): Action => ({ do: "settings", page: p });

/** Every control there is. Small = circle, medium = 2x1 capsule, large = 2x2 tile. */
export const CATALOG: Ctl[] = [
  { id: "now-playing", label: "Now Playing", size: "l" },
  { id: "wifi", label: "Wi-Fi", size: "s" },
  { id: "bluetooth", label: "Bluetooth", size: "s" },
  { id: "sound", label: "Sound", size: "m" },
  { id: "brightness", label: "Display brightness", size: "m" },
  { id: "dnd", label: "Do Not Disturb (opens Settings)", size: "m", icon: <Moon size={17} />, text: "Do Not Disturb", act: page("ms-settings:notifications") },
  { id: "balance", label: "Left & right sound balance (opens Settings)", size: "m", icon: <Balance size={19} />, text: "Left & Right", act: page("ms-settings:easeofaccess-audio") },
  { id: "snip", label: "Screenshot (Win Shift S)", size: "s", icon: <Snip size={19} />, act: sys("snip") },
  { id: "screen-record", label: "Record the screen (Win Shift R)", size: "s", icon: <Record size={19} />, act: sys("screen-record") },
  { id: "live-captions", label: "Live captions (Win Ctrl L)", size: "s", icon: <Captions size={19} />, act: sys("live-captions") },
  { id: "voice-typing", label: "Voice typing (Win H)", size: "s", icon: <Mic size={19} />, act: sys("voice-typing") },
  { id: "emoji", label: "Emoji (Win .)", size: "s", icon: <Smile size={19} />, act: sys("emoji") },
  { id: "clipboard", label: "Clipboard history (Win V)", size: "s", icon: <Clipboard size={19} />, act: sys("clipboard") },
  { id: "magnifier", label: "Magnifier (Win +)", size: "s", icon: <Magnifier size={19} />, act: sys("magnifier") },
  { id: "cast", label: "Cast to a display (Win K)", size: "s", icon: <Cast size={19} />, act: sys("cast") },
  { id: "project", label: "Project (Win P)", size: "s", icon: <Mirror size={19} />, act: sys("project") },
  { id: "on-screen-keyboard", label: "On-screen keyboard", size: "s", icon: <Keyboard size={19} />, act: sys("on-screen-keyboard") },
  { id: "timer", label: "Timer (Clock)", size: "s", icon: <Timer size={19} />, act: sys("timer") },
  { id: "color-filters", label: "Color filters (opens Settings)", size: "s", icon: <Filters size={19} />, act: page("ms-settings:easeofaccess-colorfilter") },
  { id: "night-light", label: "Night light (opens Settings)", size: "s", icon: <NightLight size={19} />, act: page("ms-settings:nightlight") },
  { id: "notifications", label: "Notifications (Win N)", size: "s", icon: <Bell size={18} />, act: sys("notifications") },
  { id: "calculator", label: "Calculator", size: "s", icon: <Calculator size={19} />, act: { do: "launch", target: "calculator:" } },
  { id: "lock", label: "Lock the screen", size: "s", icon: <Lock size={18} />, act: sys("lock") },
];
const BY_ID = new Map(CATALOG.map((c) => [c.id, c]));
const span = (z: Size) => (z === "l" ? "col-span-2 row-span-2" : z === "m" ? "col-span-2" : "");
const radius = (z: Size) => (z === "l" ? 24 : UNIT / 2);

/** What the glass looks like in each style. Glass: rich, shiny edges. Normal: plain. */
function look(style: "glass" | "normal", dark: boolean, d: typeof DEFAULTS.dock): GlassLook {
  const l = look0(style, dark, d);
  const g = a11yGlassPage(l.tint, l.stroke);
  return { ...l, tint: g.tint, stroke: g.stroke };
}
function look0(style: "glass" | "normal", dark: boolean, d: typeof DEFAULTS.dock): GlassLook & { tint: [number, number, number, number]; stroke: [number, number, number, number] } {
  const [r, g, b] = (dark ? d.tintDark : d.tintLight).split(",").map((v) => Number(v.trim()));
  return style === "glass"
    ? { tint: [r, g, b, Math.max(0.12, d.opacity * 0.7)], stroke: dark ? [255, 255, 255, 0.24] : [255, 255, 255, 0.5], blur: 24, edge: Math.max(0.75, d.edge), reflection: Math.max(0.6, d.reflection) }
    : { tint: dark ? [44, 44, 48, 0.78] : [250, 250, 252, 0.8], stroke: dark ? [255, 255, 255, 0.08] : [0, 0, 0, 0.08], blur: 24, edge: 0, reflection: 0 };
}

/** Is the element inside the visible part of every scrolling box around it? */
function visible(el: HTMLElement, root: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 1 && getComputedStyle(p).overflowY !== "visible") {
      const b = p.getBoundingClientRect();
      if (r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5) return false;
    }
  }
  return true;
}

/**
 * A floating popup: no box. A light blur of what is behind, tinted for `text`
 * panels, fading out with no edge; every [data-glass] element inside becomes its
 * own native glass (data-glass = corner radius). Clicking empty space closes.
 */
export function FloatFrame({ dark, children, onClose, text = false, width }: { dark: boolean; children: ReactNode; onClose: () => void; text?: boolean; width?: number }) {
  const live = useLive();
  const root = useRef<HTMLDivElement>(null);
  const style = live?.settings.topbar.controls.style ?? DEFAULTS.topbar.controls.style;
  const d = live?.settings.dock ?? DEFAULTS.dock;
  const [tick, setTick] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = [...el.querySelectorAll<HTMLElement>("[data-glass]")]
      .filter((g) => visible(g, el))
      .map((g) => {
        const r = g.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height, r: Number(g.dataset.glass) };
      });
    const lk = look(style, dark, d);
    const tint = text ? (dark ? 0.5 : 0.55) : style === "glass" ? 0 : 0.12;
    ipc.glassItems(items, lk, [0, 0, el.offsetWidth, el.offsetHeight, text ? 0.96 : style === "glass" ? 0.8 : 0.9, PAD, tint]);
  });
  // Content that moves without a re-render (scrolling lists, late layout).
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTick((t) => t + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  void tick;
  return (
    <div
      ref={root}
      className={`${dark ? "text-white" : "text-black/85"} [text-shadow:0_1px_2px_rgba(0,0,0,.2)]`}
      style={{ padding: PAD, width, zoom: live?.settings.topbar.dropdown.size ?? 1 }}
      onScrollCapture={() => setTick((t) => t + 1)}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      {children}
    </div>
  );
}

function Piece({ c, children, editing, onRemove, onClick, drag }: { c: Ctl; children: ReactNode; editing: boolean; onRemove?: () => void; onClick?: () => void; drag?: Record<string, unknown> }) {
  return (
    <div className={`relative ${span(c.size)}`} {...drag}>
      <button
        type="button"
        title={c.label}
        aria-label={c.label}
        data-glass={radius(c.size)}
        onClick={editing ? undefined : onClick}
        className={`flex size-full items-center rounded-full outline-none transition-transform duration-100 ${editing ? "cursor-grab" : "hover:bg-white/[.08] active:bg-white/[.16]"} ${
          c.size === "s" ? "justify-center" : "justify-start gap-[8px] px-[14px]"
        }`}
        style={{ borderRadius: radius(c.size) }}
      >
        {children}
      </button>
      {editing && onRemove && (
        <button type="button" data-remove aria-label={`Remove ${c.label}`} onClick={onRemove} className="absolute -left-[5px] -top-[5px] flex size-[20px] items-center justify-center rounded-full bg-[#3a3a3e] text-white shadow-[0_1px_3px_rgba(0,0,0,.45)]">
          <Minus size={12} />
        </button>
      )}
    </div>
  );
}

export function NowPlaying() {
  const [m, setM] = useState<MediaState | null>(null);
  useEffect(() => {
    ipc.media().then(setM);
  }, []);
  const art = useIcon(m?.app ?? null);
  const key = (k: "play-pause" | "next" | "previous") => ipc.mediaKey(k).then(setM);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div className="flex size-full flex-col justify-between self-stretch py-[12px]">
      <div className="flex items-center gap-[9px]">
        <span className="flex size-[36px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-white/[.14]">{art && <img src={art} width={26} height={26} alt="" draggable={false} />}</span>
        <div className="min-w-0 text-left">
          <div className="truncate text-[12.5px] font-semibold leading-tight">{m?.title ?? "Not Playing"}</div>
          {m?.artist && <div className="truncate text-[11px] leading-tight opacity-60">{m.artist}</div>}
        </div>
      </div>
      <div className="flex items-center justify-around" onClick={stop}>
        <span role="button" aria-label="Previous" className="p-[4px] opacity-80 hover:opacity-100" onClick={() => key("previous")}>
          <Skip size={16} back />
        </span>
        <span role="button" aria-label={m?.playing ? "Pause" : "Play"} className="p-[4px]" onClick={() => key("play-pause")}>
          {m?.playing ? <Pause size={20} /> : <Play size={20} />}
        </span>
        <span role="button" aria-label="Next" className="p-[4px] opacity-80 hover:opacity-100" onClick={() => key("next")}>
          <Skip size={16} />
        </span>
      </div>
    </div>
  );
}

function useBrightness(): [number | null, (v: number) => void] {
  const [b, setB] = useState<number | null | undefined>(undefined);
  const pending = useRef<number | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    ipc.brightness().then((v) => setB(v ?? null)).catch(() => setB(null));
  }, []);
  // The monitor answers slowly: send the latest value, one call at a time.
  const set = (v: number) => {
    setB(v * 100);
    pending.current = Math.round(v * 100);
    if (busy.current) return;
    busy.current = true;
    const next = () => {
      const p = pending.current;
      pending.current = null;
      if (p === null) return void (busy.current = false);
      ipc.brightnessSet(p).catch(() => {}).finally(next);
    };
    next();
  };
  return [b === undefined ? null : b, set];
}

export function FloatControls({ dark, onRun, onClose }: Props & { onClose: () => void }) {
  const live = useLive();
  const net = useNet();
  const audio = useAudio();
  const [bright, setBright] = useBrightness();
  const [editing, setEditing] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const cfg = live?.settings.topbar.controls ?? DEFAULTS.topbar.controls;
  const ids = cfg.items.filter((id) => BY_ID.has(id));
  const save = (patch: Partial<typeof cfg>) => ipc.setConfig({ overrides: { topbar: { controls: patch } } });
  const shown = ids.filter((id) => (id !== "wifi" || net?.wifiPresent) && (id !== "bluetooth" || net?.bluetoothPresent) && (id !== "brightness" || bright !== null || editing));

  const move = (from: string, to: string) => {
    if (from === to) return;
    const next = ids.filter((i) => i !== from);
    next.splice(next.indexOf(to), 0, from);
    save({ items: next });
  };
  // Edit mode: press on a control, release over another to put it there.
  const dragProps = (id: string) =>
    editing
      ? {
          "data-ctl": id,
          style: dragId === id ? { opacity: 0.55 } : undefined,
          onPointerDown: (e: React.PointerEvent) => {
            if ((e.target as HTMLElement).closest("[data-remove]")) return;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDragId(id);
          },
          onPointerUp: (e: React.PointerEvent) => {
            const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-ctl]")?.dataset.ctl;
            if (over) move(id, over);
            setDragId(null);
          },
          onPointerCancel: () => setDragId(null),
        }
      : undefined;

  const render = (c: Ctl): ReactNode => {
    switch (c.id) {
      case "now-playing":
        return <NowPlaying />;
      case "wifi":
        return <Wifi size={19} level={net?.wifiOn ? 3 : 0} off={net?.wifiOn === false} />;
      case "bluetooth":
        return <Bluetooth size={19} off={!net?.bluetoothOn} />;
      case "sound":
        return audio ? (
          <div className="w-full" onClick={(e) => e.stopPropagation()}>
            <GlassSlider dark={dark} label="Output volume" value={audio.muted ? 0 : audio.level} onChange={(v) => ipc.audioSet(v)} icon={<Volume size={15} level={volumeWaves(audio)} muted={audio.muted} />} />
          </div>
        ) : null;
      case "brightness":
        return bright !== null ? (
          <div className="w-full" onClick={(e) => e.stopPropagation()}>
            <GlassSlider dark={dark} label="Display brightness" value={bright / 100} onChange={setBright} icon={<Sun size={15} />} />
          </div>
        ) : (
          <span className="text-[11px] opacity-60">Brightness: not offered by this display</span>
        );
      default:
        return (
          <>
            <span className="flex size-[20px] shrink-0 items-center justify-center">{c.icon}</span>
            {c.text && <span className="text-left text-[11.5px] font-medium leading-[1.15]">{c.text}</span>}
          </>
        );
    }
  };
  const click = (c: Ctl) => {
    if (c.id === "wifi" && net) return void ipc.radioSet("wifi", !net.wifiOn).catch(() => onRun(page("ms-settings:network-wifi")));
    if (c.id === "bluetooth" && net) return void ipc.radioSet("bluetooth", !net.bluetoothOn).catch(() => onRun(page("ms-settings:bluetooth")));
    if (c.act) onRun(c.act);
  };
  const on = (c: Ctl) => (c.id === "wifi" && net?.wifiOn) || (c.id === "bluetooth" && net?.bluetoothOn);
  const missing = CATALOG.filter((c) => !ids.includes(c.id));
  return (
    <FloatFrame dark={dark} onClose={onClose} width={4 * UNIT + 3 * GAP + 2 * PAD}>
      <div className="grid grid-cols-4" style={{ gap: GAP, gridAutoRows: UNIT }}>
        {shown.map((id) => {
          const c = BY_ID.get(id)!;
          return (
            <Piece key={id} c={c} editing={editing} onRemove={() => save({ items: ids.filter((i) => i !== id) })} onClick={() => click(c)} drag={dragProps(id)}>
              {on(c) ? <span className="flex size-[34px] items-center justify-center rounded-full text-white" style={{ background: "var(--uis-accent)" }}>{render(c)}</span> : render(c)}
            </Piece>
          );
        })}
        <Piece c={{ id: "edit", label: editing ? "Done" : "Add or remove controls", size: "s" }} editing={false} onClick={() => setEditing((v) => !v)}>
          {editing ? <span className="text-[11.5px] font-semibold">Done</span> : <Plus size={19} />}
        </Piece>
      </div>
      {editing && missing.length > 0 && (
        <>
          <div className="mb-[8px] mt-[14px] text-center text-[11px] font-medium opacity-70">Click to add</div>
          <div className="grid grid-cols-4" style={{ gap: GAP, gridAutoRows: UNIT }}>
            {missing.map((c) => (
              <Piece key={c.id} c={{ ...c, size: c.size === "l" ? "m" : c.size }} editing={false} onClick={() => save({ items: [...ids, c.id] })}>
                {c.id === "now-playing" || c.id === "sound" || c.id === "brightness" ? <span className="text-[11.5px] font-medium">{c.label.split(" (")[0]}</span> : render(c)}
              </Piece>
            ))}
          </div>
        </>
      )}
      <div className="mt-[14px] flex justify-center">
        <div data-glass={15} className="flex h-[30px] items-center gap-[2px] rounded-full p-[3px]">
          {(["glass", "normal"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => save({ style: v })}
              className={`h-[24px] rounded-full px-[12px] text-[11.5px] font-medium outline-none ${cfg.style === v ? "bg-white/25" : "opacity-70 hover:opacity-100"}`}
            >
              {v === "glass" ? "Glass" : "Normal"}
            </button>
          ))}
        </div>
      </div>
    </FloatFrame>
  );
}

const KINDS: { key: keyof PrivacyState; label: string; color: string; page: string }[] = [
  { key: "microphone", label: "Microphone", color: "#FF9F0A", page: "ms-settings:privacy-microphone" },
  { key: "camera", label: "Camera", color: "#30D158", page: "ms-settings:privacy-webcam" },
  { key: "location", label: "Location", color: "#BF5AF2", page: "ms-settings:privacy-location" },
];

export function PrivacyPanel({ dark, onRun, state }: Props & { state: PrivacyState | null }) {
  const sub = dark ? "text-white/[.72]" : "text-black/[.72]";
  const used = KINDS.filter((k) => (state?.[k.key].length ?? 0) > 0);
  return (
    <div className="w-[272px] py-[8px]">
      <div className="px-[14px] pb-[4px] font-semibold">In use now</div>
      {used.length === 0 && <div className={`px-[14px] pb-[6px] text-[12px] ${sub}`}>No app is using the microphone, camera or location.</div>}
      {used.map((k) => (
        <button
          key={k.key}
          type="button"
          className="mx-[5px] flex w-[calc(100%-10px)] items-start gap-[9px] rounded-[8px] px-[9px] py-[5px] text-left outline-none hover:bg-white/[.10]"
          onClick={() => onRun({ do: "settings", page: k.page })}
        >
          <span className="mt-[5px] size-[8px] shrink-0 rounded-full" style={{ background: k.color }} />
          <span className="min-w-0">
            <span className="block text-[12.5px] font-medium">{k.label}</span>
            <span className={`block truncate text-[11.5px] ${sub}`}>{state![k.key].join(", ")}</span>
          </span>
        </button>
      ))}
      <div className={`mx-[10px] my-[5px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"}`} />
      <button type="button" className="mx-[5px] w-[calc(100%-10px)] rounded-[6px] px-[9px] py-[3px] text-left hover:bg-white/[.10]" onClick={() => onRun({ do: "settings", page: "ms-settings:privacy" })}>
        Privacy & security settings…
      </button>
    </div>
  );
}

/** The bell: Windows keeps notifications to its own notification center (apps
 *  cannot read them unless packaged with that permission), so this opens it,
 *  with its settings beside it. A glass box like the other popups. */
export function NotificationsPanel({ dark, onRun }: Props) {
  const rows: [ReactNode, string, Action][] = [
    [<Bell size={16} />, "Notification Center", sys("notifications")],
    [<Moon size={15} />, "Do Not Disturb and Notification Settings…", page("ms-settings:notifications")],
  ];
  return (
    <div className="w-[300px] px-[6px] pb-[6px] pt-[10px]">
      <div className="px-[8px] pb-[6px] font-semibold">Notifications</div>
      {rows.map(([icon, label, act]) => (
        <button key={label} type="button" onClick={() => onRun(act)} className={`flex w-full items-center gap-[10px] rounded-[8px] px-[8px] py-[5px] text-left outline-none ${dark ? "hover:bg-white/10" : "hover:bg-black/5"}`}>
          <span className="flex size-[28px] shrink-0 items-center justify-center rounded-full" style={glassIcon(false)}>
            {icon}
          </span>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
