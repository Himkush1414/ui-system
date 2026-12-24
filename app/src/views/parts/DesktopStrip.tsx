// The desktops strip that drops below the top bar (DESIGN_SPEC §5.2): one card
// per Windows virtual desktop, the current one ringed, showing that desktop's
// wallpaper and, live, the window in front on it (a DWM thumbnail placed by
// the top bar once the strip has dropped; an empty desktop shows only its
// wallpaper). Click a card to go there (Windows' own switch).
// Read only: it never creates, closes, renames or reorders a desktop.

import { soft } from "../../lib/shape";
import { useEffect, useState } from "react";
import { ipc, on, type DesktopsState } from "../../lib/ipc";

export function useDesktops(): DesktopsState | null {
  const [d, setD] = useState<DesktopsState | null>(null);
  useEffect(() => {
    ipc.desktops().then(setD);
    const un = on<DesktopsState>("desktops-changed", setD);
    return () => void un.then((f) => f());
  }, []);
  return d;
}

/** Strip geometry for a screen `width` wide (CSS px). */
export function stripGeometry(width: number, count: number) {
  const cardW = Math.round(Math.min(190, Math.max(112, width * 0.078)));
  const cardH = Math.round((cardW * 9) / 16);
  const gap = Math.round(cardW * 0.12);
  const pad = Math.round(cardW * 0.1);
  const label = 18;
  const w = Math.min(width - 24, count * cardW + (count - 1) * gap + 2 * pad);
  const h = pad + cardH + 6 + label + pad - 4;
  return { cardW, cardH, gap, pad, label, w, h };
}

export function DesktopStrip(props: {
  state: DesktopsState;
  width: number;
  open: boolean;
  dark: boolean;
  onPick: (index: number) => void;
}) {
  const { state, width, open, dark } = props;
  const geo = stripGeometry(width, state.desktops.length);
  // Each desktop's wallpaper (asked when the strip opens; kept in memory only).
  const [walls, setWalls] = useState<{ image: string | null; color: string | null }[]>([]);
  useEffect(() => {
    if (!open) return;
    ipc.desktopsWalls(Math.ceil(geo.cardW * Math.max(1, window.devicePixelRatio) * 1.25)).then(setWalls);
  }, [open, state, geo.cardW]);
  const fg = dark ? "rgba(255,255,255,.92)" : "rgba(0,0,0,.85)";
  return (
    <div className="flex" style={{ gap: geo.gap, padding: geo.pad, paddingBottom: geo.pad - 4 }}>
      {state.desktops.map((d, i) => {
        const current = state.current === i;
        const wall = walls[i];
        return (
          <button
            key={d.id || i}
            type="button"
            aria-label={`Go to ${d.name}`}
            className="group flex flex-col items-center outline-none"
            style={{ width: geo.cardW }}
            onClick={() => props.onPick(i)}
          >
            <span
              data-card
              className="relative block overflow-hidden"
              style={{
                width: geo.cardW,
                height: geo.cardH,
                ...soft(Math.round(geo.cardW * 0.047)),
                background: wall?.image
                  ? `center / cover no-repeat url("${wall.image}")`
                  : (wall?.color ?? (dark ? "linear-gradient(160deg, rgba(120,130,160,.45), rgba(40,44,60,.55))" : "linear-gradient(160deg, rgba(255,255,255,.75), rgba(210,215,230,.65))")),
                boxShadow: current
                  ? "0 0 0 2px rgba(255,255,255,.95), 0 2px 10px rgba(0,0,0,.25)"
                  : `inset 0 0 0 1px ${dark ? "rgba(255,255,255,.14)" : "rgba(0,0,0,.08)"}, 0 2px 8px rgba(0,0,0,.18)`,
              }}
            />
            <span
              className="truncate font-medium"
              style={{ marginTop: 6, height: geo.label, lineHeight: `${geo.label}px`, fontSize: 11.5, color: fg, maxWidth: geo.cardW }}
            >
              {d.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}
