// A picture of someone's own behind the notch: choose a file, then put the
// frame, which has the notch's own outline, where they like it. Only a smaller
// new copy is kept, on this PC (backs.rs).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ipc } from "../../lib/ipc";
import { frameOf, settle, stripOf, ZOOM, type Crop } from "../../lib/liquid/crop";
import { pathOf } from "../../lib/notch";
import { setOverride, type Settings } from "../../lib/settings";
import { Icon } from "../parts/Icon";
import { forgetPicture, usePicture } from "./OwnBack";
import { ring, useHost } from "./ui";

type N = Settings["notch"];
const WIDEST = 2560;
const LARGEST = 3 * 1024 * 1024;

/** A new JPEG, at most 2560 px wide and 3 MB: nothing else of the file. */
async function smaller(f: File): Promise<string> {
  const img = await createImageBitmap(f);
  let k = Math.min(1, WIDEST / Math.max(img.width, img.height));
  for (let quality = 0.9; ; quality -= 0.1) {
    const c = document.createElement("canvas");
    [c.width, c.height] = [Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))];
    const g = c.getContext("2d")!;
    g.fillStyle = "#101014";
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL("image/jpeg", quality);
    if (data.length * 0.75 <= LARGEST) return img.close(), data;
    if (quality < 0.65) [k, quality] = [k * 0.75, 0.9];
  }
}

export function PictureRows({ n }: { n: N }) {
  const { hold, reduce } = useHost();
  const [all, setAll] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const look = useCallback(() => void ipc.backList().then(setAll, () => {}), []);
  useEffect(look, [look]);
  useEffect(() => () => hold(false), [hold]);
  const use = (id: string) => setOverride(["notch", "picture"], { ...n.picture, id, x: 0.5, y: 0.5, zoom: 1 }).then(() => setOverride(["notch", "paint"], { ...n.paint, back: "picture", shut: "same", gradient: "none" }));
  const add = async (f: File) => {
    setErr("");
    const data = await smaller(f).catch(() => null);
    if (!data) return setErr("That file could not be read as a picture.");
    await ipc.backAdd(data).then(use, (e) => setErr(String(e)));
    look();
  };
  const remove = async (id: string) => {
    await ipc.backRemove(id).catch(() => {});
    forgetPicture(id);
    if (n.picture.id === id) await setOverride(["notch", "picture"], { ...n.picture, id: "" });
    look();
  };
  return (
    <div className="flex flex-col gap-[7px] pb-[7px]">
      <div className="flex items-center gap-[7px]">
        {all.map((id) => <Thumb key={id} id={id} on={n.picture.id === id} reduce={reduce} onUse={() => void use(id)} onRemove={() => void remove(id)} />)}
        <button
          type="button"
          aria-label="Choose a picture"
          title="Choose a picture"
          onClick={() => {
            // Windows' own window has the focus meanwhile: the notch stays open.
            hold(true);
            file.current?.click();
          }}
          className={`flex h-[40px] w-[64px] items-center justify-center soft-8 bg-[color-mix(in_srgb,currentColor_9%,transparent)] transition-transform active:scale-95 ${ring}`}
        >
          <Icon name="plus" size={15} />
        </button>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/avif" tabIndex={-1} aria-hidden className="hidden" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          hold(false);
          if (f) void add(f);
        }} onInput={() => hold(false)} />
        <p className="min-w-0 flex-1 text-[10.5px] leading-[1.35] opacity-70" role={err ? "alert" : undefined}>{err || "A smaller copy stays on this PC, never uploaded, and goes when you uninstall."}</p>
      </div>
      {n.picture.id && <Cropper n={n} />}
    </div>
  );
}

function Thumb({ id, on, reduce, onUse, onRemove }: { id: string; on: boolean; reduce: boolean; onUse: () => void; onRemove: () => void }) {
  const img = usePicture(id);
  return (
    <span className="group relative h-[40px] w-[64px] shrink-0">
      <button type="button" aria-label="Use this picture" aria-pressed={on} onClick={onUse} className={`block size-full overflow-hidden soft-8 bg-[color-mix(in_srgb,currentColor_9%,transparent)] ${ring}`} style={{ outline: on ? "2px solid var(--n-accent)" : undefined, outlineOffset: 1.5 }}>
        {img && <img src={img.src} alt="" draggable={false} className="size-full object-cover" style={{ animation: reduce ? undefined : "uis-notch-in 200ms ease both" }} />}
      </button>
      <button type="button" aria-label="Remove this picture" title="Remove" onClick={onRemove} className={`absolute -right-[5px] -top-[5px] flex size-[17px] items-center justify-center rounded-full bg-[#2b2d36] text-white opacity-0 shadow-[var(--lift-1)] transition-opacity group-hover:opacity-100 focus-visible:opacity-100 ${ring}`}>
        <Icon name="close" size={9} />
      </button>
    </span>
  );
}

