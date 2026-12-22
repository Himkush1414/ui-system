//! Network: Wi-Fi state, networks and connect (native WLAN API), the real
//! Wi-Fi / Bluetooth radio switches (Windows.Devices.Radios), and internet
//! connectivity. All push-based: WLAN notifications, radio StateChanged and the
//! connectivity-hint callback each emit `net-changed`; views then read
//! `net_state`.

use serde::Serialize;
use std::sync::Mutex;
use tauri::Emitter;
use windows::core::{GUID, HSTRING, PCWSTR};
use windows::Devices::Radios::{Radio, RadioKind, RadioState};
use windows::Foundation::TypedEventHandler;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::NetworkManagement::IpHelper::{GetNetworkConnectivityHint, NotifyNetworkConnectivityHintChange};
use windows::Win32::NetworkManagement::WiFi::*;
use windows::Win32::Networking::WinSock::{NetworkConnectivityLevelHintConstrainedInternetAccess, NetworkConnectivityLevelHintInternetAccess, NetworkConnectivityLevelHintLocalAccess, NL_NETWORK_CONNECTIVITY_HINT};

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub ssid: String,
    pub signal: u32,
    pub secure: bool,
    pub connected: bool,
    pub saved: bool,
    profile: String,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NetState {
    /// A Wi-Fi adapter exists.
    pub wifi_present: bool,
    /// The Wi-Fi radio is on (None if Windows does not expose the radio).
    pub wifi_on: Option<bool>,
    pub wifi_connected: bool,
    pub ssid: Option<String>,
    /// 0..=100
    pub signal: u32,
    pub bluetooth_present: bool,
    pub bluetooth_on: Option<bool>,
    /// "none" | "local" | "constrained" | "internet"
    pub connectivity: String,
}

struct Wlan(HANDLE);
unsafe impl Send for Wlan {}
static WLAN: Mutex<Option<Wlan>> = Mutex::new(None);
struct Radios(Vec<Radio>);
unsafe impl Send for Radios {}
static RADIOS: Mutex<Option<Radios>> = Mutex::new(None);

/// What happened, for the one thread that reads and tells: the notices come in
/// bursts and on several threads, where an older state could be told last.
#[derive(Clone, Copy, PartialEq)]
enum News {
    Changed,
    /// A radio (a Bluetooth stick) was plugged in or taken out.
    Radios,
    /// The list of Wi-Fi networks is fresh.
    Scanned,
}
static NEWS: Mutex<Option<std::sync::mpsc::Sender<News>>> = Mutex::new(None);

fn tell(n: News) {
    if let Some(tx) = NEWS.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        let _ = tx.send(n);
    }
}

fn listen(rx: std::sync::mpsc::Receiver<News>) {
    let mut last = None;
    while let Ok(first) = rx.recv() {
        std::thread::sleep(std::time::Duration::from_millis(60));
        let all: Vec<News> = std::iter::once(first).chain(rx.try_iter()).collect();
        if all.contains(&News::Radios) {
            find_radios();
        }
        let Some(app) = crate::hub::app() else { continue };
        if all.contains(&News::Scanned) {
            let _ = app.emit("wifi-scanned", ());
        }
        let now = net_state();
        if last.as_ref() != Some(&now) {
            let _ = app.emit("net-changed", now.clone());
            last = Some(now);
        }
    }
}

fn find_radios() {
    let Ok(list) = Radio::GetRadiosAsync().and_then(|op| op.join()) else { return };
    let radios: Vec<Radio> = list.into_iter().collect();
    for r in &radios {
        let _ = r.StateChanged(&TypedEventHandler::<Radio, windows::core::IInspectable>::new(|_, _| {
            tell(News::Changed);
            Ok(())
        }));
    }
    *RADIOS.lock().unwrap() = Some(Radios(radios));
}

/// Told by Windows when a radio comes or goes.
fn watch_radios() -> windows::core::Result<()> {
    use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationUpdate, DeviceWatcher};
    struct Kept(#[allow(dead_code)] DeviceWatcher);
    unsafe impl Send for Kept {}
    static WATCH: Mutex<Option<Kept>> = Mutex::new(None);
    let w = DeviceInformation::CreateWatcherAqsFilter(&Radio::GetDeviceSelector()?)?;
    w.Added(&TypedEventHandler::<DeviceWatcher, DeviceInformation>::new(|_, _| {
        tell(News::Radios);
        Ok(())
    }))?;
    w.Removed(&TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(|_, _| {
        tell(News::Radios);
        Ok(())
    }))?;
    w.Start()?;
    *WATCH.lock().unwrap() = Some(Kept(w));
    Ok(())
}

fn ssid_str(s: &DOT11_SSID) -> String {
    String::from_utf8_lossy(&s.ucSSID[..(s.uSSIDLength as usize).min(32)]).into_owned()
}

