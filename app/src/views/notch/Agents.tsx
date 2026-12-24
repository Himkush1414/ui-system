// Which Claude Code projects are at work, for developers; off by default and
// not in the Store build. Names and times only (agents.rs): asked while this
// page is on screen, kept nowhere.
import { useEffect, useRef, useState } from "react";
import { ipc, type Agents } from "../../lib/ipc";
import { keep, projectsOf, summary, when, type Project } from "../../lib/agents";
import { setOverride } from "../../lib/settings";
import { Empty, RoundButton, Solid, Tile, ring, useHost } from "./ui";

const EVERY_MS = 5000;
const keyOf = (p: Project) => `${p.place}/${p.name}`;

/** Lit and turning while something changes, a quiet ring while nothing does. */
function Pulse({ active, size }: { active: boolean; size: number }) {
  const { reduce } = useHost();
  const color = active ? "#30c965" : "currentColor";
  return (
    <span aria-hidden className="relative block shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 48 48" className="absolute inset-0 size-full" fill="none" strokeWidth={3} strokeLinecap="round">
        <circle cx={24} cy={24} r={20} stroke={color} strokeOpacity={active ? 0.22 : 0.26} />
        {active && <g style={{ transformOrigin: "24px 24px", animation: reduce ? undefined : "uis-turn 2.8s linear infinite" }}><path d="M24 4a20 20 0 0 1 17.3 10" stroke={color} /><path d="M24 44a20 20 0 0 1-17.3-10" stroke={color} strokeOpacity={0.55} /></g>}
        <circle cx={24} cy={24} r={active ? 8 : 5.5} fill={color} fillOpacity={active ? 1 : 0.5} style={{ transition: reduce ? undefined : "r 320ms var(--ease-out), fill-opacity 320ms ease" }} />
      </svg>
    </span>
  );
}

export function AgentsPage({ on }: { on: boolean }) {
  const { reduce } = useHost();
  const [seen, setSeen] = useState<{ a: Agents; at: number } | null>(null);
  const [, tick] = useState(0);
  const [shown, setShown] = useState<string | null>(null);
  const [way, setWay] = useState(1);
  const drag = useRef<number | null>(null);
  const wheeled = useRef(0);
  useEffect(() => {
    if (!on) return setSeen(null);
    let alive = true, t = 0;
    const look = () => void ipc.agents().then((a) => alive && setSeen({ a, at: Date.now() }), () => {}).finally(() => alive && (t = window.setTimeout(look, EVERY_MS)));
    look();
    const clock = window.setInterval(() => tick((x) => x + 1), 1000);
    return () => ((alive = false), clearTimeout(t), clearInterval(clock));
  }, [on]);
  if (!on)
    return (
      <Empty icon="agents" title="Agents is off" action={<Solid onClick={() => setOverride(["notch", "agents", "on"], true)}>Turn it on</Solid>}>
        For developers: your Claude Code projects, by the names of its session folders and when they last changed. What is in them is never read, and nothing is kept.
      </Empty>
    );
  if (!seen) return null;
  const all = projectsOf(seen.a, (Date.now() - seen.at) / 1000);
  if (!all.length)
    return (
      <Empty icon="agents" title="No projects lately">
        {seen.a.running ? "Claude is running, but no project of Claude Code has changed in the last 12 hours." : "None has changed in the last 12 hours."}
      </Empty>
    );
  const at = keep(shown, all), p = all[at], sum = summary(all);
  const go = (to: number) => {
    const i = (to + all.length) % all.length;
    setWay(to < at ? -1 : 1);
    setShown(keyOf(all[i]));
  };
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-[14px]">
      <div className="flex min-h-0 flex-col">
        <span className="text-[21px] font-semibold leading-[1.2] tracking-[-.02em]">{sum.title}</span>
        <span className="text-[12.5px] opacity-75" aria-live="polite">{sum.text}</span>
        <div role="listbox" aria-label="Projects" className="uis-scroll -mx-[6px] mt-[8px] min-h-0 flex-1 overflow-y-auto">
          {all.map((x, i) => (
            <button key={keyOf(x)} type="button" role="option" aria-selected={i === at} onClick={() => go(i)} className={`flex h-[30px] w-full items-center gap-[9px] soft-8 px-[8px] text-left text-[12.5px] ${ring} ${i === at ? "bg-[color-mix(in_srgb,currentColor_13%,transparent)] font-medium" : "hover:bg-[color-mix(in_srgb,currentColor_7%,transparent)]"}`}>
              <span aria-label={x.active ? "active" : "idle"} role="img" className="size-[7px] shrink-0 rounded-full" style={{ background: x.active ? "#30c965" : "currentColor", opacity: x.active ? 1 : 0.35 }} />
              <span className="min-w-0 flex-1 truncate">{x.name}</span>
              <span className="shrink-0 text-[11.5px] font-normal tabular-nums opacity-70">{when(x.ago)}</span>
            </button>
          ))}
        </div>
      </div>
      <Tile className="relative flex min-h-0 touch-none flex-col items-center justify-center overflow-hidden px-[16px]">
        <div
          data-card
          className="flex w-full flex-1 flex-col items-center justify-center"
          onPointerDown={(e) => (drag.current = e.clientX)}
          onPointerUp={(e) => {
            const d = drag.current === null ? 0 : e.clientX - drag.current;
            drag.current = null;
            if (Math.abs(d) > 36) go(at + (d < 0 ? 1 : -1));
          }}
          onPointerCancel={() => (drag.current = null)}
          onWheel={(e) => {
            if (all.length < 2) return;
            // Here it turns to the next project, not to the next page.
            e.stopPropagation();
            const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (Math.abs(d) < 8 || Date.now() - wheeled.current < 320) return;
            wheeled.current = Date.now();
            go(at + (d > 0 ? 1 : -1));
          }}
        >
          <div key={keyOf(p)} className="flex w-full flex-col items-center" style={{ ["--way" as string]: way, animation: reduce ? undefined : "uis-notch-page 300ms var(--ease-out) both" }}>
            <Pulse active={p.active} size={54} />
            <span className="mt-[10px] max-w-full truncate text-[17px] font-semibold tracking-[-.01em]">{p.name}</span>
            <span className="max-w-full truncate text-[12.5px] opacity-75">{p.active ? "Active" : "Idle"}, changed {when(p.ago)}{p.place ? `, in ${p.place}` : ""}</span>
          </div>
        </div>
        {all.length > 1 && (
          <div className="flex h-[30px] shrink-0 items-center gap-[10px]">
            <RoundButton icon="left" label="Project before" size={24} iconSize={12} onClick={() => go(at - 1)} />
            <span className="text-[11.5px] tabular-nums opacity-70">{at + 1} of {all.length}</span>
            <RoundButton icon="right" label="Next project" size={24} iconSize={12} onClick={() => go(at + 1)} />
          </div>
        )}
        <p className="shrink-0 pb-[8px] text-center text-[11.5px] leading-[1.3] opacity-65">Idle can also mean it waits for you: that cannot be seen from outside.</p>
      </Tile>
    </div>
  );
}
