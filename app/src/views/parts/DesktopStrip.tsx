// The desktops strip that drops below the top bar (DESIGN_SPEC §5.2): one card
// per Windows virtual desktop, the current one ringed, the apps whose windows
// are on it as small icons. Click a card to go there (Windows' own switch).
// Read only: it never creates, closes, renames or reorders a desktop.

import { useEffect, useState } from "react";
import { ipc, on, type DesktopsState, type RunningApp } from "../../lib/ipc";
import { useIcon } from "../../lib/icons";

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

const iconSource = (a: RunningApp) => (a.aumid && !a.exe ? a.aumid : (a.exe ?? a.key));

export function DesktopStrip(props: {
  state: DesktopsState;
  apps: RunningApp[];
  width: number;
  open: boolean;
  dark: boolean;
  onPick: (index: number) => void;
}) {
  const { state, apps, width, open, dark } = props;
  const geo = stripGeometry(width, state.desktops.length);
  // Which desktop each app's windows are on (asked when the strip opens).
  const [byDesk, setByDesk] = useState<Map<string, RunningApp[]>>(new Map());
  useEffect(() => {
    if (!open) return;
    const wins = apps.flatMap((a) => a.windows.filter((w) => w.hwnd).map((w) => [a, w.hwnd] as const));
    ipc.desktopsOf(wins.map(([, h]) => h)).then((ids) => {
      const m = new Map<string, RunningApp[]>();
      ids.forEach((id, i) => {
        const a = wins[i][0];
        const list = m.get(id) ?? [];
        if (!list.includes(a)) list.push(a);
        m.set(id, list);
      });
      setByDesk(m);
    });
  }, [open, apps]);
  const fg = dark ? "rgba(255,255,255,.92)" : "rgba(0,0,0,.85)";
  return (
    <div className="flex" style={{ gap: geo.gap, padding: geo.pad, paddingBottom: geo.pad - 4 }}>
      {state.desktops.map((d, i) => {
        const current = state.current === i;
        const list = (byDesk.get(d.id) ?? (state.desktops.length === 1 ? apps : [])).slice(0, 6);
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
              className="relative flex items-center justify-center overflow-hidden transition-transform duration-150 group-hover:scale-[1.03] group-active:scale-[.98]"
              style={{
                width: geo.cardW,
                height: geo.cardH,
                borderRadius: Math.round(geo.cardW * 0.047),
                background: dark
                  ? "linear-gradient(160deg, rgba(120,130,160,.45), rgba(40,44,60,.55))"
                  : "linear-gradient(160deg, rgba(255,255,255,.75), rgba(210,215,230,.65))",
                boxShadow: current
                  ? "0 0 0 2px rgba(255,255,255,.95), 0 2px 10px rgba(0,0,0,.25)"
                  : `inset 0 0 0 1px ${dark ? "rgba(255,255,255,.14)" : "rgba(0,0,0,.08)"}, 0 2px 8px rgba(0,0,0,.18)`,
              }}
            >
              <span className="flex flex-wrap items-center justify-center" style={{ gap: 4, padding: 6 }}>
                {list.map((a) => (
                  <AppGlyph key={a.key} source={iconSource(a)} size={Math.round(geo.cardH * 0.3)} />
                ))}
              </span>
            </span>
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

function AppGlyph({ source, size }: { source: string; size: number }) {
  const src = useIcon(source);
  return src ? <img src={src} width={size} height={size} draggable={false} alt="" style={{ imageRendering: "auto" }} /> : null;
}