/** The whole picture with the frame on it: drag, the wheel or a pinch, arrows
 *  and + and -. Written once the hand is off it. */
function Cropper({ n }: { n: N }) {
  const { shapes, hold } = useHost();
  const img = usePicture(n.picture.id);
  const [now, setNow] = useState<Crop | null>(null);
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; from: Crop } | null>(null);
  const saving = useRef(0);
  const crop: Crop = now ?? n.picture;
  const latest = useRef(crop);
  latest.current = crop;
  const save = useCallback((c: Crop, wait: number) => {
    setNow(c);
    window.clearTimeout(saving.current);
    saving.current = window.setTimeout(() => void Promise.all((["x", "y", "zoom"] as const).map((k) => setOverride(["notch", "picture", k], c[k]))).then(() => setNow(null)), wait);
  }, []);
  const open = shapes?.open;
  const ratio = open ? open.w / open.h : 2.3;
  const [w, h] = img ? [img.naturalWidth, img.naturalHeight] : [16, 9];
  const zoomBy = useCallback((f: number, wait: number) => save(settle({ ...latest.current, zoom: latest.current.zoom * f }, w, h, ratio), wait), [save, w, h, ratio]);
  useLayoutEffect(() => {
    const box = el.current;
    if (!box) return;
    // The wheel zooms here; the list behind it stays where it is.
    const wheel = (e: WheelEvent) => (e.preventDefault(), e.stopPropagation(), zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)), 260));
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  }, [zoomBy, !!img]);
  if (!img || !open || !shapes) return null;
  const f = frameOf(crop, w, h, ratio);
  const k = f.w / open.w;
  const strip = stripOf(f, shapes.closed.w / shapes.closed.h);
  const place = `translate(${f.x} ${f.y}) scale(${k}) translate(${-(open.cx - open.w / 2)} ${-open.y})`;
  const outline = pathOf(open);
  // As large as fits in the settings.
  const tall = Math.min(190, (430 * h) / w);
  const step = (dx: number, dy: number) => save(settle({ ...crop, x: crop.x + dx, y: crop.y + dy }, w, h, ratio), 300);
  return (
    <div
      ref={el}
      role="application"
      aria-label="Which part of the picture: drag, arrow keys to move, plus and minus to zoom"
      tabIndex={0}
      className={`relative cursor-grab touch-none overflow-hidden soft-10 active:cursor-grabbing ${ring}`}
      style={{ height: tall, width: (tall * w) / h, maxWidth: "100%" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, from: crop };
        hold(true);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const r = e.currentTarget.getBoundingClientRect();
        setNow(settle({ ...d.from, x: d.from.x + (e.clientX - d.x) / r.width, y: d.from.y + (e.clientY - d.y) / r.height }, w, h, ratio));
      }}
      onPointerUp={() => {
        drag.current = null;
        hold(false);
        save(latest.current, 0);
      }}
      onPointerCancel={() => ((drag.current = null), hold(false), setNow(null))}
      onDoubleClick={() => save({ x: 0.5, y: 0.5, zoom: ZOOM[0] }, 0)}
      onKeyDown={(e) => {
        const d = 0.02;
        const does: Record<string, () => void> = { ArrowLeft: () => step(-d, 0), ArrowRight: () => step(d, 0), ArrowUp: () => step(0, -d), ArrowDown: () => step(0, d), "+": () => zoomBy(1.12, 300), "=": () => zoomBy(1.12, 300), "-": () => zoomBy(1 / 1.12, 300) };
        if (!does[e.key]) return;
        e.preventDefault();
        e.stopPropagation();
        does[e.key]();
      }}
    >
      <img src={img.src} alt="" draggable={false} className="absolute inset-0 size-full" />
      <svg aria-hidden viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 size-full">
        <defs>
          <mask id="frame-hole">
            <rect width={w} height={h} fill="#fff" />
            <path d={outline} transform={place} fill="#000" />
          </mask>
        </defs>
        <rect width={w} height={h} fill="#08080c" fillOpacity={0.62} mask="url(#frame-hole)" />
        <path d={outline} transform={place} fill="none" stroke="#fff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        {/* What the closed notch shows of it. */}
        <rect x={strip.x} y={strip.y} width={strip.w} height={strip.h} fill="none" stroke="#fff" strokeOpacity={0.55} strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
