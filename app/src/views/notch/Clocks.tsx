// The closed notch's clock in eight styles. "Classic" is the text it always
// was. All vectors and text, drawn again once a minute (once a second with
// seconds on) and never in between.
import { useId, type ReactNode } from "react";
import { whole, within } from "../../lib/crisp";
import { usePx } from "../parts/Crisp";
import { clock, type ClockFace, type ClockLook } from "../../lib/notch";

type Props = { look: ClockLook; now: Date; k: number; height: number };
const turn = (d: Date) => ({ h: ((d.getHours() % 12) + d.getMinutes() / 60) * 30, m: (d.getMinutes() + d.getSeconds() / 60) * 6, s: d.getSeconds() * 6 });
/** "2:19", "pm": the figures and what this PC's language says beside them. */
export function parts(now: Date, look: Partial<ClockLook>): { hour: string; minute: string; half: string } {
  const [, h, m, half] = /^\D*?(\d+)\D+(\d+)\s*(\D*)$/.exec(clock(now, { hours: look.hours })) ?? ["", clock(now), "", ""];
  return { hour: h, minute: m, half: half.trim() };
}

export function TimeMark({ look, now, k, height }: Props): ReactNode {
  const px = usePx();
  const size = within(height * 0.82, height, px);
  const { hour, minute, half } = parts(now, look);
  const sec = String(now.getSeconds()).padStart(2, "0");
  switch (look.face) {
    case "big":
      return (
        <span className="flex items-baseline font-bold leading-none tabular-nums tracking-[-.055em]" style={{ fontSize: height * 0.74 }}>
          {hour}:{minute}
          {(look.seconds || half) && <span className="font-semibold tracking-normal opacity-70" style={{ fontSize: height * 0.3, marginLeft: 3 * k }}>{look.seconds ? sec : half}</span>}
        </span>
      );
    case "analog":
      return <Analog now={now} size={size} seconds={look.seconds} />;
    case "compass":
      return <Compass now={now} size={size} hour={hour} />;
    case "minimal":
      return (
        <span className="flex items-center leading-none tabular-nums" style={{ gap: 3.5 * k, fontSize: 15 * k }}>
          <span className="font-bold">{hour}</span>
          <span className="rounded-full bg-[var(--n-accent)]" style={{ width: whole(3 * k, px, 2), height: whole(3 * k, px, 2) }} />
          <span className="font-light">{minute}</span>
          {look.seconds && <span className="font-light opacity-65">{sec}</span>}
        </span>
      );
    case "flip":
      return (
        <span className="flex items-center" style={{ gap: 2.5 * k }}>
          {[hour, minute, ...(look.seconds ? [sec] : [])].map((v, i) => (
            <span key={i} className="relative flex items-center justify-center overflow-hidden bg-[color-mix(in_srgb,currentColor_17%,transparent)] font-bold leading-none tabular-nums" style={{ height: within(height * 0.7, height, px), minWidth: whole(height * 0.78, px), padding: `0 ${3.5 * k}px`, borderRadius: 4.5 * k, fontSize: height * 0.49 }}>
              {/* The new number falls into place, as on an airport's board. */}
              <span key={v} style={{ animation: "uis-clock-flip 320ms var(--ease-out) both", transformOrigin: "50% 0" }}>{v}</span>
              <span className="absolute inset-x-0 h-[var(--hair)] bg-[var(--n-pupil)] opacity-55" style={{ top: whole(height * 0.35, px) }} />
            </span>
          ))}
        </span>
      );
    case "ring": {
      const round = 2 * Math.PI * 10.4;
      return (
        <span className="relative flex items-center justify-center" style={{ width: size, height: size }}>
          <svg aria-hidden viewBox="0 0 24 24" className="absolute inset-0 size-full -rotate-90" fill="none" strokeWidth={2.2} strokeLinecap="round">
            <circle cx={12} cy={12} r={10.4} stroke="currentColor" strokeOpacity={0.2} />
            <circle cx={12} cy={12} r={10.4} stroke="var(--n-accent)" strokeDasharray={round} strokeDashoffset={round * (1 - turn(now).m / 360)} style={{ transition: "stroke-dashoffset 600ms ease" }} />
          </svg>
          <span className="font-bold leading-none tabular-nums tracking-[-.04em]" style={{ fontSize: size * 0.46 }}>{hour}</span>
        </span>
      );
    }
    case "tape":
      return <Tape now={now} height={height} look={look} />;
    default:
      return <span className="font-semibold tabular-nums tracking-[-.01em]">{clock(now, look)}</span>;
  }
}

