// The two panels of the floating dock: which widgets it has ("+"), and what is
// in its folder. Both open above the dock (Popup.tsx).
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ipc, type Pin } from "../../lib/ipc";
import { useIcon } from "../../lib/icons";
import { without } from "../../lib/auraGroups";
import { DOCK_WIDGETS, partsOf, type DockWidget } from "../../lib/dock";
import { setOverride, type Settings } from "../../lib/settings";
import { Icon } from "./Icon";

const ring = "outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]";
const save = (patch: object) => void setOverride(["dock", "window"], patch);

export function DockWidgetsPanel({ s, dark, onClose }: { s: Settings; dark: boolean; onClose: () => void }) {
  const w = s.dock.window;
  const flip = (id: DockWidget) => save({ widgets: w.widgets.includes(id) ? w.widgets.filter((x) => x !== id) : DOCK_WIDGETS.map((x) => x.id).filter((x) => x === id || w.widgets.includes(x)) });
  return (
    <div role="dialog" aria-label="Widgets in the dock" className="w-[286px] p-[8px]">
      <div className="px-[8px] pb-[6px] pt-[2px] font-semibold">Widgets</div>
      {DOCK_WIDGETS.map((x) => {
        const on = w.widgets.includes(x.id);
        return (
          <button key={x.id} type="button" role="switch" aria-checked={on} aria-label={x.label} onClick={() => flip(x.id)} className={`flex h-[40px] w-full items-center gap-[11px] rounded-[var(--uis-row-r,8px)] px-[9px] text-left ${dark ? "hover:bg-white/10" : "hover:bg-black/[.06]"} ${ring}`}>
            <span className="flex size-[26px] shrink-0 items-center justify-center soft-8" style={{ background: on ? "var(--uis-accent-fill)" : dark ? "rgba(255,255,255,.13)" : "rgba(0,0,0,.08)", color: on ? "#fff" : undefined }}><Icon name={x.icon} size={15} fill={on} /></span>
            <span className="min-w-0 flex-1 leading-[1.2]"><span className="block text-[13.5px] font-medium">{x.label}</span><span className="block truncate text-[11.5px] opacity-70">{x.hint}</span></span>
            {on && <Icon name="check" size={15} />}
          </button>
        );
      })}
      <div className={`mx-[6px] my-[6px] h-px ${dark ? "bg-white/[.12]" : "bg-black/[.1]"}`} />
      <div className={`flex h-[32px] items-center justify-between px-[9px] ${w.widgets.includes("clock") ? "" : "opacity-40"}`} inert={!w.widgets.includes("clock")}>
        <span>Clock</span>
        <span role="radiogroup" aria-label="Clock" className={`flex soft-10 p-[2px] ${dark ? "bg-white/10" : "bg-black/[.06]"}`}>
          {([["flip", "Digital"], ["analog", "Hands"]] as const).map(([v, name]) => (
            <button key={v} type="button" role="radio" aria-checked={w.clock === v} onClick={() => save({ clock: v })} className={`h-[22px] soft-8 px-[10px] text-[12.5px] font-medium ${ring} ${w.clock === v ? (dark ? "bg-white/20" : "bg-white shadow-[var(--lift-1)]") : "opacity-70 hover:opacity-100"}`}>{name}</button>
          ))}
        </span>
      </div>
      <button type="button" onClick={() => (void ipc.settingsJump("dock", ""), onClose())} className={`mt-[3px] flex h-[28px] w-full items-center rounded-[var(--uis-row-r,6px)] px-[9px] text-left hover:bg-[var(--uis-accent-fill)] hover:text-white ${ring}`}>All dock settings…</button>
    </div>
  );
}

/** Its apps in a grid. They fly out of the folder; one is taken out with its x,
 *  or by dragging it off the panel. `open`: windows of the apps that run. */
