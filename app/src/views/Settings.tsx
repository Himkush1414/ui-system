// The UI System app: one window (opened from the Start menu or desktop
// shortcut) with the On/Off switch at the top, UI packs, and every setting that
// customises the active pack. DESIGN_SPEC §7.
//
// Every control writes to config.json through `set_config`; the dock and top bar
// follow live. Changes to a pack are stored as `overrides`, so switching packs
// or resetting never loses the pack itself.

import { wear } from "../lib/notchPick";
import { Ring, useCells } from "./parts/Rings";
import { soft } from "../lib/shape";
import { Icon, type IconName } from "./parts/Icon";
import { Glyph } from "./parts/StatusIcons";
import { useClock, usePower } from "../lib/shellHooks";
import { useCallback, createContext, Fragment, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getVersion } from "@tauri-apps/api/app";
import { probe } from "../lib/frameProbe";
import { STORE } from "../lib/flavour";
import { isBrowser, matched, shortName, type Found } from "../lib/profiles";
import { WhoBadge } from "./parts/WhoBadge";
import { DEMO, fileUrl, ipc, on, on as onEvent, type Config, type Pin, type Footprint, type Me, type UpdateProgress, type PackInfo, type SafetyState, type ShortcutState, type UpdateState, type WallpaperState, type WallVideo } from "../lib/ipc";
import { CATALOG } from "./parts/Controls";
import { a11yGlassPage, applyCssVars, setOverride, useLive, type HotCorner, type Live, type Settings as S } from "../lib/settings";
import { PAGE_COLORS, PageTile } from "./parts/settingsIcons";
import { ScreenPreview } from "./parts/ScreenPreview";
import { STYLES } from "../lib/moduleStyles";
import { WATCH } from "../lib/full";
import { SIGNS, put, sides } from "../lib/wings";
import { QUICK, QUICK_MAX, quickList } from "../lib/quick";
import { forSide, sideApps } from "../lib/side";
import { openSetting, pageName, search as searchIndex, settingsIndex, type Hit } from "../lib/settingsSearch";
import { CATEGORIES, CORNER_NEEDS, MODULES, cornerMissing, heldText, PRESETS, hidesTaskbar, isActive, isOn, matchPreset, presetModules, type ModuleId, type ModuleInfo, type Modules, type PresetId } from "../lib/modules";
import { BAR_ITEMS, barItems, windowBar } from "../lib/barItems";
import { NAMES } from "../lib/names";
import { PAGE_SETTINGS, pageReset } from "../lib/pageReset";
import { pinsReset } from "../lib/reorder";
import { DOCK_STYLES, DOCK_WIDGETS, onWallpaper, ICON_APPEAR, ICON_DEPTHS, ICON_LOOKS, ICON_SHAPES, type DockMark, type DockStyle, floats, partsOf, PRO_WIDGETS, type DockWidget } from "../lib/dock";
import { IconArt, SAMPLES } from "./parts/IconArt";
import { ARRANGE, NOTCH_STYLES, styleOf, presetsOf, pathOf, shapeFor, windowSize, type NotchLayout, type NotchSize } from "../lib/notch";
import { rgb, wantsWhite, type Rgb } from "../lib/colour";
import { Backdrop } from "./notch/Backdrop";
import { ClosedNotch } from "./notch/Closed";
import { ground } from "./Notch";
import { APP_NAME, MAKER, livingLogo, logoAt } from "../lib/brand";

type Page = "home" | "features" | "general" | "packs" | "dock" | "topbar" | "notch" | "topright" | "corners" | "grid" | "wings" | "side" | "appearance" | "wallpaper" | "motion" | "about";

const PAGES: { id: Page; label: string; color: string }[] = [
  { id: "home", label: "Home", color: PAGE_COLORS.home },
  { id: "features", label: "Modules", color: PAGE_COLORS.features },
  { id: "general", label: "General", color: PAGE_COLORS.general },
  { id: "packs", label: "UI Packs", color: PAGE_COLORS.packs },
  { id: "dock", label: "Dock", color: PAGE_COLORS.dock },
  { id: "topbar", label: "Top Bar", color: PAGE_COLORS.topbar },
  { id: "notch", label: "Notch", color: PAGE_COLORS.notch },
  { id: "wings", label: "Status Wings", color: PAGE_COLORS.wings },
  { id: "topright", label: "Drop-downs", color: PAGE_COLORS.topright },
  { id: "corners", label: "Hot Corners", color: PAGE_COLORS.corners },
  { id: "grid", label: "App Grid", color: PAGE_COLORS.grid },
  { id: "side", label: "Side Panel", color: PAGE_COLORS.side },
  { id: "appearance", label: "Appearance", color: PAGE_COLORS.appearance },
  { id: "wallpaper", label: "Live Wallpaper", color: PAGE_COLORS.wallpaper },
  { id: "motion", label: "Animations", color: PAGE_COLORS.motion },
  { id: "about", label: "About", color: PAGE_COLORS.about },
];

/** The sidebar: seven places at most. A place with several pages has them as
 *  tabs on top of its page. (Voice comes here when there is one.) */
const PLACES: { label: string; pages: [Page, ...Page[]] }[] = [
  { label: "Home", pages: ["home"] },
  { label: "Notch", pages: ["notch", "wings"] },
  { label: "Dock", pages: ["dock"] },
  { label: "Top Bar", pages: ["topbar", "topright"] },
  { label: "Modules", pages: ["features", "corners", "grid", "side", "wallpaper"] },
  { label: "General", pages: ["general", "appearance", "motion", "packs", "about"] },
];
const pageOf = (id: Page) => PAGES.find((p) => p.id === id)!;
const placeOf = (id: Page) => PLACES.find((p) => p.pages.includes(id))!;
/** A page's name on its tab: the first one is not the place's name again. */
const TAB: Partial<Record<Page, string>> = { topbar: "The bar", features: "All modules", general: "This app", packs: "Packs" };

const FRAME_MARGIN = 18;
/** Below this frame width (CSS px) the sidebar is a rail of icons. */
const RAIL_BELOW = 680;
const FRAME_RADIUS = 24; // the video (DESIGN_SPEC §7)

/** Words each page answers to in the sidebar search. */
const KEYWORDS: Record<Page, string> = {
  home: "home profile name picture photo about made by setup emergency restore",
  features: "features feature modules on off taskbar " + MODULES.map((m) => `${m.name} ${m.summary}`).join(" ").toLowerCase(),
  general: "memory ram storage disk space cache clear presets full mac top bar only dock only windows extras minimal custom replace on off start login startup safety files uninstall restore mouse trackpad pointer cursor scrolling",
  packs: "theme pack look wallpaper style",
  dock: "dock icons size magnification blur glass frost edge reflection shadow trash recycle position autohide",
  topbar: "top bar menu clock date seconds weekday layout reveal hide delay desktops strip app name",
  notch: "notch island pill floating attached type size control gear clock song music timers calendar clipboard weather notes shelf eyes",
  topright: "top right drop-down dropdown popup panel controls control center size gap blur transparency edge shine reflections corner curve status icons order reset",
  corners: "hot corners corner screen saver screensaver clock password action start lock sleep desktop overview task view notification controls strip delay",
  side: "side panel edge left right dot handle strip drawer quick settings actions app shortcuts volume brightness width hide show",
  wings: "status wings pills beside the notch microphone mute sound volume battery network wifi bluetooth song music time clock controls left right side hide show gap size",
  grid: "app grid apps launchpad start menu all programs icons pages swipe box full whole screen shortcut hotkey nine dots windows sign",
  appearance: "accent colour color text size scale dark light auto transparency contrast accessibility colour blind motion",
  wallpaper: "live wallpaper video background moving animated aurora silk dunes drift mist lock screen screensaver desktop picture battery pause",
  motion: "animations speed motion reduce",
  about: "version uninstall about logo",
};

/** Arrow keys (and Home/End) move focus between the `sel` items inside the
 *  element handling the event. */
function arrowNav(e: React.KeyboardEvent<HTMLElement>, sel: string, axis: "y" | "both" = "y") {
  const next = e.key === "ArrowDown" || (axis === "both" && e.key === "ArrowRight");
  const prev = e.key === "ArrowUp" || (axis === "both" && e.key === "ArrowLeft");
  if (!next && !prev && e.key !== "Home" && e.key !== "End") return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(sel)].filter((x) => !x.hasAttribute("disabled"));
  if (!items.length) return;
  const i = items.indexOf(document.activeElement as HTMLElement);
  const to = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : next ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1);
  e.preventDefault();
  items[to]?.focus();
}

const ACCENTS = [
  ["Blue", "#0A84FF"], ["Purple", "#BF5AF2"], ["Pink", "#FF375F"], ["Red", "#FF453A"],
  ["Orange", "#FF9F0A"], ["Yellow", "#FFD60A"], ["Green", "#30D158"], ["Graphite", "#8E8E93"],
] as const;

export const UNINSTALL_COMMAND = STORE ? "" : "irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/uninstall.ps1 | iex";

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
  const [page, setPage] = useState<Page>("home");
  const update = useUpdate();
  // "Run setup again" from Home (or `--dev-page setup`).
  const [firstRun, setFirstRun] = useState<false | Step>(false);
  // The latest "open this search result" (set below, used by --dev-page jump:).
  const jumpRef = useRef<(h: Hit) => void>(() => {});
  // `--dev-page <id>` (sent only by debug builds): open a page without
  // clicking, for screenshots.
  useEffect(() => {
    // `<page>@<px>` also scrolls the page down by px (after it has drawn).
    // `search:<words>` types into the search; `jump:<words>` opens its first result.
    const un = on<string>("dev-page", (arg) => {
      if (arg.startsWith("search:")) return setQuery(arg.slice(7).replace(/_/g, " "));
      if (arg.startsWith("jump:")) {
        const hit = searchIndex(settingsIndex(), arg.slice(5).replace(/_/g, " "))[0];
        return hit && jumpRef.current(hit);
      }
      const [id, at] = arg.split("@");
      if (id.startsWith("setup")) setFirstRun((id.split("-")[1] as Step) || "welcome");
      else if (PAGES.some((p) => p.id === id)) {
        setPage(id as Page);
        if (at) setTimeout(() => scroller.current?.scrollTo({ top: Number(at) }), 300);
      }
    });
    return () => void un.then((f) => f());
  }, []);
  // `--dev-layout` (debug builds only): visit every page and log anything that
  // would need sideways scrolling. `text` tries a text size without saving it.
  const [devText, setDevText] = useState<number | null>(null);
  useEffect(() => {
    const un = on<{ label: string; text: number }>("dev-layout-check", async ({ label, text }) => {
      setDevText(text);
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120))));
      let bad = 0;
      for (const p of PAGES) {
        setPage(p.id);
        await frames();
        const hits = [frame.current, scroller.current].flatMap((el) => (el ? sideways(el) : []));
        if (hits.length) bad++;
        void ipc.log(`layout ${label} page ${p.id}: ${hits.length ? `OVERFLOW ${hits.slice(0, 4).join(" | ")}` : "ok"} (frame ${frame.current?.clientWidth}x${frame.current?.clientHeight}, rail ${frame.current && frame.current.clientWidth < RAIL_BELOW})`);
      }
      void ipc.log(`layout ${label}: ${bad ? `${bad} page(s) overflow` : "all pages fit"}`);
      setDevText(null);
      setPage("general");
    });
    return () => void un.then((f) => f());
  }, []);
  const [query, setQuery] = useState("");
  // Narrow window (small screens, 200 % scaling): the sidebar becomes a rail
  // of page icons; Search opens the full sidebar over the page.
  const [narrow, setNarrow] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  // Ctrl+F or Ctrl+K: search, from anywhere in Settings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !["f", "k"].includes(e.key.toLowerCase())) return;
      e.preventDefault();
      setRailOpen(true);
      setTimeout(() => search.current?.focus(), 0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // The launcher opened one of these settings: show its row.
  useEffect(() => {
    const un = on<[string, string]>("open-setting", ([page, label]) => {
      const hit = settingsIndex().find((h) => h.page === page && h.label === label);
      if (hit) jumpRef.current(hit);
      else if (!label && PAGES.some((p) => p.id === page)) setPage(page as Page);
    });
    return () => void un.then((f) => f());
  }, []);
  // `--dev-frames` (debug builds): time frames for 4 s while pages switch and
  // scroll smoothly (docs/PERFORMANCE.md).
  useEffect(() => {
    const un = on<string>("dev-frames", async () => {
      const ids = PAGES.map((p) => p.id);
      let i = 0;
      const t = setInterval(() => {
        setPage(ids[i++ % ids.length]);
        setTimeout(() => scroller.current?.scrollTo({ top: 400, behavior: "smooth" }), 80);
      }, 400);
      const idle = await probe(1000);
      const busy = await probe(4000);
      clearInterval(t);
      void ipc.log(`frames settings idle ${JSON.stringify(idle)} busy ${JSON.stringify(busy)}`);
      setPage("home");
    });
    return () => void un.then((f) => f());
  }, []);
  // `--dev-key <key>` (debug builds): the key goes to the focused element as a
  // page event (never a real key), then what has focus is logged.
  useEffect(() => {
    const un = on<string>("dev-key", (k) => {
      const parts = k.split("+");
      const key = parts.pop() ?? "";
      const target = (document.activeElement as HTMLElement | null) ?? document.body;
      target.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: parts.includes("ctrl"), bubbles: true, cancelable: true }));
      setTimeout(() => {
        const a = document.activeElement as HTMLElement | null;
        const what = a ? `${a.tagName.toLowerCase()} "${(a.getAttribute("aria-label") ?? a.textContent ?? "").trim().slice(0, 40)}"` : "none";
        void ipc.log(`dev-key ${k}: focus ${what}`);
      }, 150);
    });
    return () => void un.then((f) => f());
  }, []);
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
  // The first look takes a moment to paint: until then nothing is shown at all,
  // so there is no empty sheet of glass; then glass and page come together.
  const [there, setThere] = useState(false);
  useEffect(() => {
    if (!d || there) return;
    let f = requestAnimationFrame(() => (f = requestAnimationFrame(() => setThere(true))));
    // No frames while the window is covered: it must not stay away for that.
    const t = window.setTimeout(() => setThere(true), 500);
    return () => (cancelAnimationFrame(f), clearTimeout(t));
  }, [!!d, there]);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || !d || !there) return;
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
  }, [d, dark, R, maxed, live?.settings.appearance, there]);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth < RAIL_BELOW));
    ro.observe(el);
    return () => ro.disconnect();
  }, [!!live]);
  useEffect(() => {
    if (railOpen) search.current?.focus();
  }, [railOpen]);

  if (!live) return null;
  pageNow = page;
  const rail = narrow && !railOpen;
  const go = (id: Page) => {
    setPage(id);
    setRailOpen(false);
  };
  // A search result: open its page, bring the row into view and light it up.
  const jump = (jumpRef.current = (h: Hit) => {
    setQuery("");
    if (h.page.startsWith("notch:")) return void openSetting(h.page, h.label);
    go(h.page as Page);
    setTimeout(async () => {
      const els = [...(scroller.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
      const el = els.find((e) => e.dataset.row === h.label) ?? els.find((e) => (e.dataset.row ?? "").startsWith(h.label));
      if (!el) return;
      el.closest('[data-fold="shut"]')?.querySelector<HTMLElement>("button")?.click();
      await new Promise((r) => setTimeout(r, 40));
      el.scrollIntoView({ block: "center", behavior: live.settings.animations.reduceMotion ? "auto" : "smooth" });
      el.classList.remove("uis-flash");
      void el.offsetWidth;
      el.classList.add("uis-flash");
      el.querySelector<HTMLElement>("button, input, select, [tabindex]")?.focus({ preventScroll: true });
    }, 120);
  });
  const more = live.settings.appearance.increaseContrast;
  const t: Theme = more ? { ...(dark ? DARK : LIGHT), secondary: dark ? "rgba(255,255,255,.86)" : "rgba(0,0,0,.82)", divider: dark ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.2)" } : dark ? DARK : LIGHT;
  const q = query.trim().toLowerCase();
  const answers = (id: Page) => `${pageOf(id).label} ${KEYWORDS[id]}`.toLowerCase().includes(q);
  const places = q ? PLACES.filter((p) => p.pages.some(answers)) : PLACES;
  const place = placeOf(page);
  const pageLabel = pageName;
  const results = q ? searchIndex(settingsIndex(), q, pageLabel).slice(0, 40) : [];

  return (
    <div className="h-full" style={{ padding: M }} onPointerDown={(e) => e.target === e.currentTarget && resizeFrom(e)}>
    <div ref={frame} className="relative flex h-full select-none overflow-hidden text-[13.5px]" style={{ ...soft(R), color: t.text, fontSize: 13 * (devText ?? live.settings.appearance.textScale),
      // Only its light changes: the glass is laid where the page is measured to be.
      opacity: there ? undefined : 0.01, animation: there && !live.settings.animations.reduceMotion ? "uis-notch-fade 200ms ease-out" : undefined }}>
      {/* Sidebar: a glass panel floating inside the window, concentric with it.
          Narrow: a rail of icons; Search opens the full sidebar over the page. */}
      {narrow && railOpen && <div className="w-[69px] shrink-0" />}
      <aside
        className={`m-[9px] mr-0 flex shrink-0 flex-col pt-0 ${rail ? "w-[60px] items-stretch p-[8px]" : "w-[228px] p-[10px]"} ${narrow && railOpen ? "absolute inset-y-0 left-0 z-20" : ""}`}
        onKeyDown={(e) => e.key === "Escape" && narrow && setRailOpen(false)}
        style={{
          ...soft(Math.max(8, R - 9)),
          background: narrow && railOpen
            ? (dark ? "rgba(38,38,42,.97)" : "rgba(246,246,248,.97)")
            : `linear-gradient(180deg, ${dark ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.55)"} 0%, ${t.sidebar} 40%)`,
          boxShadow: `inset 0 var(--line) 0 ${dark ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.9)"}, inset 0 0 0 var(--line) ${t.divider}, 0 4px 16px rgba(0,0,0,${narrow && railOpen ? 0.35 : dark ? 0.18 : 0.06})`,
        }}
      >
        <div className={`flex h-[44px] shrink-0 items-center ${rail ? "justify-center" : "gap-[8px] pl-[6px]"}`} data-tauri-drag-region>
          <TrafficLights gap={rail ? 4 : 8} />
        </div>
        {rail ? (
          <button
            type="button"
            aria-label="Search settings"
            title="Search settings"
            onClick={() => setRailOpen(true)}
            className="mb-[8px] flex h-[28px] shrink-0 items-center justify-center soft-8 outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
            style={{ background: t.field, boxShadow: `inset 0 0 0 var(--line) ${t.divider}` }}
          >
            <SearchGlyph color={t.secondary} />
          </button>
        ) : (
          <label className="mb-[8px] flex h-[28px] shrink-0 items-center gap-[6px] soft-8 px-[8px]" style={{ background: t.field, boxShadow: `inset 0 0 0 var(--line) ${t.divider}` }}>
            <SearchGlyph color={t.secondary} />
            <input
              ref={search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") results[0] ? jump(results[0]) : places[0] && go(places[0].pages.find(answers)!);
                if (e.key === "ArrowDown" && results.length) {
                  e.preventDefault();
                  document.querySelector<HTMLElement>('[aria-label="Search results"] button')?.focus();
                }
                if (e.key === "Escape") query ? setQuery("") : setRailOpen(false);
              }}
              placeholder="Search"
              aria-label="Search settings"
              className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:opacity-60"
              style={{ color: t.text }}
            />
          </label>
        )}
        <nav className="uis-scroll flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto" aria-label="Settings pages" onKeyDown={(e) => arrowNav(e, "button")}>
          {!rail && places.length === 0 && results.length === 0 && (
            <div className="px-[8px] py-[6px] text-[12.5px]" style={{ color: t.secondary }}>
              No results
            </div>
          )}
          {(rail ? PLACES : places).map((p) => {
            const sel = p === place;
            const first = pageOf(p.pages[0]);
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => sel && !q ? go(p.pages[0]) : go((q && p.pages.find(answers)) || p.pages[0])}
                aria-label={p.label}
                aria-current={sel ? "page" : undefined}
                title={rail ? p.label : undefined}
                className={`relative flex h-[32px] shrink-0 items-center soft-8 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] ${rail ? "justify-center" : "gap-[9px] px-[8px]"}`}
                style={{ background: sel ? "var(--uis-accent-fill)" : undefined, color: sel ? "#fff" : undefined }}
              >
                <PageTile id={first.id} color={first.color} size={20} />
                {!rail && <span className="min-w-0 flex-1 truncate font-medium">{p.label}</span>}
                {first.id === "general" && update.st?.newer && <span role="img" aria-label="Update available" className={`shrink-0 rounded-full bg-[#ff3b30] ${rail ? "absolute right-[2px] top-[2px] size-[8px]" : "flex h-[16px] min-w-[16px] items-center justify-center px-[4px] text-[10.5px] font-semibold text-white"}`}>{rail ? "" : "1"}</span>}
              </button>
            );
          })}
        </nav>
        {/* The On/Off switch, always in reach (the full card is on Home). */}
        {page !== "home" && <PowerCard safety={safety} t={t} compact mini={rail} />}
      </aside>

      {/* First run: welcome and setup over everything (nothing changes Windows
          until "Turn on", which asks to keep the changes for 15 s). */}
      {(firstRun || live.config.general.firstRunDone !== true) && <FirstRun key={firstRun || "welcome"} start={firstRun || "welcome"} live={live} t={t} dark={dark} radius={R} onDone={() => setFirstRun(false)} />}

      {/* Content */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="h-[44px] shrink-0" data-tauri-drag-region />
        <div ref={scroller} className={`uis-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-[28px] ${narrow ? "px-[18px]" : "px-[28px]"}`}>
          {q && <SearchResults q={query.trim()} results={results} t={t} pageLabel={pageLabel} onPick={jump} />}
          <div hidden={Boolean(q)}>
          {place.pages.length > 1 && (
            <nav aria-label={`Pages of ${place.label}`} className="mb-[16px] flex flex-wrap gap-[2px] soft-10 p-[3px]" style={{ background: t.field, width: "fit-content" }} onKeyDown={(e) => arrowNav(e, "button", "both")}>
              {place.pages.map((id) => (
                <button key={id} type="button" data-page={id} aria-current={id === page ? "page" : undefined} onClick={() => go(id)} className={`h-[26px] soft-8 px-[12px] text-[12.5px] font-medium outline-none transition-[background,opacity] duration-150 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] ${id === page ? "" : "opacity-80 hover:opacity-100"}`} style={id === page ? { background: dark ? "rgba(255,255,255,.2)" : "#fff", boxShadow: "var(--lift-1)" } : undefined}>
                  {TAB[id] ?? pageOf(id).label}
                </button>
              ))}
            </nav>
          )}
          {(page === "home" || page === "general") && <UpdateBanner st={update.st} now={update.now} t={t} />}
          {page === "home" && <PowerCard safety={safety} t={t} />}
          <div className={page === "home" ? "mt-[22px]" : ""}>
            {page === "home" && <HomePage live={live} t={t} go={go} onSetup={() => setFirstRun("welcome")} />}
            {page === "features" && <FeaturesPage live={live} t={t} go={go} />}
            {page === "general" && <GeneralPage live={live} t={t} dark={dark} />}
            {page === "packs" && <PacksPage live={live} t={t} />}
            {page === "dock" && <DockPage s={live.settings} t={t} dark={dark} modules={live.config.modules} />}
            {page === "topbar" && <TopBarPage s={live.settings} t={t} dark={dark} />}
            {page === "notch" && <NotchPage live={live} t={t} dark={dark} />}
            {page === "topright" && <TopRightPage s={live.settings} t={t} dark={dark} />}
            {page === "appearance" && <AppearancePage s={live.settings} t={t} />}
            {page === "corners" && <CornersPage live={live} t={t} />}
            {page === "side" && <SidePage live={live} t={t} />}
            {page === "wings" && <WingsPage live={live} t={t} dark={dark} />}
            {page === "grid" && <GridPage live={live} t={t} />}
            {page === "wallpaper" && <WallpaperPage live={live} t={t} dark={dark} />}
            {page === "motion" && <MotionPage s={live.settings} t={t} />}
            {page === "about" && <AboutPage t={t} still={live.settings.animations.reduceMotion} />}
            <PageReset key={page} page={page} live={live} t={t} />
          </div>
          </div>
        </div>
      </main>
    </div>
    </div>
  );
}

