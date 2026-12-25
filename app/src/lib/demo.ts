/** Demo mode, for the README pictures only (a page opened with `?demo=1`
 *  inside the debug-only showcase window). Every call to Rust is answered
 *  here with invented data, so a picture can never show anything of the real
 *  PC: no apps, names, networks, files or windows. Nothing reaches Rust or
 *  Windows. Window placement and native glass are posted to the showcase
 *  page, which draws them (views/Showcase.tsx). */

import { presetModules, type PresetId } from "./modules";
import { DEFAULTS, merge } from "./settings";

const q = new URLSearchParams(location.search);
const W = Number(q.get("w") ?? 1600);
const H = Number(q.get("h") ?? 1000);
const FRAME = q.get("frame") ?? "";
let cleared = false;
let me: { name: string; picture: string } | undefined;
const MODE = q.get("mode") ?? "dark";
const PRESET = (q.get("preset") ?? "full-mac") as PresetId;

// The "cursor" is wherever the showcase last moved its page pointer events
// (it never reads or moves the real one).
let pointer: [number, number] | null = null;
addEventListener(
  "pointermove",
  (e) => {
    pointer = [e.clientX, e.clientY];
    // The native glass follows the cursor; the showcase follows this instead.
    parent.postMessage({ uisDemo: "pointer", frame: FRAME, data: pointer }, location.origin);
  },
  true,
);

/** Tell the showcase page (window placement, glass). */
function post(kind: string, data: unknown) {
  parent.postMessage({ uisDemo: kind, frame: FRAME, data }, location.origin);
}

// The built-in packs and their own (original, vector) wallpapers.
const packJson = import.meta.glob("../../../themes/*/theme.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;
const packFiles = import.meta.glob("../../../themes/*/*.svg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const packs = Object.entries(packJson).map(([path, theme]) => {
  const id = path.split("/").slice(-2)[0];
  return { id, builtin: true, dir: `demo/${id}`, theme };
});

