// Typed bridge to the Rust side.
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type Win = { hwnd: number; title: string; minimized: boolean; onCurrentDesktop: boolean };
export type RunningApp = { key: string; aumid: string | null; exe: string | null; name: string; windows: Win[] };
export type Foreground = { hwnd: number; key: string | null; name: string; title: string };
export type Pin = { key: string; name: string; target: string; icon: string };
export type PackInfo = { id: string; builtin: boolean; dir: string; theme: Record<string, unknown> };
export type ViewMonitor = { index: number; id: string; primary: boolean; scale: number; width: number; height: number };
export type PowerState = { hasBattery: boolean; percent: number | null; charging: boolean; pluggedIn: boolean; saver: boolean; secondsLeft: number | null };
export type AudioState = { available: boolean; level: number; muted: boolean; device: string };
export type NetState = {
  wifiPresent: boolean; wifiOn: boolean | null; wifiConnected: boolean; ssid: string | null; signal: number;
  bluetoothPresent: boolean; bluetoothOn: boolean | null; connectivity: "none" | "local" | "constrained" | "internet";
};
export type SafetyState = { watchdog: boolean; applied: boolean; suspended: boolean; taskbarVisible: boolean; backup: boolean | null };
/** The dock's layout, for the native glass to follow magnification (glass.rs). */
export type GlassTrack = {
  restStart: number; restLen: number; pitch: number; m: number; reach: number; mainLen: number;
  margin: number; dockH: number; radius: number; pos: "bottom" | "left" | "right"; w: number; h: number;
  target: number; enterMs: number; exitMs: number; pointer: number | null;
};

export type RecycleState = { items: number; bytes: number };
export type WifiNetwork = { ssid: string; signal: number; secure: boolean; connected: boolean; saved: boolean };
export type PopupOpen = { kind: string; anchor: [number, number, number, number]; data: any; opener: string; backdrop: boolean; monitor: [number, number] };
export type Config = {
  version: number;
  theme: string;
  overrides: Record<string, unknown>;
  pinned: Pin[] | null;
  general: Record<string, unknown>;
};

export const ipc = {
  config: () => invoke<Config>("get_config"),
  setConfig: (patch: unknown) => invoke<Config>("set_config", { patch }),
  monitor: () => invoke<ViewMonitor | null>("shell_monitor"),
  place: (x: number, y: number, w: number, h: number, visible = true) => invoke("shell_place", { x, y, w, h, visible }),
  hit: (rects: [number, number, number, number][]) => invoke("shell_hit", { rects }),
  cursor: () => invoke<[number, number] | null>("shell_cursor"),
  reserve: (edge: "top" | "bottom" | "left" | "right", thickness: number) => invoke("shell_reserve", { edge, thickness }),
  tracker: () => invoke<[RunningApp[], Foreground]>("tracker_state"),
  icon: (source: string, size = 256) => invoke<string>("app_icon", { source, size }),
  launch: (target: string, args?: string) => invoke("app_launch", { target, args }),
  reveal: (path: string) => invoke("app_reveal", { path }),
  activate: (hwnd: number) => invoke("window_activate", { hwndValue: hwnd }),
  minimize: (hwnd: number) => invoke("window_minimize", { hwndValue: hwnd }),
  close: (hwnd: number) => invoke("window_close", { hwndValue: hwnd }),
  pinnedDefaults: () => invoke<Pin[]>("pinned_defaults"),
  packs: () => invoke<PackInfo[]>("themes_list"),
  log: (msg: string) => invoke("ui_log", { msg }).catch(() => {}),
  action: (name: string) => invoke("sys_action", { name }),
  openSettingsPage: (page: string) => invoke("sys_open_settings", { page }),
  openUiSettings: () => invoke("settings_open"),
  power: () => invoke<PowerState>("power_state"),
  audio: () => invoke<AudioState>("audio_state"),
  audioSet: (level?: number, muted?: boolean) => invoke("audio_set", { level, muted }),
  net: () => invoke<NetState>("net_state"),
  radioSet: (kind: "wifi" | "bluetooth", on: boolean) => invoke("radio_set", { kind, on }),
  wifiNetworks: () => invoke<WifiNetwork[]>("wifi_networks"),
  wifiConnect: (ssid: string) => invoke<string>("wifi_connect", { ssid }),
  wifiDisconnect: () => invoke("wifi_disconnect"),
  safety: () => invoke<SafetyState>("safety_state"),
  setEnabled: (on: boolean) => invoke<SafetyState>("uis_set_enabled", { on }),
  openPacksFolder: () => invoke("themes_open_user_dir"),
  glassPlace: (rect: [number, number, number, number], radius: number) => invoke("glass_place", { rect, radius }),
  glassStyle: (tint: [number, number, number, number], stroke: [number, number, number, number], blur: number) => invoke("glass_style", { tint, stroke, blur }),
  glassTrack: (track: GlassTrack | null) => invoke("glass_track", { track }),
  glassSlide: (dx: number, dy: number, ms: number) => invoke("glass_slide", { dx, dy, ms }),
  dockArea: (x: number, y: number, w: number, h: number) => invoke("dock_area", { x, y, w, h }),
  dockCovered: () => invoke<boolean>("dock_covered"),
  recycle: () => invoke<RecycleState>("recycle_state"),
  recycleEmpty: () => invoke("recycle_empty"),
  popupOpen: (kind: string, anchor: [number, number, number, number], data: unknown = null) => invoke("popup_open", { kind, anchor, data }),
  popupTake: () => invoke<PopupOpen | null>("popup_take"),
  popupShow: (x: number, y: number, w: number, h: number, dark: boolean) => invoke("popup_show", { x, y, w, h, dark }),
  popupClose: (kind: string, opener: string) => invoke("popup_close", { kind, opener }),
  packAsset: (id: string, asset: string) => invoke<string>("theme_asset", { id, asset }),
};

export function on<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  return listen<T>(event, (e) => cb(e.payload));
}

/** Local file path → URL the WebView may load (asset protocol). */
export const fileUrl = (path: string) => convertFileSrc(path);

// Uncaught frontend errors go to logs\ui.log.
window.addEventListener("error", (e) => void ipc.log(`error: ${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener("unhandledrejection", (e) => void ipc.log(`rejection: ${String(e.reason)}`));
