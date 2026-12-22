// Window overview (queued item F, like Mission Control). Rust (overview.rs) lists
// this desktop's windows on this monitor and draws their live pictures; this
// page lays them out, draws the blurred wallpaper behind, the highlight ring and
// the app name under the window the pointer is on, and closes on a click,
// Esc, or a 1 s rest on empty space.

import { OVERVIEW } from "../lib/motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { ipc, onOwn, type RunningApp } from "../lib/ipc";
import { useIcon } from "../lib/icons";
import { useLive } from "../lib/settings";
import { layoutOverview, type Rect } from "../lib/overviewLayout";

type OvWin = { hwnd: number; rect: Rect };
type Placed = OvWin & { to: Rect; name: string; icon: string | null };

const isPackaged = (a: RunningApp) => !!a.aumid && (a.aumid.includes("!") || a.aumid.includes("_crx_"));
/** The flight's spring (rad/s at speed 1): ~97 % there after 0.3 s. */
const OMEGA = OVERVIEW;

export default function Overview() {
  const live = useLive();
  const s = live?.settings;
  const speed = s?.animations.reduceMotion ? 4 : s?.animations.speed ?? 1;
  const omega = OMEGA * speed;
  const [wins, setWins] = useState<Placed[] | null>(null);
  const [shown, setShown] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [wall, setWall] = useState<{ image: string | null; color: string | null } | null>(null);
  const closing = useRef(false);
  const winsRef = useRef<Placed[] | null>(null);
  winsRef.current = wins;
  const omegaRef = useRef(omega);
  omegaRef.current = omega;

  // This desktop's wallpaper, for the blurred backdrop.
  const loadWall = useCallback(async () => {
    const [st, walls] = await Promise.all([ipc.desktops().catch(() => null), ipc.desktopsWalls(Math.round(screen.width / 2)).catch(() => [])]);
    setWall(walls[st?.current ?? 0] ?? walls[0] ?? null);
  }, []);
  useEffect(() => void loadWall(), [loadWall]);

  const open = useCallback(async () => {
    const list = await invokeTake();
    if (!list) return;
    closing.current = false;
    // The monitor's size: this window is still hidden and tiny until shown.
    const mon = await ipc.monitor().catch(() => null);
    const W = mon?.width ?? screen.width;
    const H = mon?.height ?? screen.height;
    const [apps] = await ipc.tracker().catch(() => [[] as RunningApp[]] as const);
    const appOf = (h: number) => apps.find((a) => a.windows.some((w) => w.hwnd === h));
    const to = layoutOverview(list.map((w) => w.rect), W, H);
    const placed: Placed[] = list.map((w, i) => {
      const a = appOf(w.hwnd);
      return { ...w, to: to[i], name: a?.name ?? "", icon: a ? (isPackaged(a) ? a.aumid! : (a.exe ?? a.key)) : null };
    });
    setWins(placed);
    setHover(null);
    void loadWall(); // cached after the first time
    // Back to front: Rust draws later pictures on top.
    const items = [...placed].reverse().map((p) => ({ hwnd: p.hwnd, from: p.rect, to: p.to }));
    try {
      await ipc.overviewShow(items, omegaRef.current);
    } catch (e) {
      void ipc.log(`overview: cannot show: ${e}`);
      setWins(null);
      return;
    }
    requestAnimationFrame(() => setShown(true));
  }, []);

  const close = useCallback((activate: number | null = null) => {
    const ws = winsRef.current;
    if (closing.current || !ws) return;
    closing.current = true;
    setShown(false);
    setHover(null);
    const items = [...ws].reverse().map((p) => ({ hwnd: p.hwnd, from: p.to, to: p.rect }));
    void ipc.overviewClose(items, omegaRef.current, activate);
  }, []);

  useEffect(() => {
    void open(); // a request may be waiting from before this page loaded
    const a = onOwn("overview-open", () => void open());
    const b = onOwn("overview-hidden", () => {
      setWins(null);
      closing.current = false;
    });
    const c = onOwn("overview-dismiss", () => close());
    return () => {
      for (const u of [a, b, c]) void u.then((f) => f());
    };
  }, [open, close]);

  // Esc closes; so does a 1 s rest on empty space once the pointer has moved.
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close]);
  const rest = useRef<number | undefined>(undefined);
  const hitAt = (x: number, y: number) => wins?.findIndex((w) => x >= w.to[0] - 4 && x < w.to[0] + w.to[2] + 4 && y >= w.to[1] - 4 && y < w.to[1] + w.to[3] + 4) ?? -1;
  const onMove = (e: React.MouseEvent) => {
    if (!shown) return;
    const i = hitAt(e.clientX, e.clientY);
    setHover(i >= 0 ? i : null);
    window.clearTimeout(rest.current);
    if (i < 0) rest.current = window.setTimeout(() => close(), 1000);
  };
  useEffect(() => () => window.clearTimeout(rest.current), []);
  const onDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const i = hitAt(e.clientX, e.clientY);
    close(i >= 0 && wins ? wins[i].hwnd : null);
  };

  if (!wins) return null;
  const fade = `opacity ${Math.round(320 / speed)}ms cubic-bezier(.2,.8,.2,1)`;
  const h = hover !== null ? wins[hover] : null;
  return (
    <div className="fixed inset-0 select-none overflow-hidden" onMouseMove={onMove} onMouseDown={onDown}>
      {/* Blurred, dimmed wallpaper (the real windows are behind; only their pictures move). */}
      <div className="absolute inset-0" style={{ opacity: shown ? 1 : 0, transition: fade, background: wall?.color ?? "#1c1c1e" }}>
        {wall?.image && <img src={wall.image} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" style={{ filter: "blur(36px) saturate(1.25)", transform: "scale(1.12)" }} />}
        <div className="absolute inset-0" style={{ background: "rgba(0,0,0,.28)" }} />
      </div>
      {/* Soft shadows under the pictures (the pictures are drawn above this page), in once they land. */}
      {wins.map((w) => (
        <div
          key={w.hwnd}
          className="pointer-events-none absolute rounded-[8px]"
          style={{ left: w.to[0], top: w.to[1], width: w.to[2], height: w.to[3], boxShadow: "0 14px 44px rgba(0,0,0,.42), 0 2px 8px rgba(0,0,0,.25)", opacity: shown ? 1 : 0, transition: shown ? `opacity ${Math.round(220 / speed)}ms ease ${Math.round(260 / speed)}ms` : "opacity 80ms ease" }}
        />
      ))}
      {shown && wins.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center text-[15px] font-medium text-white/80" style={{ textShadow: "0 1px 3px rgba(0,0,0,.5)" }}>
          No windows on this desktop
        </div>
      )}
      {/* The live pictures are drawn by Windows over this page; the ring goes just outside. */}
      {shown && h && (
        <>
          <div
            className="pointer-events-none absolute rounded-[12px]"
            style={{ left: h.to[0] - 5, top: h.to[1] - 5, width: h.to[2] + 10, height: h.to[3] + 10, boxShadow: "0 0 0 3px var(--uis-accent, #0A84FF), 0 8px 30px rgba(0,0,0,.35)" }}
          />
          <Label w={h} />
        </>
      )}
    </div>
  );
}

function Label({ w }: { w: Placed }) {
  const icon = useIcon(w.icon);
  if (!w.name) return null;
  return (
    <div className="pointer-events-none absolute flex justify-center" style={{ left: w.to[0] - 60, width: w.to[2] + 120, top: w.to[1] + w.to[3] + 12 }}>
      <div className="flex h-[28px] items-center gap-[7px] rounded-full px-[12px] text-[13px] font-semibold text-white" style={{ background: "rgba(30,30,32,.62)", boxShadow: "inset 0 0.5px 0 rgba(255,255,255,.25), 0 4px 14px rgba(0,0,0,.3)", backdropFilter: "blur(20px)" }}>
        {icon && <img src={icon} alt="" width={18} height={18} draggable={false} />}
        <span className="max-w-[260px] truncate">{w.name}</span>
      </div>
    </div>
  );
}

function invokeTake() {
  return ipc.overviewTake().catch(() => null);
}
