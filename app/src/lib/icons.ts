// App icons: extracted once by Rust (256 px PNG), then cached for the session.
import { useEffect, useState } from "react";
import { fileUrl, ipc } from "./ipc";

const cache = new Map<string, Promise<string | null>>();

export function iconUrl(source: string): Promise<string | null> {
  let p = cache.get(source);
  if (!p) {
    p = ipc.icon(source).then(fileUrl).catch(() => {
      // Not for good: whoever asks next, asks Windows again.
      cache.delete(source);
      return null;
    });
    cache.set(source, p);
  }
  return p;
}

export function useIcon(source: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let timer = 0;
    // Windows had none at that moment (busy, or the app is being updated): a few
    // more times, further and further apart.
    const ask = (wait: number) =>
      void iconUrl(source!).then((u) => {
        if (!alive) return;
        setUrl(u);
        if (!u && wait < 60_000) timer = window.setTimeout(() => ask(wait * 4), wait);
      });
    if (source) ask(800);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [source]);
  return url;
}

/**
 * Equal visual size: app icons come with different empty margins (a square
 * that fills its tile, a gear with room around it). Measure the opaque part of
 * the picture once and return how much to scale and shift it so every icon's
 * visible part fills the same share of its tile. Cached per picture.
 */
export type IconFit = {
  k: number; dx: number; dy: number;
  /** A tile of its own: opaque nearly to its corners. */
  solid?: boolean;
  /** Nearly white all over, and no tile: it would be lost on light glass. */
  pale?: boolean;
};
const FIT = new Map<string, IconFit>();
const FIT_TARGET = 0.92;
export function iconFit(url: string): Promise<IconFit> {
  const hit = FIT.get(url);
  if (hit) return Promise.resolve(hit);
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => {
      const n = 64;
      const c = document.createElement("canvas");
      c.width = c.height = n;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (!g) return done({ k: 1, dx: 0, dy: 0 });
      g.drawImage(img, 0, 0, n, n);
      let a: Uint8ClampedArray;
      try {
        a = g.getImageData(0, 0, n, n).data;
      } catch {
        return done({ k: 1, dx: 0, dy: 0 }); // unreadable picture: leave it as it is
      }
      let x0 = n, y0 = n, x1 = -1, y1 = -1;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++)
          if (a[(y * n + x) * 4 + 3] > 24) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
      if (x1 < 0) return done({ k: 1, dx: 0, dy: 0 });
      const content = Math.max(x1 - x0 + 1, y1 - y0 + 1) / n;
      const k = Math.max(0.78, Math.min(1.4, FIT_TARGET / content));
      // Centre the visible part (in tile fractions, after scaling).
      const inset = Math.round(content * n * 0.16);
      const solid = content > 0.6 && [[x0 + inset, y0 + inset], [x1 - inset, y0 + inset], [x0 + inset, y1 - inset], [x1 - inset, y1 - inset]].every(([x, y]) => a[(y * n + x) * 4 + 3] > 220);
      let [seen, white] = [0, 0];
      for (let i = 0; i < a.length; i += 4)
        if (a[i + 3] > 60) {
          seen++;
          if (Math.min(a[i], a[i + 1], a[i + 2]) > 205) white++;
        }
      const f = { solid, pale: white > seen * 0.7, k, dx: (0.5 - (x0 + x1 + 1) / 2 / n) * k, dy: (0.5 - (y0 + y1 + 1) / 2 / n) * k };
      FIT.set(url, f);
      done(f);
    };
    img.onerror = () => done({ k: 1, dx: 0, dy: 0 });
    // The icons come from the asset protocol (another origin): ask for CORS so
    // the pixels can be read.
    img.crossOrigin = "anonymous";
    img.src = url;
  });
}

export function useIconFit(url: string | null): IconFit {
  const [f, setF] = useState(() => (url && FIT.get(url)) || { k: 1, dx: 0, dy: 0 });
  useEffect(() => {
    let alive = true;
    if (url) iconFit(url).then((v) => alive && setF(v));
    return () => {
      alive = false;
    };
  }, [url]);
  return f;
}
