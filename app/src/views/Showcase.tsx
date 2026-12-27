/** The README showcase (debug builds only, `--dev-showcase`): the real views
 *  (dock, top bar, popups) in frames over one of UI's own wallpapers, every
 *  one in demo mode (lib/demo.ts), so nothing of the real PC can appear. The
 *  native glass those views ask for is drawn here with CSS. */
import { soft } from "../lib/shape";
import { useEffect, useRef, useState } from "react";
import { pathOf, type NotchShape } from "../lib/notch";

type Rect = { x: number; y: number; w: number; h: number; visible?: boolean };
type Look = { tint: number[]; stroke: number[]; blur: number; slide: [number, number]; edge?: number; reflection?: number };
type Glass = { rect: [number, number, number, number]; radius: number; look: Look };
type Track = { restStart: number; restLen: number; pitch: number; m: number; reach: number; mainLen: number; margin: number; dockH: number; radius: number; pos: string; w: number; h: number; target: number; pointer: number | null };

const q = new URLSearchParams(location.search);
const W = Number(q.get("w") ?? 1600);
const H = Number(q.get("h") ?? 1000);
const MODE = q.get("mode") ?? "dark";
const SCENE = q.get("scene") ?? "desktop";
const PRESET = q.get("preset") ?? "full-mac";
const walls = import.meta.glob("../../../themes/*/wallpaper.svg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const wall = Object.entries(walls).find(([p]) => p.includes(`/${q.get("pack") ?? "mac-classic"}/`))?.[1];

/** Glass ends along the dock for the pointer at `p` (glass.rs `glass_ends`). */
function ends(t: Track, p: number, a: number): [number, number] {
  const map = (u: number) => {
    if (a <= 0) return u;
    const d = (u - p) / t.pitch;
    const k = Math.min(Math.abs(d), t.reach);
    return u + Math.sign(d) * a * t.pitch * (k / 2 + (t.reach / (2 * Math.PI)) * Math.sin((Math.PI * k) / t.reach));
  };
  let s = map(t.restStart);
  let e = map(t.restStart + t.restLen);
  const shift = Math.max(4 - s, 0) - Math.max(e - (t.mainLen - 4), 0);
  s += shift;
  e += shift;
  return [s, e];
}

// The README banners, to check how they draw (scene "banner").
const banners = import.meta.glob("../../../assets/brand/readme-banner*.svg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

const frames: { id: string; view: string; extra?: string }[] = SCENE === "banner" ? [] : [
  { id: "topbar", view: "topbar", extra: `${q.get("notch") ? "&beside=notch" : ""}${q.get("barcfg") ? `&barcfg=${encodeURIComponent(q.get("barcfg")!)}` : ""}` },
  { id: "dock", view: "dock", extra: q.get("dockcfg") ? `&dockcfg=${encodeURIComponent(q.get("dockcfg")!)}` : "" },
  ...(q.get("notch") ? [{ id: "notch", view: "notch", extra: ["notch", "tab", "style", "look", "cfg", "say", "song", "over", "empty", "live", "sky", "old", "pose", "phones", "hello", "edit", "words"].map((k) => (q.get(k) ? `&${k}=${encodeURIComponent(q.get(k)!)}` : "")).join("") }] : []),
  ...(SCENE === "four" ? [{ id: "popup", view: "popup", extra: "&popup=controls" }] : []),
  ...(SCENE === "control" ? [{ id: "popup", view: "popup", extra: "&popup=control-center" }] : []),
  ...(SCENE === "notifications" ? [{ id: "popup", view: "popup", extra: "&popup=notification-center" }] : []),
];

export default function Showcase() {
  const [rects, setRects] = useState<Record<string, Rect>>({});
  const [glass, setGlass] = useState<Record<string, Glass>>({});
  // Pieces of glass drawn per item (popups and their tiles: glass.rs glass_items).
  const [pieces, setPieces] = useState<Record<string, { items: { x: number; y: number; w: number; h: number; r: number }[]; look: Look }>>({});
  const [notch, setNotch] = useState<{ shape?: NotchShape; look?: { tint: number[]; stroke: number[]; blur: number; shadow?: number } }>({});
  const [outlines, setOutlines] = useState<Record<string, { outlines: [number, number][][]; opacity: number }>>({});
  const looks = useRef<Record<string, Look>>({});
  const refs = useRef<Record<string, HTMLIFrameElement | null>>({});
  const rectsRef = useRef<Record<string, Rect>>({});
  const tracks = useRef<Record<string, Track>>({});
  const pointers = useRef<Record<string, number>>({});
  rectsRef.current = rects;

  useEffect(() => {
    document.documentElement.dataset.theme = MODE;
    // Frames are transparent only when their colour scheme matches this page's
    // (every view declares "dark", styles.css, whatever its look).
    document.documentElement.style.colorScheme = "dark";
    document.documentElement.style.background = "transparent";
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || !e.data?.uisDemo) return;
      const { uisDemo: kind, frame, data } = e.data as { uisDemo: string; frame: string; data: any };
      const key = `${frame}/${data?.panel ?? "main"}`;
      const look = (looks.current[key] ??= { tint: [128, 128, 128, 0.3], stroke: [255, 255, 255, 0.2], blur: 30, slide: [0, 0] });
      if (kind === "notch_shape") setNotch((n) => ({ ...n, shape: data.shape }));
      else if (kind === "notch_look") setNotch((n) => ({ ...n, look: data.look }));
      else if (kind === "place") setRects((r) => ({ ...r, [frame]: { x: data.x, y: data.y, w: data.w, h: data.h, visible: data.visible !== false } }));
      else if (kind === "glass_outlines") setOutlines((o) => ({ ...o, [frame]: data }));
      else if (kind === "glass_style") {
        Object.assign(look, { tint: data.tint, stroke: data.stroke, blur: data.blur, edge: data.edge ?? 0, reflection: data.reflection ?? 0 });
        setGlass((g) => (g[key] ? { ...g, [key]: { ...g[key], look: { ...look } } } : g));
      } else if (kind === "glass_slide") {
        look.slide = [data.dx, data.dy];
        setGlass((g) => (g[key] ? { ...g, [key]: { ...g[key], look: { ...look } } } : g));
      } else if (kind === "glass_place") setGlass((g) => ({ ...g, [key]: { rect: data.rect, radius: data.radius, look: { ...look } } }));
      else if (kind === "glass_items") {
        const k = `${frame}/items/${data.prefix ?? ""}`;
        setPieces((ps) => ({ ...ps, [k]: { items: data.items, look: { ...data.look, slide: [0, 0] } } }));
      } else if (kind === "pointer" || (kind === "glass_track" && data.track)) {
        if (kind === "glass_track") tracks.current[key] = data.track as Track;
        const k = kind === "pointer" ? `${frame}/main` : key;
        const t = tracks.current[k];
        if (!t) return;
        if (kind === "pointer") pointers.current[frame] = t.pos === "bottom" ? data[0] : data[1];
        const p = pointers.current[frame] ?? t.pointer ?? 0;
        const [s, en] = ends(t, p, (t.m - 1) * t.target);
        const rect: [number, number, number, number] =
          t.pos === "bottom" ? [s, t.h - t.margin - t.dockH, en - s, t.dockH] : t.pos === "left" ? [t.margin, s, t.dockH, en - s] : [t.w - t.margin - t.dockH, s, t.dockH, en - s];
        setGlass((g) => ({ ...g, [k]: { rect, radius: t.radius, look: { ...(looks.current[k] ?? look) } } }));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // The magnification picture: page pointer events inside the dock's frame
  // (never real input), held over one icon.
  useEffect(() => {
    if (SCENE !== "magnify") return;
    // Wait until the dock has its listeners (1.5 s), then 20 moves over 1 s.
    let n = 0;
    const t = setInterval(() => {
      n++;
      if (n <= 30) return;
      if (n > 50) return clearInterval(t);
      const f = refs.current.dock;
      const r = rectsRef.current.dock;
      if (!f?.contentWindow || !r) return;
      const x = r.w / 2 + Number(q.get("at") ?? 40);
      const y = r.h - 36;
      f.contentWindow.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true, pointerType: "mouse" }));
      if (q.get("debug")) setSent((k) => k + 1);
    }, 50);
    return () => clearInterval(t);
  }, []);
  const [sent, setSent] = useState(0);
  // The desktop strip picture: the same page event a hot corner sends.
  useEffect(() => {
    if (SCENE !== "strip") return;
    const ts = [1500, 2000, 2500, 3000].map((ms) => setTimeout(() => refs.current.topbar?.contentWindow?.dispatchEvent(new Event("uis-open-strip")), ms));
    return () => ts.forEach(clearTimeout);
  }, []);

  const dark = MODE === "dark";
  if (SCENE === "banner")
    return (
      <div style={{ position: "fixed", inset: 0, display: "grid", gap: 24, padding: 24, background: dark ? "#0d1117" : "#ffffff", alignContent: "start" }}>
        {Object.values(banners).map((u) => (
          <img key={u} src={u} width={760} alt="" />
        ))}
      </div>
    );
  return (
    <div style={{ position: "fixed", left: 0, top: 0, width: W, height: H, overflow: "hidden", background: wall ? `#222 url("${wall}") center / cover` : "#334" }}>
      <DemoWindow dark={dark} />
      {q.get("debug") && <div style={{ position: "absolute", left: 20, top: 60, color: "#fff", font: "20px monospace", zIndex: 9 }}>sent {sent} dock {JSON.stringify(rects.dock)} topbar {JSON.stringify(rects.topbar)} glass {Object.keys(glass).join(",")}</div>}
      {Object.entries(glass).map(([key, g]) => {
        const r = rects[key.split("/")[0]];
        if (!r || r.visible === false) return null;
        const [tr, tg, tb, ta] = g.look.tint;
        const [sr, sg, sb, sa] = g.look.stroke;
        return (
          <div
            key={key}
            style={{
              position: "absolute",
              left: r.x + g.rect[0] + g.look.slide[0],
              top: r.y + g.rect[1] + g.look.slide[1],
              width: g.rect[2],
              height: g.rect[3],
              ...soft(g.radius),
              // Light from above and along the foot (glass.rs `paint`).
              background: `linear-gradient(rgba(255,255,255,${0.3 * (g.look.reflection ?? 0)}), rgba(255,255,255,${0.07 * (g.look.reflection ?? 0)}) 22%, rgba(255,255,255,0) 62%, rgba(255,255,255,${0.1 * (g.look.reflection ?? 0)})), rgba(${tr},${tg},${tb},${ta})`,
              boxShadow: `inset 0 0 0 var(--line) rgba(${sr},${sg},${sb},${sa}), var(--lift-3)`,
              backdropFilter: `blur(${g.look.blur}px) saturate(1.6)`,
            }}
          >
            {!!g.look.edge && <span style={{ position: "absolute", inset: "var(--line)", ...soft(Math.max(0, g.radius - 1)), padding: "var(--line)", background: `linear-gradient(rgba(255,255,255,${0.7 * g.look.edge}), rgba(255,255,255,${0.1 * g.look.edge}) 50%, rgba(255,255,255,${0.32 * g.look.edge}))`, mask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)" }} />}
          </div>
        );
      })}
      {Object.entries(outlines).flatMap(([frame, o]) => {
        const r = rects[frame];
        return r ? o.outlines.map((p, i) => <div key={`${frame}/o${i}`} data-outline={i} style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h, clipPath: `polygon(${p.map(([x, y]) => `${x}px ${y}px`).join(",")})`, opacity: o.opacity, backdropFilter: "blur(24px) saturate(1.6)" }} />) : [];
      })}
      {Object.entries(pieces).flatMap(([key, p]) => {
        const r = rects[key.split("/")[0]];
        if (!r || r.visible === false) return [];
        const [tr, tg, tb, ta] = p.look.tint;
        const [sr, sg, sb, sa] = p.look.stroke;
        return p.items.map((it, i) => (
          <div
            key={`${key}/${i}`}
            style={{
              position: "absolute",
              left: r.x + it.x,
              top: r.y + it.y,
              width: it.w,
              height: it.h,
              ...soft(it.r),
              background: `rgba(${tr},${tg},${tb},${ta})`,
              boxShadow: `inset 0 0 0 var(--line) rgba(${sr},${sg},${sb},${sa}), var(--lift-4)`,
              backdropFilter: `blur(${p.look.blur}px) saturate(1.6)`,
            }}
          />
        ));
      })}
      {notch.shape && notch.look && rects.notch && (
        <div style={{ position: "absolute", left: rects.notch.x, top: rects.notch.y, width: rects.notch.w, height: rects.notch.h, overflow: "hidden" }}>
          <div style={{ position: "absolute", inset: 0, clipPath: `path("${pathOf(notch.shape)}")`, background: `rgba(${notch.look.tint.join(",")})`, backdropFilter: `blur(${notch.look.blur}px) saturate(1.5)` }} />
          <svg style={{ position: "absolute", inset: 0, filter: "blur(8px)" }} width="100%" height="100%" aria-hidden>
            <path d={pathOf(notch.shape)} fill="none" stroke={`rgba(0,0,0,${0.35 * (notch.look.shadow ?? 0)})`} strokeWidth={10} />
          </svg>
          <svg style={{ position: "absolute", inset: 0, clipPath: `path("${pathOf(notch.shape)}")` }} width="100%" height="100%" aria-hidden>
            <defs>
              <linearGradient id="notch-edge" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff" stopOpacity="0" />
                <stop offset="1" stopColor="#fff" stopOpacity={notch.look.stroke[3]} />
              </linearGradient>
            </defs>
            <path d={pathOf(notch.shape)} fill="none" stroke="url(#notch-edge)" strokeWidth={2 / devicePixelRatio} strokeLinejoin="round" />
          </svg>
        </div>
      )}
      {frames.map((f) => {
        const r = rects[f.id] ?? { x: 0, y: 0, w: W, h: H };
        return (
          <iframe
            key={f.id}
            ref={(el) => void (refs.current[f.id] = el)}
            title={f.id}
            src={`index.html?view=${f.view}&demo=1&frame=${f.id}&w=${W}&h=${H}&mode=${MODE}&preset=${PRESET}${f.extra ?? ""}${["wireless", "battery"].map((k) => (q.get(k) ? `&${k}=${q.get(k)}` : "")).join("")}`}
            style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h, border: 0, background: "transparent", colorScheme: "dark", visibility: r.visible === false ? "hidden" : "visible" }}
          />
        );
      })}
    </div>
  );
}

