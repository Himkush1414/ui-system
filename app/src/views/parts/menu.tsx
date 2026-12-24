// Menu rows and the real actions behind them, shared by every popup.
import React, { useEffect, useState } from "react";
import { cycleTarget } from "../../lib/cycle";
import { ipc, type Pin } from "../../lib/ipc";

export type Action =
  | { do: "sys"; name: string }
  | { do: "settings"; page: string }
  | { do: "ui-settings" }
  /** The big switch: Off restores Windows and closes every overlay. */
  | { do: "uis-off" }
  | { do: "minimize" | "close"; hwnd: number }
  | { do: "quit"; hwnds: number[] }
  | { do: "reveal"; path: string }
  | { do: "activate"; hwnd: number }
  /** A browser profile's windows: the first, or the one after `fg` if it is one of them. */
  | { do: "cycle"; hwnds: number[]; fg: number | null }
  | { do: "launch"; target: string }
  | { do: "show-all" | "hide"; hwnds: number[] }
  | { do: "pin"; pin: Pin }
  | { do: "unpin"; key: string }
  /** Per-app dock icon size: grow or shrink by `by`; 0 resets. */
  | { do: "icon-scale"; key: string; by: number }
  | { do: "confirm"; what: "restart" | "shutdown" | "signout" };

export type Row =
  | { sep: true }
  | { header: string; sub?: string }
  /** A card (a browser profile): picture and name, then the rows up to `cardEnd`. */
  | { card: { name: string; sub?: string; picture: string | null } }
  | { cardEnd: true }
  | { label: string; action?: Action; hint?: string; disabled?: boolean; mark?: "check" | "dot"; picture?: string | null };

export async function run(a: Action) {
  switch (a.do) {
    case "sys":
      return ipc.action(a.name);
    case "settings":
      return ipc.openSettingsPage(a.page);
    case "ui-settings":
      return ipc.openUiSettings();
    case "uis-off":
      return ipc.setEnabled(false);
    case "minimize":
      return ipc.minimize(a.hwnd);
    case "close":
      return ipc.close(a.hwnd);
    case "quit":
      for (const h of a.hwnds) await ipc.close(h);
      return;
    case "reveal":
      return ipc.reveal(a.path);
    case "activate":
      return ipc.activate(a.hwnd);
    case "cycle": {
      const h = cycleTarget(a.hwnds, a.fg);
      return h === undefined ? undefined : ipc.activate(h);
    }
    case "launch":
      return ipc.launch(a.target);
    case "show-all":
      // Oldest first, so the most recent window ends up in front.
      for (const h of [...a.hwnds].reverse()) await ipc.activate(h).catch(() => {});
      return;
    case "hide":
      for (const h of a.hwnds) await ipc.minimize(h).catch(() => {});
      return;
    case "pin": {
      const pins = (await ipc.config()).pinned ?? [];
      if (!pins.some((p) => p.key === a.pin.key)) await ipc.setConfig({ pinned: [...pins, a.pin] });
      return;
    }
    case "icon-scale": {
      const cfg = await ipc.config();
      const cur = ((cfg.overrides as { dock?: { appScale?: Record<string, number> } } | undefined)?.dock?.appScale ?? {})[a.key] ?? 1;
      const v = a.by === 0 ? 1 : Math.max(0.7, Math.min(1.3, Math.round((cur + a.by) * 100) / 100));
      await ipc.setConfig({ overrides: { dock: { appScale: { [a.key]: v } } } });
      return;
    }
    case "unpin": {
      const pins = (await ipc.config()).pinned ?? [];
      await ipc.setConfig({ pinned: pins.filter((p) => p.key !== a.key) });
      return;
    }
  }
}

