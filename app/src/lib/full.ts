// What the wide notch (lib/names.ts, fullNotch) knows: its four small faces, and
// the lines that say what is going on. Only from things already on this PC: the
// song, timers, messages, battery, sound and reminders. Pure, for
// scripts/test/full.test.mjs.
import type { MediaState, PowerState, UiTimer } from "./ipc";
import type { IconName } from "./iconShapes";
import { span, type NotchTile } from "./notch.ts";

export type WatchId = "music" | "timers" | "alerts" | "battery" | "sound" | "reminders";
export type WatchInfo = { id: WatchId; label: string; icon: IconName; color: string; tab: NotchTile };
export const WATCH: WatchInfo[] = [
  { id: "music", label: "Music", icon: "music", color: "#e8729c", tab: "music" },
  { id: "timers", label: "Timers", icon: "timer", color: "#e9a04b", tab: "timers" },
  { id: "alerts", label: "Messages", icon: "alerts", color: "#5f97ee", tab: "alerts" },
  { id: "battery", label: "Battery", icon: "bolt", color: "#4fbf88", tab: "controls" },
  { id: "sound", label: "Sound", icon: "volume", color: "#9a83e6", tab: "controls" },
  { id: "reminders", label: "Reminders", icon: "calendar", color: "#45b5bd", tab: "calendar" },
];
/** How many faces there are room for. */
export const FACES = 4;

export type FaceMood = "asleep" | "calm" | "happy" | "alert";
export type FullFacts = {
  media: MediaState | null;
  timers: UiTimer[];
  power: PowerState | null;
  /** Messages that wait. */
  alerts: number;
  sound: { level: number; muted: boolean } | null;
  reminders: { text: string; at: number; done?: boolean; said?: boolean }[];
  now: number;
};

/** The four that are shown: in the order someone chose, without what this PC
 *  does not have, filled up with the others. */
export function chosen(ids: string[], hasBattery: boolean): WatchInfo[] {
  const all = WATCH.filter((w) => w.id !== "battery" || hasBattery);
  const first = [...new Set(ids)].flatMap((id) => all.find((w) => w.id === id) ?? []);
  return [...first, ...all.filter((w) => !first.includes(w))].slice(0, FACES);
}
/** Choosing one: it takes the last one's place; one of the four stays as it is. */
export function pick(ids: string[], id: WatchId): string[] {
  const now = chosen(ids, true).map((w) => w.id);
  return now.includes(id) ? now : [...now.slice(0, FACES - 1), id];
}

const remains = (t: UiTimer, now: number) => (t.ends ? t.ends - now : t.left);
const hour = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
/** Reminders still to come today, the nearest first. */
export const ahead = (f: Pick<FullFacts, "reminders" | "now">) =>
  f.reminders.filter((r) => !r.done && r.at > f.now && new Date(r.at).toDateString() === new Date(f.now).toDateString()).sort((a, b) => a.at - b.at);

/** What a face says and how it looks. */
export function watched(id: WatchId, f: FullFacts): { value: string; mood: FaceMood } {
  switch (id) {
    case "music":
      return f.media?.title ? { value: f.media.title, mood: f.media.playing ? "happy" : "calm" } : { value: "Nothing plays", mood: "asleep" };
    case "timers": {
      const t = f.timers[0];
      if (!t) return { value: "None", mood: "asleep" };
      const ms = remains(t, f.now);
      return { value: `${span(ms)}${f.timers.length > 1 ? ` +${f.timers.length - 1}` : ""}`, mood: !t.ends ? "asleep" : ms < 60_000 ? "alert" : "calm" };
    }
    case "alerts":
      return f.alerts ? { value: `${f.alerts} new`, mood: "alert" } : { value: "All read", mood: "calm" };
    case "battery": {
      if (!f.power?.hasBattery || f.power.percent === null) return { value: "", mood: "asleep" };
      const low = f.power.percent <= 20 && !f.power.pluggedIn;
      return { value: `${f.power.percent} %${f.power.charging ? ", charging" : ""}`, mood: low ? "alert" : f.power.charging ? "happy" : f.power.saver ? "asleep" : "calm" };
    }
    case "sound":
      return !f.sound || f.sound.muted || f.sound.level < 0.005 ? { value: "Muted", mood: "asleep" } : { value: `${Math.round(f.sound.level * 100)} %`, mood: "calm" };
    case "reminders": {
      const next = ahead(f)[0];
      return next ? { value: `${hour(next.at)}, ${next.text}`, mood: next.at - f.now < 10 * 60_000 ? "alert" : "calm" } : { value: "None today", mood: "asleep" };
    }
  }
}

export type Step = { id: string; text: string; note: string; state: "done" | "now" | "next"; tab: NotchTile };
/** How long something that is over is still in the lines. */
const FRESH = 60 * 60_000;
/** The lines: what is over (ticked), what goes on, and what comes next. */
export function steps(f: FullFacts, history: { id: number; at: number; kind: string; title: string }[], most = 3): Step[] {
  const over: Step[] = history
    .filter((m) => (m.kind === "timer" || m.kind === "reminder") && f.now - m.at < FRESH)
    .sort((a, b) => a.at - b.at)
    .map((m) => ({ id: `over${m.id}`, text: m.title, note: hour(m.at), state: "done", tab: m.kind === "timer" ? "timers" : "calendar" }));
  const on: Step[] = f.timers.filter((t) => t.ends).map((t) => ({ id: `timer${t.id}`, text: t.label || "Timer", note: span(remains(t, f.now)), state: "now", tab: "timers" }));
  if (f.power?.charging && f.power.percent !== null) on.push({ id: "charging", text: "Charging", note: `${f.power.percent} %`, state: "now", tab: "controls" });
  if (f.media?.playing && f.media.title) on.push({ id: "song", text: f.media.title, note: f.media.artist ?? "", state: "now", tab: "music" });
  const next = ahead(f)[0];
  const later: Step[] = next ? [{ id: `next${next.at}`, text: next.text, note: hour(next.at), state: "next", tab: "calendar" }] : [];
  const now = on.slice(0, most);
  const rest = most - now.length;
  const after = later.slice(0, Math.max(0, rest));
  return [...over.slice(over.length - Math.max(0, Math.min(over.length, rest - after.length))), ...now, ...after];
}
