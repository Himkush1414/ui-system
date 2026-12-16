import React from "react";
import ReactDOM from "react-dom/client";
import "./styles.css";

// Every window loads this bundle; `?view=` picks what it renders.
const params = new URLSearchParams(location.search);
const view = params.get("view") ?? "settings";

function Placeholder() {
  return <div className="p-4 text-white/90 text-sm">UI System · {view}</div>;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Placeholder />
  </React.StrictMode>,
);
