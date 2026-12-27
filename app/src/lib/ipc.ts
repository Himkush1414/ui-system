// Typed bridge to the Rust side.
import type { Curve } from "./motion";
import type { City, Report } from "./weather";
import { invoke as tauriInvoke, convertFileSrc } from "@tauri-apps/api/core";
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { NotchShape } from "./notch";

/** Demo mode (README pictures only, `?demo=1`): calls are answered with
 *  invented data by lib/demo.ts and never reach Rust (see that file). */
export const DEMO = typeof location !== "undefined" && new URLSearchParams(location.search).get("demo") === "1";
function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!DEMO) return tauriInvoke<T>(cmd, args);
  // At once when it is there: a test sees each order in the frame it was given.
  return demo ? demo.demoInvoke<T>(cmd, args) : import("./demo").then((d) => (demo = d).demoInvoke<T>(cmd, args));
}
let demo: typeof import("./demo") | undefined;

export type Win = { hwnd: number; title: string; minimized: boolean; onCurrentDesktop: boolean };
export type RunningApp = { key: string; aumid: string | null; exe: string | null; name: string; windows: Win[] };
export type Foreground = { hwnd: number; key: string | null; name: string; title: string };
export type OvItem = { hwnd: number; from: [number, number, number, number]; to: [number, number, number, number] };
export type Pin = { key: string; name: string; target: string; icon: string };
export type PackInfo = { id: string; builtin: boolean; dir: string; theme: Record<string, unknown> };
export type ViewMonitor = { index: number; id: string; primary: boolean; scale: number; width: number; height: number };
export type PowerState = { hasBattery: boolean; percent: number | null; charging: boolean; pluggedIn: boolean; saver: boolean; secondsLeft: number | null };
/** A connected Bluetooth device. `percent` null: it tells Windows none. */
export type Wireless = { id: string; name: string; kind: "headphones" | "speaker" | "mouse" | "keyboard" | "gamepad" | "phone" | "other"; percent: number | null };
/** Projects a coding assistant works in: names, and seconds since a change. */
export type Agents = { running: boolean; projects: { name: string; ago: number; place: string }[] };
/** One display's brightness. percent null: it cannot be read or changed by apps.
 *  refused: it took a value but did not keep it (HDR, its own settings). */
export type Brightness = { display: string; percent: number | null; refused: boolean };
export type DragWhat = { clip?: number; paths?: string[]; text?: string; moves?: boolean };
/** The picture under the cursor (a PNG) and where in it the cursor is, in pixels. */
export type DragCard = { png: string; x: number; y: number };
export type AudioState = { available: boolean; level: number; muted: boolean; device: string };
export type NetState = {
  wifiPresent: boolean; wifiOn: boolean | null; wifiConnected: boolean; ssid: string | null; signal: number;
  bluetoothPresent: boolean; bluetoothOn: boolean | null; connectivity: "none" | "local" | "constrained" | "internet";
};
export type SafetyState = { watchdog: boolean; applied: boolean; suspended: boolean; taskbarVisible: boolean; backup: boolean | null; offReason?: string | null };
/** The dock's layout, for the native glass to follow magnification (glass.rs). */
/** Each order about the glass has a number: an older one that arrives late is
 *  not carried out (glass.rs). It goes on where the last page stopped. */
let turn = Date.now();
export type GlassTrack = {
  restStart: number; restLen: number; pitch: number; m: number; reach: number; mainLen: number;
  margin: number; dockH: number; radius: number; pos: "bottom" | "left" | "right"; w: number; h: number;
  target: number; /** Spring rate, 1/s. */ omega: number; pointer: number | null;
};

