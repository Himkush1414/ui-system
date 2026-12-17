// Menu rows and the real actions behind them, shared by every popup.
import { useEffect, useState } from "react";
import { ipc, type Pin } from "../../lib/ipc";

export type Action =
  | { do: "sys"; name: string }
  | { do: "settings"; page: string }
  | { do: "ui-settings" }
  | { do: "minimize" | "close"; hwnd: number }
  | { do: "quit"; hwnds: number[] }
  | { do: "reveal"; path: string }
  | { do: "activate"; hwnd: number }
  | { do: "launch"; target: string }
  | { do: "show-all" | "hide"; hwnds: number[] }
  | { do: "pin"; pin: Pin }
  | { do: "unpin"; key: string }
  | { do: "empty-trash" }
  | { do: "confirm"; what: "restart" | "shutdown" | "signout" };

export type Row =
  | { sep: true }
  | { header: string; sub?: string }
  | { label: string; action?: Action; hint?: string; disabled?: boolean; mark?: "check" | "dot" };

export async function run(a: Action) {
  switch (a.do) {
    case "sys":
      return ipc.action(a.name);
    case "settings":
      return ipc.openSettingsPage(a.page);
    case "ui-settings":
      return ipc.openUiSettings();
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
    case "unpin": {
      const pins = (await ipc.config()).pinned ?? [];
      await ipc.setConfig({ pinned: pins.filter((p) => p.key !== a.key) });
      return;
    }
    case "empty-trash":
      return ipc.recycleEmpty();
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
  return (
    <div className="py-[5px]" style={{ minWidth: 248 }} onMouseLeave={() => setHi(-1)}>
      {rows.map((r, i) => {
        if ("sep" in r) return <div key={i} className={`mx-[10px] my-[5px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"}`} />;
        if ("header" in r)
          return (
            <div key={i} className="px-[14px] pb-[3px] pt-[4px]">
              <div className="font-semibold">{r.header}</div>
              {r.sub && <div className={`text-[12px] ${dark ? "text-white/55" : "text-black/50"}`}>{r.sub}</div>}
            </div>
          );
        const active = hi === i && !r.disabled && !!r.action;
        return (
          <div
            key={i}
            className={`mx-[5px] flex h-[24px] items-center gap-6 rounded-[6px] px-[9px] ${r.disabled ? (dark ? "text-white/35" : "text-black/35") : ""}`}
            style={{ background: active ? "var(--uis-accent)" : undefined, color: active ? "#fff" : undefined }}
            onMouseEnter={() => setHi(i)}
            onClick={() => r.action && !r.disabled && onRun(r.action)}
          >
            {marks && <span className="-mr-[14px] w-[10px] shrink-0 text-center text-[11px] leading-none">{r.mark === "check" ? "✓" : r.mark === "dot" ? "◆" : ""}</span>}
            <span className="max-w-[360px] flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{r.label}</span>
            {r.hint && <span className={`whitespace-nowrap text-[12px] ${active ? "text-white/75" : dark ? "text-white/40" : "text-black/40"}`}>{r.hint}</span>}
          </div>
        );
      })}
    </div>
  );
}
