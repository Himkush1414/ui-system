// What is painted between the glass and the contents: a solid colour, a
// gradient, and the moving backgrounds. They move only while the notch is
// seen and in use, by transforms alone, so the graphics card does the work.
import { useEffect, useRef } from "react";
import { ipc } from "../../lib/ipc";
import type { Settings } from "../../lib/settings";
import { GRADIENTS } from "../../lib/colour";
import type { NotchStyle } from "../../lib/notch";

export type Painted = { solid: string | null; gradient: string | null };

/** The gradient someone chose, for this state; null: none. */
export function gradientOf(p: Settings["notch"]["paint"], open: boolean): { from: string; to: string } | null {
  if (p.gradient === "none" || (!open && !p.gradientClosed)) return null;
  return p.gradient === "custom" ? { from: p.from, to: p.to } : (GRADIENTS.find((g) => g.id === p.gradient) ?? null);
}

/** The newer types are lit softly in the accent, each from its own side. */
const LIGHT: Partial<Record<NotchStyle, string>> = {
  side: "linear-gradient(90deg, color-mix(in srgb, var(--n-accent) 26%, transparent), transparent 42%)",
  deck: "radial-gradient(70% 90% at 50% 112%, color-mix(in srgb, var(--n-accent) 38%, transparent), transparent)",
  bead: "radial-gradient(60% 90% at 4% 0%, color-mix(in srgb, var(--n-accent) 34%, transparent), transparent), radial-gradient(55% 90% at 100% 100%, color-mix(in srgb, var(--n-accent) 20%, transparent), transparent)",
};

export function Backdrop({ n, open, moving, playing }: { n: Settings["notch"]; open: boolean; moving: boolean; playing: boolean }) {
  const { kind, strength, speed, colors, closed } = n.motion;
  const layer = (on: boolean) => {
    const g = gradientOf(n.paint, on);
    return g ? <div key={String(on)} className="absolute inset-0" style={{ background: `linear-gradient(115deg, ${g.from}, ${g.to})`, opacity: on === open ? (n.paint.solid ? 1 : 0.86) : 0, transition: "opacity 200ms ease" }} /> : null;
  };
  const shown = kind !== "none" && (open || closed);
  const beat = useRef<HTMLDivElement>(null);
  // Sound-reactive: only the loudness, 20 times a second, only while a song plays.
  const listens = shown && kind === "beat" && moving && playing;
  useEffect(() => {
    const el = beat.current;
    if (!listens || !el) return;
    let level = 0;
    let busy = false;
    const t = window.setInterval(async () => {
      if (busy) return;
      busy = true;
      const p = await ipc.audioPeak().catch(() => 0);
      busy = false;
      level = p > level ? p : level * 0.82 + p * 0.18;
      el.style.setProperty("--level", level.toFixed(3));
    }, 50);
    return () => {
      clearInterval(t);
      el.style.setProperty("--level", "0");
    };
  }, [listens]);
  const run = (name: string, seconds: number, more = "") => ({ animation: `${name} ${(seconds / speed).toFixed(2)}s ${more || "ease-in-out infinite alternate"}`, animationPlayState: moving ? "running" : "paused" });
  const blob = (c: string, style: React.CSSProperties) => <span className="absolute block rounded-full" style={{ background: `radial-gradient(closest-side, ${c}, transparent)`, willChange: moving ? "transform" : undefined, ...style }} />;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {layer(false)}
      {layer(true)}
      {LIGHT[n.style] && <div className="absolute inset-0" style={{ background: LIGHT[n.style], opacity: open ? 1 : 0.55, transition: "opacity 220ms ease" }} />}
      {shown && (
        <div ref={beat} className="absolute inset-0" style={{ opacity: strength * 0.75, transition: "opacity 200ms ease" }}>
          {kind === "flow" && (
            <>
              {blob(colors[0], { left: "-20%", top: "-60%", width: "80%", height: "180%", ...run("uis-notch-drift-a", 11) })}
              {blob(colors[1], { right: "-15%", top: "-30%", width: "75%", height: "170%", ...run("uis-notch-drift-b", 14) })}
              {blob(colors[2], { left: "20%", bottom: "-90%", width: "70%", height: "170%", ...run("uis-notch-drift-c", 17) })}
            </>
          )}
          {kind === "glow" && blob(colors[0], { left: "10%", right: "10%", bottom: "-70%", height: "140%", ...run("uis-notch-breathe", 3.6) })}
          {kind === "waves" &&
            colors.map((c, i) => (
              <svg key={i} viewBox="0 0 800 100" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-[62%] w-[200%]" style={{ color: c, opacity: 0.5 - i * 0.08, ...run("uis-notch-roll", 9 + i * 4, `linear infinite${i === 1 ? " reverse" : ""}`) }}>
                <path d={`M0 ${46 + i * 14}${"q50 -30 100 0t100 0".repeat(4)}V100H0Z`} fill="currentColor" />
              </svg>
            ))}
          {kind === "beat" && (
            <>
              {blob(colors[0], { left: "-8%", bottom: "-75%", width: "60%", height: "150%", transform: "scale(calc(.55 + var(--level, 0) * .75))", transition: "transform 90ms linear" })}
              {blob(colors[1], { right: "-8%", bottom: "-75%", width: "60%", height: "150%", transform: "scale(calc(.55 + var(--level, 0) * .75))", transition: "transform 140ms linear" })}
              {blob(colors[2], { left: "25%", bottom: "-85%", width: "50%", height: "150%", transform: "scale(calc(.5 + var(--level, 0) * .95))", transition: "transform 60ms linear" })}
            </>
          )}
        </div>
      )}
    </div>
  );
}