export type GlassLook = { tint: [number, number, number, number]; stroke: [number, number, number, number]; blur: number; edge: number; reflection: number; shadow?: number };
export type KeptName = "notes" | "reminders" | "links" | "shelf";
export type ClipCard = { id: number; kind: "text" | "link" | "files" | "image"; text: string; count: number; files: string[]; thumb: string | null; width: number; height: number; at: number; pinned: boolean; own: boolean };
export type ClipView = { on: boolean; paused: boolean; items: ClipCard[] };
export type FileInfo = { path: string; name: string; size: number; folder: boolean; kind: string | null };
export type SysDetail = {
  gpu: number | null;
  disk: number | null;
  down: number;
  up: number;
  drives: { letter: string; name: string; free: number; total: number }[];
  apps: { exe: string; name: string; cpu: number; memory: number }[];
};
export type MediaState = {
  title: string | null; artist: string | null; playing: boolean; app: string | null;
  /** Data URL. Position (ms) was right at `at` (Unix ms); duration 0 = unknown. */
  art: string | null; position: number; duration: number; at: number;
  canNext: boolean; canPrevious: boolean; canSeek: boolean;
  rate: number;
  shuffle: boolean | null;
  canShuffle: boolean;
  /** Every player, and which one this is (only while the notch is on). */
  players?: { id: number; app: string | null; playing: boolean }[];
  player?: number;
  repeat: "none" | "track" | "list" | null;
  canRepeat: boolean;
};
export type UiTimer = { id: number; label: string; total: number; ends: number; left: number };
export type Notice = { id: number; app: string; aumid: string; title: string; body: string; at: number; quiet: boolean };
export type Notices = { access: "off" | "allowed" | "denied" | "missing"; items: Notice[] };
export type PrivacyState = { microphone: string[]; camera: string[]; location: string[] };

export type ShortcutState = { startMenu: boolean; desktop: boolean; startMenuForeign: boolean; desktopForeign: boolean };
export type BrowserProfile = { id: string; name: string; picture: string | null; /** The browser gave it a name; with one profile only, it does not. */ named?: boolean };
/** Why a browser window has no profile (profiles.rs). */
export type ProfileMiss = { miss: "closed" | "silent" | "no-profile" };

export type DesktopsState = { desktops: { id: string; name: string }[]; current: number | null };

export type RecycleState = { items: number; bytes: number };
export type WifiNetwork = { ssid: string; signal: number; secure: boolean; connected: boolean; saved: boolean };
export type PopupOpen = { kind: string; anchor: [number, number, number, number]; data: any; opener: string; backdrop: boolean; monitor: [number, number] };
export type Config = {
  version: number;
  theme: string;
  overrides: Record<string, unknown>;
  pinned: Pin[] | null;
  general: Record<string, unknown>;
  modules?: import("./modules").Modules;
  /** Since this start waiting for a yes (starts.rs): switched on, not there. */
  held?: import("./modules").Held;
};

export type Footprint = { pages: Record<string, number>; shared: number; memory: number; disk: Record<string, number>; diskTotal: number };

export type UpdateProgress = { stage: "" | "downloading" | "checking" | "ready" | "failed"; done: number; size: number; version: string; error: string | null };

