// A background that is drawn: a picture of someone's own, and any background
// under clear glass, which bends it at the rim (lib/liquid). It is drawn when
// something about it changes and then stands still; only a moving sky under
// clear glass is drawn anew, while somebody looks.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { backColors, skyOf, type BackId } from "../../lib/backgrounds";
import { hex, rgb, type Rgb } from "../../lib/colour";
import { ipc } from "../../lib/ipc";
import { calm, frameOf, stripOf } from "../../lib/liquid/crop";
import { fieldOf, type Field } from "../../lib/liquid/field";
import { draw } from "../../lib/liquid/gl";
import { paintGround } from "../../lib/liquid/ground";
import { LENS } from "../../lib/liquid/lens";
import { pathOf, type NotchShape } from "../../lib/notch";
import type { Settings } from "../../lib/settings";
import { useSomeone } from "../../lib/shellHooks";

type Box = { left: number; top: number; width: number; height: number };
type N = Settings["notch"];

const pictures = new Map<string, Promise<HTMLImageElement | null>>();
/** The picture `id`, read once. */
export function pictureOf(id: string): Promise<HTMLImageElement | null> {
  if (!id) return Promise.resolve(null);
  let p = pictures.get(id);
  if (!p) {
    p = ipc.back(id).then(async (data) => {
      if (!data) return null;
      const img = new Image();
      img.src = data;
      await img.decode();
      return img;
    }).catch(() => null);
    pictures.set(id, p);
  }
  return p;
}
export const forgetPicture = (id: string) => void pictures.delete(id);
export function usePicture(id: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let on = true;
    void pictureOf(id).then((i) => on && setImg(i));
    return () => void (on = false);
  }, [id]);
  return id ? img : null;
}

const sheet = (w: number, h: number, read = false) => {
  const c = document.createElement("canvas");
  [c.width, c.height] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  return [c, c.getContext("2d", { willReadFrequently: read })!] as const;
};

/** The glass over a notch: the closed one in every pixel of the screen, the
 *  large one in fewer; its light is soft. */
function notchField(shape: NotchShape, box: Box, dpr: number): Field {
  const k = box.width * box.height < 40_000 ? dpr : Math.min(dpr, 1);
  const [c, g] = sheet(box.width * k, box.height * k, true);
  g.setTransform(k, 0, 0, k, -box.left * k, -box.top * k);
  g.fill(new Path2D(pathOf(shape)));
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const mask = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3];
  return fieldOf(mask, c.width, c.height, bevelOf(shape) * k, { top: shape.y <= 0 });
}
const bevelOf = (s: NotchShape) => Math.min(s.h * 0.46, 26);

/** `lens`: under clear glass. `area`: what the picture fills: the open notch at
 *  its largest, whatever page it shows, or the closed one. `frame`: width by
 *  height of the frame someone put on the picture. */