function Analog({ now, size, seconds }: { now: Date; size: number; seconds: boolean }) {
  const { h, m, s } = turn(now);
  return (
    <svg aria-hidden viewBox="0 0 32 32" width={size} height={size} className="block shrink-0" fill="none" strokeLinecap="round">
      <circle cx={16} cy={16} r={15} fill="currentColor" fillOpacity={0.1} stroke="currentColor" strokeOpacity={0.85} strokeWidth={1.6} />
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d={i % 3 ? "M16 3.8v1.1" : "M16 3.6v2.4"} stroke="currentColor" strokeOpacity={i % 3 ? 0.5 : 0.95} strokeWidth={i % 3 ? 1 : 1.6} transform={`rotate(${i * 30} 16 16)`} />
      ))}
      <path d="M16 17.4V9.2" stroke="currentColor" strokeWidth={2.7} transform={`rotate(${h} 16 16)`} />
      <path d="M16 18V6" stroke="currentColor" strokeWidth={1.8} transform={`rotate(${m} 16 16)`} />
      {seconds && <path d="M16 19.6V5.2" stroke="var(--n-accent)" strokeWidth={0.9} transform={`rotate(${s} 16 16)`} />}
      <circle cx={16} cy={16} r={1.7} fill="var(--n-accent)" />
    </svg>
  );
}

/** A compass: the needle points at the hour, the mark on the rim at the minute. */
function Compass({ now, size, hour }: { now: Date; size: number; hour: string }) {
  const { h, m } = turn(now);
  return (
    <svg aria-hidden viewBox="0 0 32 32" width={size} height={size} className="block shrink-0" data-hour={hour}>
      {Array.from({ length: 24 }, (_, i) => (
        <path key={i} d={i % 6 ? "M16 1.2v1.9" : "M16 1v3.4"} stroke="currentColor" strokeOpacity={i % 6 ? 0.4 : 0.95} strokeWidth={i % 6 ? 0.9 : 1.6} strokeLinecap="round" transform={`rotate(${i * 15} 16 16)`} />
      ))}
      <path d="M16 .4l2.7 4.3h-5.4z" fill="var(--n-accent)" transform={`rotate(${m} 16 16)`} />
      <g transform={`rotate(${h} 16 16)`}>
        <path d="M16 5.8L19.3 16h-6.6z" fill="var(--n-accent)" />
        <path d="M16 5.8V16h-3.3z" fill="#fff" fillOpacity={0.28} />
        <path d="M16 26.2L12.7 16h6.6z" fill="currentColor" fillOpacity={0.55} />
      </g>
      <circle cx={16} cy={16} r={1.9} fill="var(--n-pupil)" stroke="currentColor" strokeWidth={1.2} />
    </svg>
  );
}

/** A dial that slides by under a fixed mark: an hour either way. */
function Tape({ now, height, look }: Omit<Props, "k">) {
  const id = useId().replace(/[^\w]/g, "");
  const width = 92;
  const each = 6; // px for ten minutes
  const minutes = now.getHours() * 60 + now.getMinutes();
  const first = Math.ceil((minutes - (width / 2 / each) * 10) / 10) * 10;
  const marks = Array.from({ length: Math.floor(width / each) + 1 }, (_, i) => first + i * 10);
  const name = (min: number) => {
    const h = (((min / 60) % 24) + 24) % 24;
    return parts(new Date(2020, 0, 1, h), look).hour;
  };
  return (
    <svg aria-hidden viewBox="0 0 92 28" height={height * 0.86} className="block shrink-0">
      <defs>
        <linearGradient id={`t${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={0} />
          <stop offset="0.28" stopColor="#fff" />
          <stop offset="0.72" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity={0} />
        </linearGradient>
        <mask id={`m${id}`}>
          <rect width={92} height={28} fill={`url(#t${id})`} />
        </mask>
      </defs>
      <g mask={`url(#m${id})`} fill="currentColor">
        {marks.map((min) => {
          const x = 46 + ((min - minutes) / 10) * each;
          const hour = min % 60 === 0;
          return (
            <g key={min}>
              <rect x={x - 0.6} y={hour ? 3 : min % 30 ? 5.5 : 4.5} width={1.2} height={hour ? 8 : min % 30 ? 3.5 : 5} rx={0.6} opacity={hour ? 1 : 0.5} />
              {hour && Math.abs(x - 46) < 36 && <text x={x} y={23.5} textAnchor="middle" fontSize={11.5} fontWeight={650} style={{ fontVariantNumeric: "tabular-nums" }}>{name(min)}</text>}
            </g>
          );
        })}
      </g>
      <path d="M46 1v12.5" stroke="var(--n-accent)" strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}

/** Beside a tall clock the date stands in two short lines. */
export function DateMark({ look, now, date, k, height, color, style }: Props & { date: string; color?: string; style?: React.CSSProperties }) {
  if (!date) return null;
  const soft = !color;
  const words = date.split(" ");
  if (TALL.includes(look.face) && words.length > 1 && look.date !== "numeric")
    return (
      <span className={`flex flex-col justify-center text-left font-semibold ${soft ? "opacity-75" : ""}`} style={{ color, fontSize: Math.min(11.5 * k, height * 0.33), lineHeight: 1.18, ...style }}>
        <span className="font-bold">{words[0]}</span>
        <span>{words.slice(1).join(" ")}</span>
      </span>
    );
  return <span className={`font-medium ${soft ? "opacity-75" : ""}`} style={{ color, ...style }} data-now={now.getDate()}>{date}</span>;
}
const TALL: ClockFace[] = ["big", "analog", "compass", "ring", "flip"];