/** A neutral demo window (invented content). */
function DemoWindow({ dark }: { dark: boolean }) {
  if (SCENE === "bare") return null;
  const fg = dark ? "#f2f2f5" : "#1d1d22";
  return (
    <div
      style={{
        position: "absolute",
        left: W * 0.2,
        top: H * 0.16,
        width: W * 0.46,
        height: H * 0.5,
        borderRadius: 10,
        background: dark ? "rgba(32,32,36,.96)" : "rgba(250,250,252,.97)",
        boxShadow: "var(--lift-4), 0 0 0 var(--line) rgba(0,0,0,.12)",
        color: fg,
        fontFamily: "Segoe UI Variable Text, Segoe UI, sans-serif",
        overflow: "hidden",
      }}
    >
      <div style={{ height: 36, display: "flex", alignItems: "center", padding: "0 14px", fontSize: 12.5, opacity: 0.85, borderBottom: `1px solid ${dark ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.07)"}` }}>
        <span style={{ flex: 1 }}>Ideas - Notes</span>
        <span style={{ letterSpacing: 18, opacity: 0.7 }}>—▢✕</span>
      </div>
      <div style={{ padding: "22px 26px", fontSize: 15, lineHeight: 1.7 }}>
        <div style={{ fontSize: 22, fontWeight: 600, marginBottom: 8 }}>Weekend ideas</div>
        <div>• Try the new dock and top bar</div>
        <div>• Pick a preset, then customise</div>
        <div>• Hot corner: bottom-right shows the desktop</div>
      </div>
    </div>
  );
}
