// The UI System app: one window (opened from the Start menu or desktop
// shortcut) with the On/Off switch at the top, UI packs, and every setting that
// customises the active pack. DESIGN_SPEC §7.
//
// Every control writes to config.json through `set_config`; the dock and top bar
// follow live. Changes to a pack are stored as `overrides`, so switching packs
// or resetting never loses the pack itself.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getVersion } from "@tauri-apps/api/app";
import { ipc, on, type PackInfo, type SafetyState, type ShortcutState } from "../lib/ipc";
import { CATALOG } from "./parts/Controls";
import { a11yGlassPage, applyCssVars, useLive, type HotCorner, type Live, type Settings as S, type StatusItem } from "../lib/settings";
import logoUrl from "../../../assets/brand/ui-logo.svg?url";

type Page = "general" | "packs" | "dock" | "topbar" | "topright" | "corners" | "appearance" | "motion" | "about";

const PAGES: { id: Page; label: string; color: string; glyph: ReactNode }[] = [
  { id: "general", label: "General", color: "#8E8E93", glyph: <path d="M10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm0-3 1 2h-2l1-2Zm0 13-1-2h2l-1 2ZM3.5 10l2-1v2l-2-1Zm13 0-2 1V9l2 1Z" /> },
  { id: "packs", label: "UI Packs", color: "#BF5AF2", glyph: <path d="M4 5h5v5H4zM11 5h5v5h-5zM4 12h5v4H4zM11 12h5v4h-5z" /> },
  { id: "dock", label: "Dock", color: "#0A84FF", glyph: <path d="M3 12.5h14a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-1.5a1 1 0 0 1 1-1Zm2-6h3v4H5zm4.5 0h3v4h-3zm4.5 0h3v4h-3z" /> },
  { id: "topbar", label: "Top Bar", color: "#30D158", glyph: <path d="M2 4h16v3H2zm2 6h12v1.5H4zm0 3.5h8V15H4z" /> },
  { id: "topright", label: "Top Right", color: "#5E5CE6", glyph: <path d="M3 4h14v2.5H3zM10.5 8.5h6.5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Z" /> },
  { id: "corners", label: "Hot Corners", color: "#FF6B3D", glyph: <path d="M3 3h5v2H5v3H3V3Zm14 0v5h-2V5h-3V3h5ZM3 17v-5h2v3h3v2H3Zm14 0h-5v-2h3v-3h2v5Z" /> },
  { id: "appearance", label: "Appearance", color: "#FF9F0A", glyph: <path d="M10 3a7 7 0 1 0 0 14V3Z" /> },
  { id: "motion", label: "Animations", color: "#FF375F", glyph: <path d="M3 14c3 0 3-8 7-8s4 8 7 8v2c-4 0-4-8-7-8s-3 8-7 8v-2Z" /> },
  { id: "about", label: "About", color: "#64D2FF", glyph: <path d="M9 9h2v6H9zm0-4h2v2H9z" /> },
];

const FRAME_MARGIN = 18;
const FRAME_RADIUS = 24; // the video (DESIGN_SPEC §7)

/** Words each page answers to in the sidebar search. */
const KEYWORDS: Record<Page, string> = {
  general: "on off start login startup safety files uninstall restore mouse trackpad pointer cursor scrolling",
  packs: "theme pack look wallpaper style",
  dock: "dock icons size magnification blur glass frost edge reflection shadow trash recycle position autohide",
  topbar: "top bar menu clock date seconds weekday layout reveal hide delay desktops strip app name",
  topright: "top right drop-down dropdown popup panel controls control center size gap blur transparency edge shine reflections corner curve status icons order reset",
  corners: "hot corners corner screen saver screensaver clock password action start lock sleep desktop overview task view notification controls strip delay",
  appearance: "accent colour color text size scale dark light auto transparency contrast accessibility colour blind motion",
  motion: "animations speed motion reduce",
  about: "version uninstall about logo",
};

const ACCENTS = [
  ["Blue", "#0A84FF"], ["Purple", "#BF5AF2"], ["Pink", "#FF375F"], ["Red", "#FF453A"],
  ["Orange", "#FF9F0A"], ["Yellow", "#FFD60A"], ["Green", "#30D158"], ["Graphite", "#8E8E93"],
] as const;

const STATUS_ITEMS: { id: StatusItem; label: string }[] = [
  { id: "privacy", label: "Privacy indicator (an app is using the microphone, camera or location)" },
  { id: "tray", label: "Hidden icons (tray)" },
  { id: "notifications", label: "Notifications" },
  { id: "controls", label: "Controls (captions, voice typing, screenshot, media and more)" },
  { id: "bluetooth", label: "Bluetooth" },
  { id: "volume", label: "Volume" },
  { id: "wifi", label: "Network" },
  { id: "battery", label: "Battery" },
  { id: "controlCenter", label: "Control Center" },
  { id: "clock", label: "Clock" },
];

export const UNINSTALL_COMMAND = "irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/uninstall.ps1 | iex";

/** Write one setting of the active pack (kept as an override). */
function setOverride(path: string[], value: unknown) {
  let patch: unknown = value;
  for (const k of [...path].reverse()) patch = { [k]: patch };
  return ipc.setConfig({ overrides: patch });
}

function useSafety(): SafetyState | null {
  const [s, setS] = useState<SafetyState | null>(null);
  useEffect(() => {
    ipc.safety().then(setS);
    const un = on<SafetyState>("safety-changed", setS);
    return () => void un.then((f) => f());
  }, []);
  return s;
}

