// Popup host: menus and confirmation cards (DESIGN_SPEC §3, §6). The window is
// sized to the content and sits on the system acrylic backdrop (Windows 11);
// it closes when it loses focus, on Escape, or after an item runs.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { fileUrl, ipc, onOwn, type BrowserProfile, type Pin, type PopupOpen, type PowerState, type Win } from "../lib/ipc";
import { Menu, run, type Row } from "./parts/menu";
import { BluetoothPanel, ControlCenter, NetworkPanel, SoundPanel } from "./parts/Panels";
import { FloatControls, NotificationsPanel, PrivacyPanel } from "./parts/Controls";
import { usePrivacy } from "../lib/shellHooks";
import { applyCssVars, useLive } from "../lib/settings";
import logoUrl from "../../../assets/brand/ui-logo.svg?url";

const CONFIRM = {
  restart: { title: "Restart now?", body: "Open apps will be asked to close. Unsaved work may be lost.", button: "Restart" },
  shutdown: { title: "Shut down now?", body: "Open apps will be asked to close. Unsaved work may be lost.", button: "Shut Down" },
  signout: { title: "Sign out now?", body: "Your apps will close and you will return to the sign-in screen.", button: "Sign Out" },
} as const;

/** What the dock sends with a right click on an app. */
export type DockAppMenu = {
  name: string; target: string; exe: string | null; pinned: boolean; pin: Pin; windows: Win[]; fgHwnd: number | null;
  /** Filled in here before the popup shows: each window's browser profile. */
  profiles?: (BrowserProfile | null)[];
  /** This app's own icon size in the dock (1 = as the others). */
  scale?: number;
};

