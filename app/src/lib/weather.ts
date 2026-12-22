// What the weather pages show, worked out from the forecast's steps
// (weather.rs) in the city's own time. Pure (scripts/test/weather.test.mjs).
import type { IconName } from "../views/parts/Icon";

export type City = { name: string; region: string; country: string; lat: number; lon: number; tz: string };
/** °C and m/s; `symbol` tells the sky of the next `hours`. */
export type Step = { time: string; temp: number; wind: number; humidity: number; symbol: string; hours: number; /** mm over those hours, and the chance in % (told for the Nordic countries only). */ rain: number; chance: number | null; feels: number | null; lo: number | null; hi: number | null };
/** What Rust answers: when it was asked for (Unix ms), and whether it is only the last answer because the service cannot be reached. */
export type Report = { steps: Step[]; at: number; old: boolean };
export type Units = "auto" | "c" | "f";
export type Weather = {
  now: { temp: number; feels: number; wind: number; humidity: number; sky: Sky };
  /** "Rain from 14:00". */
  soon: string;
  wind: "km/h" | "mph";
  hours: { at: string; temp: number; sky: Sky; rain: number; chance: number | null }[];
  days: { name: string; lo: number; hi: number; sky: Sky; rain: number; chance: number | null }[];
};
export type Sky = { icon: IconName; text: string; art: Art };
/** What the drawn sky is made of (views/parts/SkyArt.tsx). */
export type Art = { light: "sun" | "moon" | null; clouds: 0 | 1 | 2; fall: "rain" | "sleet" | "snow" | null; much: 0 | 1 | 2; bolt: boolean; fog: boolean };

export const NO_CITY: City = { name: "", region: "", country: "", lat: 0, lon: 0, tz: "" };

/** MET Norway's words for the sky, in ours. */
export function sky(symbol: string): Sky {
  return { ...named(symbol), art: drawn(symbol) };
}

function drawn(symbol: string): Art {
  const [what, when] = symbol.split("_");
  const fall = what.includes("sleet") ? "sleet" : what.includes("snow") ? "snow" : what.includes("rain") ? "rain" : null;
  const clear = what === "clearsky";
  const some = clear || what === "fair" || what === "partlycloudy" || what.includes("showers");
  return {
    light: some ? (when === "night" ? "moon" : "sun") : null,
    clouds: clear || what === "fog" ? 0 : some ? 1 : 2,
    fall,
    much: !fall ? 0 : what.startsWith("light") ? 0 : what.startsWith("heavy") ? 2 : 1,
    bolt: what.includes("thunder"),
    fog: what === "fog",
  };
}

function named(symbol: string): Omit<Sky, "art"> {
  const [what, light] = symbol.split("_");
  const night = light === "night";
  if (!what) return { icon: "cloud", text: "" };
  if (what === "clearsky") return { icon: night ? "moon" : "brightness", text: "Clear" };
  if (what === "fair") return { icon: night ? "moon" : "weather", text: "Mostly clear" };
  if (what === "partlycloudy") return { icon: night ? "cloud" : "weather", text: "Partly cloudy" };
  if (what === "cloudy") return { icon: "cloud", text: "Cloudy" };
  if (what === "fog") return { icon: "fog", text: "Fog" };
  if (what.includes("thunder")) return { icon: "storm", text: "Thunderstorm" };
  const much = what.startsWith("light") ? "Light " : what.startsWith("heavy") ? "Heavy " : "";
  const kind = what.includes("sleet") ? "sleet" : what.includes("snow") ? "snow" : "rain";
  const text = much + kind + (what.includes("showers") ? " showers" : "");
  return { icon: kind === "rain" ? "rain" : "snow", text: text[0].toUpperCase() + text.slice(1) };
}

/** Fahrenheit where the PC's region uses it. */
export const usesF = (u: Units, language: string) => u === "f" || (u === "auto" && /-(US|LR|KY|BS|BZ|PW)\b/.test(language));

/** How warm it feels: Steadman's formula, as Australia's weather service uses it. */
export const feels = (temp: number, humidity: number, wind: number) => temp + 0.33 * ((humidity / 100) * 6.105 * Math.exp((17.27 * temp) / (237.7 + temp))) - 0.7 * wind - 4;

