/** Demo mode, for the README pictures only (a page opened with `?demo=1`
 *  inside the debug-only showcase window). Every call to Rust is answered
 *  here with invented data, so a picture can never show anything of the real
 *  PC: no apps, names, networks, files or windows. Nothing reaches Rust or
 *  Windows. Window placement and native glass are posted to the showcase
 *  page, which draws them (views/Showcase.tsx). */

import { presetModules, type PresetId } from "./modules";

const q = new URLSearchParams(location.search);
const W = Number(q.get("w") ?? 1600);
const H = Number(q.get("h") ?? 1000);
const FRAME = q.get("frame") ?? "";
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

function config() {
  return {
    version: 3,
    theme: q.get("pack") ?? "mac-classic",
    overrides: { appearance: { mode: MODE }, notch: { style: q.get("style") ?? "attached", idle: "always", look: q.get("look") ?? "dark", eyes: q.get("eyes") === "1", songSign: q.get("sign") === "1" } },
    pinned: pins,
    general: { firstRunDone: true, checkUpdates: false },
    modules: { ...presetModules(PRESET), ...(q.get("notch") ? { notch: { enabled: true } } : {}) },
  };
}

/** An invented record cover (vector). */
const DEMO_ART =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB36B"/><stop offset=".55" stop-color="#E8577E"/><stop offset="1" stop-color="#5B3FA8"/></linearGradient></defs><rect width="64" height="64" fill="url(#a)"/><circle cx="32" cy="38" r="13" fill="#FFE3B0"/><path d="M0 46q16-9 32 0t32 0v18H0z" fill="#3A2A72" opacity=".85"/><path d="M0 53q16-7 32 0t32 0v11H0z" fill="#241A4E"/></svg>`,
  );

/** Answers for every command the views use; anything else resolves to null. */
export async function demoInvoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  const r = ((): unknown => {
    switch (cmd) {
      case "get_config":
        return config();
      case "set_config":
        return config();
      case "themes_list":
        return packs;
      case "theme_asset": {
        const hit = Object.entries(packFiles).find(([p]) => p.endsWith(`/${args.id}/${args.asset}`));
        return hit?.[1] ?? "";
      }
      case "pinned_defaults":
        return pins;
      case "shell_monitor":
        return { index: 0, id: "demo", primary: true, scale: 1, width: W, height: H };
      case "shell_cursor":
        return pointer;
      case "tracker_state":
        return [running, { hwnd: 11, key: "notes", name: "Notes", title: "Ideas" }];
      case "app_icon": {
        const key = String(args.source ?? "").replace(/^demo:/, "");
        return ICONS[key] ?? ICONS.files;
      }
      case "power_state":
        return { hasBattery: true, percent: 82, charging: false, pluggedIn: false, saver: false, secondsLeft: 5 * 3600 };
      case "audio_state":
        return { available: true, level: 0.6, muted: false, device: "Speakers" };
      case "net_state":
        return { wifiPresent: true, wifiOn: true, wifiConnected: true, ssid: "Demo Wi-Fi", signal: 4, bluetoothPresent: true, bluetoothOn: true, connectivity: "internet" };
      case "wifi_networks":
        return [
          { ssid: "Demo Wi-Fi", signal: 4, secure: true, connected: true, saved: true },
          { ssid: "Studio", signal: 3, secure: true, connected: false, saved: false },
          { ssid: "Guest", signal: 2, secure: false, connected: false, saved: false },
        ];
      case "brightness_get":
        return 70;
      case "media_state":
        return q.get("song") === "0"
          ? { title: null, artist: null, playing: false, app: null, art: null, position: 0, duration: 0, at: 0, canNext: false, canPrevious: false, canSeek: false }
          : { title: "Morning Light", artist: "Demo Artist", playing: true, app: "demo:music", art: DEMO_ART, position: 82_000, duration: 214_000, at: Date.now(), canNext: true, canPrevious: true, canSeek: true };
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
      case "window_profiles":
        return (args.hwnds as number[]).map(() => null);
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
        return false;
      case "safety_state":
        return { watchdog: true, applied: false, suspended: false, taskbarVisible: true, backup: null, offReason: null };
      case "sys_usage":
        return { cpu: 7, memory: 41, memory_used_gb: 6.5, memory_total_gb: 16 };
      case "notes_read":
        return "Ideas\n- Try the new dock\n- Plan the weekend";
      case "launcher_apps":
        return APPS.map(([key, name]) => ({ name, target: `demo:${key}` }));
      case "launcher_state":
        return { on: true, hotkey: "alt+space", registered: true };
      case "popup_take": {
        const kind = q.get("popup");
        return kind ? { kind, anchor: [W - 120, 0, W - 90, 30], data: null, opener: "demo", backdrop: false, monitor: [W, H] } : null;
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

/** In demo mode an icon or pack file is already a page URL. */
export const demoUrl = (path: string) => path;
