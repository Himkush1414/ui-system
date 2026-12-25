// The small parts every page of the notch is made of.
import type { NotchShape } from "../../lib/notch";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ipc, on, type DragCard, type DragWhat, type KeptName } from "../../lib/ipc";
import { useIcon } from "../../lib/icons";
import { HOLD_MS, glide, intent, letGo, wheelBy } from "../../lib/strip";
import { dragCard, inTime, lifted as goes, type CardLook } from "./dragCard";
import { Icon, type IconName } from "../parts/Icon";

export const ring = "outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]";
export const soft = "bg-[color-mix(in_srgb,currentColor_9%,transparent)]";
export const softer = "hover:bg-[color-mix(in_srgb,currentColor_12%,transparent)]";

/** What a page may ask of the notch it is in. */
export const Host = createContext<{
  dark: boolean;
  /** Stay open (a drag, typing), whatever the cursor does. */
  hold: (on: boolean) => void;
  close: () => void;
  reduce: boolean;
  /** Batteries of connected devices may be shown. */
  wireless?: boolean;
  /** The outlines of this notch: open at its largest, and closed. */
  shapes?: { open: NotchShape; closed: NotchShape };
}>({ dark: true, hold: () => {}, close: () => {}, reduce: false });
export const useHost = () => useContext(Host);

export function Tile({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <div className={`soft-16 bg-[color-mix(in_srgb,currentColor_8%,transparent)] ${className}`}>{children}</div>;
}

export function RoundButton({ icon, children, label, onClick, disabled, size = 32, iconSize, solid, on, fill }: { icon?: IconName; children?: ReactNode; label: string; onClick: () => void; disabled?: boolean; size?: number; iconSize?: number; solid?: boolean; on?: boolean; fill?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex shrink-0 items-center justify-center rounded-full transition-[background,opacity,transform] duration-150 active:scale-[.92] disabled:opacity-30 ${ring} ${solid ? "bg-[var(--uis-accent-fill)] text-white" : softer} ${on ? "text-[var(--n-accent)]" : ""}`}
      style={{ width: size, height: size }}
    >
      {icon ? <Icon name={icon} size={iconSize ?? Math.round(size * 0.56)} fill={fill ?? on} /> : children}
    </button>
  );
}

export function Chip({ children, on, onClick, label }: { children: ReactNode; on?: boolean; onClick: () => void; label?: string }) {
  return (
    <button type="button" aria-label={label} aria-pressed={on} onClick={onClick} className={`h-[24px] shrink-0 whitespace-nowrap rounded-full px-[10px] text-[12.5px] font-medium transition-colors ${ring} ${on ? "bg-[color-mix(in_srgb,currentColor_20%,transparent)]" : `opacity-75 ${softer}`}`}>
      {children}
    </button>
  );
}

export function Solid({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`shrink-0 rounded-full bg-[var(--uis-accent-fill)] px-[14px] py-[6px] text-[12.5px] font-semibold text-white transition-transform active:scale-[.97] disabled:opacity-40 ${ring}`}>
      {children}
    </button>
  );
}

/** A page with nothing to show, or one that asks first. */
export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-[6px] px-[30px] text-center">
      <span className="mb-[2px] opacity-70">
        <Icon name={icon} size={30} />
      </span>
      <span className="text-[13.5px] font-semibold">{title}</span>
      {children && <span className="max-w-[400px] text-[12.5px] leading-[1.45] opacity-75">{children}</span>}
      {action && <span className="mt-[6px]">{action}</span>}
    </div>
  );
}

export function AppIcon({ source, size, name }: { source: string; size: number; name?: string }) {
  const url = useIcon(source);
  return url ? <img src={url} alt={name ?? ""} width={size} height={size} draggable={false} className="block shrink-0" /> : <span className="block shrink-0 rounded-[28%] bg-current opacity-20" style={{ width: size, height: size }} />;
}

/** One line, or several. The notch never takes the keyboard by itself: a
 *  click into a field asks for it, leaving the field gives it back. */
export function Field({ value, onChange, onEnter, placeholder, label, icon, area, focus }: { value: string; onChange: (v: string) => void; onEnter?: () => void; placeholder: string; label?: string; icon?: IconName; area?: boolean; focus?: boolean }) {
  const { hold } = useHost();
  const el = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const take = useCallback(() => {
    hold(true);
    void ipc.notchKeyboard(true).then(() => el.current?.focus());
  }, [hold]);
  const mine = useRef(false);
  useEffect(() => {
    if (focus) take();
    return () => {
      if (!mine.current) return;
      hold(false);
      void ipc.notchKeyboard(false);
    };
  }, [focus, hold, take]);
  const props = {
    ref: el,
    value,
    placeholder,
    "aria-label": label ?? placeholder,
    spellCheck: false,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    onPointerDown: take,
    onFocus: () => {
      mine.current = true;
      hold(true);
    },
    onBlur: () => {
      mine.current = false;
      hold(false);
      void ipc.notchKeyboard(false);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && onEnter && !(area && e.shiftKey)) {
        e.preventDefault();
        onEnter();
      } else if (e.key === "Escape") {
        e.stopPropagation();
        el.current?.blur();
      }
    },
  };
  const look = `min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-current placeholder:opacity-70 select-text`;
  if (area) return <textarea {...props} className={`uis-scroll size-full resize-none leading-[1.5] ${look}`} />;
  return (
    <div className={`flex h-[34px] min-w-0 flex-1 items-center gap-[8px] soft-10 px-[11px] focus-within:ring-2 focus-within:ring-[var(--uis-accent)] ${soft}`}>
      {icon && (
        <span className="opacity-70">
          <Icon name={icon} size={16} />
        </span>
      )}
      <input {...props} type="text" className={look} />
    </div>
  );
}

/** A thin line with a round knob; drag, wheel or arrow keys. */
/** `wheel` false: it changes only by pressing it or by its keys. */
export function LineSlider({ value, onChange, label, accent, wheel = true }: { value: number; onChange: (v: number) => void; label: string; accent?: boolean; wheel?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const v = Math.min(1, Math.max(0, value));
  const at = (x: number) => {
    const r = track.current?.getBoundingClientRect();
    if (r) onChange(Math.min(1, Math.max(0, (x - r.left - 7) / (r.width - 14))));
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
      data-wheel={wheel || undefined}
      className={`relative h-[20px] min-w-0 flex-1 rounded-full ${ring}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e.clientX);
      }}
      // Only a press that began here: not a drag that passes over it.
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && at(e.clientX)}
      onWheel={(e) => wheel && onChange(Math.min(1, Math.max(0, v + (e.deltaY < 0 ? 0.02 : -0.02))))}
      onKeyDown={(e) => {
        const d = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key];
        if (d) onChange(Math.min(1, Math.max(0, v + d)));
      }}
    >
      <span className="absolute left-0 right-0 top-[8px] h-[4px] rounded-full bg-current opacity-20" />
      <span className="absolute left-0 top-[8px] h-[4px] rounded-full" style={{ background: accent ? "var(--n-accent)" : "currentColor", width: `calc(7px + (100% - 14px) * ${v})` }} />
      <span className="absolute top-[3px] size-[14px] rounded-full bg-white shadow-[var(--lift-1)]" style={{ left: `calc((100% - 14px) * ${v})` }} />
    </div>
  );
}

