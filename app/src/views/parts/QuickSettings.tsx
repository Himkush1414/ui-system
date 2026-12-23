// Right-click on an empty part of the dock or the top bar: the few settings
// people change most, where the thing itself is. The rest is a click away in
// Settings. Every change shows at once, so the panel stays open.
import { DOCK_STYLES } from "../../lib/dock";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAME } from "../../lib/brand";
import { ipc } from "../../lib/ipc";
import { setOverride, type Settings } from "../../lib/settings";
import { GlassSlider } from "./GlassSlider";

type Props = { s: Settings; dark: boolean; onClose: () => void };
const ring = "outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]";

function Line({ label, children, off }: { label: string; children: ReactNode; off?: boolean }) {
  return (
    <div inert={off} className={`flex min-h-[32px] items-center justify-between gap-[18px] px-[14px] ${off ? "opacity-40" : ""}`}>
      <span className="whitespace-nowrap">{label}</span>
      {children}
    </div>
  );
}
function Switch({ on, onChange, label, dark }: { on: boolean; onChange: (v: boolean) => void; label: string; dark: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-[20px] w-[34px] shrink-0 rounded-full transition-colors duration-150 ${ring}`} style={{ background: on ? "var(--uis-accent)" : dark ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.16)" }}>
      <span className="absolute left-[2px] top-[2px] size-[16px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.3)] transition-transform duration-150" style={{ transform: on ? "translateX(14px)" : undefined }} />
    </button>
  );
}
function Choice<T extends string>({ value, options, onChange, label, dark }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; dark: boolean }) {
  return (
    <span role="radiogroup" aria-label={label} className={`flex rounded-[9px] p-[2px] ${dark ? "bg-white/10" : "bg-black/[.06]"}`}>
      {options.map(([v, name]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={`h-[22px] rounded-[7px] px-[9px] text-[12px] font-medium ${ring} ${v === value ? (dark ? "bg-white/20" : "bg-white shadow-[0_1px_2px_rgba(0,0,0,.18)]") : "opacity-70 hover:opacity-100"}`}>
          {name}
        </button>
      ))}
    </span>
  );
}
/** Saved at most every 90 ms while it moves, and where it ends. */
function Slide({ value, min, max, onChange, label, dark }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string; dark: boolean }) {
  const [v, setV] = useState(value);
  const last = useRef(0);
  const timer = useRef(0);
  useEffect(() => {
    if (!timer.current) setV(value);
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const save = (x: number) => {
    timer.current = 0;
    last.current = performance.now();
    onChange(x);
  };
  return (
    <span className="w-[150px]">
      <GlassSlider
        label={label}
        dark={dark}
        height={18}
        value={(v - min) / (max - min)}
        onChange={(f) => {
          const x = Math.round((min + f * (max - min)) * 100) / 100;
          setV(x);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => save(x), Math.max(0, 90 - (performance.now() - last.current)));
        }}
      />
    </span>
  );
}
function Panel({ title, page, dark, onClose, children }: { title: string; page: string; dark: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <div className="w-[318px] pb-[7px] pt-[8px]" role="dialog" aria-label={`${title}, quick settings`}>
      <div className="px-[14px] pb-[4px] font-semibold">{title}</div>
      {children}
      <div className={`mx-[10px] my-[5px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"}`} />
      <button
        type="button"
        onClick={() => {
          void ipc.settingsJump(page, "");
          onClose();
        }}
        className={`mx-[5px] flex h-[26px] w-[calc(100%-10px)] items-center rounded-[var(--uis-row-r,6px)] px-[9px] text-left hover:bg-[var(--uis-accent-fill)] hover:text-white ${ring}`}
      >
        All {title.toLowerCase()} settings…
      </button>
    </div>
  );
}

export function DockQuick({ s, dark, onClose }: Props) {
  const d = s.dock;
  const set = (k: string[], v: unknown) => void setOverride(["dock", ...k], v);
  return (
    <Panel title="Dock" page="dock" dark={dark} onClose={onClose}>
      <Line label={d.away.on ? "Hidden until the screen edge" : "Hide"}>
        <Switch dark={dark} label="Hide the dock" on={d.away.on} onChange={(v) => (set(["away", "on"], v), onClose())} />
      </Line>
      <Line label="Position">
        <Choice dark={dark} label="Position" value={d.position} options={[["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]]} onChange={(v) => (set(["position"], v), onClose())} />
      </Line>
      {/* More of them than one line holds. */}
      <div className="px-[14px] pb-[5px] pt-[6px]">
        <div className="pb-[5px]">Style</div>
        <div role="radiogroup" aria-label="Style" className={`grid grid-cols-3 gap-[2px] rounded-[9px] p-[2px] ${dark ? "bg-white/10" : "bg-black/[.06]"}`}>
          {DOCK_STYLES.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={x.id === d.style} title={x.hint} onClick={() => set(["style"], x.id)} className={`h-[24px] min-w-0 truncate rounded-[7px] px-[4px] text-[12px] font-medium ${x.id === "window" ? "col-span-2" : ""} ${ring} ${x.id === d.style ? (dark ? "bg-white/20" : "bg-white shadow-[0_1px_2px_rgba(0,0,0,.18)]") : "opacity-70 hover:opacity-100"}`}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <Line label="Icon size">
        <Slide dark={dark} label="Icon size" min={3.5} max={10} value={d.iconSizeVh} onChange={(v) => set(["iconSizeVh"], v)} />
      </Line>
      <Line label="Glass">
        <Slide dark={dark} label="Glass, from clear to tinted" min={0} max={1} value={d.opacity} onChange={(v) => set(["opacity"], v)} />
      </Line>
      <Line label="Magnification">
        <Switch dark={dark} label="Magnification" on={d.magnification.enabled} onChange={(v) => set(["magnification", "enabled"], v)} />
      </Line>
      <Line label="Mark open apps">
        <Switch dark={dark} label="Mark open apps" on={d.showRunningDots} onChange={(v) => set(["showRunningDots"], v)} />
      </Line>
      <Line label="Recycle Bin">
        <Switch dark={dark} label="Recycle Bin" on={d.showTrash} onChange={(v) => set(["showTrash"], v)} />
      </Line>
    </Panel>
  );
}

export function TopBarQuick({ s, dark, onClose }: Props) {
  const b = s.topbar;
  const set = (k: string[], v: unknown) => void setOverride(["topbar", ...k], v);
  return (
    <Panel title="Top bar" page="topbar" dark={dark} onClose={onClose}>
      <Line label={b.away.on ? "Hidden until the top edge" : "Hide"}>
        <Switch dark={dark} label="Hide the top bar" on={b.away.on} onChange={(v) => (set(["away", "on"], v), onClose())} />
      </Line>
      <Line label="Style">
        <Choice dark={dark} label="Style of the top bar" value={b.look} options={[["plain", "Plain"], ["window", "Window"]]} onChange={(v) => set(["look"], v)} />
      </Line>
      {b.look === "window" ? (
        <Line label="Drag tabs and signs">
          <button type="button" onClick={() => (void ipc.broadcast("topbar-edit", true), onClose())} className={`h-[24px] rounded-[7px] bg-[var(--uis-accent-fill)] px-[11px] text-[12px] font-semibold text-white hover:brightness-110 ${ring}`}>Arrange</button>
        </Line>
      ) : <Line label="Icons">
        <Choice dark={dark} label="Where the icons are" value={b.mode === "left" ? "left" : "macbook"} options={[["macbook", "Both sides"], ["left", "Left"]]} onChange={(v) => set(["mode"], v)} />
      </Line>}
      {b.look === "window" ? (
        <Line label="Tabs of open apps">
          <Switch dark={dark} label="Tabs of open apps" on={b.window.tabs} onChange={(v) => set(["window", "tabs"], v)} />
        </Line>
      ) : <Line label="Active app's name">
        <Switch dark={dark} label="Active app's name" on={b.showAppName} onChange={(v) => set(["showAppName"], v)} />
      </Line>}
      <Line label="Background">
        <Switch dark={dark} label="Background" on={b.background} onChange={(v) => set(["background"], v)} />
      </Line>
      <Line label="Date">
        <Switch dark={dark} label="Date" on={b.clock.showDate} onChange={(v) => set(["clock", "showDate"], v)} />
      </Line>
      <Line label="Seconds">
        <Switch dark={dark} label="Seconds" on={b.clock.showSeconds} onChange={(v) => set(["clock", "showSeconds"], v)} />
      </Line>
      <Line label={`${APP_NAME} icon`}>
        <Switch dark={dark} label={`${APP_NAME} icon`} on={b.showUiSystem} onChange={(v) => set(["showUiSystem"], v)} />
      </Line>
    </Panel>
  );
}
