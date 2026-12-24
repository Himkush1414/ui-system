// The side panel: a small bump with a dot in the middle of the left or right
// screen edge that grows into a panel with sound and light, quick actions and
// the person's own app shortcuts, and its own settings (lib/side.ts has the
// shapes). It reserves no room on the screen, and everything but the bump and
// the open panel lets clicks through.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { rankApps } from "../lib/launcherRank";
import { ipc, onOwn, type ViewMonitor } from "../lib/ipc";
import { css, EASES } from "../lib/motion";
import { CLOSING, OPENING, moveLength, startMove, type Move, type NotchShape } from "../lib/notch";
import { quickList } from "../lib/quick";
import { setOverride, useLive, type Live } from "../lib/settings";
import { useAudio, useBrightness, useHeld, useMonitor, useNet, usePower, volumeWaves, wifiBars } from "../lib/shellHooks";
import { PAD, awayShape, forSide, mostHigh, openShape, restShape, sideApps, sideFrames, sideHit, sidePath, sideRegion, type Edge, type SideApp } from "../lib/side";
import { QuickButton } from "./notch/Setup";
import { AppIcon, Field, Host, LineSlider, RoundButton, ring } from "./notch/ui";
import { GlassSlider } from "./parts/GlassSlider";
import { Guard } from "./parts/Guard";
import { Icon } from "./parts/Icon";
import { BatteryPill, Bluetooth, Ethernet, Sun, Volume, Wifi } from "./parts/StatusIcons";

type Page = "main" | "settings" | "add";
const LEAVE_MS = 900;

export default function SidePanel() {
  const live = useLive();
  const mon = useMonitor();
  if (!live || !mon || !live.settings.active.sidePanel) return null;
  return (
    <Guard name="side" again>
      <Body live={live} mon={mon} />
    </Guard>
  );
}

