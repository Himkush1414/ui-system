//! Bluetooth devices that are connected right now, with their battery where
//! Windows knows it. Only looked at: the list holds devices already paired
//! (that asks for no scan), nothing is connected, paired, changed or stored.
//! The battery is the documented property System.Devices.BatteryLife; many
//! headphones report none to Windows, then only their name is known.

use serde::Serialize;
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use windows::core::{Interface, GUID, HSTRING};
use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationKind, DeviceInformationUpdate, DeviceWatcher};
use windows::Foundation::{IPropertyValue, IReference, TypedEventHandler};

const CONNECTED: &str = "System.Devices.Aep.IsConnected";
const CONTAINER: &str = "System.Devices.Aep.ContainerId";
const CATEGORY: &str = "System.Devices.Aep.Category";
const BATTERY: &str = "System.Devices.BatteryLife";
/// Bluetooth, and Bluetooth Low Energy (System.Devices.Aep.ProtocolId).
const PROTOCOLS: [&str; 2] = ["{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}", "{bb7bb05e-5972-42b5-94fc-76eaa7084d49}"];
/// How often the batteries of what is connected are read again.
const EVERY_S: u64 = 120;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Wireless {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
    pub percent: Option<u8>,
}

#[derive(Clone, Debug, Default, PartialEq)]
struct Known {
    name: String,
    connected: bool,
    container: String,
    category: String,
}
static KNOWN: Mutex<BTreeMap<String, Known>> = Mutex::new(BTreeMap::new());
static LEVELS: Mutex<BTreeMap<String, u8>> = Mutex::new(BTreeMap::new());
static ON: AtomicBool = AtomicBool::new(false);
static ROUND: AtomicU32 = AtomicU32::new(0);
struct Kept(Vec<DeviceWatcher>);
unsafe impl Send for Kept {}
static WATCH: Mutex<Option<Kept>> = Mutex::new(None);

/// One entry per device, though it may speak both kinds of Bluetooth.
fn list(known: &BTreeMap<String, Known>, levels: &BTreeMap<String, u8>) -> Vec<Wireless> {
    let mut out: Vec<Wireless> = Vec::new();
    for (id, k) in known.iter().filter(|(_, k)| k.connected && !k.name.trim().is_empty()) {
        let id = if k.container.is_empty() { id } else { &k.container };
        if let Some(had) = out.iter_mut().find(|w| w.id == *id) {
            if had.kind == "other" {
                had.kind = kind_of(&k.category);
            }
            continue;
        }
        out.push(Wireless { id: id.clone(), name: k.name.trim().to_string(), kind: kind_of(&k.category), percent: levels.get(id).copied().filter(|p| *p <= 100) });
    }
    out.sort_by_key(|w| w.name.to_lowercase());
    out
}

/// "Audio.Headphone", "Input.Mouse" and so on, as Windows sorts them.
fn kind_of(category: &str) -> &'static str {
    let c = category.to_lowercase();
    let has = |w: &[&str]| w.iter().any(|w| c.contains(w));
    if has(&["headphone", "headset"]) {
        "headphones"
    } else if has(&["speaker"]) {
        "speaker"
    } else if has(&["mouse"]) {
        "mouse"
    } else if has(&["keyboard"]) {
        "keyboard"
    } else if has(&["gamepad", "gaming", "joystick"]) {
        "gamepad"
    } else if has(&["phone"]) {
        "phone"
    } else if has(&["audio"]) {
        "headphones"
    } else {
        "other"
    }
}

type Bag = windows::Foundation::Collections::IMapView<HSTRING, windows::core::IInspectable>;
fn value(bag: &Bag, key: &str) -> Option<windows::core::IInspectable> {
    let key = HSTRING::from(key);
    if bag.HasKey(&key).ok()? { bag.Lookup(&key).ok() } else { None }
}
fn read(bag: &Bag, k: &mut Known) {
    if let Some(v) = value(bag, CONNECTED).and_then(|v| v.cast::<IReference<bool>>().ok()).and_then(|v| v.Value().ok()) {
        k.connected = v;
    }
    if let Some(v) = value(bag, CONTAINER).and_then(|v| v.cast::<IReference<GUID>>().ok()).and_then(|v| v.Value().ok()) {
        k.container = format!("{{{v:?}}}");
    }
    if let Some(v) = value(bag, CATEGORY).and_then(|v| v.cast::<IPropertyValue>().ok()) {
        let mut all = windows::core::Array::<HSTRING>::new();
        if v.GetStringArray(&mut all).is_ok() {
            k.category = all.iter().map(|s| s.to_string_lossy()).collect::<Vec<_>>().join(",");
        }
    }
}