export default function Settings() {
  const live = useLive();
  const safety = useSafety();
  const [page, setPage] = useState<Page>("general");
  // `--dev-page <id>` (sent only by debug builds): open a page without
  // clicking, for screenshots.
  useEffect(() => {
    const un = on<string>("dev-page", (id) => PAGES.some((p) => p.id === id) && setPage(id as Page));
    return () => void un.then((f) => f());
  }, []);
  const [query, setQuery] = useState("");
  // Each page opens at its top.
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [page]);
  const frame = useRef<HTMLDivElement>(null);
  const [maxed, setMaxed] = useState(false);
  useEffect(() => {
    const w = getCurrentWindow();
    const check = () => void w.isMaximized().then(setMaxed);
    check();
    const un = w.onResized(check);
    return () => void un.then((f) => f());
  }, []);

  useEffect(() => {
    if (live) applyCssVars(live.settings);
  }, [live?.settings]);
  // Follow the Windows light/dark setting while the window is open.
  const [, bump] = useState(0);
  useEffect(() => {
    const m = matchMedia("(prefers-color-scheme: dark)");
    const f = () => {
      if (live) applyCssVars(live.settings);
      bump((n) => n + 1);
    };
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [live]);

  const dark = document.documentElement.dataset.theme !== "light";
  // The window is native glass (glass.rs, like the dock): the real blur of what
  // is behind, the dock's tint a little stronger (at least 62 %) so text stays
  // readable, edge light, reflection and a soft shadow, with a 22 px corner
  // curve (Windows' own acrylic windows only get 8 px). Maximized: square.
  const M = maxed ? 0 : FRAME_MARGIN;
  const R = maxed ? 0 : FRAME_RADIUS;
  const d = live?.settings.dock;
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || !d) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      const [tr, tg, tb] = (dark ? d.tintDark : d.tintLight).split(",").map((v) => Number(v.trim()));
      const base = dark ? [30, 30, 33] : [242, 242, 246];
      const mix = (i: number) => Math.round(base[i] * 0.6 + [tr, tg, tb][i] * 0.4);
      const alpha = Math.max(0.75, Math.min(0.94, d.opacity + 0.35)); // text stays >= 4.5:1
      const g = a11yGlassPage([mix(0), mix(1), mix(2), alpha], dark ? [255, 255, 255, 0.14] : [255, 255, 255, 0.6]);
      void ipc.glassItems(
        [{ x: r.left, y: r.top, w: r.width, h: r.height, r: R }],
        { tint: g.tint, stroke: g.stroke, blur: 24, edge: d.edge, reflection: d.reflection, shadow: maxed ? 0 : 0.8 },
        null,
      );
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [d, dark, R, maxed, live?.settings.appearance]);

  if (!live) return null;
  const more = live.settings.appearance.increaseContrast;
  const t: Theme = more ? { ...(dark ? DARK : LIGHT), secondary: dark ? "rgba(255,255,255,.86)" : "rgba(0,0,0,.82)", divider: dark ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.2)" } : dark ? DARK : LIGHT;
  const q = query.trim().toLowerCase();
  const pages = q ? PAGES.filter((p) => `${p.label} ${KEYWORDS[p.id]}`.toLowerCase().includes(q)) : PAGES;

  return (
    <div className="h-full" style={{ padding: M }} onPointerDown={(e) => e.target === e.currentTarget && resizeFrom(e)}>
    <div ref={frame} className="flex h-full select-none overflow-hidden text-[13px]" style={{ borderRadius: R, color: t.text, fontSize: 13 * live.settings.appearance.textScale }}>
      {/* Sidebar: a glass panel floating inside the window, concentric with it */}
      <aside
        className="m-[9px] mr-0 flex w-[228px] shrink-0 flex-col p-[10px] pt-0"
        style={{
          borderRadius: Math.max(8, R - 9),
          background: `linear-gradient(180deg, ${dark ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.55)"} 0%, ${t.sidebar} 40%)`,
          boxShadow: `inset 0 1px 0 ${dark ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.9)"}, inset 0 0 0 1px ${t.divider}, 0 4px 16px rgba(0,0,0,${dark ? 0.18 : 0.06})`,
        }}
      >
        <div className="flex h-[44px] shrink-0 items-center gap-[8px] pl-[6px]" data-tauri-drag-region>
          <TrafficLights />
        </div>
        <label className="mb-[8px] flex h-[28px] shrink-0 items-center gap-[6px] rounded-[8px] px-[8px]" style={{ background: t.field, boxShadow: `inset 0 0 0 1px ${t.divider}` }}>
          <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke={t.secondary} strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4.5 4.5" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && pages[0]) setPage(pages[0].id);
              if (e.key === "Escape") setQuery("");
            }}
            placeholder="Search"
            aria-label="Search settings"
            className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:opacity-60"
            style={{ color: t.text }}
          />
        </label>
        <nav className="uis-scroll flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto">
          {pages.length === 0 && (
            <div className="px-[8px] py-[6px] text-[12px]" style={{ color: t.secondary }}>
              No results
            </div>
          )}
          {pages.map((p) => {
            const sel = p.id === page;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPage(p.id)}
                className="flex h-[32px] items-center gap-[9px] rounded-[8px] px-[8px] text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
                style={{ background: sel ? "var(--uis-accent)" : undefined, color: sel ? "#fff" : undefined }}
              >
                <span className="flex h-[20px] w-[20px] items-center justify-center rounded-[6px]" style={{ background: `linear-gradient(180deg, rgba(255,255,255,.28), rgba(255,255,255,0) 60%), ${p.color}`, boxShadow: "inset 0 0 0 0.5px rgba(0,0,0,.15)" }}>
                  <svg width="14" height="14" viewBox="0 0 20 20" fill="#fff">
                    {p.glyph}
                  </svg>
                </span>
                <span className="font-medium">{p.label}</span>
              </button>
            );
          })}
        </nav>
        {/* The On/Off switch, always in reach (the full card is on General). */}
        {page !== "general" && <PowerCard safety={safety} t={t} compact />}
      </aside>

      {/* Content */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="h-[44px] shrink-0" data-tauri-drag-region />
        <div ref={scroller} className="uis-scroll min-h-0 flex-1 overflow-y-auto px-[28px] pb-[28px]">
          {page === "general" && <PowerCard safety={safety} t={t} />}
          <div className={page === "general" ? "mt-[22px]" : ""}>
            {page === "general" && <GeneralPage live={live} t={t} />}
            {page === "packs" && <PacksPage live={live} t={t} />}
            {page === "dock" && <DockPage s={live.settings} t={t} />}
            {page === "topbar" && <TopBarPage s={live.settings} t={t} />}
            {page === "topright" && <TopRightPage s={live.settings} t={t} dark={dark} />}
            {page === "appearance" && <AppearancePage s={live.settings} t={t} />}
            {page === "corners" && <CornersPage s={live.settings} t={t} />}
            {page === "motion" && <MotionPage s={live.settings} t={t} />}
            {page === "about" && <AboutPage t={t} />}
          </div>
        </div>
      </main>
    </div>
    </div>
  );
}

/** The window's clear margin (room for the glass's shadow) resizes it. */
function resizeFrom(e: React.PointerEvent) {
  const el = e.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  const m = FRAME_MARGIN + 4;
  const n = e.clientY < r.top + m, s = e.clientY > r.bottom - m, w = e.clientX < r.left + m, east = e.clientX > r.right - m;
  const dir = n ? (w ? "NorthWest" : east ? "NorthEast" : "North") : s ? (w ? "SouthWest" : east ? "SouthEast" : "South") : w ? "West" : east ? "East" : null;
  if (dir) void getCurrentWindow().startResizeDragging(dir as never);
}

// ------------------------------------------------------------------ chrome

function TrafficLights() {
  const w = getCurrentWindow();
  const [hover, setHover] = useState(false);
  const btn = (color: string, label: string, onClick: () => void, glyph: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-[12px] w-[12px] items-center justify-center rounded-full outline-none"
      style={{ background: color, boxShadow: "inset 0 0 0 0.5px rgba(0,0,0,.25)" }}
    >
      <svg width="8" height="8" viewBox="0 0 8 8" stroke="rgba(0,0,0,.55)" strokeWidth="1.2" strokeLinecap="round" style={{ opacity: hover ? 1 : 0 }}>
        {glyph}
      </svg>
    </button>
  );
  return (
    <div className="flex gap-[8px]" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      {btn("#FF5F57", "Close", () => w.close(), <path d="M2 2l4 4M6 2L2 6" />)}
      {btn("#FEBC2E", "Minimize", () => w.minimize(), <path d="M1.5 4h5" />)}
      {btn("#28C840", "Zoom", () => w.toggleMaximize(), <path d="M2 4h4M4 2v4" />)}
    </div>
  );
}