function Body({ live, mon }: { live: Live; mon: ViewMonitor }) {
  const s = live.settings;
  const c = s.side;
  const dark = document.documentElement.dataset.theme !== "light";
  const reduce = s.animations.reduceMotion;
  const speed = Math.max(0.5, s.animations.speed);
  // A dock on that edge has it; the panel takes the other one.
  const edge: Edge = s.active.dock && s.dock.position === c.edge ? (c.edge === "right" ? "left" : "right") : c.edge;
  const width = Math.round(Math.max(220, Math.min(360, c.width)));
  const high = mostHigh(mon.height);
  const [W, H] = [width + PAD, high + 2 * PAD];
  const mid = H / 2;

  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page>("main");
  const [pinned, setPinned] = useState(false);
  const [called, setCalled] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [natural, setNatural] = useState(320);
  const held = useRef(false);
  const close = useCallback(() => (setOpen(false), setPinned(false)), []);

  // -------------------------------------------------------------- its window
  const px = (v: number) => Math.round(v * mon.scale) / mon.scale;
  const [x, y] = [edge === "right" ? px(mon.width - W) : 0, px((mon.height - H) / 2)];
  useEffect(() => void ipc.place(x, y, W, H), [x, y, W, H]);
  useEffect(() => {
    const uns = [
      onOwn<boolean>("fullscreen", (f) => (setFullscreen(f), f && (close(), setCalled(false)))),
      onOwn<string>("edge-hit", (id) => id === "side" && setCalled(true)),
      onOwn<string>("dev-side", (v) => (v === "close" ? close() : (setPage("main"), setOpen(true)))),
    ];
    return () => uns.forEach((u) => void u.then((f) => f()));
  }, [close]);

  // -------------------------------------------------------------- its shape
  const there = !fullscreen && (open || called || c.show === "always");
  const height = px(Math.min(high, Math.max(180, natural)));
  const shape: NotchShape = open ? openShape(mid, width, height) : there ? restShape(mid) : awayShape(mid);
  const line = 1 / mon.scale;
  const grown = (sh: NotchShape): NotchShape => ({ ...sh, w: sh.w + 2 * line, h: sh.h + line, r: sh.r + line });
  const body = useRef<HTMLDivElement>(null);
  const rim = useRef<HTMLDivElement>(null);
  const move = useRef<Move | null>(null);
  const trim = useRef(0);
  const key = JSON.stringify([shape, edge, W]);
  useLayoutEffect(() => {
    const [a, b] = [body.current, rim.current];
    if (!a || !b) return;
    const { w, z } = open ? OPENING : CLOSING;
    const animate = !!move.current && !reduce;
    const m = startMove(animate ? move.current : null, shape, w * speed, z, performance.now());
    move.current = m;
    const ms = animate ? moveLength(m) : 0;
    clearTimeout(trim.current);
    const hit = there ? sideRegion(shape, edge, W, open) : [];
    const go = () => {
      const m2: Move = { ...m, from: Object.values(grown({ cx: m.from[0], y: m.from[1], w: m.from[2], h: m.from[3], r: m.from[4], s: m.from[5] })) as Move["from"], to: Object.values(grown(shape)) as Move["to"] };
      for (const [el, mv, end] of [[a, m, shape], [b, m2, grown(shape)]] as const) {
        el.getAnimations().forEach((x) => x.cancel());
        el.style.clipPath = `path("${sidePath(end, edge, W)}")`;
        if (animate) el.animate({ clipPath: sideFrames(mv, edge, W) }, { duration: ms, easing: "linear" });
      }
    };
    // Room for the whole movement first, or its beginning would be cut off.
    if (animate) void ipc.hit([[0, 0, W, H]]).then(go, go);
    else go();
    trim.current = window.setTimeout(() => void ipc.hit(hit), animate ? ms + 30 : 0);
    return () => clearTimeout(trim.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reduce, speed]);

  // -------------------------------------------------------------- the cursor
  const away = !there && !fullscreen;
  useEffect(() => {
    if (!away) return;
    void ipc.edgeWatch("side", [edge === "right" ? mon.width - 2 : 0, mon.height * 0.36, 2, mon.height * 0.28], 250, true, edge, s.notch.zonePx);
    return () => void ipc.edgeWatch("side", null);
  }, [away, edge, mon.width, mon.height, s.notch.zonePx]);
  const facts = useRef({ open, pinned, shape });
  facts.current = { open, pinned, shape };
  useEffect(() => {
    if (!open && !called) return;
    let gone = 0;
    let been = false;
    const t = window.setInterval(async () => {
      const at = await ipc.cursor();
      const f = facts.current;
      const [hx, hy, hw, hh] = sideHit(f.shape, edge, W, f.open);
      const near = !!at && at[0] >= hx - 14 && at[0] <= hx + hw + 14 && at[1] >= hy - 14 && at[1] <= hy + hh + 14;
      been ||= near;
      gone = near || held.current || f.pinned || !been ? 0 : gone + 140;
      if (gone >= LEAVE_MS) (close(), setCalled(false));
    }, 140);
    return () => clearInterval(t);
  }, [open, called, edge, W, close]);

  // -------------------------------------------------------------- contents
  // They stay until the panel is small again.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (open) return setDrawn(true);
    const t = window.setTimeout(() => (setDrawn(false), setPage("main")), 400);
    return () => clearTimeout(t);
  }, [open]);
  const host = useMemo(() => ({ dark, hold: (on: boolean) => void (held.current = on), close, reduce }), [dark, close, reduce]);
  const fill = dark ? "#121216" : "#f7f7fa";
  const fade = (on: boolean) => (reduce ? undefined : `opacity ${on ? 200 : 90}ms ${css(EASES.move)} ${on ? 90 : 0}ms, transform ${on ? 320 : 120}ms ${css(EASES.land)} ${on ? 60 : 0}ms`);
  return (
    <Host.Provider value={host}>
      <div className="fixed left-0 top-0 select-none overflow-hidden" data-edge={edge} style={{ width: W, height: H, color: dark ? "#fff" : "rgba(0,0,0,.88)", ["--n-accent" as string]: "var(--uis-accent)" }} onKeyDown={(e) => e.key === "Escape" && close()}>
        <div ref={rim} aria-hidden className="absolute inset-0" style={{ background: dark ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.16)" }} />
        <div ref={body} data-panel className="absolute inset-0" style={{ background: fill }}>
          <button type="button" aria-label="Open the side panel" aria-expanded={open} inert={open} onClick={() => setOpen(true)} className="group absolute flex items-center outline-none" style={{ [edge]: 0, top: mid - 32, width: 14, height: 64, justifyContent: edge === "right" ? "flex-end" : "flex-start", opacity: open ? 0 : 1, transition: "opacity 120ms ease" }}>
            <span className="block size-[4px] rounded-full bg-current opacity-80 transition-transform duration-150 group-hover:scale-150" style={{ margin: "0 1.5px" }} />
          </button>
          {drawn && (
            <div inert={!open} className="absolute flex flex-col" style={{ [edge]: 0, top: mid - height / 2, width, height, opacity: open ? 1 : 0, transform: open ? "none" : `translateX(${edge === "right" ? 14 : -14}px)`, transition: fade(open) }}>
              <Sized onHeight={setNatural} most={high}>
                {page === "main" ? <Main live={live} dark={dark} pinned={pinned} onPin={() => setPinned((p) => !p)} onPage={setPage} /> : page === "settings" ? <Setup live={live} edge={edge} onBack={() => setPage("main")} /> : <Add live={live} onBack={() => setPage("main")} />}
              </Sized>
            </div>
          )}
        </div>
      </div>
    </Host.Provider>
  );
}

