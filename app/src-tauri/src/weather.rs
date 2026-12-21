//! The notch's weather page: asks Open-Meteo (open-meteo.com, no key, no
//! account) for the place the person typed. Only when switched on in the
//! notch's page or Settings; the place is never guessed and Windows is never
//! asked where this PC is. Answers are kept in memory for half an hour.

use serde_json::Value;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const MOST: usize = 256 * 1024;
const KEEP: Duration = Duration::from_secs(30 * 60);
static LAST: Mutex<Option<(String, Instant, Value)>> = Mutex::new(None);

/// Percent-encode everything but letters, digits and "-._~".
fn encode(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

fn ask(host: &str, path: &str) -> Result<Value, String> {
    let (status, body) = crate::http::get(host, path, "", MOST).ok_or("The weather service cannot be reached. Check the internet connection.")?;
    if status != 200 {
        return Err(format!("The weather service answered with an error ({status})."));
    }
    serde_json::from_str(&body).map_err(|_| "The weather service sent something unexpected.".into())
}

/// Name and position of the first place found.
fn place(v: &Value) -> Option<(String, f64, f64)> {
    let p = v["results"].get(0)?;
    Some((p["name"].as_str()?.chars().take(60).collect(), p["latitude"].as_f64()?, p["longitude"].as_f64()?))
}

fn fetch(name: &str, fahrenheit: bool) -> Result<Value, String> {
    let found = ask("geocoding-api.open-meteo.com", &format!("/v1/search?count=1&format=json&name={}", encode(name)))?;
    let (name, lat, lon) = place(&found).ok_or("No place of that name was found.")?;
    let unit = if fahrenheit { "&temperature_unit=fahrenheit&wind_speed_unit=mph" } else { "" };
    let mut v = ask(
        "api.open-meteo.com",
        &format!(
            "/v1/forecast?latitude={lat:.2}&longitude={lon:.2}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day\
             &hourly=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=5&timezone=auto{unit}"
        ),
    )?;
    if !v["current"]["temperature_2m"].is_number() {
        return Err("The weather service sent something unexpected.".into());
    }
    v["place"] = Value::String(name);
    Ok(v)
}

#[tauri::command]
pub async fn weather_get(place: String, fahrenheit: bool) -> Result<Value, String> {
    let name: String = place.trim().chars().take(80).collect();
    if name.is_empty() {
        return Err("Type a place first.".into());
    }
    let key = format!("{name}|{fahrenheit}");
    if let Some((k, at, v)) = LAST.lock().unwrap_or_else(|e| e.into_inner()).as_ref()
        && *k == key
        && at.elapsed() < KEEP
    {
        return Ok(v.clone());
    }
    let v = tauri::async_runtime::spawn_blocking(move || fetch(&name, fahrenheit)).await.map_err(|e| e.to_string())??;
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some((key, Instant::now(), v.clone()));
    Ok(v)
}

/// The notch turned off: nothing is kept.
pub fn forget() {
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_typed_place_cannot_change_the_request() {
        assert_eq!(encode("São Paulo&x=1/../?"), "S%C3%A3o%20Paulo%26x%3D1%2F..%2F%3F");
    }

    #[test]
    fn the_first_place_is_taken_and_nonsense_refused() {
        let v = serde_json::json!({ "results": [{ "name": "Lisbon", "latitude": 38.7, "longitude": -9.1 }] });
        assert_eq!(place(&v), Some(("Lisbon".into(), 38.7, -9.1)));
        assert_eq!(place(&serde_json::json!({})), None);
        assert_eq!(place(&serde_json::json!({ "results": [{ "name": 3 }] })), None);
    }
}
