// The glass orb on a page: one canvas, drawn only while it can be seen and
// something moves. Without a graphics card, or when less motion is wanted, it
// is a still ball of the same colours.
import { useEffect, useRef } from "react";
import { canGlass, draw } from "../../lib/liquid/gl";
import { MOODS, ORB_SHADER, orbUniforms, toward, type OrbLook, type OrbState } from "../../lib/liquid/orb";

/** Calm things need fewer pictures. */
export const FPS: Record<OrbState, number> = { idle: 20, listening: 30, thinking: 40, searching: 40, speaking: 40, success: 40, error: 40 };

export function Orb({ look, state, size, light, still, level }: { look: OrbLook; state: OrbState; size: number; light: boolean; still: boolean; /** 0 to 1, read each picture: never a render. */ level?: () => number }) {
  const el = useRef<HTMLCanvasElement>(null);
  const now = useRef({ mood: { ...MOODS[state] }, phase: 0, level: 0 });
  const props = useRef({ look, state, light, level });
  props.current = { look, state, light, level };
  const dpr = window.devicePixelRatio || 1;
  const px = Math.round(size * dpr);
  useEffect(() => {
    const c = el.current;
    const to = c?.getContext("2d");
    if (!c || !to) return;
    let raf = 0;
    let last = 0;
    let seen = true;
    const paint = () => {
      const { look, light } = props.current;
      const S = now.current;
      const ok = draw(to, px, px, [{ name: "orb", shader: ORB_SHADER, uniforms: orbUniforms(look, S.mood, S.phase, S.level, light) }]);
      c.dataset.drawn = ok ? "gl" : "plain";
      if (!ok) plain(to, px, look);
    };
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (t - last) / 1000);
      const { state, level } = props.current;
      if (dt < 1 / FPS[state] - 0.004) return;
      last = t;
      const S = now.current;
      toward(S.mood, MOODS[state], dt);
      S.phase += dt * S.mood.flow;
      S.level += ((level?.() ?? 0) - S.level) * (1 - Math.exp(-dt / 0.09));
      paint();
    };
    const go = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      if (still || !canGlass()) {
        now.current.mood = { ...MOODS[props.current.state] };
        paint();
      } else if (seen && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => ((seen = e.isIntersecting), go()));
    io.observe(c);
    document.addEventListener("visibilitychange", go);
    paint();
    go();
    return () => (cancelAnimationFrame(raf), io.disconnect(), document.removeEventListener("visibilitychange", go));
  }, [px, still, still ? JSON.stringify(look) + state : ""]);
  return <canvas ref={el} data-orb={state} width={px} height={px} aria-hidden style={{ width: size, height: size, display: "block" }} />;
}

/** The same ball without shaders. */
export function plain(g: CanvasRenderingContext2D, px: number, look: OrbLook, off = 0) {
  const r = px / 2;
  g.setTransform(1, 0, 0, 1, off, off);
  g.clearRect(0, 0, px, px);
  g.save();
  g.beginPath();
  g.arc(r, r, r - 0.5, 0, 7);
  g.clip();
  g.fillStyle = look.colorC;
  g.fillRect(0, 0, px, px);
  const blob = (x: number, y: number, s: number, c: string, a: number) => {
    const f = g.createRadialGradient(x * px, y * px, 0, x * px, y * px, s * px);
    f.addColorStop(0, c);
    f.addColorStop(1, `${c}00`);
    g.globalAlpha = a;
    g.fillStyle = f;
    g.fillRect(0, 0, px, px);
  };
  blob(0.68, 0.68, 0.5, look.colorA, 0.85);
  blob(0.3, 0.6, 0.4, look.colorB, 0.7);
  blob(0.62, 0.3, 0.4, look.baseColor, 0.8);
  blob(0.4, 0.2, 0.26, "#ffffff", 0.75);
  g.globalAlpha = 1;
  g.lineWidth = Math.max(1, px * 0.02);
  g.strokeStyle = "rgba(255,255,255,.4)";
  g.beginPath();
  g.arc(r, r, r - g.lineWidth / 2, 0, 7);
  g.stroke();
  g.restore();
}