/** A list the person keeps (kept.rs): read once, shared by every monitor's
 *  notch, saved shortly after a change. */
export function useKept<T>(name: KeptName, empty: T, valid: (v: unknown) => v is T): [T, (v: T, atOnce?: boolean) => void, boolean] {
  const [value, setValue] = useState<T>(empty);
  const [ready, setReady] = useState(false);
  const own = useRef(0);
  const latest = useRef<T | null>(null);
  const flush = useCallback(() => {
    clearTimeout(own.current);
    own.current = 0;
    if (latest.current !== null) void ipc.keep(name, latest.current).catch(() => {});
    latest.current = null;
  }, [name]);
  useEffect(() => {
    const read = () =>
      void ipc
        .kept<T>(name)
        .then((v) => {
          if (!own.current && valid(v)) setValue(v);
          setReady(true);
        })
        .catch(() => setReady(true));
    read();
    const un = on<string>("kept-changed", (n) => n === name && read());
    return () => {
      flush();
      void un.then((f) => f());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, flush]);
  const save = useCallback(
    (v: T, atOnce = false) => {
      setValue(v);
      latest.current = v;
      clearTimeout(own.current);
      // Typing is written a moment later; a drop at once: other parts show it too.
      if (atOnce) flush();
      else own.current = window.setTimeout(flush, 350);
    },
    [flush],
  );
  return [value, save, ready];
}

/** Press and move: drag something out of the notch into another app. A plain
 *  click stays a click. */
export function useDragOut() {
  const { hold, reduce } = useHost();
  const from = useRef<{ x: number; y: number; el: Element; card: Promise<DragCard | null> } | null>(null);
  const dragged = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const start = (what: () => DragWhat, look: () => CardLook) => ({
    onPointerDown: (e: React.PointerEvent) => {
      dragged.current = false;
      if (e.button === 0) from.current = { x: e.clientX, y: e.clientY, el: e.currentTarget, card: dragCard(look()) };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const f = from.current;
      if (!f || !(e.buttons & 1) || Math.hypot(e.clientX - f.x, e.clientY - f.y) < 6) return;
      from.current = null;
      dragged.current = true;
      hold(true);
      void sendOut(what(), f.card, f.el, reduce, setError).finally(() => hold(false));
    },
    onPointerUp: () => (from.current = null),
    onClickCapture: (e: React.MouseEvent) => {
      if (dragged.current) e.stopPropagation();
    },
  });
  return { start, error };
}

async function sendOut(what: DragWhat, card: Promise<DragCard | null>, el: Element | null, reduce: boolean, fail: (e: string | null) => void) {
  const back = goes(el, reduce);
  try {
    back(await ipc.dragOut(what, await inTime(card)));
    fail(null);
  } catch (x) {
    back("none");
    fail(String(x));
  }
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const shapes = document.documentElement.dataset.shapes === "on";
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative h-[20px] w-[34px] shrink-0 rounded-full transition-colors duration-150 disabled:opacity-40 ${ring} ${on ? "bg-[var(--uis-accent)]" : "bg-[color-mix(in_srgb,currentColor_26%,transparent)]"}`}>
      {shapes && <span aria-hidden className={`absolute top-1/2 -translate-y-1/2 text-[9px] font-bold leading-none text-white ${on ? "left-[7px]" : "right-[6px]"}`}>{on ? "I" : "O"}</span>}
      <span className="absolute left-[2px] top-[2px] size-[16px] rounded-full bg-white shadow-[var(--lift-1)] transition-transform duration-150" style={{ transform: on ? "translateX(14px)" : undefined }} />
    </button>
  );
}

/** A sideways list that is pulled with the mouse, glides a little, and takes
 *  the wheel (also with Shift, or sideways). Its items may still be dragged
 *  out: held for a moment first, or pulled up or down out of the list. */
export function useStrip() {
  const { hold, reduce } = useHost();
  const el = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState<string | number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const press = useRef<{ x: number; y: number; at: number; left: number; what: null | (() => DragWhat); el: Element | null; card: Promise<DragCard | null> | null; mode: "wait" | "scroll"; track: { x: number; t: number }[] } | null>(null);
  const pending = useRef<{ key: string | number; what: () => DragWhat; look: () => CardLook; el: Element } | null>(null);
  const moved = useRef(false);
  const timer = useRef(0);
  const frame = useRef(0);
  const stop = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      cancelAnimationFrame(frame.current);
    },
    [],
  );
  const settle = () => {
    clearTimeout(timer.current);
    press.current = null;
    setLifted(null);
  };
  const end = (e: React.PointerEvent) => {
    const p = press.current;
    settle();
    if (p?.mode !== "scroll" || reduce || e.type !== "pointerup") return;
    let v = -letGo(p.track, e.timeStamp);
    let last = performance.now();
    const step = (t: number) => {
      const g = glide(v, Math.min(50, Math.max(0, t - last)));
      last = t;
      v = g.v;
      if (el.current) el.current.scrollLeft += g.dx;
      frame.current = v ? requestAnimationFrame(step) : 0;
    };
    if (v) frame.current = requestAnimationFrame(step);
  };
  const list = {
    ref: el,
    "data-wheel": true,
    onPointerDown: (e: React.PointerEvent) => {
      stop();
      moved.current = false;
      const it = pending.current;
      pending.current = null;
      // A finger scrolls the list by itself; fields keep their own presses.
      if (e.button !== 0 || e.pointerType === "touch" || (e.target as HTMLElement).closest("input, textarea, [role=slider]")) return;
      press.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, left: el.current?.scrollLeft ?? 0, what: it?.what ?? null, el: it?.el ?? null, card: it ? dragCard(it.look()) : null, mode: "wait", track: [] };
      if (it) timer.current = window.setTimeout(() => press.current?.mode === "wait" && setLifted(it.key), HOLD_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const p = press.current;
      if (!p || !el.current) return;
      if (!(e.buttons & 1)) return settle();
      const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
      if (p.mode === "wait") {
        const w = intent({ dx, dy, held: e.timeStamp - p.at, scrolls: el.current.scrollWidth > el.current.clientWidth + 1, items: !!p.what });
        if (w === "wait") return;
        moved.current = true;
        clearTimeout(timer.current);
        if (w === "item") {
          const what = p.what!;
          press.current = null;
          hold(true);
          setLifted(null);
          void sendOut(what(), p.card!, p.el, reduce, setError).finally(() => hold(false));
          return;
        }
        p.mode = "scroll";
        el.current.setPointerCapture(e.pointerId);
      }
      el.current.scrollLeft = p.left - dx;
      p.track = [...p.track.slice(-20), { x: e.clientX, t: e.timeStamp }];
    },
    onPointerUp: end,
    onPointerCancel: end,
    onClickCapture: (e: React.MouseEvent) => {
      // The end of a pull is no click.
      if (!moved.current) return;
      moved.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
    onWheel: (e: React.WheelEvent) => {
      stop();
      // Sideways it scrolls by itself.
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.currentTarget.scrollLeft += wheelBy(e, e.currentTarget.clientWidth);
    },
  };
  /** For one item: what it is when it is dragged out. */
  const item = (key: string | number, what: () => DragWhat, look: () => CardLook) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button === 0) pending.current = { key, what, look, el: e.currentTarget };
    },
    style: { transform: lifted === key ? "scale(.95)" : undefined, opacity: lifted === key ? 0.8 : undefined, transition: "transform 140ms ease, opacity 140ms ease" },
  });
  return { list, item, error };
}
