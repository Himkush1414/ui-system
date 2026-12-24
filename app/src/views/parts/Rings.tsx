// A battery as a ring around what it belongs to: this PC, headphones, a mouse.
// It draws itself when something connects and closes its gap when it leaves.
// Only shown, never changed: nothing here connects or pairs (wireless.rs).
import { useEffect, useRef, useState } from "react";
import { ipc, on as listen, type PowerState, type Wireless } from "../../lib/ipc";
import { cellsOf, saysOf, shownNow, type Cell, type Shown } from "../../lib/batteries";
import { useHost } from "../notch/ui";
import { Icon } from "./Icon";

const GONE_MS = 380;
/** What is connected. Off: nothing is asked. */
export function useWireless(on: boolean): Wireless[] | null {
  const [w, setW] = useState<Wireless[] | null>(null);
  useEffect(() => {
    let alive = true;
    void ipc.wireless(on).then((x) => alive && setW(x), () => {});
    if (!on) return () => void (alive = false);
    const un = listen<Wireless[]>("wireless-changed", (x) => alive && setW(x));
    return () => ((alive = false), void un.then((f) => f()));
  }, [on]);
  return w;
}
/** Every battery, and for a moment the ones that just left. */
export function useCells(power: PowerState | null, on: boolean, own = true): Shown[] {
  const wireless = useWireless(on);
  const [shown, setShown] = useState<Shown[]>([]);
  useEffect(() => {
    setShown((before) => shownNow(before.filter((c) => !c.gone), cellsOf(own ? power : null, on ? (wireless ?? []) : [])));
    const t = window.setTimeout(() => setShown((s) => (s.some((c) => c.gone) ? s.filter((c) => !c.gone) : s)), GONE_MS);
    return () => clearTimeout(t);
  }, [power, wireless, on, own]);
  return shown;
}

const LENGTH = 2 * Math.PI * 17;
/** `gap`: the room to the next one; it goes with the ring. */
export function Ring({ cell, size, gap = 0, reduce }: { cell: Cell & { gone?: boolean }; size: number; gap?: number; reduce: boolean }) {
  const { percent, gone = false } = cell;
  // From nothing to what it is, once it is there.
  const [there, setThere] = useState(reduce);
  const raf = useRef(0);
  useEffect(() => {
    raf.current = requestAnimationFrame(() => (raf.current = requestAnimationFrame(() => setThere(true))));
    return () => cancelAnimationFrame(raf.current);
  }, []);
  const on = there && !gone;
  const color = cell.good ? "#30c965" : cell.low ? "#ff5d52" : "currentColor";
  const ms = reduce ? 0 : GONE_MS;
  return (
    <span role="img" aria-label={saysOf(cell)} title={saysOf(cell)} data-ring={cell.id} data-gone={gone || undefined} className="inline-flex shrink-0 items-center justify-center overflow-visible" style={{ width: on ? size : 0, marginRight: on ? gap : 0, height: size, opacity: on ? 1 : 0, transform: on ? undefined : "scale(.6)", transition: `width ${ms}ms var(--ease-move), margin ${ms}ms var(--ease-move), opacity ${ms * 0.7}ms ease, transform ${ms}ms var(--ease-move)` }}>
      <span className="relative block shrink-0" style={{ width: size, height: size }}>
        <svg aria-hidden viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" fill="none" strokeWidth={size < 22 ? 4.4 : 3.4} strokeLinecap="round">
          <circle cx={20} cy={20} r={17} stroke={color} strokeOpacity={0.24} />
          {percent !== null && <circle cx={20} cy={20} r={17} stroke={color} strokeDasharray={`${on ? Math.max(0.02, percent / 100) * LENGTH : 0} ${LENGTH}`} style={{ transition: reduce ? undefined : "stroke-dasharray 700ms var(--ease-out), stroke 300ms ease" }} />}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center"><Icon name={cell.charging ? "bolt" : cell.icon} size={Math.round(size * (size < 22 ? 0.56 : 0.5))} fill={cell.charging} /></span>
      </span>
    </span>
  );
}

/** The rings of what is connected, small, in a row; nothing at all without any. */
export function Around({ size, most = 3 }: { size: number; most?: number }) {
  const { wireless, reduce } = useHost();
  const cells = useCells(null, !!wireless, false);
  if (!cells.length) return null;
  return <span data-aside className="flex items-center">{cells.slice(0, most).map((c, i) => <Ring key={c.id} cell={c} size={size} gap={i < Math.min(most, cells.length) - 1 ? size * 0.4 : 0} reduce={reduce} />)}</span>;
}