/** "Page - Google Chrome" -> "Page" (the card already says which browser). */
const pageTitle = (t: string) => t.replace(/ - (Google Chrome|Chrome|Brave|Microsoft\u200b? Edge|Microsoft Edge|Chromium)( - [^-]*)?$/, "");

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
    case "dock-app": {
      const d = p.data as DockAppMenu;
      const wins = d.windows;
      const hwnds = wins.map((w) => w.hwnd);
      const winRow = (w: Win, picture?: string | null): Row => ({
        label: (picture !== undefined ? pageTitle(w.title) : w.title) || d.name,
        action: { do: "activate", hwnd: w.hwnd },
        mark: w.hwnd === d.fgHwnd ? "check" : w.minimized ? "dot" : undefined,
        picture,
      });
      let rows: Row[];
      const profs = d.profiles;
      if (profs && profs.some(Boolean)) {
        // A browser: one card per profile (picture and name), its windows inside,
        // each with the picture beside the title.
        const groups = new Map<string, { prof: BrowserProfile; wins: Win[] }>();
        const loose: Win[] = [];
        wins.forEach((w, i) => {
          const pr = profs[i];
          if (!pr) return void loose.push(w);
          const g = groups.get(pr.id) ?? { prof: pr, wins: [] };
          g.wins.push(w);
          groups.set(pr.id, g);
        });
        rows = [];
        for (const { prof, wins: ws } of groups.values()) {
          const pic = prof.picture ? fileUrl(prof.picture) : null;
          rows.push({ card: { name: prof.name, picture: pic, sub: `${ws.length} window${ws.length === 1 ? "" : "s"}` } });
          for (const w of ws) rows.push(winRow(w, pic));
          rows.push({ cardEnd: true });
        }
        for (const w of loose) rows.push(winRow(w));
      } else rows = wins.map((w) => winRow(w));
      if (rows.length) rows.push({ sep: true });
      rows.push({ label: wins.length ? "New Window" : "Open", action: { do: "launch", target: d.target } });
      rows.push({ sep: true });
      rows.push(d.pinned ? { label: "Remove from Dock", action: { do: "unpin", key: d.pin.key } } : { label: "Keep in Dock", action: { do: "pin", pin: d.pin } });
      rows.push({ label: "Open File Location", action: d.exe ? { do: "reveal", path: d.exe } : undefined, disabled: !d.exe });
      rows.push({ sep: true });
      rows.push({ label: "Larger Icon", action: { do: "icon-scale", key: d.pin.key, by: 0.08 } });
      rows.push({ label: "Smaller Icon", action: { do: "icon-scale", key: d.pin.key, by: -0.08 } });
      if (d.scale !== undefined && Math.abs(d.scale - 1) > 0.001) rows.push({ label: "Default Icon Size", action: { do: "icon-scale", key: d.pin.key, by: 0 } });
      if (wins.length) {
        rows.push({ sep: true });
        rows.push({ label: "Show All Windows", action: { do: "show-all", hwnds } });
        rows.push({ label: "Hide", action: { do: "hide", hwnds } });
        rows.push({ label: "Quit", action: { do: "quit", hwnds } });
      }
      return rows;
    }
    case "dock-trash": {
      // Open only: UI System never empties the Recycle Bin.
      const d = p.data as { items: number };
      return [
        { header: "Recycle Bin", sub: d.items === 0 ? "Empty" : d.items === 1 ? "1 item" : `${d.items} items` },
        { sep: true },
        { label: "Open", action: { do: "launch", target: "shell:RecycleBinFolder" } },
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

const FLOAT = new URLSearchParams(location.search).has("float");

export default function Popup() {
  const live = useLive();
  const privacy = usePrivacy();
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
    const show = async (o: PopupOpen | null) => {
      if (!o) return;
      // A browser in the dock: learn each window's profile first (fast; never
      // more than 0.4 s), so the popup appears once, at its final size.
      if (o.kind === "dock-app") {
        const d = o.data as DockAppMenu;
        if (d.windows.length && d.profiles === undefined) {
          const profiles = await Promise.race([
            ipc.windowProfiles(d.windows.map((w) => w.hwnd)).catch(() => undefined),
            new Promise<undefined>((r) => setTimeout(() => r(undefined), 400)),
          ]);
          o = { ...o, data: { ...d, profiles } };
        }
      }
      setConfirm(null);
      setP(o);
    };
    // The event carries the request; popup_take also clears it, and catches a
    // request sent before this view was listening.
    const un = onOwn<PopupOpen>("popup-open", () => ipc.popupTake().then(show));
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
    } else if (FLOAT) {
      // Floating pieces: their right edge under the opener's, the haze margin
      // (transparent) allowed to run off the screen edge.
      x = Math.min(ax + aw - w + 30, mw - w + 24);
      // Only the faint outer part of the haze may lie over the bar.
      y = ay + ah - 10;
    } else if (cur.opener.startsWith("dock")) {
      // DESIGN_SPEC §1.8: beside the dock, left edge on the icon, 0.40 s away.
      const { side = "bottom", gap = 10 } = (cur.data ?? {}) as { side?: string; gap?: number };
      if (side === "left") [x, y] = [ax + aw + gap, ay];
      else if (side === "right") [x, y] = [ax - w - gap, ay];
      else [x, y] = [ax, ay - h - gap];
    } else {
      x = ax;
      y = ay + ah + 3;
    }
    if (!FLOAT) {
      x = Math.max(6, Math.min(mw - w - 6, x));
      y = Math.max(4, Math.min(mh - h - 4, y));
    }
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
  // A floating popup (Controls) has no box: its pieces are glass of their own.
  const fill = FLOAT ? "transparent" : p.backdrop ? (dark ? "rgba(36,36,38,.42)" : "rgba(246,246,248,.5)") : dark ? "rgba(40,40,42,.96)" : "rgba(246,246,248,.97)";

  return (
    <div
      ref={box}
      className={`absolute left-0 top-0 select-none ${dark ? "text-white/90" : "text-black/85"}`}
      style={{
        width: "max-content",
        // A glass box: the system's blur behind (inside the window only), the
        // fill, a sheen across the top and a bright inner edge.
        background: FLOAT ? fill : `linear-gradient(180deg, rgba(255,255,255,${dark ? 0.07 : 0.22}) 0%, rgba(255,255,255,0) 34%), ${fill}`,
        boxShadow: FLOAT ? undefined : `inset 0 1px 0 rgba(255,255,255,${dark ? 0.2 : 0.6}), inset 0 0 0 1px rgba(255,255,255,${dark ? 0.07 : 0.25})`,
        borderRadius: FLOAT ? undefined : 8,
        fontSize: 13.5 * (live?.settings.appearance.textScale ?? 1),
      }}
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
      ) : p.kind === "network" ? (
        <NetworkPanel dark={dark} onRun={(a) => (run(a), close())} />
      ) : p.kind === "bluetooth" ? (
        <BluetoothPanel dark={dark} onRun={(a) => (run(a), close())} />
      ) : p.kind === "notifications" ? (
        <NotificationsPanel dark={dark} onRun={(a) => (run(a), close())} />
      ) : p.kind === "controls" ? (
        <FloatControls dark={dark} onRun={(a) => (run(a), close())} onClose={close} />
      ) : p.kind === "privacy" ? (
        <PrivacyPanel dark={dark} state={privacy} onRun={(a) => (run(a), close())} />
      ) : p.kind === "control-center" ? (
        <ControlCenter dark={dark} onRun={(a) => (run(a), close())} />
      ) : (
        <Menu rows={menuFor(p)} dark={dark} onRun={(a) => (a.do === "confirm" ? setConfirm(a.what) : (run(a), close()))} />
      )}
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
