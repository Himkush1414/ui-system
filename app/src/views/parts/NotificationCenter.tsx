// The right-edge panel (like macOS's Notification Center): rest the cursor at
// the right edge and it slides out; move away and it goes. Notifications (what
// Windows lets an unpackaged app do: open Windows' own list and settings), a
// month calendar, clocks in a few cities and Now Playing. All real: no made-up
// events or weather.

import { APP_NAME } from "../../lib/brand";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ipc } from "../../lib/ipc";
import type { Action } from "./menu";
import { NowPlaying } from "./Controls";
import { glassIcon } from "./Panels";

const sys = (name: string): Action => ({ do: "sys", name });
const page = (p: string): Action => ({ do: "settings", page: p });

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

function Widget({ title, children, dark, className = "" }: { title?: string; children: ReactNode; dark: boolean; className?: string }) {
  return (
    <section
      className={`rounded-[var(--uis-card-r,12px)] p-[12px] ${className}`}
      style={{
        background: dark ? "linear-gradient(180deg, rgba(255,255,255,.12), rgba(255,255,255,.06) 40%)" : "linear-gradient(180deg, rgba(255,255,255,.75), rgba(255,255,255,.5) 40%)",
        boxShadow: `inset 0 1px 0 ${dark ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.95)"}, inset 0 0 0 1px ${dark ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.05)"}`,
      }}
    >
      {title && <div className="mb-[8px] text-[11.5px] font-semibold uppercase tracking-[.04em] opacity-[.72]">{title}</div>}
      {children}
    </section>
  );
}

function Calendar({ dark }: { dark: boolean }) {
  const now = useNow(60_000);
  const [shift, setShift] = useState(0);
  const first = new Date(now.getFullYear(), now.getMonth() + shift, 1);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  // Weeks start on the locale's first day (Monday in most places).
  const loc = new Intl.Locale(navigator.language) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } };
  const firstDay = (loc.getWeekInfo?.() ?? loc.weekInfo)?.firstDay ?? 1; // 1 = Monday … 7 = Sunday
  const lead = (first.getDay() - (firstDay % 7) + 7) % 7;
  const names = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 7 + ((firstDay % 7) + i)).toLocaleDateString(undefined, { weekday: "narrow" }));
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const isToday = (d: number) => shift === 0 && d === now.getDate();
  const btn = `flex size-[22px] items-center justify-center rounded-full ${dark ? "hover:bg-white/10" : "hover:bg-black/5"}`;
  return (
    <Widget dark={dark}>
      <div className="mb-[6px] flex items-center">
        <div className="flex-1 text-[13px] font-semibold">
          {first.toLocaleDateString(undefined, { month: "long" })} <span className="opacity-[.72]">{first.getFullYear()}</span>
        </div>
        <button type="button" aria-label="Previous month" className={btn} onClick={() => setShift(shift - 1)}>
          ‹
        </button>
        <button type="button" aria-label="This month" className={`${btn} w-auto px-[6px] text-[11px]`} onClick={() => setShift(0)}>
          Today
        </button>
        <button type="button" aria-label="Next month" className={btn} onClick={() => setShift(shift + 1)}>
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-[2px] text-center text-[11.5px] tabular-nums">
        {names.map((n, i) => (
          <div key={`h${i}`} className="pb-[2px] text-[10.5px] font-semibold opacity-[.72]">
            {n}
          </div>
        ))}
        {cells.map((d, i) => (
          <div key={i} className="flex h-[24px] items-center justify-center">
            {d && (
              <span className="flex size-[22px] items-center justify-center rounded-full" style={isToday(d) ? { background: "var(--uis-accent)", color: "#fff", fontWeight: 700 } : undefined}>
                {d}
              </span>
            )}
          </div>
        ))}
      </div>
    </Widget>
  );
}

const CITIES: [string, string][] = [
  ["London", "Europe/London"],
  ["New York", "America/New_York"],
  ["Tokyo", "Asia/Tokyo"],
];