export type Me = { name: string; picture: string };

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
  /** Debug builds only: the app has no such command otherwise. */
  devStuck: () => invoke("dev_stuck"),
  power: () => invoke<PowerState>("power_state"),
  wireless: (on: boolean) => invoke<Wireless[]>("wireless_state", { on }),
  audio: () => invoke<AudioState>("audio_state"),
  audioSet: (level?: number, muted?: boolean) => invoke("audio_set", { level, muted }),
  net: () => invoke<NetState>("net_state"),
  radioSet: (kind: "wifi" | "bluetooth", on: boolean) => invoke("radio_set", { kind, on }),
  wifiNetworks: (scan = true) => invoke<WifiNetwork[]>("wifi_networks", { scan }),
  wifiConnect: (ssid: string) => invoke<string>("wifi_connect", { ssid }),
  wifiDisconnect: () => invoke("wifi_disconnect"),
  safety: () => invoke<SafetyState>("safety_state"),
  bringBack: () => invoke<void>("held_release"),
  setEnabled: (on: boolean) => invoke<SafetyState>("uis_set_enabled", { on }),
  shortcutsState: () => invoke<ShortcutState>("shortcuts_state"),
  shortcutsSet: (place: "startMenu" | "desktop", on: boolean) => invoke<ShortcutState>("shortcuts_set", { place, on }),
  openPacksFolder: () => invoke("themes_open_user_dir"),
  /** Profiles: file name saved (null if cancelled); settings before an import (for Undo). */
  profileExport: () => invoke<string | null>("profile_export"),
  profileImport: () => invoke<Config | null>("profile_import"),
  profileUndo: (before: Config) => invoke("profile_undo", { before }),
  /** Search launcher: every Start app; its hotkey state; hide it; open a UI setting. */
  launcherApps: () => invoke<{ name: string; target: string }[]>("launcher_apps"),
  pinFor: (name: string, target: string) => invoke<Pin | null>("pin_for", { name, target }),
  launcherState: () => invoke<{ on: boolean; hotkey: string; registered: boolean }>("launcher_state"),
  launcherHide: () => invoke("launcher_hide"),
  /** "ENG": the input language of the window in front; null when there is only one. */
  inputLanguage: () => invoke<string | null>("input_language"),
  /** Shows it, or hides it; false: that feature is off. */
  launcherOpen: () => invoke<boolean>("launcher_open"),
  /** The app grid (grid.rs). Open: shows or hides it; false: it is off. Take: was
   *  it asked for before this page was there? */
  gridOpen: () => invoke<boolean>("grid_open"),
  gridTake: () => invoke<boolean>("grid_take"),
  gridShow: () => invoke("grid_show"),
  gridHide: () => invoke("grid_hide"),
  gridState: () => invoke<{ on: boolean; hotkey: string; registered: boolean }>("grid_state"),
  /** The notch's own quick actions (quick.rs); a name off its list is refused. */
  quickDo: (name: "desktop" | "overview" | "screensaver" | "restore") => invoke("quick_do", { name }),
  settingsJump: (page: string, label: string) => invoke("settings_jump", { page, label }),
  /** Quick notes (one plain-text note) and the system monitor. */
  /** Update check: reads only GitHub releases; nothing is downloaded. */
  wallpaperState: () => invoke<WallpaperState>("wallpaper_state"),
  wallpaperPreview: (scene: string, colors: string[], light: boolean) => invoke<string>("wallpaper_preview", { scene, colors, light }),
  /** Without a path, Windows' own dialog asks for a file. */
  wallpaperAdd: (path: string | null, height: number, fps: number) => invoke<WallVideo | null>("wallpaper_add", { path, height, fps }),
  wallpaperCancel: () => invoke("wallpaper_cancel"),
  wallpaperRemove: (id: string) => invoke("wallpaper_remove", { id }),
  updateCheck: () => invoke<UpdateState>("update_check"),
  updateState: () => invoke<UpdateState>("update_state"),
  updateProgress: () => invoke<UpdateProgress>("update_progress"),
  updateDownload: () => invoke("update_download"),
  updateStop: () => invoke("update_stop"),
  updateFinish: () => invoke("update_finish"),
  updateOpenRelease: () => invoke("update_open_release"),
  notesRead: () => invoke<string>("notes_read"),
  notesWrite: (text: string) => invoke("notes_write", { text }),
  usage: () => invoke<{ cpu: number; memory: number; memory_used_gb: number; memory_total_gb: number }>("sys_usage"),
  /** `page`: a dock's window as its page knows it, and the edge it hangs at. */
  glassPlace: (rect: [number, number, number, number], radius: number, panel?: string, clip?: [number, number, number, number], page?: [number, number, string]) =>
    invoke("glass_place", { rect, radius, panel, clip, turn: ++turn, page }),
  glassStyle: (tint: [number, number, number, number], stroke: [number, number, number, number], blur: number, panel?: string, edge?: number, reflection?: number, shadow?: number) =>
    invoke("glass_style", { tint, stroke, blur, panel, edge, reflection, shadow }),
  glassItems: (items: { x: number; y: number; w: number; h: number; r: number }[], look: GlassLook, haze: [number, number, number, number, number, number, number] | null, prefix?: string) =>
    invoke("glass_items", { items, look, haze, prefix }),
  /** Read only. */
  brightness: () => invoke<Brightness | null>("brightness_get"),
  /** Only ever because the person moved a slider; the answer is `brightness-changed`. */
  brightnessSet: (percent: number) => invoke("brightness_set", { percent }),
  /** Blur inside these outlines (CSS px of the window) and nowhere else. */
  glassOutlines: (outlines: [number, number][][], opacity: number, tint: [number, number, number, number]) => invoke("glass_outlines", { outlines, opacity, tint }),
  glassTrack: (track: GlassTrack | null) => invoke("glass_track", { track, turn: ++turn }),
  /** `curve`: the same as the page's own transition (lib/motion.ts). */
  glassSlide: (dx: number, dy: number, ms: number, curve: Curve, panel?: string, from?: [number, number]) => invoke("glass_slide", { dx, dy, ms, curve, panel, from }),
  /** All the glass of this window appears (`to` 1) or goes (0), with its page. */
  glassFade: (to: 0 | 1, ms: number, dy: number, curve: Curve) => invoke("glass_fade", { to, ms, dy, curve }),
  /** Report a rest of `delayMs` in a screen-edge strip (edges.rs): `edge-hit` / `edge-left` with `id`. */
  /** `edge` + `px`: the strip is `px` physical pixels deep from that screen edge (any scaling) and stays out of the corners. */
  edgeWatch: (id: string, rect: [number, number, number, number] | null, delayMs = 0, freeHands = false, edge?: "top" | "bottom" | "left" | "right", px?: number, drags = false) =>
    invoke("edge_watch", { id, rect, delayMs, freeHands, edge: edge ?? null, px: px ?? null, drags }),
  desktops: () => invoke<DesktopsState>("desktops_state"),
  desktopsOf: (hwnds: number[]) => invoke<string[]>("desktops_of", { hwnds }),
  /** Each desktop's wallpaper, shrunk to `width` px in memory (nothing saved). */
  desktopsWalls: (width: number) => invoke<{ image: string | null; color: string | null }[]>("desktops_walls", { width }),
  /** Live DWM previews of each desktop's front window inside these card rects (CSS px); [] removes them. */
  desktopsThumbs: (cards: [number, number, number, number][]) => invoke<boolean[]>("desktops_thumbs", { cards }),
  desktopSwitch: (index: number) => invoke("desktops_switch", { index }),
  desktopStep: (dir: number) => invoke("desktops_step", { dir }),
  /** Grab the empty desktop to switch desktops: on with this hold time, or off (null removes the hook). */
  grab: (holdMs: number | null) => invoke("grab_set", { holdMs }),
  /** Tell every view (the dock tells the top bar on its monitor when it is out). */
  broadcast: <T,>(event: string, payload: T) => (DEMO ? Promise.resolve() : emit(event, payload)),
  /** Something of ours went well or did not: the Aura Dock's orb shows it. */
  orbNote: (ok: boolean): void => void ipc.broadcast("orb-note", ok ? "success" : "error").catch(() => {}),
  /** Browser profile of each window (name and picture only; profiles.rs). */
  windowProfiles: (hwnds: number[]) => invoke<(BrowserProfile | null)[]>("window_profiles", { hwnds }),
  profileReport: (hwnds: number[]) => invoke<(BrowserProfile | ProfileMiss)[]>("profile_report", { hwnds }),
  media: () => invoke<MediaState>("media_state"),
  mediaKey: (key: "play-pause" | "next" | "previous") => invoke<MediaState>("media_key", { key }),
  /** The notch: its glass, its clickable shape, its media buttons (on the very session shown). */
  notchShape: (shape: NotchShape, w: number, z: number, animate: boolean) => invoke("notch_shape", { shape, w, z, animate }),
  notchLook: (look: GlassLook, ms = 0) => invoke("notch_look", { look, ms }),
  /** A text field in the notch takes the keyboard, or gives it back. */
  notchKeyboard: (on: boolean) => invoke("notch_keyboard", { on }).catch(() => {}),
  notchHit: (shapes: NotchShape[]) => invoke("notch_hit", { shapes }),
  /** With several players: show this one, and let the buttons mean it. */
  mediaChoose: (id: number) => invoke("media_choose", { id }).catch(() => {}),
  mediaDo: (action: "play-pause" | "next" | "previous" | "seek" | "shuffle" | "repeat", ms?: number) => invoke("media_do", { action, ms: ms ?? null }).catch(() => {}),
  /** Clipboard history (clip.rs): off until switched on; answers only the notch. */
  clipSet: (options: { on: boolean; keep: number; remember: boolean; clearOnLock: boolean; maxMb: number }) => invoke("clip_set", { options }),
  clip: () => invoke<ClipView>("clip_state"),
  clipDo: (action: "copy" | "pin" | "delete" | "pause" | "clear", id?: number) => invoke("clip_do", { action, id: id ?? null }),
  clipAdd: (text: string) => invoke("clip_add", { text }),
  /** Drag a clipboard item or files out into any app; answers when dropped. */
  dragOut: (what: DragWhat, card?: DragCard | null) => invoke<string>("drag_out", { clip: what.clip ?? null, paths: what.paths ?? null, text: what.text ?? null, moves: !!what.moves, card: card ?? null }),
  /** What the notch's pages keep (kept.rs). */
  /** What the app takes: memory by page, disk space by kind (footprint.rs). */
  footprint: () => invoke<Footprint>("footprint"),
  /** Bytes that are free now. */
  clearCaches: () => invoke<number>("caches_clear"),
  /** The profile on Settings > Home: on this PC only. */
  /** Pictures behind the notch (backs.rs): the notch's own window only. */
  backAdd: (data: string) => invoke<string>("back_add", { data }),
  backList: () => invoke<string[]>("back_list"),
  back: (id: string) => invoke<string | null>("back_read", { id }),
  backRemove: (id: string) => invoke<null>("back_remove", { id }),
  me: () => invoke<Me>("me_read"),
  setMe: (me: Me) => invoke<Me>("me_write", { me }),
  kept: <T,>(name: KeptName) => invoke<T | null>("kept_read", { name }),
  keep: (name: KeptName, value: unknown) => invoke("kept_write", { name, value }),
  recentFiles: () => invoke<{ name: string; path: string; at: number }[]>("recent_files"),
  /** What is on the clipboard now: only ever for a "Paste" someone pressed. */
  /** Where the notch opens to: while something is dragged near it, all of that takes the drop (drops.rs). */
  /** Where the notch (or the dock) takes what is dragged out of other programs. */
  dropArea: (rect: [number, number, number, number] | null) => invoke("drop_area", { rect }).catch(() => {}),
  shelfPaste: () => invoke<{ text?: string; files?: string[] }>("shelf_paste"),
  shelfChoose: () => invoke<string[]>("shelf_choose"),
  filesInfo: (paths: string[]) => invoke<FileInfo[]>("files_info", { paths }),
  screentimeSet: (on: boolean) => invoke("screentime_set", { on }),
  screentime: () => invoke<Record<string, Record<string, number>>>("screentime_state"),
  screentimeClear: () => invoke("screentime_clear"),
  agents: () => invoke<Agents>("agents_look"),
  /** Asks MET Norway about a position; only with the weather switched on. */
  weather: (lat: number, lon: number) => invoke<Report>("weather_get", { lat, lon }),
  /** From the app's own list, never online. */
  cities: (text: string) => invoke<City[]>("cities_find", { text }),
  /** `beat` events (strength 0-1) for this window while music plays: from the output meter only. */
  audioBeat: (on: boolean) => invoke("audio_beat", { on }).catch(() => {}),
  audioPeak: () => invoke<number>("audio_peak"),
  /** The name of the folder with someone's own lyrics; null: none chosen. */
  lyricsFolder: () => invoke<string | null>("lyrics_folder"),
  lyricsChoose: () => invoke<boolean>("lyrics_choose"),
  lyricsForget: () => invoke("lyrics_forget"),
  lyricsFind: (title: string, artist: string) => invoke<string | null>("lyrics_find", { title, artist }),
  /** Has someone used the PC in the last minutes? */
  someoneThere: () => invoke<boolean>("someone_there"),
  mic: () => invoke<boolean | null>("mic_state"),
  micMute: (on: boolean) => invoke<boolean>("mic_mute", { on }),
  sysDetail: () => invoke<SysDetail>("sys_detail"),
  sysDetailStop: () => invoke("sys_detail_stop").catch(() => {}),
  timers: () => invoke<UiTimer[]>("timers_state"),
  timerAdd: (ms: number, label: string) => invoke<UiTimer[]>("timer_add", { ms, label }),
  timerDo: (id: number, action: "pause" | "resume" | "cancel") => invoke<UiTimer[]>("timer_do", { id, action }),
  notices: () => invoke<Notices>("notices_state"),
  noticesAccess: () => invoke<Notices["access"]>("notices_access"),
  noticeOpen: (id: number) => invoke("notice_open", { id }),
  noticeHide: (ids: number[]) => invoke("notice_hide", { ids }),
  privacy: () => invoke<PrivacyState>("privacy_state"),
  dockArea: (x: number, y: number, w: number, h: number) => invoke("dock_area", { x, y, w, h }),
  /** Something is carried along the dock, or not any more (carry.rs): Esc then means `carry-stop`. */
  dockCarry: (on: boolean, mouse = true) => invoke("dock_carry", { on, mouse }).catch(() => {}),
  dockCovered: () => invoke<boolean>("dock_covered"),
  recycle: () => invoke<RecycleState>("recycle_state"),
  popupOpen: (kind: string, anchor: [number, number, number, number], data: unknown = null) => invoke("popup_open", { kind, anchor, data }),
  popupTake: () => invoke<PopupOpen | null>("popup_take"),
  popupShow: (x: number, y: number, w: number, h: number, dark: boolean, activate = true) => invoke("popup_show", { x, y, w, h, dark, activate }),
  /** The opener hears it at once; the window goes `after` ms, when it has faded. */
  popupClose: (kind: string, opener: string, after = 0) => invoke("popup_close", { kind, opener, after }),
  /** Window overview (overview.rs): open it on this window's monitor. */
  overviewOpen: () => invoke("overview_open"),
  overviewTake: () => invoke<{ hwnd: number; rect: [number, number, number, number] }[] | null>("overview_take"),
  overviewShow: (items: OvItem[], omega: number) => invoke("overview_show", { items, omega }),
  overviewClose: (items: OvItem[], omega: number, activate: number | null) => invoke("overview_close", { items, omega, activate }),
  saverActive: () => invoke<boolean>("saver_active"),
  /** This monitor's hot corners (from its top bar); null stops them. */
  cornersSet: (corners: { tl: string; tr: string; bl: string; br: string; delayMs: number; lockSaver: boolean } | null) => invoke("corners_set", { corners }).catch(() => {}),
  packAsset: (id: string, asset: string) => invoke<string>("theme_asset", { id, asset }),
};

