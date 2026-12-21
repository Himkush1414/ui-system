//! Output volume via Core Audio. Push-based: an endpoint-volume callback fires
//! on any change (keyboard keys, other apps, our slider) and a device
//! notification client follows the default output device. No polling.

use serde::Serialize;
use std::sync::Mutex;
use tauri::Emitter;
use windows::core::{implement, PCWSTR};
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Media::Audio::Endpoints::{IAudioEndpointVolume, IAudioEndpointVolumeCallback, IAudioEndpointVolumeCallback_Impl};
use windows::Win32::Media::Audio::{
    eConsole, eMultimedia, eRender, EDataFlow, ERole, IMMDeviceEnumerator, IMMNotificationClient, IMMNotificationClient_Impl, MMDeviceEnumerator,
    AUDIO_VOLUME_NOTIFICATION_DATA, DEVICE_STATE,
};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ};

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct AudioState {
    pub available: bool,
    /// 0.0 ..= 1.0
    pub level: f32,
    pub muted: bool,
    pub device: String,
}

struct Bound {
    vol: IAudioEndpointVolume,
    cb: IAudioEndpointVolumeCallback,
    device: String,
}
// COM objects created in the MTA may be used from any MTA thread.
unsafe impl Send for Bound {}

static BOUND: Mutex<Option<Bound>> = Mutex::new(None);
static ENUMERATOR: Mutex<Option<SendEnum>> = Mutex::new(None);
struct SendEnum(IMMDeviceEnumerator, #[allow(dead_code)] IMMNotificationClient);
unsafe impl Send for SendEnum {}

fn mta() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

#[implement(IAudioEndpointVolumeCallback)]
struct VolumeCb;

impl IAudioEndpointVolumeCallback_Impl for VolumeCb_Impl {
    fn OnNotify(&self, data: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> windows::core::Result<()> {
        if let Some(d) = unsafe { data.as_ref() } {
            let device = BOUND.lock().ok().and_then(|b| b.as_ref().map(|b| b.device.clone())).unwrap_or_default();
            emit(AudioState { available: true, level: d.fMasterVolume, muted: d.bMuted.as_bool(), device });
        }
        Ok(())
    }
}

#[implement(IMMNotificationClient)]
struct DeviceCb;

impl IMMNotificationClient_Impl for DeviceCb_Impl {
    fn OnDeviceStateChanged(&self, _: &PCWSTR, _: DEVICE_STATE) -> windows::core::Result<()> {
        Ok(())
    }
    fn OnDeviceAdded(&self, _: &PCWSTR) -> windows::core::Result<()> {
        Ok(())
    }
    fn OnDeviceRemoved(&self, _: &PCWSTR) -> windows::core::Result<()> {
        Ok(())
    }
    fn OnDefaultDeviceChanged(&self, flow: EDataFlow, role: ERole, _: &PCWSTR) -> windows::core::Result<()> {
        if flow == eRender && (role == eConsole || role == eMultimedia) {
            // Never re-enter COM from inside a notification: hop threads.
            std::thread::spawn(|| {
                mta();
                rebind();
                emit(audio_state());
            });
        }
        Ok(())
    }
    fn OnPropertyValueChanged(&self, _: &PCWSTR, _: &PROPERTYKEY) -> windows::core::Result<()> {
        Ok(())
    }
}

fn emit(s: AudioState) {
    if let Some(app) = crate::hub::app() {
        let _ = app.emit("audio-changed", s);
    }
}

fn friendly_name(dev: &windows::Win32::Media::Audio::IMMDevice) -> String {
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
    use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
    unsafe {
        dev.OpenPropertyStore(STGM_READ)
            .and_then(|store| store.GetValue(&PKEY_Device_FriendlyName))
            .and_then(|v| PropVariantToStringAlloc(&v))
            .map(|p| {
                let s = p.to_string().unwrap_or_default();
                windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as _));
                s
            })
            .unwrap_or_default()
    }
}

