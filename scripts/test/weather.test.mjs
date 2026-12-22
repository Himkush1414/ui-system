// The weather's words, days and hours in the city's own time. Invented data.
import assert from "node:assert/strict";
import { amount, cityPlace, feels, forecast, MOST_PLACES, NO_CITY, placed, places, plain, sky, usesF } from "../../app/src/lib/weather.ts";
import { pageFor } from "../../app/src/lib/notch.ts";

const { art, ...words } = sky("clearsky_night");
assert.deepEqual(words, { icon: "moon", text: "Clear" });
assert.deepEqual(art, { light: "moon", clouds: 0, fall: null, much: 0, bolt: false, fog: false });
assert.deepEqual(sky("heavysnowshowersandthunder_day").art, { light: "sun", clouds: 1, fall: "snow", much: 2, bolt: true, fog: false });
assert.deepEqual(sky("lightrain").art, { light: null, clouds: 2, fall: "rain", much: 0, bolt: false, fog: false });
assert.equal(sky("lightrainshowers_day").text, "Light rain showers");
assert.equal(sky("heavysnow").text, "Heavy snow");
assert.equal(sky("sleet").icon, "snow");
// MET's own spelling, on purpose.
assert.equal(sky("lightssnowshowersandthunder_polartwilight").text, "Thunderstorm");
for (const s of ["", "somethingnew", "fog", "rain"]) assert.ok(sky(s).icon, `an icon for "${s}"`);

// Three days: hourly for 48 h, then every 6 h, from 22:00 UTC.
const from = Date.parse("2026-01-10T22:00:00Z");
const step = (h, hours) => ({ time: new Date(from + h * 3600_000).toISOString(), temp: h, wind: 5, humidity: 50, symbol: hours === 1 ? "cloudy" : "rain", hours, rain: hours === 1 ? 0 : 3, chance: null, feels: null, lo: null, hi: null });
const steps = [...Array.from({ length: 48 }, (_, h) => step(h, 1)), ...Array.from({ length: 6 }, (_, i) => step(48 + 6 * i, 6))];
const now = from + 90 * 60_000;
const w = forecast(steps, "Asia/Tokyo", now, false, "en-GB");
assert.equal(Math.round(w.now.temp), 1, "the step it is in, not the next");
assert.deepEqual(w.hours.map((h) => h.at), ["09", "10", "11", "12", "13", "14"], "the city's hours, not this PC's");
assert.equal(w.days[0].name, "Today");
assert.equal(w.days[0].hi, 16, "Tokyo's day ends at 15:00 UTC");
assert.equal(w.days[1].name, "Mon");
assert.equal(Math.round(w.now.wind), 18);
const f = forecast(steps, "Asia/Tokyo", now, true, "en-GB");
assert.equal(Math.round(f.now.temp), 34);
assert.equal(f.wind, "mph");
assert.equal(forecast([], "UTC", now, false), null);
assert.ok(forecast(steps, "", now, false).days.length >= 2, "no time zone: this PC's");
assert.ok(forecast(steps, "UTC", from + 90 * 86_400_000, false), "an old answer does not fail");
assert.ok(feels(30, 80, 1) > 33 && feels(5, 60, 10) < 0);
assert.ok(usesF("auto", "en-US") && !usesF("auto", "en-GB") && usesF("f", "en-GB") && !usesF("c", "en-US"));
assert.equal(plain("São Tomé"), "Sao Tome");
assert.equal(cityPlace({ region: "IL", country: "US" }, "en"), "IL, United States");
assert.equal(cityPlace({ region: "", country: "??" }, "en"), "??");

// ---- rain, only as it is told
assert.equal(w.soon, "Dry for the next day");
const wetAt = (...hours) => forecast(steps.map((s, h) => ({ ...s, rain: hours.includes(h) ? 1.2 : 0, symbol: "rain" })), "UTC", now, false, "en-GB").soon;
assert.equal(wetAt(4, 5), "Rain from 2:00");
assert.equal(wetAt(1, 2, 3), "Rain until 2:00");
assert.equal(wetAt(...steps.keys()), "Rain all day");
assert.equal(wetAt(30), "Dry for the next day", "tomorrow night is not soon");
assert.deepEqual([amount(0.05, null), amount(0.4, null), amount(2.6, null), amount(2.6, 80), amount(0, 0)], ["", "<1 mm", "3 mm", "80 %", ""]);
const told = forecast([{ ...step(0, 1), feels: -7 }, { ...step(1, 6), lo: -20, hi: 40 }, { ...step(3, 6), rain: 9 }], "UTC", from, false, "en-GB");
assert.equal(told.now.feels, -7, "as they tell it, where they do");
assert.deepEqual([told.days[0].lo, told.days[0].hi], [-20, 40], "what happens between two steps counts");
assert.equal(told.days[0].rain + (told.days[1]?.rain ?? 0), 3, "six hours of rain are not counted twice");

// ---- the places
const [x, y] = [1, 2].map((v) => ({ name: `T${v}`, region: "", country: "NO", lat: v, lon: v, tz: "" }));
assert.deepEqual(places({ city: NO_CITY }), []);
assert.deepEqual(places({ city: x, more: [y, x, null, 7, { name: "bad" }, { ...y, lat: "2" }] }), [x, y]);
assert.deepEqual(places({ city: NO_CITY, more: [y] }), [y], "home taken away: the next is home");
assert.deepEqual(placed([y, x]), { city: y, more: [x], place: "" });
assert.deepEqual(placed([]), { city: NO_CITY, more: [], place: "" });
assert.equal(places({ city: x, more: Array.from({ length: 20 }, (_, i) => ({ ...x, lat: i + 5 })) }).length, MOST_PLACES);

// ---- which page it opens on
const home = { on: true, after: 2.5 };
const min = 60_000;
assert.equal(pageFor("notes", home, 10 * min, 12 * min), "notes", "used 2 minutes ago");
assert.equal(pageFor("notes", home, 10 * min, 12.5 * min), "home");
assert.equal(pageFor("setup", home, 0, 1e12), "home", "the first time");
assert.equal(pageFor("notes", { on: false, after: 2.5 }, 0, 1e12), "notes");
assert.equal(pageFor("notes", { on: true, after: 10 }, 10 * min, 19 * min), "notes");
assert.equal(pageFor("notes", home, 20 * min, 10 * min), "home", "a clock set back");
console.log("weather and home: PASS");