export function DockFolderPanel({ s, dark, pins, open, group, onClose }: { s: Settings; dark: boolean; pins: Pin[]; open: Record<string, number>; /** A group of the Aura dock instead of the folder. */ group?: string; onClose: () => void }) {
  const groups = s.dock.aura.groups;
  const g = group ? groups.find((x) => x.id === group) : undefined;
  const { folder, folderName } = group ? { folder: g?.items ?? [], folderName: g?.name ?? "" } : partsOf(s.dock);
  const kind = s.dock.style === "pro" ? "pro" : "window";
  const keep = (now: { folder?: Pin[]; folderName?: string }) =>
    group ? void setOverride(["dock", "aura", "groups"], groups.map((x) => (x.id === group ? { ...x, items: now.folder ?? x.items, name: now.folderName ?? x.name } : x))) : void setOverride(["dock", kind], now);
  // The last but one was taken out: there is no group any more.
  useEffect(() => void (group && !g && onClose()), [group, g]);
  const cols = Math.max(1, Math.min(4, folder.length));
  const [name, setName] = useState(folderName);
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ key: string; x: number; y: number; dx: number; dy: number; out: boolean } | null>(null);
  const moved = useRef(false);
  const takeOut = (p: Pin) => {
    // It is among the pinned apps already, unless it was unpinned elsewhere.
    void ipc.setConfig({ ...(pins.some((x) => x.key === p.key) ? {} : { pinned: [...pins, p] }), overrides: { dock: group ? { aura: { groups: without(groups, group, p.key) } } : { [kind]: { folder: folder.filter((x) => x.key !== p.key) } } } });
  };
  const go = (p: Pin) => {
    if (moved.current) return;
    void (open[p.key] ? ipc.activate(open[p.key]) : ipc.launch(p.target)).catch(() => {});
    onClose();
  };
  const end = (e: PointerEvent, p: Pin) => {
    if (!drag) return;
    setDrag(null);
    window.setTimeout(() => (moved.current = false), 60);
    if (e.type !== "pointerup" || !moved.current) return;
    if (drag.out) return takeOut(p);
    // Dropped on another: it takes that place.
    const over = [...(box.current?.querySelectorAll<HTMLElement>("[data-app]") ?? [])].find((el) => {
      const r = el.getBoundingClientRect();
      return el.dataset.app !== p.key && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (!over) return;
    const to = folder.findIndex((x) => x.key === over.dataset.app);
    const rest = folder.filter((x) => x.key !== p.key);
    keep({ folder: [...rest.slice(0, to), p, ...rest.slice(to)] });
  };
  return (
    <div ref={box} role="dialog" aria-label={folderName} className="p-[14px]" style={{ width: Math.max(2, cols) * 86 + 28 }}>
      <input aria-label="The folder's name" value={drag?.out ? "Let go: back in the dock" : name} readOnly={!!drag} maxLength={24} spellCheck={false} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== folderName && keep({ folderName: name.trim() || (group ? "Group" : "Apps") })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className={`mb-[10px] w-full soft-8 bg-transparent px-[6px] py-[3px] text-center text-[13.5px] font-semibold outline-none ${dark ? "hover:bg-white/10 focus:bg-white/10" : "hover:bg-black/[.06] focus:bg-black/[.06]"}`} />
      {!folder.length && <p className="px-[6px] pb-[8px] text-center text-[12.5px] leading-[1.4] opacity-75">Empty. Drag an app from the dock onto the folder.</p>}
      <div className="grid justify-center" style={{ gridTemplateColumns: `repeat(${cols}, 86px)` }}>
        {folder.map((p, i) => {
          const held = drag?.key === p.key ? drag : null;
          return (
            <div key={p.key} data-app={p.key} className="group relative" style={{ ["--from-x" as string]: `${(cols / 2 - (i % cols) - 0.5) * 86}px`, ["--from-y" as string]: `${(Math.ceil(folder.length / cols) - Math.floor(i / cols)) * 86}px`, animation: s.animations.reduceMotion ? undefined : `uis-dock-out 260ms var(--ease-land) ${i * 16}ms both`, zIndex: held ? 2 : undefined }}>
              <button
                type="button"
                title={p.name}
                onClick={() => go(p)}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  moved.current = false;
                  setDrag({ key: p.key, x: e.clientX, y: e.clientY, dx: 0, dy: 0, out: false });
                }}
                onPointerMove={(e) => {
                  if (!held || !(e.buttons & 1)) return;
                  const [dx, dy] = [e.clientX - held.x, e.clientY - held.y];
                  if (!moved.current) {
                    if (Math.hypot(dx, dy) < 5) return;
                    moved.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }
                  const r = box.current!.getBoundingClientRect();
                  setDrag({ ...held, dx, dy, out: e.clientX < r.left - 6 || e.clientX > r.right + 6 || e.clientY < r.top - 6 || e.clientY > r.bottom + 6 });
                }}
                onPointerUp={(e) => end(e, p)}
                onPointerCancel={(e) => end(e, p)}
                className={`flex w-full touch-none flex-col items-center gap-[6px] soft-13 px-[4px] pb-[7px] pt-[9px] ${held ? "" : dark ? "hover:bg-white/10" : "hover:bg-black/[.06]"} ${ring}`}
                style={{ transform: held && moved.current ? `translate(${held.dx}px, ${held.dy}px) scale(1.06)` : undefined, opacity: held?.out ? 0.5 : 1 }}
              >
                <Big pin={p} />
                <span className="w-full truncate text-center text-[11.5px]">{p.name}</span>
              </button>
              <button type="button" aria-label={`Take ${p.name} out of the folder`} title="Back to the dock" onClick={() => takeOut(p)} className={`absolute right-[7px] top-[4px] flex size-[18px] items-center justify-center rounded-full bg-[rgba(40,42,50,.92)] text-white opacity-0 shadow-[inset_0_0_0_var(--hair)_rgba(255,255,255,.3)] transition-opacity focus-visible:opacity-100 group-hover:opacity-100 ${ring}`}><Icon name="close" size={9} /></button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Big({ pin }: { pin: Pin }) {
  const src = useIcon(pin.icon);
  return src ? <img src={src} alt="" width={46} height={46} draggable={false} className="block drop-shadow-[var(--lift-1)]" /> : <span className="block size-[46px] rounded-[26%] bg-white/15" />;
}
