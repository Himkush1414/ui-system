//! The weather, in the notch. Off until it is switched on and a city is picked.
//!
//! * The city comes from a list inside the app (data/cities.tsv, GeoNames,
//!   CC BY 4.0): looking one up asks nobody. Windows is never asked where this
//!   PC is.
//! * Only the position of the picked city that is on screen (two decimals, about 1 km) is sent, to
//!   api.met.no: MET Norway's forecasts for the whole world, NLOD 2.0 and
//!   CC BY 4.0, which allow commercial use (docs/THIRD_PARTY.md). Their terms:
//!   say who asks, keep an answer until it expires, then ask "anything new?".
//! * Answers are kept in memory only, and only asked for while shown.

use serde::Serialize;
use serde_json::Value;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const HOST: &str = "api.met.no";
const PATH: &str = "/weatherapi/locationforecast/2.0/complete";
/// A web page or an address of the product, never a private one: the owner fills
/// it in before a release (scripts/release/checklist.mjs refuses until then).
static CONTACT: &str = include_str!("../data/weather-contact.txt");

/// Their terms want a name they can recognise, not a browser's, and a way to
/// reach whoever makes it. Nothing about the person who uses it.
fn agent(contact: &str) -> String {
    let name = concat!("DreamUI/", env!("CARGO_PKG_VERSION"));
    let c = contact.trim();
    if c.is_empty() || c.starts_with("PLACEHOLDER") || c.contains(char::is_whitespace) || !c.is_ascii() { name.into() } else { format!("{name} {c}") }
}
const MOST: usize = 512 * 1024;
/// Never asked more often, whatever the answer says; and an old answer is
/// better than none for a while when they cannot be reached.
const KEEP: Duration = Duration::from_secs(30 * 60);
const OLD: Duration = Duration::from_secs(6 * 3600);

static CITIES: &str = include_str!("../data/cities.tsv");

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct City {
    name: String,
    /// A state, where people use them to tell cities apart.
    region: String,
    /// Two letters; the page knows their names in every language.
    country: String,
    lat: f64,
    lon: f64,
    tz: String,
}

/// Cities by the start of their name, the largest first; then those with the
/// words elsewhere in the name.
fn find(text: &str, most: usize) -> Vec<City> {
    let q = text.trim().to_lowercase();
    let mut lines = CITIES.lines();
    let zones: Vec<&str> = lines.next().unwrap_or("").split('|').collect();
    if q.chars().count() < 2 {
        return vec![];
    }
    let inside = format!(" {q}");
    let mut found: [Vec<&str>; 3] = Default::default();
    for l in lines {
        let mut c = l.split('\t');
        let (name, plain) = (c.next().unwrap_or(""), c.next().unwrap_or(""));
        let lower = name.to_lowercase();
        let names = [lower.as_str(), plain];
        let mut others = c.nth(5).unwrap_or("").split('|');
        let rank = if names.contains(&q.as_str()) {
            0
        } else if names.iter().any(|n| n.starts_with(&q)) || (q.len() > 3 && others.any(|o| o.starts_with(&q))) {
            1
        } else if names.iter().any(|n| n.contains(&inside)) {
            2
        } else {
            continue;
        };
        if found[rank].len() < most {
            found[rank].push(l);
        }
    }
    let city = |l: &str| {
        let c: Vec<&str> = l.split('\t').collect();
        Some(City {
            name: c.first()?.to_string(),
            country: c.get(2)?.to_string(),
            region: c.get(3)?.to_string(),
            lat: c.get(4)?.parse().ok()?,
            lon: c.get(5)?.parse().ok()?,
            tz: zones.get(c.get(6)?.parse::<usize>().ok()?)?.to_string(),
        })
    };
    found.concat().into_iter().take(most).filter_map(city).collect()
}

#[tauri::command]
pub async fn cities_find(text: String) -> Vec<City> {
    let text: String = text.chars().take(60).collect();
    tauri::async_runtime::spawn_blocking(move || find(&text, 8)).await.unwrap_or_default()
}

