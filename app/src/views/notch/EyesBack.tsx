// The sky behind the eyes: a small canvas with soft edges, 15 pictures a
// second while the notch is seen and somebody is there, and none otherwise.
import { useEffect, useRef } from "react";
import { paintSky, type SkyId } from "../../lib/skies";
import { useSomeone } from "../../lib/shellHooks";

const EVERY_MS = 66;
const SOFT = "radial-gradient(closest-side, #000 52%, transparent)";

export function EyesBack({ kind, width, height, moving }: { kind: SkyId; width: number; height: number; moving: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const there = useSomeone(moving && kind !== "none");
  const at = useRef(3);
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const k = Math.min(2, window.devicePixelRatio || 1);
    [el.width, el.height] = [Math.round(width * k), Math.round(height * k)];
    const draw = () => {
      g.setTransform(k, 0, 0, k, 0, 0);
      paintSky(g, kind, width, height, at.current);
    };
    draw();
    if (!moving || !there) return;
    const t = window.setInterval(() => {
      at.current += EVERY_MS / 1000;
      draw();
    }, EVERY_MS);
    return () => clearInterval(t);
  }, [kind, width, height, moving, there]);
  if (kind === "none") return null;
  return <canvas ref={canvas} aria-hidden data-sky={kind} className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width, height, maskImage: SOFT, WebkitMaskImage: SOFT, opacity: 0.92 }} />;
}
