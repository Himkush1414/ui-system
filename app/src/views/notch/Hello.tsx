// The start of the notch, whatever its type: for a moment the battery (on a laptop) and the
// time, then "hello", written by hand. The word is one line of our own drawing;
// no font is in it.
import { useLayoutEffect, useRef } from "react";
import { livingLogo } from "../../lib/brand";
import type { PowerState } from "../../lib/ipc";
import { clock, dateText } from "../../lib/notch";
import type { Settings } from "../../lib/settings";
import { useClock } from "../../lib/shellHooks";

/** How long each part takes (ms): battery and time, the notch grows, the pen
 *  writes, the word stays. */
export const GREET = { first: 1000, grow: 190, write: 2100, stay: 380 };

const WORD =
  "M9 41.5C17 38 27.5 25.5 29.5 14.5C30.6 8 25.8 6.2 24 13C22 21 21.6 32 21 42.5C22 34 27.5 26 32.8 26.4C37.8 26.8 35 35.5 35.8 39.2C36.5 43.2 41.5 42.6 45 39C50.5 34.5 58 32 57 27.4C56 22.6 47 25 47.3 33.8C47.6 42.5 57 43.8 63 38C70 31.5 77.5 20.5 77.3 12.3C77 6 70.8 7.2 70.3 15.5C69.8 24.5 69.3 33 70.8 38C72.3 43.2 79 42 83 37C89.5 30.5 97.3 20.5 97.2 12.3C97 6 90.7 7.2 90.2 15.5C89.7 24.5 89.2 33 90.7 38C92.2 43.2 98.5 41.5 101.5 36C103.5 30.8 107.5 26.6 112.5 26.8C119.5 27.2 122.3 33.2 119.7 38.2C117 43.3 108.3 43 106.5 37C105.2 32.3 107.8 27.6 112.5 26.8C116 31.2 123.5 31 130 26.8";

export function BatteryRing({ power, size, label }: { power: PowerState; size: number; label?: boolean }) {
  const part = Math.max(0, Math.min(100, power.percent ?? 0));
  const low = part <= 20 && !power.charging;
  const color = power.charging || power.pluggedIn ? "#34d06f" : low ? "#ff5d52" : "currentColor";
  return (
    <span className="flex items-center" style={{ gap: size * 0.32 }}>
      <svg role="img" aria-label={`Battery ${part} %${power.charging ? ", charging" : ""}`} width={size} height={size} viewBox="0 0 20 20" className="block shrink-0" fill="none">
        <circle cx={10} cy={10} r={8} stroke={color} strokeOpacity={0.24} strokeWidth={2.1} />
        <circle cx={10} cy={10} r={8} stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeDasharray={`${(part / 100) * 50.27} 50.27`} transform="rotate(-90 10 10)" />
        <path d="M10.9 5.4L6.9 10.7H9.7L9.1 14.6 13.1 9.3H10.3z" fill={color} fillOpacity={power.charging || power.pluggedIn ? 1 : 0.8} />
      </svg>
      {label && <span className="font-medium tabular-nums">{part}%</span>}
    </span>
  );
}

/** The first moment: what the notch has to say before the word. */
export function Greeting({ n, power, k, onNeed }: { n: Settings["notch"]; power: PowerState | null; k: number; onNeed: (px: number) => void }) {
  const now = useClock(false);
  const el = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => void onNeed(Math.ceil((el.current?.offsetWidth ?? 0) + 34 * k)), [k, onNeed, now, power]);
  return (
    <span className="flex size-full items-center justify-center">
    <span ref={el} className="flex items-center whitespace-nowrap" style={{ gap: 11 * k, fontSize: 13 * k }}>
      {n.helloLogo && <img src={livingLogo(false)} width={22 * k} height={22 * k} alt="" draggable={false} />}
      {power?.hasBattery && power.percent !== null && <BatteryRing power={power} size={15 * k} label />}
      <span className="font-semibold tabular-nums">{clock(now, { hours: n.clock.hours })}</span>
      <span className="opacity-75">{dateText(now, "short")}</span>
    </span>
    </span>
  );
}

/** `writes`: the pen moves now; `still`: the whole word, for a picture. */
export function Hello({ writes, still }: { writes: boolean; still?: boolean }) {
  return (
    <svg role="img" aria-label="hello" viewBox="0 0 139 52" className="block h-full w-full" preserveAspectRatio="xMidYMid meet" fill="none">
      <path d={WORD} pathLength={1} stroke="currentColor" strokeWidth={3.7} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 1.2" style={{ strokeDashoffset: writes ? undefined : still ? 0 : 1.02, animation: writes ? `uis-notch-write ${GREET.write}ms var(--ease-pen) ${GREET.grow}ms both` : undefined }} />
    </svg>
  );
}
