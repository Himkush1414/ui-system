// The notch's settings, inside the notch itself: a list of short sections and
// the rows of one of them. The Settings app keeps only on or off, the type and
// the size. Search (Settings, the launcher, the notch) finds every row here:
// the index is read from this file (lib/searchIndex.ts), so the labels are
// written out in the rows.
import { BESIDE } from "../../lib/beside";
import { wear } from "../../lib/notchPick";
import { ORB, ORB_PRESETS, type OrbLook } from "../../lib/liquid/orb";
import { BeadLook, type BeadColours } from "../parts/GlassBead";
import { STORE } from "../../lib/flavour";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { GRADIENTS, hex, rgb } from "../../lib/colour";
import { BACKS, SKIES, backColors, backPaint, skyOf, type BackId } from "../../lib/backgrounds";
import { gradientOf } from "./Backdrop";
import { glassOf, groundOf, isGlass, TINTS } from "../../lib/material";
import { PictureRows } from "./Picture";
import { BOARDS } from "../../lib/macTiles";
import { NAMES } from "../../lib/names";
import { ipc, on } from "../../lib/ipc";
import { isOn, type ModuleId } from "../../lib/modules";
import { useClock, usePower } from "../../lib/shellHooks";
import { WATCH, chosen, pick } from "../../lib/full";
import { Safe } from "./Safe";
import { usePowerAsk } from "./Power";
import { TimeMark } from "./Clocks";
import { ARRANGE, CLOCKS, limitsOf, NOTCH_STYLES, presetsOf, styleOf, SCENES, TILES, EYES, type DateLook, type EyesKind, type NotchSize, type NotchTile } from "../../lib/notch";
import { QUICK, QUICK_GROUPS, QUICK_MAX, quickList, type Quick } from "../../lib/quick";
import { setOverride, useLive, type Live, type Settings } from "../../lib/settings";
import { APP_NAME } from "../../lib/brand";
import { Icon, type IconName } from "../parts/Icon";
import { Chip, LineSlider, RoundButton, Solid, Switch, ring, soft, softer, useHost } from "./ui";
import { Buddy } from "./Buddy";
import { SkyBack } from "./SkyBack";
import { LayoutGlyph, ShapeGlyph } from "./Glyphs";
import { ACTIVITIES } from "../../lib/idle";
import { Places } from "./Weather";

type N = Settings["notch"];
type SectionProps = { n: N; live: Live; focus: boolean; onFocus: (on: boolean) => void };
const set = (k: string[], v: unknown) => void setOverride(["notch", ...k], v);

const SECTIONS: { id: string; label: string; icon: IconName; view: (p: SectionProps) => ReactNode }[] = [
  { id: "shape", label: "Shape and layout", icon: "panel", view: (p) => <ShapeSection {...p} /> },
  { id: "quick", label: "Quick actions", icon: "bolt", view: (p) => <QuickSection {...p} /> },
  { id: "eyes", label: "Eyes", icon: "smile", view: (p) => <EyesSection {...p} /> },
  { id: "look", label: "Colour and glass", icon: "appearance", view: (p) => <LookSection {...p} /> },
  { id: "motion", label: "Movement", icon: "motion", view: (p) => <MotionSection {...p} /> },
  { id: "size", label: "Exact size", icon: "zoom", view: (p) => <SizeSection {...p} /> },
  { id: "when", label: "When it shows", icon: "cursor", view: (p) => <WhenSection {...p} /> },
  { id: "clock", label: "Time and date", icon: "clock", view: (p) => <ClockSection {...p} /> },
  { id: "mac", label: NAMES.macNotch, icon: "desktops", view: (p) => <CutSection {...p} /> },
  { id: "full", label: NAMES.fullNotch, icon: "smile", view: (p) => <FullSection {...p} /> },
  { id: "pages", label: "Pages", icon: "tiles", view: (p) => <PagesSection {...p} /> },
  { id: "clip", label: "Clipboard", icon: "clipboard", view: (p) => <ClipSection {...p} /> },
  { id: "weather", label: "Weather, screen time", icon: "weather", view: (p) => <WeatherSection {...p} /> },
  { id: "messages", label: "Messages", icon: "alerts", view: (p) => <MessagesSection {...p} /> },
  { id: "reset", label: "Reset", icon: "refresh", view: (p) => <ResetSection {...p} /> },
];

/** A row to show and light up: from a search, or a page that needs it. */
export type SetupTarget = { section: string; label?: string; at: number };

export function SetupPage({ n, focus, onFocus, target }: { n: N; focus: boolean; onFocus: (on: boolean) => void; target: SetupTarget | null }) {
  const live = useLive();
  const { reduce } = useHost();
  const [at, setAt] = useState(target?.section ?? "shape");
  const rows = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!target) return;
    setAt(target.section);
    const t = window.setTimeout(() => {
      const el = [...(rows.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])].find((e) => e.dataset.row === target.label);
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      el.classList.remove("uis-flash");
      void el.offsetWidth;
      el.classList.add("uis-flash");
    }, 140);
    return () => clearTimeout(t);
  }, [target]);
  useEffect(() => {
    // Braces: scrollTo answers with a promise, and React would call that as the clean-up.
    rows.current?.scrollTo({ top: 0 });
  }, [at]);
  if (!live) return null;
  const s = SECTIONS.find((x) => x.id === at) ?? SECTIONS[0];
  return (
    <div className="grid h-full grid-cols-[158px_minmax(0,1fr)] gap-[12px]">
      <div
        role="tablist"
        aria-label="Notch settings"
        aria-orientation="vertical"
        className="uis-scroll flex min-h-0 flex-col gap-[1px] overflow-y-auto"
        onKeyDown={(e) => {
          const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          const next = d && SECTIONS[SECTIONS.indexOf(s) + d];
          if (!next) return;
          e.preventDefault();
          setAt(next.id);
          e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[SECTIONS.indexOf(next)]?.focus();
        }}
      >
        {SECTIONS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x === s} tabIndex={x === s ? 0 : -1} onClick={() => setAt(x.id)} className={`flex h-[29px] shrink-0 items-center gap-[9px] soft-10 px-[9px] text-left text-[12.5px] ${ring} ${x === s ? "bg-[color-mix(in_srgb,currentColor_16%,transparent)] font-semibold" : `opacity-75 ${softer}`}`}>
            <Icon name={x.icon} size={16} fill={x === s} />
            <span className="truncate">{x.label}</span>
          </button>
        ))}
      </div>
      <div ref={rows} key={s.id} role="tabpanel" aria-label={s.label} className="uis-scroll min-h-0 overflow-y-auto pr-[2px]" style={reduce ? undefined : { animation: "uis-notch-page 160ms ease both" }}>
        <Safe name={`setup, ${s.id}`}>{s.view({ n, live, focus, onFocus })}</Safe>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- parts

