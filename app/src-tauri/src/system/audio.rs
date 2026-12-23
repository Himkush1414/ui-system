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

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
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

/// The output device in use. Held only to look or to put another one in:
/// never while Windows is called, which may wait for a callback of ours.
static BOUND: Mutex<Option<Bound>> = Mutex::new(None);

/// A device we listen to, until `close`.
trait Device {
    /// May wait until a callback that is running has ended.
    fn close(&self);
}

impl Device for Bound {
    fn close(&self) {
        unsafe {
            let _ = self.vol.UnregisterControlChangeNotify(&self.cb);
        }
    }
}

/// Let go of the old device and listen to the one `open` gives. Windows tells
/// of one change several times, on several threads: `turn` lets one at a time
/// through, or a device would stay listened to for good.
fn swap<D: Device>(slot: &Mutex<Option<D>>, turn: &Mutex<()>, open: impl FnOnce() -> Option<D>) {
    let _turn = turn.lock().unwrap_or_else(|e| e.into_inner());
    let old = slot.lock().unwrap_or_else(|e| e.into_inner()).take();
    if let Some(old) = old {
        old.close();
    }
    let new = open();
    *slot.lock().unwrap_or_else(|e| e.into_inner()) = new;
}

/// The device's volume and its name, for use without the lock.
fn current() -> Option<(IAudioEndpointVolume, String)> {
    BOUND.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|b| (b.vol.clone(), b.device.clone()))
}
static ENUMERATOR: Mutex<Option<SendEnum>> = Mutex::new(None);
struct SendEnum(IMMDeviceEnumerator, #[allow(dead_code)] IMMNotificationClient);
unsafe impl Send for SendEnum {}

fn mta() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

/// It knows its device itself: it must never wait for `BOUND`, which `rebind`
/// holds while it unregisters this very callback (that would be a deadlock).
#[implement(IAudioEndpointVolumeCallback)]
struct VolumeCb {
    device: String,
}

impl IAudioEndpointVolumeCallback_Impl for VolumeCb_Impl {
    fn OnNotify(&self, data: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> windows::core::Result<()> {
        if let Some(d) = unsafe { data.as_ref() } {
            emit(AudioState { available: true, level: d.fMasterVolume, muted: d.bMuted.as_bool(), device: self.device.clone() });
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

/// Tell the views, once per change: a slider's burst holds many equal ones.
fn emit(s: AudioState) {
    static LAST: Mutex<Option<AudioState>> = Mutex::new(None);
    {
        let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
        if last.as_ref() == Some(&s) {
            return;
        }
        *last = Some(s.clone());
    }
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
    static TURN: Mutex<()> = Mutex::new(());
    let enumerator = ENUMERATOR.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|e| e.0.clone());
    let Some(enumerator) = enumerator else { return };
    swap(&BOUND, &TURN, || unsafe {
        let dev = enumerator.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
        let vol = dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None).ok()?;
        let device = friendly_name(&dev);
        let cb: IAudioEndpointVolumeCallback = VolumeCb { device: device.clone() }.into();
        vol.RegisterControlChangeNotify(&cb).ok()?;
        Some(Bound { vol, cb, device })
    });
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

// Off the main thread: Windows' audio service may take its time.
#[tauri::command(async)]
pub fn audio_state() -> AudioState {
    mta();
    let Some((vol, device)) = current() else { return AudioState::default() };
    unsafe {
        AudioState {
            available: true,
            level: vol.GetMasterVolumeLevelScalar().unwrap_or(0.0),
            muted: vol.GetMute().map(|m| m.as_bool()).unwrap_or(false),
            device,
        }
    }
}

/// One wish: a level (0..1), a mute, or both.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Wish {
    level: Option<f32>,
    muted: Option<bool>,
}

impl Wish {
    /// What it does to the mute: a level above nothing also turns the sound on.
    fn mute(self) -> Option<bool> {
        self.muted.or(self.level.is_some_and(|l| l > 0.0).then_some(false))
    }
    /// The two in one step, with the same end as one after the other.
    fn then(self, next: Wish) -> Wish {
        Wish { level: next.level.or(self.level), muted: next.mute().or(self.mute()) }
    }
}

/// Set the level and/or mute. Unmutes when a level is set, like the hardware
/// keys do. Only hands the wish over: see `set_in_order`.
#[tauri::command]
pub fn audio_set(level: Option<f32>, muted: Option<bool>) {
    static TO: Mutex<Option<std::sync::mpsc::Sender<Wish>>> = Mutex::new(None);
    let mut to = TO.lock().unwrap_or_else(|e| e.into_inner());
    let _ = to.get_or_insert_with(volume_thread).send(Wish { level, muted });
}

fn volume_thread() -> std::sync::mpsc::Sender<Wish> {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::Builder::new().name("uis-volume".into()).spawn(move || set_in_order(rx)).expect("volume thread");
    tx
}

/// One thread sets the volume, in order: a slider sends many values, and only
/// the newest of those waiting counts.
fn set_in_order(rx: std::sync::mpsc::Receiver<Wish>) {
    while let Ok(first) = rx.recv() {
        if let Err(e) = apply(rx.try_iter().fold(first, Wish::then)) {
            uis_restore::log::line("app", &format!("volume not set: {e}"));
        }
    }
}

fn apply(Wish { level, muted }: Wish) -> Result<(), String> {
    mta();
    let (vol, _) = current().ok_or("no output device")?;
    unsafe {
        if let Some(l) = level {
            vol.SetMasterVolumeLevelScalar(l.clamp(0.0, 1.0), std::ptr::null()).map_err(|e| e.to_string())?;
            if l > 0.0 && muted.is_none() && vol.GetMute().map(|m| m.as_bool()).unwrap_or(false) {
                let _ = vol.SetMute(false, std::ptr::null());
            }
        }
        if let Some(m) = muted {
            vol.SetMute(m, std::ptr::null()).map_err(|e| e.to_string())?;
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

#[cfg(test)]
mod tests {
    use super::*;

    /// What the device ends at after a list of wishes, done one by one.
    fn one_by_one(all: &[Wish]) -> (f32, bool) {
        all.iter().fold((0.5, true), |(l, m), w| {
            let l = w.level.unwrap_or(l);
            (l, w.muted.unwrap_or(if w.level.is_some_and(|l| l > 0.0) { false } else { m }))
        })
    }

    #[test]
    fn many_wishes_in_one_step_end_the_same() {
        let kinds = [
            Wish { level: Some(0.3), muted: None },
            Wish { level: Some(0.0), muted: None },
            Wish { level: None, muted: Some(true) },
            Wish { level: None, muted: Some(false) },
            Wish { level: Some(0.7), muted: Some(false) },
        ];
        for a in kinds {
            for b in kinds {
                for c in kinds {
                    let all = [a, b, c];
                    let one = a.then(b).then(c);
                    assert_eq!(one_by_one(&[one]), one_by_one(&all), "{all:?} -> {one:?}");
                }
            }
        }
    }

    // ---- a made-up device that behaves as Windows does: closing it waits for
    // a callback that is running, and that callback asks for the device's state.
    use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
    use std::sync::{Arc, mpsc::channel};
    use std::time::Duration;

    struct Fake {
        name: u32,
        running: Arc<Mutex<()>>,
        closed: Arc<AtomicU32>,
    }
    impl Device for Fake {
        fn close(&self) {
            drop(self.running.lock().unwrap());
            self.closed.fetch_add(1, SeqCst);
        }
    }
    type Slot = Arc<Mutex<Option<Fake>>>;
    fn fake(name: u32, closed: &Arc<AtomicU32>) -> Fake {
        Fake { name, running: Arc::default(), closed: closed.clone() }
    }

    /// A device change in the middle of a volume callback. True: it ended.
    fn change_during_a_callback(wait: Duration, change: fn(&Slot, Fake)) -> bool {
        let closed = Arc::default();
        let slot: Slot = Arc::new(Mutex::new(Some(fake(1, &closed))));
        let running = slot.lock().unwrap().as_ref().unwrap().running.clone();
        let (inside, is_inside) = channel();
        let (begins, has_begun) = channel();
        let (done, is_done) = channel();
        let (s, d) = (slot.clone(), done.clone());
        std::thread::spawn(move || {
            let _running = running.lock().unwrap();
            inside.send(()).unwrap();
            // The change begins now, however busy the PC is.
            has_begun.recv().unwrap();
            std::thread::sleep(Duration::from_millis(150));
            let _ = s.lock().unwrap().as_ref().map(|f| f.name);
            let _ = d.send(());
        });
        is_inside.recv().unwrap();
        std::thread::spawn(move || {
            begins.send(()).unwrap();
            change(&slot, fake(2, &closed));
            let _ = done.send(());
        });
        (0..2).all(|_| is_done.recv_timeout(wait).is_ok())
    }

    #[test]
    fn changing_the_device_during_a_volume_callback_does_not_freeze() {
        assert!(change_during_a_callback(Duration::from_secs(10), |slot, new| swap(slot, &Mutex::new(()), || Some(new))));
        // The way it was: closed while the lock was held. The fake shows it.
        assert!(!change_during_a_callback(Duration::from_millis(900), |slot, new| {
            let mut held = slot.lock().unwrap();
            if let Some(old) = held.take() {
                old.close();
            }
            *held = Some(new);
        }), "the made-up device no longer shows the old freeze");
    }

    #[test]
    fn many_changes_at_once_leave_one_device_and_close_the_others() {
        let (slot, turn, closed, opened) = (Slot::default(), Arc::new(Mutex::new(())), Arc::<AtomicU32>::default(), Arc::<AtomicU32>::default());
        let all: Vec<_> = (0..8)
            .map(|_| {
                let (slot, turn, closed, opened) = (slot.clone(), turn.clone(), closed.clone(), opened.clone());
                std::thread::spawn(move || {
                    for _ in 0..50 {
                        swap(&slot, &turn, || Some(fake(opened.fetch_add(1, SeqCst) + 1, &closed)));
                    }
                })
            })
            .collect();
        all.into_iter().for_each(|t| t.join().unwrap());
        assert_eq!((opened.load(SeqCst), closed.load(SeqCst)), (400, 399), "every one but the last was let go");
        assert_eq!(slot.lock().unwrap().as_ref().unwrap().name, 400, "the newest one stays");
        // The last device is unplugged: none is left, and nothing breaks.
        swap(&slot, &turn, || None);
        assert!(slot.lock().unwrap().is_none() && closed.load(SeqCst) == 400);
    }

    /// The callback must not wait for the lock `rebind` holds (22 Dec 2026).
    #[test]
    fn the_callback_takes_no_device_lock() {
        let code = include_str!("audio.rs").split("#[cfg(test)]").next().unwrap();
        let cb = code.split("impl IAudioEndpointVolumeCallback_Impl").nth(1).unwrap().split("#[implement").next().unwrap();
        assert!(!cb.contains("BOUND"));
    }
}
