// Screen saver (queued item G; saver.rs shows and ends it): the wallpaper with a
// large clock and the date, like the macOS lock screen. Nothing here takes a
// password: ending it with "Require password" uses Windows' own lock screen.

import { useEffect, useState } from "react";
import { ipc, onOwn } from "../lib/ipc";
import { useLive } from "../lib/settings";

export default function Saver() {
  const live = useLive();
  // The live wallpaper plays in a window right below this one.
  const moving = !!live?.settings.active.wallpaper && live.settings.wallpaper.saver;
  const [on, setOn] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [wall, setWall] = useState<{ image: string | null; color: string | null } | null>(null);

  useEffect(() => {
    const load = async () => {
      const [st, walls] = await Promise.all([ipc.desktops().catch(() => null), ipc.desktopsWalls(Math.min(2560, Math.round(screen.width * devicePixelRatio))).catch(() => [])]);
      setWall(walls[st?.current ?? 0] ?? walls[0] ?? null);
    };
    void load();
    // Opened before this page had loaded (the first time): the event was missed.
    void ipc.saverActive().then((a) => a && requestAnimationFrame(() => setOn(true)));
    const a = onOwn("saver-open", () => {
      void load();
      setNow(new Date());
      requestAnimationFrame(() => setOn(true));
    });
    const b = onOwn("saver-close", () => setOn(false));
    return () => {
      void a.then((f) => f());
      void b.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, [on]);

  // Windows' own 12/24-hour choice (the locale); no AM/PM, as on the Mac.
  const time = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).replace(/\s?[ap]\.?\s?m\.?$/i, "");
  const date = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const speed = live?.settings.animations.reduceMotion ? 4 : live?.settings.animations.speed ?? 1;

  return (
    <div className="fixed inset-0 select-none overflow-hidden" style={{ cursor: "none", background: moving ? "transparent" : wall?.color ?? "#000", opacity: on ? 1 : 0, transition: `opacity ${Math.round(450 / speed)}ms ease` }}>
      {!moving && wall?.image && <img src={wall.image} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />}
      {/* A soft shade at the top so white text reads on any picture. */}
      <div className="absolute inset-x-0 top-0 h-[55%]" style={{ background: "linear-gradient(rgba(0,0,0,.32), rgba(0,0,0,0))" }} />
      <div className="absolute inset-x-0 flex flex-col items-center text-white" style={{ top: "9vh", textShadow: "0 1px 12px rgba(0,0,0,.25)" }}>
        <div className="font-semibold" style={{ fontSize: "clamp(18px, 2.3vh, 30px)", letterSpacing: ".01em", opacity: 0.92 }}>
          {date}
        </div>
        <div className="font-bold leading-none tabular-nums" style={{ fontSize: "clamp(72px, 15vh, 200px)", letterSpacing: "-.02em", marginTop: ".1em", opacity: 0.95 }}>
          {time}
        </div>
      </div>
    </div>
  );
}
