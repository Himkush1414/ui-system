// A moving sky as a background: a canvas that fills what it lies in, 15 pictures
// a second while the notch is seen and somebody is there, and none otherwise.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { paintSky, type SkyId } from "../../lib/skies";
import { useSomeone } from "../../lib/shellHooks";

const EVERY_MS = 66;
/** How much of the ground's colour lies over it, so that text reads on every part. */
const VEIL = 0.5;

export function SkyBack({ kind, moving, veil = VEIL }: { kind: SkyId; moving: boolean; veil?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const there = useSomeone(moving && kind !== "none");
  const at = useRef(3);
  const [[width, height], setSize] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const look = () => setSize([el.clientWidth, el.clientHeight]);
    look();
    const o = new ResizeObserver(look);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g || !width || !height) return;
    // Soft lights need no more; the small ones get every pixel.
    const k = Math.min(width > 300 ? 1.5 : 2, window.devicePixelRatio || 1);
    [el.width, el.height] = [Math.round(width * k), Math.round(height * k)];
    g.setTransform(k, 0, 0, k, 0, 0);
    paintSky(g, kind, width, height, at.current, veil);
  }, [kind, width, height, veil]);
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!g || !moving || !there || !width || !height) return;
    const t = window.setInterval(() => {
      at.current += EVERY_MS / 1000;
      paintSky(g, kind, width, height, at.current, veil);
    }, EVERY_MS);
    return () => clearInterval(t);
  }, [kind, width, height, moving, there, veil]);
  return <canvas ref={canvas} aria-hidden data-sky={kind} className="pointer-events-none absolute inset-0 size-full" />;
}