/** Original, generic app glyphs: a tinted tile with a simple white sign. */
const glyph = (a: string, b: string, sign: string) =>
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect x="4" y="4" width="56" height="56" rx="14" fill="url(#g)"/><g fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${sign}</g></svg>`,
  );
const ICONS: Record<string, string> = {
  files: glyph("#59B7FF", "#1E78E6", `<path d="M16 22h12l4 4h16v18H16z"/>`),
  notes: glyph("#FFD84D", "#F5A623", `<path d="M20 22h24M20 30h24M20 38h16"/>`),
  mail: glyph("#6FD3FF", "#2B8CF0", `<rect x="16" y="20" width="32" height="24" rx="3"/><path d="M17 22l15 12 15-12"/>`),
  music: glyph("#FF6F91", "#E2315B", `<path d="M26 40V20l16-4v20"/><circle cx="22" cy="40" r="4"/><circle cx="38" cy="36" r="4"/>`),
  photos: glyph("#7BE495", "#2FA84F", `<rect x="16" y="18" width="32" height="28" rx="4"/><path d="M18 42l10-10 8 8 4-4 6 6"/><circle cx="40" cy="26" r="3"/>`),
  calendar: glyph("#FF8A65", "#E5533A", `<rect x="16" y="18" width="32" height="28" rx="4"/><path d="M16 26h32M24 14v6M40 14v6"/>`),
  browser: glyph("#8AA4FF", "#4B5BE8", `<circle cx="32" cy="32" r="15"/><path d="M17 32h30M32 17c6 7 6 23 0 30M32 17c-6 7-6 23 0 30"/>`),
  terminal: glyph("#5B6472", "#2B3038", `<path d="M20 24l8 8-8 8M32 40h12"/>`),
  calculator: glyph("#B0B7C3", "#6E7686", `<rect x="20" y="16" width="24" height="32" rx="3"/><path d="M25 24h14M25 32h2M31 32h2M37 32h2M25 39h2M31 39h2M37 39h2"/>`),
  settings: glyph("#A0A7B4", "#596273", `<circle cx="32" cy="32" r="6"/><path d="M32 16v6M32 42v6M16 32h6M42 32h6M21 21l4 4M39 39l4 4M43 21l-4 4M25 39l-4 4"/>`),
};
const APPS: [string, string][] = [
  ["files", "Files"], ["browser", "Browser"], ["mail", "Mail"], ["notes", "Notes"], ["calendar", "Calendar"],
  ["photos", "Photos"], ["music", "Music"], ["terminal", "Terminal"], ["calculator", "Calculator"], ["settings", "Settings"],
];
const pins = APPS.map(([key, name]) => ({ key, name, target: `demo:${key}`, icon: `demo:${key}` }));
const win = (hwnd: number, title: string) => ({ hwnd, title, minimized: false, onCurrentDesktop: true });
const running = [
  { key: "notes", aumid: null, exe: "demo:notes", name: "Notes", windows: [win(11, "Ideas")] },
  { key: "files", aumid: null, exe: "demo:files", name: "Files", windows: [win(12, "Documents")] },
  { key: "music", aumid: null, exe: "demo:music", name: "Music", windows: [win(13, "Music")] },
];
// The overview shows two of each.
if (q.get("view") === "overview") running.forEach((a, i) => a.windows.push(win(14 + i, a.name)));

const DEMO_CITIES = [
  { name: "Lakeside", region: "", country: "NO", lat: 60, lon: 10, tz: "" },
  { name: "Lakewood", region: "", country: "NZ", lat: -40, lon: 175, tz: "" },
  { name: "Lake Harbour", region: "", country: "CA", lat: 62, lon: -69, tz: "" },
];

/** Options out of the address: "face.on:true;paint.gradient:violet". */
function options(text: string | null, base: unknown) {
  const more = (text ?? "").split(";").filter(Boolean).map((line) => {
    const [path, v] = [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)];
    const value: unknown = v.startsWith("[") ? (JSON.parse(v) as unknown) : v === "true" || (v !== "false" && (v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v));
    return path.split(".").reduceRight<unknown>((x, k) => ({ [k]: x }), value);
  });
  return more.reduce<unknown>((a, b) => merge(a, b), base);
}

/** `cfg` holds any other notch option, `dockcfg` those of the dock. */
function demoNotch() {
  const base = { style: q.get("style") ?? "attached", idle: "always", look: q.get("look") ?? "dark", clipboard: { on: true }, weather: { on: true, city: DEMO_CITIES[0], more: DEMO_CITIES.slice(1) }, screentime: { on: true } };
  return options(q.get("cfg"), base) as Partial<typeof DEFAULTS.notch>;
}

/** What the notch's pages keep, invented. */
function demoKept(name: string) {
  if (q.get("empty")) return null;
  const day = (d: number, h: number, m = 0) => {
    const t = new Date();
    return new Date(t.getFullYear(), t.getMonth(), t.getDate() + d, h, m).getTime();
  };
  return {
    reminders: [
      { id: 1, text: "Water the plants", at: day(0, 18, 30) },
      { id: 2, text: "Call the library", at: day(1, 10) },
      { id: 3, text: "Send the photos", at: day(3, 9) },
      { id: 4, text: "Book the train", at: day(6, 12) },
    ],
    notes: [
      { id: 1, text: "Ideas\nA quieter dock at night\nTry the round clock\n\nWeekend: lake, picnic, long walk", at: Date.now() - 4 * 60_000 },
      { id: 2, text: "Shopping\nTea, lemons, bread", at: Date.now() - 5 * 3600_000 },
      { id: 3, text: "Books to read", at: Date.now() - 30 * 3600_000 },
    ],
    links: [{ url: "https://example.org/", name: "Example" }],
    shelf: ["demo:photos", "demo:notes", { text: "Gate 14, seat 22A. Bring the blue bag.", at: 2 }, "demo:music", "demo:files"],
  }[name];
}

const DEMO_CLIPS = [
  { id: 1, kind: "text", text: "The lake is calm in the morning, bring the small boat.", count: 1, at: 1, own: false, pinned: false },
  { id: 2, kind: "image", text: "", count: 1, at: 6, own: false, pinned: true },
  { id: 3, kind: "link", text: "https://example.org/trails", count: 1, at: 14, own: false, pinned: false },
  { id: 4, kind: "files", text: "", count: 3, at: 40, own: false, pinned: false },
  { id: 5, kind: "text", text: "Best wishes,\nAlex Demo", count: 1, at: 90, own: true, pinned: false },
];

/** Five days of invented weather. */
function demoWeather(lat: number) {
  const from = Math.floor(Date.now() / 3600_000) * 3600_000;
  const other: Record<number, string> = { [-40]: "rainshowers_day", 62: "snow" };
  const skies = q.get("sky") ? [q.get("sky")!] : other[lat] ? [other[lat], other[lat], "cloudy"] : ["partlycloudy_day", "partlycloudy_day", "clearsky_day", "fair_day", "cloudy", "lightrain", "lightrain", "cloudy", "clearsky_night"];
  const warm = (h: number) => (lat === 62 ? -9 : 15) + 5 * Math.sin(((new Date(from + h * 3600_000).getHours() - 8) * Math.PI) / 12);
  const step = (h: number, hours: number, symbol: string) => ({ time: new Date(from + h * 3600_000).toISOString(), temp: warm(h), wind: 3, humidity: 56, symbol, hours, rain: /rain|snow/.test(symbol) ? 0.7 * hours : 0, chance: null, feels: null, lo: null, hi: null });
  return [...Array.from({ length: 48 }, (_, h) => step(h, 1, skies[h % skies.length])), ...Array.from({ length: 14 }, (_, i) => step(48 + 6 * i, 6, ["rain", "cloudy", "clearsky_day"][Math.floor(i / 4) % 3]))];
}

// What a page changes in Settings really changes here, and a page test can
// send any event Rust would (window.uisDemo, scripts/test/pages/).
let changes: unknown = {};
const heard = new Map<string, Set<(p: unknown) => void>>();
export function demoOn(event: string, cb: (p: unknown) => void): () => void {
  if (!heard.has(event)) heard.set(event, new Set());
  heard.get(event)!.add(cb);
  return () => void heard.get(event)!.delete(cb);
}
/** As Windows would answer, after what a test said last. */
let covered = false;
function demoEmit(event: string, payload: unknown) {
  if (event === "dock-covered") covered = payload === true;
  for (const cb of [...(heard.get(event) ?? [])]) cb(payload);
}
function demoSet(patch: unknown) {
  changes = merge(changes, patch);
  queueMicrotask(() => demoEmit("config-changed", config()));
  return config();
}
const kept = new Map<string, unknown>();
const calls: [string, unknown][] = [];
const bench: { emit: typeof demoEmit; set: typeof demoSet; calls: typeof calls; peak?: () => number; /** The song's words; null: none, and no folder. */ lyrics?: string | null; idle?: boolean; grid?: boolean; backs?: string[]; profiles?: Record<number, unknown>; apps?: unknown[] } = { emit: demoEmit, set: demoSet, calls };
Object.assign(window, { uisDemo: bench });

const config = () => merge(firstConfig(), changes);
function firstConfig() {
  return {
    version: 3,
    theme: q.get("pack") ?? "mac-classic",
    overrides: { appearance: { mode: MODE }, notch: demoNotch(), dock: options(q.get("dockcfg"), {}), topbar: options(q.get("barcfg"), {}), ...(q.get("view") === "wings" ? { wings: { show: "always" } } : {}) },
    pinned: pins,
    general: { firstRunDone: true, checkUpdates: false },
    modules: { ...presetModules(PRESET), ...(q.get("notch") || q.get("beside") === "notch" ? { notch: { enabled: true } } : {}), ...(q.get("view") === "wings" ? { statusWings: { enabled: true }, notch: { enabled: true } } : q.get("view") === "side" ? { sidePanel: { enabled: true }, dock: { enabled: false } } : {}) },
  };
}

/** An invented record cover (vector). */
const DEMO_WIRELESS = [{ id: "w1", name: "Demo Headphones", kind: "headphones", percent: 74 }, { id: "w2", name: "Demo Mouse", kind: "mouse", percent: 15 }, { id: "w3", name: "Demo Speaker", kind: "speaker", percent: null }];
/** Our own lines, for a song that does not exist. */
const DEMO_LYRICS = ["Window open, city sleeping", "Kettle hums a quiet tune", "All the promises worth keeping", "Fold themselves beneath the moon", "", "Morning light, come find the table", "Paint the corners one by one", "I will stay as long as I'm able", "Counting shadows till they run", "Slow the river, slow the hour", "Leave the door a little wide", "Every street a sleeping flower", "Every color on our side"].map((l, i) => `[01:${String(8 + i * 4).padStart(2, "0")}.00]${l}`).join("\n");
const DEMO_ART =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB36B"/><stop offset=".55" stop-color="#E8577E"/><stop offset="1" stop-color="#5B3FA8"/></linearGradient></defs><rect width="64" height="64" fill="url(#a)"/><circle cx="32" cy="38" r="13" fill="#FFE3B0"/><path d="M0 46q16-9 32 0t32 0v18H0z" fill="#3A2A72" opacity=".85"/><path d="M0 53q16-7 32 0t32 0v11H0z" fill="#241A4E"/></svg>`,
  );