function Clocks({ dark }: { dark: boolean }) {
  const now = useNow(1000);
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const fmt = (tz: string) => now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: tz });
  const dayDiff = (tz: string) => {
    const d = (z: string) => new Date(now.toLocaleString("en-US", { timeZone: z })).getDate();
    const diff = d(tz) - d(here);
    return diff === 0 ? "Today" : diff > 0 || diff < -20 ? "Tomorrow" : "Yesterday";
  };
  return (
    <Widget dark={dark}>
      <div className="text-[30px] font-semibold leading-none tabular-nums">{now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</div>
      <div className="mt-[4px] text-[12px] opacity-[.72]">{now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</div>
      <div className="mt-[10px] grid grid-cols-3 gap-[6px]">
        {CITIES.filter(([, tz]) => tz !== here).map(([name, tz]) => (
          <div key={tz} className="min-w-0">
            <div className="truncate text-[11px] opacity-[.72]">{name}</div>
            <div className="text-[14px] font-semibold tabular-nums">{fmt(tz)}</div>
            <div className="text-[10px] opacity-[.72]">{dayDiff(tz)}</div>
          </div>
        ))}
      </div>
    </Widget>
  );
}

/** Quick notes: one plain-text note, saved as you type (a moment after the
 *  last key) and when the panel closes. */
function Notes({ dark }: { dark: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const [saved, setSaved] = useState(true);
  const latest = useRef("");
  const timer = useRef(0);
  useEffect(() => {
    void ipc.notesRead().then((t) => {
      latest.current = t;
      setText(t);
    });
    return () => {
      // Closing the panel: save what is still waiting.
      if (timer.current) {
        clearTimeout(timer.current);
        void ipc.notesWrite(latest.current);
      }
    };
  }, []);
  const change = (t: string) => {
    latest.current = t;
    setText(t);
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      void ipc.notesWrite(latest.current).then(() => setSaved(true));
    }, 400);
  };
  return (
    <Widget title="Notes" dark={dark}>
      <textarea
        value={text ?? ""}
        disabled={text === null}
        onChange={(e) => change(e.target.value)}
        maxLength={60000}
        rows={5}
        aria-label="Quick notes"
        placeholder="Jot something down…"
        spellCheck
        className={`block w-full resize-none rounded-[8px] px-[8px] py-[6px] text-[13px] leading-[1.4] outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] ${dark ? "bg-black/20 placeholder:text-white/40" : "bg-white/60 placeholder:text-black/40"}`}
      />
      <div className="mt-[4px] text-right text-[10.5px] opacity-[.6]" aria-live="polite">
        {saved ? "Saved on this PC" : "Saving…"}
      </div>
    </Widget>
  );
}

export function NotificationCenter({ dark, onRun, notes = false }: { dark: boolean; onRun: (a: Action) => void; notes?: boolean }) {
  const row = `flex w-full items-center gap-[10px] rounded-[var(--uis-row-r,8px)] px-[6px] py-[5px] text-left outline-none ${dark ? "hover:bg-white/10" : "hover:bg-black/5"}`;
  return (
    <div className="flex w-[340px] flex-col gap-[10px] p-[10px]">
      <Clocks dark={dark} />
      <Widget title="Notifications" dark={dark}>
        <div className="mb-[6px] text-[12px] leading-[1.35] opacity-[.72]">Windows shows notifications only in its own list; {APP_NAME} can open it for you.</div>
        <button type="button" className={row} onClick={() => onRun(sys("notifications"))}>
          <span className="flex size-[28px] shrink-0 items-center justify-center rounded-full" style={glassIcon(false)}>
            <svg width="15" height="15" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
              <path d="M10 2.5a5 5 0 0 0-5 5v3.2L3.6 13.4A.9.9 0 0 0 4.4 15h11.2a.9.9 0 0 0 .8-1.6L15 10.7V7.5a5 5 0 0 0-5-5Zm-2 13.5a2 2 0 0 0 4 0H8Z" />
            </svg>
          </span>
          <span>Open Notification Center</span>
        </button>
        <button type="button" className={row} onClick={() => onRun(page("ms-settings:notifications"))}>
          <span className="flex size-[28px] shrink-0 items-center justify-center rounded-full" style={glassIcon(false)}>
            <svg width="15" height="15" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
              <path d="M15.5 12.8A6.5 6.5 0 0 1 7.2 4.5a6.5 6.5 0 1 0 8.3 8.3Z" />
            </svg>
          </span>
          <span>Do Not Disturb and Settings…</span>
        </button>
      </Widget>
      <Calendar dark={dark} />
      <Widget title="Now Playing" dark={dark} className="h-[112px] py-0 pt-[10px]">
        <div className="h-[80px]">
          <NowPlaying />
        </div>
      </Widget>
      {notes && <Notes dark={dark} />}
    </div>
  );
}
