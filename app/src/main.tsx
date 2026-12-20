import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import "./styles.css";

// Every window loads this bundle; `?view=` picks what it renders. Views are
// split so a dock window never loads Settings code.
const params = new URLSearchParams(location.search);
const view = params.get("view") ?? "settings";

const views: Record<string, React.LazyExoticComponent<() => React.JSX.Element | null>> = {
  dock: lazy(() => import("./views/Dock")),
  topbar: lazy(() => import("./views/TopBar")),
  popup: lazy(() => import("./views/Popup")),
  settings: lazy(() => import("./views/Settings")),
  overview: lazy(() => import("./views/Overview")),
  saver: lazy(() => import("./views/Saver")),
  splash: lazy(() => import("./views/Splash")),
  launcher: lazy(() => import("./views/Launcher")),
  showcase: lazy(() => import("./views/Showcase")),
};

function Fallback() {
  return <div className="p-4 text-sm text-white/90">UI · {view}</div>;
}

// No browser context menu (Back, Reload, Inspect…) anywhere in the shell;
// text fields keep theirs for cut/copy/paste.
window.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement | null;
  if (!t?.closest("input, textarea, [contenteditable=true]")) e.preventDefault();
});

// `--dev-frames <ms>` (sent only by debug builds of the app) makes every view
// time its frames (motion quality check) and log a summary: median interval
// (= refresh), 95th percentile, worst, and frames that took over 1.5 refreshes
// (visible stutter). Listened for in every build: `tauri build --debug` serves
// a production page, where import.meta.env.DEV is false.
{
  void import("./lib/ipc").then(({ ipc, on }) =>
    on<number>("dev-frames", (ms) => {
      const t: number[] = [];
      const end = performance.now() + ms;
      const step = (now: number) => {
        t.push(now);
        if (now < end) requestAnimationFrame(step);
        else {
          const d = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b);
          if (!d.length) return;
          const q = (p: number) => d[Math.min(d.length - 1, Math.floor(p * d.length))];
          const med = q(0.5);
          const slow = d.filter((v) => v > med * 1.5).length;
          void ipc.log(`frames ${view}${location.search.match(/idx=(\d+)/)?.[1] ?? ""}: n=${d.length} median=${med.toFixed(2)}ms p95=${q(0.95).toFixed(2)} max=${d[d.length - 1].toFixed(1)} over1.5x=${slow}`);
        }
      };
      requestAnimationFrame(step);
    }),
  );
}

const View = views[view];
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Suspense fallback={null}>{View ? <View /> : <Fallback />}</Suspense>
  </React.StrictMode>,
);