export function OwnBack({ n, back, gradient, lens, shape, area, frame, box, light, art, moving }: { n: N; back: BackId; gradient: { from: string; to: string } | null; lens: boolean; shape: NotchShape; area: NotchShape; frame: number; box: Box; light: boolean; art: string | null; moving: boolean }) {
  const el = useRef<HTMLCanvasElement>(null);
  const p = n.picture;
  const img = usePicture(back === "picture" && !gradient ? p.id : "");
  const sky = gradient ? null : skyOf(back);
  const runs = !!sky && lens && moving;
  const there = useSomeone(runs);
  const at = useRef(3);
  const paint = useRef<() => void>(() => {});
  const key = JSON.stringify([back, gradient, lens, n.paint.bend, shape, area, frame, box, light, art, p, !!img, n.paint.closed, n.paint.open]);
  useLayoutEffect(() => {
    const c = el.current;
    const g = c?.getContext("2d");
    if (!c || !g || box.width < 1 || box.height < 1) return;
    const dpr = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(box.width * dpr), Math.round(box.height * dpr)];
    if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
    const ground: Rgb = light ? [248, 249, 252] : [10, 10, 14];
    const [under, u] = sheet(w, h, !!img);
    const draws = () => {
      if (img) {
        const f = frameOf(p, img.naturalWidth, img.naturalHeight, frame);
        const [sw, sh] = [area.w * dpr, area.h * dpr];
        const s = stripOf(f, sw / sh);
        const [x, y] = [(area.cx - area.w / 2 - box.left) * dpr, (area.y - box.top) * dpr];
        // A little over its edges: past the shape and for the blur.
        const [ox, oy] = [Math.max(x, w - x - sw) / sw, Math.max(y, h - y - sh) / sh];
        const blur = p.blur * 22 * dpr * Math.min(1, area.w / 560);
        u.fillStyle = hex(ground);
        u.fillRect(0, 0, w, h);
        u.imageSmoothingQuality = "high";
        u.filter = blur > 0.4 ? `blur(${blur.toFixed(1)}px)` : "none";
        // The same place, drawn wider than it is seen, as far as the picture goes.
        u.drawImage(img, s.x - s.w * ox, s.y - s.h * oy, s.w * (1 + 2 * ox), s.h * (1 + 2 * oy), x - sw * ox, y - sh * oy, sw * (1 + 2 * ox), sh * (1 + 2 * oy));
        u.filter = "none";
        const tint = rgb(p.tint);
        if (tint) {
          u.fillStyle = `rgba(${tint.join(",")},.34)`;
          u.fillRect(0, 0, w, h);
        }
        u.fillStyle = `rgba(${ground.join(",")},${p.dim})`;
        u.fillRect(0, 0, w, h);
        const px = u.getImageData(0, 0, w, h);
        calm(px.data, light);
        u.putImageData(px, 0, 0);
      } else if (gradient) paintGround(u, w, h, { kind: "gradient", ...gradient });
      else if (sky) paintGround(u, w, h, { kind: "sky", sky, t: at.current });
      else {
        const colors = backColors(back, art);
        const plain = rgb(shape.h > 90 ? n.paint.open : n.paint.closed) ?? (light ? [246, 246, 249] : [14, 14, 18]);
        if (colors && back !== "picture") paintGround(u, w, h, { kind: "back", id: back, colors });
        else {
          u.fillStyle = hex(plain as Rgb);
          u.fillRect(0, 0, w, h);
        }
      }
    };
    const fieldKey = `notch ${JSON.stringify([shape, box, dpr])}`;
    paint.current = () => {
      draws();
      if (lens) {
        const bend = bevelOf(shape) * dpr * (0.4 + 2.2 * n.paint.bend);
        const done = draw(g, w, h, [{
          name: "lens",
          shader: LENS,
          uniforms: { bend, split: 0.42, fog: 0, shine: light ? 1 : 0.9, whole: 1, veil: [...ground.map((v) => v / 255), light ? 0.18 : 0.1] },
          pictures: { field: { key: fieldKey, make: () => notchField(shape, box, dpr) }, back: { key: `under ${shape.h > 90 ? "open" : "closed"} ${w}x${h}`, live: true, make: () => under } },
        }]);
        c.dataset.lens = done ? "gl" : "plain";
        if (done) return;
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(under, 0, 0);
      if (!lens) return;
      // Without a graphics card: the rim's light alone.
      const path = new Path2D(pathOf(shape));
      g.setTransform(dpr, 0, 0, dpr, -box.left * dpr, -box.top * dpr);
      const l = g.createLinearGradient(0, shape.y, 0, shape.y + shape.h);
      l.addColorStop(0, "rgba(255,255,255,.34)");
      l.addColorStop(0.5, "rgba(255,255,255,.07)");
      l.addColorStop(1, "rgba(255,255,255,.26)");
      g.strokeStyle = l;
      g.lineWidth = 3;
      g.stroke(path);
    };
    paint.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, img]);
  useEffect(() => {
    if (!runs || !there) return;
    const t = window.setInterval(() => {
      at.current += 0.066;
      paint.current();
    }, 66);
    return () => clearInterval(t);
  }, [runs, there]);
  return <canvas ref={el} aria-hidden data-own={back} className="pointer-events-none absolute inset-0 size-full" />;
}
