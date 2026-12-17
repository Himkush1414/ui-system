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
};

function Fallback() {
  return <div className="p-4 text-sm text-white/90">UI System · {view}</div>;
}

// No browser context menu (Back, Reload, Inspect…) anywhere in the shell;
// text fields keep theirs for cut/copy/paste.
window.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement | null;
  if (!t?.closest("input, textarea, [contenteditable=true]")) e.preventDefault();
});

const View = views[view];
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Suspense fallback={null}>{View ? <View /> : <Fallback />}</Suspense>
  </React.StrictMode>,
);
