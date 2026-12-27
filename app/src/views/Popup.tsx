// Popup host: menus and confirmation cards (DESIGN_SPEC §3, §6). The window is
// sized to the content and sits on the system acrylic backdrop (Windows 11);
// it closes when it loses focus, on Escape, or after an item runs.

import { soft } from "../lib/shape";
import { MOTION, POP_SHIFT, css, timed } from "../lib/motion";
import { BarItemsPanel } from "./parts/BarWindow";
import { DockFolderPanel, DockWidgetsPanel } from "./parts/DockPanels";
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ipc, on, onOwn, type BrowserProfile, type Pin, type PopupOpen, type PowerState, type Win } from "../lib/ipc";
import { Menu, run, type Row } from "./parts/menu";
import { groupByProfile, isBrowser } from "../lib/profiles";
import { BluetoothPanel, ControlCenter, NetworkPanel, SoundPanel } from "./parts/Panels";
import { FloatControls, FloatFrame, NotificationsPanel, PrivacyPanel } from "./parts/Controls";
import { DockQuick, TopBarQuick } from "./parts/QuickSettings";
import { NotificationCenter } from "./parts/NotificationCenter";
import { usePrivacy } from "../lib/shellHooks";
import { a11yGlassPage, applyCssVars, DEFAULTS, useLive } from "../lib/settings";
import { APP_NAME, logoAt } from "../lib/brand";

const DockOwn = lazy(() => import("./parts/DockOwn"));
const ProOwn = lazy(() => import("./parts/DockOwn").then((m) => ({ default: m.ProOwn })));

export const CONFIRM = {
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
  /** Browser profile menu module off: plain window rows, profiles never read. */
  profilesOff?: boolean;
};

/** A window's title without the app's name after it, at most 40 letters. */
function cleanTitle(t: string, app: string) {
  const parts = t.split(/ [-–—|] /);
  const a = app.toLowerCase();
  if (parts.length > 1) {
    const last = parts[parts.length - 1].toLowerCase();
    if (last.includes(a) || a.includes(last)) parts.pop();
  }
  const s = parts.join(" – ").trim() || app;
  return s.length > 40 ? `${s.slice(0, 39).trimEnd()}…` : s;
}

/** A browser: one row per profile, its picture and a short name only (no
 *  window or tab titles). Click brings that profile's window forward; click
 *  again (menu reopened) goes to its next window. */
function profileRows(d: DockAppMenu): Row[] {
  return groupByProfile(d.windows, d.profiles, d.name).map((g) => ({
    label: g.name,
    picture: g.picture,
    action: { do: "cycle", hwnds: g.hwnds, fg: d.fgHwnd ?? null },
    mark: d.fgHwnd != null && g.hwnds.includes(d.fgHwnd) ? "check" : undefined,
  }));
}

/** Height the box may use, in px: the room on the side it opens to. */
function roomFor(p: PopupOpen, mh: number, gap: number) {
  if (!p.opener.startsWith("dock")) return mh - p.anchor[1] - p.anchor[3] - 2 * gap;
  const { side = "bottom", gap: g = 10 } = (p.data ?? {}) as { side?: string; gap?: number };
  return side === "bottom" ? p.anchor[1] - g - gap : mh - 2 * gap;
}