/** Tells how high its contents are; scrolls when that is too much. */
function Sized({ children, onHeight, most }: { children: ReactNode; onHeight: (h: number) => void; most: number }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const e = el.current;
    if (!e) return;
    const tell = () => onHeight(Math.ceil(e.offsetHeight));
    tell();
    const o = new ResizeObserver(tell);
    o.observe(e);
    return () => o.disconnect();
  }, [onHeight]);
  return (
    <div className="uis-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden" style={{ maxHeight: most }}>
      <div ref={el} className="flex flex-col gap-[12px] p-[16px]">{children}</div>
    </div>
  );
}

function Top({ title, onBack, children }: { title: string; onBack?: () => void; children?: ReactNode }) {
  return (
    <div className="flex h-[28px] items-center gap-[6px]">
      {onBack && <RoundButton icon="left" label="Back" size={28} iconSize={15} onClick={onBack} />}
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-.01em]">{title}</span>
      {children}
    </div>
  );
}
const Title = ({ children }: { children: ReactNode }) => <span className="-mb-[6px] text-[11.5px] font-semibold opacity-65">{children}</span>;

function Main({ live, dark, pinned, onPin, onPage }: { live: Live; dark: boolean; pinned: boolean; onPin: () => void; onPage: (p: Page) => void }) {
  const c = live.settings.side;
  const apps = sideApps(c.apps);
  const quick = quickList(c.quick).filter(forSide);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Top title="Side panel">
        <RoundButton icon="pin" label={pinned ? "Let it close by itself" : "Keep it open"} size={28} iconSize={14} on={pinned} fill={pinned} onClick={onPin} />
        <RoundButton icon="settings" label="Side panel settings" size={28} iconSize={15} onClick={() => onPage("settings")} />
      </Top>
      <Status />
      <Sliders dark={dark} />
      {quick.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-[6px]">
          {quick.map((q) => <QuickButton key={q.id} q={q} live={live} focus={false} onFocus={() => {}} />)}
        </div>
      )}
      <Title>Apps</Title>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(56px,1fr))] gap-[4px]">
        {apps.map((a) => (
          <div key={a.target} className="group relative">
            <button type="button" title={a.name} onClick={() => void ipc.launch(a.target).catch((e) => setError(String(e)))} className={`flex h-[70px] w-full flex-col items-center justify-center gap-[5px] soft-13 transition-colors hover:bg-[color-mix(in_srgb,currentColor_10%,transparent)] active:brightness-75 ${ring}`}>
              <AppIcon source={a.target} size={34} />
              <span className="w-full truncate px-[3px] text-center text-[10.5px]">{a.name}</span>
            </button>
            <span className="absolute right-0 top-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
              <RoundButton icon="close" label={`Remove ${a.name}`} size={20} iconSize={10} onClick={() => void setOverride(["side", "apps"], apps.filter((b) => b.target !== a.target))} />
            </span>
          </div>
        ))}
        <button type="button" onClick={() => onPage("add")} className={`flex h-[70px] flex-col items-center justify-center gap-[5px] soft-13 opacity-75 transition-[background,opacity] hover:bg-[color-mix(in_srgb,currentColor_10%,transparent)] hover:opacity-100 ${ring}`}>
          <span className="flex size-[34px] items-center justify-center soft-10 bg-[color-mix(in_srgb,currentColor_12%,transparent)]"><Icon name="plus" size={16} /></span>
          <span className="text-[10.5px]">Add</span>
        </button>
      </div>
      {error && <p role="alert" className="text-[11.5px] opacity-75">{error}</p>}
    </>
  );
}

/** Network, Bluetooth and, on a laptop, the battery: only looked at. */
function Status() {
  const net = useNet();
  const power = usePower();
  const item = "flex min-w-0 items-center gap-[7px] text-[11.5px]";
  if (!net) return null;
  return (
    <div className="flex items-center gap-[14px] soft-13 bg-[color-mix(in_srgb,currentColor_7%,transparent)] px-[11px] py-[8px]">
      <span className={item}>
        {net.wifiPresent && net.wifiConnected ? <Wifi size={16} level={wifiBars(net.signal)} /> : <Ethernet size={15} />}
        <span className="truncate">{net.wifiConnected ? (net.ssid ?? "Wi-Fi") : net.connectivity === "none" ? "Not connected" : "Connected"}</span>
      </span>
      {net.bluetoothPresent && <span className={item}><Bluetooth size={14} off={!net.bluetoothOn} />{net.bluetoothOn ? "On" : "Off"}</span>}
      {power?.hasBattery && power.percent !== null && <span className={`${item} ml-auto tabular-nums`}>{power.percent} %<BatteryPill percent={power.percent} charging={power.charging} saver={power.saver} height={11} /></span>}
    </div>
  );
}

