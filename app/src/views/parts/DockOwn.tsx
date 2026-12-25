// The dock's own settings, beside the dock itself (its nine dots): what is
// changed here shows in the dock at once.
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { ipc, type Pin } from "../../lib/ipc";
import { useIcon } from "../../lib/icons";
import { groupKey, isGroup, placedIn, withGroups, type AuraGroup } from "../../lib/auraGroups";
import { Icon } from "./Icon";
import { ORB, ORB_PRESETS, ORB_STATES, type OrbLook, type OrbState } from "../../lib/liquid/orb";
import { NAMES } from "../../lib/names";
import { ICON_LOOKS, ICON_SHAPES, PRO_WIDGETS, type DockWidget } from "../../lib/dock";
import { DEFAULTS, setOverride, type Settings } from "../../lib/settings";
import { ColourPick, Line, Pick, Row } from "../notch/Setup";
import { Switch } from "../notch/ui";
import { Orb } from "./Orb";

const ring = "outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]";
const PAGES = ["Look", "Orb", "Icons", "Apps", "Place"] as const;
/** What each state is for; the last two have nothing to show yet. */
const SAYS: Record<OrbState, string> = {
  idle: "Resting", thinking: "An app is starting", searching: "Search or the app grid is open", success: "It worked", error: "It did not work",
  listening: "Only here: there is no voice helper yet", speaking: "Only here: there is no voice helper yet",
};
const MEASURES: [keyof OrbLook, string, number, number, number][] = [
  ["speed", "Speed", 0, 4, 0.1], ["distortion", "Distortion", 0, 2, 0.05], ["clusterCount", "Shapes in it", 2, 14, 0.2], ["clusterSize", "Size of the shapes", 10, 45, 0.5],
  ["softness", "Softness", 0, 1, 0.01], ["relief", "Relief", 0, 6, 0.05], ["refraction", "Bends light", 0, 1, 0.01], ["reflection", "Reflections", 0, 2.5, 0.05], ["dispersion", "Splits colours", 0, 3, 0.05], ["grain", "Grain", 0, 1, 0.02],
];