/** Answers for every command the views use; anything else resolves to null. */
export async function demoInvoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (calls.push([cmd, args]) > 2000) calls.splice(0, 1000);
  const r = ((): unknown => {
    switch (cmd) {
      case "get_config":
        return config();
      case "held_release":
        demoSet({ held: { taskbar: false, bar: false } });
        return null;
      case "set_config":
        return demoSet(args.patch);
      case "themes_list":
        return packs;
      case "theme_asset": {
        const hit = Object.entries(packFiles).find(([p]) => p.endsWith(`/${args.id}/${args.asset}`));
        return hit?.[1] ?? "";
      }
      case "pinned_defaults":
        return pins;
      case "shell_monitor":
        return { index: 0, id: "demo", primary: true, scale: devicePixelRatio || 1, width: W, height: H };
      case "shell_cursor":
        return pointer;
      case "tracker_state":
        return [bench.apps ?? running, { hwnd: 11, key: "notes", name: "Notes", title: "Ideas" }];
      case "app_icon": {
        const key = String(args.source ?? "").replace(/^demo:|#\d+$/g, "");
        return ICONS[key] ?? ICONS.files;
      }
      case "input_language":
        return "ENG";
      case "power_state":
        if (q.get("battery") === "0") return { hasBattery: false, percent: null, charging: false, pluggedIn: true, saver: false, secondsLeft: null };
        return { hasBattery: true, percent: 82, charging: false, pluggedIn: false, saver: false, secondsLeft: 5 * 3600 };
      case "wireless_state":
        // Invented devices, only where a test or picture asks for them.
        return args.on && q.get("wireless") ? DEMO_WIRELESS.slice(0, Number(q.get("wireless"))) : [];
      case "audio_state":
        return { available: true, level: 0.6, muted: false, device: "Speakers" };
      case "net_state":
        return { wifiPresent: true, wifiOn: true, wifiConnected: true, ssid: "Demo Wi-Fi", signal: 92, bluetoothPresent: true, bluetoothOn: true, connectivity: "internet" };
      case "wifi_networks":
        return [
          { ssid: "Demo Wi-Fi", signal: 92, secure: true, connected: true, saved: true },
          { ssid: "Studio", signal: 64, secure: true, connected: false, saved: false },
          { ssid: "Guest", signal: 38, secure: false, connected: false, saved: false },
        ];
      case "brightness_get":
        return { display: "1", percent: q.get("dim") === "0" ? null : 70, refused: false };
      case "media_state":
        return q.get("song") === "0"
          ? { title: null, artist: null, playing: false, app: null, art: null, position: 0, duration: 0, at: 0, canNext: false, canPrevious: false, canSeek: false, rate: 1 }
          : { title: "Morning Light", artist: "Demo Artist", playing: true, app: "demo:music", art: DEMO_ART, position: 82_000, duration: 214_000, at: Date.now(), canNext: true, canPrevious: true, canSeek: true, rate: 1, shuffle: false, canShuffle: true, repeat: "list", canRepeat: true, players: [{ id: 1, app: "demo:music", playing: true }, { id: 2, app: "demo:browser", playing: false }].slice(0, q.get("song") === "1" ? 1 : 2), player: 1 };
      case "timers_state":
        return [
          { id: 1, label: "Tea", total: 300_000, ends: Date.now() + 192_000, left: 0 },
          { id: 2, label: "Focus", total: 1_500_000, ends: 0, left: 1_110_000 },
        ];
      case "notices_state":
        return {
          access: "allowed",
          items: [
            { id: 1, app: "Mail", aumid: "demo:mail", title: "Alex Demo", body: "The plan for Saturday looks good", at: Date.now() - 2 * 60_000, quiet: false },
            { id: 2, app: "Calendar", aumid: "demo:calendar", title: "Team lunch", body: "Tomorrow at 12:30", at: Date.now() - 26 * 60_000, quiet: false },
            { id: 3, app: "Notes", aumid: "demo:notes", title: "Weekend ideas", body: "Two new comments", at: Date.now() - 3 * 3600_000, quiet: true },
          ],
        };
      case "notices_access":
        return "allowed";
      case "privacy_state":
        return { microphone: [], camera: [], location: [] };
      case "profile_report":
        return (args.hwnds as number[]).map((h) => bench.profiles?.[h] ?? { miss: "silent" });
      case "window_profiles":
        return (args.hwnds as number[]).map((h) => bench.profiles?.[h] ?? null);
      case "desktops_state":
        return { desktops: [1, 2, 3].map((n) => ({ id: String(n), name: `Desktop ${n}` })), current: 0 };
      case "desktops_of":
        return (args.hwnds as number[]).map(() => "1");
      case "desktops_walls": {
        const wall = Object.entries(packFiles).find(([p]) => p.endsWith("/mac-classic/wallpaper.svg"))?.[1] ?? null;
        return [1, 2, 3].map(() => ({ image: wall, color: null }));
      }
      case "desktops_thumbs":
        return (args.cards as unknown[]).map(() => false);
      case "recycle_state":
        return { items: 3, bytes: 1_200_000 };
      case "dock_covered":
        return covered;
      case "safety_state":
        return { watchdog: true, applied: false, suspended: false, taskbarVisible: true, backup: null, offReason: null };
      case "sys_usage":
        return { cpu: 6 + 5 * Math.random(), memory: 41, memory_used_gb: 6.5, memory_total_gb: 16 };
      case "notes_read":
        return "Ideas\n- Try the new dock\n- Plan the weekend";
      case "wallpaper_state":
        return { on: true, videos: [], problem: null, resting: false, lock: false, colours: { aurora: ["#29eba8", "#5470fa", "#c74de6"] }, kinds: ["mp4"] };
      case "wallpaper_preview": {
        const c = { aurora: ["#0d2b3a", "#38d6a0", "#7a4bd8"], silk: ["#2a1a6a", "#b03a72", "#a8683a"], waves: ["#1a1c4a", "#5a4a9a", "#d8786a"], drift: ["#1c3a5a", "#4a3a7a", "#6a4038"], mist: ["#5a45c8", "#2f86b0", "#b8508c"] }[String(args.scene)] ?? ["#333", "#555", "#777"];
        return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9" preserveAspectRatio="none"><linearGradient id="g" x2=".6" y2="1"><stop stop-color="${c[0]}"/><stop offset=".6" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></linearGradient><path fill="url(#g)" d="M0 0h16v9H0z"/></svg>`)}`;
      }
      case "pin_for": {
        const { name, target } = args as { name: string; target: string };
        return { key: target.replace(/^demo:/, ""), name, target, icon: target };
      }
      case "launcher_apps":
        // The app grid has pages to turn: 70 made-up apps.
        if (q.get("view") === "appgrid") {
          const more = ["Atlas", "Beacon", "Canvas", "Drift", "Ember", "Fable", "Grove", "Harbour", "Inkwell", "Juniper", "Kite", "Lantern", "Meadow", "North", "Orbit"].flatMap((a) => ["", " Studio", " Notes and Lists", " Pro"].map((b) => a + b));
          return [...APPS.map(([key, name]) => ({ name, target: `demo:${key}` })), ...more.map((name, i) => ({ name, target: `demo:${APPS[(i * 7) % APPS.length][0]}#${i}` }))];
        }
        return APPS.map(([key, name]) => ({ name, target: `demo:${key}` }));
      case "footprint": {
        const MB = 1 << 20;
        const disk = { app: 14 * MB, icons: MB, web: 47 * MB, webCache: cleared ? 0 : 61 * MB, logs: MB / 2, videos: 120 * MB, notch: MB / 10, yours: MB / 20, other: 0 };
        const pages = { "topbar": 12 * MB, dock: 15 * MB, notch: 18 * MB, settings: 41 * MB };
        return { pages, shared: 60 * MB, memory: 146 * MB, disk, diskTotal: Object.values(disk).reduce((a, b) => a + b) };
      }
      case "caches_clear":
        cleared = true;
        return 61 << 20;
      case "update_state":
      case "update_check": {
        const newer = q.get("update") === "1";
        return { current: "0.1.0", latest: newer ? "0.2.0" : "0.1.0", newer, canDownload: q.get("manual") === null, url: "demo:release", error: null, checkedAt: newer || cmd === "update_check" ? 1 : 0 };
      }
      case "update_progress":
        return { stage: "", done: 0, size: 0, version: "", error: null };
      case "back_list":
        return bench.backs ?? [];
      case "back_read":
        return demoPicture(String(args.id));
      case "back_add":
        return (bench.backs = [...(bench.backs ?? []), "00000000000000a" + (bench.backs?.length ?? 0)]).at(-1);
      case "back_remove":
        return void (bench.backs = (bench.backs ?? []).filter((b) => b !== args.id));
      case "me_read":
        return (me ??= { name: q.get("me") ?? "", picture: "" });
      case "me_write":
        return (me = args.me as typeof me);
      case "kept_read":
        return kept.get(String(args.name)) ?? demoKept(String(args.name)) ?? null;
      case "kept_write":
        kept.set(String(args.name), args.value);
        queueMicrotask(() => demoEmit("kept-changed", args.name));
        return null;
      case "clip_state":
        return { on: demoNotch().clipboard?.on !== false, paused: false, items: q.get("empty") ? [] : DEMO_CLIPS.map((c) => ({ ...c, at: Date.now() - c.at * 60_000, files: c.kind === "files" ? ["demo:photos", "demo:notes", "demo:mail"] : [], thumb: c.kind === "image" ? DEMO_ART : null, width: 64, height: 64 })) };
      case "files_info":
        return (args.paths as string[]).map((path, i) => ({ path, name: (path.startsWith("demo:") && ["Lake at dawn.jpg", "Packing list.txt", "Evening song.mp3", "Holiday"][i]) || path.split("\\").pop(), size: 1_400_000, folder: path.startsWith("demo:") && i === 3, kind: null }));
      case "recent_files":
        return ["Packing list.txt", "Lake at dawn.jpg", "Budget.xlsx", "Route.pdf", "Evening song.mp3", "Garden plan.docx", "Letter.txt", "Trail map.png"].map((name, i) => ({ name, path: ["demo:notes", "demo:photos", "demo:calculator", "demo:files"][i % 4], at: Date.now() - (i * i * 47 + 3) * 60_000 }));
      case "weather_get":
        return { steps: demoWeather(args.lat as number), at: Date.now() - (q.get("old") ? 3 * 3600_000 : 0), old: !!q.get("old") };
      case "cities_find":
        return DEMO_CITIES;
      case "agents_look":
        // Invented projects.
        return (window as unknown as { uisDemo?: { agents?: unknown } }).uisDemo?.agents ?? { running: true, projects: [{ name: "Garden planner", ago: 4, place: "" }, { name: "Recipe box", ago: 71, place: "Ubuntu" }, { name: "Kite shop", ago: 2460, place: "" }] };
      case "screentime_state": {
        const t = new Date();
        return Object.fromEntries(
          [3.1, 5.4, 4.2, 6.0, 2.2, 1.1, 3.6].map((h, i) => {
            const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 6 + i);
            return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, { Browser: h * 1500, Notes: h * 900, Mail: h * 620, Music: h * 400, Files: h * 180 }];
          }),
        );
      }
      case "sys_detail":
        return {
          gpu: 12 + 8 * Math.random(), disk: 3 + 4 * Math.random(), down: 240_000 + 160_000 * Math.random(), up: 30_000,
          drives: [{ letter: "C:", name: "Windows", free: 148e9, total: 476e9 }, { letter: "D:", name: "Data", free: 610e9, total: 953e9 }],
          apps: [["Browser", 4.1, 812], ["Mail", 1.2, 316], ["Music", 0.9, 208], ["Photos", 0.6, 344], ["Notes", 0.2, 96], ["Files", 0.1, 118], ["Terminal", 0.1, 74], ["Calendar", 0, 132]].map(([name, cpu, mb]) => ({ exe: `demo:${name}`, name, cpu, memory: Number(mb) * 1048576 })),
        };
      case "mic_state":
        return false;
      case "lyrics_folder":
        return bench.lyrics === null || q.get("lyrics") === "0" ? null : "My lyrics";
      case "lyrics_choose":
        bench.lyrics = undefined;
        return true;
      case "lyrics_find":
        return bench.lyrics !== undefined ? bench.lyrics : q.get("lyrics") === "0" ? null : DEMO_LYRICS;
      case "audio_peak":
        // A page test plays its own loudness (uisDemo.peak).
        return bench.peak?.() ?? 0.3 + 0.5 * Math.random();
      case "someone_there":
        return !bench.idle;
      case "launcher_state":
        return { on: true, hotkey: "alt+space", registered: true };
      case "grid_open":
        return bench.grid ?? false;
      case "grid_take":
        return q.get("view") === "appgrid";
      case "grid_state":
        return { on: true, hotkey: "", registered: false };
      case "overview_take":
        // Made-up windows, for the overview's own movement.
        return Array.from({ length: 6 }, (_, i) => ({ hwnd: 11 + i, rect: [60 + i * 90, 70 + i * 50, W * 0.45, H * 0.5] }));
      case "popup_take": {
        const kind = q.get("popup");
        return kind ? { kind, anchor: [W - 120, 0, W - 90, 30], data: kind === "dock-folder" ? { open: {} } : null, opener: "demo", backdrop: false, monitor: [W, H] } : null;
      }
      case "shell_place":
        post("place", args);
        return null;
      case "popup_show":
        post("place", { x: args.x, y: args.y, w: args.w, h: args.h, visible: true });
        return null;
      case "glass_place":
      case "glass_style":
      case "glass_track":
      case "glass_slide":
      case "glass_items":
      case "glass_outlines":
      case "notch_shape":
      case "notch_look":
        post(cmd, args);
        return null;
      case "ui_log":
        console.debug("[demo]", args.msg);
        return null;
      default:
        return null;
    }
  })();
  return r as T;
}

/** A picture for the notch: hills under an evening sky, or (…1) all white. */
function demoPicture(id: string): string {
  const c = document.createElement("canvas");
  [c.width, c.height] = [1280, 800];
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 800);
  [["#1c2f6b", 0], ["#c0567e", 0.45], ["#ffc27a", 0.72], ["#ffe9b8", 1]].forEach(([c, at]) => sky.addColorStop(at as number, c as string));
  g.fillStyle = id.endsWith("1") ? "#ffffff" : sky;
  g.fillRect(0, 0, 1280, 800);
  if (!id.endsWith("1")) {
    g.fillStyle = "#fff4d6";
    g.beginPath();
    g.arc(860, 430, 74, 0, 7);
    g.fill();
    ["#6b3f74", "#43305f", "#241f44"].forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, 800);
      for (let x = 0; x <= 1280; x += 8) g.lineTo(x, 520 + i * 80 + Math.sin(x / (150 - i * 26) + i * 2) * (54 - i * 10) + Math.sin(x / 47 + i) * 9);
      g.lineTo(1280, 800);
      g.fill();
    });
  }
  return c.toDataURL("image/jpeg", 0.9);
}