export function on<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  if (DEMO) return import("./demo").then((d) => d.demoOn(event, cb as (p: unknown) => void));
  return listen<T>(event, (e) => cb(e.payload));
}

/** An event sent to this window only (Rust `emit_to`); `on` hears every window's. */
export function onOwn<T>(event: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  if (DEMO) return on(event, cb);
  const me = getCurrentWebviewWindow();
  return me.listen<T>(event, (e) => cb(e.payload));
}

/** Local file path → URL the WebView may load (asset protocol). */
export const fileUrl = (path: string) => (DEMO ? path : convertFileSrc(path));

// Uncaught frontend errors go to logs\ui.log.
window.addEventListener("error", (e) => void ipc.log(`error: ${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener("unhandledrejection", (e) => void ipc.log(`rejection: ${String(e.reason)}`));

export type WallVideo = { id: string; name: string; width: number; height: number; seconds: number; fps: number; bytes: number; lighter: boolean; still?: string | null };
export type WallpaperState = { on: boolean; videos: WallVideo[]; problem: string | null; resting: boolean; lock: boolean; colours: Record<string, string[]>; kinds: string[] };
export type UpdateState = { current: string; latest: string | null; newer: boolean; canDownload: boolean; url: string | null; error: string | null; checkedAt: number };
