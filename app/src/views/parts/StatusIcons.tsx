// Status glyphs for the top bar and control center. Our own drawings: simple
// geometric strokes on a 20x20 grid, currentColor, crisp at any DPI.

type P = { size?: number; className?: string };
const box = (size = 18) => ({ width: size, height: size, viewBox: "0 0 20 20", fill: "none", "aria-hidden": true });

/** The UI System glyph: four rounded squares. Opens Start. */
export function Glyph({ size = 16, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <rect x="2" y="2" width="7" height="7" rx="2.1" fill="currentColor" />
      <rect x="11" y="2" width="7" height="7" rx="2.1" fill="currentColor" />
      <rect x="2" y="11" width="7" height="7" rx="2.1" fill="currentColor" />
      <rect x="11" y="11" width="7" height="7" rx="2.1" fill="currentColor" />
    </svg>
  );
}

/** Wi-Fi fan; `level` 0..3 bars lit, the rest dimmed. `off` draws a slash. */
export function Wifi({ size, className, level = 3, off = false }: P & { level?: number; off?: boolean }) {
  const dim = (i: number) => (off || i > level ? 0.32 : 1);
  return (
    <svg {...box(size)} className={className}>
      <path d="M2.3 7.6a11 11 0 0 1 15.4 0" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" opacity={dim(3)} />
      <path d="M4.9 10.4a7.3 7.3 0 0 1 10.2 0" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" opacity={dim(2)} />
      <path d="M7.5 13.1a3.6 3.6 0 0 1 5 0" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" opacity={dim(1)} />
      <circle cx="10" cy="15.9" r="1.35" fill="currentColor" opacity={off ? 0.32 : 1} />
      {off && <path d="M3.5 3.5 16.5 16.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />}
    </svg>
  );
}

/** Wired network: three linked nodes. */
export function Ethernet({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <rect x="7.5" y="2.5" width="5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
      <rect x="2.5" y="13" width="5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
      <rect x="12.5" y="13" width="5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 7v3M5 13v-3h10v3" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function Bluetooth({ size, className, off = false }: P & { off?: boolean }) {
  return (
    <svg {...box(size)} className={className}>
      <path d="M5.6 6.4 14 13.6 10 17V3l4 3.4-8.4 7.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" opacity={off ? 0.45 : 1} />
    </svg>
  );
}

/** Speaker with 0..3 waves; `muted` draws a cross instead. */
export function Volume({ size, className, level = 3, muted = false }: P & { level?: number; muted?: boolean }) {
  return (
    <svg {...box(size)} className={className}>
      <path d="M3 7.6h2.6L9.4 4.4v11.2L5.6 12.4H3z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
      {muted ? (
        <path d="m12.6 7.6 4.8 4.8m0-4.8-4.8 4.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      ) : (
        <>
          {level >= 1 && <path d="M12 7.7a3.2 3.2 0 0 1 0 4.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
          {level >= 2 && <path d="M14.1 5.7a6 6 0 0 1 0 8.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
          {level >= 3 && <path d="M16.2 3.7a8.8 8.8 0 0 1 0 12.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
        </>
      )}
    </svg>
  );
}

export function Sun({ size, className }: P) {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return <path key={i} d={`M${10 + 5.6 * c} ${10 + 5.6 * s}L${10 + 7.6 * c} ${10 + 7.6 * s}`} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />;
  });
  return (
    <svg {...box(size)} className={className}>
      <circle cx="10" cy="10" r="3.4" fill="currentColor" />
      {rays}
    </svg>
  );
}

export function Moon({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <path d="M15.8 12.6A6.6 6.6 0 0 1 7.4 4.2a6.6 6.6 0 1 0 8.4 8.4z" fill="currentColor" />
    </svg>
  );
}

export function Bell({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <path d="M5 13.6V9a5 5 0 0 1 10 0v4.6l1.4 1.6H3.6z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M8.2 17.2a2 2 0 0 0 3.6 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Control center: two stacked switches. */
export function Switches({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <rect x="2.2" y="3.2" width="15.6" height="5.8" rx="2.9" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="13.9" cy="6.1" r="1.9" fill="currentColor" />
      <rect x="2.2" y="11" width="15.6" height="5.8" rx="2.9" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="6.1" cy="13.9" r="1.9" fill="currentColor" />
    </svg>
  );
}

/** Hidden tray icons. */
export function Chevron({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <path d="m5.5 12 4.5-4.5 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Desktops({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <rect x="2" y="5" width="11" height="9" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 3h9a3 3 0 0 1 3 3v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function Play({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <path d="M6 3.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2A.8.8 0 0 0 6 3.8z" fill="currentColor" />
    </svg>
  );
}

export function Pause({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <rect x="4.5" y="3.5" width="3.8" height="13" rx="1.1" fill="currentColor" />
      <rect x="11.7" y="3.5" width="3.8" height="13" rx="1.1" fill="currentColor" />
    </svg>
  );
}

export function Skip({ size, className, back = false }: P & { back?: boolean }) {
  return (
    <svg {...box(size)} className={className} style={back ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M2.5 4.6v10.8l7.2-5.4zM10 4.6v10.8l7.2-5.4z" fill="currentColor" />
    </svg>
  );
}

export function Airplane({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <path d="M9 2.8a1 1 0 0 1 2 0V8l6.4 3.8v1.8L11 11.6v3.6l2 1.5v1.3l-3-.9-3 .9v-1.3l2-1.5v-3.6l-6.4 2v-1.8L9 8z" fill="currentColor" />
    </svg>
  );
}

export function Saver({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <path d="M10.4 2.5C6 4 4 7.6 4.6 11.4a5.6 5.6 0 0 0 10.8.6c1-3.4-1-7.4-5-9.5zM10 17.5V8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Mirror({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <rect x="2" y="3.5" width="16" height="10.5" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6.5 17h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Gear({ size, className }: P) {
  return (
    <svg {...box(size)} className={className}>
      <path
        d="M8.6 2.4h2.8l.4 2.1 1.5.8 2-.8 1.4 2.4-1.6 1.4v1.7l1.6 1.4-1.4 2.4-2-.8-1.5.8-.4 2.1H8.6l-.4-2.1-1.5-.8-2 .8-1.4-2.4 1.6-1.4V8.3L3.3 6.9l1.4-2.4 2 .8 1.5-.8z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

/** Battery pill: 30x14 at 1x, fill by percent, colour by state. */
export function BatteryPill({ percent, charging, saver, height = 14 }: { percent: number; charging: boolean; saver: boolean; height?: number }) {
  const w = (height * 30) / 14;
  const p = Math.max(0, Math.min(100, percent));
  const color = charging ? "#30D158" : saver ? "#FFD60A" : p < 15 ? "#FF453A" : "currentColor";
  const inner = (w - 6.6) * (p / 100);
  return (
    <svg width={w + 2.5} height={height} viewBox={`0 0 ${w + 2.5} ${height}`} aria-hidden>
      <rect x="0.6" y="0.6" width={w - 1.2} height={height - 1.2} rx="4.2" stroke="currentColor" strokeOpacity=".42" strokeWidth="1.2" fill="none" />
      <rect x="2.4" y="2.4" width={Math.max(inner, p > 0 ? 1.6 : 0)} height={height - 4.8} rx="2.4" fill={color} />
      <path d={`M${w + 0.4} ${height / 2 - 2.4}a2.4 2.4 0 0 1 0 4.8z`} fill="currentColor" fillOpacity=".42" />
      {charging && (
        <path
          d={`M${w / 2 + 1} ${height * 0.14}l-4.2 ${height * 0.42}h3l-1 ${height * 0.3}4.2-${height * 0.44}h-3z`}
          fill="#fff"
          stroke="rgba(0,0,0,.35)"
          strokeWidth=".5"
        />
      )}
    </svg>
  );
}
