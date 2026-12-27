// The dock as it is now, small, in Settings: the same things on it, laid out by
// the very function the dock itself is drawn from (lib/dock.ts), so what a slider
// does here is what it does there. Its glass and icons are only hinted at.
import { useEffect, useMemo, useRef, useState } from "react";
import { ipc, on, type Pin, type RunningApp } from "../../lib/ipc";
import { floats, geometry, onWallpaper, placesOf, widgetsOf } from "../../lib/dock";
import { useIcon } from "../../lib/icons";
import { arrange, places } from "../../lib/reorder";
import type { Settings } from "../../lib/settings";
import { soft } from "../../lib/shape";
import { usePower } from "../../lib/shellHooks";
import { useCells } from "./Rings";
import { Icon } from "./Icon";
import { NineDots } from "./DockWidgets";
import { NOBODY, buildItems, type Item } from "../Dock";
import { logoAt } from "../../lib/brand";

const SIGN = { clock: "clock", music: "music", quick: "tiles", recent: "history", battery: "battery", folder: "folder" } as const;
/** How much of a screen's depth is shown beside the dock. */
const DEEP = 1.35;

function Small({ it }: { it: Item }) {
  const src = useIcon(it.kind === "app" ? it.icon : null);
  if (it.kind === "trash") return <span className="flex size-full items-center justify-center text-white/85"><Icon name="trash" size={14} /></span>;
  const url = it.kind === "uis" ? logoAt(48) : src;
  return url ? <img src={url} alt="" draggable={false} className="block size-full" /> : <span className="block size-full rounded-[24%] bg-white/30" />;
}

export function DockLive({ s, pins, dark }: { s: Settings; pins: Pin[]; dark: boolean }) {
  const d = s.dock;
  const [apps, setApps] = useState<RunningApp[]>([]);
  useEffect(() => {
    void ipc.tracker().then((t) => t && setApps(t[0]), () => {});
    const un = on<RunningApp[]>("apps-changed", setApps);
    return () => void un.then((f) => f());
  }, []);
  const [mon, setMon] = useState({ width: screen.width, height: screen.height });
  useEffect(() => void ipc.monitor().then((m) => m && setMon({ width: m.width, height: m.height }), () => {}), []);
  const cells = useCells(usePower(), s.wireless.on);
  const battery = cells.length > 0;
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(560);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = new ResizeObserver(() => setWide(el.clientWidth));
    see.observe(el);
    return () => see.disconnect();
  }, []);

  const widgets = widgetsOf(d, battery);
  const items = useMemo(() => arrange(buildItems(pins, apps, s, widgets, NOBODY), places(d.order)), [pins, apps, s, widgets.join()]);
  const g = useMemo(() => geometry(s, mon, items.map((it) => (it.kind === "separator" ? { line: true } : { scale: d.appScale[(it.kind === "app" && it.of?.key) || it.key] ?? 1 })), window.devicePixelRatio || 1, battery), [s, mon, items, battery]);
  const flat = d.position === "bottom";
  const long = flat ? mon.width : mon.height;
  const at = useMemo(() => placesOf(g, long), [g, long]);
  // The whole edge of the screen, to scale; a side's is as high as fits here.
  const k = flat ? wide / long : 300 / long;
  const deep = (g.margin + Math.max(g.dockH, g.slab[1])) * DEEP + 12;
  /** Along the dock from `a` to `b`, across it `from` to `to` from the edge. */
  const put = (a: number, b: number, from: number, to: number) => (flat ? { left: a * k, width: (b - a) * k, bottom: from * k, height: (to - from) * k } : { top: a * k, height: (b - a) * k, [d.position]: from * k, width: (to - from) * k });
  const slab = d.style === "bar" ? [-20, long + 20] : at.dock;
  const light = dark || onWallpaper(d.style);
  const glass = d.style === "line" ? "var(--uis-accent)" : dark ? "rgba(96,98,108,.62)" : "rgba(250,250,252,.62)";
  const base = g.margin + g.padBottom;
  const move = s.animations.reduceMotion ? "" : "transition-[left,top,right,bottom,width,height] duration-150 ease-out";
  const scrolls = g.view < g.content - 0.5;
  return (
    <div className="px-[16px] pb-[10px] pt-[14px]">
      <div
        ref={box}
        role="img"
        aria-label={`The dock as it is now: ${items.filter((i) => i.kind !== "separator").length} things${widgets.length ? `, ${widgets.length} widgets` : ""}`}
        data-live={JSON.stringify({ long: g.long, thick: g.dockH, size: g.s, k })}
        className="relative overflow-hidden soft-13"
        style={{ height: flat ? deep * k + 14 : 300, width: "100%", background: dark ? "linear-gradient(135deg,#27405f,#4a2f5e)" : "linear-gradient(135deg,#8db8e2,#dba9c6)" }}
      >
        <div className="absolute" style={flat ? { left: 0, bottom: 0, width: long * k, height: "100%" } : { [d.position]: 0, top: 0, height: long * k, width: "100%" }}>
          {g.slab[1] > g.slab[0] && <span data-live-glass className={`absolute ${move}`} style={{ ...put(slab[0], slab[1], g.slab[0], g.slab[1]), ...soft(g.radius * k), background: glass, boxShadow: `inset 0 0 0 var(--hair) rgba(255,255,255,${dark ? 0.3 : 0.8})` }} />}
          {floats(d.style) && at.widgets.map(([a, b], i) => (
            <span key={widgets[i]} data-live-widget className={`absolute flex items-center justify-center text-white ${move}`} style={{ ...put(a, b, g.margin + g.row.inset, g.margin + g.row.inset + g.row.high), ...soft(g.row.high * k * 0.24), background: widgets[i] === "launcher" ? undefined : "rgba(20,23,31,.62)" }}>
              {widgets[i] === "launcher" ? <NineDots size={g.row.high * k * 0.5} /> : <Icon name={SIGN[widgets[i] as keyof typeof SIGN]} size={Math.max(8, Math.round(g.row.high * k * 0.5))} />}
            </span>
          ))}
          {at.things.map((p, i) => {
            const it = items[i];
            if (!p || !it) return null;
            const [a, b] = p;
            if (it.kind === "separator") return <span key={it.key} className={`absolute ${move}`} style={{ ...put((a + b) / 2 - 0.5 / k, (a + b) / 2 + 0.5 / k, g.margin + g.line.at - g.line.long / 2, g.margin + g.line.at + g.line.long / 2), background: light ? "rgba(255,255,255,.4)" : "rgba(0,0,0,.25)" }} />;
            const m = (a + b) / 2;
            return (
              <span key={it.key}>
                <span data-live-item className={`absolute ${move}`} style={put(a, b, base, base + b - a)}><Small it={it} /></span>
                {d.showRunningDots && it.kind === "app" && it.app && <span className={`absolute rounded-full ${move}`} style={{ ...put(m - 2.6 / k / 2, m + 2.6 / k / 2, g.margin + g.mark.at - 1.3 / k, g.margin + g.mark.at + 1.3 / k), background: light ? "rgba(255,255,255,.95)" : "rgba(0,0,0,.75)" }} />}
              </span>
            );
          })}
        </div>
      </div>
      <div className="mt-[6px] text-[11.5px] leading-[1.4] opacity-75" role="status">
        {scrolls ? "There is no room for all of it, even at the smallest size: turn the wheel over the dock to see the rest." : g.full ? "As long as this screen allows. Fewer apps or widgets, or less space between them, let the icons grow." : "Your dock on this screen, to scale."}
      </div>
    </div>
  );
}