/** The big switch. Off restores Windows exactly as it was; On brings the UI back. */
function PowerCard({ safety, t, compact }: { safety: SafetyState | null; t: Theme; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const on = safety ? !safety.suspended : false;
  const flip = async () => {
    if (!safety || busy) return;
    setBusy(true);
    try {
      await ipc.setEnabled(!on);
    } finally {
      setBusy(false);
    }
  };
  if (compact)
    return (
      <div className="mt-[8px] flex h-[40px] shrink-0 items-center gap-[9px] rounded-[10px] px-[8px]" style={{ background: t.card }}>
        <img src={logoUrl} width={22} height={22} alt="" draggable={false} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[12.5px] font-semibold">UI System</div>
          <div className="text-[11px]" style={{ color: t.secondary }}>
            {safety ? (on ? "On" : "Off") : "…"}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="UI System on or off"
          disabled={!safety || busy}
          onClick={flip}
          className="relative h-[22px] w-[38px] shrink-0 rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] disabled:opacity-60"
          style={{ background: on ? "var(--uis-ok, #30D158)" : t.switchOff }}
        >
          <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white transition-[left] duration-200" style={{ left: on ? 18 : 2, boxShadow: "0 1px 3px rgba(0,0,0,.3)" }} />
        </button>
      </div>
    );
  return (
    <section className="flex items-center gap-[16px] rounded-[12px] px-[18px] py-[16px]" style={{ background: t.card }}>
      <img src={logoUrl} width={44} height={44} alt="" draggable={false} />
      <div className="min-w-0 flex-1">
        <div className="text-[17px] font-bold">UI System is {safety ? (on ? "On" : "Off") : "…"}</div>
        <div className="mt-[2px] text-[12px] leading-[1.4]" style={{ color: t.secondary }}>
          {on
            ? "Turn it off to get your normal Windows back exactly as it was. Your settings are kept."
            : "Windows looks exactly as it did before. Turn it on to bring back your last UI and settings."}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="UI System on or off"
        disabled={!safety || busy}
        onClick={flip}
        className="relative h-[36px] w-[64px] shrink-0 rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] focus-visible:ring-offset-2 disabled:opacity-60"
        style={{ background: on ? "var(--uis-ok, #30D158)" : t.switchOff }}
      >
        <span
          className="absolute top-[3px] h-[30px] w-[30px] rounded-full bg-white transition-[left] duration-200"
          style={{ left: on ? 31 : 3, boxShadow: "0 2px 5px rgba(0,0,0,.25)" }}
        />
      </button>
    </section>
  );
}

// ------------------------------------------------------------------ pages

function GeneralPage({ live, t }: { live: Live; t: Theme }) {
  const g = live.config.general as Record<string, unknown>;
  const setGeneral = (k: string, v: unknown) => ipc.setConfig({ general: { [k]: v } });
  return (
    <>
      <Header title="General" t={t}>
        How UI System starts and where it appears.
      </Header>
      <Card t={t}>
        <Row label="Start with Windows" t={t}>
          <Toggle value={g.startWithWindows !== false} onChange={(v) => setGeneral("startWithWindows", v)} />
        </Row>
        <Row label="Show on" t={t}>
          <Segmented
            t={t}
            value={(g.monitors as string) ?? "all"}
            options={[["all", "All displays"], ["primary", "Main display"]]}
            onChange={(v) => setGeneral("monitors", v)}
          />
        </Row>
        <Row label="Hide the Windows taskbar" hint="Your taskbar comes back whenever UI System is off or closes." t={t}>
          <Toggle value={g.hideTaskbar !== false} onChange={(v) => setGeneral("hideTaskbar", v)} />
        </Row>
      </Card>
      <Shortcuts t={t} />
      <Card t={t}>
        <Row label="Emergency restore" hint="Works from anywhere, even if UI System stops responding." t={t}>
          <kbd className="rounded-[6px] px-[8px] font-sans py-[3px] text-[12px] font-medium" style={{ background: t.field }}>
            Ctrl Alt Shift R
          </kbd>
        </Row>
      </Card>
      <SectionTitle t={t}>Mouse, trackpad and pointer</SectionTitle>
      <Card t={t}>
        <Row label="Tracking speed, scrolling, primary button" hint="Windows' own settings: UI System opens them but never changes them for you." t={t}>
          <LinkButton t={t} onClick={() => ipc.openSettingsPage("ms-settings:mousetouchpad")}>Open…</LinkButton>
        </Row>
        <Row label="Pointer size and colour" hint="Windows' own setting." t={t}>
          <LinkButton t={t} onClick={() => ipc.openSettingsPage("ms-settings:easeofaccess-mousepointer")}>Open…</LinkButton>
        </Row>
      </Card>
    </>
  );
}

/** Ways to reach these Settings and the switch while Windows' taskbar is
 *  hidden: Start menu and desktop shortcuts (the dock, top bar and tray icon
 *  have their own). Only shortcuts that point at UI System are ever removed. */
function Shortcuts({ t }: { t: Theme }) {
  const [st, setSt] = useState<ShortcutState | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => void ipc.shortcutsState().then(setSt), []);
  const set = (place: "startMenu" | "desktop", v: boolean) =>
    ipc.shortcutsSet(place, v).then((s) => (setSt(s), setErr("")), (e) => setErr(String(e)));
  if (!st) return null;
  return (
    <>
      <SectionTitle t={t}>Opening UI System</SectionTitle>
      <Card t={t}>
        <Row label="In the Start menu" hint={st.startMenuForeign ? "Another \"UI System\" shortcut is there; it is left as is." : "Search \"UI System\" in Start to open these Settings."} t={t}>
          <Toggle value={st.startMenu} onChange={(v) => set("startMenu", v)} />
        </Row>
        <Row label="On the desktop" hint={st.desktopForeign ? "Another \"UI System\" shortcut is there; it is left as is." : "If Windows hides your desktop icons, it is there but not shown."} t={t}>
          <Toggle value={st.desktop} onChange={(v) => set("desktop", v)} />
        </Row>
        <Row label="Also always here" hint="The UI System icon in the dock and in the top bar, and in the notification area. Windows does not let apps pin themselves to its taskbar." t={t} />
      </Card>
      {err && <p className="mt-[6px] px-[4px] text-[11.5px]" style={{ color: t.secondary }}>{err}</p>}
    </>
  );
}

function PacksPage({ live, t }: { live: Live; t: Theme }) {
  const hasOverrides = Object.keys(live.config.overrides ?? {}).length > 0;
  return (
    <>
      <Header title="UI Packs" t={t}>
        A pack sets the whole look: dock, top bar, colours and motion. Your changes on the other pages are kept on top of the pack you choose.
      </Header>
      <div className="grid grid-cols-2 gap-[14px]">
        {live.packs.map((p) => (
          <PackCard key={p.id} pack={p} active={p.id === live.config.theme} t={t} />
        ))}
      </div>
      <Card t={t}>
        <Row label="Your changes" hint={hasOverrides ? "You have customised the active pack." : "You are using the pack exactly as designed."} t={t}>
          <Button t={t} disabled={!hasOverrides} onClick={() => ipc.setConfig({ overrides: null })}>
            Reset to Pack
          </Button>
        </Row>
        <Row label="Add a pack" hint="Drop a pack folder (with its theme.json) into your packs folder." t={t}>
          <Button t={t} onClick={() => ipc.openPacksFolder()}>
            Open Packs Folder
          </Button>
        </Row>
      </Card>
    </>
  );
}

function PackCard({ pack, active, t }: { pack: PackInfo; active: boolean; t: Theme }) {
  const [img, setImg] = useState<string | null>(null);
  const th = pack.theme as { name?: string; description?: string; preview?: string };
  useEffect(() => {
    if (th.preview) ipc.packAsset(pack.id, th.preview).then(setImg).catch(() => setImg(null));
  }, [pack.id, th.preview]);
  return (
    <button
      type="button"
      onClick={() => !active && ipc.setConfig({ theme: pack.id })}
      className="overflow-hidden rounded-[12px] text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
      style={{ background: t.card, boxShadow: active ? "0 0 0 2px var(--uis-accent)" : `0 0 0 1px ${t.divider}` }}
    >
      <div className="relative aspect-[16/9] w-full" style={{ background: t.field }}>
        {img && <img src={img} alt="" draggable={false} className="h-full w-full object-cover" />}
        {active && (
          <span className="absolute right-[8px] top-[8px] rounded-full px-[8px] py-[2px] text-[11px] font-semibold text-white" style={{ background: "var(--uis-accent)" }}>
            In use
          </span>
        )}
      </div>
      <div className="px-[12px] py-[10px]">
        <div className="font-semibold">{th.name ?? pack.id}</div>
        <div className="mt-[2px] line-clamp-2 text-[12px] leading-[1.35]" style={{ color: t.secondary }}>
          {th.description}
        </div>
      </div>
    </button>
  );
}