fn wanted() -> windows::Foundation::Collections::IIterable<HSTRING> {
    vec![HSTRING::from(CONNECTED), HSTRING::from(CONTAINER), HSTRING::from(CATEGORY)].into()
}
fn watch(app: &AppHandle, protocol: &str) -> windows::core::Result<DeviceWatcher> {
    let paired = format!("System.Devices.Aep.ProtocolId:=\"{protocol}\" AND System.Devices.Aep.IsPaired:=System.StructuredQueryType.Boolean#True");
    let w = DeviceInformation::CreateWatcherWithKindAqsFilterAndAdditionalProperties(&HSTRING::from(paired), &wanted(), DeviceInformationKind::AssociationEndpoint)?;
    let a = app.clone();
    w.Added(&TypedEventHandler::<DeviceWatcher, DeviceInformation>::new(move |_, d| {
        if let Some(d) = d.as_ref() {
            let mut k = Known { name: d.Name()?.to_string_lossy(), ..Default::default() };
            read(&d.Properties()?, &mut k);
            KNOWN.lock().unwrap().insert(d.Id()?.to_string_lossy(), k);
            changed(&a);
        }
        Ok(())
    }))?;
    let a = app.clone();
    w.Updated(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(move |_, d| {
        if let Some(d) = d.as_ref() {
            let bag = d.Properties()?;
            let moved = KNOWN.lock().unwrap().get_mut(&d.Id()?.to_string_lossy()).is_some_and(|k| {
                let was = k.clone();
                read(&bag, k);
                *k != was
            });
            if moved {
                changed(&a);
            }
        }
        Ok(())
    }))?;
    let a = app.clone();
    w.Removed(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(move |_, d| {
        if let Some(d) = d.as_ref() {
            KNOWN.lock().unwrap().remove(&d.Id()?.to_string_lossy());
            changed(&a);
        }
        Ok(())
    }))?;
    w.Start()?;
    Ok(w)
}

fn now() -> Vec<Wireless> {
    list(&KNOWN.lock().unwrap(), &LEVELS.lock().unwrap())
}
/// Told to the pages, and the batteries read: at once, a little later (a device
/// knows its own a moment after it connected), then every two minutes while
/// something is connected.
fn changed(app: &AppHandle) {
    let _ = app.emit("wireless-changed", now());
    let mine = ROUND.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    std::thread::spawn(move || {
        let mut wait = 1;
        loop {
            std::thread::sleep(std::time::Duration::from_secs(wait));
            if !ON.load(Ordering::SeqCst) || ROUND.load(Ordering::SeqCst) != mine {
                return;
            }
            let here = now();
            if here.is_empty() {
                return;
            }
            let levels: BTreeMap<String, u8> = here.iter().filter_map(|w| Some((w.id.clone(), level(&w.id)?))).collect();
            let moved = {
                let mut had = LEVELS.lock().unwrap();
                let moved = *had != levels;
                *had = levels;
                moved
            };
            if moved {
                let _ = app.emit("wireless-changed", now());
            }
            wait = if wait == 1 { 6 } else { EVERY_S };
        }
    });
}
fn level(container: &str) -> Option<u8> {
    if !container.starts_with('{') {
        return None;
    }
    let d = DeviceInformation::CreateFromIdAsyncWithKindAndAdditionalProperties(&HSTRING::from(container), &windows::Foundation::Collections::IIterable::from(vec![HSTRING::from(BATTERY)]), DeviceInformationKind::DeviceContainer).ok()?.join().ok()?;
    value(&d.Properties().ok()?, BATTERY)?.cast::<IReference<u8>>().ok()?.Value().ok()
}

/// What is connected. `on`: somebody shows it, so Windows is asked to tell of
/// changes; off, nothing of this runs and nothing is remembered.
#[tauri::command(async)]
pub fn wireless_state(app: AppHandle, on: bool) -> Vec<Wireless> {
    let mut w = WATCH.lock().unwrap();
    if on && w.is_none() {
        ON.store(true, Ordering::SeqCst);
        *w = Some(Kept(PROTOCOLS.iter().filter_map(|p| watch(&app, p).inspect_err(|e| uis_restore::log::line("app", &format!("wireless: {e}"))).ok()).collect()));
    } else if !on && let Some(old) = w.take() {
        ON.store(false, Ordering::SeqCst);
        for x in old.0 {
            let _ = x.Stop();
        }
        KNOWN.lock().unwrap().clear();
        LEVELS.lock().unwrap().clear();
        let _ = app.emit("wireless-changed", Vec::<Wireless>::new());
    }
    now()
}

#[cfg(test)]
mod tests {
    use super::*;

    // Made-up devices: none of this PC's are looked at.
    #[test]
    fn one_entry_for_a_device_only_while_connected() {
        let k = |name: &str, connected, container: &str, category: &str| Known { name: name.into(), connected, container: container.into(), category: category.into() };
        let mut known = BTreeMap::from([
            ("a".to_string(), k("Buds", true, "{1}", "")),
            ("b".to_string(), k("Buds LE", true, "{1}", "Audio.Headphone")),
            ("c".to_string(), k("Mouse", false, "{2}", "Input.Mouse")),
            ("d".to_string(), k(" ", true, "{3}", "")),
            ("e".to_string(), k("a keyboard", true, "", "Input.Keyboard")),
        ]);
        let levels = BTreeMap::from([("{1}".to_string(), 80), ("e".to_string(), 255)]);
        let of = |l: Vec<Wireless>| l.into_iter().map(|w| (w.name, w.kind, w.percent)).collect::<Vec<_>>();
        assert_eq!(of(list(&known, &levels)), [("a keyboard".into(), "keyboard", None), ("Buds".into(), "headphones", Some(80))]);
        known.get_mut("c").unwrap().connected = true;
        assert_eq!(list(&known, &levels).len(), 3);
    }

    #[test]
    fn kinds_as_windows_sorts_them() {
        for (c, k) in [("Audio.Headphone", "headphones"), ("Audio.Speaker", "speaker"), ("Input.Mouse", "mouse"), ("Input.Gaming", "gamepad"), ("Communication.Phone", "phone"), ("Computer", "other"), ("", "other")] {
            assert_eq!(kind_of(c), k, "{c}");
        }
    }
}