/// The weather at one time, in °C and m/s.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Step {
    /// UTC.
    time: String,
    temp: f64,
    wind: f64,
    humidity: f64,
    /// As it feels, where they tell it.
    feels: Option<f64>,
    /// MET's word for the sky over the next `hours`; empty at the very end.
    symbol: String,
    hours: u8,
    /// Expected over those hours, in mm; and how likely, in %, which they only
    /// tell for the Nordic countries.
    rain: f64,
    chance: Option<f64>,
    lo: Option<f64>,
    hi: Option<f64>,
}

/// What the page gets: the steps, when they were asked for (Unix ms), and
/// whether that is an old answer because nobody could be reached just now.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Report {
    steps: Vec<Step>,
    at: u64,
    old: bool,
}

/// Their answer, down to what is shown.
fn steps(v: &Value) -> Vec<Step> {
    let list = v["properties"]["timeseries"].as_array().map(Vec::as_slice).unwrap_or_default();
    list.iter()
        .take(200)
        .filter_map(|s| {
            let now = &s["data"]["instant"]["details"];
            let next = |h: u8| s["data"][format!("next_{h}_hours")]["summary"]["symbol_code"].as_str().map(|c| (c.chars().take(48).collect::<String>(), h));
            let (symbol, hours) = next(1).or_else(|| next(6)).or_else(|| next(12)).unwrap_or_default();
            let then = &s["data"][format!("next_{hours}_hours")]["details"];
            Some(Step {
                time: s["time"].as_str()?.chars().take(24).collect(),
                temp: now["air_temperature"].as_f64()?,
                wind: now["wind_speed"].as_f64().unwrap_or(0.0),
                humidity: now["relative_humidity"].as_f64().unwrap_or(0.0),
                feels: now["apparent_air_temperature"].as_f64(),
                symbol,
                hours,
                rain: then["precipitation_amount"].as_f64().unwrap_or(0.0).max(0.0),
                chance: then["probability_of_precipitation"].as_f64(),
                lo: then["air_temperature_min"].as_f64(),
                hi: then["air_temperature_max"].as_f64(),
            })
        })
        .collect()
}

#[derive(Clone)]
struct Kept {
    path: String,
    at: Instant,
    /// `at` as the clock on the wall has it.
    asked: u64,
    until: Instant,
    modified: Option<String>,
    steps: Vec<Step>,
    /// The last try to ask again did not get through.
    old: bool,
}
/// One answer for each place someone looks at, the latest first.
static KEPT: Mutex<Vec<Kept>> = Mutex::new(Vec::new());
const PLACES: usize = 8;

fn kept() -> std::sync::MutexGuard<'static, Vec<Kept>> {
    KEPT.lock().unwrap_or_else(|e| e.into_inner())
}

fn keep(list: &mut Vec<Kept>, k: Kept) {
    list.retain(|o| o.path != k.path);
    list.insert(0, k);
    list.truncate(PLACES);
}

/// The request for a position. None: that is not on Earth.
fn request(lat: f64, lon: f64) -> Option<String> {
    ((-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lon)).then(|| format!("{PATH}?lat={lat:.2}&lon={lon:.2}"))
}

type Ask<'a> = &'a dyn Fn(&str, &str) -> Option<crate::http::Reply>;