export function Menu({ rows, dark, onRun }: { rows: Row[]; dark: boolean; onRun: (a: Action) => void }) {
  const [hi, setHi] = useState(-1);
  const marks = rows.some((r) => "label" in r && r.mark);
  const actionable = rows.map((r, i) => ("label" in r && r.action && !r.disabled ? i : -1)).filter((i) => i >= 0);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const pos = actionable.indexOf(hi);
        const next = e.key === "ArrowDown" ? actionable[(pos + 1) % actionable.length] : actionable[(pos - 1 + actionable.length) % actionable.length];
        setHi(next ?? -1);
      } else if (e.key === "Enter" && hi >= 0) {
        const r = rows[hi];
        if ("label" in r && r.action) onRun(r.action);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const row = (r: Row, i: number) => {
        if ("card" in r || "cardEnd" in r) return null;
        if ("sep" in r) return <div key={i} className={`mx-[10px] my-[5px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"}`} />;
        if ("header" in r)
          return (
            <div key={i} className="px-[14px] pb-[3px] pt-[4px]">
              <div className="font-semibold">{r.header}</div>
              {r.sub && <div className={`text-[12.5px] ${dark ? "text-white/[.72]" : "text-black/[.72]"}`}>{r.sub}</div>}
            </div>
          );
        const active = hi === i && !r.disabled && !!r.action;
        return (
          <div
            key={i}
            className={`mx-[5px] flex h-[24px] items-center gap-6 rounded-[var(--uis-row-r,6px)] px-[9px] ${r.disabled ? (dark ? "text-white/35" : "text-black/35") : ""}`}
            style={{ background: active ? "var(--uis-accent-fill)" : undefined, color: active ? "#fff" : undefined }}
            onMouseEnter={() => setHi(i)}
            onClick={() => r.action && !r.disabled && onRun(r.action)}
          >
            {marks && <span className="-mr-[14px] w-[10px] shrink-0 text-center text-[11.5px] leading-none">{r.mark === "check" ? "✓" : r.mark === "dot" ? "◆" : ""}</span>}
            {r.picture !== undefined && <Picture src={r.picture} size={16} className="-mr-[16px]" />}
            <span className="max-w-[360px] flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{r.label}</span>
            {r.hint && <span className={`whitespace-nowrap text-[12.5px] ${active ? "text-white/75" : dark ? "text-white/40" : "text-black/40"}`}>{r.hint}</span>}
          </div>
        );
  };
  // Cards group the rows between `card` and `cardEnd`.
  const out: React.ReactNode[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!("card" in r)) {
      out.push(row(r, i));
      continue;
    }
    const inner: React.ReactNode[] = [];
    let j = i + 1;
    for (; j < rows.length && !("cardEnd" in rows[j]); j++) inner.push(row(rows[j], j));
    out.push(
      <div key={`card${i}`} className={`mx-[6px] my-[4px] rounded-[var(--uis-card-r,10px)] pb-[4px] ${dark ? "bg-white/[.07]" : "bg-black/[.045]"}`}>
        <div className="flex items-center gap-[9px] px-[10px] pb-[3px] pt-[7px]">
          <Picture src={r.card.picture} size={26} />
          <div className="min-w-0">
            <div className="truncate font-semibold leading-[1.2]">{r.card.name}</div>
            {r.card.sub && <div className={`text-[11.5px] leading-[1.2] ${dark ? "text-white/[.72]" : "text-black/[.72]"}`}>{r.card.sub}</div>}
          </div>
        </div>
        {inner}
      </div>,
    );
    i = j;
  }
  return (
    <div className="py-[5px]" style={{ minWidth: 248 }} onMouseLeave={() => setHi(-1)}>
      {out}
    </div>
  );
}

/** A profile picture (round); a neutral circle when the profile has none. */
function Picture({ src, size, className = "" }: { src: string | null | undefined; size: number; className?: string }) {
  return src ? (
    <img src={src} width={size} height={size} alt="" draggable={false} className={`shrink-0 rounded-full ${className}`} />
  ) : (
    <span className={`shrink-0 rounded-full bg-current opacity-25 ${className}`} style={{ width: size, height: size }} />
  );
}
