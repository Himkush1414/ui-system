// Popup host: menus and confirmation cards (DESIGN_SPEC §3, §6). The window is
// sized to the content and sits on the system acrylic backdrop (Windows 11);
// it closes when it loses focus, on Escape, or after an item runs.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ipc, on, type PopupOpen, type PowerState } from "../lib/ipc";
import { useAudio, volumeWaves } from "../lib/shellHooks";
import { GlassSlider } from "./parts/GlassSlider";
import { Volume } from "./parts/StatusIcons";
import { applyCssVars, useLive } from "../lib/settings";
import logoUrl from "../../../assets/brand/ui-logo.svg?url";

type Action =
  | { do: "sys"; name: string }
  | { do: "settings"; page: string }
  | { do: "ui-settings" }
  | { do: "minimize" | "close"; hwnd: number }
  | { do: "quit"; hwnds: number[] }
  | { do: "reveal"; path: string }
  | { do: "confirm"; what: "restart" | "shutdown" | "signout" };

type Row =
  | { sep: true }
  | { header: string; sub?: string }
  | { label: string; action?: Action; hint?: string; disabled?: boolean };

const CONFIRM = {
  restart: { title: "Restart now?", body: "Open apps will be asked to close. Unsaved work may be lost.", button: "Restart" },
  shutdown: { title: "Shut down now?", body: "Open apps will be asked to close. Unsaved work may be lost.", button: "Shut Down" },
  signout: { title: "Sign out now?", body: "Your apps will close and you will return to the sign-in screen.", button: "Sign Out" },
} as const;

function menuFor(p: PopupOpen): Row[] {
  switch (p.kind) {
    case "system":
      return [
        { label: "About This PC", action: { do: "settings", page: "ms-settings:about" } },
        { sep: true },
        { label: "Windows Settings…", action: { do: "sys", name: "settings" } },
        { label: "UI System Settings…", action: { do: "ui-settings" } },
        { label: "Task Manager", action: { do: "sys", name: "task-manager" }, hint: "Ctrl Shift Esc" },
        { sep: true },
        { label: "Sleep", action: { do: "sys", name: "sleep" } },
        { label: "Restart…", action: { do: "confirm", what: "restart" } },
        { label: "Shut Down…", action: { do: "confirm", what: "shutdown" } },
        { sep: true },
        { label: "Lock Screen", action: { do: "sys", name: "lock" }, hint: "Win L" },
        { label: "Sign Out…", action: { do: "confirm", what: "signout" } },
      ];
    case "app": {
      const d = p.data as { name: string; hwnd: number; hwnds: number[]; exe: string | null };
      const has = d.hwnd !== 0 && d.hwnds.length > 0;
      return [
        { header: d.name },
        { sep: true },
        { label: "Minimize", action: { do: "minimize", hwnd: d.hwnd }, disabled: !has, hint: "Win ↓" },
        { label: "Close Window", action: { do: "close", hwnd: d.hwnd }, disabled: !has, hint: "Ctrl W" },
        { label: `Quit ${d.name}`, action: { do: "quit", hwnds: d.hwnds }, disabled: !has, hint: "Alt F4" },
        { sep: true },
        { label: "Show in File Explorer", action: d.exe ? { do: "reveal", path: d.exe } : undefined, disabled: !d.exe },
        { label: "Task Manager", action: { do: "sys", name: "task-manager" } },
      ];
    }
    case "battery": {
      const b = p.data as PowerState;
      const left =
        b.secondsLeft && !b.pluggedIn
          ? `${Math.floor(b.secondsLeft / 3600)}:${String(Math.floor((b.secondsLeft % 3600) / 60)).padStart(2, "0")} remaining`
          : undefined;
      return [
        { header: `Battery ${b.percent ?? "–"}%`, sub: b.charging ? "Charging" : b.pluggedIn ? "Plugged in" : left },
        { sep: true },
        { label: `Power Source: ${b.pluggedIn ? "Power Adapter" : "Battery"}`, disabled: true },
        { label: `Energy Saver: ${b.saver ? "On" : "Off"}`, disabled: true },
        { sep: true },
        { label: "Battery Settings…", action: { do: "settings", page: "ms-settings:batterysaver" } },
        { label: "Power & Sleep…", action: { do: "settings", page: "ms-settings:powersleep" } },
      ];
    }
    default:
      return [];
  }
}