export function menuFor(p: PopupOpen): Row[] {
  switch (p.kind) {
    case "system":
      return [
        { label: "About This PC", action: { do: "settings", page: "ms-settings:about" } },
        { sep: true },
        { label: "Windows Settings…", action: { do: "sys", name: "settings" } },
        { label: `${APP_NAME} Settings…`, action: { do: "ui-settings" } },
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
      const winRow = (w: Win): Row => ({
        label: cleanTitle(w.title, d.name),
        action: { do: "activate", hwnd: w.hwnd },
        mark: w.hwnd === d.fgHwnd ? "check" : w.minimized ? "dot" : undefined,
      });
      let rows: Row[];
      const profs = d.profiles;
      if (!d.profilesOff && (isBrowser(d.exe) || profs?.some(Boolean))) rows = profileRows(d);
      else rows = wins.map((w) => winRow(w));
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
    case "dock-profiles":
      // Left click on a browser with several profiles: the profiles only.
      return profileRows(p.data as DockAppMenu);
    case "dock-uis":
    case "uis":
      return [
        { header: APP_NAME },
        { sep: true },
        { label: `${APP_NAME} Settings…`, action: { do: "ui-settings" } },
        { sep: true },
        { label: `Turn ${APP_NAME} Off`, action: { do: "uis-off" } },
      ];
    case "dock-trash": {
      // Open only: UI System never empties the Recycle Bin.
      const d = p.data as { items: number };
      return [
        { header: "Recycle Bin", sub: d.items === 0 ? "Empty" : d.items === 1 ? "1 item" : `${d.items} items` },
        { sep: true },
        { label: "Open", action: { do: "launch", target: "shell:RecycleBinFolder" } },
      ];
    }
    case "corner-sleep":
      // Hot corner (corners.rs): sleep comes in a second unless the pointer leaves.
      return [{ header: "Going to sleep", sub: "Move the pointer away to cancel" }];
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

/** Room around a glass box for its soft shadow. */
const BOX_PAD = 18;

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

  const moves = useRef({ speed: 1, reduceMotion: false });
  if (live) moves.current = live.settings.animations;
  /** Not out yet: "waits" until its window is there, then it appears. */
  const phase = useRef<"shut" | "waits" | "open" | "leaves">("shut");
  const fadeT = useRef(0);
  const close = useCallback(() => {
    const cur = openRef.current;
    if (!cur || phase.current === "leaves") return;
    const ms = phase.current === "open" ? timed(MOTION.gone, moves.current) : 0;
    const gone = () => {
      phase.current = "shut";
      setP(null);
      setConfirm(null);
    };
    // Its opener knows at once; the panel and its glass fade together.
    ipc.popupClose(cur.kind, cur.opener, ms ? ms + 20 : 0);
    if (!ms) return gone();
    phase.current = "leaves";
    ipc.glassFade(0, ms, POP_SHIFT, MOTION.gone.curve);
    box.current?.animate({ opacity: 0, transform: `translateY(${POP_SHIFT}px)` }, { duration: ms, easing: css(MOTION.gone.curve), fill: "forwards" });
    fadeT.current = window.setTimeout(gone, ms + 25);
  }, []);
  /** Its window is up: panel and glass come in together, from nothing. */
  const enter = useCallback(() => {
    if (phase.current !== "waits") return;
    phase.current = "open";
    const el = box.current;
    const ms = timed(MOTION.pop, moves.current);
    ipc.glassFade(1, ms, 0, MOTION.pop.curve);
    if (!el) return;
    el.style.opacity = "1";
    if (ms) el.animate({ opacity: [0, 1], transform: [`translateY(${POP_SHIFT}px)`, "none"] }, { duration: ms, easing: css(MOTION.pop.curve) });
  }, []);

  useEffect(() => {
    const show = async (o: PopupOpen | null) => {
      if (!o) return;
      // A browser in the dock: learn each window's profile first (fast; never
      // more than 0.4 s), so the popup appears once, at its final size.
      if (o.kind === "dock-app" || o.kind === "dock-profiles") {
        const d = o.data as DockAppMenu;
        if (d.windows.length && d.profiles === undefined && !d.profilesOff) {
          const profiles = await Promise.race([
            ipc.windowProfiles(d.windows.map((w) => w.hwnd)).catch(() => undefined),
            new Promise<undefined>((r) => setTimeout(() => r(undefined), 400)),
          ]);
          o = { ...o, data: { ...d, profiles } };
        }
      }
      setConfirm(null);
      if (phase.current === "leaves") {
        window.clearTimeout(fadeT.current);
        for (const a of box.current?.getAnimations() ?? []) a.cancel();
        phase.current = "shut";
      }
      if (phase.current === "shut") {
        phase.current = "waits";
        ipc.glassFade(0, 0, POP_SHIFT, MOTION.pop.curve);
        if (box.current) box.current.style.opacity = "0";
      }
      setP(o);
    };
    // The event carries the request; popup_take also clears it, and catches a
    // request sent before this view was listening.
    const un = onOwn<PopupOpen>("popup-open", () => ipc.popupTake().then(show));
    // Taken away by the app (the hot corner's sleep note when the pointer leaves).
    const dismiss = on<string>("popup-dismiss", (k) => openRef.current?.kind === k && close());
    ipc.popupTake().then(show);
    const blur = () => close();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    // The right-edge panel goes when the cursor moves away from it (a short
    // grace so a quick wobble past its edge does not close it).
    let leaveT = 0;
    const leave = () => {
      if (openRef.current?.kind !== "notification-center") return;
      leaveT = window.setTimeout(close, 280);
    };
    const enter = () => window.clearTimeout(leaveT);
    window.addEventListener("blur", blur);
    window.addEventListener("keydown", key);
    document.documentElement.addEventListener("pointerleave", leave);
    document.documentElement.addEventListener("pointerenter", enter);
    return () => {
      void dismiss.then((f) => f());
      un.then((f) => f());
      window.clearTimeout(leaveT);
      window.removeEventListener("blur", blur);
      window.removeEventListener("keydown", key);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.documentElement.removeEventListener("pointerenter", enter);
    };
  }, [close]);

  // Measure, then place the window next to the opener; follow later size
  // changes (content that loads asynchronously, a menu that grows).
  const shown = useCallback(() => (requestAnimationFrame(enter), void window.setTimeout(enter, 60)), [enter]);
  const place = useCallback(() => {
    const cur = openRef.current;
    const el = box.current;
    if (!cur || !el || phase.current === "leaves") return;
    const dd = ddRef.current;
    const gap = dd.gap;
    const [ax, ay, aw, ah] = cur.anchor;
    const [mw, mh] = cur.monitor;
    const dark = document.documentElement.dataset.theme !== "light";
    if ((cur.kind === "controls" || cur.kind === "control-center") && !confirmRef.current) {
      // Floating pieces: their right edge under the opener's and clear of the
      // screen edge; the first row `gap` below the bar (the haze's faint outer
      // part may lie over the bar).
      // Rendered size (the Size setting zooms the content).
      const rr = el.getBoundingClientRect();
      const w = Math.ceil(rr.width);
      const h = Math.ceil(rr.height);
      const x = Math.min(ax + aw, mw - gap) - (w - 30);
      const y = ay + ah + gap - 30;
      return void ipc.popupShow(x, y, w, h, dark).then(shown, shown);
    }
    // A glass box: measured without its shadow margin.
    const inner = el.firstElementChild as HTMLElement | null;
    if (!inner) return;
    const w = Math.ceil(inner.getBoundingClientRect().width);
    const h = Math.ceil(inner.getBoundingClientRect().height);
    let x: number, y: number;
    if (confirmRef.current) {
      x = (mw - w) / 2;
      y = mh * 0.3;
    } else if (cur.opener.startsWith("dock")) {
      // DESIGN_SPEC §1.8: beside the dock, left edge on the icon.
      const { side = "bottom", gap: g = 10 } = (cur.data ?? {}) as { side?: string; gap?: number };
      if (side === "left") [x, y] = [ax + aw + g, ay];
      else if (side === "right") [x, y] = [ax - w - g, ay];
      else [x, y] = [cur.kind === "dock-folder" || cur.kind === "dock-own" ? Math.max(8, Math.min(mw - w - 8, ax + (aw - w) / 2)) : ax, ay - h - g];
    } else if (cur.kind === "notification-center") {
      // Against the right edge, below the bar. The window's clear margin runs
      // past the screen edge, so the resting cursor is already inside it.
      x = mw - w - gap;
      y = ay + ah + gap;
    } else {
      // Below the top bar with a clear gap, left edge on the opener.
      x = ax;
      y = ay + ah + gap;
    }
    x = Math.max(gap, Math.min(mw - w - gap, x));
    y = Math.max(gap, Math.min(mh - h - gap, y));
    // Out on its own (right edge): shown without taking the keyboard.
    ipc.popupShow(x - BOX_PAD, y - BOX_PAD, w + 2 * BOX_PAD, h + 2 * BOX_PAD, dark, cur.kind !== "notification-center").then(shown, shown);
  }, [shown]);
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;
  const dd = live?.settings.topbar.dropdown ?? DEFAULTS.topbar.dropdown;
  const ddRef = useRef(dd);
  ddRef.current = dd;

  // The box's glass: one native piece the size of the box (blur inside it only),
  // with the rim, sheen and soft shadow. The Controls draw their own pieces.
  // Runs after every render and whenever the box resizes (panels that load
  // their data after opening).
  const syncGlass = useCallback(() => {
    const p = openRef.current;
    const dd = ddRef.current;
    if (!p || ((p.kind === "controls" || p.kind === "control-center") && !confirmRef.current)) return;
    const inner = box.current?.firstElementChild as HTMLElement | null;
    if (!inner) return;
    // From the box, which stands in the window's corner: it may still be sliding
    // in (`enter`), and the glass would stay where that slide was.
    const [r, o] = [inner.getBoundingClientRect(), box.current!.getBoundingClientRect()];
    const dark = document.documentElement.dataset.theme !== "light";
    const tint: [number, number, number, number] = dark ? [32, 32, 36, dd.opacity] : [246, 246, 248, Math.min(0.95, dd.opacity + 0.15)];
    const g = a11yGlassPage(tint, dark ? [255, 255, 255, 0.1 + 0.14 * dd.edge] : [255, 255, 255, 0.55]);
    ipc.glassItems(
      [{ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, r: dd.radius * dd.size }],
      { tint: g.tint, stroke: g.stroke, blur: dd.blur, edge: dd.edge, reflection: dd.reflection, shadow: dd.shadow },
      null,
    );
  }, []);
  useLayoutEffect(() => void syncGlass());

  useLayoutEffect(() => {
    if (!p || !box.current) return;
    place();
    const ro = new ResizeObserver(() => (place(), syncGlass()));
    ro.observe(box.current);
    if (box.current.firstElementChild) ro.observe(box.current.firstElementChild);
    return () => ro.disconnect();
  }, [p, confirm, place, syncGlass]);

  if (!p) return null;
  const dark = document.documentElement.dataset.theme !== "light";
  const floating = (p.kind === "controls" || p.kind === "control-center") && !confirm;
  const [mw, mh] = p.monitor;
  const radius = dd.radius * dd.size;

  return (
    <div
      ref={box}
      className={`absolute left-0 top-0 select-none ${dark ? "text-white/90" : "text-black/85"}`}
      style={{ width: "max-content", opacity: phase.current === "waits" ? 0 : 1, padding: floating ? 0 : BOX_PAD, fontSize: 13.5 * (live?.settings.appearance.textScale ?? 1) }}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      {floating && p.kind === "control-center" ? (
        <FloatFrame dark={dark} onClose={close}>
          <ControlCenter dark={dark} onRun={(a) => (run(a), close())} />
        </FloatFrame>
      ) : floating ? (
        <FloatControls dark={dark} onRun={(a) => (run(a), close())} onClose={close} />
      ) : (
      <div
        className="uis-scroll overflow-y-auto overflow-x-hidden"
        style={{
          ...soft(radius),
          zoom: dd.size,
          // Small screens: never taller than the room it opens into (below
          // the top bar; above a bottom dock; the screen's height beside a
          // side dock).
          maxHeight: roomFor(p, mh, dd.gap) / dd.size,
          maxWidth: (mw - 2 * dd.gap) / dd.size,
          // Rows and cards inside follow the box's curve (concentric).
          ["--uis-row-r" as string]: `${Math.max(4, dd.radius - 6)}px`,
          ["--uis-card-r" as string]: `${Math.max(6, dd.radius - 6)}px`,
        }}
      >
      {confirm ? (
        <Confirm
          what={confirm}
          dark={dark}
          onCancel={close}
          onOk={() => {
            void Promise.resolve(ipc.action(confirm)).then(() => ipc.orbNote(true), () => ipc.orbNote(false));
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
      ) : p.kind === "privacy" ? (
        <PrivacyPanel dark={dark} state={privacy} onRun={(a) => (run(a), close())} />
      ) : p.kind === "notification-center" ? (
        <NotificationCenter dark={dark} notes={Boolean(live?.settings.active.quickNotes)} onRun={(a) => (run(a), close())} />
      ) : p.kind === "control-center" ? (
        <ControlCenter dark={dark} onRun={(a) => (run(a), close())} />
      ) : p.kind === "dock-quick" && live ? (
        <DockQuick s={live.settings} dark={dark} onClose={close} />
      ) : p.kind === "dock-own" && live ? (
        <Suspense fallback={<div className="h-[430px] w-[392px]" />}>{live.settings.dock.style === "pro" ? <ProOwn s={live.settings} dark={dark} onClose={close} /> : <DockOwn s={live.settings} dark={dark} pins={live.config.pinned ?? []} onClose={close} />}</Suspense>
      ) : p.kind === "dock-widgets" && live ? (
        <DockWidgetsPanel s={live.settings} dark={dark} onClose={close} />
      ) : p.kind === "dock-folder" && live ? (
        <DockFolderPanel s={live.settings} dark={dark} {...(p.data as { pins: Pin[]; open: Record<string, number>; group?: string })} pins={live.config.pinned ?? []} onClose={close} />
      ) : p.kind === "topbar-items" && live ? (
        <BarItemsPanel s={live.settings} dark={dark} />
      ) : p.kind === "topbar-quick" && live ? (
        <TopBarQuick s={live.settings} dark={dark} onClose={close} />
      ) : (
        <Menu rows={menuFor(p)} dark={dark} onRun={(a) => (a.do === "confirm" ? setConfirm(a.what) : (run(a), close()))} />
      )}
      </div>
      )}
    </div>
  );
}

function Confirm({ what, dark, onCancel, onOk }: { what: keyof typeof CONFIRM; dark: boolean; onCancel: () => void; onOk: () => void }) {
  const c = CONFIRM[what];
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => void ok.current?.focus(), []);
  return (
    <div className="flex w-[326px] flex-col items-center px-[22px] pb-[18px] pt-[22px] text-center">
      <img src={logoAt(56)} width={56} height={56} alt="" draggable={false} />
      <div className="mt-[12px] text-[13.5px] font-bold">{c.title}</div>
      <div className={`mt-[4px] text-[12.5px] leading-[1.35] ${dark ? "text-white/[.72]" : "text-black/[.72]"}`}>{c.body}</div>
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
      className={`h-[28px] flex-1 soft-8 text-[13.5px] font-medium outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-white/40 ${
        props.primary ? "text-white" : props.dark ? "bg-white/[.14]" : "bg-black/[.07]"
      }`}
      style={props.primary ? { background: "var(--uis-accent)" } : undefined}
    >
      {props.children}
    </button>
  );
}