fn wstr(buf: &[u16]) -> String {
    String::from_utf16_lossy(&buf[..buf.iter().position(|&c| c == 0).unwrap_or(buf.len())])
}

/// First Wi-Fi interface GUID.
fn interface(h: HANDLE) -> Option<GUID> {
    unsafe {
        let mut list: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
        if WlanEnumInterfaces(h, None, &mut list) != 0 || list.is_null() {
            return None;
        }
        let n = (*list).dwNumberOfItems;
        let g = (n > 0).then(|| (*list).InterfaceInfo[0].InterfaceGuid);
        WlanFreeMemory(list as _);
        g
    }
}

unsafe extern "system" fn on_wlan(d: *mut L2_NOTIFICATION_DATA, _: *mut core::ffi::c_void) {
    // Runs on a WLAN service thread: just signal.
    let scanned = unsafe { d.as_ref() }.is_some_and(|d| d.NotificationSource == WLAN_NOTIFICATION_SOURCE_ACM && d.NotificationCode == wlan_notification_acm_scan_complete.0 as u32);
    tell(if scanned { News::Scanned } else { News::Changed });
}

unsafe extern "system" fn on_connectivity(_: *const core::ffi::c_void, _: NL_NETWORK_CONNECTIVITY_HINT) {
    tell(News::Changed);
}

pub fn start() {
    let (tx, rx) = std::sync::mpsc::channel();
    *NEWS.lock().unwrap() = Some(tx);
    std::thread::Builder::new()
        .name("uis-net".into())
        .spawn(|| unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
            // WLAN.
            let mut ver = 0u32;
            let mut h = HANDLE::default();
            if WlanOpenHandle(2, None, &mut ver, &mut h) == 0 {
                let _ = WlanRegisterNotification(h, WLAN_NOTIFICATION_SOURCE_ACM | WLAN_NOTIFICATION_SOURCE_MSM, true, Some(on_wlan), None, None, None);
                *WLAN.lock().unwrap() = Some(Wlan(h));
            }
            // Connectivity hints.
            let mut nh = HANDLE::default();
            let _ = NotifyNetworkConnectivityHintChange(Some(on_connectivity), None, 0, &mut nh);
            // Radios.
            let _ = Radio::RequestAccessAsync().and_then(|op| op.join());
            find_radios();
            if let Err(e) = watch_radios() {
                uis_restore::log::line("app", &format!("radios are not watched: {e}"));
            }
            tell(News::Changed);
            listen(rx);
        })
        .expect("net thread");
}

fn radio(kind: RadioKind) -> Option<Radio> {
    let g = RADIOS.lock().unwrap();
    g.as_ref()?.0.iter().find(|r| r.Kind().ok() == Some(kind)).cloned()
}

// Off the main thread: a Wi-Fi scan may hold the adapter for a while.
#[tauri::command(async)]
pub fn net_state() -> NetState {
    let mut s = NetState::default();
    // Radios.
    if let Some(r) = radio(RadioKind::WiFi) {
        s.wifi_on = r.State().ok().map(|st| st == RadioState::On);
    }
    if let Some(r) = radio(RadioKind::Bluetooth) {
        s.bluetooth_present = true;
        s.bluetooth_on = r.State().ok().map(|st| st == RadioState::On);
    }
    // Wi-Fi connection.
    if let Some(Wlan(h)) = WLAN.lock().unwrap().as_ref()
        && let Some(g) = interface(*h) {
            s.wifi_present = true;
            unsafe {
                let mut size = 0u32;
                let mut data: *mut core::ffi::c_void = std::ptr::null_mut();
                if WlanQueryInterface(*h, &g, wlan_intf_opcode_current_connection, None, &mut size, &mut data, None) == 0 && !data.is_null() {
                    let c = &*(data as *const WLAN_CONNECTION_ATTRIBUTES);
                    if c.isState == wlan_interface_state_connected {
                        s.wifi_connected = true;
                        s.ssid = Some(ssid_str(&c.wlanAssociationAttributes.dot11Ssid));
                        s.signal = c.wlanAssociationAttributes.wlanSignalQuality;
                    }
                    WlanFreeMemory(data);
                }
            }
        }
    // Internet.
    let mut hint = NL_NETWORK_CONNECTIVITY_HINT::default();
    s.connectivity = if unsafe { GetNetworkConnectivityHint(&mut hint) }.is_ok() {
        match hint.ConnectivityLevel {
            l if l == NetworkConnectivityLevelHintInternetAccess => "internet",
            l if l == NetworkConnectivityLevelHintConstrainedInternetAccess => "constrained",
            l if l == NetworkConnectivityLevelHintLocalAccess => "local",
            _ => "none",
        }
    } else {
        "none"
    }
    .into();
    s
}

