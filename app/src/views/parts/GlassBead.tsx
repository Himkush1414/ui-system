// A small glass orb for the closed notch and the eyes. Unlike the dock's it
// rests: it is painted once and then only while there is a reason, a look to
// the side, a blink, a beat, for as long as that takes. At rest no code runs.
import { createContext, useContext, useEffect, useRef } from "react";
import { canGlass, draw } from "../../lib/liquid/gl";
import { MOODS, ORB, ORB_SHADER, orbUniforms, toward, type OrbLook } from "../../lib/liquid/orb";
import { onBeat } from "../../lib/beat";
import { plain } from "./Orb";

/** The four colours someone chose for the orbs in the notch. */
export type BeadColours = Pick<OrbLook, "baseColor" | "colorA" | "colorB" | "colorC">;
export const BeadLook = createContext<BeadColours | null>(null);

const FPS = 30;
/** How long one reason keeps it moving. */
const STIR_MS = 1100;

/** `gaze`: where it looks. `stir`: any change of it is a reason to move.
 *  `lit`: it glows. `music`: it moves with the beat. Fills what it is in. */
export function GlassBead({ gaze = [0, 0], stir = "", lit = false, music = false, light = false, still = false, seed = 0 }: { gaze?: [number, number]; stir?: string | number; lit?: boolean; music?: boolean; light?: boolean; still?: boolean; seed?: number }) {
  const chosen = useContext(BeadLook);
  const el = useRef<HTMLCanvasElement>(null);
  // Drawn small: calmer inside, with larger clouds and no grain.
  const look: OrbLook = { ...ORB, ...chosen, scale: 0.19, softness: 0.5, relief: 1.6, grain: 0, seed: ORB.seed + seed };
  const props = useRef({ look, gaze, lit, light });
  props.current = { look, gaze, lit, light };
  const now = useRef({ mood: { ...MOODS.idle }, phase: seed * 1.7, level: 0, gaze: [...gaze] as [number, number], until: 0, raf: 0, last: 0 });
  const wake = useRef((_ms: number) => {});
  useEffect(() => {
    const c = el.current, to = c?.getContext("2d");
    if (!c || !to) return;
    const S = now.current;
    const paint = () => {
      // Only the width: a blink squeezes the height. Drawn larger than it is: the
      // ball keeps two pixels free all round, and here every one of them counts.
      const px = Math.max(56, Math.round(c.getBoundingClientRect().width * (window.devicePixelRatio || 1) * 2.4));
      // A nod turns it a little and makes its box wider: that is no new size.
      if (!c.dataset.drawn || Math.abs(px - c.width) > c.width * 0.18) c.width = c.height = px;
      const { look, light } = props.current;
      const ok = canGlass() && draw(to, c.width, c.width, [{ name: "orb", shader: ORB_SHADER, uniforms: orbUniforms(look, S.mood, S.phase, S.level, light, S.gaze) }]);
      c.dataset.drawn = ok ? "gl" : "plain";
      if (!ok) plain(to, c.width, look);
    };
    const frame = (t: number) => {
      if (t > S.until || document.hidden) return void (S.raf = 0);
      S.raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (t - S.last) / 1000);
      if (dt < 1 / FPS - 0.004) return;
      S.last = t;
      const { gaze, lit } = props.current;
      toward(S.mood, lit ? MOODS.music : MOODS.idle, dt);
      S.phase += dt * S.mood.flow * 1.6;
      S.level *= Math.exp(-dt / 0.16);
      const k = 1 - Math.exp(-dt / 0.07);
      S.gaze = [S.gaze[0] + (gaze[0] - S.gaze[0]) * k, S.gaze[1] + (gaze[1] - S.gaze[1]) * k];
      paint();
    };
    wake.current = (ms) => {
      if (still || !canGlass()) {
        S.gaze = [...props.current.gaze];
        return paint();
      }
      S.until = Math.max(S.until, performance.now() + ms);
      if (!S.raf && !document.hidden) (S.last = performance.now()), (S.raf = requestAnimationFrame(frame));
    };
    paint();
    // The notch may still be growing to its size.
    const o = new ResizeObserver(() => S.raf || paint());
    o.observe(c);
    return () => {
      o.disconnect();
      cancelAnimationFrame(S.raf);
      S.raf = 0;
      wake.current = () => {};
    };
  }, [still]);
  useEffect(() => {
    wake.current(STIR_MS);
  }, [gaze[0], gaze[1], stir, lit, light, chosen?.baseColor, chosen?.colorA, chosen?.colorB, chosen?.colorC]);
  useEffect(() => {
    if (!music || still) return;
    return onBeat((b) => {
      now.current.level = Math.min(1, 0.45 + 0.55 * b.strength);
      wake.current(420);
    });
  }, [music, still]);
  return <canvas ref={el} data-bead aria-hidden className="block size-full" />;
}
