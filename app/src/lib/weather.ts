// What the weather pages show, worked out from the forecast's steps
// (weather.rs) in the city's own time. Pure (scripts/test/weather.test.mjs).
import type { IconName } from "../views/parts/Icon";

export type City = { name: string; region: string; country: string; lat: number; lon: number; tz: string };
/** °C and m/s; `symbol` tells the sky of the next `hours`. */
export type Step = { time: string; temp: number; wind: number; humidity: number; symbol: string; hours: number };
export type Units = "auto" | "c" | "f";
export type Weather = {
  now: { temp: number; feels: number; wind: number; humidity: number; sky: Sky };
  wind: "km/h" | "mph";
  hours: { at: string; temp: number; sky: Sky }[];
  days: { name: string; lo: number; hi: number; sky: Sky }[];
};
export type Sky = { icon: IconName; text: string };

export const NO_CITY: City = { name: "", region: "", country: "", lat: 0, lon: 0, tz: "" };

/** MET Norway's words for the sky, in ours. */
export function sky(symbol: string): Sky {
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
  const days = new Map<string, { at: number; lo: number; hi: number; symbol: string; off: number; n: number }>();
  for (let j = i; j < steps.length; j++) {
    const s = steps[j];
    const key = day.format(at[j]);
    const d = days.get(key) ?? { at: at[j], lo: Infinity, hi: -Infinity, symbol: "", off: Infinity, n: 0 };
    d.lo = Math.min(d.lo, s.temp);
    d.hi = Math.max(d.hi, s.temp);
    d.n++;
    // Its sky is the one of early afternoon, or the nearest to that.
    const off = Math.abs(Number(hour.format(at[j])) + s.hours / 2 - 14);
    if (s.symbol && off < d.off) [d.symbol, d.off] = [s.symbol, off];
    days.set(key, d);
  }
  const today = day.format(now);
  return {
    now: { temp: deg(c.temp), feels: deg(feels(c.temp, c.humidity, c.wind)), wind: c.wind * (fahrenheit ? 2.23694 : 3.6), humidity: c.humidity, sky: sky(c.symbol) },
    wind: fahrenheit ? "mph" : "km/h",
    hours: steps
      .slice(i + 1)
      .filter((s) => s.hours === 1)
      .slice(0, 6)
      .map((s) => ({ at: hour.format(Date.parse(s.time)), temp: deg(s.temp), sky: sky(s.symbol) })),
    // The last day may be a single step in the night: no day's weather.
    days: [...days]
      .filter(([k, d]) => k === today || (d.n > 2 && d.symbol))
      .slice(0, 5)
      .map(([k, d]) => ({ name: k === today ? "Today" : name.format(d.at), lo: deg(d.lo), hi: deg(d.hi), sky: sky(d.symbol.replace("_night", "_day")) })),
  };
}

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