async function run(a: Action) {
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
  }
}

export default function Popup() {
  const live = useLive();
  const [p, setP] = useState<PopupOpen | null>(null);
  const [confirm, setConfirm] = useState<keyof typeof CONFIRM | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const openRef = useRef<PopupOpen | null>(null);
  openRef.current = p;

  useEffect(() => {
    if (live) applyCssVars(live.settings);
  }, [live?.settings]);

  const close = useCallback(() => {
    const cur = openRef.current;
    if (!cur) return;
    setP(null);
    setConfirm(null);
    ipc.popupClose(cur.kind, cur.opener);
  }, []);

  useEffect(() => {
    const show = (o: PopupOpen | null) => {
      if (!o) return;
      setConfirm(null);
      setP(o);
    };
    // The event carries the request; popup_take also clears it, and catches a
    // request sent before this view was listening.
    const un = on<PopupOpen>("popup-open", () => ipc.popupTake().then(show));
    ipc.popupTake().then(show);
    const blur = () => close();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("blur", blur);
    window.addEventListener("keydown", key);
    return () => {
      un.then((f) => f());
      window.removeEventListener("blur", blur);
      window.removeEventListener("keydown", key);
    };
  }, [close]);

  // Measure, then place the window next to the opener; follow later size
  // changes (content that loads asynchronously, a menu that grows).
  const place = useCallback(() => {
    const cur = openRef.current;
    const el = box.current;
    if (!cur || !el) return;
    const w = Math.ceil(el.offsetWidth);
    const h = Math.ceil(el.offsetHeight);
    const [ax, ay, aw, ah] = cur.anchor;
    const [mw, mh] = cur.monitor;
    let x: number, y: number;
    if (confirmRef.current) {
      x = (mw - w) / 2;
      y = mh * 0.3;
    } else if (cur.opener.startsWith("dock")) {
      x = ax + aw / 2 - w / 2;
      y = ay - h - 10;
    } else {
      x = ax;
      y = ay + ah + 3;
    }
    x = Math.max(6, Math.min(mw - w - 6, x));
    y = Math.max(4, Math.min(mh - h - 4, y));
    const dark = document.documentElement.dataset.theme !== "light";
    ipc.popupShow(x, y, w, h, dark);
  }, []);
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;

  useLayoutEffect(() => {
    if (!p || !box.current) return;
    place();
    const ro = new ResizeObserver(() => place());
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [p, confirm, place]);

  if (!p) return null;
  const dark = document.documentElement.dataset.theme !== "light";
  const fill = p.backdrop ? (dark ? "rgba(36,36,38,.42)" : "rgba(246,246,248,.5)") : dark ? "rgba(40,40,42,.96)" : "rgba(246,246,248,.97)";

  return (
    <div
      ref={box}
      className={`absolute left-0 top-0 select-none ${dark ? "text-white/90" : "text-black/85"}`}
      style={{ width: "max-content", background: fill, fontSize: 13.5 * (live?.settings.appearance.textScale ?? 1) }}
    >
      {confirm ? (
        <Confirm
          what={confirm}
          dark={dark}
          onCancel={close}
          onOk={() => {
            ipc.action(confirm);
            close();
          }}
        />
      ) : p.kind === "volume" ? (
        <SoundPanel dark={dark} onRun={(a) => (run(a), close())} />
      ) : (
        <Menu rows={menuFor(p)} dark={dark} onRun={(a) => (a.do === "confirm" ? setConfirm(a.what) : (run(a), close()))} />
      )}
    </div>
  );
}

function Menu({ rows, dark, onRun }: { rows: Row[]; dark: boolean; onRun: (a: Action) => void }) {
  const [hi, setHi] = useState(-1);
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
            <span className="flex-1 whitespace-nowrap">{r.label}</span>
            {r.hint && <span className={`whitespace-nowrap text-[12px] ${active ? "text-white/75" : dark ? "text-white/40" : "text-black/40"}`}>{r.hint}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Confirm({ what, dark, onCancel, onOk }: { what: keyof typeof CONFIRM; dark: boolean; onCancel: () => void; onOk: () => void }) {
  const c = CONFIRM[what];
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => ok.current?.focus(), []);
  return (
    <div className="flex w-[326px] flex-col items-center px-[22px] pb-[18px] pt-[22px] text-center">
      <img src={logoUrl} width={56} height={56} alt="" draggable={false} />
      <div className="mt-[12px] text-[14px] font-bold">{c.title}</div>
      <div className={`mt-[4px] text-[12px] leading-[1.35] ${dark ? "text-white/65" : "text-black/60"}`}>{c.body}</div>
      <div className="mt-[16px] flex w-full gap-[8px]">
        <Btn onClick={onCancel} dark={dark}>
          Cancel
        </Btn>
        <Btn onClick={onOk} primary dark={dark} r={ok}>
          {c.button}
        </Btn>
      </div>
    </div>
  );
}

function Btn(props: { children: ReactNode; onClick: () => void; primary?: boolean; dark: boolean; r?: React.Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={props.r}
      type="button"
      onClick={props.onClick}
      className={`h-[28px] flex-1 rounded-[8px] text-[13px] font-medium outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-white/40 ${
        props.primary ? "text-white" : props.dark ? "bg-white/[.14]" : "bg-black/[.07]"
      }`}
      style={props.primary ? { background: "var(--uis-accent)" } : undefined}
    >
      {props.children}
    </button>
  );
}

function SoundPanel({ dark, onRun }: { dark: boolean; onRun: (a: Action) => void }) {
  const a = useAudio();
  if (!a) return <div className="h-[120px] w-[286px]" />;
  const muted = a.muted || a.level <= 0.001;
  return (
    <div className="w-[286px] pb-[5px] pt-[10px]">
      <div className="flex items-baseline justify-between px-[14px]">
        <span className="font-semibold">Sound</span>
        <span className={`text-[12px] tabular-nums ${dark ? "text-white/50" : "text-black/45"}`}>{muted ? "Muted" : `${Math.round(a.level * 100)}%`}</span>
      </div>
      <div className="px-[14px] pb-[10px] pt-[8px]">
        <GlassSlider
          dark={dark}
          label="Output volume"
          value={a.muted ? 0 : a.level}
          onChange={(v) => ipc.audioSet(v)}
          icon={
            <button type="button" aria-label={muted ? "Unmute" : "Mute"} className="pointer-events-auto flex" onPointerDown={(e) => e.stopPropagation()} onClick={() => ipc.audioSet(undefined, !a.muted)}>
              <Volume size={15} level={volumeWaves(a)} muted={muted} />
            </button>
          }
        />
      </div>
      <div className={`mx-[10px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"}`} />
      <div className="px-[14px] pb-[2px] pt-[7px]">
        <div className={`text-[11.5px] font-semibold ${dark ? "text-white/50" : "text-black/45"}`}>Output</div>
        <div className="mt-[3px] flex items-center gap-[8px]">
          <span className="flex size-[22px] items-center justify-center rounded-full text-white" style={{ background: "var(--uis-accent)" }}>
            <Volume size={13} level={2} />
          </span>
          <span className="truncate">{a.device || "Default output"}</span>
        </div>
      </div>
      <div className={`mx-[10px] mt-[7px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"}`} />
      <Menu rows={[{ label: "Sound Settings…", action: { do: "settings", page: "ms-settings:sound" } }]} dark={dark} onRun={onRun} />
    </div>
  );
}
