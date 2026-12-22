// Pill slider (control center / sound): white fill over a glass track, icon
// inside the track. Pointer-captured drag, wheel and arrow keys.
import { useRef, type ReactNode } from "react";

export function GlassSlider(props: { value: number; onChange: (v: number) => void; icon?: ReactNode; dark: boolean; label: string; height?: number; /** false: it changes only by pressing it or by its keys. */ wheel?: boolean }) {
  const h = props.height ?? 24;
  const track = useRef<HTMLDivElement>(null);
  const v = Math.max(0, Math.min(1, props.value));
  const set = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const knob = h;
    props.onChange(Math.max(0, Math.min(1, (clientX - r.left - knob / 2) / (r.width - knob))));
  };
  return (
    <div
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={`relative w-full cursor-default overflow-hidden rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${props.dark ? "bg-white/[.16]" : "bg-black/[.09]"}`}
      style={{ height: h }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(e.clientX);
      }}
      // Only a press that began here: not a drag that passes over it.
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && set(e.clientX)}
      onWheel={(e) => props.wheel !== false && props.onChange(Math.max(0, Math.min(1, v + (e.deltaY < 0 ? 0.02 : -0.02))))}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowUp") props.onChange(Math.min(1, v + 0.05));
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") props.onChange(Math.max(0, v - 0.05));
      }}
    >
      <div className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `calc(${h}px + (100% - ${h}px) * ${v})` }} />
      <div
        className="absolute top-0 rounded-full bg-white"
        style={{ width: h, height: h, left: `calc((100% - ${h}px) * ${v})`, boxShadow: "0 0 0 .5px rgba(0,0,0,.12), 0 1px 4px rgba(0,0,0,.28)" }}
      />
      {props.icon && <div className="pointer-events-none absolute left-0 top-0 flex items-center justify-center text-black/55" style={{ width: h, height: h }}>{props.icon}</div>}
    </div>
  );
}
