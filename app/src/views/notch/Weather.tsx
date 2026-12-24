// The weather: the places someone picked, home first. Only the one that is on
// the screen is asked about (src-tauri/src/weather.rs).
import { EASE } from "../../lib/motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { ipc } from "../../lib/ipc";
import { setOverride, type Settings } from "../../lib/settings";
import { useClock } from "../../lib/shellHooks";
import { amount, cityPlace, forecast, MOST_PLACES, placed, places, plain, usesF, type City, type Report } from "../../lib/weather";
import { Icon } from "../parts/Icon";
import { SkyArt } from "../parts/SkyArt";
import { Chip, Empty, Field, RoundButton, Solid, Tile, ring, soft, softer, useHost } from "./ui";

type W = Settings["notch"]["weather"];
const keep = (w: W, list: City[], on = w.on) => setOverride(["notch", "weather"], { ...w, ...placed(list), on: on && list.length > 0 });

/** One place's weather, asked for while the page is seen. */
export function useWeather(w: W, at = 0) {
  const now = useClock(false);
  const city: City | null = places(w)[at] ?? null;
  const [got, setGot] = useState<(Report & { of: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lat, lon, tz] = [city?.lat ?? 0, city?.lon ?? 0, city?.tz ?? ""];
  const of = `${lat},${lon}`;
  const asks = w.on && !!city;
  useEffect(() => {
    setError(null);
    if (!asks) return setGot(null);
    let alive = true;
    const ask = () => ipc.weather(lat, lon).then((d) => alive && (setGot({ ...d, of }), setError(null))).catch((e) => alive && (setGot(null), setError(String(e))));
    void ask();
    const t = window.setInterval(ask, 30 * 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [asks, lat, lon, of]);
  const f = usesF(w.units, navigator.language);
  // Never one place's weather under another's name.
  const mine = got?.of === of ? got : null;
  const data = useMemo(() => (mine ? forecast(mine.steps, tz, now.getTime(), f) : null), [mine, tz, now, f]);
  return { city, data, error, old: mine?.old ? mine.at : null };
}

/** Type a city, pick it from the app's own list. Nothing is asked online. */
export function CityField({ first, onPick, focus }: { first?: string; onPick: (c: City) => void; focus?: boolean }) {
  const [text, setText] = useState(first ?? "");
  const [found, setFound] = useState<City[]>([]);
  useEffect(() => {
    let alive = true;
    void ipc.cities(plain(text)).then((c) => alive && setFound(c)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [text]);
  return (
    <div className="flex min-h-0 w-full flex-col gap-[6px]">
      <span className="flex shrink-0">
        <Field value={text} onChange={setText} onEnter={() => found[0] && onPick(found[0])} icon="search" label="City" placeholder="City or town" focus={focus} />
      </span>
      {text.trim().length > 1 && (
        <div className="uis-scroll grid min-h-0 grid-cols-2 gap-x-[6px] overflow-y-auto">
          {found.map((c) => (
            <button key={`${c.name}${c.lat}${c.lon}`} type="button" onClick={() => onPick(c)} className={`flex h-[28px] min-w-0 items-baseline gap-[7px] rounded-[8px] px-[9px] leading-[28px] text-left ${softer} ${ring}`}>
              <span className="truncate text-[12.5px] font-medium">{c.name}</span>
              <span className="min-w-[40px] flex-1 truncate text-[11px] opacity-75">{cityPlace(c)}</span>
            </button>
          ))}
          {!found.length && <span className="col-span-2 py-[6px] text-center text-[12px] opacity-75">No city of that name in the list. A larger one nearby has the same weather.</span>}
        </div>
      )}
    </div>
  );
}

/** The places: the first is home. In the notch's settings and on the page. */
export function Places({ w }: { w: W }) {
  const list = places(w);
  const [adding, setAdding] = useState(false);
  if (adding || !list.length)
    return (
      <div className="flex max-h-[190px] flex-col gap-[7px]">
        <span className="flex h-[28px] shrink-0 items-center gap-[4px] text-[12.5px] font-semibold">
          {list.length > 0 && <RoundButton icon="left" label="Back" size={26} iconSize={14} onClick={() => setAdding(false)} />}
          {list.length ? "Add a place" : "Which city?"}
        </span>
        <CityField
          first={list.length ? "" : w.place}
          focus={adding}
          onPick={(c) => {
            keep(w, [...list, c], true);
            setAdding(false);
          }}
        />
      </div>
    );
  return (
    <div className="flex flex-col gap-[4px]">
      {list.map((c, i) => (
        <div key={`${c.lat},${c.lon}`} className={`group flex h-[34px] items-center gap-[9px] rounded-[10px] pl-[11px] pr-[4px] ${soft}`}>
          <Icon name={i ? "pin" : "home"} size={15} fill={!i} />
          <span className="min-w-0 flex-1 truncate text-[12.5px]">
            <span className="font-medium">{c.name}</span> <span className="opacity-75">{cityPlace(c)}</span>
          </span>
          {i > 0 && <Chip onClick={() => keep(w, [c, ...list.filter((x) => x !== c)])}>Make home</Chip>}
          <RoundButton icon="close" label={`Take away ${c.name}`} size={26} iconSize={12} onClick={() => keep(w, list.filter((x) => x !== c))} />
        </div>
      ))}
      {list.length < MOST_PLACES && (
        <button type="button" onClick={() => setAdding(true)} className={`flex h-[32px] items-center gap-[9px] rounded-[10px] px-[11px] text-left text-[12.5px] ${softer} ${ring}`}>
          <Icon name="plus" size={15} /> Add a place
        </button>
      )}
    </div>
  );
}

/** One dot for each place, the shown one long. */
export function PlaceDots({ list, at, onAt }: { list: City[]; at: number; onAt: (i: number) => void }) {
  if (list.length < 2) return null;
  return (
    <span role="radiogroup" aria-label="Places" className="flex h-[16px] items-center">
      {list.map((c, i) => (
        <button key={`${c.lat},${c.lon}`} type="button" role="radio" aria-checked={i === at} aria-label={i ? c.name : `${c.name}, home`} title={c.name} onClick={() => onAt(i)} className={`flex h-[16px] items-center justify-center rounded-full px-[4px] ${ring}`}>
          <span className={`block h-[6px] rounded-full bg-current transition-[width,opacity] duration-200 ${i === at ? "w-[14px]" : "w-[6px] opacity-45"}`} />
        </button>
      ))}
    </span>
  );
}

/** Pull it aside, two fingers sideways, or the arrow keys: the next place. */
function useTurn(count: number, at: number, go: (to: number) => void) {
  const { reduce } = useHost();
  const el = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; at: number } | null>(null);
  const wheel = useRef({ sum: 0, free: 0 });
  const was = useRef(at);
  useEffect(() => {
    const way = Math.sign(at - was.current);
    was.current = at;
    if (way && !reduce) el.current?.animate([{ transform: `translateX(${way * 60}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 240, easing: EASE.move });
  }, [at, reduce]);
  const pull = (dx: number, ms: number) => {
    if (!el.current) return;
    el.current.style.transition = ms ? `transform ${ms}ms var(--ease-move)` : "none";
    el.current.style.transform = dx ? `translateX(${dx}px)` : "";
  };
  const step = (way: number) => at + way >= 0 && at + way < count && (go(at + way), true);
  const end = (e: React.PointerEvent) => {
    const f = from.current;
    from.current = null;
    if (!f) return;
    const dx = e.clientX - f.x;
    const fast = Math.abs(dx) / Math.max(1, e.timeStamp - f.at) > 0.5;
    const turned = e.type === "pointerup" && (Math.abs(dx) > 80 || (fast && Math.abs(dx) > 24)) && step(dx < 0 ? 1 : -1);
    pull(0, turned ? 0 : 220);
  };
  if (count < 2) return { ref: el };
  return {
    ref: el,
    "data-wheel": true,
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      from.current = { x: e.clientX, at: e.timeStamp };
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!from.current) return;
      const dx = e.clientX - from.current.x;
      const there = at + (dx < 0 ? 1 : -1);
      pull(there >= 0 && there < count ? dx : dx * 0.18, 0);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onWheel: (e: React.WheelEvent) => {
      const s = wheel.current;
      if (e.timeStamp < s.free || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      s.sum += e.deltaX;
      if (Math.abs(s.sum) < 70) return;
      step(Math.sign(s.sum));
      s.sum = 0;
      s.free = e.timeStamp + 400;
    },
  };
}

const deg = (v: number) => `${Math.round(v)}°`;

export function WeatherPage({ n }: { n: Settings["notch"] }) {
  const w = n.weather;
  const { dark, reduce } = useHost();
  const list = places(w);
  const [picked, setPicked] = useState(0);
  const at = Math.min(picked, Math.max(0, list.length - 1));
  const { city, data, error, old } = useWeather(w, at);
  const [editing, setEditing] = useState(false);
  const turn = useTurn(list.length, at, setPicked);
  const dots = <PlaceDots list={list} at={at} onAt={setPicked} />;
  if (editing || !city)
    return (
      <div className="uis-scroll mx-auto flex h-full max-w-[440px] flex-col gap-[8px] overflow-y-auto pt-[2px]">
        <span className="flex shrink-0 items-start gap-[10px] text-[12px] leading-[1.45]">
          <Icon name="weather" size={26} />
          <span className="flex-1 opacity-80">Pick a city from the list in the app. Only its position is then sent, to MET Norway, while the weather is on screen. Where you are is never read.</span>
          {city && <Chip on onClick={() => setEditing(false)}>Done</Chip>}
        </span>
        <Places w={w} />
      </div>
    );
  if (!w.on)
    return (
      <Empty icon="weather" title="The weather is off" action={<Solid onClick={() => setOverride(["notch", "weather", "on"], true)}>Turn it on</Solid>}>
        While it is on screen, the position of {city.name} goes to MET Norway, and nothing else.
      </Empty>
    );
  if (error)
    return (
      <Empty
        icon="weather"
        title="No weather right now"
        action={
          <span className="flex flex-col items-center gap-[8px]">
            <Chip on onClick={() => setEditing(true)}>Places</Chip>
            {dots}
          </span>
        }
      >
        {error}
      </Empty>
    );
  if (!data) return <Empty icon="weather" title="Looking outside" action={dots} />;
  const c = data.now;
  const today = data.days[0];
  const [lo, hi] = [Math.min(...data.days.map((d) => d.lo)), Math.max(...data.days.map((d) => d.hi))];
  const wet = data.hours.some((h) => amount(h.rain, h.chance));
  return (
    <div {...turn} tabIndex={list.length > 1 ? 0 : undefined} role="group" aria-roledescription="place" aria-label={`Weather in ${city.name}`} className={`grid h-full touch-none grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] gap-[14px] rounded-[14px] ${ring}`}
      onKeyDown={(e) => {
        const way = e.target === e.currentTarget ? { ArrowRight: 1, ArrowLeft: -1 }[e.key] : undefined;
        if (!way) return;
        e.preventDefault();
        if (list[at + way]) setPicked(at + way);
      }}
    >
      <div className="flex min-h-0 flex-col justify-between pl-[2px]">
        <div className="flex items-center gap-[10px]">
          <SkyArt art={c.sky.art} size={68} dark={dark} still={reduce} />
          <span className="text-[50px] font-semibold leading-none tabular-nums tracking-[-.045em]">{deg(c.temp)}</span>
          {today && (
            <span className="flex flex-col gap-[3px] text-[12px] font-medium leading-none tabular-nums">
              <span className="flex items-center gap-[2px]"><Icon name="up" size={11} /><span className="sr-only">High </span>{deg(today.hi)}</span>
              <span className="flex items-center gap-[2px] opacity-75"><Icon name="down" size={11} /><span className="sr-only">Low </span>{deg(today.lo)}</span>
            </span>
          )}
        </div>
        <div>
          <button type="button" onClick={() => setEditing(true)} className={`-ml-[6px] flex max-w-full items-center gap-[6px] rounded-[8px] px-[6px] py-[1px] text-[14px] font-semibold ${softer} ${ring}`} title="Places">
            {at === 0 && list.length > 1 && <Icon name="home" size={13} fill />}
            <span className="truncate">{city.name}</span>
            <Icon name="edit" size={12} />
          </button>
          <div className="truncate text-[12px] opacity-85">
            {c.sky.text}. Feels like {deg(c.feels)}
          </div>
          <div className="mt-[4px] flex items-center gap-[11px] whitespace-nowrap text-[12px]">
            {data.soon && (
              <span className="flex min-w-0 items-center gap-[4px] font-medium">
                <Icon name={data.soon.startsWith("Snow") ? "snow" : data.soon.startsWith("Dry") ? "leaf" : "rain"} size={14} /> <span className="truncate">{data.soon}</span>
              </span>
            )}
            <span className="flex items-center gap-[3px] opacity-80" title="Humidity"><Icon name="drop" size={12} /> {Math.round(c.humidity)} %</span>
            <span className="flex items-center gap-[3px] opacity-80" title="Wind"><Icon name="wind" size={13} /> {Math.round(c.wind)} {data.wind}</span>
          </div>
        </div>
        <div className="flex h-[16px] items-center gap-[10px]">
          {dots}
          <button type="button" onClick={() => void ipc.launch("https://www.met.no/en")} className={`truncate rounded text-[10.5px] opacity-75 hover:opacity-100 ${ring}`}>
            {old ? `Offline. As of ${new Date(old).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, MET Norway` : "Data from MET Norway"}
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-col gap-[8px]">
        <Tile className="flex shrink-0 justify-between px-[13px] py-[7px]">
          {data.hours.map((h) => (
            <span key={h.at} title={h.sky.text} className="flex min-w-[30px] flex-col items-center gap-[2px] text-[11.5px] leading-[1.25] tabular-nums">
              <span className="opacity-75">{h.at}</span>
              <SkyArt art={h.sky.art} size={24} dark={dark} still />
              <span className="font-medium">{deg(h.temp)}</span>
              {wet && <span className="h-[12px] whitespace-nowrap text-[10px] text-[var(--n-accent)]">{amount(h.rain, h.chance)}</span>}
            </span>
          ))}
        </Tile>
        <Tile className="flex min-h-0 flex-1 flex-col justify-evenly px-[13px] py-[3px] text-[12px]">
          {data.days.slice(0, wet ? 4 : 5).map((d) => (
            <div key={d.name} title={d.sky.text} className="flex items-center gap-[8px] leading-none tabular-nums">
              <span className="w-[40px] truncate leading-[1.3]">{d.name}</span>
              <SkyArt art={d.sky.art} size={20} dark={dark} still />
              <span className="w-[37px] whitespace-nowrap text-[10.5px] text-[var(--n-accent)]">{amount(d.rain, d.chance)}</span>
              <span className="w-[27px] text-right opacity-75">{deg(d.lo)}</span>
              <span className={`relative h-[4px] flex-1 rounded-full ${soft}`}>
                <span className="absolute inset-y-0 rounded-full bg-[linear-gradient(90deg,#4aa8ff,#ffb63d)]" style={{ left: `${(100 * (d.lo - lo)) / Math.max(1, hi - lo)}%`, right: `${(100 * (hi - d.hi)) / Math.max(1, hi - lo)}%` }} />
              </span>
              <span className="w-[27px] font-medium">{deg(d.hi)}</span>
            </div>
          ))}
        </Tile>
      </div>
    </div>
  );
}