/// Turn the Wi-Fi or Bluetooth radio on or off (the real switch).
#[tauri::command]
pub async fn radio_set(kind: String, on: bool) -> Result<(), String> {
    let k = match kind.as_str() {
        "wifi" => RadioKind::WiFi,
        "bluetooth" => RadioKind::Bluetooth,
        _ => return Err("unknown radio".into()),
    };
    if crate::system::actions::dry() {
        uis_restore::log::line("app", &format!("radio {kind} -> {on} (dry run: not done)"));
        return Ok(());
    }
    let r = radio(k).ok_or("this PC has no such radio")?;
    let status = r
        .SetStateAsync(if on { RadioState::On } else { RadioState::Off })
        .and_then(|op| op.join())
        .map_err(|e| e.to_string())?;
    if status != windows::Devices::Radios::RadioAccessStatus::Allowed {
        return Err("Windows did not allow changing the radio".into());
    }
    Ok(())
}

/// Visible Wi-Fi networks, strongest first, one entry per SSID. With
/// `scan` the adapter also looks again, and `wifi-scanned` says when it has.
#[tauri::command(async)]
pub fn wifi_networks(scan: bool) -> Vec<WifiNetwork> {
    let g = WLAN.lock().unwrap();
    let Some(Wlan(h)) = g.as_ref() else { return vec![] };
    let Some(iface) = interface(*h) else { return vec![] };
    let mut out: Vec<WifiNetwork> = Vec::new();
    unsafe {
        if scan {
            let _ = WlanScan(*h, &iface, None, None, None);
        }
        let mut list: *mut WLAN_AVAILABLE_NETWORK_LIST = std::ptr::null_mut();
        if WlanGetAvailableNetworkList(*h, &iface, 0, None, &mut list) != 0 || list.is_null() {
            return out;
        }
        let n = (*list).dwNumberOfItems as usize;
        let items = std::slice::from_raw_parts((*list).Network.as_ptr(), n);
        for it in items {
            let ssid = ssid_str(&it.dot11Ssid);
            if ssid.is_empty() {
                continue;
            }
            let net = WifiNetwork {
                ssid: ssid.clone(),
                signal: it.wlanSignalQuality,
                secure: it.bSecurityEnabled.as_bool(),
                connected: it.dwFlags & WLAN_AVAILABLE_NETWORK_CONNECTED != 0,
                saved: it.dwFlags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE != 0,
                profile: wstr(&it.strProfileName),
            };
            match out.iter_mut().find(|n| n.ssid == ssid) {
                Some(e) => {
                    e.connected |= net.connected;
                    if net.saved && !e.saved {
                        e.saved = true;
                        e.profile = net.profile.clone();
                    }
                    e.signal = e.signal.max(net.signal);
                }
                None => out.push(net),
            }
        }
        WlanFreeMemory(list as _);
    }
    out.sort_by(|a, b| b.connected.cmp(&a.connected).then(b.signal.cmp(&a.signal)));
    out
}

/// Join a network that has a saved profile. Networks without one (a password
/// is needed) open the Windows Wi-Fi list instead: we never handle passwords.
#[tauri::command(async)]
pub fn wifi_connect(ssid: String) -> Result<String, String> {
    let net = wifi_networks(false).into_iter().find(|n| n.ssid == ssid).ok_or("network not found")?;
    if !net.saved {
        crate::apps::shell_open("ms-availablenetworks:", None)?;
        return Ok("windows".into());
    }
    let g = WLAN.lock().unwrap();
    let Some(Wlan(h)) = g.as_ref() else { return Err("no Wi-Fi".into()) };
    let iface = interface(*h).ok_or("no Wi-Fi adapter")?;
    let profile = HSTRING::from(net.profile.as_str());
    let params = WLAN_CONNECTION_PARAMETERS {
        wlanConnectionMode: wlan_connection_mode_profile,
        strProfile: PCWSTR(profile.as_ptr()),
        dot11BssType: dot11_BSS_type_any,
        ..Default::default()
    };
    let r = unsafe { WlanConnect(*h, &iface, &params, None) };
    if r != 0 {
        return Err(format!("could not connect (error {r})"));
    }
    Ok("connecting".into())
}

#[tauri::command(async)]
pub fn wifi_disconnect() -> Result<(), String> {
    let g = WLAN.lock().unwrap();
    let Some(Wlan(h)) = g.as_ref() else { return Err("no Wi-Fi".into()) };
    let iface = interface(*h).ok_or("no Wi-Fi adapter")?;
    match unsafe { WlanDisconnect(*h, &iface, None) } {
        0 => Ok(()),
        e => Err(format!("could not disconnect (error {e})")),
    }
}