function DockPage({ s, t }: { s: S; t: Theme }) {
  const d = s.dock;
  const set = (k: string[], v: unknown) => setOverride(["dock", ...k], v);
  return (
    <>
      <Header title="Dock" t={t}>
        Your apps along the edge of the screen. Drag icons to reorder them, drag one off to remove it, right-click for more.
      </Header>
      <Card t={t}>
        <Row label="Show the dock" t={t}>
          <Toggle value={d.enabled} onChange={(v) => set(["enabled"], v)} />
        </Row>
        <Row label="Position on screen" t={t}>
          <Segmented t={t} value={d.position} options={[["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]]} onChange={(v) => set(["position"], v)} />
        </Row>
        <Row label="Icon size" t={t}>
          <Slider t={t} min={3.5} max={10} step={0.1} value={d.iconSizeVh} onChange={(v) => set(["iconSizeVh"], v)} ends={["Small", "Large"]} />
        </Row>
        <Row label="Same visual size for every icon" t={t}>
          <Toggle value={d.evenIcons} onChange={(v) => set(["evenIcons"], v)} />
        </Row>
        <Row label={`Per-app sizes${Object.keys(d.appScale).length ? ` (${Object.keys(d.appScale).length} set)` : ""}`} t={t}>
          <span className="text-[12px]" style={{ color: t.secondary }}>Right-click an icon: Larger / Smaller Icon</span>
        </Row>
        <Row label="Glass" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={d.opacity} onChange={(v) => set(["opacity"], v)} ends={["Ultraclear", "Tinted"]} />
        </Row>
        <Row label="Frost" t={t}>
          <Slider t={t} min={0} max={24} step={1} value={Math.min(24, d.blur)} onChange={(v) => set(["blur"], v)} ends={["Clear", "Frosted"]} />
        </Row>
        <Row label="Edge light" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={d.edge} onChange={(v) => set(["edge"], v)} ends={["None", "Bright"]} />
        </Row>
        <Row label="Reflection" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={d.reflection} onChange={(v) => set(["reflection"], v)} ends={["None", "Strong"]} />
        </Row>
        <Row label="Shadow" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={d.shadow} onChange={(v) => set(["shadow"], v)} ends={["None", "Soft"]} />
        </Row>
      </Card>
      <SectionTitle t={t}>Shape</SectionTitle>
      <Card t={t}>
        <Row label="Corner curve" t={t}>
          <Slider t={t} min={0} max={0.5} step={0.01} value={d.radius} onChange={(v) => set(["radius"], v)} ends={["Square", "Round"]} />
        </Row>
        <Row label="Space between icons" t={t}>
          <Slider t={t} min={0.05} max={0.7} step={0.01} value={d.gap} onChange={(v) => set(["gap"], v)} ends={["Tight", "Airy"]} />
        </Row>
        <Row label="Padding" t={t}>
          <Slider t={t} min={0.1} max={0.5} step={0.01} value={d.padding} onChange={(v) => set(["padding"], v)} ends={["Slim", "Roomy"]} />
        </Row>
        <Row label="Distance from screen edge" t={t}>
          <Slider t={t} min={0} max={3} step={0.05} value={d.edgeMarginVh} onChange={(v) => set(["edgeMarginVh"], v)} ends={["Flush", "Floating"]} />
        </Row>
      </Card>
      <SectionTitle t={t}>Magnification</SectionTitle>
      <Card t={t}>
        <Row label="Magnification" t={t}>
          <Toggle value={d.magnification.enabled} onChange={(v) => set(["magnification", "enabled"], v)} />
        </Row>
        <Row label="Strength" t={t} disabled={!d.magnification.enabled}>
          <Slider t={t} min={1.05} max={2} step={0.01} value={d.magnification.scale} onChange={(v) => set(["magnification", "scale"], v)} ends={["Subtle", "Large"]} />
        </Row>
        <Row label="Reach" t={t} disabled={!d.magnification.enabled}>
          <Slider t={t} min={0.8} max={3} step={0.05} value={d.magnification.range} onChange={(v) => set(["magnification", "range"], v)} ends={["Narrow", "Wide"]} />
        </Row>
      </Card>
      <Card t={t}>
        <Row label="Bounce when opening apps" t={t}>
          <Toggle value={d.bounce} onChange={(v) => set(["bounce"], v)} />
        </Row>
        <Row label="Show dots under open apps" t={t}>
          <Toggle value={d.showRunningDots} onChange={(v) => set(["showRunningDots"], v)} />
        </Row>
        <Row label="Show UI System in the Dock" hint="Click for these Settings; right-click to turn UI System off." t={t}>
          <Toggle value={d.showUiSystem} onChange={(v) => set(["showUiSystem"], v)} />
        </Row>
        <Row label="Show the Recycle Bin" t={t}>
          <Toggle value={d.showTrash} onChange={(v) => set(["showTrash"], v)} />
        </Row>
        <Row label="Show a divider before the Recycle Bin" t={t} disabled={!d.showTrash}>
          <Toggle value={d.showSeparator} onChange={(v) => set(["showSeparator"], v)} />
        </Row>
      </Card>
    </>
  );
}

function TopBarPage({ s, t }: { s: S; t: Theme }) {
  const b = s.topbar;
  const set = (k: string[], v: unknown) => setOverride(["topbar", ...k], v);
  const mode = b.mode === "island" ? "hidden" : b.mode;
  return (
    <>
      <Header title="Top Bar" t={t}>
        The bar across the top with the active app, status icons and the clock.
      </Header>
      <Card t={t}>
        <Row label="Layout" t={t}>
          <Segmented
            t={t}
            value={mode}
            options={[["macbook", "Full width"], ["left", "Left"], ["right", "Right"], ["hidden", "Hidden"]]}
            onChange={(v) => set(["mode"], v)}
          />
        </Row>
        <Row label="Show the UI System icon" hint="A menu with these Settings and the Off switch, at the left of the status icons." t={t} disabled={mode === "hidden"}>
          <Toggle value={b.showUiSystem} onChange={(v) => set(["showUiSystem"], v)} />
        </Row>
        <Row label="Show the active app's name" t={t} disabled={mode === "hidden"}>
          <Toggle value={b.showAppName} onChange={(v) => set(["showAppName"], v)} />
        </Row>
        <Row label="Shadow under text" hint="Keeps text readable on light wallpapers." t={t} disabled={mode === "hidden"}>
          <Toggle value={b.textShadow} onChange={(v) => set(["textShadow"], v)} />
        </Row>
        <Row label="Show top bar background" hint="Frosted glass behind the bar on the desktop too. Off: clear over the desktop, frosted over windows." t={t} disabled={mode === "hidden"}>
          <Toggle value={b.background} onChange={(v) => set(["background"], v)} />
        </Row>
      </Card>
      <SectionTitle t={t}>Status icons</SectionTitle>
      <Card t={t}>
        <Row label="Choose, add, remove and reorder the icons on the right" hint="On the Top Right page, with the look of everything that drops down." t={t} />
      </Card>
      <SectionTitle t={t}>Showing and hiding</SectionTitle>
      <Card t={t}>
        <Row label="Reveal zone" hint={`${s.reveal.zonePx} px from the edge, at any scaling. Corners stay free.`} t={t}>
          <Slider t={t} min={2} max={20} step={1} value={s.reveal.zonePx} onChange={(v) => setOverride(["reveal", "zonePx"], v)} ends={["2 px", "20 px"]} />
        </Row>
        <Row label="Top bar reveal delay" hint={`${(s.reveal.topbarDelayMs / 1000).toFixed(2)} s at the top edge.`} t={t} disabled={mode === "hidden"}>
          <Slider t={t} min={0} max={1500} step={25} value={s.reveal.topbarDelayMs} onChange={(v) => setOverride(["reveal", "topbarDelayMs"], v)} ends={["Now", "1.5 s"]} />
        </Row>
        <Row label="Then drop the desktops strip from the top centre" hint={`${(s.reveal.desktopsDelayMs / 1000).toFixed(2)} s longer.`} t={t} disabled={mode !== "macbook"}>
          <Slider t={t} min={100} max={2000} step={50} value={s.reveal.desktopsDelayMs} onChange={(v) => setOverride(["reveal", "desktopsDelayMs"], v)} ends={["Soon", "2 s"]} />
        </Row>
        <Row label="Dock reveal delay" hint={`${(s.reveal.dockDelayMs / 1000).toFixed(2)} s at its edge; the top bar comes with it.`} t={t}>
          <Slider t={t} min={0} max={1000} step={25} value={s.reveal.dockDelayMs} onChange={(v) => setOverride(["reveal", "dockDelayMs"], v)} ends={["Now", "1 s"]} />
        </Row>
        <Row label="Hide again after the cursor leaves" hint={`After ${(s.reveal.hideDelayMs / 1000).toFixed(2)} s.`} t={t}>
          <Slider t={t} min={100} max={1500} step={50} value={s.reveal.hideDelayMs} onChange={(v) => setOverride(["reveal", "hideDelayMs"], v)} ends={["Quick", "1.5 s"]} />
        </Row>
        <Row
          label="Notification Center from the right edge"
          hint={s.dock.position === "right" ? "Off while the dock is on the right." : "Rest the cursor at the right edge: notifications, calendar, clocks, Now Playing. Move away to close."}
          t={t}
          disabled={s.dock.position === "right"}
        >
          <Toggle value={s.reveal.rightEdge} onChange={(v) => setOverride(["reveal", "rightEdge"], v)} />
        </Row>
        <Row label="Wait before it comes out" hint={`${(s.reveal.rightEdgeMs / 1000).toFixed(2)} s.`} t={t} disabled={!s.reveal.rightEdge || s.dock.position === "right"}>
          <Slider t={t} min={100} max={1500} step={50} value={s.reveal.rightEdgeMs} onChange={(v) => setOverride(["reveal", "rightEdgeMs"], v)} ends={["Soon", "1.5 s"]} />
        </Row>
      </Card>
      <SectionTitle t={t}>Desktops</SectionTitle>
      <Card t={t}>
        <Row label="Grab the desktop to switch desktops" hint="On the empty desktop, hold the left or right button still, then drag left or right. Quick clicks and the right-click menu work as always." t={t}>
          <Toggle value={s.gestures.grabDesktop} onChange={(v) => setOverride(["gestures", "grabDesktop"], v)} />
        </Row>
        <Row label="Hold before the hand appears" hint={`${(s.gestures.holdMs / 1000).toFixed(2)} s.`} t={t} disabled={!s.gestures.grabDesktop}>
          <Slider t={t} min={200} max={1000} step={50} value={s.gestures.holdMs} onChange={(v) => setOverride(["gestures", "holdMs"], v)} ends={["Short", "1 s"]} />
        </Row>
      </Card>
      <SectionTitle t={t}>Clock</SectionTitle>
      <Card t={t}>
        <Row label="Show the day of the week" t={t}>
          <Toggle value={b.clock.showWeekday} onChange={(v) => set(["clock", "showWeekday"], v)} />
        </Row>
        <Row label="Show the date" t={t}>
          <Toggle value={b.clock.showDate} onChange={(v) => set(["clock", "showDate"], v)} />
        </Row>
        <Row label="Show seconds" t={t}>
          <Toggle value={b.clock.showSeconds} onChange={(v) => set(["clock", "showSeconds"], v)} />
        </Row>
      </Card>
    </>
  );
}

function AppearancePage({ s, t }: { s: S; t: Theme }) {
  const a = s.appearance;
  const set = (k: string, v: unknown) => setOverride(["appearance", k], v);
  return (
    <>
      <Header title="Appearance" t={t}>
        Light or dark, the highlight colour, and text size.
      </Header>
      <Card t={t}>
        <Row label="Appearance" t={t}>
          <Segmented t={t} value={a.mode} options={[["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]]} onChange={(v) => set("mode", v)} />
        </Row>
        <Row label="Accent colour" t={t}>
          <div className="flex gap-[8px]">
            {ACCENTS.map(([name, hex]) => {
              const sel = a.accent.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={name}
                  title={name}
                  onClick={() => set("accent", hex)}
                  className="h-[18px] w-[18px] rounded-full outline-none"
                  style={{ background: hex, boxShadow: sel ? `0 0 0 2px ${t.card}, 0 0 0 4px ${hex}` : "inset 0 0 0 0.5px rgba(0,0,0,.2)" }}
                />
              );
            })}
          </div>
        </Row>
        <Row label="Text size" t={t}>
          <Slider t={t} min={0.9} max={1.3} step={0.05} value={a.textScale} onChange={(v) => set("textScale", v)} ends={["A", "A"]} big />
        </Row>
      </Card>
      <SectionTitle t={t}>Accessibility</SectionTitle>
      <Card t={t}>
        <Row label="Increase contrast" hint="Thicker glass, brighter edges and darker secondary text in UI System." t={t}>
          <Toggle value={a.increaseContrast} onChange={(v) => set("increaseContrast", v)} />
        </Row>
        <Row label="Reduce transparency" hint="UI System's glass becomes nearly solid." t={t}>
          <Toggle value={a.reduceTransparency} onChange={(v) => set("reduceTransparency", v)} />
        </Row>
        <Row label="Differentiate without colour" hint="Switches also show on and off with a mark, not only with colour." t={t}>
          <Toggle value={a.differentiateWithoutColor} onChange={(v) => set("differentiateWithoutColor", v)} />
        </Row>
        <Row label="Reduce motion" hint="On the Animations page." t={t}>
          <Toggle value={s.animations.reduceMotion} onChange={(v) => setOverride(["animations", "reduceMotion"], v)} />
        </Row>
      </Card>
      <p className="mt-[10px] px-[4px] text-[11.5px] leading-[1.4]" style={{ color: t.secondary }}>
        These change only UI System. Windows' own theme, contrast and transparency stay as you set them in Windows.
      </p>
    </>
  );
}

const CORNER_ACTIONS: [HotCorner, string][] = [
  ["none", "Nothing"],
  ["screensaver", "Screen saver"],
  ["start", "Start menu"],
  ["overview", "Window overview"],
  ["task-view", "Windows Task View"],
  ["desktop", "Show desktop"],
  ["notifications", "Notification Centre"],
  ["controls", "Controls"],
  ["strip", "Desktops strip"],
  ["lock", "Lock screen"],
  ["sleep", "Sleep (asks first)"],
];

/** A corner's action: a pop-up button, like macOS's Hot Corners sheet. */
function CornerPick({ value, onChange, t, align }: { value: HotCorner; onChange: (v: HotCorner) => void; t: Theme; align: "left" | "right" }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as HotCorner)}
      className="h-[26px] w-full rounded-[7px] px-[6px] text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
      style={{ background: t.field, color: t.text, boxShadow: `inset 0 0 0 1px ${t.divider}`, textAlign: align === "right" ? "right" : "left" }}
    >
      {CORNER_ACTIONS.map(([v, label]) => (
        <option key={v} value={v} style={{ color: "#111" }}>
          {label}
        </option>
      ))}
    </select>
  );
}

function CornersPage({ s, t }: { s: S; t: Theme }) {
  const c = s.hotCorners;
  const set = (k: string, v: unknown) => setOverride(["hotCorners", k], v);
  return (
    <>
      <Header title="Hot Corners" t={t}>
        Rest the pointer in a corner of the screen to start an action.
      </Header>
      <Card t={t}>
        {/* The four menus sit at the corners of a small screen, as in macOS. */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] grid-rows-[auto_auto] gap-x-[10px] px-[12px] py-[14px]">
          <div className="self-start justify-self-end w-full max-w-[150px]"><CornerPick value={c.tl} onChange={(v) => set("tl", v)} t={t} align="right" /></div>
          <div className="relative row-span-2 h-[96px] w-[150px] overflow-hidden rounded-[10px]" style={{ background: "linear-gradient(135deg, var(--uis-accent), #5E5CE6 60%, #BF5AF2)", boxShadow: `inset 0 0 0 1px ${t.divider}, 0 2px 8px rgba(0,0,0,.25)` }}>
            <div className="absolute inset-x-0 top-0 h-[8px] bg-white/45" />
            <div className="absolute bottom-[6px] left-1/2 h-[11px] w-[70px] -translate-x-1/2 rounded-[4px] bg-white/45" />
            {(["tl", "tr", "bl", "br"] as const).map((k) => (
              <div key={k} className={`absolute h-[10px] w-[10px] ${k[0] === "t" ? "top-[2px]" : "bottom-[2px]"} ${k[1] === "l" ? "left-[2px]" : "right-[2px]"} rounded-full`} style={{ background: c[k] === "none" ? "transparent" : "#fff", boxShadow: c[k] === "none" ? "none" : "0 0 6px rgba(255,255,255,.9)" }} />
            ))}
          </div>
          <div className="self-start w-full max-w-[150px]"><CornerPick value={c.tr} onChange={(v) => set("tr", v)} t={t} align="left" /></div>
          <div className="self-end justify-self-end w-full max-w-[150px]"><CornerPick value={c.bl} onChange={(v) => set("bl", v)} t={t} align="right" /></div>
          <div className="self-end w-full max-w-[150px]"><CornerPick value={c.br} onChange={(v) => set("br", v)} t={t} align="left" /></div>
        </div>
      </Card>
      <Card t={t}>
        <Row label="Rest time" hint={`${(c.delayMs / 1000).toFixed(2)} s in the corner. Sleep waits one more second and shows how to cancel.`} t={t}>
          <Slider t={t} min={200} max={1500} step={50} value={c.delayMs} onChange={(v) => set("delayMs", v)} ends={["Short", "Long"]} />
        </Row>
        <Row label="Screen saver: require password" hint="Ending the screen saver locks Windows (its own lock screen and sign-in). Your PC still turns the screen off and sleeps on its usual timers." t={t}>
          <Toggle value={c.lockSaver} onChange={(v) => set("lockSaver", v)} />
        </Row>
        <Row label="When corners stay quiet" hint="While a mouse button is held (dragging or selecting), while a full-screen app or game runs, and where two screens meet. Each corner acts once per visit." t={t} />
      </Card>
    </>
  );
}

function MotionPage({ s, t }: { s: S; t: Theme }) {
  const m = s.animations;
  const set = (k: string, v: unknown) => setOverride(["animations", k], v);
  return (
    <>
      <Header title="Animations" t={t}>
        How fast things move, or turn movement off.
      </Header>
      <Card t={t}>
        <Row label="Speed" t={t} disabled={m.reduceMotion}>
          <Slider t={t} min={0.5} max={2} step={0.05} value={m.speed} onChange={(v) => set("speed", v)} ends={["Slower", "Faster"]} />
        </Row>
        <Row label="Reduce motion" hint="Fades instead of movement; no magnification or bounce." t={t}>
          <Toggle value={m.reduceMotion} onChange={(v) => set("reduceMotion", v)} />
        </Row>
      </Card>
    </>
  );
}

function AboutPage({ t }: { t: Theme }) {
  const [version, setVersion] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => void getVersion().then(setVersion), []);
  return (
    <>
      <div className="flex flex-col items-center pb-[6px] pt-[8px] text-center">
        <img src={logoUrl} width={64} height={64} alt="" draggable={false} />
        <div className="mt-[10px] text-[22px] font-bold">UI System</div>
        <div className="text-[12px]" style={{ color: t.secondary }}>
          Version {version}
        </div>
      </div>
      <Card t={t}>
        <Row label="Your files are safe" hint="Turning UI System off or uninstalling it never moves or deletes your own files or apps." t={t} />
        <Row label="Uninstall" hint="Removes UI System completely and puts Windows back as it was. Run it in PowerShell:" t={t} />
        <div className="flex items-center gap-[10px] px-[16px] pb-[14px]" style={{ borderColor: "transparent" }}>
          <code className="min-w-0 flex-1 select-text overflow-x-auto whitespace-nowrap rounded-[8px] px-[10px] py-[7px] text-[11.5px]" style={{ background: t.field }}>
            {UNINSTALL_COMMAND}
          </code>
          <Button
            t={t}
            onClick={async () => {
              await navigator.clipboard.writeText(UNINSTALL_COMMAND);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </Card>
    </>
  );
}

// ------------------------------------------------------------------ parts

type Theme = typeof DARK;
const DARK = {
  window: "transparent", sidebar: "rgba(255,255,255,.05)", card: "rgba(255,255,255,.075)", cardTop: "rgba(255,255,255,.11)", edge: "rgba(255,255,255,.14)", selected: "rgba(255,255,255,.2)", field: "rgba(255,255,255,.08)",
  divider: "rgba(255,255,255,.08)", text: "rgba(255,255,255,.92)", secondary: "rgba(255,255,255,.72)",
  switchOff: "rgba(255,255,255,.16)", knob: "#fff", button: "rgba(255,255,255,.14)",
};
const LIGHT: Theme = {
  window: "transparent", sidebar: "rgba(255,255,255,.4)", card: "rgba(255,255,255,.66)", cardTop: "rgba(255,255,255,.85)", edge: "rgba(255,255,255,.9)", selected: "#fff", field: "rgba(0,0,0,.05)",
  divider: "rgba(0,0,0,.08)", text: "rgba(0,0,0,.88)", secondary: "rgba(0,0,0,.72)",
  switchOff: "rgba(0,0,0,.12)", knob: "#fff", button: "rgba(0,0,0,.06)",
};

function Header({ title, children, t }: { title: string; children: ReactNode; t: Theme }) {
  const pg = PAGES.find((p) => p.label === title);
  return (
    <div className="mb-[14px] flex items-start gap-[14px]">
      {pg && (
        <span
          className="flex size-[44px] shrink-0 items-center justify-center rounded-[11px]"
          style={{
            background: `linear-gradient(180deg, rgba(255,255,255,.32), rgba(255,255,255,0) 55%), ${pg.color}`,
            boxShadow: "inset 0 1px 0 rgba(255,255,255,.45), inset 0 0 0 0.5px rgba(0,0,0,.2), 0 3px 10px rgba(0,0,0,.22)",
          }}
        >
          <svg width="28" height="28" viewBox="0 0 20 20" fill="#fff" aria-hidden>
            {pg.glyph}
          </svg>
        </span>
      )}
      <div className="min-w-0">
        <h1 className="text-[22px] font-bold leading-[1.2]">{title}</h1>
        <p className="mt-[3px] text-[12.5px] leading-[1.45]" style={{ color: t.secondary }}>
          {children}
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- top right
const SIZES: [string, number][] = [["Small", 0.9], ["Medium", 1], ["Large", 1.15]];

/** A list to choose, add, remove and reorder: shown ones first, in order. */
function OrderList({ ids, all, onChange, t }: { ids: string[]; all: { id: string; label: string }[]; onChange: (ids: string[]) => void; t: Theme }) {
  const label = (id: string) => all.find((a) => a.id === id)?.label ?? id;
  const shown = ids.filter((id) => all.some((a) => a.id === id));
  const hidden = all.filter((a) => !shown.includes(a.id)).map((a) => a.id);
  const move = (i: number, d: number) => {
    const n = [...shown];
    const j = i + d;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };
  const btn = "flex size-[24px] items-center justify-center rounded-[6px] text-[12px] disabled:opacity-25";
  return (
    <>
      {shown.map((id, i) => (
        <Row key={id} label={label(id)} t={t}>
          <div className="flex items-center gap-[4px]">
            <button type="button" aria-label={`Move ${label(id)} up`} className={btn} style={{ background: t.field }} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button type="button" aria-label={`Move ${label(id)} down`} className={btn} style={{ background: t.field }} disabled={i === shown.length - 1} onClick={() => move(i, 1)}>
              ↓
            </button>
            <span className="w-[6px]" />
            <Toggle value onChange={() => onChange(shown.filter((x) => x !== id))} />
          </div>
        </Row>
      ))}
      {hidden.map((id) => (
        <Row key={id} label={label(id)} t={t}>
          <Toggle value={false} onChange={() => onChange([...shown, id])} />
        </Row>
      ))}
    </>
  );
}

/** Live preview: a scrap of wallpaper (our own gradient and shapes), the bar,
 *  a glass box and floating controls drawn with the current values. */
function DropPreview({ s, dark }: { s: S; dark: boolean }) {
  const dd = s.topbar.dropdown;
  const k = 0.82; // preview scale
  const tint = dark ? `rgba(32,32,36,${dd.opacity})` : `rgba(246,246,248,${Math.min(0.95, dd.opacity + 0.15)})`;
  const glass = (r: number) => ({
    borderRadius: r,
    backdropFilter: `blur(${(dd.blur / 24) * 14}px) saturate(1.5)`,
    background: `linear-gradient(180deg, rgba(255,255,255,${0.3 * dd.reflection}) 0%, rgba(255,255,255,0) 30%, rgba(255,255,255,0) 85%, rgba(255,255,255,${0.1 * dd.reflection}) 100%), ${tint}`,
    boxShadow: `inset 0 1px 0 rgba(255,255,255,${0.7 * dd.edge}), inset 0 0 0 1px rgba(255,255,255,${0.1 + 0.14 * dd.edge}), 0 ${8 * dd.shadow}px ${22 * dd.shadow}px rgba(0,0,0,${0.35 * dd.shadow})`,
  });
  const z = dd.size * k;
  return (
    <div className="relative h-[250px] overflow-hidden rounded-[12px]" style={{ background: "linear-gradient(135deg, #2b2d6e 0%, #8a3f7c 45%, #e0905e 100%)" }}>
      {/* shapes, so the blur shows */}
      <div className="absolute left-[38%] top-[34px] size-[120px] rounded-full" style={{ background: "#ffd166" }} />
      <div className="absolute right-[60px] top-[44px] size-[64px] rounded-full" style={{ background: "#ef476f" }} />
      <div className="absolute right-[6%] top-[110px] h-[18px] w-[260px] -rotate-6 rounded-full" style={{ background: "#06d6a0" }} />
      <div className="absolute right-[24%] top-[40px] h-[150px] w-[10px] rotate-12 rounded-full" style={{ background: "#fff" }} />
      {/* the bar */}
      <div className="absolute inset-x-0 top-0 flex h-[22px] items-center justify-end gap-[12px] px-[12px] text-[10.5px] font-semibold text-white" style={{ background: "rgba(0,0,0,.28)" }}>
        <span>◔</span>
        <span>◎</span>
        <span>◉</span>
        <span>Thu 17 Dec 3:40 pm</span>
      </div>
      {/* a glass box under the bar, the gap above it */}
      <div className="absolute right-[14px] w-[190px] p-[10px] text-white" style={{ top: 22 + dd.gap * k, zoom: z, ...glass(dd.radius) }}>
        <div className="text-[12px] font-semibold">Sound</div>
        <div className="mt-[8px] h-[16px] rounded-full" style={{ background: "rgba(255,255,255,.25)" }}>
          <div className="h-full w-[62%] rounded-full bg-white" />
        </div>
        <div className="mt-[8px] rounded-[var(--r)] px-[6px] py-[4px] text-[11px]" style={{ ["--r" as string]: `${Math.max(4, dd.radius - 6)}px`, background: "var(--uis-accent)" }}>
          Headphones
        </div>
      </div>
      {/* floating controls, no box */}
      <div className="absolute left-[16px] flex gap-[8px]" style={{ top: 22 + dd.gap * k, zoom: z }}>
        <div className="size-[44px]" style={glass(22)} />
        <div className="size-[44px]" style={glass(22)} />
        <div className="h-[44px] w-[96px]" style={glass(22)} />
      </div>
    </div>
  );
}

function TopRightPage({ s, t, dark }: { s: S; t: Theme; dark: boolean }) {
  const dd = s.topbar.dropdown;
  const set = (k: string, v: unknown) => setOverride(["topbar", "dropdown", k], v);
  const sizeName = SIZES.reduce((a, b) => (Math.abs(b[1] - dd.size) < Math.abs(a[1] - dd.size) ? b : a))[0];
  const reset = async () => {
    await setOverride(["topbar", "dropdown"], null);
    await setOverride(["topbar", "controls"], null);
    await setOverride(["topbar", "items"], null);
  };
  return (
    <>
      <Header title="Top Right" t={t}>
        Everything that drops down from the top bar: the glass boxes, the floating Controls and the desktops strip, and the icons on the right.
      </Header>
      <DropPreview s={s} dark={dark} />
      <SectionTitle t={t}>Size and spacing</SectionTitle>
      <Card t={t}>
        <Row label="Size" t={t}>
          <Segmented t={t} value={sizeName} options={SIZES.map(([n]) => [n, n] as [string, string])} onChange={(v) => set("size", SIZES.find((x) => x[0] === v)![1])} />
        </Row>
        <Row label="" t={t}>
          <Slider t={t} min={0.8} max={1.3} step={0.01} value={dd.size} onChange={(v) => set("size", v)} ends={["Smaller", "Larger"]} />
        </Row>
        <Row label="Gap from the top bar" hint={`${Math.round(dd.gap)} px, also kept from the screen edges.`} t={t}>
          <Slider t={t} min={0} max={24} step={1} value={dd.gap} onChange={(v) => set("gap", v)} ends={["None", "Wide"]} />
        </Row>
      </Card>
      <SectionTitle t={t}>Glass</SectionTitle>
      <Card t={t}>
        <Row label="Blur" t={t}>
          <Slider t={t} min={0} max={24} step={1} value={dd.blur} onChange={(v) => set("blur", v)} ends={["Clear", "Frosted"]} />
        </Row>
        <Row label="Transparency" hint={dd.opacity < 0.75 ? "Below 75 % small grey text can be hard to read on busy wallpapers." : undefined} t={t}>
          <Slider t={t} min={0.15} max={0.95} step={0.01} value={dd.opacity} onChange={(v) => set("opacity", v)} ends={["Clear", "Tinted"]} />
        </Row>
        <Row label="Edge shine" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={dd.edge} onChange={(v) => set("edge", v)} ends={["None", "Bright"]} />
        </Row>
        <Row label="Reflections" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={dd.reflection} onChange={(v) => set("reflection", v)} ends={["None", "Strong"]} />
        </Row>
        <Row label="Shadow" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={dd.shadow} onChange={(v) => set("shadow", v)} ends={["None", "Soft"]} />
        </Row>
        <Row label="Corner curve" t={t}>
          <Slider t={t} min={6} max={26} step={1} value={dd.radius} onChange={(v) => set("radius", v)} ends={["Tight", "Round"]} />
        </Row>
        <Row label="Controls style" hint="The four-circles panel floats with no box either way." t={t}>
          <Segmented t={t} value={s.topbar.controls.style} options={[["glass", "Glass"], ["normal", "Normal"]]} onChange={(v) => setOverride(["topbar", "controls", "style"], v)} />
        </Row>
      </Card>
      <SectionTitle t={t}>Top bar icons</SectionTitle>
      <Card t={t}>
        <OrderList ids={s.topbar.items} all={STATUS_ITEMS} onChange={(v) => setOverride(["topbar", "items"], v)} t={t} />
      </Card>
      <SectionTitle t={t}>Controls in the four-circles panel</SectionTitle>
      <Card t={t}>
        <OrderList ids={s.topbar.controls.items} all={CATALOG.map((c) => ({ id: c.id, label: c.label.replace(/ \(.*\)$/, "") }))} onChange={(v) => setOverride(["topbar", "controls", "items"], v)} t={t} />
      </Card>
      <div className="mt-[16px] flex justify-end">
        <button type="button" className="h-[28px] rounded-[8px] px-[14px] text-[13px] font-medium" style={{ background: t.button }} onClick={reset}>
          Reset to Default
        </button>
      </div>
    </>
  );
}

function SectionTitle({ children, t }: { children: ReactNode; t: Theme }) {
  return (
    <div className="mb-[6px] mt-[18px] px-[4px] text-[12px] font-semibold" style={{ color: t.secondary }}>
      {children}
    </div>
  );
}

function Card({ children, t }: { children: ReactNode; t: Theme }) {
  return (
    <div
      className="mt-[14px] overflow-hidden rounded-[13px] [&>*+*]:border-t"
      style={{ background: `linear-gradient(180deg, ${t.cardTop} 0%, ${t.card} 36px)`, borderColor: t.divider, boxShadow: `inset 0 1px 0 ${t.edge}, inset 0 0 0 1px ${t.divider}` }}
    >
      {/* row dividers are inset; see Row */}
      {children}
    </div>
  );
}

function Row({ label, hint, children, t, disabled }: { label: string; hint?: string; children?: ReactNode; t: Theme; disabled?: boolean }) {
  return (
    <div
      className="mx-[16px] flex min-h-[48px] items-center gap-[16px] py-[8px]"
      style={{ borderColor: t.divider, opacity: disabled ? 0.45 : 1, pointerEvents: disabled ? "none" : undefined }}
    >
      <div className="min-w-0 flex-1">
        <div className="font-medium">{label}</div>
        {hint && (
          <div className="mt-[1px] text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>
            {hint}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

function LinkButton({ children, onClick, t }: { children: ReactNode; onClick: () => void; t: Theme }) {
  return (
    <button type="button" onClick={onClick} className="h-[26px] shrink-0 rounded-[7px] px-[12px] text-[12.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ background: t.button, boxShadow: `inset 0 1px 0 ${t.edge}` }}>
      {children}
    </button>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const shapes = document.documentElement.dataset.shapes === "on";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className="relative h-[22px] w-[38px] shrink-0 rounded-full outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
      style={{ background: value ? "var(--uis-accent)" : "rgba(127,127,135,.35)" }}
    >
      {shapes && (
        // On / off by shape as well as colour (I on the track when on, O when off).
        <span aria-hidden className="absolute top-1/2 -translate-y-1/2 text-[9px] font-bold leading-none text-white" style={value ? { left: 7 } : { right: 6, color: "rgba(0,0,0,.45)" }}>
          {value ? "I" : "O"}
        </span>
      )}
      <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white transition-[left] duration-150" style={{ left: value ? 18 : 2, boxShadow: "0 1px 3px rgba(0,0,0,.25)" }} />
    </button>
  );
}

function Segmented<T extends string>({ value, options, onChange, t }: { value: T; options: [T, string][]; onChange: (v: T) => void; t: Theme }) {
  return (
    <div className="flex shrink-0 rounded-[9px] p-[2px]" style={{ background: t.field, boxShadow: `inset 0 0 0 1px ${t.divider}` }}>
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className="h-[24px] rounded-[7px] px-[10px] text-[12px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
          style={v === value ? { background: t.selected, boxShadow: `inset 0 1px 0 ${t.edge}, 0 1px 3px rgba(0,0,0,.2)` } : { color: t.secondary }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A slider that moves smoothly and saves at most every 80 ms, plus on release. */
function Slider(props: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; ends?: [string, string]; big?: boolean; t: Theme }) {
  const [v, setV] = useState(props.value);
  const dragging = useRef(false);
  const last = useRef(0);
  const timer = useRef(0);
  useEffect(() => {
    if (!dragging.current) setV(props.value);
  }, [props.value]);
  const commit = (x: number, now = false) => {
    clearTimeout(timer.current);
    const since = performance.now() - last.current;
    if (now || since > 80) {
      last.current = performance.now();
      props.onChange(x);
    } else timer.current = window.setTimeout(() => commit(x, true), 80 - since);
  };
  const pct = ((v - props.min) / (props.max - props.min)) * 100;
  return (
    <div className="flex w-[240px] shrink-0 items-center gap-[8px] text-[11px]" style={{ color: props.t.secondary }}>
      {props.ends && <span className={props.big ? "text-[10px]" : ""}>{props.ends[0]}</span>}
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={v}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={() => {
          dragging.current = false;
          commit(v, true);
        }}
        onChange={(e) => {
          const x = Number(e.target.value);
          setV(x);
          commit(x);
        }}
        className="uis-range h-[4px] min-w-0 flex-1 cursor-default appearance-none rounded-full outline-none"
        style={{ background: `linear-gradient(to right, var(--uis-accent) ${pct}%, rgba(127,127,135,.35) ${pct}%)` }}
      />
      {props.ends && <span className={props.big ? "text-[15px]" : ""}>{props.ends[1]}</span>}
    </div>
  );
}

function Button({ children, onClick, disabled, t }: { children: ReactNode; onClick: () => void; disabled?: boolean; t: Theme }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="h-[26px] shrink-0 rounded-[7px] px-[12px] text-[12px] font-medium outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] disabled:opacity-40"
      style={{ background: t.button }}
    >
      {children}
    </button>
  );
}