fn fetch(path: String, ask: Ask) -> Result<Report, String> {
    let had = kept().iter().find(|k| k.path == path).cloned();
    if let Some(k) = &had
        && Instant::now() < k.until
    {
        return Ok(Report { steps: k.steps.clone(), at: k.asked, old: k.old });
    }
    let since = had.as_ref().and_then(|k| k.modified.as_ref()).map(|m| format!("If-Modified-Since: {m}\r\n")).unwrap_or_default();
    let problem = match ask(&path, &since) {
        Some(r) if r.status == 304 || r.status == 200 || r.status == 203 => {
            let new = if r.status == 304 { had.as_ref().map(|k| k.steps.clone()).unwrap_or_default() } else { serde_json::from_str(&r.body).map(|v| steps(&v)).unwrap_or_default() };
            if !new.is_empty() {
                let now = Instant::now();
                let asked = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or_default();
                let until = now + Duration::from_secs(r.fresh_for).clamp(KEEP, OLD);
                let modified = r.modified.or_else(|| had.and_then(|k| k.modified));
                keep(&mut kept(), Kept { path, at: now, asked, until, modified, steps: new.clone(), old: false });
                return Ok(Report { steps: new, at: asked, old: false });
            }
            "The weather service sent something unexpected.".to_string()
        }
        Some(r) => format!("The weather service answered with an error ({}).", r.status),
        None => "The weather service cannot be reached. Check the internet connection.".into(),
    };
    // Not asked again at once, by any page.
    match had.filter(|k| k.at.elapsed() < OLD) {
        Some(mut k) => {
            k.until = Instant::now() + Duration::from_secs(5 * 60);
            k.old = true;
            let old = Report { steps: k.steps.clone(), at: k.asked, old: true };
            keep(&mut kept(), k);
            Ok(old)
        }
        None => Err(problem),
    }
}

/// One at a time: two pages asking together are one request.
static ASKING: Mutex<()> = Mutex::new(());

