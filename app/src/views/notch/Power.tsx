// The power menu on the Controls page, and the five seconds before anything
// happens. Whatever takes the countdown off the screen (Cancel, Esc, the notch
// closing, an error) also calls it off: it only runs while it can be seen.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { ipc } from "../../lib/ipc";
import { countdown, POWER, powerOf, WAIT_MS, type PowerId } from "../../lib/power";
import { Icon } from "../parts/Icon";
import { ring, soft, softer, useHost } from "./ui";

/** Starts the countdown for one of them, from any page (Pages.tsx). */
export const PowerAsk = createContext<(id: PowerId) => void>(() => {});
export const usePowerAsk = () => useContext(PowerAsk);

export function PowerMenu({ onBack }: { onBack: () => void }) {
  const ask = usePowerAsk();
  const { reduce } = useHost();
  const [first, ...rest] = POWER;
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => void back.current?.focus({ preventScroll: true }), []);
  return (
    <div role="group" aria-label="Power" className="grid h-full grid-cols-2 grid-rows-[1.15fr_1fr_1fr] gap-[8px]" style={reduce ? undefined : { animation: "uis-notch-pop 200ms var(--ease-move) both" }} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onBack())}>
      <span className="col-span-2 flex min-w-0 gap-[8px]">
        <button type="button" onClick={() => ask(first.id)} className={`flex min-w-0 flex-1 items-center gap-[11px] soft-13 bg-[#c8322b] px-[14px] text-left text-white transition-[background,transform] duration-150 hover:bg-[#d63a30] active:scale-[.98] ${ring}`}>
          <Icon name={first.icon} size={21} />
          <span className="text-[13.5px] font-semibold">{first.label}</span>
        </button>
        <button ref={back} type="button" aria-label="Back to the controls" title="Back" onClick={onBack} className={`flex w-[44px] shrink-0 items-center justify-center soft-13 transition-transform active:scale-[.95] ${soft} ${softer} ${ring}`}>
          <Icon name="close" size={16} />
        </button>
      </span>
      {rest.map((p) => (
        <button key={p.id} type="button" onClick={() => ask(p.id)} className={`flex min-h-0 min-w-0 items-center gap-[10px] soft-13 px-[13px] text-left transition-transform duration-150 active:scale-[.97] ${soft} ${softer} ${ring}`}>
          <Icon name={p.icon} size={18} />
          <span className="truncate text-[12.5px] font-medium">{p.label}</span>
        </button>
      ))}
    </div>
  );
}

const ROUND = 2 * Math.PI * 34;

export function Countdown({ id, onDone }: { id: PowerId; onDone: () => void }) {
  const p = powerOf(id);
  const { hold, close, reduce } = useHost();
  const [left, setLeft] = useState(WAIT_MS / 1000);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const over = useRef(false);
  const strong = id === "shutdown" || id === "restart" || id === "signout";
  const go = () => {
    if (over.current) return;
    over.current = true;
    hold(false);
    ipc.action(id).then(
      () => {
        ipc.orbNote(true);
        onDone();
        close();
      },
      (e) => (ipc.orbNote(false), setError(String(e))),
    );
  };
  const stop = () => {
    over.current = true;
    ipc.orbNote(false);
    onDone();
  };
  const now = useRef(go);
  now.current = go;
  const off = useRef(stop);
  off.current = stop;
  useEffect(() => {
    over.current = false;
    cancel.current?.focus({ preventScroll: true });
    // The notch stays open under it, wherever the cursor goes.
    hold(true);
    const start = Date.now();
    let last = start;
    const t = window.setInterval(() => {
      if (over.current) return;
      const at = Date.now();
      const c = countdown(at - start, at - last);
      last = at;
      if (c === "cancel") off.current();
      else if (c === "go") now.current();
      else setLeft(c.left);
    }, 100);
    return () => {
      clearInterval(t);
      over.current = true;
      hold(false);
    };
  }, [hold]);
  return (
    <div role="alertdialog" aria-modal="true" aria-label={`${p.doing} in five seconds`} aria-describedby="power-note" className="absolute inset-0 z-10 flex items-center justify-center gap-[26px] px-[24px]" style={reduce ? undefined : { animation: "uis-notch-pop 220ms var(--ease-move) both" }} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), stop())}>
      <span className="relative flex size-[92px] shrink-0 items-center justify-center" style={{ color: strong ? "#ff5a4f" : "var(--n-accent)" }}>
        <svg viewBox="0 0 80 80" aria-hidden className="absolute inset-0 -rotate-90" fill="none" strokeWidth={5} strokeLinecap="round" stroke="currentColor">
          <circle cx={40} cy={40} r={34} strokeOpacity={0.2} />
          {!error && <circle cx={40} cy={40} r={34} strokeDasharray={ROUND} style={reduce ? { strokeDashoffset: ROUND * (1 - left / 5) } : { ["--round" as string]: ROUND, animation: `uis-power-round ${WAIT_MS}ms linear both` }} />}
        </svg>
        {error ? <Icon name="close" size={30} /> : <span key={left} aria-live="assertive" className="text-[34px] font-semibold tabular-nums leading-none">{left}</span>}
      </span>
      <span className="min-w-0 max-w-[300px]">
        <span className="block text-[17px] font-semibold tracking-[-.01em]">{error ? "That did not work" : p.doing}</span>
        <span id="power-note" className="mt-[3px] block text-[12.5px] leading-[1.4] opacity-80">{error ?? p.note}</span>
        <span className="mt-[13px] flex gap-[8px]">
          <button ref={cancel} type="button" onClick={stop} className={`h-[34px] rounded-full bg-[color-mix(in_srgb,currentColor_20%,transparent)] px-[20px] text-[13.5px] font-semibold transition-transform hover:bg-[color-mix(in_srgb,currentColor_28%,transparent)] active:scale-[.96] ${ring}`}>
            {error ? "Close" : "Cancel"}
          </button>
          {!error && (
            <button type="button" onClick={go} className={`h-[34px] rounded-full px-[16px] text-[13.5px] font-medium opacity-80 transition-[opacity,transform] hover:opacity-100 active:scale-[.96] ${softer} ${ring}`}>
              {p.label} now
            </button>
          )}
        </span>
      </span>
    </div>
  );
}