export default function DockOwn({ s, dark, pins, onClose }: { s: Settings; dark: boolean; pins: Pin[]; onClose: () => void }) {
  const [page, setPage] = useState<(typeof PAGES)[number]>("Look");
  const [trying, setTrying] = useState<OrbState>("idle");
  const d = s.dock;
  const { orb } = d.aura;
  const look: OrbLook = { ...ORB, ...orb.look };
  const set = (k: string[], v: unknown) => void setOverride(["dock", ...k], v);
  const change = (k: keyof OrbLook, v: unknown) => set(["aura", "orb", "look", k], v);
  const onOff = (label: string, on: boolean, k: string[], hint?: string, flip = false) => (
    <Row label={label} hint={hint}><Switch label={label} on={flip ? !on : on} onChange={(v) => set(k, flip ? !v : v)} /></Row>
  );
  const level = useRef(0);
  const beat = () => (level.current = 0.45 + 0.4 * Math.sin(performance.now() / 170) * Math.sin(performance.now() / 610));
  const at = (label: string, v: number, k: string[], min: number, max: number, step: number, hint?: string) => (
    <Row label={label} hint={hint}><Line label={label} min={min} max={max} step={step} value={v} onChange={(x) => set(k, x)} /></Row>
  );
  return (
    <div role="dialog" aria-label={NAMES.auraDock} className="flex w-[392px] flex-col p-[12px] text-[12.5px]" style={{ ["--n-accent" as string]: "var(--uis-accent)" }}>
      <div className="flex items-center gap-[12px] px-[4px] pb-[10px]">
        <Orb look={look} state={page === "Orb" ? trying : "idle"} size={54} light={!dark} still={s.animations.reduceMotion} level={beat} />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold leading-tight">{NAMES.auraDock}</div>
          <div className="mt-[2px] truncate text-[11.5px] opacity-70">{page === "Orb" ? SAYS[trying] : "Everything here shows in the dock at once"}</div>
        </div>
      </div>
      <div role="tablist" aria-label="Settings of this dock" className={`mb-[4px] flex soft-10 p-[2px] ${dark ? "bg-white/10" : "bg-black/[.06]"}`}>
        {PAGES.map((p) => (
          <button key={p} type="button" role="tab" aria-selected={p === page} onClick={() => setPage(p)} className={`h-[26px] flex-1 soft-8 text-[12.5px] font-medium transition-colors ${ring} ${p === page ? (dark ? "bg-white/20" : "bg-white shadow-[var(--lift-1)]") : "opacity-75 hover:opacity-100"}`}>{p}</button>
        ))}
      </div>
      <div role="tabpanel" aria-label={page} className="h-[312px] overflow-y-auto overscroll-contain pr-[4px] [scrollbar-gutter:stable] [scrollbar-width:thin]">
        {page === "Look" && (
          <>
            {at("Glass tint", d.opacity, ["opacity"], 0, 1, 0.01, "From clear to tinted")}
            {at("Light at its edge", d.edge, ["edge"], 0, 1, 0.01)}
            {at("Blur behind it", d.blur, ["blur"], 0, 24, 1)}
            {at("Icon size", d.iconSizeVh, ["iconSizeVh"], 3.5, 10, 0.1)}
            {at("Room between icons", d.gap, ["gap"], 0.1, 0.7, 0.01)}
            {at("Away from the edge", d.edgeMarginVh, ["edgeMarginVh"], 0, 4, 0.05)}
          </>
        )}
        {page === "Orb" && (
          <>
            {onOff("Orb", orb.on, ["aura", "orb", "on"], "Click it to search and start apps")}
            <div className={orb.on ? "" : "opacity-40"} inert={!orb.on}>
              <Row label="Where it is"><Pick label="Where it is" value={orb.at} options={[["centre", "In the middle"], ["left", "At the left"]]} onChange={(v) => set(["aura", "orb", "at"], v)} /></Row>
              {at("Size of the orb", orb.size, ["aura", "orb", "size"], 0.6, 1.25, 0.01)}
              <div className="grid grid-cols-6 gap-[4px] border-b border-[color-mix(in_srgb,currentColor_9%,transparent)] py-[9px]" role="radiogroup" aria-label="Looks of the orb">
                {ORB_PRESETS.map((p) => (
                  <button key={p.id} type="button" role="radio" aria-checked={orb.preset === p.id} aria-label={p.label} onClick={() => void setOverride(["dock", "aura", "orb"], { ...orb, preset: p.id, look: { ...ORB, ...p.look } })} className={`flex flex-col items-center gap-[4px] soft-10 py-[6px] text-[11.5px] ${ring} ${orb.preset === p.id ? (dark ? "bg-white/15" : "bg-black/[.08]") : "hover:bg-[color-mix(in_srgb,currentColor_7%,transparent)]"}`}>
                    <Orb look={{ ...ORB, ...p.look }} state="idle" size={34} light={!dark} still />
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-[4px] border-b border-[color-mix(in_srgb,currentColor_9%,transparent)] px-[4px] py-[8px]" role="radiogroup" aria-label="Try what it does">
                <span className="mr-[4px]">Try</span>
                {ORB_STATES.map((x) => (
                  <button key={x} type="button" role="radio" aria-checked={trying === x} title={SAYS[x]} onClick={() => setTrying(x)} className={`h-[23px] rounded-full px-[9px] text-[11.5px] capitalize ${ring} ${trying === x ? "bg-[var(--uis-accent-fill)] text-white" : dark ? "bg-white/10" : "bg-black/[.06]"}`}>{x}</button>
                ))}
              </div>
              {(["baseColor", "colorA", "colorB", "colorC"] as const).map((k, i) => (
                <Row key={k} label={["Light", "Darkest", "Dark", "Middle"][i]}><ColourPick label={["Light", "Darkest", "Dark", "Middle"][i]} value={look[k]} onChange={(v) => change(k, v)} /></Row>
              ))}
              {MEASURES.map(([k, label, min, max, step]) => (
                <Row key={k} label={label}><Line label={label} min={min} max={max} step={step} value={look[k] as number} onChange={(v) => change(k, v)} /></Row>
              ))}
              <Row label="As it was designed">
                <button type="button" onClick={() => void setOverride(["dock", "aura", "orb"], { ...DEFAULTS.dock.aura.orb, look: { ...ORB } })} className={`h-[25px] soft-8 px-[11px] text-[12.5px] font-medium ${dark ? "bg-white/15" : "bg-black/[.08]"} ${ring}`}>Reset the orb</button>
              </Row>
            </div>
          </>
        )}
        {page === "Icons" && (
          <>
            <Row label="Icons"><Pick label="Icons" value={d.aura.icons} options={[["colour", "Full colour"], ["glass", "Glass"]]} onChange={(v) => set(["aura", "icons"], v)} /></Row>
            {onOff("One for each browser window", d.window.perWindow, ["window", "perWindow"], "With the picture of its profile")}
            {onOff("Running apps only", d.aura.runningOnly, ["aura", "runningOnly"], "Pinned apps show once they run")}
            {onOff("Magnification", d.magnification.enabled, ["magnification", "enabled"])}
            {at("How much they grow", d.magnification.scale, ["magnification", "scale"], 1.05, 1.8, 0.01)}
            {at("How many grow", d.magnification.range, ["magnification", "range"], 1, 3, 0.05)}
            {onOff("Mark open apps", d.showRunningDots, ["showRunningDots"], "Only under apps that are running")}
            {onOff("Recycle Bin", d.showTrash, ["showTrash"])}
            {onOff("Settings and On/Off", d.showUiSystem, ["showUiSystem"])}
          </>
        )}
        {page === "Apps" && <Apps s={s} dark={dark} pins={pins} />}
        {page === "Place" && (
          <>
            <Row label="Edge of the screen"><Pick label="Edge of the screen" value={d.position} options={[["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]]} onChange={(v) => (set(["position"], v), onClose())} /></Row>
            {onOff("Hide", d.away.on, ["away", "on"], "It comes when the pointer rests at the edge")}
            {onOff("Always there", d.stay, ["stay"], "Also over windows")}
            <Row label="Another dock" hint="Styles, and what all docks share">
              <button type="button" onClick={() => (void ipc.settingsJump("dock", ""), onClose())} className={`h-[25px] soft-8 px-[11px] text-[12.5px] font-medium ${dark ? "bg-white/15" : "bg-black/[.08]"} ${ring}`}>All dock settings</button>
            </Row>
          </>
        )}
      </div>
    </div>
  );
}

const PRO_PAGES = ["Look", "Widgets", "Icons", "Place"] as const;
/** The Pro dock's: the same panel, with what that dock has. */
export function ProOwn({ s, dark, onClose }: { s: Settings; dark: boolean; onClose: () => void }) {
  const [page, setPage] = useState<(typeof PRO_PAGES)[number]>("Look");
  const d = s.dock;
  const w = d.pro.widgets as DockWidget[];
  const set = (k: string[], v: unknown) => void setOverride(["dock", ...k], v);
  const onOff = (label: string, on: boolean, k: string[], hint?: string) => <Row label={label} hint={hint}><Switch label={label} on={on} onChange={(v) => set(k, v)} /></Row>;
  const at = (label: string, v: number, k: string[], min: number, max: number, step: number, hint?: string) => <Row label={label} hint={hint}><Line label={label} min={min} max={max} step={step} value={v} onChange={(x) => set(k, x)} /></Row>;
  const button = `h-[25px] soft-8 px-[11px] text-[12.5px] font-medium ${dark ? "bg-white/15" : "bg-black/[.08]"} ${ring}`;
  return (
    <div role="dialog" aria-label={NAMES.proDock} className="flex w-[392px] flex-col p-[12px] text-[12.5px]" style={{ ["--n-accent" as string]: "var(--uis-accent)" }}>
      <div className="px-[4px] pb-[10px]">
        <div className="text-[15px] font-semibold leading-tight">{NAMES.proDock}</div>
        <div className="mt-[2px] text-[11.5px] opacity-70">Everything here shows in the dock at once</div>
      </div>
      <div role="tablist" aria-label="Settings of this dock" className={`mb-[4px] flex soft-10 p-[2px] ${dark ? "bg-white/10" : "bg-black/[.06]"}`}>
        {PRO_PAGES.map((p) => (
          <button key={p} type="button" role="tab" aria-selected={p === page} onClick={() => setPage(p)} className={`h-[26px] flex-1 soft-8 text-[12.5px] font-medium transition-colors ${ring} ${p === page ? (dark ? "bg-white/20" : "bg-white shadow-[var(--lift-1)]") : "opacity-75 hover:opacity-100"}`}>{p}</button>
        ))}
      </div>
      <div role="tabpanel" aria-label={page} className="h-[312px] overflow-y-auto overscroll-contain pr-[4px] [scrollbar-gutter:stable] [scrollbar-width:thin]">
        {page === "Look" && (
          <>
            {at("Size", d.iconSizeVh, ["iconSizeVh"], 3.5, 10, 0.1)}
            {at("Glass", d.opacity, ["opacity"], 0, 1, 0.01, "From clear to tinted")}
            {at("Frost", Math.min(24, d.blur), ["blur"], 0, 24, 1)}
            {at("Edge light", d.edge, ["edge"], 0, 1, 0.01)}
            {at("Reflection", d.reflection, ["reflection"], 0, 1, 0.01)}
            {at("Shadow", d.shadow, ["shadow"], 0, 1, 0.01)}
            {at("Corners", d.radius, ["radius"], 0, 0.5, 0.01)}
            {onOff("Glint", d.pro.glint, ["pro", "glint"], "Light goes across the glass now and then")}
          </>
        )}
        {page === "Widgets" && (
          <>
            {d.position !== "bottom" && <p className="px-[4px] py-[8px] opacity-75">The widgets are there when the dock is at the bottom.</p>}
            {PRO_WIDGETS.filter((x) => x.id !== "launcher").map((x) => (
              <Row key={x.id} label={x.label} hint={x.hint}><Switch label={x.label} on={w.includes(x.id)} onChange={(v) => set(["pro", "widgets"], PRO_WIDGETS.map((y) => y.id).filter((y) => (y === x.id ? v : w.includes(y))))} /></Row>
            ))}
            <Row label="Clock"><Pick label="Clock" value={d.pro.clock} options={[["flip", "Digital"], ["analog", "Hands"]]} onChange={(v) => set(["pro", "clock"], v)} /></Row>
          </>
        )}
        {page === "Icons" && (
          <>
            <Row label="Colours"><Pick label="Colours" value={d.icons.look} options={ICON_LOOKS} onChange={(v) => set(["icons", "look"], v)} /></Row>
            <Row label="Shape"><Pick label="Shape" value={d.icons.shape} options={ICON_SHAPES} onChange={(v) => set(["icons", "shape"], v)} /></Row>
            {onOff("Magnification", d.magnification.enabled, ["magnification", "enabled"])}
            {at("How much they grow", d.magnification.scale, ["magnification", "scale"], 1.05, 2, 0.01)}
            {at("How many grow", d.magnification.range, ["magnification", "range"], 0.8, 3, 0.05)}
            {at("Room between icons", d.gap, ["gap"], 0.05, 0.7, 0.01)}
            {onOff("Mark open apps", d.showRunningDots, ["showRunningDots"], "Only under apps that are running")}
            {onOff("An icon for each browser window", d.pro.perWindow, ["pro", "perWindow"], "With its profile's picture and name")}
            {onOff("Recycle Bin", d.showTrash, ["showTrash"])}
            {onOff("Settings and On/Off", d.showUiSystem, ["showUiSystem"])}
          </>
        )}
        {page === "Place" && (
          <>
            <Row label="Edge of the screen"><Pick label="Edge of the screen" value={d.position} options={[["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]]} onChange={(v) => (set(["position"], v), onClose())} /></Row>
            <Row label="On the screen" hint={d.stay ? "Always there, also over windows" : d.away.on ? "It comes when the pointer rests at the edge" : "It makes room for a window in its place"}>
              <Pick label="On the screen" value={d.stay ? "stay" : d.away.on ? "hide" : "show"} options={[["stay", "Pinned"], ["show", "Smart"], ["hide", "Hide"]]} onChange={(v) => void setOverride(["dock"], { stay: v === "stay", away: { on: v === "hide" } })} />
            </Row>
            {at("Away from the edge", d.edgeMarginVh, ["edgeMarginVh"], 0, 3, 0.05)}
            <Row label="Another dock" hint="Styles, and what all docks share"><button type="button" onClick={() => (void ipc.settingsJump("dock", ""), onClose())} className={button}>All dock settings</button></Row>
          </>
        )}
      </div>
    </div>
  );
}

const ROW = 40;
/** What is kept in the dock, in its order: drag a row, take one out, add one.
 *  Rows glide to their places, and the dock itself does the same. */
function Apps({ s, dark, pins }: { s: Settings; dark: boolean; pins: Pin[] }) {
  const { groups } = s.dock.aura;
  const [find, setFind] = useState("");
  const [all, setAll] = useState<{ name: string; target: string }[]>([]);
  useEffect(() => void ipc.launcherApps().then(setAll, () => {}), []);
  const saved = useMemo(() => withGroups(pins.map((p) => p.key), groups, () => true), [pins, groups]);
  const [drag, setDrag] = useState<{ key: string; from: number; at: number; y: number; dy: number } | null>(null);
  // Until what was let go is saved it stays where it was put.
  const [put, setPut] = useState<string[] | null>(null);
  useEffect(() => setPut(null), [saved]);
  const base = put ?? saved;
  const keys = useMemo(() => {
    if (!drag) return base;
    const rest = base.filter((k) => k !== drag.key);
    return [...rest.slice(0, drag.at), drag.key, ...rest.slice(drag.at)];
  }, [base, drag]);
  const keep = (next: string[], g: AuraGroup[] = groups) => {
    const by = new Map(pins.map((p) => [p.key, p]));
    const seen = next.flatMap((k) => by.get(k) ?? []);
    void ipc.setConfig({ pinned: [...seen, ...pins.filter((p) => !next.includes(p.key) && g.some((x) => x.items.some((i) => i.key === p.key)))], overrides: { dock: { aura: { groups: placedIn(next, g) } } } });
  };
  const out = (key: string) => (isGroup(key) ? void setOverride(["dock", "aura", "groups"], placedIn(saved, groups).filter((g) => groupKey(g) !== key)) : keep(saved.filter((k) => k !== key)));
  const add = async (a: { name: string; target: string }) => {
    const pin = await ipc.pinFor(a.name, a.target).catch(() => null);
    setFind("");
    if (pin && !pins.some((p) => p.key === pin.key)) void ipc.setConfig({ pinned: [...pins, pin] });
  };
  const step = (key: string, by: number) => {
    const n = saved.indexOf(key);
    const rest = saved.filter((k) => k !== key);
    const to = Math.max(0, Math.min(rest.length, n + by));
    if (to === n) return;
    const next = [...rest.slice(0, to), key, ...rest.slice(to)];
    setPut(next);
    keep(next);
  };
  const end = (e: PointerEvent) => {
    if (!drag) return;
    setDrag(null);
    if (e.type !== "pointerup" || drag.at === drag.from) return;
    setPut(keys);
    keep(keys);
  };
  const q = find.trim().toLowerCase();
  const found = q ? all.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 6) : [];
  const small = `flex size-[24px] shrink-0 items-center justify-center rounded-full ${dark ? "hover:bg-white/15" : "hover:bg-black/10"} ${ring}`;
  return (
    <>
      <label className={`my-[8px] flex h-[30px] items-center gap-[8px] soft-10 px-[10px] ${dark ? "bg-white/10" : "bg-black/[.06]"}`}>
        <Icon name="search" size={14} />
        <input aria-label="Add an app" placeholder="Add an app" value={find} spellCheck={false} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Enter" && found[0] && void add(found[0])} className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-inherit placeholder:opacity-60" />
      </label>
      {q ? (
        <div role="list" aria-label="Apps found">
          {found.map((a) => (
            <div key={a.target} role="listitem" className="flex items-center gap-[10px] px-[4px]" style={{ height: ROW }}>
              <Pic icon={a.target} />
              <span className="min-w-0 flex-1 truncate">{a.name}</span>
              <button type="button" aria-label={`Add ${a.name}`} title="Add it to the dock" onClick={() => void add(a)} className={small}><Icon name="plus" size={14} /></button>
            </div>
          ))}
          {!found.length && <p className="px-[4px] py-[10px] opacity-70">No app of that name.</p>}
        </div>
      ) : (
        <div role="list" aria-label="Apps in the dock" className="relative" style={{ height: keys.length * ROW }}>
          {saved.map((key) => {
            const g = groups.find((x) => groupKey(x) === key);
            const pin = pins.find((p) => p.key === key);
            const name = g?.name ?? pin?.name ?? key;
            const held = drag?.key === key ? drag : null;
            const n = keys.indexOf(key);
            return (
              <div key={key} role="listitem" data-row={key} className={`group absolute inset-x-0 flex touch-none items-center gap-[10px] soft-10 px-[4px] ${held ? (dark ? "z-[1] bg-white/15 shadow-[var(--lift-2)]" : "z-[1] bg-white shadow-[var(--lift-2)]") : ""}`} style={{ height: ROW, transform: `translateY(${held ? held.from * ROW + held.dy : n * ROW}px)`, transition: held || s.animations.reduceMotion ? undefined : "transform 220ms var(--ease-land)" }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ key, from: n, at: n, y: e.clientY, dy: 0 });
                }}
                onPointerMove={(e) => {
                  if (!held) return;
                  const dy = Math.max(-held.from * ROW, Math.min((keys.length - 1 - held.from) * ROW, e.clientY - held.y));
                  setDrag({ ...held, dy, at: Math.round(held.from + dy / ROW) });
                }}
                onPointerUp={end}
                onPointerCancel={end}
              >
                <Icon name="grip" size={14} />
                {g ? <span className="grid size-[26px] shrink-0 grid-cols-2 place-content-center gap-[2px] soft-8 bg-white/15">{g.items.slice(0, 4).map((p) => <Pic key={p.key} icon={p.icon} size={10} />)}</span> : <Pic icon={pin?.icon ?? key} />}
                <span className="min-w-0 flex-1 truncate">{name}{g && <span className="opacity-65">{` · ${g.items.length} apps`}</span>}</span>
                <button type="button" aria-label={`${name}: earlier`} title="Earlier" disabled={!n} onClick={() => step(key, -1)} className={`${small} disabled:opacity-25`}><Icon name="up" size={13} /></button>
                <button type="button" aria-label={`${name}: later`} title="Later" disabled={n === keys.length - 1} onClick={() => step(key, 1)} className={`${small} disabled:opacity-25`}><Icon name="down" size={13} /></button>
                <button type="button" aria-label={g ? `Ungroup ${name}` : `Take ${name} out of the dock`} title={g ? "Its apps are single again" : "Out of the dock"} onClick={() => out(key)} className={small}><Icon name={g ? "folder" : "minus"} size={14} /></button>
              </div>
            );
          })}
        </div>
      )}
      <p className="px-[4px] py-[8px] text-[11.5px] leading-[1.45] opacity-70">In the dock itself: drag an icon to its place, or off the dock to take it out. Hold it over another and let go: they share a tile.</p>
    </>
  );
}

function Pic({ icon, size = 26 }: { icon: string; size?: number }) {
  const src = useIcon(icon);
  return src ? <img src={src} alt="" width={size} height={size} draggable={false} className="block shrink-0" /> : <span className="block shrink-0 rounded-[26%] bg-white/15" style={{ width: size, height: size }} />;
}
