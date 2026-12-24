// How the eyes take a click or the mouse coming near (lib/poke.ts): they look
// there, give a little, blink; after many fast clicks they are dizzy for a few
// seconds. Only looks: nothing here takes a click or waits for one.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { DEMO } from "../../lib/ipc";
import { EASE } from "../../lib/motion";
import { lastPoint, lastPoke, listen, toward, type Spot } from "../../lib/poke";
import type { Mood } from "./Closed";

export type Take = { look: [number, number] | null; mood: Mood | null; closed: boolean; dizzy: boolean };
const NONE: Take = { look: null, mood: null, closed: false, dizzy: false };
const asked = DEMO && new URLSearchParams(location.search).get("pose") === "dizzy";

export function Reactive({ on, children }: { on: boolean; children: (t: Take) => ReactNode }) {
  const el = useRef<HTMLSpanElement>(null);
  const poked = useSyncExternalStore(listen, lastPoke);
  const point = useSyncExternalStore(listen, lastPoint);
  const [take, setTake] = useState<Take>(asked ? { ...NONE, dizzy: true, look: [0.7, 0.4] } : NONE);
  const first = useRef(poked?.id ?? 0);
  const box = () => {
    const r = el.current?.getBoundingClientRect();
    return r && r.width ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
  };
  useEffect(() => {
    if (!on || !poked) return;
    // What is left of it: the notch may have opened or closed meanwhile.
    const left = poked.until - performance.now();
    if (poked.dizzy ? left < 300 : poked.id === first.current) return;
    first.current = poked.id;
    const b = box();
    if (!b) return;
    const timers: number[] = [];
    const later = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms));
    if (poked.dizzy) {
      let a = 0;
      setTake({ look: [0, 0], mood: "calm", closed: false, dizzy: true });
      const t = window.setInterval(() => {
        a += 0.9;
        setTake((v) => ({ ...v, look: [+Math.cos(a).toFixed(2), +Math.sin(a).toFixed(2)] }));
      }, 110);
      const sway = el.current?.animate(
        [0, -8, 8, -7, 6, -5, 4, -2, 0].map((d, i) => ({ transform: `rotate(${d}deg) translateX(${(d * 0.12).toFixed(2)}px)`, offset: i / 8, easing: "ease-in-out" })),
        { duration: left },
      );
      // Shakes it off with a blink.
      later(left - 140, () => (clearInterval(t), setTake({ ...NONE, closed: true })));
      later(left, () => setTake(NONE));
      return () => (clearInterval(t), sway?.cancel(), timers.forEach(clearTimeout), setTake(NONE));
    }
    const look = toward(poked.at, b);
    setTake({ look, mood: "surprised", closed: false, dizzy: false });
    el.current?.animate([{ transform: "none" }, { transform: "scale(1.07, .84)", offset: 0.3, easing: EASE.spring }, { transform: "none" }], { duration: 340, easing: EASE.out });
    later(330, () => setTake({ look, mood: null, closed: true, dizzy: false }));
    later(465, () => setTake({ look, mood: null, closed: false, dizzy: false }));
    later(1100, () => setTake(NONE));
    return () => timers.forEach(clearTimeout);
  }, [poked, on]);
  const near: Spot | null = on && point && !take.look ? (box() && toward(point, box()!)) : null;
  return (
    <span ref={el} data-dizzy={take.dizzy || undefined} className="relative block shrink-0" style={{ transformOrigin: "50% 90%" }}>
      {children(near ? { ...take, look: near } : take)}
      {take.dizzy && <Stars />}
    </span>
  );
}

/** Three small lights that go round the head. */
function Stars() {
  return (
    <svg aria-hidden viewBox="0 0 34 24" className="pointer-events-none absolute inset-0 size-full overflow-visible">
      {[0, 1, 2].map((i) => (
        <g key={i} style={{ animation: `uis-buddy-orbit 1050ms linear ${-i * 350}ms infinite` }}>
          <path d="M0-1.9Q.3-.3 1.9 0 .3.3 0 1.9-.3.3-1.9 0-.3-.3 0-1.9z" transform="translate(17 2.6)" fill="var(--n-accent)" />
        </g>
      ))}
    </svg>
  );
}
