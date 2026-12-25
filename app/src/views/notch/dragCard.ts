// What is seen under the cursor while something is dragged out of the notch: a
// small card, drawn at the screen's own pixels. Windows carries it (drag.rs).
// And what its place in the notch does meanwhile: it dims, and springs back
// when nothing took the thing.
import type { DragCard } from "../../lib/ipc";
import { iconUrl } from "../../lib/icons";

export type CardLook = { image?: string | null; icon?: string; text?: string; count?: number };

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((ok) => {
    const i = new Image();
    // The icons come from another origin: asked for so, they may be drawn.
    i.crossOrigin = "anonymous";
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });

/** One or two lines, cut with an ellipsis. */
function lines(g: CanvasRenderingContext2D, text: string, width: number, most: number): string[] {
  const words = text.replace(/\s+/g, " ").trim();
  const out: string[] = [];
  let rest = words;
  while (rest && out.length < most) {
    let n = rest.length;
    while (n > 1 && g.measureText(rest.slice(0, n)).width > width) n--;
    if (n < rest.length) {
      if (out.length === most - 1) {
        while (n > 1 && g.measureText(`${rest.slice(0, n)}…`).width > width) n--;
        out.push(`${rest.slice(0, n).trimEnd()}…`);
        break;
      }
      const at = rest.lastIndexOf(" ", n);
      if (at > n * 0.5) n = at;
    }
    out.push(rest.slice(0, n).trim());
    rest = rest.slice(n).trim();
  }
  return out;
}

export async function dragCard(look: CardLook): Promise<DragCard | null> {
  const px = devicePixelRatio || 1;
  const [image, icon] = await Promise.all([look.image ? load(look.image) : null, look.icon ? iconUrl(look.icon).then((u) => (u ? load(u) : null)) : null]);
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  if (!g) return null;
  const font = `500 ${12.5 * px}px "Inter Variable", "Segoe UI Variable Text", "Segoe UI", sans-serif`;
  const R = (v: number) => Math.round(v * px);
  let [w, h] = [0, 0];
  let words: string[] = [];
  if (image) {
    const k = Math.min(R(150) / image.width, R(104) / image.height, px);
    [w, h] = [Math.max(R(28), Math.round(image.width * k)), Math.max(R(28), Math.round(image.height * k))];
  } else {
    g.font = font;
    words = lines(g, look.text ?? "", R(150), icon ? 1 : 2);
    if (!icon && !words.length) return null;
    w = R(12) + (icon ? R(28) : 0) + (icon && words.length ? R(9) : 0) + Math.ceil(Math.max(0, ...words.map((t) => g.measureText(t).width))) + R(13);
    h = icon ? R(44) : R(18) + words.length * R(17);
  }
  // Room for the number at its corner.
  const many = (look.count ?? 1) > 1;
  const pad = many ? R(8) : 0;
  c.width = w + pad;
  c.height = h + pad;
  const r = Math.min(R(12), h / 2);
  g.save();
  g.beginPath();
  g.roundRect(0, pad, w, h, r);
  g.clip();
  g.fillStyle = "rgb(32,33,38)";
  g.fillRect(0, pad, w, h);
  if (image) g.drawImage(image, 0, pad, w, h);
  g.restore();
  g.strokeStyle = "rgba(255,255,255,.24)";
  g.lineWidth = Math.max(1, Math.round(px));
  g.beginPath();
  g.roundRect(g.lineWidth / 2, pad + g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth, r - g.lineWidth / 2);
  g.stroke();
  if (!image) {
    let x = R(12);
    if (icon) {
      g.imageSmoothingQuality = "high";
      g.drawImage(icon, R(9), pad + Math.round((h - R(28)) / 2), R(28), R(28));
      x = R(9) + R(28) + R(9);
    }
    g.font = font;
    g.fillStyle = "#fff";
    g.textBaseline = "middle";
    words.forEach((t, i) => g.fillText(t, x, pad + Math.round(h / 2 + (i - (words.length - 1) / 2) * R(17)) + px * 0.5));
  }
  if (many) {
    g.font = `650 ${11 * px}px "Inter Variable", "Segoe UI", sans-serif`;
    const t = String(look.count);
    const wide = Math.max(R(18), Math.ceil(g.measureText(t).width) + R(10));
    g.fillStyle = "#2f7cf6";
    g.beginPath();
    g.roundRect(c.width - wide, 0, wide, R(18), R(9));
    g.fill();
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(t, c.width - wide / 2, R(9) + px * 0.5);
  }
  return { png: c.toDataURL("image/png"), x: Math.round(w / 2), y: pad + Math.round(h * 0.7) };
}

/** The picture must not hold up the drag: ready in a moment, or none. */
export const inTime = <T,>(p: Promise<T>, ms = 60) => Promise.race([p.catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);

/** The thing is on its way: its place dims. The answer says how it ended. */
export function lifted(el: Element | null, reduce: boolean): (how: string) => void {
  if (!el?.isConnected || !el.animate) return () => {};
  const away = el.animate([{ opacity: 0.38, transform: "scale(.95)" }], { duration: reduce ? 0 : 140, easing: "ease", fill: "forwards" });
  return (how) => {
    away.cancel();
    if (reduce || !el.isConnected) return;
    // Taken: it is simply there again. Not taken: it comes back with a spring.
    const back: Keyframe[] = how === "none" ? [{ opacity: 0.38, transform: "scale(.95)" }, { opacity: 1, transform: "scale(1.035)", offset: 0.42, easing: "ease-in-out" }, { transform: "scale(.992)", offset: 0.72, easing: "ease-in-out" }, { opacity: 1, transform: "none" }] : [{ opacity: 0.38, transform: "scale(.95)" }, { opacity: 1, transform: "none" }];
    el.animate(back, { duration: how === "none" ? 380 : 180, easing: "ease-out" });
  };
}
