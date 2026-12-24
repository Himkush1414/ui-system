import { Icon } from "./parts/Icon";
import { PAGE_COLORS, PageTile } from "./parts/settingsIcons";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useMemo, useRef, useState } from "react";
import { calc, formatNumber } from "../lib/calc";
import { fileUrl, ipc, on } from "../lib/ipc";
import { rankLauncher, type Result } from "../lib/launcherRank";
import { applyCssVars, useLive } from "../lib/settings";
import { PAGE_NAMES, openSetting, settingsIndex } from "../lib/settingsSearch";
import { WINDOWS_SETTINGS } from "../lib/winSettings";

/** The search launcher (Spotlight-style). Opens from its hotkey over the
 *  screen with the pointer; Esc, a click elsewhere or opening something
 *  hides it. Results: a sum, apps, UI settings, Windows Settings pages. */
export default function Launcher() {
  const live = useLive();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [apps, setApps] = useState<{ name: string; target: string }[]>([]);
  const [icons, setIcons] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (live) applyCssVars(live.settings);
  }, [live]);
  const loadApps = () => void ipc.launcherApps().then(setApps).catch(() => {});
  useEffect(() => {
    loadApps();
    input.current?.focus();
    const un = on("launcher-open", () => {
      setQ("");
      setSel(0);
      setCopied(false);
      loadApps();
      setTimeout(() => input.current?.focus(), 0);
    });
    // `--dev-launcher <query>` (debug builds): type it, then log what came
    // up: kinds and counts; titles only for settings and sums (never app names).
    const unDev = on<string>("launcher-dev-query", (text) => {
      setQ(text);
      setTimeout(() => {
        const r = resultsRef.current;
        const kinds = r.map((x) => x.kind).join(",");
        const named = r.filter((x) => x.kind !== "app").map((x) => x.title).slice(0, 4).join(" | ");
        void ipc.log(`launcher results "${text}": ${r.length} [${kinds}] ${named}; apps listed ${appsRef.current.length}; focus ${document.hasFocus()}`);
      }, 500);
    });
    // A click anywhere else: hide (as Spotlight does).
    const w = getCurrentWindow();
    const blur = w.onFocusChanged(({ payload }) => {
      // The orb of the dock takes part.
      void ipc.broadcast("orb-busy", ["launcher", payload]);
      if (!payload) void ipc.launcherHide();
    });
    return () => {
      void un.then((f) => f());
      void unDev.then((f) => f());
      void blur.then((f) => f());
    };
  }, []);

  const results = useMemo<Result[]>(() => {
    const out: Result[] = [];
    const sum = calc(q);
    if (sum !== null) out.push({ kind: "sum", title: `= ${formatNumber(sum)}`, sub: "Enter copies the answer", key: "sum", value: formatNumber(sum) });
    return [...out, ...rankLauncher(q, apps, settingsIndex(), WINDOWS_SETTINGS, PAGE_NAMES)];
  }, [q, apps]);

  // Icons for the apps on show, fetched once each.
  useEffect(() => {
    for (const r of results.slice(0, 12)) {
      if (r.kind !== "app" || icons[r.target!]) continue;
      void ipc
        .icon(r.target!, 64)
        .then((p) => setIcons((m) => ({ ...m, [r.target!]: fileUrl(p) })))
        .catch(() => setIcons((m) => ({ ...m, [r.target!]: "" })));
    }
  }, [results]);

  const resultsRef = useRef<Result[]>([]);
  resultsRef.current = results;
  const appsRef = useRef(apps);
  appsRef.current = apps;
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const open = async (r: Result | undefined) => {
    if (!r) return;
    if (r.kind === "sum") {
      await navigator.clipboard.writeText(r.value!).catch(() => {});
      setCopied(true);
      return;
    }
    await ipc.launcherHide();
    if (r.kind === "app") await ipc.launch(r.target!).catch(() => {});
    else if (r.kind === "windows") await ipc.openSettingsPage(r.target!).catch(() => {});
    else if (r.kind === "setting") await openSetting(r.page!, r.title);
  };

  const dark = document.documentElement.dataset.theme === "dark";
  const text = dark ? "#F5F5F7" : "#1D1D1F";
  const sub = dark ? "rgba(255,255,255,.6)" : "rgba(0,0,0,.55)";
  return (
    <div className="flex h-screen w-screen items-start justify-center px-[14px] pb-[30px] pt-[14px]">
      <div
        role="dialog"
        aria-label="Search"
        className="flex max-h-full w-full flex-col overflow-hidden soft-24"
        style={{
          color: text,
          // Nearly solid: a page cannot blur what is behind its window, and
          // text from other windows must never show through.
          background: dark ? "linear-gradient(180deg, rgba(48,48,54,.985), rgba(34,34,38,.985))" : "linear-gradient(180deg, rgba(252,252,254,.985), rgba(242,242,246,.985))",
          boxShadow: `inset 0 var(--line) 0 ${dark ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.95)"}, inset 0 0 0 var(--line) ${dark ? "rgba(255,255,255,.1)" : "rgba(0,0,0,.08)"}, 0 14px 28px -14px rgba(0,0,0,.45), var(--lift-2)`,
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            q ? setQ("") : void ipc.launcherHide();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setSel((i) => Math.min(results.length - 1, i + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSel((i) => Math.max(0, i - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            void open(results[sel]);
          }
        }}
      >
        <div className="flex h-[58px] shrink-0 items-center gap-[14px] px-[20px]">
          <span style={{ color: sub }}>
            <Icon name="search" size={23} />
          </span>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search apps, settings, or type a sum"
            aria-label="Search"
            aria-controls="uis-launch-results"
            aria-activedescendant={results[sel] ? `uis-r-${sel}` : undefined}
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-[21px] font-light outline-none placeholder:text-current placeholder:opacity-55"
            style={{ color: text }}
          />
        </div>
        {q && (
          <div
            ref={list}
            id="uis-launch-results"
            role="listbox"
            aria-label="Results"
            className={`uis-scroll min-h-0 overflow-y-auto overflow-x-hidden px-[8px] pb-[8px] ${results[0]?.group ? "" : "pt-[8px]"}`}
            style={{ borderTop: `1px solid ${dark ? "rgba(255,255,255,.1)" : "rgba(0,0,0,.08)"}` }}
          >
            {results.length === 0 && (
              <div className="px-[10px] py-[14px] text-[13.5px]" style={{ color: sub }}>
                No results
              </div>
            )}
            {results.map((r, i) => {
              const head = i === 0 || results[i - 1].group !== r.group ? r.group : null;
              return (
                <div key={r.key}>
                  {head && (
                    <div className="px-[10px] pb-[3px] pt-[9px] text-[11.5px] font-semibold uppercase tracking-[0.06em]" style={{ color: sub }}>
                      {head}
                    </div>
                  )}
                  <div
                    id={`uis-r-${i}`}
                    data-i={i}
                    role="option"
                    aria-selected={i === sel}
                    onMouseMove={() => setSel(i)}
                    onClick={() => void open(r)}
                    className="flex h-[44px] cursor-default items-center gap-[11px] soft-16 px-[10px]"
                    style={{ background: i === sel ? "var(--uis-accent-fill)" : undefined, color: i === sel ? "#fff" : undefined }}
                  >
                    <ResultIcon r={r} src={r.kind === "app" ? icons[r.target!] : undefined} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px]">{r.title}</span>
                      {r.sub && (
                        <span className="block truncate text-[11.5px]" style={{ color: i === sel ? "rgba(255,255,255,.8)" : sub }}>
                          {r.kind === "sum" && copied ? "Copied" : r.sub}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function ResultIcon({ r, src }: { r: Result; src?: string }) {
  if (src) return <img src={src} width={28} height={28} alt="" draggable={false} className="shrink-0" />;
  // As large as an app's picture looks, which has a little air around it.
  const tile = (id: string, color: string) => <span className="flex size-[28px] shrink-0 items-center justify-center"><PageTile id={id} color={color} size={26} /></span>;
  if (r.kind === "sum") return tile("sum", "#FF9F0A");
  if (r.kind === "windows") return tile("general", "#8E8E93");
  // Its picture is on the way: a quiet tile, not a letter that flashes up.
  if (src === undefined && r.kind === "app") return <span aria-hidden className="size-[28px] shrink-0 soft-8 bg-current opacity-10" />;
  // Ours: the tile of the page it is on, as in Settings.
  if (r.kind === "setting") {
    const page = r.page!.split(":")[0];
    return tile(page, PAGE_COLORS[page] ?? "#5E5CE6");
  }
  return (
    <span aria-hidden className="flex size-[28px] shrink-0 items-center justify-center soft-8 text-[12.5px] font-bold text-white" style={{ background: "#0A84FF" }}>
      {(r.title[0] ?? "?").toUpperCase()}
    </span>
  );
}
