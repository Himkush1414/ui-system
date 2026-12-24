// Status glyphs for the top bar and Control Centre: the icon set (docs/ICONS.md)
// under the names these views use, plus the few that show a value.
import { Icon, type IconName } from "./Icon";

type P = { size?: number; className?: string };
const box = (size = 18) => ({ width: size, height: size, viewBox: "0 0 20 20", fill: "none", "aria-hidden": true });
const of = (name: IconName, fill = false) =>
  function StatusIcon({ size = 18, className }: P) {
    return <Icon name={name} size={size} fill={fill} className={className} />;
  };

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

/** Wi-Fi fan; `level` 0..3 waves lit, the rest dimmed. */
export function Wifi({ size = 18, className = "", level = 3, off = false }: P & { level?: number; off?: boolean }) {
  if (off) return <Icon name="wifi-off" size={size} className={className} />;
  const lit = (["wifi1", "wifi1", "wifi2", "wifi"] as const)[Math.max(0, Math.min(3, level))];
  return (
    <span className={`relative block shrink-0 ${className}`} style={{ width: size, height: size }}>
      {level < 3 && <Icon name="wifi" size={size} fill className="absolute inset-0 opacity-30" />}
      <Icon name={lit} size={size} fill className="absolute inset-0" />
    </span>
  );
}

/** Speaker with 0..2 waves; `muted` draws a cross instead. */
export function Volume({ size = 18, className, level = 3, muted = false }: P & { level?: number; muted?: boolean }) {
  return <Icon name={muted ? "mute" : level >= 2 ? "volume" : level >= 1 ? "volume1" : "volume0"} size={size} className={className} />;
}

export function Bluetooth({ size = 18, className, off = false }: P & { off?: boolean }) {
  return <Icon name={off ? "bluetooth-off" : "bluetooth"} size={size} className={className} />;
}

export const Ethernet = of("network");
export const Sun = of("brightness", true);
export const Moon = of("moon", true);
export const Bell = of("alerts");
export const Switches = of("controls");
/** Hidden tray icons. */
export const Chevron = of("up", true);
export const Play = of("play");
export const Pause = of("pause");
export function Skip({ size = 18, className, back = false }: P & { back?: boolean }) {
  return <Icon name={back ? "previous" : "next"} size={size} className={className} />;
}
export const Airplane = of("airplane", true);
export const Saver = of("leaf");
export const Mirror = of("screen");
export const Gear = of("settings");
export const FourCircles = of("tiles");
export const Captions = of("captions");
export const Mic = of("mic");
export const Snip = of("screenshot");
export const Record = of("record");
export const Smile = of("smile");
export const Clipboard = of("clipboard");
export const Keyboard = of("keyboard");
export const Magnifier = of("zoom");
export const Timer = of("timer");
export const Cast = of("cast");
export const Filters = of("filters");
export const Balance = of("balance");
export const Plus = of("plus");
export const Minus = of("minus");
export const Lock = of("lock");
export const NightLight = of("nightlight");
export const Calculator = of("calculator");

/** Battery pill: 30x14 at 1x, fill by percent, colour by state. */
export function BatteryPill({ percent, charging, saver, height = 14, bolt = charging }: { percent: number; /** Green. */ charging: boolean; saver: boolean; height?: number; /** The sign that it charges. */ bolt?: boolean }) {
  const w = (height * 30) / 14;
  const p = Math.max(0, Math.min(100, percent));
  const color = charging ? "#30D158" : saver ? "#FFD60A" : p < 15 ? "#FF453A" : "currentColor";
  const inner = (w - 6.6) * (p / 100);
  return (
    <svg width={w + 2.5} height={height} viewBox={`0 0 ${w + 2.5} ${height}`} aria-hidden>
      <rect x="0.6" y="0.6" width={w - 1.2} height={height - 1.2} rx="4.2" stroke="currentColor" strokeOpacity=".42" strokeWidth="1.2" fill="none" />
      <rect x="2.4" y="2.4" width={Math.max(inner, p > 0 ? 1.6 : 0)} height={height - 4.8} rx="2.4" fill={color} />
      <path d={`M${w + 0.4} ${height / 2 - 2.4}a2.4 2.4 0 0 1 0 4.8z`} fill="currentColor" fillOpacity=".42" />
      {bolt && (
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

/** Privacy indicator dots: microphone (orange), camera (green), location (violet). */
export function PrivacyDots({ mic, cam, loc }: { mic: boolean; cam: boolean; loc: boolean }) {
  const dot = (c: string) => <span className="size-[7px] rounded-full" style={{ background: c, boxShadow: "0 0 0 var(--line) rgba(0,0,0,.25)" }} />;
  return (
    <span className="flex items-center gap-[3px] rounded-full bg-black/25 px-[5px] py-[3px]">
      {mic && dot("#FF9F0A")}
      {cam && dot("#30D158")}
      {loc && dot("#BF5AF2")}
    </span>
  );
}