#[tauri::command]
pub async fn weather_get(lat: f64, lon: f64) -> Result<Report, String> {
    let path = request(lat, lon).ok_or("Pick a city first.")?;
    tauri::async_runtime::spawn_blocking(move || {
        let _one = ASKING.lock().unwrap_or_else(|e| e.into_inner());
        fetch(path, &|p, since| crate::http::ask(&agent(CONTACT), HOST, p, since, MOST))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The notch turned off: nothing is kept.
pub fn forget() {
    kept().clear();
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(q: &str) -> Vec<String> {
        find(q, 8).into_iter().map(|c| format!("{}, {}", c.name, c.country)).collect()
    }

    #[test]
    fn cities_are_found_as_people_type_them() {
        assert_eq!(names("london")[0], "London, GB");
        assert_eq!(names("Paris")[0], "Paris, FR");
        assert!(names("Pari")[..3].contains(&"Paris, FR".to_string()));
        assert_eq!(names("koln")[0], "Köln, DE");
        assert_eq!(names("koeln")[0], "Köln, DE");
        assert_eq!(names("Bombay")[0], "Mumbai, IN");
        assert_eq!(names("são paulo")[0], "São Paulo, BR");
        assert!(names("york").contains(&"New York City, US".to_string()));
        assert!(names("x").is_empty() && names("").is_empty() && names("qqqqzz").is_empty());
        let c = &find("lisbon", 1)[0];
        assert_eq!((c.tz.as_str(), c.lat, c.lon), ("Europe/Lisbon", 38.73, -9.15));
    }

    #[test]
    fn the_contact_goes_out_only_when_it_is_filled_in() {
        let name = format!("DreamUI/{}", env!("CARGO_PKG_VERSION"));
        assert_eq!(agent("PLACEHOLDER-FILL-IN-BEFORE-RELEASE\r\n"), name);
        assert_eq!(agent(""), name);
        assert_eq!(agent("a b\r\nX-Other: 1"), name, "never a second header");
        assert_eq!(agent("https://example.org/dream\n"), format!("{name} https://example.org/dream"));
    }

    #[test]
    fn every_line_of_the_list_is_whole() {
        let mut lines = CITIES.lines();
        let zones = lines.next().unwrap().split('|').count();
        let mut n = 0;
        for l in lines {
            let c: Vec<&str> = l.split('\t').collect();
            assert_eq!(c.len(), 8, "{l}");
            assert!(request(c[4].parse().unwrap(), c[5].parse().unwrap()).is_some(), "{l}");
            assert!(c[6].parse::<usize>().unwrap() < zones && c[2].len() == 2, "{l}");
            n += 1;
        }
        assert!(n > 30_000);
    }

    #[test]
    fn only_a_position_is_ever_sent() {
        assert_eq!(request(38.71667, -9.13333).unwrap(), "/weatherapi/locationforecast/2.0/complete?lat=38.72&lon=-9.13");
        for (a, b) in [(91.0, 0.0), (0.0, 181.0), (f64::NAN, 0.0), (0.0, f64::INFINITY)] {
            assert!(request(a, b).is_none());
        }
    }

    /// The service is played by a closure: no test asks the network.
    #[test]
    fn each_place_keeps_its_answer_and_an_old_one_says_so() {
        use crate::http::Reply;
        let body = |t: f64| serde_json::json!({ "properties": { "timeseries": [{ "time": "2026-01-10T13:00:00Z", "data": { "instant": { "details": { "air_temperature": t, "apparent_air_temperature": t - 2.0 } }, "next_1_hours": { "summary": { "symbol_code": "rain" }, "details": { "precipitation_amount": 1.5 } } } }] } }).to_string();
        let asked = std::cell::RefCell::new(Vec::new());
        let yes = |p: &str, since: &str| {
            asked.borrow_mut().push(format!("{p} {since}"));
            Some(Reply { status: 200, body: body(if p == "a" { 1.0 } else { 2.0 }), modified: Some("Sat".into()), fresh_for: 60 })
        };
        let no = |_: &str, _: &str| None;
        let a = fetch("a".into(), &yes).unwrap();
        assert_eq!((a.steps[0].temp, a.steps[0].feels, a.steps[0].rain, a.steps[0].chance, a.old), (1.0, Some(-1.0), 1.5, None, false));
        assert_eq!(fetch("b".into(), &yes).unwrap().steps[0].temp, 2.0);
        assert_eq!(fetch("a".into(), &yes).unwrap(), a, "the second place did not push out the first");
        assert_eq!(asked.borrow().len(), 2, "and nobody was asked again");
        // Its time is over and the network is away: the old answer, marked as old.
        kept().iter_mut().for_each(|k| k.until = Instant::now());
        let b = fetch("a".into(), &no).unwrap();
        assert!(b.old && b.steps == a.steps && b.at == a.at);
        kept().iter_mut().for_each(|k| k.until = Instant::now());
        assert!(!fetch("a".into(), &yes).unwrap().old);
        assert_eq!(asked.borrow().last().unwrap(), "a If-Modified-Since: Sat\r\n");
        assert!(fetch("c".into(), &no).unwrap_err().contains("cannot be reached"));
        for i in 0..20 {
            let _ = fetch(format!("p{i}"), &yes);
        }
        assert_eq!(kept().len(), PLACES);
        forget();
        assert!(kept().is_empty());
    }

    #[test]
    fn an_answer_is_cut_down_and_nonsense_gives_nothing() {
        let v = serde_json::json!({ "properties": { "timeseries": [
            { "time": "2026-01-10T13:00:00Z", "data": { "instant": { "details": { "air_temperature": 3.5, "wind_speed": 4.0, "relative_humidity": 80.0 } }, "next_1_hours": { "summary": { "symbol_code": "lightrain" } }, "next_6_hours": { "summary": { "symbol_code": "rain" } } } },
            { "time": "2026-01-13T12:00:00Z", "data": { "instant": { "details": { "air_temperature": -1.0 } }, "next_6_hours": { "summary": { "symbol_code": "clearsky_day" } } } },
            { "time": "2026-01-14T12:00:00Z", "data": { "instant": { "details": { "air_temperature": 0.0 } } } },
            { "time": 5, "data": {} }
        ] } });
        let s = steps(&v);
        assert_eq!(s.iter().map(|s| (s.symbol.as_str(), s.hours, s.temp)).collect::<Vec<_>>(), [("lightrain", 1, 3.5), ("clearsky_day", 6, -1.0), ("", 0, 0.0)]);
        assert!(steps(&serde_json::json!({ "properties": 3 })).is_empty());
    }
}