/** Elements that stick out sideways past `root`, or past the nearest box that
 *  clips them (a card cutting off its content counts as a fault too). Only
 *  boxes marked `data-clip` (decorative previews) may cut their content. */
function sideways(root: HTMLElement): string[] {
  const out: string[] = [];
  if (root.scrollWidth > root.clientWidth + 1) out.push(`${root.tagName.toLowerCase()} scrolls ${root.scrollWidth}>${root.clientWidth}`);
  const walk = (el: Element, clip: DOMRect) => {
    for (const c of Array.from(el.children)) {
      const r = c.getBoundingClientRect();
      if (r.width > 0 && (r.right > clip.right + 1 || r.left < clip.left - 1)) {
        const name = (c.getAttribute("aria-label") ?? c.textContent ?? "").trim().slice(0, 30);
        out.push(`${c.tagName.toLowerCase()}.${(c.getAttribute("class") ?? "").split(" ")[0]} "${name}" ${Math.round(r.left)}..${Math.round(r.right)} of ${Math.round(clip.left)}..${Math.round(clip.right)}`);
        continue;
      }
      if (c.hasAttribute("data-clip")) continue;
      const ox = getComputedStyle(c).overflowX;
      walk(c, ox === "visible" ? clip : r);
    }
  };
  walk(root, root.getBoundingClientRect());
  return out;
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

function SearchGlyph({ color }: { color: string }) {
  return (
    <span className="shrink-0" style={{ color }}>
      <Icon name="search" size={15} />
    </span>
  );
}

function TrafficLights({ gap = 8 }: { gap?: number }) {
  const w = getCurrentWindow();
  const [hover, setHover] = useState(false);
  const btn = (color: string, label: string, onClick: () => void, glyph: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-[12px] w-[12px] items-center justify-center rounded-full outline-none"
      style={{ background: color, boxShadow: "inset 0 0 0 var(--hair) rgba(0,0,0,.25)" }}
    >
      <svg width="8" height="8" viewBox="0 0 8 8" stroke="rgba(0,0,0,.55)" strokeWidth="1.2" strokeLinecap="round" style={{ opacity: hover ? 1 : 0 }}>
        {glyph}
      </svg>
    </button>
  );
  return (
    <div className="flex" style={{ gap }} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      {btn("#FF5F57", "Close", () => w.close(), <path d="M2 2l4 4M6 2L2 6" />)}
      {btn("#FEBC2E", "Minimize", () => w.minimize(), <path d="M1.5 4h5" />)}
      {btn("#28C840", "Zoom", () => w.toggleMaximize(), <path d="M2 4h4M4 2v4" />)}
    </div>
  );
}

/** The big switch. Off restores Windows exactly as it was; On brings the UI back. */
function PowerCard({ safety, t, compact, mini }: { safety: SafetyState | null; t: Theme; compact?: boolean; mini?: boolean }) {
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
  if (mini)
    return (
      <div className="mt-[8px] flex shrink-0 justify-center">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`${APP_NAME} on or off`}
          title={`${APP_NAME} is ${on ? "On" : "Off"}`}
          disabled={!safety || busy}
          onClick={flip}
          className="relative h-[22px] w-[38px] shrink-0 rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] disabled:opacity-60"
          style={{ background: on ? "var(--uis-ok, #30D158)" : t.switchOff }}
        >
          <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white transition-[left] duration-200" style={{ left: on ? 18 : 2, boxShadow: "var(--lift-1)" }} />
        </button>
      </div>
    );
  if (compact)
    return (
      <div className="mt-[8px] flex h-[40px] shrink-0 items-center gap-[9px] soft-10 px-[8px]" style={{ background: t.card }}>
        <img src={logoAt(26)} width={26} height={26} alt="" draggable={false} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[12.5px] font-semibold">
            {APP_NAME}
          </div>
          <div className="text-[11.5px]" style={{ color: t.secondary }}>
            {safety ? (on ? "On" : "Off") : "…"}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`${APP_NAME} on or off`}
          disabled={!safety || busy}
          onClick={flip}
          className="relative h-[22px] w-[38px] shrink-0 rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] disabled:opacity-60"
          style={{ background: on ? "var(--uis-ok, #30D158)" : t.switchOff }}
        >
          <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white transition-[left] duration-200" style={{ left: on ? 18 : 2, boxShadow: "var(--lift-1)" }} />
        </button>
      </div>
    );
  return (
    <section className="flex items-center gap-[16px] soft-13 px-[18px] py-[16px]" style={{ background: t.card }}>
      <img src={logoAt(52)} width={52} height={52} alt="" draggable={false} />
      <div className="min-w-0 flex-1">
        <div className="text-[17px] font-bold">{APP_NAME} is {safety ? (on ? "On" : "Off") : "…"}</div>
        <div className="mt-[2px] text-[12.5px] leading-[1.4]" style={{ color: t.secondary }}>
          {on
            ? "Turn it off to get your normal Windows back exactly as it was. Your settings are kept."
            : safety?.offReason === "crashed"
              ? `${APP_NAME} stopped unexpectedly twice in a few minutes, so it gave Windows back and turned itself off. Turn it on when you are ready.`
              : safety?.offReason === "hung"
                ? `${APP_NAME} stopped responding, so it gave Windows back and turned itself off. Turn it on when you are ready.`
                : safety?.offReason === "starts"
                ? `The last two starts did not end well, so this time ${APP_NAME} stayed off. Turn it on when you are ready.`
                : "Windows looks exactly as it did before. Turn it on to bring back your last look and settings."}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`${APP_NAME} on or off`}
        disabled={!safety || busy}
        onClick={flip}
        className="relative h-[36px] w-[64px] shrink-0 rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] focus-visible:ring-offset-2 disabled:opacity-60"
        style={{ background: on ? "var(--uis-ok, #30D158)" : t.switchOff }}
      >
        <span
          className="absolute top-[3px] h-[30px] w-[30px] rounded-full bg-white transition-[left] duration-200"
          style={{ left: on ? 31 : 3, boxShadow: "var(--lift-1)" }}
        />
      </button>
    </section>
  );
}

// ------------------------------------------------------------------ pages

/** Home: presets and every module as a card (docs/FEATURES.md). Each switch
 *  takes effect at once; Undo puts the modules back as they were. */
/** A name and a picture of someone's own, kept on this PC (me.rs). */
function Profile({ t }: { t: Theme }) {
  const [me, setMe] = useState<Me | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => void ipc.me().then((m) => (setMe(m), setName(m.name))).catch(() => setMe({ name: "", picture: "" })), []);
  const save = (patch: Partial<Me>) =>
    ipc.setMe({ ...(me ?? { name: "", picture: "" }), name, ...patch }).then((m) => (setMe(m), setName(m.name), setErr("")), (e) => setErr(String(e)));
  if (!me) return <Card t={t}><div className="h-[104px]" /></Card>;
  const letter = [...me.name.trim()][0]?.toUpperCase();
  return (
    <Card t={t}>
      <div className="flex flex-wrap items-center gap-[16px] px-[16px] py-[16px]">
        <button
          type="button"
          aria-label={me.picture ? "Change the picture" : "Choose a picture"}
          onClick={() => file.current?.click()}
          className="relative size-[72px] shrink-0 overflow-hidden rounded-full outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] focus-visible:ring-offset-2"
          style={{ background: "linear-gradient(145deg, var(--uis-accent), color-mix(in srgb, var(--uis-accent) 55%, #7a3cff))", boxShadow: `0 0 0 var(--line) ${t.divider}` }}
        >
          {me.picture ? <img src={me.picture} alt="" draggable={false} className="size-full object-cover" /> : <span className="flex size-full items-center justify-center text-[30px] font-semibold text-white">{letter ?? <Icon name="people" size={32} fill />}</span>}
        </button>
        <input ref={file} type="file" accept="image/*" tabIndex={-1} aria-hidden className="hidden" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void smallPicture(f).then((picture) => save({ picture }), () => setErr("That file could not be read as a picture."));
        }} />
        <div className="min-w-[180px] flex-1">
          <input
            value={name}
            maxLength={40}
            placeholder="Your name"
            aria-label="Your name"
            spellCheck={false}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name !== me.name && void save({})}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="h-[34px] w-full max-w-[280px] soft-10 bg-transparent px-[10px] text-[17px] font-semibold outline-none transition-colors hover:bg-[var(--field)] focus:bg-[var(--field)] focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
            style={{ ["--field" as string]: t.field, marginLeft: -10 }}
          />
          <p className="mt-[2px] text-[11.5px] leading-[1.4]" style={{ color: t.secondary }} role={err ? "alert" : undefined}>
            {err || "Only on this PC: never uploaded, and not part of an exported profile."}
          </p>
        </div>
        {me.picture && <Button t={t} onClick={() => void save({ picture: "" })}>Remove picture</Button>}
      </div>
    </Card>
  );
}

/** The middle of a picture as a small square JPEG: nothing else of the file. */
async function smallPicture(f: File, side = 192): Promise<string> {
  const img = await createImageBitmap(f);
  const cut = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = side;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, side, side);
  x.imageSmoothingQuality = "high";
  x.drawImage(img, (img.width - cut) / 2, (img.height - cut) / 2, cut, cut, 0, 0, side, side);
  img.close();
  return c.toDataURL("image/jpeg", 0.88);
}

function HomePage({ live, t, go, onSetup }: { live: Live; t: Theme; go: (p: Page) => void; onSetup: () => void }) {
  const [version, setVersion] = useState("");
  useEffect(() => void getVersion().then(setVersion), []);
  const on = MODULES.filter((x) => x.built && isActive(live.config.modules, x.id)).map((x) => x.name);
  return (
    <>
      <Waiting live={live} t={t} />
      <Profile t={t} />
      <SectionTitle t={t}>About {APP_NAME}</SectionTitle>
      <Card t={t}>
        <div className="flex items-center gap-[16px] px-[16px] py-[14px]">
          <img src={logoAt(56)} width={56} height={56} alt="" draggable={false} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold">Made by {MAKER}</div>
            <p className="mt-[2px] text-[12.5px] leading-[1.45]" style={{ color: t.secondary }}>
              A dock, a top bar and a notch for Windows, each as you like it. Turned off, Windows is as it was. Version {version}.
            </p>
          </div>
          <LinkButton t={t} onClick={() => go("about")}>More</LinkButton>
        </div>
      </Card>
      <Batteries live={live} t={t} />
      <SectionTitle t={t}>Useful</SectionTitle>
      <Card t={t}>
        <Row label="Choose features" hint={on.length ? `On now: ${on.slice(0, 4).join(", ")}${on.length > 4 ? ` and ${on.length - 4} more` : ""}.` : "Nothing is on yet."} t={t}>
          <Button t={t} onClick={onSetup}>Run setup again</Button>
          <LinkButton t={t} onClick={() => go("features")}>Open Modules</LinkButton>
        </Row>
        <Row label="If anything looks wrong" hint={`Turns ${APP_NAME} off and brings Windows back, from anywhere.`} t={t}>
          <Keys of="Ctrl Alt Shift R" t={t} />
        </Row>
      </Card>
    </>
  );
}