export function Row({ label, hint, children, off }: { label: string; hint?: string; children?: ReactNode; off?: boolean }) {
  return (
    <div data-row={label} inert={off} className={`flex min-h-[38px] flex-wrap items-center justify-between gap-x-[12px] gap-y-[4px] border-b border-[color-mix(in_srgb,currentColor_9%,transparent)] px-[4px] py-[6px] transition-opacity last:border-0 ${off ? "opacity-40" : ""}`}>
      <span className="min-w-0 flex-[1_1_130px]">
        <span className="block text-[12.5px] font-medium">{label}</span>
        {hint && <span className="block text-[11.5px] leading-[1.35] opacity-70">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

export function Pick<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <span role="radiogroup" aria-label={label} className={`flex max-w-full flex-wrap soft-10 p-[2px] ${soft}`}>
      {options.map(([v, name]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={`h-[22px] soft-10 px-[9px] text-[11.5px] font-medium ${ring} ${v === value ? "bg-[color-mix(in_srgb,currentColor_22%,transparent)]" : "opacity-70 hover:opacity-100"}`}>
          {name}
        </button>
      ))}
    </span>
  );
}

/** Saves at most every 80 ms while it is dragged; `late`: only when let go
 *  (a slider that would move away from under the cursor). */
export function Line({ value, min, max, step, onChange, label, late }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string; late?: boolean }) {
  const [v, setV] = useState(value);
  const last = useRef(0);
  const timer = useRef(0);
  const down = useRef(false);
  useEffect(() => {
    if (!down.current) setV(value);
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const save = (x: number) => {
    last.current = performance.now();
    onChange(x);
  };
  const move = (f: number) => {
    const x = Number((Math.round((min + f * (max - min)) / step) * step).toFixed(3));
    setV(x);
    clearTimeout(timer.current);
    if (late && down.current) return;
    const since = performance.now() - last.current;
    if (!late && since > 80) save(x);
    else timer.current = window.setTimeout(() => save(x), late ? 250 : 80 - since);
  };
  const shown = useRef(v);
  shown.current = v;
  return (
    <span
      className="flex w-[150px] shrink-0"
      onPointerDownCapture={() => (down.current = true)}
      onPointerUp={() => {
        down.current = false;
        clearTimeout(timer.current);
        if (shown.current !== value) save(shown.current);
      }}
      onPointerCancel={() => (down.current = false)}
    >
      <LineSlider label={label} accent value={(v - min) / (max - min)} onChange={move} />
    </span>
  );
}

const SWATCHES = ["#0e0e12", "#1f2a44", "#3b1f9e", "#0b5a6b", "#1f5a3a", "#7a2a4a", "#8a3b1f", "#f6f6f9", "#ff8fa8", "#ffc46b", "#7fe0b0", "#7cc4ff"];
/** Colours to tap, or one's own mixed below them. Windows' own colour window
 *  would open outside the notch and close it. "" is the look's own colour. */
export function ColourPick({ value, onChange, label, own }: { value: string; onChange: (v: string) => void; label: string; own?: boolean }) {
  const [mixing, setMixing] = useState(false);
  const [h, s, l] = toHsl(rgb(value) ?? [125, 92, 245]);
  const dot = (c: string) => (
    <button key={c} type="button" role="radio" aria-checked={value.toLowerCase() === c} aria-label={`${label}: ${c || "as designed"}`} title={c || "As designed"} onClick={() => onChange(c)} className={`flex size-[19px] items-center justify-center rounded-full text-[11.5px] shadow-[inset_0_0_0_var(--line)_rgba(128,128,128,.55)] ${ring}`} style={{ background: c || undefined, outline: value.toLowerCase() === c ? "2px solid var(--n-accent)" : undefined, outlineOffset: 2 }}>
      {c ? "" : <Icon name="refresh" size={11} />}
    </button>
  );
  return (
    <span className="flex max-w-full flex-col items-end gap-[6px]">
      <span role="radiogroup" aria-label={label} className="flex flex-wrap justify-end gap-[7px] py-[3px]">
        {own && dot("")}
        {SWATCHES.map(dot)}
        <button type="button" aria-expanded={mixing} aria-label={`${label}: mix your own`} title="Mix your own" onClick={() => setMixing((m) => !m)} className={`flex size-[19px] items-center justify-center rounded-full ${ring}`} style={{ background: "conic-gradient(#ff5f6d,#ffc371,#8be78b,#5fd3ff,#9b7bff,#ff5f6d)" }}>
          {value && !SWATCHES.includes(value.toLowerCase()) && <span className="size-[9px] rounded-full shadow-[0_0_0_1.5px_#fff]" style={{ background: value }} />}
        </button>
      </span>
      {mixing && (
        <span className="grid grid-cols-[auto_auto] items-center gap-x-[9px] text-[11.5px]">
          <span className="opacity-75">Hue</span>
          <Line label={`${label}, hue`} min={0} max={359} step={1} value={h} onChange={(v) => onChange(hex(fromHsl(v, Math.max(s, 0.25), Math.min(0.85, Math.max(0.12, l)))))} />
          <span className="opacity-75">Strength</span>
          <Line label={`${label}, strength`} min={0} max={1} step={0.02} value={s} onChange={(v) => onChange(hex(fromHsl(h, v, l)))} />
          <span className="opacity-75">Light</span>
          <Line label={`${label}, light`} min={0.04} max={0.96} step={0.02} value={l} onChange={(v) => onChange(hex(fromHsl(h, s, v)))} />
        </span>
      )}
    </span>
  );
}

function toHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const [hi, lo] = [Math.max(x, y, z), Math.min(x, y, z)];
  const l = (hi + lo) / 2;
  const d = hi - lo;
  if (!d) return [0, 0, l];
  const h = hi === x ? ((y - z) / d + 6) % 6 : hi === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (k: number) => {
    const m = (k + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(m - 3, 9 - m, 1)));
  };
  return [f(0), f(8), f(4)];
}

// ---------------------------------------------------------- shape and layout

function ShapeSection({ n }: SectionProps) {
  const card = (id: string, label: string, hint: string, on: boolean, choose: () => void, picture: ReactNode) => (
    <button key={id} type="button" role="radio" aria-checked={on} aria-label={label} title={hint} onClick={choose} className={`flex min-w-0 flex-col gap-[3px] soft-10 p-[6px] pb-[5px] text-[11.5px] font-medium transition-[background,transform] active:scale-[.97] ${ring} ${on ? "bg-[color-mix(in_srgb,var(--n-accent)_30%,transparent)] shadow-[inset_0_0_0_var(--line)_color-mix(in_srgb,var(--n-accent)_70%,transparent)]" : `${soft} ${softer}`}`}>
      {picture}
      <span className="w-full truncate text-center">{label}</span>
    </button>
  );
  const size = n.sizes[n.style];
  const sizes = presetsOf(n.style);
  const preset = sizes.find((p) => (Object.keys(p.size) as (keyof NotchSize)[]).every((k) => p.size[k] === size[k]));
  return (
    <>
      <Row label="Shape" hint={styleOf(n.style).hint} />
      <div role="radiogroup" aria-label="Shape" className="grid grid-cols-3 gap-[5px] pb-[8px]">
        {NOTCH_STYLES.map((s) => card(s.id, s.label, s.hint, n.style === s.id, () => { set(["style"], s.id); wear(n, s.id); }, <ShapeGlyph id={s.id} />))}
      </div>
      <Row label="Content layout" hint={(ARRANGE.find((a) => a.id === n.layout) ?? ARRANGE[0]).hint} />
      <div role="radiogroup" aria-label="Content layout" className="grid grid-cols-4 gap-[5px] pb-[8px]">
        {ARRANGE.map((a) => card(a.id, a.label, a.hint, (ARRANGE.some((x) => x.id === n.layout) ? n.layout : "own") === a.id, () => set(["layout"], a.id), <LayoutGlyph icons={a.id === "own" ? styleOf(n.style).icons : a.id} />))}
      </div>
      <Row label="Size" hint={preset ? undefined : "Your own, under Exact size."}>
        <Pick label="Size" value={preset?.id ?? ""} options={sizes.map((p): [string, string] => [p.id, p.label])} onChange={(v) => set(["sizes", n.style], sizes.find((p) => p.id === v)!.size)} />
      </Row>
    </>
  );
}

// ------------------------------------------------------------ quick actions