function Sliders({ dark }: { dark: boolean }) {
  const audio = useAudio();
  const light = useBrightness();
  const [level, setLevel] = useHeld(audio?.level ?? 0, (v) => void ipc.audioSet(v));
  return (
    <>
      {audio?.available && <GlassSlider label="Volume" dark={dark} height={30} value={audio.muted ? 0 : level} onChange={setLevel} icon={<Volume size={16} level={volumeWaves({ ...audio, level })} muted={audio.muted} />} />}
      {light.state && <GlassSlider label="Brightness" dark={dark} height={30} wheel={false} value={light.value} onChange={light.set} icon={<Sun size={15} />} />}
    </>
  );
}

/** The apps Windows lists; one click adds one, another takes it away. */
function Add({ live, onBack }: { live: Live; onBack: () => void }) {
  const mine = sideApps(live.settings.side.apps);
  const [all, setAll] = useState<SideApp[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => void ipc.launcherApps().then(setAll).catch(() => setAll([])), []);
  const list = q.trim() ? rankApps(q, all ?? []) : [...(all ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const save = (l: SideApp[]) => void setOverride(["side", "apps"], sideApps(l.map(({ name, target }) => ({ name, target }))));
  return (
    <>
      <Top title="Add apps" onBack={onBack} />
      <Field value={q} onChange={setQ} icon="search" placeholder="Search apps" focus />
      <div className="uis-scroll -mx-[6px] h-[300px] overflow-y-auto">
        {list.slice(0, 200).map((a) => {
          const on = mine.some((b) => b.target === a.target);
          return (
            <button key={a.target} type="button" aria-pressed={on} onClick={() => save(on ? mine.filter((b) => b.target !== a.target) : [...mine, a])} className={`flex h-[36px] w-full items-center gap-[9px] soft-10 px-[6px] text-left transition-colors hover:bg-[color-mix(in_srgb,currentColor_9%,transparent)] ${ring}`}>
              <AppIcon source={a.target} size={22} />
              <span className="min-w-0 flex-1 truncate text-[12.5px]">{a.name}</span>
              {on && <Icon name="check" size={14} />}
            </button>
          );
        })}
        {all && !list.length && <p className="p-[12px] text-center text-[12.5px] opacity-70">No app with this name</p>}
      </div>
    </>
  );
}

function Setup({ live, edge, onBack }: { live: Live; edge: Edge; onBack: () => void }) {
  const c = live.settings.side;
  const set = (k: string, v: unknown) => void setOverride(["side", k], v);
  const pick = <T extends string>(label: string, value: T, options: [T, string][], on: (v: T) => void) => (
    <div className="flex flex-col gap-[6px]">
      <span className="text-[12.5px]">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex gap-[3px] rounded-full bg-[color-mix(in_srgb,currentColor_8%,transparent)] p-[3px]">
        {options.map(([v, name]) => (
          <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => on(v)} className={`h-[24px] flex-1 rounded-full text-[11.5px] font-medium transition-colors ${ring} ${v === value ? "bg-[color-mix(in_srgb,currentColor_20%,transparent)]" : "opacity-70 hover:opacity-100"}`}>{name}</button>
        ))}
      </div>
    </div>
  );
  const taken = edge !== c.edge;
  return (
    <>
      <Top title="Side panel settings" onBack={onBack} />
      {pick("Screen edge", c.edge, [["left", "Left"], ["right", "Right"]], (v) => set("edge", v))}
      {taken && <p className="-mt-[6px] text-[11.5px] opacity-65">The dock is on that edge, so the panel keeps to the other one.</p>}
      {pick("The dot", c.show, [["always", "Show"], ["hide", "Hide"]], (v) => set("show", v))}
      {c.show === "hide" && <p className="-mt-[6px] text-[11.5px] opacity-65">It comes when the pointer rests at the middle of the edge.</p>}
      <div className="flex flex-col gap-[6px]">
        <span className="flex text-[12.5px]"><span className="flex-1">Width</span><span className="tabular-nums opacity-65">{c.width}</span></span>
        <span className="flex"><LineSlider label="Width" value={(c.width - 220) / 140} onChange={(v) => set("width", 220 + Math.round(v * 14) * 10)} /></span>
      </div>
      <button type="button" onClick={() => void ipc.settingsJump("side", "")} className={`flex h-[32px] items-center justify-center rounded-full bg-[color-mix(in_srgb,currentColor_12%,transparent)] text-[12.5px] font-medium transition-colors hover:bg-[color-mix(in_srgb,currentColor_18%,transparent)] ${ring}`}>More in Settings</button>
    </>
  );
}
