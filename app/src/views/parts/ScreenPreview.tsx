// A small live picture of the screen for a set of modules: what appears
// (top bar, dock, the Windows taskbar or not, hot corners, the right-edge
// panel, the desktop strip). Drawn, never captured: no user content.

import { soft } from "../../lib/shape";
import { hidesTaskbar, isActive, type Modules } from "../../lib/modules";

export function ScreenPreview({ modules, width = 220, dark }: { modules: Modules | undefined; width?: number; dark: boolean }) {
  const h = Math.round(width * 0.62);
  const on = (id: Parameters<typeof isActive>[1]) => isActive(modules, id);
  const taskbar = !hidesTaskbar(modules);
  const bar = Math.max(5, Math.round(h * 0.06));
  const tb = Math.max(7, Math.round(h * 0.085));
  const dockBottom = taskbar ? tb + 4 : 5;
  const glass = dark ? "rgba(255,255,255,.34)" : "rgba(255,255,255,.62)";
  const parts: string[] = [];
  if (on("topBar")) parts.push("top bar");
  if (on("dock")) parts.push(taskbar ? "dock above the taskbar" : "dock in place of the taskbar");
  else parts.push("Windows taskbar");
  if (on("hotCorners")) parts.push("hot corners");
  if (on("rightPanel")) parts.push("right-edge panel");
  return (
    <div
      role="img"
      aria-label={`Preview: ${parts.join(", ")}`}
      className="relative shrink-0 overflow-hidden"
      style={{ width, height: h, ...soft(Math.round(width * 0.045)), background: "linear-gradient(135deg, #5A2DFF 0%, #2167FF 52%, #14D3E6 100%)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.18), 0 2px 8px rgba(0,0,0,.22)" }}
    >
      <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 8% 98%, rgba(255,79,198,.5), transparent 60%)" }} />
      {/* a window */}
      <div className="absolute soft-4" style={{ left: "18%", top: "22%", width: "48%", height: "44%", background: dark ? "rgba(30,30,36,.78)" : "rgba(255,255,255,.86)", boxShadow: "0 2px 6px rgba(0,0,0,.25)" }}>
        <div className="h-[18%] rounded-t-[3px]" style={{ background: dark ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.05)" }} />
      </div>
      {on("topBar") && (
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-[5%]" style={{ height: bar, background: "rgba(0,0,0,.22)" }}>
          <span className="h-[40%] w-[14%] rounded-full bg-white/80" />
          <span className="h-[40%] w-[22%] rounded-full bg-white/70" />
        </div>
      )}
      {on("desktopStrip") && on("topBar") && (
        <div className="absolute left-1/2 flex -translate-x-1/2 gap-[3%]" style={{ top: bar + 3, width: "30%", height: "9%" }}>
          {[0, 1, 2].map((i) => (
            <span key={i} className="flex-1 soft-2" style={{ background: glass, opacity: i === 1 ? 1 : 0.7 }} />
          ))}
        </div>
      )}
      {on("rightPanel") && <div className="absolute right-[2%] soft-4" style={{ top: bar + 6, width: "16%", height: "52%", background: glass }} />}
      {on("dock") && (
        <div className="absolute left-1/2 flex -translate-x-1/2 items-center justify-center gap-[4%] px-[2%]" style={{ bottom: dockBottom, width: "46%", height: "13%", borderRadius: 4, background: glass, boxShadow: "inset 0 0.5px 0 rgba(255,255,255,.7)" }}>
          {["#FFB020", "#FF5A5F", "#30D158", "#64D2FF", "#BF5AF2"].map((c) => (
            <span key={c} className="aspect-square h-[62%] soft-2" style={{ background: c }} />
          ))}
        </div>
      )}
      {taskbar && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-[1.5%]" style={{ height: tb, background: dark ? "rgba(32,32,36,.92)" : "rgba(240,240,244,.94)" }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="aspect-square h-[56%] rounded-[1.5px]" style={{ background: i === 0 ? "#2167FF" : dark ? "rgba(255,255,255,.4)" : "rgba(0,0,0,.28)" }} />
          ))}
        </div>
      )}
      {on("hotCorners") &&
        (["tl", "tr", "bl", "br"] as const).map((k) => (
          <span
            key={k}
            aria-hidden
            className="absolute size-[6px] rounded-full bg-white"
            style={{ [k[0] === "t" ? "top" : "bottom"]: 1.5, [k[1] === "l" ? "left" : "right"]: 1.5, boxShadow: "0 0 5px #fff" }}
          />
        ))}
    </div>
  );
}