/** Does one of the fixed list. What ends something asks first: a second tap. */
export function QuickButton({ q, live, focus, onFocus, small, onRemove }: { q: Quick; live: Live; focus: boolean; onFocus: (on: boolean) => void; small?: boolean; onRemove?: () => void }) {
  const { close } = useHost();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState(false);
  const [muted, setMuted] = useState<boolean | null>(null);
  const way = q.way;
  const askPower = usePowerAsk();
  const mic = "notch" in way && way.notch === "mic";
  useEffect(() => {
    if (mic) void ipc.mic().then(setMuted).catch(() => {});
  }, [mic]);
  useEffect(() => {
    if (!sure && !error) return;
    const t = window.setTimeout(() => {
      setSure(false);
      setError(false);
    }, 3000);
    return () => clearTimeout(t);
  }, [sure, error]);
  const lit = "module" in way ? isOn(live.config.modules, way.module as ModuleId) : "notch" in way && (way.notch === "focus" ? focus : mic && !!muted);
  const go = async () => {
    if ("power" in way) return askPower(way.power);
    if (q.sure && !sure) return setSure(true);
    setSure(false);
    try {
      if ("module" in way) await ipc.setConfig({ modules: { [way.module]: { enabled: !lit } } });
      else if ("page" in way) {
        close();
        await ipc.settingsJump(way.page, "");
      } else if ("sys" in way) {
        // Keys go to the window behind once the notch is out of the way.
        close();
        await ipc.action(way.sys);
      } else if ("own" in way) {
        close();
        await ipc.quickDo(way.own);
      } else if (way.notch === "off") await ipc.setEnabled(false);
      else if (way.notch === "focus") onFocus(!focus);
      else if (way.notch === "play") await ipc.mediaDo("play-pause");
      else setMuted(await ipc.micMute(!muted));
      ipc.orbNote(true);
    } catch {
      ipc.orbNote(false);
      setError(true);
    }
  };
  const text = sure ? q.sure! : error ? "Not possible" : q.label;
  if (small)
    return (
      <button type="button" aria-label={text} title={text} aria-pressed={lit || undefined} onClick={() => void go()} className={`flex h-[30px] shrink-0 items-center justify-center gap-[6px] rounded-full transition-colors ${sure ? "bg-[#d63a30] px-[11px] text-white" : `w-[30px] ${lit ? "bg-[var(--uis-accent-fill)] text-white" : `${soft} ${softer}`}`} ${ring}`}>
        <Icon name={q.icon} size={16} fill={lit} />
        {sure && <span className="text-[11.5px] font-medium">{q.sure}</span>}
      </button>
    );
  return (
    <span className="group relative flex min-w-0">
      <button type="button" aria-label={text} title={text} aria-pressed={lit || undefined} onClick={() => void go()} className={`flex h-[72px] w-full min-w-0 flex-col justify-between soft-13 p-[9px] text-left transition-[background,transform] duration-150 active:scale-[.97] ${ring} ${sure ? "bg-[#d63a30] text-white" : lit ? "bg-[var(--uis-accent-fill)] text-white" : `${soft} ${softer}`}`}>
        <Icon name={q.icon} size={19} fill={lit} />
        <span className="line-clamp-2 w-full text-[11.5px] font-medium leading-[1.2]">{text}</span>
      </button>
      {onRemove && (
        <span className={`absolute right-[2px] top-[2px] opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 ${sure || lit ? "text-white" : ""}`}>
          <RoundButton icon="close" label={`Take away: ${q.label}`} size={22} iconSize={11} onClick={onRemove} />
        </span>
      )}
    </span>
  );
}

