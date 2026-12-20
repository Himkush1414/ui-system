import { useEffect, useState } from "react";
import logoUrl from "../../../assets/brand/ui-logo.svg?url";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ipc } from "../lib/ipc";

/** A short welcome while UI starts by hand: the logo settles, "UI" and
 *  "System" fade in; 1 s after its first paint it fades and closes itself
 *  (Rust closes it anyway after 4 s).
 *  With Reduce motion (ours or Windows') nothing moves. */
export default function Splash() {
  const [still, setStill] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    void ipc
      .config()
      .then((c) => setStill(Boolean((c.overrides as { animations?: { reduceMotion?: boolean } })?.animations?.reduceMotion)))
      .catch(() => {});
    // Timed from the first painted frame: WebView2 may take a moment to start.
    let t1 = 0;
    let t2 = 0;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        t1 = window.setTimeout(() => setLeaving(true), 1000);
        t2 = window.setTimeout(() => void getCurrentWindow().close(), 1260);
      }),
    );
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);
  return (
    <div
      className="flex h-screen w-screen select-none items-center justify-center"
      style={{ opacity: leaving ? 0 : 1, transition: still ? "none" : "opacity 220ms ease-out" }}
      data-tauri-drag-region
    >
      <div
        className="relative flex flex-col items-center rounded-[34px] px-[40px] pb-[26px] pt-[30px]"
        style={{
          background: "linear-gradient(160deg, rgba(36,30,72,.94), rgba(16,22,52,.94))",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,.22), inset 0 0 0 1px rgba(255,255,255,.08), 0 18px 40px rgba(0,0,0,.35)",
        }}
      >
        <div className={`absolute left-1/2 top-[26px] size-[150px] -translate-x-1/2 rounded-full blur-[26px]${still ? "" : " uis-glow"}`} style={{ background: "radial-gradient(circle, rgba(90,45,255,.7), rgba(20,211,230,.35) 60%, transparent 72%)" }} />
        <img src={logoUrl} width={120} height={120} alt="" draggable={false} className={`relative${still ? "" : " uis-logo"}`} />
        <div className={`relative mt-[14px] text-[34px] font-bold leading-none tracking-[-0.02em] text-white${still ? "" : " uis-in"}`}>UI</div>
        <div className={`relative mt-[5px] text-[11.5px] font-medium uppercase tracking-[0.34em] text-white/70${still ? "" : " uis-in"}`}>System</div>
      </div>
    </div>
  );
}