/// (Re)attach to the current default output device.
fn rebind() {
    let mut guard = BOUND.lock().unwrap();
    if let Some(old) = guard.take() {
        unsafe {
            let _ = old.vol.UnregisterControlChangeNotify(&old.cb);
        }
    }
    let en = ENUMERATOR.lock().unwrap();
    let Some(SendEnum(enumerator, _)) = en.as_ref() else { return };
    unsafe {
        let Ok(dev) = enumerator.GetDefaultAudioEndpoint(eRender, eConsole) else { return };
        let Ok(vol) = dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) else { return };
        let cb: IAudioEndpointVolumeCallback = VolumeCb.into();
        if vol.RegisterControlChangeNotify(&cb).is_err() {
            return;
        }
        *guard = Some(Bound { vol, cb, device: friendly_name(&dev) });
    }
}

pub fn start() {
    std::thread::Builder::new()
        .name("uis-audio".into())
        .spawn(|| {
            mta();
            let enumerator: IMMDeviceEnumerator = match unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) } {
                Ok(e) => e,
                Err(e) => return uis_restore::log::line("app", &format!("audio unavailable: {e}")),
            };
            let client: IMMNotificationClient = DeviceCb.into();
            unsafe {
                let _ = enumerator.RegisterEndpointNotificationCallback(&client);
            }
            *ENUMERATOR.lock().unwrap() = Some(SendEnum(enumerator, client));
            rebind();
        })
        .expect("audio thread");
}

#[tauri::command]
pub fn audio_state() -> AudioState {
    mta();
    let g = BOUND.lock().unwrap();
    let Some(b) = g.as_ref() else { return AudioState::default() };
    unsafe {
        AudioState {
            available: true,
            level: b.vol.GetMasterVolumeLevelScalar().unwrap_or(0.0),
            muted: b.vol.GetMute().map(|m| m.as_bool()).unwrap_or(false),
            device: b.device.clone(),
        }
    }
}

/// Set the level (0..1) and/or mute. Unmutes when the level is raised from 0,
/// like the hardware keys do.
#[tauri::command]
pub fn audio_set(level: Option<f32>, muted: Option<bool>) -> Result<(), String> {
    mta();
    let g = BOUND.lock().unwrap();
    let b = g.as_ref().ok_or("no output device")?;
    unsafe {
        if let Some(l) = level {
            b.vol.SetMasterVolumeLevelScalar(l.clamp(0.0, 1.0), std::ptr::null()).map_err(|e| e.to_string())?;
            if l > 0.0 && muted.is_none() && b.vol.GetMute().map(|m| m.as_bool()).unwrap_or(false) {
                let _ = b.vol.SetMute(false, std::ptr::null());
            }
        }
        if let Some(m) = muted {
            b.vol.SetMute(m, std::ptr::null()).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// The loudness right now of what the speakers play, 0-1, for the notch's
/// moving background. Asked for only while that background shows and something
/// plays. A number: no sound is ever read.
#[tauri::command]
pub fn audio_peak() -> f32 {
    use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
    struct Meter(IAudioMeterInformation);
    unsafe impl Send for Meter {}
    static METER: Mutex<Option<Meter>> = Mutex::new(None);
    mta();
    let mut m = METER.lock().unwrap_or_else(|e| e.into_inner());
    for _ in 0..2 {
        if m.is_none() {
            *m = unsafe {
                CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .and_then(|e| e.GetDefaultAudioEndpoint(eRender, eConsole))
                    .and_then(|d| d.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None))
                    .ok()
                    .map(Meter)
            };
        }
        match m.as_ref().map(|x| unsafe { x.0.GetPeakValue() }) {
            Some(Ok(v)) => return v.clamp(0.0, 1.0),
            Some(Err(_)) => *m = None, // The device went away: ask for the new one.
            None => break,
        }
    }
    0.0
}