/** This PC's battery and those of connected devices. Without any: nothing. */
function Batteries({ live, t }: { live: Live; t: Theme }) {
  const cells = useCells(usePower(), live.settings.wireless.on);
  if (!cells.length) return null;
  const title = "Batteries";
  return (
    <div data-batteries>
      <SectionTitle t={t}>{title}</SectionTitle>
      <Card t={t}>
        <div className="flex flex-wrap gap-x-[26px] gap-y-[14px] px-[16px] py-[14px]">
          {cells.map((c) => (
            <span key={c.id} className="flex items-center gap-[11px]" style={{ opacity: c.gone ? 0 : 1, transition: "opacity 240ms ease" }}>
              <Ring cell={c} size={44} reduce={live.settings.animations.reduceMotion} />
              <span className="leading-[1.3]">
                <span className="block max-w-[170px] truncate font-medium">{c.name}</span>
                <span className="block text-[12.5px]" style={{ color: t.secondary }}>{c.percent === null ? "Connected" : `${c.percent} %`}{c.charging ? ", charging" : ""}</span>
              </span>
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}

/** What has been waiting for a yes since this start (starts.rs). */
function Waiting({ live, t }: { live: Live; t: Theme }) {
  const h = live.config.held;
  if (!h || (!h.bar && !h.taskbar)) return null;
  // Not a setting to be searched for: there only while something waits.
  const title = "Still waiting since the start";
  const what = heldText(h);
  return (
    <Card t={t}>
      <Row label={title} hint={`${what[0].toUpperCase()}${what.slice(1)}. ${h.bar && h.taskbar ? "They change" : "It changes"} where your windows fit, so ${h.bar && h.taskbar ? "they come" : "it comes"} back only when you say so.`} t={t}>
        <Button t={t} onClick={() => void ipc.bringBack()}>Bring back</Button>
      </Row>
    </Card>
  );
}

/** Sets every module at once. */
function Presets({ live, t, dark }: { live: Live; t: Theme; dark: boolean }) {
  const m = live.config.modules;
  const [undo, setUndo] = useState<Modules | null>(null);
  const preset = matchPreset(m);
  return (
    <>
      <SectionTitle t={t}>Presets</SectionTitle>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-[10px]" role="radiogroup" aria-label="Presets" onKeyDown={(e) => arrowNav(e, '[role="radio"]', "both")}>
        {PRESETS.map((p) => {
          const sel = preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={sel}
              onClick={() => {
                if (sel) return;
                setUndo(structuredClone(m ?? {}));
                void ipc.setConfig({ modules: presetModules(p.id) });
              }}
              className="flex min-w-0 flex-col items-start soft-13 p-[10px] text-left outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
              style={{ background: t.card, boxShadow: sel ? "0 0 0 2px var(--uis-accent)" : `inset 0 var(--line) 0 ${t.edge}, 0 0 0 var(--line) ${t.divider}` }}
            >
              <PresetThumb id={p.id} dark={dark} />
              <span className="mt-[8px] text-[12.5px] font-semibold">{p.name}</span>
              <span className="mt-[3px] text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>
                {p.summary}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mb-[14px] mt-[8px] flex min-h-[28px] flex-wrap items-center gap-[10px] px-[4px] text-[11.5px]" style={{ color: t.secondary }}>
        <span className="min-w-0 flex-1">
          {preset === "custom" ? "Custom: your own combination." : `Using ${PRESETS.find((p) => p.id === preset)?.name}.`} Windows taskbar: {hidesTaskbar(m) ? "replaced by the Dock" : "kept, untouched"}.
        </span>
        {undo && (
          <Button t={t} onClick={() => { void ipc.setConfig({ modules: undo }); setUndo(null); }}>
            Undo
          </Button>
        )}
      </div>
    </>
  );
}

function FeaturesPage({ live, t, go }: { live: Live; t: Theme; go: (p: Page) => void }) {
  const m = live.config.modules;
  return (
    <>
      <Header title="Modules" t={t}>
        Every feature has a switch of its own: turn each on or off, in any combination. {STORE ? "The Windows taskbar is never touched." : "Only the Dock, with its own option, ever hides the Windows taskbar."}
      </Header>
      {CATEGORIES.map((cat) => {
        const mods = MODULES.filter((x) => x.category === cat);
        if (!mods.length) return null;
        return (
          <section key={cat} aria-label={cat}>
            <SectionTitle t={t}>{cat}</SectionTitle>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-[10px]">
              {mods.map((x) => (
                <ModuleCard key={x.id} info={x} modules={m} settings={live.settings} t={t} onToggle={(v) => void ipc.setConfig({ modules: { [x.id]: { enabled: v } } })} onCustomize={PAGES.some((p) => p.id === x.page) ? () => go(x.page as Page) : undefined} />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** Search results across every page: rows, sections and module cards. */
function SearchResults({ q, results, t, pageLabel, onPick }: { q: string; results: Hit[]; t: Theme; pageLabel: (id: string) => string; onPick: (h: Hit) => void }) {
  return (
    <section
      aria-label="Search results"
      className="uis-in pt-[6px]"
      onKeyDown={(e) => {
        const first = e.currentTarget.querySelector("button");
        if (e.key === "ArrowUp" && document.activeElement === first) {
          e.preventDefault();
          document.querySelector<HTMLInputElement>('input[aria-label="Search settings"]')?.focus();
          return;
        }
        arrowNav(e, "button");
      }}
    >
      <h1 className="text-[21px] font-bold">Results for “{q}”</h1>
      {results.length === 0 ? (
        <p className="mt-[8px] text-[12.5px]" style={{ color: t.secondary }}>
          Nothing matches. Try another word, like dock, clock, taskbar or contrast.
        </p>
      ) : (
        <div className="mt-[12px] flex flex-col overflow-hidden soft-13" style={{ background: t.card, boxShadow: `inset 0 var(--line) 0 ${t.edge}, inset 0 0 0 var(--line) ${t.divider}` }}>
          {results.map((h, i) => (
            <button
              key={`${h.page}-${h.label}-${i}`}
              type="button"
              onClick={() => onPick(h)}
              className="flex min-w-0 items-center gap-[10px] px-[14px] py-[9px] text-left outline-none focus-visible:bg-[var(--uis-accent-fill)] focus-visible:text-white"
              style={{ borderTop: i ? `1px solid ${t.divider}` : undefined }}
            >
              <PageTile id={h.page} color={PAGE_COLORS[h.page] ?? "#8E8E93"} size={22} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{h.label}</span>
                {h.hint && (
                  <span className="block truncate text-[11.5px] opacity-70">{h.hint}</span>
                )}
              </span>
              <span className="shrink-0 text-[11.5px] opacity-70">{h.kind === "module" ? "Module" : pageLabel(h.page)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** A preset's picture, as wide as its card. */
function PresetThumb({ id, dark }: { id: PresetId; dark: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(140);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(80, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="w-full">
      <ScreenPreview modules={presetModules(id)} width={w} dark={dark} />
    </div>
  );
}

type Step = "welcome" | "choose" | "custom" | "review";

/** First run: welcome, then a preset or modules one by one with a live
 *  preview, then a summary. Nothing changes Windows until "Turn on"; then
 *  "Keep these changes?" gives 15 s, and no answer puts everything back. */
function FirstRun({ start, live, t, dark, radius, onDone }: { start: Step; live: Live; t: Theme; dark: boolean; radius: number; onDone: () => void }) {
  const [step, setStep] = useState<Step>(start);
  const [chosen, setChosen] = useState<Modules>(() => (matchPreset(live.config.modules) === "custom" ? structuredClone(live.config.modules ?? presetModules("full-mac")) : presetModules(matchPreset(live.config.modules) as PresetId)));
  const [busy, setBusy] = useState(false);
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => void primary.current?.focus(), [step]);
  const finish = async (turnOn: boolean) => {
    setBusy(true);
    try {
      // Every module set exactly (a preset or the list), then On.
      await ipc.setConfig({ modules: chosen, general: { firstRunDone: true } });
      if (turnOn) await ipc.setEnabled(true);
    } finally {
      setBusy(false);
      onDone();
    }
  };
  const skip = async () => {
    await ipc.setConfig({ general: { firstRunDone: true } });
    onDone();
  };
  const preset = matchPreset(chosen);
  const turningOn = MODULES.filter((x) => isOn(chosen, x.id));
  const toggle = (id: ModuleId, v: boolean) => setChosen((m) => ({ ...m, [id]: { ...(m[id] ?? {}), enabled: v } }));
  const btn = "h-[32px] soft-10 px-[16px] text-[13.5px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] focus-visible:ring-offset-1 disabled:opacity-50";
  const accentBtn = { background: "var(--uis-accent-fill)", color: "#fff", boxShadow: "inset 0 var(--line) 0 rgba(255,255,255,.3), var(--lift-2)" };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Set up ${APP_NAME}`}
      className="absolute inset-0 z-40 flex flex-col overflow-hidden"
      style={{ ...soft(radius), background: dark ? "linear-gradient(180deg, #232329, #1A1A1F)" : "linear-gradient(180deg, #FBFBFD, #F1F1F5)", color: t.text }}
      onKeyDown={(e) => e.key === "Escape" && step !== "welcome" && setStep(step === "review" ? "choose" : "welcome")}
    >
      <div className="flex h-[40px] shrink-0 items-center px-[14px]" data-tauri-drag-region>
        <TrafficLights />
      </div>
      <div key={step} className="uis-in uis-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-[clamp(16px,5vw,44px)] pb-[24px]">
        {step === "welcome" && (
          <div className="m-auto flex max-w-[460px] flex-col items-center text-center">
            <img src={logoAt(112)} width={112} height={112} alt="" draggable={false} />
            <div className="mt-[8px] text-[38px] font-bold leading-none tracking-[-0.03em]">{APP_NAME}</div>
            <p className="mt-[16px] text-[13.5px] leading-[1.5]" style={{ color: t.secondary }}>
              The parts of a Mac desktop you like, on Windows. Every part is its own module: take all of them, a few, or one. Nothing changes until you confirm, and one switch puts Windows back exactly as it was.
            </p>
            <div className="mt-[22px] flex flex-wrap justify-center gap-[10px]">
              <button ref={primary} type="button" className={btn} style={accentBtn} onClick={() => setStep("choose")}>
                Get started
              </button>
              <button type="button" className={btn} style={{ background: t.button }} onClick={skip}>
                Skip setup
              </button>
            </div>
          </div>
        )}
        {step === "choose" && (
          <>
            <h1 className="text-[21px] font-bold">Choose a start</h1>
            <p className="mt-[4px] text-[12.5px]" style={{ color: t.secondary }}>
              A preset sets every module at once. You can change any of them later under Modules.
            </p>
            <div className="mt-[14px] grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-[12px]" onKeyDown={(e) => arrowNav(e, "button", "both")}>
              {PRESETS.map((p, i) => (
                <button
                  key={p.id}
                  ref={i === 0 ? primary : undefined}
                  type="button"
                  onClick={() => {
                    setChosen(presetModules(p.id));
                    setStep("review");
                  }}
                  className="flex min-w-0 flex-col items-start soft-13 p-[10px] text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
                  style={{ background: t.card, boxShadow: preset === p.id ? "0 0 0 2px var(--uis-accent)" : `inset 0 var(--line) 0 ${t.edge}, 0 0 0 var(--line) ${t.divider}` }}
                >
                  <PresetThumb id={p.id} dark={dark} />
                  <span className="mt-[8px] text-[13.5px] font-semibold">{p.name}</span>
                  <span className="mt-[2px] text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>
                    {p.summary}
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setStep("custom")}
                className="flex min-h-[120px] min-w-0 flex-col items-center justify-center soft-13 p-[10px] text-center outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
                style={{ background: t.field, boxShadow: `inset 0 0 0 var(--line) ${t.divider}` }}
              >
                <PageTile id="home" color="#8E8E93" size={32} />
                <span className="mt-[8px] text-[13.5px] font-semibold">Choose modules one by one</span>
              </button>
            </div>
            <div className="mt-[16px] flex">
              <button type="button" className={btn} style={{ background: t.button }} onClick={() => setStep("welcome")}>
                Back
              </button>
            </div>
          </>
        )}
        {step === "custom" && (
          <>
            <h1 className="text-[21px] font-bold">Your modules</h1>
            <div className="sticky top-0 z-10 mt-[10px] flex flex-wrap items-center gap-[14px] py-[8px]" style={{ background: dark ? "#1E1E23" : "#F5F5F8" }}>
              <ScreenPreview modules={chosen} width={190} dark={dark} />
              <div className="min-w-[160px] flex-1 text-[12.5px] leading-[1.45]" style={{ color: t.secondary }}>
                The picture follows your choices. Windows taskbar: <b style={{ color: t.text }}>{hidesTaskbar(chosen) ? "replaced by the Dock" : "kept"}</b>.
              </div>
            </div>
            <Card t={t}>
              {MODULES.filter((x) => x.built).map((x) => (
                <Row key={x.id} label={x.name} hint={x.needs ? `${x.summary} Shows inside ${x.needs.map((n) => MODULES.find((m) => m.id === n)?.name).join(" and ")}.` : x.summary} t={t}>
                  <Toggle value={isOn(chosen, x.id)} onChange={(v) => toggle(x.id, v)} label={x.name} />
                </Row>
              ))}
              {!STORE && (
              <Row label="Replace the Windows taskbar with the Dock" hint="Only with the Dock on. Off: the dock sits above your taskbar." t={t} disabled={!isOn(chosen, "dock")}>
                <Toggle value={hidesTaskbar(chosen)} onChange={(v) => setChosen((m) => ({ ...m, dock: { enabled: isOn(m, "dock"), replaceTaskbar: v } }))} label="Replace the Windows taskbar" />
              </Row>
              )}
            </Card>
            <div className="mt-[16px] flex flex-wrap gap-[10px]">
              <button type="button" className={btn} style={{ background: t.button }} onClick={() => setStep("choose")}>
                Back
              </button>
              <span className="flex-1" />
              <button ref={primary} type="button" className={btn} style={accentBtn} onClick={() => setStep("review")}>
                Continue
              </button>
            </div>
          </>
        )}
        {step === "review" && (
          <div className="m-auto flex w-full max-w-[520px] flex-col items-center text-center">
            <h1 className="text-[21px] font-bold">{preset === "custom" ? "Your own combination" : PRESETS.find((p) => p.id === preset)?.name}</h1>
            <div className="mt-[14px]">
              <ScreenPreview modules={chosen} width={260} dark={dark} />
            </div>
            <p className="mt-[14px] text-[12.5px] leading-[1.5]" style={{ color: t.secondary }}>
              {turningOn.length ? <>Turning on: {turningOn.map((x) => x.name).join(", ")}.</> : `No modules: ${APP_NAME} stays out of the way.`}
              <br />
              Windows taskbar: <b style={{ color: t.text }}>{hidesTaskbar(chosen) ? `replaced by the Dock while ${APP_NAME} is on` : "kept, untouched"}</b>.
            </p>
            <p className="mt-[10px] soft-10 px-[12px] py-[8px] text-[12.5px] leading-[1.45]" style={{ background: t.field, color: t.secondary }}>
              Nothing has changed yet. After Turn on you have 15 seconds to keep the changes; with no answer, Windows goes back exactly as it was. Ctrl+Alt+Shift+R also turns {APP_NAME} off at any time.
            </p>
            <div className="mt-[18px] flex flex-wrap justify-center gap-[10px]">
              <button type="button" className={btn} style={{ background: t.button }} onClick={() => setStep("choose")} disabled={busy}>
                Back
              </button>
              <button type="button" className={btn} style={{ background: t.button }} onClick={() => finish(false)} disabled={busy}>
                Not now
              </button>
              <button ref={primary} type="button" className={btn} style={accentBtn} onClick={() => finish(true)} disabled={busy}>
                Turn on
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


function ModuleCard({ info, modules, settings, t, onToggle, onCustomize }: { info: ModuleInfo; modules: Modules | undefined; settings: S; t: Theme; onToggle: (v: boolean) => void; onCustomize?: () => void }) {
  const on = isOn(modules, info.id);
  const style = STYLES[info.id];
  const waiting = on && !isActive(modules, info.id);
  const needs = (info.needs ?? []).map((n) => MODULES.find((x) => x.id === n)?.name).join(" and ");
  const icon = info.id === "launcher" ? "launcher" : info.page ?? "features";
  return (
    <div
      data-row={info.name}
      className="flex min-w-0 flex-col gap-[6px] soft-13 p-[12px]"
      style={{ background: `linear-gradient(180deg, ${t.cardTop} 0%, ${t.card} 36px)`, boxShadow: `inset 0 var(--line) 0 ${t.edge}, inset 0 0 0 var(--line) ${t.divider}`, opacity: info.built ? 1 : 0.6 }}
    >
      <div className="flex min-w-0 items-center gap-[10px]">
        <PageTile id={info.id} color={info.id === "launcher" ? "#5E5CE6" : PAGE_COLORS[icon] ?? "#8E8E93"} size={28} />
        <div className="min-w-0 flex-1 truncate font-semibold">{info.name}</div>
        {info.built ? <Toggle value={on} onChange={onToggle} label={`${info.name} module`} /> : <span className="shrink-0 text-[11.5px]" style={{ color: t.secondary }}>Later</span>}
      </div>
      <div className="text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>
        {info.summary}
      </div>
      <div className="mt-auto flex min-w-0 flex-wrap items-center gap-[6px] pt-[2px] text-[11.5px]" style={{ color: t.secondary }}>
        {info.taskbar === "option" && <span className="rounded-full px-[7px] py-[1px]" style={{ background: t.field }}>Taskbar: only if you choose</span>}
        {needs && <span className="rounded-full px-[7px] py-[1px]" style={{ background: t.field, color: waiting ? "var(--uis-accent)" : undefined }}>{waiting ? `Turn on ${needs} to see it` : `Inside ${needs}`}</span>}
        <span className="flex-1" />
        {style && info.built && (
          <select
            value={style.current(settings)}
            aria-label={`${info.name}: ${style.label}`}
            title={style.label}
            onChange={(e) => {
              const o = style.options.find((x) => x.id === e.target.value);
              if (o) void ipc.setConfig({ overrides: o.patch });
            }}
            className="h-[26px] min-w-0 max-w-[150px] truncate soft-8 px-[6px] text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
            style={{ background: t.button, color: t.text, boxShadow: `inset 0 var(--line) 0 ${t.edge}` }}
          >
            {style.options.map((o) => (
              <option key={o.id} value={o.id} style={{ color: "#111", background: "#fff" }}>
                {o.name}
              </option>
            ))}
          </select>
        )}
        {onCustomize && info.built && (
          <LinkButton t={t} onClick={onCustomize}>
            Customize
          </LinkButton>
        )}
      </div>
    </div>
  );
}

/** Export and import of profiles: the modules, the UI pack and your changes;
 *  never your wallpaper, pinned apps or per-app sizes. */
function Profiles({ t }: { t: Theme }) {
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [undo, setUndo] = useState<Config | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      setNote({ text: String(e), bad: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <SectionTitle t={t}>Profiles</SectionTitle>
      <Card t={t}>
        <Row label="Export a profile" hint="Saves your modules, UI pack and changes to a file. Never your wallpaper, pinned apps or anything else about this PC." t={t}>
          <LinkButton
            t={t}
            onClick={() =>
              run(async () => {
                const name = await ipc.profileExport();
                if (name) setNote({ text: `Saved as ${name}.` });
              })
            }
          >
            Export…
          </LinkButton>
        </Row>
        <Row label="Import a profile" hint={`Your wallpaper and pinned apps stay.${STORE ? "" : " If it makes the Dock replace the taskbar, you are asked to keep the change for 15 s."}`} t={t}>
          <LinkButton
            t={t}
            onClick={() =>
              run(async () => {
                const before = await ipc.profileImport();
                if (before) {
                  setUndo(before);
                  setNote({ text: "Profile imported." });
                }
              })
            }
          >
            Import…
          </LinkButton>
        </Row>
        {(note || undo) && (
          <div className="mx-[16px] flex flex-wrap items-center gap-[10px] py-[8px] text-[12.5px]" role="status" aria-live="polite">
            <span className="min-w-0 flex-1" style={{ color: note?.bad ? "#FF453A" : t.secondary }}>
              {note?.text}
            </span>
            {undo && (
              <LinkButton
                t={t}
                onClick={() =>
                  run(async () => {
                    await ipc.profileUndo(undo);
                    setUndo(null);
                    setNote({ text: "Back to your settings from before the import." });
                  })
                }
              >
                Undo import
              </LinkButton>
            )}
          </div>
        )}
      </Card>
      {busy && <span className="sr-only">Working…</span>}
    </>
  );
}

/** Updates: a check of GitHub releases only. Nothing is downloaded or
 *  installed; a newer version shows a link to its release page. */
/** What is known about a newer version, and how far its download is. */
function useUpdate(): { st: UpdateState | null; now: UpdateProgress | null; setSt: (s: UpdateState) => void } {
  const [st, setSt] = useState<UpdateState | null>(null);
  const [now, setNow] = useState<UpdateProgress | null>(null);
  useEffect(() => {
    if (STORE) return;
    void ipc.updateState().then(setSt).catch(() => {});
    void ipc.updateProgress().then(setNow).catch(() => {});
    const off = [on<UpdateState>("update-state", setSt), on<UpdateProgress>("update-progress", setNow)];
    return () => off.forEach((o) => void o.then((f) => f()));
  }, []);
  return { st, now, setSt };
}

/** "New version available. Download?", its progress, "Restart to finish".
 *  Nothing is downloaded or installed until a button here is pressed. */
function UpdateBanner({ st, now, t }: { st: UpdateState | null; now: UpdateProgress | null; t: Theme }) {
  const [err, setErr] = useState("");
  if (STORE || !st?.newer) return null;
  const stage = now?.version === st.latest || now?.stage === "failed" ? now?.stage : "";
  const share = now?.size ? now.done / now.size : 0;
  const run = (f: Promise<unknown>) => (setErr(""), void f.catch((e) => setErr(String(e))));
  const text =
    stage === "downloading" ? `Downloading ${st.latest}${now?.size ? `, ${Math.round(share * 100)} %` : ""}`
    : stage === "checking" ? "Checking the signature and the files"
    : stage === "ready" ? `Version ${st.latest} is ready. Restart to finish.`
    : `New version ${st.latest} available. Download?`;
  const why = err || (stage === "failed" ? now?.error : stage === "ready" ? "Windows comes back for a moment, then the new version opens. Your settings stay." : stage ? "This version keeps working." : st.canDownload ? "Signed by this app's maker and checked before anything changes." : "This copy opens the release page; it does not install anything itself.");
  return (
    <section role="status" aria-live="polite" aria-label="Update" className="mb-[14px] overflow-hidden soft-13" style={{ background: t.card, boxShadow: "inset 0 0 0 var(--line) var(--uis-accent)" }}>
      <div className="flex flex-wrap items-center gap-[12px] px-[16px] py-[12px]">
        <PageTile id="about" color="#0A84FF" size={30} />
        <div className="min-w-[200px] flex-1">
          <div className="font-semibold tabular-nums">{text}</div>
          <div className="mt-[1px] text-[12.5px] leading-[1.4]" style={{ color: t.secondary }}>{why}</div>
        </div>
        {stage === "downloading" || stage === "checking" ? (
          <Button t={t} disabled={stage === "checking"} onClick={() => run(ipc.updateStop())}>Stop</Button>
        ) : stage === "ready" ? (
          <AccentButton onClick={() => run(ipc.updateFinish())}>Restart to finish</AccentButton>
        ) : (
          <>
            {st.url && <LinkButton t={t} onClick={() => run(ipc.updateOpenRelease())}>What is new</LinkButton>}
            {st.canDownload && <AccentButton onClick={() => run(ipc.updateDownload())}>{stage === "failed" ? "Try again" : "Download"}</AccentButton>}
          </>
        )}
      </div>
      {(stage === "downloading" || stage === "checking") && (
        <div role="progressbar" aria-label="Download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} className="h-[3px]" style={{ background: t.field }}>
          <div className="h-full origin-left transition-transform duration-150 ease-linear" style={{ background: "var(--uis-accent)", transform: `scaleX(${share})` }} />
        </div>
      )}
    </section>
  );
}

function AccentButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="h-[28px] shrink-0 soft-8 px-[14px] text-[12.5px] font-semibold text-white outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] focus-visible:ring-offset-1" style={{ background: "var(--uis-accent-fill)", boxShadow: "inset 0 var(--line) 0 rgba(255,255,255,.3)" }}>
      {children}
    </button>
  );
}

function Updates({ enabled, onToggle, t }: { enabled: boolean; onToggle: (v: boolean) => void; t: Theme }) {
  const { st, setSt } = useUpdate();
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      const got = await ipc.updateCheck();
      setSt(got);
      ipc.orbNote(!got.error);
    } finally {
      setBusy(false);
    }
  };
  const result = busy ? "Checking…" : !st?.checkedAt ? "" : st.error ? st.error : st.newer ? `Version ${st.latest} is available, see the top of this page.` : "You have the newest version.";
  return (
    <>
      <SectionTitle t={t}>Updates</SectionTitle>
      <Card t={t}>
        <Row label="Check for updates by itself" hint={`Once a day ${APP_NAME} asks GitHub for its newest release. Nothing about you or this PC is sent, and nothing is downloaded until you press Download.`} t={t}>
          <Toggle value={enabled} onChange={onToggle} />
        </Row>
        <Row label={`Version ${st?.current ?? ""}`} hint={result || "Checking now asks GitHub once, even when the switch is off."} t={t}>
          <LinkButton t={t} onClick={() => void check()}>
            Check for updates
          </LinkButton>
        </Row>
      </Card>
    </>
  );
}

const inMB = (b: number) => (b < 100_000 ? "under 0.1 MB" : b >= 1 << 30 ? `${(b / (1 << 30)).toFixed(1)} GB` : `${(b / (1 << 20)).toFixed(b < 10 << 20 ? 1 : 0)} MB`);

/** What the app takes, part by part. Asked only while this page is seen. */
function Storage({ live, t }: { live: Live; t: Theme }) {
  const [f, setF] = useState<Footprint | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    const look = () => document.visibilityState === "visible" && ipc.footprint().then((x) => gone || setF(x)).catch(() => {});
    void look();
    const timer = setInterval(look, 5000);
    return () => ((gone = true), clearInterval(timer));
  }, []);
  const m = live.config.modules;
  const page = (...ids: string[]) => ids.reduce((a, id) => a + (f?.pages[id] ?? 0), 0);
  const disk = (...ids: string[]) => ids.reduce((a, id) => a + (f?.disk[id] ?? 0), 0);
  const named = ["notch", "dock", "topbar", "popup", "launcher", "overview", "appgrid", "wings", "side", "saver", "wallpaper", "settings"];
  const more = f ? Object.keys(f.pages).filter((k) => !named.includes(k)).reduce((a, k) => a + f.pages[k], 0) : 0;
  const off = (id: ModuleId, memory: number) => (memory ? inMB(memory) : isActive(m, id) ? "in the shared part" : "off");
  // Name, memory, disk space, and what is behind it.
  const rows: [string, string, string, string][] = f
    ? [
        ["Notch", off("notch", page("notch")), inMB(disk("notch")), "Its page; your notes, reminders and links."],
        ["Dock", off("dock", page("dock")), inMB(disk("icons")), "Its page; pictures of app icons."],
        ["Top bar and its panels", off("topBar", page("topbar", "popup")), "none", "The bar, and the panels kept ready."],
        ["Search and window overview", page("launcher", "overview", "appgrid") ? inMB(page("launcher", "overview", "appgrid")) : "closed", "none", "Only while they are open."],
        ["Live wallpaper", off("wallpaper", page("wallpaper")), inMB(disk("videos")), "Copies of the videos you added."],
        ["Voice assistant", "none", "none", "Not part of the app yet."],
        ["These Settings", inMB(page("settings")), "none", "Gone when you close them."],
        ["Shared by all", inMB(f.shared + more), inMB(disk("app", "web", "webCache", "logs", "yours", "other")), "The program, graphics, Windows' web view and its cache, logs."],
      ]
    : [];
  const clear = async () => {
    setBusy(true);
    try {
      setNote(`${inMB(await ipc.clearCaches())} freed.`);
      setF(await ipc.footprint());
    } catch (e) {
      setNote(String(e));
    } finally {
      setBusy(false);
    }
  };
  const cell = "w-[104px] shrink-0 text-right tabular-nums";
  return (
    <>
      <SectionTitle t={t}>Memory and storage</SectionTitle>
      <Card t={t}>
        <div role="table" aria-label="Memory and storage" className="px-[16px] py-[6px] text-[12.5px]">
          <div role="row" className="flex items-center gap-[10px] py-[7px] text-[11.5px]" style={{ color: t.secondary }}>
            <span role="columnheader" className="min-w-0 flex-1">Part</span>
            <span role="columnheader" className={cell}>Memory, approx.</span>
            <span role="columnheader" className={cell}>Disk space</span>
          </div>
          {!f && <div className="py-[14px]" style={{ color: t.secondary }}>Measuring…</div>}
          {rows.map(([name, memory, space, what]) => (
            <div key={name} role="row" data-part={name} className="flex items-center gap-[10px] py-[7px]" style={{ borderTop: `1px solid ${t.divider}` }}>
              <span role="cell" className="min-w-0 flex-1">
                <span className="block font-medium">{name}</span>
                <span className="block text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>{what}</span>
              </span>
              <span role="cell" className={cell}>{memory}</span>
              <span role="cell" className={cell}>{space}</span>
            </div>
          ))}
          {f && (
            <div role="row" data-part="total" className="flex items-center gap-[10px] py-[9px] font-semibold" style={{ borderTop: `1px solid ${t.divider}` }}>
              <span role="cell" className="min-w-0 flex-1">Overall total <span className="font-normal" style={{ color: t.secondary }}>(exact)</span></span>
              <span role="cell" className={cell}>{inMB(f.memory)}</span>
              <span role="cell" className={cell}>{inMB(f.diskTotal)}</span>
            </div>
          )}
        </div>
        <Row label="Clear caches" hint="Copies the app can make again. Your settings, notes, clipboard and videos stay. Large caches are also emptied on their own." t={t}>
          {note && <span role="status" className="text-[12.5px]" style={{ color: t.secondary }}>{note}</span>}
          <Button t={t} disabled={busy || !f} onClick={() => void clear()}>{busy ? "Clearing…" : f ? `Clear ${inMB(disk("webCache", "icons"))}` : "Clear"}</Button>
        </Row>
      </Card>
    </>
  );
}

function GeneralPage({ live, t, dark }: { live: Live; t: Theme; dark: boolean }) {
  const g = live.config.general as Record<string, unknown>;
  const setGeneral = (k: string, v: unknown) => ipc.setConfig({ general: { [k]: v } });
  return (
    <>
      <Header title="General" t={t}>
        How {APP_NAME} starts and where it appears.
      </Header>
      <Card t={t}>
        <Row label="Start with Windows" t={t}>
          <Toggle value={g.startWithWindows === true} onChange={(v) => setGeneral("startWithWindows", v)} />
        </Row>
        <Row label="Bring everything back at the start" hint="Whatever was on comes back by itself. The Top Bar and the Dock in the taskbar's place ask first, unless this is on. After a crash they always ask." t={t} disabled={g.startWithWindows !== true}>
          <Toggle value={g.bringAllBack === true} onChange={(v) => setGeneral("bringAllBack", v)} />
        </Row>
        <Row label="Show on" t={t}>
          <Segmented
            t={t}
            value={(g.monitors as string) ?? "all"}
            options={[["all", "All displays"], ["primary", "Main display"]]}
            onChange={(v) => setGeneral("monitors", v)}
          />
        </Row>
        <Row label="Batteries of connected devices" hint="Rings for headphones, mice and the like in the notch, docks, top bar and on Home. Only looked at: nothing is searched, connected or changed. Many headphones tell Windows no charge; then only their name shows." t={t}>
          <Toggle value={live.settings.wireless.on} onChange={(v) => setOverride(["wireless", "on"], v)} />
        </Row>
        {!STORE && (
        <Row
          label="Replace the Windows taskbar with the Dock"
          hint={isOn(live.config.modules, "dock") ? `Only the Dock may hide the taskbar. It comes back whenever the Dock or ${APP_NAME} is off, or ${APP_NAME} closes.` : "The Dock is off, so the Windows taskbar is never touched."}
          t={t}
          disabled={!isOn(live.config.modules, "dock")}
        >
          <Toggle value={hidesTaskbar(live.config.modules)} onChange={(v) => ipc.setConfig({ modules: { dock: { replaceTaskbar: v } } })} />
        </Row>
        )}
      </Card>
      <Presets live={live} t={t} dark={dark} />
      {STORE ? (
        <>
          <SectionTitle t={t}>Updates</SectionTitle>
          <Card t={t}>
            <Row label="Kept up to date by the Microsoft Store" hint={`${APP_NAME} never downloads or installs anything itself.`} t={t}>
              <LinkButton t={t} onClick={() => void ipc.updateOpenRelease()}>
                Open the Store
              </LinkButton>
            </Row>
          </Card>
        </>
      ) : (
        <>
          <Updates enabled={g.checkUpdates === true} onToggle={(v) => setGeneral("checkUpdates", v)} t={t} />
        </>
      )}
      <Storage live={live} t={t} />
      <Card t={t}>
        <Row label="Emergency restore" hint={`Works from anywhere, even if ${APP_NAME} stops responding.`} t={t}>
          <Keys of="Ctrl Alt Shift R" t={t} />
        </Row>
      </Card>
      <Advanced title="Keyboard shortcuts" t={t}>
        <KeyboardShortcuts launcher={isOn(live.config.modules, "launcher")} t={t} />
      </Advanced>
      <Advanced t={t}>
        <Profiles t={t} />
        {!STORE && <Shortcuts t={t} />}
      <SectionTitle t={t}>Mouse, trackpad and pointer</SectionTitle>
      <Card t={t}>
        <Row label="Tracking speed, scrolling, primary button" hint={`Windows' own settings: ${APP_NAME} opens them but never changes them for you.`} t={t}>
          <LinkButton t={t} onClick={() => ipc.openSettingsPage("ms-settings:mousetouchpad")}>Open…</LinkButton>
        </Row>
        <Row label="Pointer size and colour" hint="Windows' own setting." t={t}>
          <LinkButton t={t} onClick={() => ipc.openSettingsPage("ms-settings:easeofaccess-mousepointer")}>Open…</LinkButton>
        </Row>
      </Card>
      </Advanced>
    </>
  );
}

/** Keys as they are pressed; "/" between two ways to do the same. */
function Keys({ of, t }: { of: string; t: Theme }) {
  return (
    <span className="flex shrink-0 items-center gap-[4px]">
      {of.split(" ").map((k, i) =>
        k === "/" ? (
          <span key={i} className="px-[2px] text-[12.5px]" style={{ color: t.secondary }}>or</span>
        ) : (
          <kbd key={i} className="flex h-[22px] min-w-[22px] items-center justify-center soft-6 px-[6px] font-sans text-[12.5px] font-medium" style={{ background: t.field, boxShadow: `inset 0 0 0 var(--line) ${t.divider}` }}>
            {k}
          </kbd>
        ),
      )}
    </span>
  );
}

/** Every key the app listens to. Only two of them work outside its own
 *  windows; the search's is chosen on its page. */
function KeyboardShortcuts({ launcher, t }: { launcher: boolean; t: Theme }) {
  const [search, setSearch] = useState<{ hotkey: string; registered: boolean } | null>(null);
  useEffect(() => void ipc.launcherState().then(setSearch).catch(() => {}), [launcher]);
  const hotkey = (search?.hotkey || "alt+space").split("+").map((k) => k[0].toUpperCase() + k.slice(1)).join(" ");
  return (
    <>
      <SectionTitle t={t}>From anywhere</SectionTitle>
      <Card t={t}>
        <Row label="Turn everything off and bring Windows back" t={t}><Keys of="Ctrl Alt Shift R" t={t} /></Row>
        <Row label="Open the search" hint={!launcher ? "Works while the Search launcher is on (Modules, Extras)." : search && !search.registered ? "Another app uses this key now. Choose another on the Search launcher's card." : "Another key can be chosen on the Search launcher's card."} t={t}>
          <span className={launcher ? "" : "opacity-50"}><Keys of={hotkey} t={t} /></span>
        </Row>
      </Card>
      <SectionTitle t={t}>In the search and in menus</SectionTitle>
      <Card t={t}>
        <Row label="Choose a result" t={t}><Keys of="↑ ↓" t={t} /></Row>
        <Row label="Open it, or copy the answer to a sum" t={t}><Keys of="Enter" t={t} /></Row>
        <Row label="Close" hint="The window overview too." t={t}><Keys of="Esc" t={t} /></Row>
      </Card>
      <SectionTitle t={t}>In a text field of the notch</SectionTitle>
      <Card t={t}>
        <Row label="Add it, or open the first result" t={t}><Keys of="Enter" t={t} /></Row>
        <Row label="Leave the field" hint="Typing goes back to the app you were in. Apart from its fields the notch never takes the keyboard from an app." t={t}><Keys of="Esc" t={t} /></Row>
      </Card>
      <SectionTitle t={t}>In these Settings</SectionTitle>
      <Card t={t}>
        <Row label="Find a setting" t={t}><Keys of="Ctrl F / Ctrl K" t={t} /></Row>
        <Row label="Next or previous page of Settings" hint="While a page's name is chosen." t={t}><Keys of="↑ ↓" t={t} /></Row>
        <Row label="First or last page" t={t}><Keys of="Home / End" t={t} /></Row>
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
      <SectionTitle t={t}>Opening {APP_NAME}</SectionTitle>
      <Card t={t}>
        <Row label="In the Start menu" hint={st.startMenuForeign ? `Another "${APP_NAME}" shortcut is there; it is left as is.` : `Search "${APP_NAME}" in Start to open these Settings.`} t={t}>
          <Toggle value={st.startMenu} onChange={(v) => set("startMenu", v)} />
        </Row>
        <Row label="On the desktop" hint={st.desktopForeign ? `Another "${APP_NAME}" shortcut is there; it is left as is.` : "If Windows hides your desktop icons, it is there but not shown."} t={t}>
          <Toggle value={st.desktop} onChange={(v) => set("desktop", v)} />
        </Row>
        <Row label="Also always here" hint={`The ${APP_NAME} icon in the dock and in the top bar, and in the notification area. Windows does not let apps pin themselves to its taskbar.`} t={t} />
      </Card>
      {err && <p className="mt-[6px] px-[4px] text-[11.5px]" style={{ color: t.secondary }}>{err}</p>}
    </>
  );
}

function WideSketch({ w, h, bar }: { w: number; h: number; bar: (x: number, y: number, w: number, h: number, r: number, o: number) => ReactNode }) {
  // Its row of buttons, what goes on at the left, four small faces at the right (views/notch/Full.tsx).
  const mid = 14 + (w - 36) * 0.55 + 8;
  const cell = (w - 14 - mid - 8) / 2;
  const tall = (h - 48 - 13 - 8) / 2;
  return (
    <>
      {[0, 1, 2].map((i) => bar(24 + i * 42, 15, 18, 18, 6, i ? 0.5 : 0.95))}
      {bar(160, 18, 96, 11, 5, 0.4)}
      {[0, 1, 2].map((i) => bar(w - 42 - i * 42, 15, 18, 18, 6, 0.5))}
      {bar(14, 48, mid - 22, h - 61, 18, 0.1)}
      {bar(38, 74, 74, 74, 24, 0.3)}
      {[0, 1, 2].map((i) => <Fragment key={i}>{bar(140, 74 + i * 30, 12, 12, 6, i ? 0.4 : 0.95)}{bar(164, 75 + i * 30, [190, 140, 168][i], 10, 5, i ? 0.4 : 0.85)}</Fragment>)}
      {WATCH.slice(0, 4).map((x, i) => (
        <span key={x.id} className="absolute flex items-center justify-center gap-[9px] soft-20" style={{ left: mid + (i % 2) * (cell + 8), top: 48 + Math.floor(i / 2) * (tall + 8), width: cell, height: tall, background: x.color }}>
          <span className="h-[17px] w-[11px] rounded-full bg-white" />
          <span className="h-[17px] w-[11px] rounded-full bg-white" />
        </span>
      ))}
    </>
  );
}

/** The notch as it is set, with its own parts, on a small piece of screen. */
/** `shut`: it closes while the cursor is on it. `lively`: its sky may move. */
function NotchPreview({ s, style, layout: arrange, shut = true, lively, t, dark }: { s: S; style: S["notch"]["style"]; layout: S["notch"]["layout"]; shut?: boolean; lively?: boolean; t: Theme; dark: boolean }) {
  const n = { ...s.notch, style, layout: arrange };
  const { icons } = styleOf(style, arrange);
  // Open; closed while the cursor is on it.
  const [open, setOpen] = useState(true);
  const [need, setNeed] = useState(0);
  const [wide, setWide] = useState(150);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setWide(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const layout: NotchLayout = { style, arrange, view: icons === "arrows" || icons === "bar" ? "home" : "page", size: n.sizes[style], fit: n.fit, curves: n.curves, need, scale: devicePixelRatio };
  // A stretch of an ordinary screen, never cut at the largest open size.
  const room = { width: 1920, height: 1080 };
  const win = windowSize(layout, room);
  const [closed, page] = [shapeFor("closed", layout, room), shapeFor("open", layout, room)];
  const shape = open ? page : closed;
  const zoom = Math.min(1, (wide - 12) / (page.w + 2 * page.s));
  const isDark = n.look === "dark" || dark;
  const under = ground(n, isDark, open);
  const white = wantsWhite(under);
  const own: Rgb = isDark ? [14, 14, 18] : [246, 246, 249];
  const tint = rgb(open ? n.paint.open : n.paint.closed) ?? own;
  const alpha = n.paint.solid ? 1 : white ? n.tint : Math.max(0.55, n.tint);
  const sky = dark ? "linear-gradient(135deg,#27405f,#4a2f5e)" : "linear-gradient(135deg,#9cc4ea,#e3b6cf)";
  const clip = { clipPath: `path("${pathOf(shape)}")`, transition: "clip-path 260ms var(--ease-land)" };
  const bar = (x: number, y: number, w: number, h: number, r: number, o: number) => <span key={`${x},${y}`} className="absolute block" style={{ left: x, top: y, width: w, height: h, borderRadius: r, background: "currentColor", opacity: o }} />;
  return (
    <div ref={box} onPointerEnter={() => shut && setOpen(false)} onPointerLeave={() => setOpen(true)} className="relative overflow-hidden soft-10" style={{ background: sky, boxShadow: `inset 0 0 0 var(--line) ${t.divider}`, aspectRatio: 1.55 }}>
      <div aria-hidden inert className="absolute left-1/2 top-0" style={{ width: win.w, height: win.h, zoom, translate: "-50%", color: white ? "#fff" : "rgba(0,0,0,.88)", ["--n-accent" as string]: "var(--uis-accent)" }}>
        <div className="absolute inset-0" style={{ filter: `drop-shadow(0 6px 14px rgba(0,0,0,${0.45 * n.shadow}))` }}>
          <div className="absolute inset-0" style={{ ...clip, background: `rgba(${tint.map(Math.round).join(",")},${alpha})` }}>
            <div className="absolute" style={{ left: shape.cx - shape.w / 2 - shape.s, top: shape.y, width: shape.w + 2 * shape.s, height: shape.h }}>
              <Backdrop n={n} open={open} playing moving={!s.animations.reduceMotion} seen={!!lively && !s.animations.reduceMotion} />
            </div>
            <div className="absolute" style={{ left: closed.cx - closed.w / 2, top: closed.y, width: closed.w, height: closed.h, opacity: open ? 0 : 1, transition: "opacity 140ms ease" }}>
              <ClosedNotch k={win.kc} n={{ ...n, face: { ...n.face, follow: false } }} cx={closed.cx} mood="calm" awake={false} playing={n.songSign} bars={n.songSign} still={false} reduce={s.animations.reduceMotion} badge={null} height={closed.h} onNeed={setNeed} onOpen={() => {}} />
            </div>
            <div className="absolute origin-top-left" style={{ left: page.cx - page.w / 2, top: page.y, width: win.openW / win.k, height: win.openH / win.k, scale: String(win.k), opacity: open ? 1 : 0, transition: "opacity 160ms ease" }}>
              {icons === "bar" ? <WideSketch w={win.openW / win.k} h={win.openH / win.k} bar={bar} /> : icons === "arrows"
                ? [bar(26, 13, 20, 20, 6, 0.95), bar(55, 17, 52, 12, 6, 0.85), bar(win.openW / win.k - 170, 18, 86, 10, 5, 0.4), bar(win.openW / win.k - 72, 17, 42, 12, 6, 0.9), bar(270, 62, 50, 9, 5, 0.35), bar(270, 82, 84, 30, 9, 0.85), bar(270, 126, 70, 10, 5, 0.6), bar(410, 82, 120, 22, 8, 0.7), bar(410, 122, 100, 10, 5, 0.4), bar(566, 78, 42, 42, 12, 0.5), bar(566, 132, 42, 10, 5, 0.6), bar(662, 78, 42, 42, 12, 0.5), bar(662, 132, 42, 10, 5, 0.6), bar(28, 188, 60, 24, 12, 0.35)]
                : icons === "board"
                ? [bar(26, 20, 16, 16, 5, 0.95), bar(50, 22, 96, 13, 6, 0.85), bar(win.openW / win.k - 60, 21, 13, 13, 4, 0.35), bar(win.openW / win.k - 88, 21, 13, 13, 4, 0.35)]
                : icons === "tiles"
                ? Array.from({ length: Math.min(18, n.tiles.length + 2) }, (_, i) => {
                    const w = (win.openW / win.k - 28 - 5 * 6) / 6;
                    return <span key={i} className="absolute">{bar(14 + (i % 6) * (w + 6), 13 + Math.floor(i / 6) * 78, w, 72, 13, 0.13)}{bar(14 + (i % 6) * (w + 6) + w / 2 - 14, 25 + Math.floor(i / 6) * 78, 28, 28, 8, i ? 0.45 : 0.9)}{bar(14 + (i % 6) * (w + 6) + w / 2 - 20, 63 + Math.floor(i / 6) * 78, 40, 8, 4, 0.6)}</span>;
                  })
                : icons === "list"
                ? n.tiles.slice(0, 7).map((_, i) => <span key={i} className="absolute">{bar(24, 24 + i * 30, 15, 15, 4, i ? 0.4 : 0.95)}{bar(49, 27 + i * 30, [62, 48, 70, 54, 44, 66, 50][i], 9, 4, i ? 0.4 : 0.95)}</span>)
                : n.tiles.slice(0, 15).map((_, i, all) => {
                    const step = (win.openW / win.k - (icons === "below" ? 180 : 60)) / Math.max(1, all.length - 1);
                    if (icons === "side") return bar(24 + (i % 2) * 30, 24 + Math.floor(i / 2) * 27, 14, 14, 4, i ? 0.35 : 0.95);
                    return bar((icons === "below" ? 84 : 24) + i * step, icons === "below" ? win.openH / win.k - 34 : 16, 13, 13, 4, i ? 0.35 : 0.95);
                  })}
              {icons !== "tiles" && icons !== "bar" && <div className="absolute" style={{ left: icons === "side" ? 82 : icons === "list" ? 142 : 0, top: icons === "side" || icons === "list" || icons === "below" ? -34 : 0, right: 0, height: "100%" }}>
                {bar(18, 56, 92, 92, 16, 0.24)}
                {bar(128, 66, icons === "arrows" ? 116 : 170, 13, 6, 0.8)}
                {bar(128, 88, 110, 10, 5, 0.4)}
                {bar(128, 118, 26, 26, 13, 0.45)}
                {bar(166, 114, 34, 34, 17, 0.8)}
                {bar(212, 118, 26, 26, 13, 0.45)}
                {icons !== "arrows" && bar(18, win.openH / win.k - 46, win.openW / win.k - (icons === "side" ? 118 : icons === "list" ? 178 : 36), 3, 2, 0.25)}
                {icons !== "arrows" && bar(18, win.openH / win.k - 46, (win.openW / win.k - 36) * 0.3, 3, 2, 0.95)}
              </div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A colour of someone's own, or "" for the look's. */
function Colour({ value, own, label, onChange, t }: { value: string; own?: string; label: string; onChange: (v: string) => void; t: Theme }) {
  const [v, setV] = useState(value || own || "#000000");
  const timer = useRef(0);
  useEffect(() => setV(value || own || "#000000"), [value, own]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <span className="flex items-center gap-[8px]">
      <input
        type="color"
        aria-label={label}
        value={v}
        onChange={(e) => {
          const x = e.target.value;
          setV(x);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => onChange(x), 120);
        }}
        className="uis-colour size-[26px] cursor-default rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
        style={{ boxShadow: `0 0 0 var(--line) ${t.divider}` }}
      />
      {own !== undefined && value && (
        <Button t={t} onClick={() => onChange("")}>
          Reset
        </Button>
      )}
    </span>
  );
}

/** The notch's basics. Everything else is in the notch itself, behind its gear
 *  (views/notch/Setup.tsx). */
function NotchPage({ live, t, dark }: { live: Live; t: Theme; dark: boolean }) {
  const n = live.settings.notch;
  const on = isOn(live.config.modules, "notch");
  const size = n.sizes[n.style];
  const sizes = presetsOf(n.style);
  const preset = sizes.find((p) => (Object.keys(p.size) as (keyof NotchSize)[]).every((k) => p.size[k] === size[k]));
  return (
    <>
      <Header title="Notch" t={t}>
        A small clock at the top centre that opens into your song, search, calendar, clipboard and more.
      </Header>
      <Card t={t}>
        <Row label="Use the notch" hint="Off by default. Your taskbar is never touched by it." t={t}>
          <Toggle label="Use the notch" value={on} onChange={(v) => void ipc.setConfig({ modules: { notch: { enabled: v } } })} />
        </Row>
      </Card>
      <SectionTitle t={t}>1. Shape</SectionTitle>
      <div role="radiogroup" aria-label="Notch shape" className="grid grid-cols-[repeat(auto-fill,minmax(188px,1fr))] gap-[10px]" onKeyDown={(e) => arrowNav(e, "button", "both")}>
        {NOTCH_STYLES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={n.style === x.id} data-row={x.label} onClick={() => { void setOverride(["notch", "style"], x.id); wear(n, x.id); }} className="flex flex-col soft-13 p-[8px] text-left outline-none transition-transform active:scale-[.985] focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ background: t.card, boxShadow: n.style === x.id ? "inset 0 0 0 2px var(--uis-accent)" : `inset 0 0 0 var(--line) ${t.divider}` }}>
            <span className="block w-full"><NotchPreview s={live.settings} style={x.id} layout={n.layout} lively={n.style === x.id} t={t} dark={dark} /></span>
            <span className="mt-[8px] block px-[3px] font-medium">{x.label}</span>
            <span className="mb-[2px] mt-[1px] block px-[3px] text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>{x.hint}</span>
          </button>
        ))}
      </div>
      <SectionTitle t={t}>2. Content layout</SectionTitle>
      <div role="radiogroup" aria-label="Content layout" className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-[10px]" onKeyDown={(e) => arrowNav(e, "button", "both")}>
        {ARRANGE.map((x) => {
          const chosen = (ARRANGE.some((a) => a.id === n.layout) ? n.layout : "own") === x.id;
          return (
            <button key={x.id} type="button" role="radio" aria-checked={chosen} data-row={x.label} onClick={() => setOverride(["notch", "layout"], x.id)} className="flex flex-col soft-13 p-[7px] text-left outline-none transition-transform active:scale-[.985] focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ background: t.card, boxShadow: chosen ? "inset 0 0 0 2px var(--uis-accent)" : `inset 0 0 0 var(--line) ${t.divider}` }}>
              <span className="block w-full"><NotchPreview s={live.settings} style={n.style} layout={x.id} shut={false} t={t} dark={dark} /></span>
              <span className="mt-[7px] block px-[3px] font-medium">{x.label}</span>
              <span className="mb-[2px] mt-[1px] block px-[3px] text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>{x.hint}</span>
            </button>
          );
        })}
      </div>
      <SectionTitle t={t}>Size</SectionTitle>
      <Card t={t}>
        <Row label="Notch size" hint={preset ? undefined : "Your own size, set in the notch."} t={t}>
          <Segmented t={t} value={preset?.id ?? ""} options={sizes.map((p): [string, string] => [p.id, p.label])} onChange={(v) => setOverride(["notch", "sizes", n.style], sizes.find((p) => p.id === v)!.size)} />
        </Row>
      </Card>
      <SectionTitle t={t}>How to control it</SectionTitle>
      <Card t={t}>
        <Row label="Rest the cursor on it, or click it, to open it" hint="The wheel over its icons turns the pages; moving away or Esc closes it. All other settings are behind the gear in the open notch." t={t}>
          <Button t={t} disabled={!on} onClick={() => void openSetting("notch:quick", "Quick actions")}>
            Show me
          </Button>
        </Row>
      </Card>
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
      <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-[14px]">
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
      className="overflow-hidden soft-13 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
      style={{ background: t.card, boxShadow: active ? "0 0 0 2px var(--uis-accent)" : `0 0 0 var(--line) ${t.divider}` }}
    >
      <div className="relative aspect-[16/9] w-full" style={{ background: t.field }}>
        {img && <img src={img} alt="" draggable={false} className="h-full w-full object-cover" />}
        {active && (
          <span className="absolute right-[8px] top-[8px] rounded-full px-[8px] py-[2px] text-[11.5px] font-semibold text-white" style={{ background: "var(--uis-accent-fill)" }}>
            In use
          </span>
        )}
      </div>
      <div className="px-[12px] py-[10px]">
        <div className="font-semibold">{th.name ?? pack.id}</div>
        <div className="mt-[2px] line-clamp-2 text-[12.5px] leading-[1.35]" style={{ color: t.secondary }}>
          {th.description}
        </div>
      </div>
    </button>
  );
}

/** A small picture of a dock style. */
function DockPreview({ style, mark, t, dark }: { style: DockStyle; mark: DockMark; t: Theme; dark: boolean }) {
  const apps = ["#3b8cff", "#34c26b", "#ff9f2e", "#f0527a"];
  // The glass: where it begins, how high it is, and how far past the icons.
  const [bottom, height, extra] = ({ glass: [7, 34, 7], shelf: [7, 13, 11], attached: [-12, 46, 7], bar: [-1, 34, 60], tiles: [0, 0, 0], line: [8, 2, 8], bare: [0, 0, 0], window: [7, 34, 22], pro: [7, 34, 22], aura: [0, 0, 0] } as const)[style];
  const base = style === "attached" || style === "bar" ? 0 : style === "shelf" ? 9 : style === "line" ? 10 : 7;
  const glass = style === "line" ? "var(--uis-accent)" : dark ? "rgba(90,90,98,.55)" : "rgba(255,255,255,.55)";
  const light = dark || onWallpaper(style);
  const tile = style === "tiles";
  const own = floats(style);
  return (
    <span aria-hidden className="relative block h-[70px] w-full overflow-hidden soft-10" style={{ background: dark ? "linear-gradient(135deg,#27405f,#4a2f5e)" : "linear-gradient(135deg,#9cc4ea,#e3b6cf)", boxShadow: `inset 0 0 0 var(--line) ${t.divider}` }}>
      {height > 0 && <span className="absolute left-1/2 -translate-x-1/2" style={{ bottom, height, width: 84 + extra * 2, borderRadius: style === "bar" ? 0 : style === "shelf" ? 5 : 10, background: glass, boxShadow: `inset 0 0 0 var(--line) rgba(255,255,255,${dark ? 0.25 : 0.7}), var(--lift-2)` }} />}
      {style === "aura" && (
        <svg className="absolute inset-0 size-full" viewBox="0 0 142 70" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="aura-orb" cx="36%" cy="28%" r="80%"><stop offset="0" stopColor="#fff" /><stop offset=".4" stopColor="#fff" stopOpacity=".45" /><stop offset="1" stopColor="#fff" stopOpacity=".7" /></radialGradient>
          </defs>
          {["M56 29.5H20Q10 29.5 10 39.5V52.5Q10 62.5 20 62.5H56Q60.5 62.5 59 58.2Q56 46 59 33.8Q60.5 29.5 56 29.5Z", "M86 29.5H122Q132 29.5 132 39.5V52.5Q132 62.5 122 62.5H86Q81.5 62.5 83 58.2Q86 46 83 33.8Q81.5 29.5 86 29.5Z"].map((p) => <path key={p} d={p} fill={glass} stroke={`rgba(255,255,255,${dark ? 0.28 : 0.75})`} strokeWidth=".8" />)}
          <circle cx="71" cy="46" r="9" fill="url(#aura-orb)" />
          {[[21, 0], [36, 1], [51, 2], [91, 3], [106, 0], [121, 1]].map(([x, c]) => <rect key={x} x={x - 6} y={37.5} width="12" height="12" rx="3.4" fill={apps[c]} />)}
          {[21, 91].map((x) => <circle key={x} cx={x} cy={55.6} r="1.2" fill={dark ? "#fff" : "#222"} />)}
        </svg>
      )}
      {own && (
        <span className="absolute left-1/2 flex w-[122px] -translate-x-1/2 items-center gap-[3px]" style={{ bottom: 11 }}>
          <span className="grid w-[8px] grid-cols-3 gap-[1px]">{Array.from({ length: 9 }, (_, i) => <span key={i} className="size-[1.8px] rounded-full" style={{ background: dark ? "#fff" : "#222" }} />)}</span>
          <span className="flex h-[26px] w-[20px] items-center justify-center soft-6 bg-[rgba(16,18,24,.8)] text-[9px] font-bold text-white">{style === "pro" ? <span className="grid grid-cols-2 gap-[2px]">{apps.map((c) => <span key={c} className="size-[6px] soft-2" style={{ background: c }} />)}</span> : "9"}</span>
          <span className="flex h-[26px] w-[44px] items-center gap-[3px] soft-6 bg-[rgba(16,18,24,.62)] px-[3px]"><span className="size-[18px] soft-4 bg-[linear-gradient(140deg,#ffb36b,#e9547c)]" /><span className="flex flex-col gap-[3px]"><span className="block h-[3px] w-[16px] rounded-full bg-white" /><span className="block h-[2px] w-[11px] rounded-full bg-white/60" /></span></span>
        </span>
      )}
      <span className="absolute left-1/2 flex -translate-x-1/2 gap-[4px]" style={own ? { bottom: 16, marginLeft: 42, scale: "0.78" } : { bottom: base + 9 }}>
        {apps.slice(style === "aura" ? 4 : own ? 2 : 0).map((c, i) => (
          <span key={c} className="relative block size-[18px]">
            {tile && <span className="absolute -inset-[1.5px] soft-6" style={{ background: dark ? "rgba(40,41,48,.7)" : "rgba(255,255,255,.75)", boxShadow: `inset 0 0 0 var(--hair) rgba(255,255,255,${dark ? 0.3 : 0.8})` }} />}
            <span className="absolute soft-6" style={{ inset: tile ? 2 : 0, background: c, boxShadow: "var(--lift-1)", WebkitBoxReflect: style === "shelf" ? "below 0 linear-gradient(transparent 58%, rgba(0,0,0,.4))" : undefined }} />
            {i < 2 && <span className="absolute left-1/2 top-[20.5px] h-[2px] -translate-x-1/2 rounded-full" style={{ width: mark === "line" ? (i ? 4 : 8) : 2, background: light ? "#fff" : "rgba(0,0,0,.75)" }} />}
          </span>
        ))}
      </span>
    </span>
  );
}

const WHY: Record<Found["why"], string> = {
  "": "",
  closed: "Windows gave nothing about this window. It may have just closed, or runs as administrator.",
  silent: "The browser tells Windows nothing about this window. Private windows are like that.",
  "no-profile": "This browser does not say which profile a window belongs to.",
  one: "This browser has one profile and gives Windows no name or picture for it, so there is nothing to tell apart.",
};
const BY = { window: "Matched by the window itself", sibling: "Matched by another window of the same profile", title: "Matched by the name in its title", "": "" };
/** Read-only: which browser windows have a profile, and why one has not. It asks
 *  Windows about the windows; no browser file but the icon is opened. */
function WhoseWindows({ t, dark }: { t: Theme; dark: boolean }) {
  const [list, setList] = useState<{ key: number; app: string; f: Found }[] | null>(null);
  const [open, setOpen] = useState(false);
  const look = useCallback(async () => {
    const [apps] = await ipc.tracker();
    const own = apps.filter((a) => isBrowser(a.exe));
    const told = await ipc.profileReport(own.flatMap((a) => a.windows.map((w) => w.hwnd)));
    let i = 0;
    setList(own.flatMap((a) => matched(a.windows, told.slice(i, (i += a.windows.length))).map((f, k) => ({ key: a.windows[k].hwnd, app: a.name, f }))));
  }, []);
  useEffect(() => void look().catch(() => setList([])), [look]);
  const hits = list?.filter((x) => x.f.who && !x.f.why).length ?? 0;
  return (
    <>
      <Row label="Browser profiles" t={t} hint={!list ? "Looking…" : list.length ? `${list.length} ${list.length === 1 ? "window" : "windows"} found, ${hits} matched to a profile.` : "No browser window is open."}>
        <span className="flex gap-[6px]">
          {!!list?.length && <Button t={t} onClick={() => setOpen(!open)}>{open ? "Hide the list" : "Show the list"}</Button>}
          <Button t={t} onClick={() => void look().catch(() => {})}>Look again</Button>
        </span>
      </Row>
      {open && !!list?.length && (
        <div data-profile-report className="mx-[16px] flex flex-col gap-[7px] py-[10px]" style={{ borderColor: t.divider }}>
          {list.map(({ key, app, f }) => (
            <div key={key} className="flex items-center gap-[10px]">
              {f.who && !f.why ? <WhoBadge plain who={f.who} size={24} dark={dark} /> : <span className="flex size-[24px] shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold" style={{ background: t.button, color: t.secondary }}>?</span>}
              <span className="min-w-0 flex-1 text-[12.5px] leading-[1.35]">
                <span className="block truncate font-medium">{f.who && !f.why ? `${shortName(f.who.name)}, ${app}` : app}</span>
                <span className="block text-[11.5px]" style={{ color: t.secondary }}>{f.why ? WHY[f.why] : BY[f.by]}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Back to the order things come in. Nothing is pinned or taken off by it. */
function ResetOrder({ d, t }: { d: S["dock"]; t: Theme }) {
  const [was, setWas] = useState<{ pinned: Pin[] | null; order: S["dock"]["order"]; a: S["dock"]["window"]["widgetOrder"]; b: S["dock"]["pro"]["widgetOrder"] } | null>(null);
  const moved = d.order.length > 0 || d.window.widgetOrder.length > 0 || d.pro.widgetOrder.length > 0;
  const write = (pinned: Pin[] | null, order: typeof d.order, a: typeof d.window.widgetOrder, b: typeof d.pro.widgetOrder) =>
    ipc.setConfig({ ...(pinned ? { pinned } : {}), overrides: { dock: { order, window: { widgetOrder: a }, pro: { widgetOrder: b } } } });
  // Sorted as before; what was pinned or taken off since stays so.
  const undo = async () => {
    const { pinned } = await ipc.config();
    if (was) await write(pinned && pinsReset(pinned, was.pinned ?? []), was.order, was.a, was.b);
    setWas(null);
  };
  const reset = async () => {
    const [{ pinned }, taskbar] = [await ipc.config(), await ipc.pinnedDefaults()];
    setWas({ pinned, order: d.order, a: d.window.widgetOrder, b: d.pro.widgetOrder });
    await write(pinned && pinsReset(pinned, taskbar), [], [], []);
  };
  return (
    <Row label="Order of the dock" hint={moved ? "As you made it. Reset: pinned apps as in the Windows taskbar, what only runs behind them, widgets as they came. Nothing is removed." : "As it comes: pinned apps, then what else is open."} t={t}>
      <span className="flex gap-[6px]">
        {was && !moved && <Button t={t} onClick={() => void undo()}>Undo</Button>}
        <Button t={t} disabled={!moved} onClick={() => void reset()}>Reset order</Button>
      </span>
    </Row>
  );
}

function DockPage({ s, t, dark, modules }: { s: S; t: Theme; dark: boolean; modules: Modules | undefined }) {
  const d = s.dock;
  const own = partsOf(d);
  const kind = d.style === "pro" ? "pro" : "window";
  const set = (k: string[], v: unknown) => setOverride(["dock", ...k], v);
  const [again, setAgain] = useState(0);
  return (
    <>
      <Header title="Dock" t={t}>
        Your apps along the edge of the screen. Drag icons to reorder them, drag one off to remove it, right-click for more.
      </Header>
      <Card t={t}>
        <Row label="Use the dock" hint="Off: no dock, and the Windows taskbar is not touched." t={t}>
          <Toggle value={isOn(modules, "dock")} onChange={(v) => ipc.setConfig({ modules: { dock: { enabled: v } } })} />
        </Row>
        {!STORE && (
        <Row label="Replace the Windows taskbar" hint="Hides the taskbar while the Dock is on and gives its space to your windows. Off: the dock sits above the taskbar." t={t} disabled={!isOn(modules, "dock")}>
          <Toggle value={hidesTaskbar(modules)} onChange={(v) => ipc.setConfig({ modules: { dock: { replaceTaskbar: v } } })} />
        </Row>
        )}
        <Row label="Dock on the screen" hint={d.stay ? "Always there, also over windows; only full-screen apps have the screen to themselves." : d.away.on ? "Hidden. Rest the cursor at its screen edge and it comes; it goes when the cursor has left. After Off or Ctrl+Alt+Shift+R it is always back." : "Goes when a window is in its place, and comes when the cursor rests at its screen edge."} t={t} disabled={!isOn(modules, "dock")}>
          <Segmented t={t} value={d.stay ? "stay" : d.away.on ? "hide" : "show"} options={[["stay", "Pinned"], ["show", "Smart hide"], ["hide", "Hide"]]} onChange={(v) => setOverride(["dock"], { stay: v === "stay", away: { on: v === "hide" } })} />
        </Row>
        <Row label="Position on screen" t={t}>
          <Segmented t={t} value={d.position} options={[["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]]} onChange={(v) => set(["position"], v)} />
        </Row>
        <Row label="Icon size" t={t}>
          <Slider t={t} min={3.5} max={10} step={0.1} value={d.iconSizeVh} onChange={(v) => set(["iconSizeVh"], v)} ends={["Small", "Large"]} />
        </Row>
        <Row label="Magnification" hint="Icons grow under the cursor." t={t}>
          <Toggle value={d.magnification.enabled} onChange={(v) => set(["magnification", "enabled"], v)} />
        </Row>
      </Card>
      <SectionTitle t={t}>Style</SectionTitle>
      <div role="radiogroup" aria-label="Dock style" className="grid grid-cols-[repeat(auto-fill,minmax(142px,1fr))] gap-[10px]" onKeyDown={(e) => arrowNav(e, "button", "both")}>
        {DOCK_STYLES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={d.style === x.id} data-row={x.label} onClick={() => set(["style"], x.id)} className="flex flex-col soft-13 p-[8px] text-left outline-none transition-transform active:scale-[.985] focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ background: t.card, boxShadow: d.style === x.id ? "inset 0 0 0 2px var(--uis-accent)" : `inset 0 0 0 var(--line) ${t.divider}` }}>
            <DockPreview style={x.id} mark={d.mark} t={t} dark={dark} />
            <span className="mt-[8px] block px-[3px] font-medium">{x.label}</span>
            <span className="mb-[2px] mt-[1px] block px-[3px] text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>{x.hint}</span>
          </button>
        ))}
      </div>
      {floats(d.style) && (
        <>
          <SectionTitle t={t}>Widgets</SectionTitle>
          <Card t={t}>
            {(d.style === "pro" ? PRO_WIDGETS : DOCK_WIDGETS).map((x) => (
              <Row key={x.id} label={x.label} hint={x.hint} t={t} disabled={d.position !== "bottom"}>
                <Toggle label={x.label} value={(own.widgets as DockWidget[]).includes(x.id)} onChange={(v) => set([kind, "widgets"], (d.style === "pro" ? PRO_WIDGETS : DOCK_WIDGETS).map((y) => y.id).filter((y) => (y === x.id ? v : (own.widgets as DockWidget[]).includes(y))))} />
              </Row>
            ))}
            <Row label="The dock's clock" t={t} disabled={d.position !== "bottom" || !(own.widgets as DockWidget[]).includes("clock")}>
              <Segmented t={t} value={own.clock} options={[["flip", "Digital"], ["analog", "Hands"]]} onChange={(v) => set([kind, "clock"], v)} />
            </Row>
            <Row label="An icon for each browser window" hint="Named after the tab in front, with the picture and name of its browser profile. Windows does not tell single tabs, and this app never looks inside a browser." t={t}>
              <Toggle label="An icon for each browser window" value={own.perWindow} onChange={(v) => set([kind, "perWindow"], v)} />
            </Row>
            <WhoseWindows t={t} dark={dark} />
          </Card>
          {d.position !== "bottom" && <Tip t={t}>The widgets are there when the dock is at the bottom.</Tip>}
        </>
      )}
      <SectionTitle t={t}>Moving things</SectionTitle>
      <Card t={t}>
        <Row label="Drag to reorder" hint="Drag apps, browser windows, the Recycle Bin or a widget to another place, a pinned app off the dock to remove it (Undo shows for a moment), or an app onto the folder. Esc stops a drag. An app is never closed by it." t={t}>
          <Toggle value={d.reorder.on} onChange={(v) => set(["reorder", "on"], v)} />
        </Row>
        <Row label="Drag sensitivity" hint="How far to pull before a click becomes a drag." t={t} disabled={!d.reorder.on}>
          <Segmented t={t} value={d.reorder.feel} options={[["low", "Low"], ["normal", "Normal"], ["high", "High"]]} onChange={(v) => set(["reorder", "feel"], v)} />
        </Row>
        <Row label="Speed of making room" hint="How fast the others step aside and an icon goes back." t={t} disabled={!d.reorder.on || s.animations.reduceMotion}>
          <Slider t={t} min={0.5} max={2} step={0.05} value={d.reorder.speed} onChange={(v) => set(["reorder", "speed"], v)} ends={["Calm", "Quick"]} />
        </Row>
        <Row label="Drop to pin" hint="An app, a shortcut, a file or a folder dropped on the dock is pinned where you let go. It is not moved, and Undo shows for a moment." t={t}>
          <Toggle value={d.reorder.pin} onChange={(v) => set(["reorder", "pin"], v)} />
        </Row>
        <ResetOrder d={d} t={t} />
      </Card>
      <Tip t={t}>Right-click an empty part of the dock for its quick settings, or an icon for its own.</Tip>
      <Advanced t={t}>
      <SectionTitle t={t}>Icons</SectionTitle>
      <Card t={t}>
        <button type="button" aria-label="Show again how the icons arrive" title="Show again how they arrive" onClick={() => setAgain((n) => n + 1)} className="mx-[16px] mb-[8px] mt-[14px] flex h-[74px] cursor-default items-center overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] justify-center gap-[14px] soft-10" style={{ background: dark ? "linear-gradient(135deg,#27405f,#4a2f5e)" : "linear-gradient(135deg,#9cc4ea,#e3b6cf)" }}>
          {SAMPLES.map((x, i) => <IconArt key={`${i}${d.icons.appear}${again}`} src={x.src} fit={x.fit} size={46} scale={1} icons={d.icons} dark={dark} delay={i * 90} reduce={s.animations.reduceMotion} />)}
        </button>
        <Row label="Colours" t={t}>
          <Segmented t={t} value={d.icons.look} options={ICON_LOOKS} onChange={(v) => set(["icons", "look"], v)} />
        </Row>
        <Row label="Shape" hint="Icons without a tile of their own get one." t={t}>
          <Segmented t={t} value={d.icons.shape} options={ICON_SHAPES} onChange={(v) => set(["icons", "shape"], v)} />
        </Row>
        <Row label="Icon shadow" t={t}>
          <Segmented t={t} value={d.icons.depth} options={ICON_DEPTHS} onChange={(v) => set(["icons", "depth"], v)} />
        </Row>
        <Row label="How icons arrive" hint="When the dock starts, and when an app opens." t={t}>
          <Segmented t={t} value={d.icons.appear} options={ICON_APPEAR} onChange={(v) => set(["icons", "appear"], v)} />
        </Row>
      </Card>
      <SectionTitle t={t}>Glass</SectionTitle>
      <Card t={t}>
        <Row label="Glass tint" t={t}>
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
        <Row label="Same visual size for every icon" t={t}>
          <Toggle value={d.evenIcons} onChange={(v) => set(["evenIcons"], v)} />
        </Row>
        <Row label={`Per-app sizes${Object.keys(d.appScale).length ? ` (${Object.keys(d.appScale).length} set)` : ""}`} t={t}>
          <span className="text-[12.5px]" style={{ color: t.secondary }}>Right-click an icon: Larger / Smaller Icon</span>
        </Row>
        <Row label="Corner curve" t={t}>
          <Slider t={t} min={0} max={0.5} step={0.01} value={d.radius} onChange={(v) => set(["radius"], v)} ends={["Square", "Round"]} />
        </Row>
        <Row label="Space between icons" t={t}>
          <Slider t={t} min={0.05} max={0.7} step={0.01} value={d.gap} onChange={(v) => set(["gap"], v)} ends={["Tight", "Airy"]} />
        </Row>
        <Row label="Padding" t={t}>
          <Slider t={t} min={0.1} max={0.5} step={0.01} value={d.padding} onChange={(v) => set(["padding"], v)} ends={["Slim", "Roomy"]} />
        </Row>
        <Row label="Distance from screen edge" t={t} disabled={d.style === "attached" || d.style === "bar"}>
          <Slider t={t} min={0} max={3} step={0.05} value={d.edgeMarginVh} onChange={(v) => set(["edgeMarginVh"], v)} ends={["Flush", "Floating"]} />
        </Row>
      </Card>
      <SectionTitle t={t}>Magnification</SectionTitle>
      <Card t={t}>
        <Row label="Strength" t={t} disabled={!d.magnification.enabled}>
          <Slider t={t} min={1.05} max={2} step={0.01} value={d.magnification.scale} onChange={(v) => set(["magnification", "scale"], v)} ends={["Subtle", "Large"]} />
        </Row>
        <Row label="Reach" t={t} disabled={!d.magnification.enabled}>
          <Slider t={t} min={0.8} max={3} step={0.05} value={d.magnification.range} onChange={(v) => set(["magnification", "range"], v)} ends={["Narrow", "Wide"]} />
        </Row>
      </Card>
      <SectionTitle t={t}>What it shows</SectionTitle>
      <Card t={t}>
        <Row label="Bounce when opening apps" t={t}>
          <Toggle value={d.bounce} onChange={(v) => set(["bounce"], v)} />
        </Row>
        <Row label="Show which apps are open" t={t}>
          <Toggle value={d.showRunningDots} onChange={(v) => set(["showRunningDots"], v)} />
        </Row>
        <Row label="Mark under open apps" hint="The line is longer under the app you are using." t={t} disabled={!d.showRunningDots}>
          <Segmented t={t} value={d.mark} options={[["dot", "Dot"], ["line", "Line"]]} onChange={(v) => set(["mark"], v)} />
        </Row>
        <Row label={`Show ${APP_NAME} in the Dock`} hint={`Click for these Settings; right-click to turn ${APP_NAME} off.`} t={t}>
          <Toggle value={d.showUiSystem} onChange={(v) => set(["showUiSystem"], v)} />
        </Row>
        <Row label="Show the Recycle Bin" t={t}>
          <Toggle value={d.showTrash} onChange={(v) => set(["showTrash"], v)} />
        </Row>
        <Row label="Show a divider before the Recycle Bin" t={t} disabled={!d.showTrash}>
          <Toggle value={d.showSeparator} onChange={(v) => set(["showSeparator"], v)} />
        </Row>
      </Card>
      </Advanced>
    </>
  );
}

/** The bar as it is set now, small: drawn, with the time of now and no names of
 *  what is really open. */
function TopBarPreview({ s, dark }: { s: S; dark: boolean }) {
  const b = s.topbar;
  const now = useClock(b.clock.showSeconds);
  const off = b.mode === "hidden" || b.mode === "island";
  const day = [b.clock.showWeekday && now.toLocaleDateString(undefined, { weekday: "short" }), b.clock.showDate && `${now.getDate()} ${now.toLocaleDateString(undefined, { month: "short" })}`].filter(Boolean).join(" ");
  const time = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: b.clock.showSeconds ? "2-digit" : undefined });
  const own = b.look === "window";
  const signs = barItems(b).flatMap((i): IconName[] => ({ notifications: ["alerts"], bluetooth: ["bluetooth"], volume: ["volume"], wifi: ["wifi"], battery: ["battery"], controlCenter: ["controls"] } as Partial<Record<string, IconName[]>>)[i] ?? []);
  return (
    <div aria-hidden data-preview="topbar" className="relative mb-[12px] h-[64px] overflow-hidden soft-13" style={{ background: dark ? "linear-gradient(135deg,#27405f,#4a2f5e)" : "linear-gradient(135deg,#9cc4ea,#e3b6cf)" }}>
      <div
        className="absolute inset-x-0 top-0 flex h-[26px] items-center gap-[10px] px-[12px] text-[11.5px] transition-[transform,opacity] duration-300"
        style={{ color: dark ? "#fff" : "rgba(0,0,0,.86)", background: b.background ? (dark ? "rgba(28,28,30,.5)" : "rgba(246,246,248,.62)") : undefined, transform: b.away.on || off ? "translateY(-20px)" : "none", opacity: off ? 0 : b.away.on ? 0.55 : 1 }}
      >
        <Glyph size={13} />
        {own
          ? b.window.tabs && ["Notes", "Files"].map((n, i) => <span key={n} className="flex items-center gap-[5px] soft-6 px-[6px] py-[2px]" style={{ background: i ? undefined : dark ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.12)", fontWeight: i ? 500 : 700 }}><span className="size-[11px] soft-4" style={{ background: i ? "#3b8cff" : "#ffb52e" }} />{n}</span>)
          : b.showAppName && <span className="font-bold">Notes</span>}
        {(own || b.mode !== "left") && <span className="flex-1" />}
        {b.showUiSystem && <Icon name="power" size={13} />}
        {signs.map((n) => <Icon key={n} name={n} size={13} />)}
        <span className="whitespace-nowrap font-medium tabular-nums">{day} {time}</span>
      </div>
      <span className="absolute bottom-[8px] left-1/2 -translate-x-1/2 whitespace-nowrap text-[11.5px]" style={{ color: dark ? "rgba(255,255,255,.8)" : "rgba(0,0,0,.72)" }}>{off ? "Off" : b.away.on ? "Hidden: it comes from the top edge" : ""}</span>
    </div>
  );
}

function TopBarPage({ s, t, dark }: { s: S; t: Theme; dark: boolean }) {
  const b = s.topbar;
  const set = (k: string[], v: unknown) => setOverride(["topbar", ...k], v);
  const mode = b.mode === "island" ? "hidden" : b.mode;
  return (
    <>
      <Header title="Top Bar" t={t}>
        The bar across the top with the active app, status icons and the clock.
      </Header>
      <TopBarPreview s={s} dark={dark} />
      <Card t={t}>
        <Row label="Top bar on the screen" hint={b.away.on ? "Hidden. Rest the cursor at the top edge and it comes (the top centre belongs to the notch); it goes when the cursor has left. After Off or Ctrl+Alt+Shift+R it is always back." : "Hide: it slides away, and comes when the cursor rests at the top edge."} t={t} disabled={mode === "hidden"}>
          <Segmented t={t} value={b.away.on ? "hide" : "show"} options={[["show", "Show"], ["hide", "Hide"]]} onChange={(v) => set(["away", "on"], v === "hide")} />
        </Row>
        <Row label="Top bar style" hint={b.look === "window" ? "Open apps as tabs at the left. Drag tabs and signs where you want them." : "The app in front at the left, icons at the right."} t={t} disabled={mode === "hidden"}>
          <Segmented t={t} value={b.look} options={[["plain", "Plain"], ["window", NAMES.macBar]]} onChange={(v) => set(["look"], v)} />
        </Row>
        {b.look === "window" && (
          <>
            <Row label="Arrange the bar" hint="The bar itself opens for it: drag, take away with the minus, and Done." t={t} disabled={mode === "hidden"}>
              <Button t={t} onClick={() => void ipc.broadcast("topbar-edit", true)}>Arrange</Button>
            </Row>
            <Row label="Tabs of open apps" t={t} disabled={mode === "hidden"}>
              <Toggle value={b.window.tabs} onChange={(v) => set(["window", "tabs"], v)} />
            </Row>
          </>
        )}
        <Row label="Layout" t={t}>
          <Segmented
            t={t}
            value={b.look === "window" && mode === "left" ? "macbook" : mode}
            options={b.look === "window" ? [["macbook", "Full width"], ["hidden", "Off"]] : [["macbook", "Full width"], ["left", "Left"], ["hidden", "Off"]]}
            onChange={(v) => set(["mode"], v)}
          />
        </Row>
        <Row label="Show the active app's name" t={t} disabled={mode === "hidden" || b.look === "window"}>
          <Toggle value={b.showAppName} onChange={(v) => set(["showAppName"], v)} />
        </Row>
        <Row label="Show top bar background" hint="Frosted glass behind the bar on the desktop too. Off: clear over the desktop, frosted over windows." t={t} disabled={mode === "hidden"}>
          <Toggle value={b.background} onChange={(v) => set(["background"], v)} />
        </Row>
        <Row label="Show seconds" t={t}>
          <Toggle value={b.clock.showSeconds} onChange={(v) => set(["clock", "showSeconds"], v)} />
        </Row>
        <Row
          label="Notification Center from the right edge"
          hint={s.dock.position === "right" ? "Off while the dock is on the right." : "Rest the cursor at the right edge: notifications, calendar, clocks, Now Playing. Move away to close."}
          t={t}
          disabled={s.dock.position === "right"}
        >
          <Toggle value={s.reveal.rightEdge} onChange={(v) => setOverride(["reveal", "rightEdge"], v)} />
        </Row>
      </Card>
      <Tip t={t}>Right-click an empty part of the bar for its quick settings. Its icons, and all that drops down from it, are under Drop-downs, above.</Tip>
      <Advanced t={t}>
      <SectionTitle t={t}>Showing and hiding</SectionTitle>
      <Card t={t}>
        <Row label="How near the edge to rest" hint={`${s.reveal.zonePx} px from the edge, at any scaling. Corners stay free.`} t={t}>
          <Slider t={t} min={2} max={20} step={1} value={s.reveal.zonePx} onChange={(v) => setOverride(["reveal", "zonePx"], v)} ends={["2 px", "20 px"]} />
        </Row>
        <Row label="Wait before the top bar comes" hint={`${(s.reveal.topbarDelayMs / 1000).toFixed(2)} s at the top edge.`} t={t} disabled={mode === "hidden"}>
          <Slider t={t} min={0} max={1500} step={25} value={s.reveal.topbarDelayMs} onChange={(v) => setOverride(["reveal", "topbarDelayMs"], v)} ends={["Now", "1.5 s"]} />
        </Row>
        <Row label="Wait before the desktops drop down" hint={`${(s.reveal.desktopsDelayMs / 1000).toFixed(2)} s longer.`} t={t} disabled={mode !== "macbook"}>
          <Slider t={t} min={100} max={2000} step={50} value={s.reveal.desktopsDelayMs} onChange={(v) => setOverride(["reveal", "desktopsDelayMs"], v)} ends={["Soon", "2 s"]} />
        </Row>
        <Row label="Wait before the dock comes" hint={`${(s.reveal.dockDelayMs / 1000).toFixed(2)} s at its edge; the top bar comes with it.`} t={t}>
          <Slider t={t} min={0} max={1000} step={25} value={s.reveal.dockDelayMs} onChange={(v) => setOverride(["reveal", "dockDelayMs"], v)} ends={["Now", "1 s"]} />
        </Row>
        <Row label="Hide again after the cursor leaves" hint={`After ${(s.reveal.hideDelayMs / 1000).toFixed(2)} s, when it came out over a window.`} t={t}>
          <Slider t={t} min={100} max={1500} step={50} value={s.reveal.hideDelayMs} onChange={(v) => setOverride(["reveal", "hideDelayMs"], v)} ends={["Quick", "1.5 s"]} />
        </Row>
        <Row label="A hidden bar goes after" hint={`${((b.away.on ? b.away.leave : s.dock.away.leave) / 1000).toFixed(2)} s without the cursor, for the top bar and the dock.`} t={t} disabled={!b.away.on && !s.dock.away.on}>
          <Slider t={t} min={200} max={2000} step={50} value={b.away.on ? b.away.leave : s.dock.away.leave} onChange={(v) => { void set(["away", "leave"], v); void setOverride(["dock", "away", "leave"], v); }} ends={["Quick", "2 s"]} />
        </Row>
        <Row label="Wait before it comes out" hint={`${(s.reveal.rightEdgeMs / 1000).toFixed(2)} s.`} t={t} disabled={!s.reveal.rightEdge || s.dock.position === "right"}>
          <Slider t={t} min={100} max={1500} step={50} value={s.reveal.rightEdgeMs} onChange={(v) => setOverride(["reveal", "rightEdgeMs"], v)} ends={["Soon", "1.5 s"]} />
        </Row>
      </Card>
      <SectionTitle t={t}>Desktops</SectionTitle>
      <Card t={t}>
        {!STORE && (
          <>
        <Row label="Grab the desktop to switch desktops" hint="On the empty desktop, hold the left or right button still, then drag left or right. Quick clicks and the right-click menu work as always." t={t}>
          <Toggle value={s.gestures.grabDesktop} onChange={(v) => setOverride(["gestures", "grabDesktop"], v)} />
        </Row>
        <Row label="Hold before the hand appears" hint={`${(s.gestures.holdMs / 1000).toFixed(2)} s.`} t={t} disabled={!s.gestures.grabDesktop}>
          <Slider t={t} min={200} max={1000} step={50} value={s.gestures.holdMs} onChange={(v) => setOverride(["gestures", "holdMs"], v)} ends={["Short", "1 s"]} />
        </Row>
          </>
        )}
      </Card>
      <SectionTitle t={t}>Clock and icon</SectionTitle>
      <Card t={t}>
        <Row label="Show the day of the week" t={t}>
          <Toggle value={b.clock.showWeekday} onChange={(v) => set(["clock", "showWeekday"], v)} />
        </Row>
        <Row label="Show the date" t={t}>
          <Toggle value={b.clock.showDate} onChange={(v) => set(["clock", "showDate"], v)} />
        </Row>
        <Row label="Shadow under text" hint="Keeps text readable on light wallpapers." t={t} disabled={mode === "hidden"}>
          <Toggle value={b.textShadow} onChange={(v) => set(["textShadow"], v)} />
        </Row>
        <Row label={`Show the ${APP_NAME} icon`} hint="A menu with these Settings and the Off switch, at the left of the status icons." t={t} disabled={mode === "hidden"}>
          <Toggle value={b.showUiSystem} onChange={(v) => set(["showUiSystem"], v)} />
        </Row>
      </Card>
      </Advanced>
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
                  style={{ background: hex, boxShadow: sel ? `0 0 0 2px ${t.card}, 0 0 0 4px ${hex}` : "inset 0 0 0 var(--hair) rgba(0,0,0,.2)" }}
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
        <Row label="Increase contrast" hint={`Thicker glass, brighter edges and darker secondary text in ${APP_NAME}.`} t={t}>
          <Toggle value={a.increaseContrast} onChange={(v) => set("increaseContrast", v)} />
        </Row>
        <Row label="Reduce transparency" hint={`${APP_NAME}'s glass becomes nearly solid.`} t={t}>
          <Toggle value={a.reduceTransparency} onChange={(v) => set("reduceTransparency", v)} />
        </Row>
        <Row label="Show more than colour" hint="Switches also show on and off with a mark, not only with colour." t={t}>
          <Toggle value={a.differentiateWithoutColor} onChange={(v) => set("differentiateWithoutColor", v)} />
        </Row>
        <Row label="Reduce motion" hint="On the Animations page." t={t}>
          <Toggle value={s.animations.reduceMotion} onChange={(v) => setOverride(["animations", "reduceMotion"], v)} />
        </Row>
      </Card>
      <p className="mt-[10px] px-[4px] text-[11.5px] leading-[1.4]" style={{ color: t.secondary }}>
        These change only {APP_NAME}. Windows' own theme, contrast and transparency stay as you set them in Windows.
      </p>
    </>
  );
}

export const CORNER_ACTIONS: [HotCorner, string][] = [
  ["none", "Nothing"],
  ["screensaver", "Screen saver"],
  ["start", "Start menu"],
  ["app-grid", "App grid"],
  ["overview", "Window overview"],
  ["task-view", "Windows Task View"],
  ["desktop", "Show desktop"],
  ["notifications", "Notification Centre"],
  ["controls", "Controls"],
  ["strip", "Desktops strip"],
  ["lock", "Lock screen"],
  ["sleep", "Sleep (asks first)"],
];

/** A corner's action: a pop-up button on frosted glass over the little screen. */
function CornerPick({ value, onChange, label, dark }: { value: HotCorner; onChange: (v: HotCorner) => void; label: string; dark: boolean }) {
  return (
    <select
      value={value}
      aria-label={label}
      title={label}
      onChange={(e) => onChange(e.target.value as HotCorner)}
      className="h-[26px] w-full min-w-0 truncate soft-8 px-[6px] text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-white"
      style={{ background: dark ? "rgba(28,28,32,.78)" : "rgba(255,255,255,.86)", color: dark ? "#fff" : "#111", boxShadow: "var(--lift-1), inset 0 0 0 var(--hair) rgba(255,255,255,.35)", backdropFilter: "blur(8px)" }}
    >
      {CORNER_ACTIONS.map(([v, name]) => (
        <option key={v} value={v} style={{ color: "#111", background: "#fff" }}>
          {name}
        </option>
      ))}
    </select>
  );
}

const CORNERS = [
  ["tl", "Top left"],
  ["tr", "Top right"],
  ["bl", "Bottom left"],
  ["br", "Bottom right"],
] as const;

/** A small screen with the four menus in its corners (as macOS's Hot Corners
 *  sheet). It scales with the window: the menus take at most half its width
 *  each, so the page never needs to scroll sideways. */
/** The side panel: its edge, its quick actions and its app shortcuts. */
function SidePage({ live, t }: { live: Live; t: Theme }) {
  const c = live.chosen.side;
  const on = isOn(live.config.modules, "sidePanel");
  const set = (k: string, v: unknown) => void setOverride(["side", k], v);
  const mine = quickList(c.quick).filter(forSide);
  const apps = sideApps(c.apps);
  return (
    <>
      <Header title="Side Panel" t={t}>
        A small dot in the middle of a screen edge. Click it and a panel comes out: sound, light, quick actions and the apps you add. It takes no room on the screen.
      </Header>
      <Card t={t}>
        <Row label="Use the side panel" hint={c.edge === "right" ? "The right-edge panel then opens from the upper part of that edge." : undefined} t={t}>
          <Toggle value={on} onChange={(v) => void ipc.setConfig({ modules: { sidePanel: { enabled: v } } })} />
        </Row>
        <Row label="Screen edge" hint="A dock on the same edge keeps it; the panel then takes the other one." t={t}>
          <Segmented value={c.edge} options={[["left", "Left"], ["right", "Right"]]} onChange={(v) => set("edge", v)} t={t} />
        </Row>
        <Row label="The dot" hint={c.show === "hide" ? "It comes when the pointer rests at the middle of the edge." : undefined} t={t}>
          <Segmented value={c.show} options={[["always", "Show"], ["hide", "Hide"]]} onChange={(v) => set("show", v)} t={t} />
        </Row>
        <Row label="Width of the panel" t={t}>
          <Slider value={c.width} min={220} max={360} step={10} onChange={(v) => set("width", v)} ends={["Narrow", "Wide"]} t={t} />
        </Row>
      </Card>
      <SectionTitle t={t}>Quick actions</SectionTitle>
      <Card t={t}>
        <div className="flex flex-wrap gap-[6px] p-[12px]">
          {QUICK.filter((q) => forSide(q) && q.group !== "Settings pages" && q.group !== "Modules").map((q) => {
            const chosen = mine.some((x) => x.id === q.id);
            return (
              <button key={q.id} type="button" aria-pressed={chosen} disabled={!chosen && mine.length >= QUICK_MAX} onClick={() => set("quick", (chosen ? mine.filter((x) => x.id !== q.id) : [...mine, q]).map((x) => x.id))} className="flex h-[30px] items-center gap-[7px] rounded-full px-[12px] text-[12.5px] outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] disabled:opacity-40" style={{ background: chosen ? "var(--uis-accent-fill)" : t.button, color: chosen ? "#fff" : t.text }}>
                <Icon name={q.icon} size={14} fill={chosen} />
                {q.label}
              </button>
            );
          })}
        </div>
      </Card>
      <SectionTitle t={t}>Apps</SectionTitle>
      <Card t={t}>
        <Row label="App shortcuts" hint={apps.length ? apps.map((a) => a.name).join(", ") : "None yet. Add them in the panel itself, with the plus."} t={t}>
          {apps.length > 0 && <LinkButton t={t} onClick={() => set("apps", [])}>Remove all</LinkButton>}
        </Row>
      </Card>
    </>
  );
}

/** The status wings: what is on which pill, and when they are there. */
function WingsPage({ live, t, dark }: { live: Live; t: Theme; dark: boolean }) {
  const w = live.chosen.wings;
  const on = isOn(live.config.modules, "statusWings");
  const set = (k: string, v: unknown) => void setOverride(["wings", k], v);
  const shown = sides(w);
  const ink = dark ? "#fff" : "rgba(0,0,0,.85)";
  return (
    <>
      <Header title="Status Wings" t={t}>
        Two slim pills of glass beside the notch, near it but not part of it. Each sign can be clicked; everything around the pills lets clicks through.
      </Header>
      <Card t={t}>
        <Row label="Use the status wings" hint="Beside every type of notch. Without the notch they stand at the top centre." t={t}>
          <Toggle value={on} onChange={(v) => void ipc.setConfig({ modules: { statusWings: { enabled: v } } })} />
        </Row>
        <div aria-hidden className="m-[12px] flex h-[72px] items-start justify-center overflow-hidden soft-13 pt-[14px]" style={{ background: "linear-gradient(135deg, var(--uis-accent), #5E5CE6 60%, #BF5AF2)", gap: w.gap, opacity: on ? 1 : 0.55, color: ink }}>
          {shown.map((list, i) => (
            <Fragment key={i}>
              {i === 1 && <span className="h-[28px] w-[86px] rounded-full bg-black" />}
              <span className="flex items-center gap-[10px] rounded-full px-[12px]" style={{ height: 26 * w.size, background: dark ? "rgba(30,30,36,.5)" : "rgba(250,250,253,.62)", boxShadow: `inset 0 0 0 var(--line) ${dark ? "rgba(255,255,255,.2)" : "rgba(255,255,255,.8)"}`, visibility: list.length ? undefined : "hidden" }}>
                {list.map((id) => <Icon key={id} name={SIGNS.find((x) => x.id === id)!.icon} size={14 * w.size} />)}
              </span>
            </Fragment>
          ))}
        </div>
        <Row label="Show them" t={t}>
          <Segmented value={w.show} options={[["auto", "With the notch"], ["always", "Always"], ["hide", "At the top edge"]]} onChange={(v) => set("show", v)} t={t} />
        </Row>
        <Row label="Size of the pills" t={t}>
          <Slider value={w.size} min={0.85} max={1.25} step={0.05} onChange={(v) => set("size", v)} ends={["Small", "Large"]} t={t} />
        </Row>
        <Row label="Gap to the notch" t={t}>
          <Slider value={w.gap} min={4} max={40} step={1} onChange={(v) => set("gap", v)} ends={["Near", "Far"]} t={t} />
        </Row>
      </Card>
      <SectionTitle t={t}>What is on them</SectionTitle>
      <Card t={t}>
        {SIGNS.map((x) => {
          const side = shown[0].includes(x.id) ? "left" : shown[1].includes(x.id) ? "right" : "off";
          return (
            <Row key={x.id} label={x.label} hint={x.hint} t={t}>
              <Segmented value={side} options={[["left", "Left"], ["off", "Off"], ["right", "Right"]]} onChange={(v) => void ipc.setConfig({ overrides: { wings: put(w, x.id, v === "off" ? null : v) } })} t={t} />
            </Row>
          );
        })}
      </Card>
    </>
  );
}

/** The app grid: where it opens from and how it looks. */
function GridPage({ live, t }: { live: Live; t: Theme }) {
  const g = live.chosen.appGrid;
  const on = isOn(live.config.modules, "appGrid");
  const set = (k: string, v: unknown) => void setOverride(["appGrid", k], v);
  const [key, setKey] = useState<{ hotkey: string; registered: boolean } | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => void ipc.gridState().then(setKey).catch(() => {}), 400);
    return () => window.clearTimeout(id);
  }, [on, g.hotkey]);
  const taken = on && !!g.hotkey && key?.hotkey === g.hotkey && !key.registered;
  return (
    <>
      <Header title="App Grid" t={t}>
        Every app of your Start menu on pages of large icons. Type to search, swipe or scroll for the next page.
      </Header>
      <Card t={t}>
        <Row label="Use the app grid" hint="Opens from the nine dots of the floating dock, the top bar's Windows sign, a hot corner, or a shortcut." t={t}>
          <Toggle value={on} onChange={(v) => void ipc.setConfig({ modules: { appGrid: { enabled: v } } })} />
        </Row>
        <Row label="Show it" t={t}>
          <Segmented value={g.mode} options={[["box", "In a box"], ["full", "Whole screen"]]} onChange={(v) => set("mode", v)} t={t} />
        </Row>
        <Row label="App icon size" t={t}>
          <Slider value={g.size} min={0.8} max={1.25} step={0.05} onChange={(v) => set("size", v)} ends={["Small", "Large"]} t={t} />
        </Row>
        {on && (
          <Row label="Try it" t={t}>
            <LinkButton t={t} onClick={() => void ipc.gridOpen()}>Open the app grid</LinkButton>
          </Row>
        )}
      </Card>
      <SectionTitle t={t}>Where it opens from</SectionTitle>
      <Card t={t}>
        <Row label="The top bar's Windows sign" hint="Off: the sign opens Windows' own Start menu, as before." t={t}>
          <Toggle value={g.sign} onChange={(v) => set("sign", v)} />
        </Row>
        <Row label="A hot corner" hint="Pick “App grid” for a corner." t={t}>
          <LinkButton t={t} onClick={() => void ipc.settingsJump("corners", "")}>Hot Corners…</LinkButton>
        </Row>
        <Row label="Shortcut" hint={taken ? "Another app uses this key now. Choose another." : "The Windows key and the Start button stay Windows' own: apps have no supported way to take them over."} t={t}>
          <select
            value={g.hotkey}
            aria-label="Shortcut"
            onChange={(e) => set("hotkey", e.target.value)}
            className="h-[28px] soft-8 px-[8px] text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
            style={{ background: t.button, color: t.text, boxShadow: `inset 0 var(--line) 0 ${t.edge}` }}
          >
            {[["", "None"], ["alt+space", "Alt+Space"], ["ctrl+space", "Ctrl+Space"], ["ctrl+alt+space", "Ctrl+Alt+Space"], ["ctrl+shift+space", "Ctrl+Shift+Space"]].map(([v, name]) => (
              <option key={v} value={v} style={{ color: "#111", background: "#fff" }}>{name}</option>
            ))}
          </select>
        </Row>
      </Card>
    </>
  );
}

function CornersPage({ live, t }: { live: Live; t: Theme }) {
  // What was picked, not what happens now: with the module off nothing happens,
  // and every corner said "Nothing" whatever one picked.
  const c = live.chosen.hotCorners;
  const modules = live.config.modules;
  const on = isOn(modules, "hotCorners");
  /** An action picked is an action wanted: what it needs comes on with it. */
  const pick = (k: string, v: HotCorner) => {
    const need = CORNER_NEEDS[v];
    void ipc.setConfig({
      overrides: { hotCorners: { [k]: v } },
      ...(v === "none" ? {} : { modules: { hotCorners: { enabled: true }, ...(need ? { [need]: { enabled: true } } : {}) } }),
    });
  };
  const waiting = on ? CORNERS.flatMap(([k, name]) => { const missing = cornerMissing(c[k], modules); return missing.length ? [{ k, name, missing }] : []; }) : [];
  const set = (k: string, v: unknown) => setOverride(["hotCorners", k], v);
  const dark = document.documentElement.dataset.theme !== "light";
  return (
    <>
      <Header title="Hot Corners" t={t}>
        Rest the pointer in a corner of the screen to start an action.
      </Header>
      <Card t={t}>
        <Row label="Use hot corners" hint={on ? undefined : "Off: nothing happens in a corner. Picking an action turns them on."} t={t}>
          <Toggle value={on} onChange={(v) => void ipc.setConfig({ modules: { hotCorners: { enabled: v } } })} />
        </Row>
        <div className="p-[12px]">
          <div
            className="relative mx-auto w-full max-w-[480px] overflow-hidden soft-13"
            style={{ aspectRatio: "16 / 10", minHeight: 168, background: "linear-gradient(135deg, var(--uis-accent), #5E5CE6 60%, #BF5AF2)", boxShadow: `inset 0 0 0 var(--line) ${t.divider}, var(--lift-2)` }}
          >
            <div className="absolute inset-x-0 top-0 h-[7px] bg-white/40" />
            <div className="absolute bottom-[7px] left-1/2 h-[12px] w-[34%] -translate-x-1/2 soft-6 bg-white/40" />
            {CORNERS.map(([k, name]) => (
              <div
                key={k}
                className="absolute w-[calc(50%-20px)] max-w-[180px]"
                style={{ [k[0] === "t" ? "top" : "bottom"]: k[0] === "t" ? 16 : 26, [k[1] === "l" ? "left" : "right"]: 12 }}
              >
                <CornerPick value={c[k]} onChange={(v) => pick(k, v)} label={`${name} corner`} dark={dark} />
              </div>
            ))}
            {CORNERS.map(([k]) => (
              <div
                key={`dot-${k}`}
                aria-hidden
                className={`absolute size-[9px] rounded-full ${k[0] === "t" ? "top-[2px]" : "bottom-[2px]"} ${k[1] === "l" ? "left-[2px]" : "right-[2px]"}`}
                style={{ background: !on || c[k] === "none" ? "transparent" : "#fff", boxShadow: !on || c[k] === "none" ? "none" : "0 0 6px rgba(255,255,255,.9)" }}
              />
            ))}
          </div>
        </div>
        {waiting.map(({ k, name, missing }) => (
          <Row key={k} label={name + ": " + CORNER_ACTIONS.find(([v]) => v === c[k])![1]} hint={`Needs ${missing.map((m) => m.name).join(" and ")}, which ${missing.length > 1 ? "are" : "is"} off.`} t={t}>
            <Button t={t} onClick={() => void ipc.setConfig({ modules: Object.fromEntries(missing.map((m) => [m.id, { enabled: true }])) })}>
              Turn on
            </Button>
          </Row>
        ))}
      </Card>
      <Card t={t}>
        <Row label="Screen saver: require password" hint="Ending the screen saver locks Windows (its own lock screen and sign-in). Your PC still turns the screen off and sleeps on its usual timers." t={t}>
          <Toggle value={c.lockSaver} onChange={(v) => set("lockSaver", v)} />
        </Row>
      </Card>
      <Advanced t={t}>
        <Card t={t}>
        <Row label="Rest time" hint={`${(c.delayMs / 1000).toFixed(2)} s in the corner. Sleep waits one more second and shows how to cancel.`} t={t}>
          <Slider t={t} min={200} max={1500} step={50} value={c.delayMs} onChange={(v) => set("delayMs", v)} ends={["Short", "Long"]} />
        </Row>
        <Row label="When corners stay quiet" hint="While a mouse button is held (dragging or selecting), while a full-screen app or game runs, and where two screens meet. Each corner acts once per visit." t={t} />
        </Card>
      </Advanced>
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

const SCENES: [string, string][] = [["aurora", "Aurora"], ["silk", "Silk"], ["waves", "Dunes"], ["drift", "Drift"], ["mist", "Mist"]];

const length = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** One background to choose: its still, its name, a ring while it is the one. */
function WallTile({ name, hint, still, on, onPick, onRemove, t }: { name: string; hint?: string; still: string | null; on: boolean; onPick: () => void; onRemove?: () => void; t: Theme }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = window.setTimeout(() => setSure(false), 3000);
    return () => window.clearTimeout(timer);
  }, [sure]);
  return (
    <div className="min-w-0">
      <button type="button" aria-pressed={on} onClick={onPick} aria-label={name} className="block w-full soft-10 p-[3px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ boxShadow: on ? "0 0 0 2px var(--uis-accent)" : undefined }}>
        <span className="block aspect-video overflow-hidden soft-10" style={{ background: t.field, boxShadow: `inset 0 0 0 var(--line) ${t.divider}` }}>
          {still && <img src={still} alt="" draggable={false} className="block size-full object-cover" />}
        </span>
      </button>
      <div className="flex min-h-[24px] items-center gap-[6px] px-[5px] pt-[3px]">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-medium">{name}</span>
          {hint && (
            <span className="block truncate text-[11.5px]" style={{ color: t.secondary }}>
              {hint}
            </span>
          )}
        </span>
        {onRemove && (
          <button type="button" onClick={() => (sure ? onRemove() : setSure(true))} className="h-[22px] shrink-0 soft-6 px-[8px] text-[11.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ background: t.button }}>
            {sure ? "Remove?" : "Remove"}
          </button>
        )}
      </div>
    </div>
  );
}

function WallpaperPage({ live, t, dark }: { live: Live; t: Theme; dark: boolean }) {
  const w = live.settings.wallpaper;
  const on = isOn(live.config.modules, "wallpaper");
  const set = (patch: Partial<S["wallpaper"]>) => void ipc.setConfig({ overrides: { wallpaper: patch } });
  const [st, setSt] = useState<WallpaperState | null>(null);
  const [stills, setStills] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const video = w.source.startsWith("video:");
  // A video just added: ask what it is for before anything shows it.
  const [fresh, setFresh] = useState<{ v: WallVideo; desktop: boolean; saver: boolean; lock: boolean } | null>(null);
  const saverReady = isActive(live.config.modules, "screensaver");

  const load = () => void ipc.wallpaperState().then(setSt).catch(() => {});
  useEffect(() => {
    load();
    const offs = [onEvent("wallpaper-changed", load), onEvent<number>("wallpaper-progress", (p) => setAdding((a) => (a === null ? a : p)))];
    return () => offs.forEach((o) => void o.then((f) => f()));
  }, []);
  // Drawn by the same code as the real thing, in the colours chosen.
  const colours = w.colors.join();
  useEffect(() => {
    let alive = true;
    void (async () => {
      for (const [id] of SCENES) {
        const url = await ipc.wallpaperPreview(id, id === w.source ? w.colors : [], !dark).catch(() => "");
        if (!alive) return;
        setStills((s) => ({ ...s, [id]: url }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [w.source, colours, dark]);

  const add = async (path: string | null) => {
    if (adding !== null) return;
    setError(null);
    setAdding(0);
    try {
      const v = await ipc.wallpaperAdd(path, w.maxHeight, w.maxFps);
      if (v) setFresh({ v, desktop: true, saver: false, lock: false });
    } catch (e) {
      if (e !== "Stopped.") setError(String(e));
    } finally {
      setAdding(null);
      load();
    }
  };
  const adder = useRef(add);
  adder.current = add;
  useEffect(() => {
    if (DEMO) return;
    const off = getCurrentWebview().onDragDropEvent((e) => {
      const k = e.payload.type;
      setOver(k === "enter" || k === "over");
      if (k === "drop" && e.payload.paths[0]) void adder.current(e.payload.paths[0]);
    });
    return () => void off.then((f) => f()).catch(() => {});
  }, []);

  return (
    <>
      <Header title="Live Wallpaper" t={t}>
        A moving background behind your desktop icons. The wallpaper you chose in Windows stays set and is there again the moment this is off.
      </Header>
      <Card t={t}>
        <Row label="Use the live wallpaper" hint="Off by default. Your icons and clicks work as always." t={t}>
          <Toggle value={on} onChange={(v) => void ipc.setConfig({ modules: { wallpaper: { enabled: v } } })} />
        </Row>
      </Card>
      {(error || (on && st?.problem)) && (
        <p role="alert" className="mt-[10px] soft-10 px-[14px] py-[9px] text-[12.5px] leading-[1.45]" style={{ background: t.field }}>
          {error ?? st?.problem}
        </p>
      )}
      {fresh && (
        <Card t={t}>
          <Row label={`Use “${fresh.v.name}” for`} t={t}>
            <span className="flex flex-wrap items-center justify-end gap-x-[14px] gap-y-[6px]">
              {(
                [
                  ["desktop", "Desktop background", true],
                  ["saver", "Screen saver", saverReady],
                  ["lock", "Lock screen (a still)", true],
                ] as const
              ).map(([k, name, can]) => (
                <label key={k} className="flex items-center gap-[6px] text-[12.5px]" style={{ opacity: can ? 1 : 0.5 }}>
                  <input type="checkbox" disabled={!can} checked={fresh[k]} onChange={(e) => setFresh({ ...fresh, [k]: e.target.checked })} className="size-[14px] accent-[var(--uis-accent)]" />
                  {name}
                </label>
              ))}
              <LinkButton t={t} onClick={() => setFresh(null)}>
                Not now
              </LinkButton>
              <Button
                t={t}
                disabled={!fresh.desktop && !fresh.saver && !fresh.lock}
                onClick={() => {
                  void ipc.setConfig({ modules: { wallpaper: { enabled: true } }, overrides: { wallpaper: { source: `video:${fresh.v.id}`, desktop: fresh.desktop, saver: fresh.saver, lock: fresh.lock } } });
                  setFresh(null);
                }}
              >
                Use it
              </Button>
            </span>
          </Row>
        </Card>
      )}
      <SectionTitle t={t}>Backgrounds</SectionTitle>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-[8px]">
        {SCENES.map(([id, name]) => (
          <WallTile key={id} name={name} still={stills[id] || null} on={w.source === id} onPick={() => set({ source: id, colors: [] })} t={t} />
        ))}
      </div>
      <SectionTitle t={t}>Your videos</SectionTitle>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-[8px]">
        {st?.videos.map((v) => (
          <WallTile
            key={v.id}
            name={v.name}
            hint={`${v.width} × ${v.height} · ${length(v.seconds)}${v.lighter ? " · lighter copy" : ""}`}
            still={v.still ? fileUrl(v.still) : null}
            on={w.source === `video:${v.id}`}
            onPick={() => set({ source: `video:${v.id}` })}
            onRemove={w.source === `video:${v.id}` ? undefined : () => void ipc.wallpaperRemove(v.id).catch((e) => setError(String(e))).then(load)}
            t={t}
          />
        ))}
        <div className="p-[3px]">
          <button
            type="button"
            disabled={adding !== null}
            onClick={() => void add(null)}
            className="flex aspect-video w-full flex-col items-center justify-center gap-[4px] soft-10 border-[1.5px] border-dashed px-[8px] text-center text-[12.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
            style={{ borderColor: over ? "var(--uis-accent)" : t.divider, background: over ? t.button : "transparent", color: t.secondary }}
          >
            {adding === null ? (
              <>
                <span className="text-[13.5px]" style={{ color: t.text }}>
                  Add a video
                </span>
                or drop one here
              </>
            ) : (
              <>
                <span role="status">{adding >= 1 ? "Almost there…" : `Preparing… ${Math.round(adding * 100)} %`}</span>
                <span className="mt-[2px] block h-[4px] w-[80%] overflow-hidden rounded-full" style={{ background: t.field }}>
                  <span className="block h-full rounded-full bg-[var(--uis-accent)]" style={{ width: `${adding * 100}%` }} />
                </span>
              </>
            )}
          </button>
          {adding !== null && (
            <div className="pt-[4px] text-center">
              <LinkButton t={t} onClick={() => void ipc.wallpaperCancel()}>
                Stop
              </LinkButton>
            </div>
          )}
        </div>
      </div>
      <p className="mt-[6px] px-[4px] text-[11.5px] leading-[1.45]" style={{ color: t.secondary }}>
        We keep a copy of our own. Your file is only read: never moved, changed or deleted.
      </p>
      <SectionTitle t={t}>Where it shows</SectionTitle>
      <Card t={t}>
        <Row label="Desktop background" t={t}>
          <Toggle value={w.desktop} onChange={(v) => set({ desktop: v })} />
        </Row>
        <Row label="Screen saver" hint={saverReady ? "Behind the large clock, started from a hot corner." : "Needs the Screen saver and Hot Corners modules."} t={t} disabled={!saverReady}>
          <Toggle value={w.saver} onChange={(v) => set({ saver: v })} />
        </Row>
        <Row label="Still picture on the lock screen" hint="Windows shows nothing that moves there, so it is one still. Your picture from before is saved first and comes back when this is off." t={t}>
          <Toggle value={w.lock} onChange={(v) => set({ lock: v })} />
        </Row>
        <Row label="Displays" t={t}>
          <Segmented t={t} value={w.show} options={[["all", "All"], ["primary", "Main"]]} onChange={(v) => set({ show: v })} />
        </Row>
      </Card>
      <Advanced t={t}>
      {!video && (
        <>
          <SectionTitle t={t}>Colours and movement</SectionTitle>
          <Card t={t}>
            <Row label="Colours" hint={w.colors.length ? undefined : "The background's own."} t={t}>
              <span className="flex items-center gap-[8px]">
                {[0, 1, 2].map((i) => (
                  <Colour key={i} label={`Colour ${i + 1}`} value={w.colors[i] ?? ""} own={st?.colours[w.source]?.[i]} onChange={(v) => set({ colors: [0, 1, 2].map((k) => (k === i ? v : w.colors[k] ?? "")) })} t={t} />
                ))}
                {w.colors.length > 0 && (
                  <LinkButton t={t} onClick={() => set({ colors: [] })}>
                    Its own
                  </LinkButton>
                )}
              </span>
            </Row>
            <Row label="Movement" t={t}>
              <Slider t={t} value={w.speed} min={0.2} max={2.5} step={0.1} ends={["Calm", "Lively"]} onChange={(v) => set({ speed: v })} />
            </Row>
            <Row label="Smoothness" hint="30 pictures a second look the same for these slow scenes and use half the power." t={t}>
              <Segmented t={t} value={String(w.fps)} options={[["15", "15"], ["30", "30"], ["60", "60"]]} onChange={(v) => set({ fps: Number(v) })} />
            </Row>
            <Row label="Detail" t={t}>
              <Segmented t={t} value={w.detail} options={[["light", "Light"], ["auto", "Automatic"], ["full", "Full"]]} onChange={(v) => set({ detail: v })} />
            </Row>
          </Card>
        </>
      )}
      <SectionTitle t={t}>Video quality</SectionTitle>
      <Card t={t}>
        <Row label="Largest size" hint="Larger videos get a lighter copy when they are added." t={t}>
          <Segmented t={t} value={String(w.maxHeight)} options={[["1080", "1080p"], ["1440", "1440p"], ["2160", "4K"], ["0", "As it is"]]} onChange={(v) => set({ maxHeight: Number(v) })} />
        </Row>
        <Row label="Pictures a second" t={t}>
          <Segmented t={t} value={String(w.maxFps)} options={[["30", "30"], ["60", "60"], ["0", "As it is"]]} onChange={(v) => set({ maxFps: Number(v) })} />
        </Row>
        <Row label="Sound" hint="Silent unless you want to hear the video." t={t} disabled={!video}>
          <Toggle value={w.sound} onChange={(v) => set({ sound: v })} />
        </Row>
      </Card>
      <SectionTitle t={t}>When it rests</SectionTitle>
      <Card t={t}>
        <Row label="While windows cover it" hint="Also always while the screen is off or locked and with the energy saver. Resting costs nothing." t={t}>
          <Toggle value={w.pauseCovered} onChange={(v) => set({ pauseCovered: v })} />
        </Row>
        <Row label="On battery" t={t}>
          <Toggle value={w.pauseBattery} onChange={(v) => set({ pauseBattery: v })} />
        </Row>
      </Card>
      </Advanced>
    </>
  );
}

function AboutPage({ t, still }: { t: Theme; still: boolean }) {
  const [version, setVersion] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => void getVersion().then(setVersion), []);
  return (
    <>
      <div className="flex flex-col items-center pb-[6px] pt-[8px] text-center">
        <img src={livingLogo(still)} width={104} height={104} alt="" draggable={false} />
        <div className="mt-[6px] text-[24px] font-bold leading-none tracking-[-0.02em]">{APP_NAME}</div>
        <div className="mt-[6px] text-[12.5px]" style={{ color: t.secondary }}>
          Version {version}. Made by {MAKER}.
        </div>
      </div>
      <Card t={t}>
        <Row label="Your files are safe" hint={`Turning ${APP_NAME} off or uninstalling it never moves or deletes your own files or apps.`} t={t} />
        {STORE && (
          <Row label="Uninstall" hint={`In Windows, under Apps > Installed apps. Turn ${APP_NAME} off first and Windows is back as it was before it is removed.`} t={t}>
            <LinkButton t={t} onClick={() => void ipc.openSettingsPage("ms-settings:appsfeatures")}>
              Open Installed apps
            </LinkButton>
          </Row>
        )}
        {!STORE && <Row label="Uninstall" hint={`Removes ${APP_NAME} completely and puts Windows back as it was. Run it in PowerShell:`} t={t} />}
        {!STORE && <div className="flex items-center gap-[10px] px-[16px] pb-[14px]" style={{ borderColor: "transparent" }}>
          <code className="min-w-0 flex-1 select-text break-all soft-8 px-[10px] py-[7px] text-[11.5px]" style={{ background: t.field }}>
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
        </div>}
      </Card>
    </>
  );
}

// ------------------------------------------------------------------ parts

type Theme = typeof DARK;
const DARK = {
  dark: true,
  window: "transparent", sidebar: "rgba(255,255,255,.05)", card: "rgba(255,255,255,.075)", cardTop: "rgba(255,255,255,.11)", edge: "rgba(255,255,255,.14)", selected: "rgba(255,255,255,.2)", field: "rgba(255,255,255,.08)",
  divider: "rgba(255,255,255,.08)", text: "rgba(255,255,255,.92)", secondary: "rgba(255,255,255,.72)",
  switchOff: "rgba(255,255,255,.16)", knob: "#fff", button: "rgba(255,255,255,.14)",
};
const LIGHT: Theme = {
  dark: false,
  window: "transparent", sidebar: "rgba(255,255,255,.4)", card: "rgba(255,255,255,.66)", cardTop: "rgba(255,255,255,.85)", edge: "rgba(255,255,255,.9)", selected: "#fff", field: "rgba(0,0,0,.05)",
  divider: "rgba(0,0,0,.08)", text: "rgba(0,0,0,.88)", secondary: "rgba(0,0,0,.72)",
  switchOff: "rgba(0,0,0,.12)", knob: "#fff", button: "rgba(0,0,0,.06)",
};

function Header({ title, children, t }: { title: string; children: ReactNode; t: Theme }) {
  const pg = PAGES.find((p) => p.label === title);
  return (
    <div className="mb-[14px] flex items-start gap-[14px]">
      {pg && <PageTile id={pg.id} color={pg.color} size={44} shadow />}
      <div className="min-w-0">
        <h1 className="text-[21px] font-bold leading-[1.2]">{title}</h1>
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
  const btn = "flex size-[24px] items-center justify-center soft-6 text-[12.5px] disabled:opacity-25";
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
  const k = 0.62; // preview scale
  const tint = dark ? `rgba(32,32,36,${dd.opacity})` : `rgba(246,246,248,${Math.min(0.95, dd.opacity + 0.15)})`;
  const glass = (r: number) => ({
    ...soft(r),
    backdropFilter: `blur(${(dd.blur / 24) * 14}px) saturate(1.5)`,
    background: `linear-gradient(180deg, rgba(255,255,255,${0.3 * dd.reflection}) 0%, rgba(255,255,255,0) 30%, rgba(255,255,255,0) 85%, rgba(255,255,255,${0.1 * dd.reflection}) 100%), ${tint}`,
    boxShadow: `inset 0 var(--line) 0 rgba(255,255,255,${0.7 * dd.edge}), inset 0 0 0 var(--line) rgba(255,255,255,${0.1 + 0.14 * dd.edge}), 0 ${8 * dd.shadow}px ${22 * dd.shadow}px rgba(0,0,0,${0.35 * dd.shadow})`,
  });
  const z = dd.size * k;
  return (
    <div data-clip className="relative mb-[12px] h-[124px] overflow-hidden soft-13" style={{ background: dark ? "linear-gradient(135deg,#27405f,#4a2f5e)" : "linear-gradient(135deg,#7fa9d6,#c98fb0)" }}>
      {/* shapes, so the blur shows */}
      <div className="absolute left-[34%] top-[30px] size-[70px] rounded-full" style={{ background: "#ffd166" }} />
      <div className="absolute right-[40px] top-[40px] size-[44px] rounded-full" style={{ background: "#ef476f" }} />
      <div className="absolute right-[6%] top-[92px] h-[12px] w-[220px] -rotate-6 rounded-full" style={{ background: "#06d6a0" }} />
      {/* the bar */}
      <div className="absolute inset-x-0 top-0 flex h-[22px] items-center justify-end gap-[12px] px-[12px] text-[10.5px] font-semibold text-white" style={{ background: "rgba(0,0,0,.28)" }}>
        <span>◔</span>
        <span>◎</span>
        <span>◉</span>
        <span>Thu 17 Dec 3:40 pm</span>
      </div>
      {/* a glass box under the bar, the gap above it */}
      <div className="absolute right-[14px] w-[190px] p-[10px] text-white" style={{ top: 22 + dd.gap * k, zoom: z, ...glass(dd.radius) }}>
        <div className="text-[12.5px] font-semibold">Sound</div>
        <div className="mt-[8px] h-[16px] rounded-full" style={{ background: "rgba(255,255,255,.25)" }}>
          <div className="h-full w-[62%] rounded-full bg-white" />
        </div>
        <div className="mt-[8px] rounded-[var(--r)] px-[6px] py-[4px] text-[11.5px]" style={{ ["--r" as string]: `${Math.max(4, dd.radius - 6)}px`, background: "var(--uis-accent-fill)" }}>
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
  return (
    <>
      <Header title="Drop-downs" t={t}>
        Everything that drops down from the top bar: the glass boxes, the floating Controls and the desktops strip, and the icons on the right.
      </Header>
      <DropPreview s={s} dark={dark} />
      <Card t={t}>
        <Row label="Size" t={t}>
          <Segmented t={t} value={sizeName} options={SIZES.map(([n]) => [n, n] as [string, string])} onChange={(v) => set("size", SIZES.find((x) => x[0] === v)![1])} />
        </Row>
        <Row label="" name="Exact size" t={t}>
          <Slider t={t} min={0.8} max={1.3} step={0.01} value={dd.size} onChange={(v) => set("size", v)} ends={["Smaller", "Larger"]} />
        </Row>
        <Row label="Controls style" hint="The four-circles panel floats with no box either way." t={t}>
          <Segmented t={t} value={s.topbar.controls.style} options={[["glass", "Glass"], ["normal", "Normal"]]} onChange={(v) => setOverride(["topbar", "controls", "style"], v)} />
        </Row>
      </Card>
      <Advanced t={t} title="Top bar icons">
      <Card t={t}>
        <OrderList ids={barItems(s.topbar)} all={BAR_ITEMS.filter((x) => windowBar(s) || !x.own)} onChange={(v) => setOverride(windowBar(s) ? ["topbar", "window", "items"] : ["topbar", "items"], v)} t={t} />
      </Card>
      </Advanced>
      <Advanced t={t} title="Controls in the four-circles panel">
      <Card t={t}>
        <OrderList ids={s.topbar.controls.items} all={CATALOG.map((c) => ({ id: c.id, label: c.label.replace(/ \(.*\)$/, "") }))} onChange={(v) => setOverride(["topbar", "controls", "items"], v)} t={t} />
      </Card>
      </Advanced>
      <Advanced t={t}>
      <SectionTitle t={t}>Spacing and glass</SectionTitle>
      <Card t={t}>
        <Row label="Gap from the top bar" hint={`${Math.round(dd.gap)} px, also kept from the screen edges.`} t={t}>
          <Slider t={t} min={0} max={24} step={1} value={dd.gap} onChange={(v) => set("gap", v)} ends={["None", "Wide"]} />
        </Row>
        <Row label="Frost" t={t}>
          <Slider t={t} min={0} max={24} step={1} value={dd.blur} onChange={(v) => set("blur", v)} ends={["Clear", "Frosted"]} />
        </Row>
        <Row label="Glass tint" hint={dd.opacity < 0.75 ? "Below 75 % small grey text can be hard to read on busy wallpapers." : undefined} t={t}>
          <Slider t={t} min={0.15} max={0.95} step={0.01} value={dd.opacity} onChange={(v) => set("opacity", v)} ends={["Clear", "Tinted"]} />
        </Row>
        <Row label="Edge light" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={dd.edge} onChange={(v) => set("edge", v)} ends={["None", "Bright"]} />
        </Row>
        <Row label="Reflection" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={dd.reflection} onChange={(v) => set("reflection", v)} ends={["None", "Strong"]} />
        </Row>
        <Row label="Shadow" t={t}>
          <Slider t={t} min={0} max={1} step={0.01} value={dd.shadow} onChange={(v) => set("shadow", v)} ends={["None", "Soft"]} />
        </Row>
        <Row label="Corner curve" t={t}>
          <Slider t={t} min={6} max={26} step={1} value={dd.radius} onChange={(v) => set("radius", v)} ends={["Tight", "Round"]} />
        </Row>
      </Card>
      </Advanced>
    </>
  );
}

/** The last thing on every page with a look of its own: what was changed there
 *  is taken back after a second press, and Undo brings it back exactly. */
function PageReset({ page, live, t }: { page: Page; live: Live; t: Theme }) {
  const [sure, setSure] = useState(false);
  const [undo, setUndo] = useState<object[] | null>(null);
  if (!PAGE_SETTINGS[page]) return null;
  const parts = pageReset(page, live.config.overrides);
  const name = pageOf(page).label;
  const write = async (patches: object[]) => {
    for (const p of patches) await ipc.setConfig({ overrides: p });
  };
  return (
    <div className="mt-[18px] flex min-h-[28px] flex-wrap items-center justify-end gap-[8px] text-[12.5px]" style={{ color: t.secondary }}>
      {sure && parts ? (
        <>
          <span className="mr-[4px]">Put “{name}” back as designed?</span>
          <Button t={t} onClick={() => setSure(false)}>Keep mine</Button>
          <Button t={t} onClick={() => (setSure(false), setUndo(parts.map((x) => x.undo)), void write(parts.map((x) => x.patch)))}>Reset</Button>
        </>
      ) : undo && !parts ? (
        <>
          <span className="mr-[4px]" role="status">As designed again.</span>
          <Button t={t} onClick={() => (setUndo(null), void write(undo))}>Undo</Button>
        </>
      ) : (
        <Button t={t} disabled={!parts} onClick={() => setSure(true)}>Reset this page…</Button>
      )}
    </div>
  );
}

/** Folds left open stay open while Settings is. */
const unfolded = new Set<string>();
/** The page being drawn: each has its own. */
let pageNow: Page = "home";

/** What few people need, folded away: always the last thing on a page. A
 *  search result inside opens it (Settings, `jump`). */
function Advanced({ children, title = "Advanced", t }: { children: ReactNode; title?: string; t: Theme }) {
  const key = `${pageNow}/${title}`;
  const [open, setOpen] = useState(unfolded.has(key));
  return (
    <section data-fold={open ? "open" : "shut"} className="mt-[14px]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          open ? unfolded.delete(key) : unfolded.add(key);
          setOpen(!open);
        }}
        className="flex h-[40px] w-full items-center gap-[8px] soft-13 px-[16px] text-left font-medium outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
        style={{ background: t.card, boxShadow: `inset 0 var(--line) 0 ${t.edge}, inset 0 0 0 var(--line) ${t.divider}` }}
      >
        <span className="flex-1">{title}</span>
        <span className="opacity-70 transition-transform duration-200" style={{ transform: open ? "rotate(90deg)" : undefined }}>
          <Icon name="right" size={14} />
        </span>
      </button>
      <div hidden={!open}>{children}</div>
    </section>
  );
}

function Tip({ children, t }: { children: ReactNode; t: Theme }) {
  return (
    <p className="mt-[10px] px-[4px] text-[12.5px] leading-[1.45]" style={{ color: t.secondary }}>
      {children}
    </p>
  );
}

function SectionTitle({ children, t }: { children: ReactNode; t: Theme }) {
  return (
    <div data-row={typeof children === "string" ? children : undefined} className="mb-[6px] mt-[18px] px-[4px] text-[12.5px] font-semibold" style={{ color: t.secondary }}>
      {children}
    </div>
  );
}

function Card({ children, t }: { children: ReactNode; t: Theme }) {
  return (
    <div
      className="mt-[14px] overflow-hidden soft-13 [&>*+*]:border-t"
      style={{ background: `linear-gradient(180deg, ${t.cardTop} 0%, ${t.card} 36px)`, borderColor: t.divider, boxShadow: `inset 0 var(--line) 0 ${t.edge}, inset 0 0 0 var(--line) ${t.divider}` }}
    >
      {/* row dividers are inset; see Row */}
      {children}
    </div>
  );
}

/** What a row is about, for the control in it: a screen reader says it. */
const RowName = createContext<string | undefined>(undefined);

function Row({ label, name, hint, children, t, disabled }: { label: string; name?: string; hint?: string; children?: ReactNode; t: Theme; disabled?: boolean }) {
  return (
    <RowName.Provider value={label || name}>
    <div
      data-row={label}
      inert={disabled}
      className="mx-[16px] flex min-h-[48px] flex-wrap items-center gap-x-[16px] gap-y-[6px] py-[8px]"
      style={{ borderColor: t.divider, opacity: disabled ? 0.45 : 1 }}
    >
      <div className="min-w-0 flex-[1_1_160px]">
        <div className="font-medium">{label}</div>
        {hint && (
          <div className="mt-[1px] text-[11.5px] leading-[1.35]" style={{ color: t.secondary }}>
            {hint}
          </div>
        )}
      </div>
      {children}
    </div>
    </RowName.Provider>
  );
}

function LinkButton({ children, onClick, t }: { children: ReactNode; onClick: () => void; t: Theme }) {
  return (
    <button type="button" onClick={onClick} className="h-[26px] shrink-0 soft-8 px-[12px] text-[12.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]" style={{ background: t.button, boxShadow: `inset 0 var(--line) 0 ${t.edge}` }}>
      {children}
    </button>
  );
}

function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label?: string }) {
  const shapes = document.documentElement.dataset.shapes === "on";
  const row = useContext(RowName);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label ?? row}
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
      <span className="absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white transition-[left] duration-150" style={{ left: value ? 18 : 2, boxShadow: "var(--lift-1)" }} />
    </button>
  );
}

function Segmented<T extends string>({ value, options, onChange, t }: { value: T; options: [T, string][]; onChange: (v: T) => void; t: Theme }) {
  const row = useContext(RowName);
  return (
    <div role="group" aria-label={row} className="flex min-w-0 max-w-full soft-10 p-[2px]" style={{ background: t.field, boxShadow: `inset 0 0 0 var(--line) ${t.divider}` }}>
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className="h-[24px] min-w-0 truncate soft-8 px-[10px] text-[12.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)]"
          style={v === value ? { background: t.selected, boxShadow: `inset 0 var(--line) 0 ${t.edge}, var(--lift-1)` } : { color: t.secondary }}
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
  const row = useContext(RowName);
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
    <div className="flex w-[240px] min-w-[140px] max-w-full items-center gap-[8px] text-[11.5px]" style={{ color: props.t.secondary }}>
      {props.ends && <span className={props.big ? "text-[10.5px]" : ""}>{props.ends[0]}</span>}
      <input
        type="range"
        aria-label={row}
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
      className="h-[26px] shrink-0 soft-8 px-[12px] text-[12.5px] font-medium outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--uis-accent)] disabled:opacity-40"
      style={{ background: t.button }}
    >
      {children}
    </button>
  );
}
