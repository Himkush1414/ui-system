// Pages that look things up: search, weather, the system monitor and screen
// time. Each asks only while it is open.
import { useEffect, useMemo, useRef, useState } from "react";
import { calc, formatNumber } from "../../lib/calc";
import { ipc, type SysDetail } from "../../lib/ipc";
import { rankLauncher, type Result } from "../../lib/launcherRank";
import { age, dateText } from "../../lib/notch";
import { setOverride, type Settings } from "../../lib/settings";
import { PAGE_NAMES, openSetting, settingsIndex } from "../../lib/settingsSearch";
import { useClock } from "../../lib/shellHooks";
import { cityPlace, forecast, plain, usesF, type City, type Step } from "../../lib/weather";
import { WINDOWS_SETTINGS } from "../../lib/winSettings";
import { Icon, type IconName } from "../parts/Icon";
import { AppIcon, Chip, Empty, Field, RoundButton, Solid, Tile, ring, soft, softer, useHost } from "./ui";

// ------------------------------------------------------------------ search

export function SearchPage() {
  const now = useClock(false).getTime();
  const { close } = useHost();
  const [q, setQ] = useState("");
  const [apps, setApps] = useState<{ name: string; target: string }[]>([]);
  const [recent, setRecent] = useState<{ name: string; path: string; at: number }[]>([]);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    void ipc.launcherApps().then(setApps).catch(() => {});
    void ipc.recentFiles().then(setRecent).catch(() => {});
  }, []);
  useEffect(() => setCopied(false), [q]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const files = words.length ? recent.filter((f) => words.every((w) => f.name.toLowerCase().includes(w))) : recent;
  const found = useMemo<Result[]>(() => {
    const sum = calc(q);
    return [...(sum === null ? [] : [{ kind: "sum" as const, title: `= ${formatNumber(sum)}`, sub: "Enter copies the answer", key: "sum", value: formatNumber(sum) }]), ...rankLauncher(q, apps, settingsIndex(), WINDOWS_SETTINGS, PAGE_NAMES)].slice(0, 12);
  }, [q, apps]);
  const openFile = (path: string) => void ipc.launch(path).then(close).catch(() => {});
  const open = async (r: Result) => {
    if (r.kind === "sum") {
      await navigator.clipboard.writeText(r.value!).catch(() => {});
      return setCopied(true);
    }
    if (r.kind === "app") await ipc.launch(r.target!).catch(() => {});
    else if (r.kind === "windows") await ipc.openSettingsPage(r.target!).catch(() => {});
    else await openSetting(r.page!, r.title);
    // A setting of the notch shows right here.
    if (!r.page?.startsWith("notch:")) close();
  };
  const row = `flex h-[34px] min-w-0 items-center gap-[10px] rounded-[10px] px-[9px] text-left ${ring} ${softer}`;
  const icon: Record<Result["kind"], IconName> = { sum: "calculator", app: "app", setting: "controls", windows: "settings" };
  return (
    <div className="flex h-full flex-col gap-[8px]">
      <div className="flex shrink-0">
        <Field value={q} onChange={setQ} icon="search" placeholder="Search apps, files, settings, or type a sum" onEnter={() => (found[0] ? void open(found[0]) : files[0] && openFile(files[0].path))} />
      </div>
      <div className="uis-scroll min-h-0 flex-1 overflow-y-auto">
        {!!q && (
          <div className="grid grid-cols-2 gap-x-[8px]">
            {found.map((r) => (
              <button key={r.key} type="button" onClick={() => void open(r)} className={row}>
                {r.kind === "app" ? <AppIcon source={r.target!} size={22} /> : <span className="flex w-[22px] justify-center opacity-80"><Icon name={icon[r.kind]} size={18} /></span>}
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{r.title}</span>
                <span className="shrink-0 truncate text-[11px] opacity-70">{r.kind === "sum" && copied ? "Copied" : (r.sub ?? "")}</span>
              </button>
            ))}
          </div>
        )}
        {files.length > 0 && (
          <div className="flex h-[22px] items-center justify-between px-[4px] text-[11.5px] opacity-100">
            <span>{q ? "Files" : "Recent"}</span>
            {!q && <Chip onClick={() => setRecent([])}>Hide</Chip>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-x-[8px]">
          {files.slice(0, q ? 10 : 24).map((f) => (
            <button key={f.path} type="button" onClick={() => openFile(f.path)} className={row}>
              <AppIcon source={f.path} size={22} />
              <span className="min-w-0 flex-1 truncate text-[12.5px]">{f.name}</span>
              <span className="shrink-0 text-[11px] tabular-nums opacity-70">{age(f.at, now)}</span>
            </button>
          ))}
        </div>
        {!!q && !found.length && !files.length && <Empty icon="search" title="Nothing found" />}
        {!q && !files.length && <Empty icon="search" title="Search this PC" >Apps, settings, recent files and sums. Nothing goes online.</Empty>}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- weather

/** The picked city's weather, asked for while the page is seen. */
export function useWeather(w: Settings["notch"]["weather"]) {
  const now = useClock(false);
  const city: City | null = w.city.name ? w.city : null;
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { lat, lon, tz } = w.city;
  const asks = w.on && !!city;
  useEffect(() => {
    setSteps(null);
    setError(null);
    if (!asks) return;
    let alive = true;
    const ask = () => ipc.weather(lat, lon).then((d) => alive && (setSteps(d), setError(null))).catch((e) => alive && setError(String(e)));
    void ask();
    const t = window.setInterval(ask, 30 * 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [asks, lat, lon]);
  const f = usesF(w.units, navigator.language);
  const data = useMemo(() => (steps ? forecast(steps, tz, now.getTime(), f) : null), [steps, tz, now, f]);
  return { city, data, error };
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
              <span className="min-w-[40px] flex-1 truncate text-[11px] opacity-65">{cityPlace(c)}</span>
            </button>
          ))}
          {!found.length && <span className="col-span-2 py-[6px] text-center text-[12px] opacity-70">No city of that name in the list. A larger one nearby has the same weather.</span>}
        </div>
      )}
    </div>
  );
}

export function WeatherPage({ n }: { n: Settings["notch"] }) {
  const w = n.weather;
  const { city, data, error } = useWeather(w);
  const [asking, setAsking] = useState(!w.on || !city);
  if (asking || !w.on || !city)
    return (
      <div className="mx-auto flex h-full max-w-[440px] flex-col gap-[9px] pt-[2px]">
        <span className="flex shrink-0 items-start gap-[10px] text-[12px] leading-[1.45]">
          <Icon name="weather" size={26} />
          <span className="flex-1 opacity-80">Pick a city from the list in the app. Only its position is then sent, to MET Norway, while the weather is on screen. Where you are is never read.</span>
          {w.on && city && <Chip onClick={() => setAsking(false)}>Back</Chip>}
        </span>
        <CityField
          first={city?.name ?? w.place}
          onPick={(c) => {
            setOverride(["notch", "weather"], { ...w, city: c, on: true });
            setAsking(false);
          }}
        />
      </div>
    );
  const change = (
    <Chip on onClick={() => setAsking(true)}>
      Change the city
    </Chip>
  );
  if (error)
    return (
      <Empty icon="weather" title="No weather right now" action={change}>
        {error}
      </Empty>
    );
  if (!data) return <Empty icon="weather" title="Looking outside" />;
  const c = data.now;
  const deg = (v: number) => `${Math.round(v)}°`;
  const [lo, hi] = [Math.min(...data.days.map((d) => d.lo)), Math.max(...data.days.map((d) => d.hi))];
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-[12px]">
      <div className="flex min-h-0 flex-col justify-between">
        <div className="flex items-center gap-[12px]">
          <span className="text-[var(--n-accent)]">
            <Icon name={c.sky.icon} size={46} />
          </span>
          <span className="text-[44px] font-semibold leading-none tabular-nums tracking-[-.04em]">{deg(c.temp)}</span>
        </div>
        <div>
          <button type="button" onClick={() => setAsking(true)} className={`flex max-w-full items-center gap-[5px] rounded-[7px] font-semibold ${ring}`} title="Change the city">
            <span className="truncate">{city.name}</span>
            <Icon name="edit" size={12} />
          </button>
          <div className="truncate text-[12px] opacity-80">
            {c.sky.text}. Feels like {deg(c.feels)}
          </div>
          <div className="mt-[3px] flex items-center gap-[12px] text-[12px] opacity-80">
            <span className="flex items-center gap-[4px]">
              <Icon name="drop" size={13} /> {Math.round(c.humidity)} %
            </span>
            <span className="flex items-center gap-[4px]">
              <Icon name="wind" size={14} /> {Math.round(c.wind)} {data.wind}
            </span>
          </div>
        </div>
        <button type="button" onClick={() => void ipc.launch("https://www.met.no/en")} className={`self-start rounded text-[10.5px] opacity-70 hover:opacity-100 ${ring}`}>
          Data from MET Norway
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-[8px]">
        <Tile className="flex justify-between px-[13px] py-[8px]">
          {data.hours.map((h) => (
            <span key={h.at} className="flex flex-col items-center gap-[4px] text-[11.5px] tabular-nums">
              <span className="opacity-70">{h.at}</span>
              <Icon name={h.sky.icon} size={17} />
              <span className="font-medium">{deg(h.temp)}</span>
            </span>
          ))}
        </Tile>
        <Tile className="flex min-h-0 flex-1 flex-col justify-evenly px-[13px] py-[5px] text-[12px]">
          {data.days.map((d) => (
            <div key={d.name} title={d.sky.text} className="flex items-center gap-[9px] tabular-nums">
              <span className="w-[42px] truncate">{d.name}</span>
              <Icon name={d.sky.icon} size={16} />
              <span className="w-[26px] text-right opacity-70">{deg(d.lo)}</span>
              <span className={`relative h-[4px] flex-1 rounded-full ${soft}`}>
                <span className="absolute inset-y-0 rounded-full bg-[var(--n-accent)]" style={{ left: `${(100 * (d.lo - lo)) / Math.max(1, hi - lo)}%`, right: `${(100 * (hi - d.hi)) / Math.max(1, hi - lo)}%` }} />
              </span>
              <span className="w-[26px] font-medium">{deg(d.hi)}</span>
            </div>
          ))}
        </Tile>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ system

const LONG = 40;
type Sample = { cpu: number; memory: number; gpu: number | null; disk: number | null; net: number };
const bytes = (b: number) => (b < 1024 ? `${Math.round(b)} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB` : `${(b / 1073741824).toFixed(b < 10737418240 ? 1 : 0)} GB`);

export function SystemPage() {
  const [past, setPast] = useState<Sample[]>([]);
  const [d, setD] = useState<SysDetail | null>(null);
  const [memory, setMemory] = useState({ used: 0, total: 0 });
  const [by, setBy] = useState<"cpu" | "memory">("cpu");
  useEffect(() => {
    let alive = true;
    const look = async () => {
      const [u, x] = await Promise.all([ipc.usage(), ipc.sysDetail()]).catch(() => [null, null] as const);
      if (!alive || !u || !x) return;
      setD(x);
      setMemory({ used: u.memory_used_gb, total: u.memory_total_gb });
      setPast((p) => [...p, { cpu: u.cpu, memory: u.memory, gpu: x.gpu, disk: x.disk, net: x.down + x.up }].slice(-LONG));
    };
    void look();
    const soon = window.setTimeout(look, 700);
    const t = window.setInterval(look, 2000);
    return () => {
      alive = false;
      clearTimeout(soon);
      clearInterval(t);
      void ipc.sysDetailStop();
    };
  }, []);
  const last = past.at(-1);
  const most = Math.max(200_000, ...past.map((p) => p.net));
  const parts: { icon: IconName; name: string; value: string; line: (number | null)[] }[] = [
    { icon: "cpu", name: "Processor", value: last ? `${Math.round(last.cpu)} %` : "", line: past.map((p) => p.cpu) },
    { icon: "memory", name: "Memory", value: last ? `${memory.used.toFixed(1)} / ${Math.round(memory.total)} GB` : "", line: past.map((p) => p.memory) },
    { icon: "screen", name: "Graphics", value: last?.gpu == null ? "" : `${Math.round(last.gpu)} %`, line: past.map((p) => p.gpu) },
    { icon: "drive", name: "Disk", value: last?.disk == null ? "" : `${Math.round(last.disk)} %`, line: past.map((p) => p.disk) },
    { icon: "network", name: "Network", value: d ? `${bytes(d.down)}/s` : "", line: past.map((p) => (100 * p.net) / most) },
  ];
  const apps = [...(d?.apps ?? [])].sort((a, b) => b[by] - a[by]).slice(0, 8);
  return (
    <div className="grid h-full grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] gap-[12px]">
      <div className="uis-scroll flex min-h-0 flex-col justify-between gap-[5px] overflow-y-auto">
        {parts.map((p) => (
          <div key={p.name} className="flex items-center gap-[9px]">
            <Icon name={p.icon} size={17} className="opacity-80" />
            <span className="w-[100px] leading-[1.2]">
              <span className="block text-[11.5px] opacity-70">{p.name}</span>
              <span className="block truncate text-[12.5px] font-semibold tabular-nums">{p.value || "–"}</span>
            </span>
            <Spark line={p.line} />
          </div>
        ))}
        <div className="flex gap-[12px] pt-[1px]">
          {(d?.drives ?? []).slice(0, 3).map((x) => (
            <button key={x.letter} type="button" onClick={() => void ipc.launch(`${x.letter}\\`)} title={x.name || x.letter} className={`min-w-0 flex-1 rounded-[7px] text-left text-[11px] ${ring}`}>
              <span className="flex justify-between tabular-nums">
                <span className="font-medium">{x.letter}</span>
                <span className="truncate opacity-70">{bytes(x.free)} free</span>
              </span>
              <span className={`mt-[3px] block h-[4px] overflow-hidden rounded-full ${soft}`}>
                <span className="block h-full origin-left rounded-full bg-[var(--n-accent)]" style={{ width: `${(100 * (x.total - x.free)) / Math.max(1, x.total)}%` }} />
              </span>
            </button>
          ))}
        </div>
      </div>
      <Tile className="flex min-h-0 flex-col px-[6px] py-[6px]">
        <div className="flex shrink-0 items-center">
          <Chip on={by === "cpu"} onClick={() => setBy("cpu")}>
            Processor
          </Chip>
          <Chip on={by === "memory"} onClick={() => setBy("memory")}>
            Memory
          </Chip>
          <span className="flex-1" />
          <RoundButton icon="external" label="Open Task Manager" size={26} iconSize={15} onClick={() => void ipc.action("task-manager")} />
        </div>
        <div className="uis-scroll mt-[3px] min-h-0 flex-1 overflow-y-auto">
          {apps.map((a) => (
            <div key={a.exe} className="flex h-[21px] items-center gap-[8px] px-[9px] text-[12px]">
              <span className="min-w-0 flex-1 truncate">{a.name}</span>
              <span className="tabular-nums opacity-80">{by === "cpu" ? `${a.cpu.toFixed(1)} %` : bytes(a.memory)}</span>
            </div>
          ))}
        </div>
      </Tile>
    </div>
  );
}

function Spark({ line }: { line: (number | null)[] }) {
  const pts = line.map((v, i) => [((i + LONG - line.length) * 100) / (LONG - 1), 24 - (22 * Math.min(100, Math.max(0, v ?? 0))) / 100]);
  const d = pts.length > 1 ? `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}` : "";
  return (
    <svg viewBox="0 0 100 25" preserveAspectRatio="none" className="h-[27px] min-w-0 flex-1" aria-hidden>
      <path d="M0 24.5H100" stroke="currentColor" strokeOpacity={0.16} vectorEffect="non-scaling-stroke" />
      {d && (
        <>
          <path d={`${d}V25H${pts[0][0].toFixed(1)}Z`} fill="var(--n-accent)" opacity={0.2} />
          <path d={d} fill="none" stroke="var(--n-accent)" strokeWidth={1.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </svg>
  );
}

// -------------------------------------------------------------- screen time

const long = (s: number) => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`);
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function ScreenTimePage({ on }: { on: boolean }) {
  const now = useClock(false);
  const [days, setDays] = useState<Record<string, Record<string, number>>>({});
  const [back, setBack] = useState(0);
  const [asked, setAsked] = useState(false);
  const look = useRef(() => void ipc.screentime().then(setDays).catch(() => {}));
  useEffect(() => {
    if (!on) return;
    look.current();
    const t = window.setInterval(look.current, 10_000);
    return () => clearInterval(t);
  }, [on]);
  if (!on)
    return (
      <Empty icon="history" title="Screen time is off" action={<Solid onClick={() => setOverride(["notch", "screentime", "on"], true)}>Turn it on</Solid>}>
        Counts how long each app is in front of you: its name and minutes, never window titles or pages. Seven days are kept, on this PC only.
      </Empty>
    );
  const week = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i));
  const total = (d: Date) => Object.values(days[key(d)] ?? {}).reduce((a, b) => a + b, 0);
  const most = Math.max(3600, ...week.map(total));
  const day = week[6 - back];
  const apps = Object.entries(days[key(day)] ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 12);
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-[14px]">
      <div className="flex min-h-0 flex-col">
        <span className="text-[12px] opacity-75">{back ? dateText(day, "short") : "Today"}</span>
        <span className="text-[25px] font-semibold leading-[1.2] tabular-nums tracking-[-.02em]">{long(total(day))}</span>
        <div className="mt-[8px] flex min-h-0 flex-1 items-stretch gap-[6px]">
          {week.map((d, i) => (
            <button key={key(d)} type="button" aria-label={`${dateText(d, "short")}: ${long(total(d))}`} aria-pressed={i === 6 - back} onClick={() => setBack(6 - i)} className={`flex flex-1 flex-col items-center justify-end gap-[4px] rounded-[8px] ${ring}`}>
              <span className="flex min-h-0 w-full flex-1 items-end">
                <span className={`block w-full rounded-[5px] ${i === 6 - back ? "bg-[var(--n-accent)]" : "bg-[color-mix(in_srgb,currentColor_24%,transparent)]"}`} style={{ height: `max(3px, ${(100 * total(d)) / most}%)` }} />
              </span>
              <span className="text-[10.5px] opacity-70">{d.toLocaleDateString([], { weekday: "narrow" })}</span>
            </button>
          ))}
        </div>
      </div>
      <Tile className="flex min-h-0 flex-col px-[12px] py-[8px]">
        <div className="uis-scroll min-h-0 flex-1 space-y-[5px] overflow-y-auto">
          {!apps.length && <p className="pt-[4px] text-[12px] opacity-70">Nothing counted yet.</p>}
          {apps.map(([name, s]) => (
            <div key={name}>
              <span className="flex justify-between gap-[8px] text-[12px]">
                <span className="truncate">{name}</span>
                <span className="shrink-0 tabular-nums opacity-75">{long(s)}</span>
              </span>
              <span className={`mt-[2px] block h-[3px] overflow-hidden rounded-full ${soft}`}>
                <span className="block h-full rounded-full bg-[var(--n-accent)]" style={{ width: `${(100 * s) / Math.max(1, apps[0][1])}%` }} />
              </span>
            </div>
          ))}
        </div>
        <div className="flex h-[24px] shrink-0 items-center justify-end gap-[4px] text-[11.5px]">
          {asked ? (
            <>
              Forget all seven days?
              <Chip
                on
                onClick={() => {
                  setAsked(false);
                  void ipc.screentimeClear().then(look.current);
                }}
              >
                Forget
              </Chip>
              <Chip onClick={() => setAsked(false)}>Keep</Chip>
            </>
          ) : (
            <RoundButton icon="trash" label="Forget what was counted" size={24} iconSize={14} onClick={() => setAsked(true)} />
          )}
        </div>
      </Tile>
    </div>
  );
}
