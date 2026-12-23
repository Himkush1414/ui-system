// The pages as one grid of tiles: how the open notch starts when its content is
// arranged that way (lib/notch.ts, ARRANGE). A tile says what is going on there.
import type { CSSProperties } from "react";
import { PAGE_LIGHT } from "../../lib/backgrounds";
import { hex, mix, rgb } from "../../lib/colour";
import { TILES } from "../../lib/notch";
import { useClock } from "../../lib/shellHooks";
import { Icon, type IconName } from "../parts/Icon";
import type { NotchTab, PagesProps } from "./Pages";
import { ring, soft, softer } from "./ui";
import { useWeather } from "./Weather";

const light = (c: string): CSSProperties => ({ background: `linear-gradient(180deg, ${hex(mix(rgb(c)!, [255, 255, 255], 0.12))}, ${hex(mix(rgb(c)!, [0, 0, 0], 0.2))})` });

export function GridPage({ p }: { p: PagesProps }) {
  const now = useClock(false);
  const { data } = useWeather(p.n.weather, 0);
  const news = p.notices.items.length + p.history.length;
  const says: Partial<Record<NotchTab, string>> = {
    music: p.media?.playing ? (p.media.title ?? undefined) : undefined,
    calendar: now.toLocaleDateString([], { weekday: "short", day: "numeric" }),
    weather: data ? `${Math.round(data.now.temp)}°` : undefined,
    timers: p.focus ? "Focus on" : p.timers.length ? `${p.timers.length} running` : undefined,
    alerts: news ? `${news} new` : undefined,
    controls: p.power?.hasBattery && p.power.percent !== null ? `${p.power.percent} %` : undefined,
  };
  const all: { id: NotchTab; label: string; icon: IconName }[] = [
    { id: "home", label: "Home", icon: "home" },
    ...p.tiles.map((id) => TILES.find((t) => t.id === id)!),
    { id: "setup", label: "Settings", icon: "settings" },
  ];
  const columns = all.length <= 8 ? 4 : all.length <= 10 ? 5 : 6;
  return (
    <div role="group" aria-label="All pages" data-grid className="uis-scroll grid size-full auto-rows-[minmax(62px,1fr)] gap-[6px] overflow-y-auto" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {all.map((t) => (
        <button key={t.id} type="button" aria-label={t.label} onClick={() => p.onTab(t.id)} className={`flex min-w-0 flex-col items-center justify-center gap-[3px] rounded-[15px] px-[5px] shadow-[inset_0_1px_0_color-mix(in_srgb,currentColor_12%,transparent)] transition-[background,transform] duration-150 active:scale-[.96] ${soft} ${softer} ${ring}`}>
          <span className="flex size-[27px] items-center justify-center rounded-[8.5px] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.28),0_1px_3px_rgba(0,0,0,.3)]" style={light(PAGE_LIGHT[t.id] ?? (t.id === "music" ? "#e0508a" : t.id === "home" ? "#5a6fd8" : "#6f7686"))}>
            <Icon name={t.icon} size={17} fill />
          </span>
          <span className="w-full truncate text-center text-[11.5px] font-medium leading-[1.2]">{t.label.split(" and ")[0].replace(" monitor", "")}</span>
          {says[t.id] && <span className="-mt-[3px] w-full truncate text-center text-[10.5px] leading-[1.15] opacity-65">{says[t.id]}</span>}
        </button>
      ))}
    </div>
  );
}