function QuickSection({ n, live, focus, onFocus }: SectionProps) {
  const [adding, setAdding] = useState(false);
  const mine = quickList(n.quick);
  const save = (list: Quick[]) => set(["quick"], list.map((q) => q.id));
  if (adding)
    return (
      <div>
        <div className="flex h-[30px] items-center gap-[4px]">
          <RoundButton icon="left" label="Back" size={26} iconSize={14} onClick={() => setAdding(false)} />
          <span className="text-[12.5px] font-semibold">Choose what the button does</span>
        </div>
        {QUICK_GROUPS.map((g) => {
          const list = QUICK.filter((q) => q.group === g && !mine.includes(q));
          return list.length ? (
            <div key={g}>
              <div className="px-[4px] pb-[4px] pt-[8px] text-[11.5px] font-semibold opacity-70">{g}</div>
              <div className="grid grid-cols-2 gap-[4px]">
                {list.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      save([...mine, q]);
                      setAdding(false);
                    }}
                    className={`flex h-[30px] min-w-0 items-center gap-[8px] soft-10 px-[9px] text-left text-[12.5px] ${soft} ${softer} ${ring}`}
                  >
                    <Icon name={q.icon} size={15} />
                    <span className="truncate">{q.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null;
        })}
      </div>
    );
  return (
    <div data-row="Quick actions" className="grid grid-cols-4 gap-[8px]">
      {mine.map((q) => (
        <QuickButton key={q.id} q={q} live={live} focus={focus} onFocus={onFocus} onRemove={() => save(mine.filter((x) => x !== q))} />
      ))}
      {Array.from({ length: QUICK_MAX - mine.length }, (_, i) => (
        <button key={i} type="button" aria-label="Add a button" title="Add a button" onClick={() => setAdding(true)} className={`flex h-[72px] items-center justify-center soft-13 border-[1.5px] border-dashed border-[color-mix(in_srgb,currentColor_26%,transparent)] opacity-70 transition-opacity hover:opacity-100 ${ring}`}>
          <Icon name="plus" size={18} />
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- sections

/** The designs that have eyebrows. */
const BROWED: EyesKind[] = ["normal", "wide", "glasses"];

function EyesSection({ n }: SectionProps) {
  const { reduce } = useHost();
  const orbs = n.style === "drop";
  const off = !n.face.on;
  return (
    <>
      <Row label="Eyes beside the time" hint="They blink and glance around.">
        <Switch label="Eyes beside the time" on={n.face.on} onChange={(v) => set(["face", "on"], v)} />
      </Row>
      <BeadLook.Provider value={n.orb}>
      <div role="radiogroup" aria-label="Eyes" className="grid grid-cols-5 gap-[6px] py-[6px]">
        {EYES.map((e) => {
          const on = n.face.kind === e.id;
          return (
            <button key={e.id} type="button" role="radio" aria-checked={on} onClick={() => setOverride(["notch", "face"], { ...n.face, kind: e.id, on: true })} className={`flex h-[62px] min-w-0 flex-col items-center justify-between soft-10 pb-[5px] pt-[9px] text-[11.5px] transition-[background,opacity] ${ring} ${soft} ${on ? "opacity-100 shadow-[inset_0_0_0_1.5px_var(--n-accent)]" : "opacity-75 hover:opacity-100"}`}>
              <Buddy kind={e.id} height={27} mood="calm" look={[0, 0]} brows={n.face.brows} color={n.face.color} lively={!reduce && on} playful={n.face.playful} music={false} />
              <span className="w-full truncate text-center">{e.label}</span>
            </button>
          );
        })}
      </div>
      </BeadLook.Provider>
      <Row label="Activity" hint="While nobody touches it, the time or the date steps aside for a moment. The cursor brings it back at once.">
        <Pick label="Activity" value={n.activity} options={ACTIVITIES} onChange={(v) => set(["activity"], v)} />
      </Row>
      <Row label="Headphones with music" hint="They put them on, nod with the beat and listen. Only how loud it is gets read, never the sound." off={off}>
        <Switch label="Headphones with music" on={n.face.music} onChange={(v) => set(["face", "music"], v)} />
      </Row>
      <Row label="Eyebrows" off={off || !BROWED.includes(n.face.kind)}>
        <Switch label="Eyebrows" on={n.face.brows} onChange={(v) => set(["face", "brows"], v)} />
      </Row>
      <Row label="Moods" hint="Surprised by a message, happy with music, sleepy at night and while you focus." off={off}>
        <Switch label="Moods" on={n.face.moods} onChange={(v) => set(["face", "moods"], v)} />
      </Row>
      <Row label="Playful reactions" hint="They look where you click and blink; many fast clicks make them dizzy. The click does what it always does." off={off || reduce}>
        <Switch label="Playful reactions" on={n.face.playful} onChange={(v) => set(["face", "playful"], v)} />
      </Row>
      <Row label="Follow the cursor" hint="Looks where the cursor is, a few times a second." off={off}>
        <Switch label="Follow the cursor" on={n.face.follow} onChange={(v) => set(["face", "follow"], v)} />
      </Row>
      <Row label="Orb colours" hint="Of the Orb eyes, and of the orb in the Drop." off={!orbs}>
        <span className="flex flex-wrap gap-[5px]">
          {ORB_PRESETS.map((p) => {
            const c = { baseColor: ORB.baseColor, colorA: ORB.colorA, colorB: ORB.colorB, colorC: ORB.colorC, ...only4(p.look) };
            return <Chip key={p.id} on={ORB_KEYS.every((k) => n.orb[k] === c[k])} onClick={() => set(["orb"], c)}>{p.label}</Chip>;
          })}
        </span>
      </Row>
      <Row label="Orb, light" off={!orbs}>
        <ColourPick label="Orb, light" value={n.orb.baseColor} onChange={(v) => set(["orb", "baseColor"], v)} />
      </Row>
      <Row label="Orb, middle" off={!orbs}>
        <ColourPick label="Orb, middle" value={n.orb.colorC} onChange={(v) => set(["orb", "colorC"], v)} />
      </Row>
      <Row label="Orb, dark" off={!orbs}>
        <ColourPick label="Orb, dark" value={n.orb.colorB} onChange={(v) => set(["orb", "colorB"], v)} />
      </Row>
      <Row label="Orb, darkest" off={!orbs}>
        <ColourPick label="Orb, darkest" value={n.orb.colorA} onChange={(v) => set(["orb", "colorA"], v)} />
      </Row>
      <Row label="Face size" off={off}>
        <Line label="Face size" min={0.7} max={1.3} step={0.05} value={n.face.size} onChange={(v) => set(["face", "size"], v)} />
      </Row>
      <Row label="Face colour" off={off}>
        <ColourPick own label="Face colour" value={n.face.color} onChange={(v) => set(["face", "color"], v)} />
      </Row>
    </>
  );
}

const ORB_KEYS = ["baseColor", "colorA", "colorB", "colorC"] as const;
const only4 = (l: Partial<OrbLook>) => Object.fromEntries(ORB_KEYS.filter((k) => l[k]).map((k) => [k, l[k]])) as Partial<BeadColours>;

/** A small picture of a background. */
function swatch(id: BackId, hue = ""): string {
  const c = backColors(id, "#c2466b")!;
  // Glass is shown over something, or there is nothing to see.
  const m = glassOf(id);
  if (m) return `${backPaint(id, c)}, linear-gradient(rgba(${groundOf(hue, false)},${m === "fog" ? 0.62 : hue ? 0.4 : 0.22}), rgba(${groundOf(hue, false)},${m === "fog" ? 0.62 : hue ? 0.4 : 0.22})), linear-gradient(120deg, #6f86b8, #b98ba6 55%, #d8a878)`;
  return id === "glass" ? `${backPaint("glass", c)}, linear-gradient(120deg, #4a5670, #6a5570)` : id === "aurora" ? `radial-gradient(70% 120% at 12% 0%, ${hex(c[1])}, transparent), radial-gradient(70% 120% at 92% 8%, ${hex(c[2])}, transparent), radial-gradient(60% 90% at 50% 110%, ${hex(c[3])}, transparent), ${hex(c[0])}` : backPaint(id, c);
}

function LookSection({ n }: SectionProps) {
  const { dark, reduce } = useHost();
  const g = gradientOf(n.paint, true);
  const openPaint = g ? `linear-gradient(115deg, ${g.from}, ${g.to})` : n.paint.back !== "none" ? swatch(n.paint.back) : dark ? "#0b0b0e" : "#f4f4f7";
  const gradients = [{ id: "none", label: "No gradient", from: "", to: "" }, ...GRADIENTS, { id: "custom", label: "Your own", from: n.paint.from, to: n.paint.to }];
  return (
    <>
      <div data-row="Background" role="radiogroup" aria-label="Background" className="grid grid-cols-5 gap-[6px] pb-[7px] pt-[2px]">
        {BACKS.map((b) => {
          const on = n.paint.back === b.id;
          return (
            <button key={b.id} type="button" role="radio" aria-checked={on} title={b.hint} onClick={() => (b.id === "picture" ? setOverride(["notch", "paint"], { ...n.paint, back: b.id, shut: "same", gradient: "none" }) : set(["paint", "back"], b.id))} className={`flex flex-col items-center gap-[3px] soft-10 p-[3px] pb-[4px] text-[10.5px] font-medium transition-transform active:scale-[.97] ${ring} ${on ? "bg-[color-mix(in_srgb,var(--n-accent)_26%,transparent)]" : softer}`}>
              <span aria-hidden className="block h-[27px] w-full soft-8 shadow-[inset_0_0_0_var(--line)_rgba(128,128,128,.35)]" style={{ background: b.id === "none" ? (dark ? "#0b0b0e" : "#f4f4f7") : swatch(b.id, n.paint.hue) }} />
              {b.id === "none" && !dark ? "Plain" : b.label}
            </button>
          );
        })}
      </div>
      {n.paint.back === "picture" && (
        <>
          <Row label="Picture behind the notch" hint={n.picture.id ? "Inside the frame is what the open notch shows; the dashed strip is the closed one." : "Choose one with +."} />
          <PictureRows n={n} />
          <Row label="Picture blur" off={!n.picture.id}>
            <Line label="Picture blur" min={0} max={1} step={0.05} value={n.picture.blur} onChange={(v) => set(["picture", "blur"], v)} />
          </Row>
          <Row label="Picture dim" hint="Where the picture is bright it is dimmed more by itself, so that text always reads." off={!n.picture.id}>
            <Line label="Picture dim" min={0} max={0.9} step={0.05} value={n.picture.dim} onChange={(v) => set(["picture", "dim"], v)} />
          </Row>
          <Row label="Picture tint" off={!n.picture.id}>
            <ColourPick own label="Picture tint" value={n.picture.tint} onChange={(v) => set(["picture", "tint"], v)} />
          </Row>
          <Row label="Reset the picture" off={!n.picture.id}>
            <Chip onClick={() => setOverride(["notch", "picture"], { id: n.picture.id })}>Reset</Chip>
          </Row>
        </>
      )}
      {(glassOf(n.paint.back) || glassOf(n.paint.shut)) && (
        <>
          <Row label="Glass tint" off={n.paint.solid}>
            <span className="flex items-center gap-[7px]" role="radiogroup" aria-label="Glass tint">
              {TINTS.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={n.paint.hue === t.id} aria-label={t.label} title={t.label} onClick={() => set(["paint", "hue"], t.id)} className={`flex size-[21px] items-center justify-center rounded-full shadow-[inset_0_0_0_var(--line)_rgba(128,128,128,.55)] transition-transform active:scale-90 ${ring}`} style={{ background: t.id ? `linear-gradient(160deg, color-mix(in srgb, ${t.id} 70%, #fff), ${t.id})` : undefined, outline: n.paint.hue === t.id ? "2px solid var(--n-accent)" : undefined, outlineOffset: 2 }}>
                  {!t.id && <Icon name="close" size={11} />}
                </button>
              ))}
            </span>
          </Row>
          <Row label="Tint of your own" off={n.paint.solid}>
            <ColourPick own label="Tint of your own" value={n.paint.hue} onChange={(v) => set(["paint", "hue"], v)} />
          </Row>
          <Row label="Fog" hint="Text stays readable over anything: opened, the glass thickens as far as it must; closed, the letters get a soft rim." off={n.paint.solid}>
            <Line label="Fog" min={0} max={1} step={0.05} value={n.paint.haze} onChange={(v) => set(["paint", "haze"], v)} />
          </Row>
        </>
      )}
      <Row label="Moving sky" hint="Behind every page and the closed notch. It rests while nobody looks." />
      <div role="radiogroup" aria-label="Moving sky" className="grid grid-cols-5 gap-[6px] pb-[7px]">
        {[{ id: "none" as BackId, sky: null, label: "None" }, ...SKIES].map((b) => {
          const on = b.sky ? n.paint.back === b.id : !skyOf(n.paint.back);
          return (
            <button key={b.id} type="button" role="radio" aria-checked={on} onClick={() => (b.sky || !on) && setOverride(["notch", "paint"], { ...n.paint, back: b.id, shut: b.sky ? "same" : skyOf(n.paint.shut) ? "" : n.paint.shut })} className={`flex flex-col items-center gap-[3px] soft-10 p-[3px] pb-[4px] text-[10.5px] font-medium transition-transform active:scale-[.97] ${ring} ${on ? "bg-[color-mix(in_srgb,var(--n-accent)_26%,transparent)]" : softer}`}>
              <span aria-hidden className="relative block h-[27px] w-full overflow-hidden soft-8 shadow-[inset_0_0_0_var(--line)_rgba(128,128,128,.35)]">
                {b.sky ? <SkyBack kind={b.sky} moving={!reduce && on} veil={0} /> : <span className="absolute left-1/2 top-1/2 h-[1.5px] w-[16px] -translate-x-1/2 rounded-full bg-current opacity-50" />}
              </span>
              {b.label}
            </button>
          );
        })}
      </div>
      <Row label="A light for each page" hint="On a background, every page has a soft colour in its corner." off={n.paint.back === "none"}>
        <Switch label="A light for each page" on={n.paint.pages} onChange={(v) => set(["paint", "pages"], v)} />
      </Row>
      <Row label="Look" hint={n.look === "dark" ? "Dark in Light mode too." : "Follows Light and Dark."}>
        <Pick label="Look" value={n.look} options={[["dark", "Dark"], ["auto", "Automatic"]]} onChange={(v) => set(["look"], v)} />
      </Row>
      <Row label="Material">
        <Pick
          label="Material"
          value={n.paint.solid ? "solid" : n.paint.lens ? "lens" : "glass"}
          options={[["glass", "Glass"], ["lens", "Clear glass"], ["solid", "Solid"]]}
          // Clear glass needs something of ours to bend.
          onChange={(v) => {
            set(["paint", "solid"], v === "solid");
            set(["paint", "lens"], v === "lens");
            if (v !== "lens") return;
            if (isGlass(n.paint.back) || n.paint.back === "none") set(["paint", "back"], "aurora");
            if (!n.paint.shut || isGlass(n.paint.shut)) set(["paint", "shut"], "same");
          }}
        />
      </Row>
      <Row label="How much it bends" hint="Clear glass bends the background you chose, at its rim. What is behind the window is not bent: that would need a look at your screen, and this app never takes one." off={n.paint.solid || !n.paint.lens}>
        <Line label="How much it bends" min={0} max={1} step={0.05} value={n.paint.bend} onChange={(v) => set(["paint", "bend"], v)} />
      </Row>
      <Row label="Tint" off={n.paint.solid || !!glassOf(n.paint.back)}>
        <Line label="Tint" min={0.4} max={1} step={0.02} value={n.tint} onChange={(v) => set(["tint"], v)} />
      </Row>
      <Row label="Blur" off={n.paint.solid || !!glassOf(n.paint.back)}>
        <Line label="Blur" min={0} max={24} step={1} value={n.blur} onChange={(v) => set(["blur"], v)} />
      </Row>
      <Row label="Gradient" hint="Text turns dark or white, whichever reads better on it.">
        <span className="flex gap-[7px]" role="radiogroup" aria-label="Gradient">
          {gradients.map((g) => (
            <button key={g.id} type="button" role="radio" aria-checked={n.paint.gradient === g.id} aria-label={g.label} title={g.label} onClick={() => set(["paint", "gradient"], g.id)} className={`flex size-[21px] items-center justify-center rounded-full shadow-[inset_0_0_0_var(--line)_rgba(128,128,128,.55)] ${ring}`} style={{ background: g.from ? `linear-gradient(115deg, ${g.from}, ${g.to})` : undefined, outline: n.paint.gradient === g.id ? "2px solid var(--n-accent)" : undefined, outlineOffset: 2 }}>
              {(g.id === "none" || g.id === "custom") && <Icon name={g.id === "none" ? "close" : "edit"} size={11} />}
            </button>
          ))}
        </span>
      </Row>
      {n.paint.gradient === "custom" && (
        <>
          <Row label="Your gradient, left">
            <ColourPick label="Gradient, left colour" value={n.paint.from} onChange={(v) => set(["paint", "from"], v)} />
          </Row>
          <Row label="Your gradient, right">
            <ColourPick label="Gradient, right colour" value={n.paint.to} onChange={(v) => set(["paint", "to"], v)} />
          </Row>
        </>
      )}
      <Row label="While it is closed" hint="What is behind the time and the date." />
      <div role="radiogroup" aria-label="Background while closed" className="grid grid-cols-6 gap-[6px] pb-[8px]">
        {[{ id: "none", label: dark ? "Black" : "Plain", paint: dark ? "#0b0b0e" : "#f4f4f7" }, { id: "same", label: "As open", paint: openPaint }, ...[...BACKS.filter((b) => b.id !== "none"), ...(skyOf(n.paint.shut) ? SKIES.filter((x) => x.id === n.paint.shut) : [])].map((b) => ({ id: b.id as string, label: b.label, paint: swatch(b.id) })), ...GRADIENTS.map((g) => ({ id: `to:${g.id}`, label: g.label, paint: `linear-gradient(115deg, ${g.from}, ${g.to})` }))].map((b) => {
          const on = (n.paint.shut || "none") === b.id;
          return (
            <button key={b.id} type="button" role="radio" aria-checked={on} title={b.label} onClick={() => set(["paint", "shut"], b.id)} className={`flex min-w-0 flex-col items-center gap-[3px] soft-10 p-[3px] pb-[4px] text-[10.5px] font-medium transition-transform active:scale-[.97] ${ring} ${on ? "bg-[color-mix(in_srgb,var(--n-accent)_26%,transparent)]" : softer}`}>
              <span aria-hidden className="block h-[19px] w-full rounded-b-[8px] rounded-t-[2px] shadow-[inset_0_0_0_var(--line)_rgba(128,128,128,.35)]" style={{ background: b.paint }} />
              <span className="w-full truncate text-center">{b.label}</span>
            </button>
          );
        })}
      </div>
      <Row label="Colour while closed">
        <ColourPick own label="Colour while closed" value={n.paint.closed} onChange={(v) => set(["paint", "closed"], v)} />
      </Row>
      <Row label="Colour while open">
        <ColourPick own label="Colour while open" value={n.paint.open} onChange={(v) => set(["paint", "open"], v)} />
      </Row>
      <Row label="Highlights from the song's picture">
        <Switch label="Highlights from the song's picture" on={n.paint.art} onChange={(v) => set(["paint", "art"], v)} />
      </Row>
      <Row label="Edge light">
        <Line label="Edge light" min={0} max={1} step={0.05} value={n.edge} onChange={(v) => set(["edge"], v)} />
      </Row>
      <Row label="Shadow">
        <Line label="Shadow" min={0} max={1} step={0.05} value={n.shadow} onChange={(v) => set(["shadow"], v)} />
      </Row>
    </>
  );
}

const MOTION: Record<N["motion"]["kind"], string> = {
  none: "The glass alone.",
  waves: "Soft waves along the lower edge.",
  flow: "Colours that drift into each other.",
  glow: "A light that breathes.",
  beat: "Moves with how loud the music is. Nothing is recorded.",
};
function MotionSection({ n }: SectionProps) {
  const off = n.motion.kind === "none";
  return (
    <>
      <Row label="Opening speed">
        <Line label="Opening speed" min={0.6} max={1.6} step={0.05} value={n.speed} onChange={(v) => set(["speed"], v)} />
      </Row>
      <Row label="Moving background" hint={MOTION[n.motion.kind]}>
        <Pick label="Moving background" value={n.motion.kind} options={[["none", "None"], ["waves", "Waves"], ["flow", "Flow"], ["glow", "Glow"], ["beat", "Music"]]} onChange={(v) => set(["motion", "kind"], v)} />
      </Row>
      <Row label="Background speed" off={off}>
        <Line label="Background speed" min={0.4} max={2} step={0.1} value={n.motion.speed} onChange={(v) => set(["motion", "speed"], v)} />
      </Row>
      <Row label="Background strength" off={off}>
        <Line label="Background strength" min={0.15} max={1} step={0.05} value={n.motion.strength} onChange={(v) => set(["motion", "strength"], v)} />
      </Row>
      <Row label="Background colours" off={off}>
        <span className="flex flex-col items-end">
          {n.motion.colors.map((c, i) => (
            <ColourPick key={i} label={`Background colour ${i + 1}`} value={c} onChange={(v) => set(["motion", "colors"], n.motion.colors.map((x, j) => (j === i ? v : x)))} />
          ))}
        </span>
      </Row>
      <Row label="Background while closed too" hint="Moves there only while the cursor is on it or something plays." off={off}>
        <Switch label="Background while closed too" on={n.motion.closed} onChange={(v) => set(["motion", "closed"], v)} />
      </Row>
    </>
  );
}

/** Only of the type shaped like a camera's cut-out. */
function CutSection({ n }: SectionProps) {
  const off = n.style !== "mac";
  return (
    <>
      {off && <p className="px-[4px] pb-[4px] pt-[6px] text-[12.5px] leading-[1.4] opacity-75">These belong to the notch type "{NAMES.macNotch}". Choose it under Shape and layout.</p>}
      <Row label="Closed, while a song plays" off={off}>
        <Pick label="Closed, while a song plays" value={n.mac.closed} options={[["song", "The song"], ["time", "The time"]]} onChange={(v) => set(["mac", "closed"], v)} />
      </Row>
      <Row label="Battery beside the time" hint="A small ring, on laptops only." off={off}>
        <Switch label="Battery beside the time" on={n.mac.battery} onChange={(v) => set(["mac", "battery"], v)} />
      </Row>
      <Row label="Tiles on Home" hint="The pencil on Home adds, removes and moves them." off={off}>
        <Chip onClick={() => set(["mac", "boards"], BOARDS)}>As at first</Chip>
      </Row>
    </>
  );
}

/** Only of the short, very wide type. */
function FullSection({ n }: SectionProps) {
  const has = !!usePower()?.hasBattery;
  const off = n.style !== "full";
  const four = chosen(n.full.faces, has).map((w) => w.id);
  return (
    <>
      {off && <p className="px-[4px] pb-[4px] pt-[6px] text-[12.5px] leading-[1.4] opacity-75">These belong to the notch type "{NAMES.fullNotch}". Choose it under Shape and layout.</p>}
      <Row label="The four faces" hint="A new one takes the last one's place." off={off}>
        <span className="flex flex-wrap gap-[5px]">
          {WATCH.filter((w) => w.id !== "battery" || has).map((w) => <Chip key={w.id} on={four.includes(w.id)} onClick={() => set(["full", "faces"], pick(four, w.id))}>{w.label}</Chip>)}
        </span>
      </Row>
    </>
  );
}

function SizeSection({ n }: SectionProps) {
  const size = n.sizes[n.style];
  const px = (k: keyof NotchSize, label: string) => <Line late label={label} min={limitsOf(n.style)[k][0]} max={limitsOf(n.style)[k][1]} step={2} value={size[k]} onChange={(v) => set(["sizes", n.style, k], v)} />;
  return (
    <>
      <Row label="Closed width" hint={`${size.w} px. Never narrower than what it shows.`}>{px("w", "Closed width")}</Row>
      <Row label="Closed height" hint={`${size.h} px`}>{px("h", "Closed height")}</Row>
      <Row label="Open width" hint={`${size.openW} px`}>{px("openW", "Open width")}</Row>
      <Row label="Open height" hint={`${size.openH} px`}>{px("openH", "Open height")}</Row>
      <Row label="Text and icons grow with the notch">
        <Switch label="Text and icons grow with the notch" on={n.fit} onChange={(v) => set(["fit"], v)} />
      </Row>
      <Row label="Curves" hint="How round its corners are.">
        <Line label="Curves" min={0.3} max={1.4} step={0.05} value={n.curves} onChange={(v) => set(["curves"], v)} />
      </Row>
    </>
  );
}

const IDLE: Record<N["idle"], string> = {
  smart: "On the empty desktop. It steps aside when a window reaches it.",
  always: "Over windows too. It then covers the middle of title bars and browser tabs of maximized windows.",
  sometimes: "Hidden, but comes out for a moment with news and every quarter of an hour.",
  hover: "Hidden until the cursor rests at the top centre.",
};
function WhenSection({ n }: SectionProps) {
  const { close, reduce } = useHost();
  return (
    <>
      <Row label="At rest" hint={IDLE[n.idle]}>
        <Pick label="At rest" value={n.idle} options={[["smart", "Smart"], ["always", "Always"], ["sometimes", "Now and then"], ["hover", "On call"]]} onChange={(v) => set(["idle"], v)} />
      </Row>
      <Row label="Keep it hidden" hint={n.away.on ? "Away until the cursor comes to the top centre, or a file is dragged there." : "The same as Hide on Home. After Ctrl+Alt+Shift+R it is always back."}>
        <Switch label="Keep it hidden" on={n.away.on} onChange={(v) => set(["away", "on"], v)} />
      </Row>
      <Row label="It comes after" hint={`${(n.away.show / 1000).toFixed(2)} s at the top centre.`} off={!n.away.on}>
        <Line label="It comes after" min={50} max={1000} step={50} value={n.away.show} onChange={(v) => set(["away", "show"], v)} />
      </Row>
      <Row label="It goes after" hint={`${(n.away.leave / 1000).toFixed(2)} s without the cursor.`} off={!n.away.on}>
        <Line label="It goes after" min={200} max={2000} step={50} value={n.away.leave} onChange={(v) => set(["away", "leave"], v)} />
      </Row>
      <Row label="Shrink when nobody uses it" hint={n.shrink.on ? "Then only its eyes are left. The cursor brings everything back at once." : "The closed notch stays as it is."}>
        <span className="flex items-center gap-[8px]">
          {n.shrink.on && <Pick label="Shrink after" value={String(n.shrink.after)} options={[["60", "1 min"], ["90", "1½ min"], ["120", "2 min"]]} onChange={(v) => set(["shrink", "after"], Number(v))} />}
          <Switch label="Shrink when nobody uses it" on={n.shrink.on} onChange={(v) => set(["shrink", "on"], v)} />
        </span>
      </Row>
      <Row label="Say hello at the start" hint={reduce ? "Not while movement is reduced." : "Battery and time, then a word written by hand. Once each time Dream UI starts."}>
        <span className="flex items-center gap-[8px]">
          <Chip onClick={() => (close(), window.dispatchEvent(new Event("uis-hello")))}>Play it now</Chip>
          <Switch label="Say hello at the start" on={n.hello} onChange={(v) => set(["hello"], v)} />
        </span>
      </Row>
      <Row label="The logo says hello too" hint="Our logo, with its dunes flowing, beside the time at the start." off={!n.hello || reduce}>
        <Switch label="The logo says hello too" on={n.helloLogo} onChange={(v) => set(["helloLogo"], v)} />
      </Row>
      <Row label="Wait before it opens" hint={`${(n.hoverMs / 1000).toFixed(2)} s with the cursor on it. A click opens it at once.`}>
        <Line label="Wait before it opens" min={80} max={1000} step={20} value={n.hoverMs} onChange={(v) => set(["hoverMs"], v)} />
      </Row>
      <Row label="Wait before a hidden notch comes out" hint={`${(n.revealMs / 1000).toFixed(2)} s with the cursor at the top centre and no button held.`}>
        <Line label="Wait before a hidden notch comes out" min={150} max={1500} step={50} value={n.revealMs} onChange={(v) => set(["revealMs"], v)} />
      </Row>
      <Row label="Home after a while" hint="Not used for a while, it opens on the time, the weather and your music instead of the last page.">
        <Switch label="Home after a while" on={n.home.on} onChange={(v) => set(["home", "on"], v)} />
      </Row>
      <Row label="What Home shows" hint="Scenes move behind a large time. A tap on one brings the buttons." off={!n.home.on}>
        <span />
      </Row>
      <Chips label="What Home shows" off={!n.home.on} value={n.home.scene} options={[["classic", "Classic"], ["mix", "Surprise me"], ...SCENES.map((s) => [s.id, s.label] as const)]} onChange={(v) => set(["home", "scene"], v)} />
      <Row label="How long that is" hint={n.home.after === 1 ? "1 minute" : `${n.home.after} minutes`} off={!n.home.on}>
        <Line label="How long that is" min={1} max={10} step={0.5} value={n.home.after} onChange={(v) => set(["home", "after"], v)} />
      </Row>
      <Row label="Depth of that zone" hint={`${n.zonePx} px from the top, at any scaling.`}>
        <Line label="Depth of that zone" min={5} max={10} step={1} value={n.zonePx} onChange={(v) => set(["zonePx"], v)} />
      </Row>
    </>
  );
}

const DATES: Record<DateLook, string> = { none: "Only the time.", short: "Mon 7 Dec", weekday: "Monday", long: "Monday 7 December", numeric: "7/12" };
const DATE_COLORS = [["accent", "Accent", "var(--n-accent)"], ["", "As the time", "currentColor"], ["#ffb454", "Amber", "#ffb454"], ["#5fd6a4", "Mint", "#5fd6a4"], ["#ff8fa8", "Rose", "#ff8fa8"], ["#a99bff", "Violet", "#a99bff"]] as const;

/** One of many short words. */
function Chips<T extends string>({ label, value, options, onChange, off }: { label: string; value: T; options: (readonly [T, string])[]; onChange: (v: T) => void; off?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} inert={off} className={`flex flex-wrap gap-[5px] pb-[8px] ${off ? "opacity-45" : ""}`}>
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} className={`h-[26px] rounded-full px-[11px] text-[11.5px] font-medium transition-[background,transform] active:scale-[.96] ${ring} ${value === id ? "bg-[var(--uis-accent-fill)] text-white" : `${soft} ${softer}`}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

function ClockSection({ n }: SectionProps) {
  const now = useClock(n.clock.seconds);
  return (
    <>
      <div data-row="Clock style" role="radiogroup" aria-label="Clock style" className="grid grid-cols-4 gap-[6px] pb-[6px]">
        {CLOCKS.map((c) => {
          const on = n.clock.face === c.id;
          return (
            <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => set(["clock", "face"], c.id)} className={`flex h-[58px] min-w-0 flex-col items-center justify-between overflow-hidden soft-10 px-[4px] pb-[5px] pt-[7px] text-[11.5px] ${ring} ${soft} ${on ? "shadow-[inset_0_0_0_1.5px_var(--n-accent)]" : softer}`}>
              <span className="flex h-[27px] items-center text-[13.5px]"><TimeMark look={{ ...n.clock, face: c.id, seconds: false }} now={now} k={0.95} height={c.id === "tape" ? 27 : 31} /></span>
              <span>{c.label}</span>
            </button>
          );
        })}
      </div>
      <Row label="Colour of the date" off={n.clock.date === "none"}>
        <span role="radiogroup" aria-label="Colour of the date" className="flex gap-[5px]">
          {DATE_COLORS.map(([id, label, color]) => (
            <button key={label} type="button" role="radio" aria-checked={n.clock.color === id} aria-label={label} title={label} onClick={() => set(["clock", "color"], id)} className={`flex size-[24px] items-center justify-center rounded-full ${ring} ${n.clock.color === id ? "shadow-[inset_0_0_0_1.5px_currentColor]" : ""}`}>
              <span className="size-[14px] rounded-full shadow-[inset_0_0_0_var(--line)_color-mix(in_srgb,currentColor_25%,transparent)]" style={{ background: color }} />
            </button>
          ))}
        </span>
      </Row>
      <Row label="Hours">
        <Pick label="Hours" value={n.clock.hours} options={[["auto", "As Windows"], ["12", "12 h"], ["24", "24 h"]]} onChange={(v) => set(["clock", "hours"], v)} />
      </Row>
      <Row label="Date" hint={DATES[n.clock.date]}>
        <Pick label="Date" value={n.clock.date} options={[["none", "None"], ["short", "Short"], ["weekday", "Weekday"], ["long", "Long"], ["numeric", "Numbers"]]} onChange={(v) => set(["clock", "date"], v)} />
      </Row>
      <Row label="Seconds">
        <Switch label="Seconds" on={n.clock.seconds} onChange={(v) => set(["clock", "seconds"], v)} />
      </Row>
      <Row label="Moving bars while something plays" hint="They rest after a few seconds, so an idle notch costs nothing.">
        <Switch label="Moving bars while something plays" on={n.songSign} onChange={(v) => set(["songSign"], v)} />
      </Row>
      <Row label="Beside the song" hint={BESIDE.find((b) => b.id === n.music.beside)?.hint}><span /></Row>
      <Chips label="Beside the song" value={n.music.beside} options={BESIDE.map((b) => [b.id, b.label] as const)} onChange={(v) => set(["music", "beside"], v)} />
      <Row label="Lyrics" hint="A button beside the player. The words come from .lrc or .txt files of your own.">
        <Switch label="Lyrics" on={n.lyrics} onChange={(v) => set(["lyrics"], v)} />
      </Row>
      <Row label="Folder with lyrics" hint="Only read, never changed. Nothing is looked up on the internet. Files named “Artist - Title.lrc” fit best." off={!n.lyrics}>
        <LyricsFolder />
      </Row>
      <Chips label="Song progress" value={!n.songLine.on ? "off" : n.songLine.style} options={[["aurora", "Aurora"], ["wave", "Wave"], ["off", "Off"]]} onChange={(v) => set(["songLine"], v === "off" ? { on: false } : { on: true, style: v })} />
    </>
  );
}

function PagesSection({ n }: SectionProps) {
  const shown = n.tiles.filter((id) => TILES.some((t) => t.id === id));
  const save = (ids: NotchTile[]) => ids.length && set(["tiles"], ids);
  const move = (i: number, d: number) => {
    const next = [...shown];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save(next);
  };
  return (
    <div data-row="Pages in the open notch">
      {[...shown, ...TILES.map((t) => t.id).filter((id) => !shown.includes(id))].map((id) => {
        const t = TILES.find((x) => x.id === id)!;
        const i = shown.indexOf(id);
        return (
          <div key={id} className={`flex h-[34px] items-center gap-[9px] border-b border-[color-mix(in_srgb,currentColor_9%,transparent)] px-[4px] last:border-0 ${i < 0 ? "opacity-65" : ""}`}>
            <Icon name={t.icon} size={16} />
            <span className="min-w-0 flex-1 truncate text-[12.5px]">{t.label}</span>
            {i >= 0 && (
              <>
                <RoundButton icon="up" label={`Move ${t.label} up`} size={24} iconSize={12} disabled={i === 0} onClick={() => move(i, -1)} />
                <RoundButton icon="down" label={`Move ${t.label} down`} size={24} iconSize={12} disabled={i === shown.length - 1} onClick={() => move(i, 1)} />
              </>
            )}
            <Switch label={t.label} on={i >= 0} disabled={i >= 0 && shown.length === 1} onChange={(v) => save(v ? [...shown, id] : shown.filter((x) => x !== id))} />
          </div>
        );
      })}
    </div>
  );
}

function ClipSection({ n }: SectionProps) {
  const off = !n.clipboard.on;
  return (
    <>
      <Row label="Keep a clipboard history" hint="Text, pictures and files you copy. In memory only, never logged or sent. What password managers mark as private is never recorded. Switching this off forgets all but your snippets.">
        <Switch label="Keep a clipboard history" on={n.clipboard.on} onChange={(v) => set(["clipboard", "on"], v)} />
      </Row>
      <Row label="Copies to keep" hint={`The last ${n.clipboard.keep}, besides pinned ones and your snippets.`} off={off}>
        <Line label="Copies to keep" min={5} max={50} step={1} value={n.clipboard.keep} onChange={(v) => set(["clipboard", "keep"], v)} />
      </Row>
      <Row label="Largest copy to keep" hint={`${n.clipboard.maxMb} MB. Larger ones are left out.`} off={off}>
        <Line label="Largest copy to keep" min={1} max={20} step={1} value={n.clipboard.maxMb} onChange={(v) => set(["clipboard", "maxMb"], v)} />
      </Row>
      <Row label="Clear when the PC locks" hint="Pinned copies and snippets stay." off={off}>
        <Switch label="Clear when the PC locks" on={n.clipboard.clearOnLock} onChange={(v) => set(["clipboard", "clearOnLock"], v)} />
      </Row>
      <Row label="Keep the history across restarts" hint="Saved on this PC, encrypted for your Windows account. Turning this off deletes that file." off={off}>
        <Switch label="Keep the history across restarts" on={n.clipboard.remember} onChange={(v) => set(["clipboard", "remember"], v)} />
      </Row>
    </>
  );
}

function WeatherSection({ n }: SectionProps) {
  return (
    <>
      <Row label="Weather" hint="Asks MET Norway about the place on screen, only while it is on screen. Your location is never read.">
        <Switch label="Weather" on={n.weather.on} onChange={(v) => set(["weather", "on"], v)} />
      </Row>
      <div data-row="City" className="py-[3px]">
        <Places w={n.weather} />
      </div>
      <Row label="Temperature" off={!n.weather.on}>
        <Pick label="Temperature" value={n.weather.units} options={[["auto", "By region"], ["c", "°C"], ["f", "°F"]]} onChange={(v) => set(["weather", "units"], v)} />
      </Row>
      <Row label="Count screen time" hint="Names of apps and minutes only, for seven days, on this PC. Switching it off deletes them.">
        <Switch label="Count screen time" on={n.screentime.on} onChange={(v) => set(["screentime", "on"], v)} />
      </Row>
      {!STORE && (
        <Row label="Agents, for developers" hint="A page with your Claude Code projects: the names of its session folders and when they last changed, never what is in them. Only while the page is open; nothing is kept.">
          <Switch label="Agents, for developers" on={n.agents.on} onChange={(v) => { set(["agents", "on"], v); set(["tiles"], v ? [...n.tiles.filter((x) => x !== "agents"), "agents"] : n.tiles.filter((x) => x !== "agents")); }} />
        </Row>
      )}
    </>
  );
}

function MessagesSection({ n, live }: SectionProps) {
  const reading = live.config.general.readNotifications === true;
  const [asking, setAsking] = useState(false);
  if (asking)
    return (
      <div role="alertdialog" aria-label="Let the notch show your notifications?" className="px-[4px] text-[12.5px] leading-[1.45]">
        <div className="sticky top-0 flex items-center justify-between gap-[8px]">
          <span className="text-[13.5px] font-semibold">Let the notch show your notifications?</span>
          <div className="flex shrink-0 items-center gap-[8px]">
            <Chip onClick={() => setAsking(false)}>Not now</Chip>
            <Solid
              onClick={() => {
                setAsking(false);
                void ipc.setConfig({ general: { readNotifications: true } });
              }}
            >
              Allow
            </Solid>
          </div>
        </div>
        <ul className="mt-[6px] list-disc space-y-[4px] pl-[17px]">
          <li>{APP_NAME} will read the notifications Windows holds: the app, the title and the text. That can include private messages, and anyone who sees your screen can see them.</li>
          <li>They stay in memory. They are never saved, logged or sent anywhere, and are forgotten when you turn this off.</li>
          <li>Apps you muted in Windows stay muted, and Do Not Disturb is respected.</li>
          <li>Windows' own notifications go on as before. You can also refuse this in Windows' privacy settings.</li>
        </ul>
      </div>
    );
  return (
    <>
      <Row label="A new song">
        <Switch label="A new song" on={n.messages.song} onChange={(v) => set(["messages", "song"], v)} />
      </Row>
      <Row label="A timer that is over">
        <Switch label="A timer that is over" on={n.messages.timer} onChange={(v) => set(["messages", "timer"], v)} />
      </Row>
      <Row label="Battery low, or charging">
        <Switch label="Battery low, or charging" on={n.messages.battery} onChange={(v) => set(["messages", "battery"], v)} />
      </Row>
      <Row label="Headphones and other devices" hint="When one connects or leaves, with its battery if it tells it.">
        <Switch label="Headphones and other devices" on={n.messages.devices} onChange={(v) => set(["messages", "devices"], v)} />
      </Row>
      <Row label="Notifications of your apps" hint={reading ? "Shown in the notch as they arrive. Turning this off forgets them at once." : "Off. Nothing is read until you allow it."}>
        <Switch label="Notifications of your apps" on={reading} onChange={(v) => (v ? setAsking(true) : void ipc.setConfig({ general: { readNotifications: false } }))} />
      </Row>
      <Row label="A message when one arrives" hint="Off: they are only in the list." off={!reading}>
        <Switch label="A message when one arrives" on={n.messages.notices} onChange={(v) => set(["messages", "notices"], v)} />
      </Row>
      <Row label="Show the app's name only" hint="No titles and no text, in the message and in the list." off={!reading}>
        <Switch label="Show the app's name only" on={n.messages.nameOnly} onChange={(v) => set(["messages", "nameOnly"], v)} />
      </Row>
    </>
  );
}

function ResetSection({ live }: SectionProps) {
  const [sure, setSure] = useState(false);
  const changed = !!(live.config.overrides as { notch?: unknown } | null)?.notch;
  return (
    <Row label="Put the notch back as designed" hint="Only its look and options. Notes, reminders, snippets and shelf stay.">
      {sure ? (
        <span className="flex gap-[6px]">
          <Chip onClick={() => setSure(false)}>Keep</Chip>
          <Solid
            onClick={() => {
              setSure(false);
              void ipc.setConfig({ overrides: { notch: null } });
            }}
          >
            Reset
          </Solid>
        </span>
      ) : (
        <Solid disabled={!changed} onClick={() => setSure(true)}>
          Reset…
        </Solid>
      )}
    </Row>
  );
}

/** Asked for from elsewhere (a search result, another page): show that row. */
export function useSetupTarget(onAsk: () => void): [SetupTarget | null, (section: string, label?: string) => void] {
  const [target, setTarget] = useState<SetupTarget | null>(null);
  const ask = useRef(onAsk);
  ask.current = onAsk;
  const show = useCallback((section: string, label?: string) => {
    setTarget({ section, label, at: Date.now() });
    ask.current();
  }, []);
  useEffect(() => {
    const un = on<[string, string]>("notch-setting", ([section, label]) => show(section, label));
    return () => void un.then((f) => f());
  }, [show]);
  return [target, show];
}

/** Whose words are shown: the folder's name alone, its path stays private. */
function LyricsFolder() {
  const { dark } = useHost();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    const load = () => void ipc.lyricsFolder().then(setName, () => setName(null));
    load();
    const un = on("lyrics-folder", load);
    return () => void un.then((f) => f());
  }, []);
  const button = `h-[25px] soft-8 px-[11px] text-[12.5px] font-medium ${dark ? "bg-white/15" : "bg-black/[.08]"}`;
  return (
    <span className="flex items-center gap-[6px]">
      {name && <span className="max-w-[110px] truncate text-[11.5px] opacity-75" title={name}>{name}</span>}
      {name && <button type="button" onClick={() => void ipc.lyricsForget()} className={button}>Forget</button>}
      <button type="button" onClick={() => void ipc.lyricsChoose()} className={button}>{name ? "Change" : "Choose"}</button>
    </span>
  );
}