export function forecast(steps: Step[], tz: string, now: number, fahrenheit: boolean, locale?: string): Weather | null {
  if (!steps.length) return null;
  const at = steps.map((s) => Date.parse(s.time));
  const deg = (c: number) => (fahrenheit ? c * 1.8 + 32 : c);
  let i = at.findLastIndex((t) => t <= now);
  if (i < 0) i = 0;
  const c = steps[i];
  const zone = tz || undefined;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" });
  const name = new Intl.DateTimeFormat(locale ?? [], { timeZone: zone, weekday: "short" });
  const days = new Map<string, { at: number; lo: number; hi: number; symbol: string; off: number; n: number; rain: number; chance: number | null }>();
  let told = 0;
  for (let j = i; j < steps.length; j++) {
    const s = steps[j];
    const key = day.format(at[j]);
    const d = days.get(key) ?? { at: at[j], lo: Infinity, hi: -Infinity, symbol: "", off: Infinity, n: 0, rain: 0, chance: null };
    // The warmest and coldest between two steps far apart, where it is told.
    const far = s.hours > 1;
    d.lo = Math.min(d.lo, s.temp, (far && s.lo) || Infinity);
    d.hi = Math.max(d.hi, s.temp, (far && s.hi) || -Infinity);
    // Rain is told per stretch of time: each stretch once.
    if (at[j] >= told) {
      d.rain += s.rain;
      told = at[j] + s.hours * HOUR;
    }
    if (s.chance !== null) d.chance = Math.max(d.chance ?? 0, s.chance);
    d.n++;
    // Its sky is the one of early afternoon, or the nearest to that.
    const off = Math.abs(Number(hour.format(at[j])) + s.hours / 2 - 14);
    if (s.symbol && off < d.off) [d.symbol, d.off] = [s.symbol, off];
    days.set(key, d);
  }
  const today = day.format(now);
  return {
    now: { temp: deg(c.temp), feels: deg(c.feels ?? feels(c.temp, c.humidity, c.wind)), wind: c.wind * (fahrenheit ? 2.23694 : 3.6), humidity: c.humidity, sky: sky(c.symbol) },
    wind: fahrenheit ? "mph" : "km/h",
    soon: soon(steps.slice(i), now, zone, locale),
    hours: steps
      .slice(i + 1)
      .filter((s) => s.hours === 1)
      .slice(0, 6)
      .map((s) => ({ at: hour.format(Date.parse(s.time)), temp: deg(s.temp), sky: sky(s.symbol), rain: s.rain, chance: s.chance })),
    // The last day may be a single step in the night: no day's weather.
    days: [...days]
      .filter(([k, d]) => k === today || (d.n > 2 && d.symbol))
      .slice(0, 5)
      .map(([k, d]) => ({ name: k === today ? "Today" : name.format(d.at), lo: deg(d.lo), hi: deg(d.hi), sky: sky(d.symbol.replace("_night", "_day")), rain: d.rain, chance: d.chance })),
  };
}

const HOUR = 3600_000;
/** Less than this in an hour, nobody gets wet. */
export const WET = 0.1;
function soon(steps: Step[], now: number, timeZone: string | undefined, locale?: string): string {
  const next = steps.filter((s) => s.hours === 1 && Date.parse(s.time) < now + 24 * HOUR);
  if (!next.length) return "";
  const word = (s: Step) => (/snow|sleet/.test(s.symbol) ? "Snow" : "Rain");
  const time = (s: Step) => new Intl.DateTimeFormat(locale ?? [], { timeZone, hour: "numeric", minute: "2-digit" }).format(Date.parse(s.time));
  const wet = (s: Step) => s.rain >= WET;
  if (!wet(next[0])) {
    const first = next.find(wet);
    return first ? `${word(first)} from ${time(first)}` : "Dry for the next day";
  }
  const dry = next.find((s) => !wet(s));
  return dry ? `${word(next[0])} until ${time(dry)}` : `${word(next[0])} all day`;
}

/** "2.4 mm" as people say it: nothing for a trace. */
export const amount = (mm: number, chance: number | null) => (chance !== null && chance >= 5 ? `${Math.round(chance)} %` : mm < WET ? "" : mm < 1 ? "<1 mm" : `${Math.round(mm)} mm`);

export const MOST_PLACES = 6;
/** Home first, then the others: only whole ones, each once. */
export function places(w: { city: City; more?: unknown }): City[] {
  const seen = new Set<string>();
  return [w.city, ...(Array.isArray(w.more) ? (w.more as City[]) : [])]
    .filter((c) => !!c && typeof c.name === "string" && !!c.name && Number.isFinite(c.lat) && Number.isFinite(c.lon) && !seen.has(`${c.lat},${c.lon}`) && !!seen.add(`${c.lat},${c.lon}`))
    .slice(0, MOST_PLACES);
}
/** The list written back as the settings keep it. */
export const placed = (list: City[]) => ({ city: list[0] ?? NO_CITY, more: list.slice(1, MOST_PLACES), place: "" });

/** Letters without their accents, as the list of cities is searched. */
export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");

/** What tells a city apart: "Portugal", "IL, United States". */
export function cityPlace(c: City, language?: string): string {
  let land = c.country;
  try {
    land = new Intl.DisplayNames(language ? [language] : [], { type: "region" }).of(c.country) ?? land;
  } catch {
    // An unknown code stays as it is.
  }
  return [c.region, land].filter(Boolean).join(", ");
}
