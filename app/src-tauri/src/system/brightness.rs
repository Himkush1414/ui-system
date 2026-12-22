//! Display brightness: a monitor's own control over its cable (DDC/CI), or a
//! laptop panel's through Windows (WMI). Neither tells when it changes and a
//! monitor takes a quarter of a second to answer, so one thread of its own
//! does all of it, asleep while nobody asks.
//!
//! **Read only unless the person moves our slider.** `Keeper::set` is the only
//! way to a write and `brightness_set` its only caller: opening, looking,
//! reconnecting and an answer that differs never lead to one, and a value that
//! could not be set is dropped, not tried again. The first movement goes out at
//! once; while the slider moves on, only the newest value does, as soon as the
//! display can take one (`Panel::rest`), then the last, read back once: some
//! monitors keep the value in memory that wears out. How long a monitor takes to
//! obey over its cable (often 50 to 200 ms) is its own; no app can shorten it.

use serde::Serialize;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::Emitter;

/// The least time from one write to the next, and from its end.
const EVERY: Duration = Duration::from_millis(100);
const REST: Duration = Duration::from_millis(50);
/// A monitor answers with its old value right after a write.
const SETTLE: Duration = Duration::from_millis(600);
/// How long an unused display stays open.
const IDLE: Duration = Duration::from_secs(8);
/// Never darker than this: a black screen cannot be found back from.
pub const LEAST: u32 = 10;

#[derive(Clone, Copy, Debug, PartialEq)]
struct Range {
    lo: u32,
    now: u32,
    hi: u32,
}

impl Range {
    fn percent(self) -> u32 {
        let span = (self.hi - self.lo).max(1);
        ((self.now.clamp(self.lo, self.hi) - self.lo) * 100 + span / 2) / span
    }
    fn raw(self, percent: u32) -> u32 {
        self.lo + ((self.hi - self.lo) * percent + 50) / 100
    }
}

/// One display's brightness control.
trait Panel {
    fn read(&mut self) -> Option<Range>;
    fn write(&mut self, raw: u32) -> bool;
    /// From one write to the next, at least.
    fn every(&self) -> Duration {
        EVERY
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Brightness {
    /// Which display this is about (its handle, as text).
    pub display: String,
    /// None: this display does not let apps read or change it.
    pub percent: Option<u32>,
    /// It took the value but did not keep it (an HDR mode, its own settings).
    pub refused: bool,
}

struct Keeper<F> {
    open: F,
    display: isize,
    panel: Option<(Box<dyn Panel>, Range)>,
    want: Option<u32>,
    /// The next write not before this.
    free: Option<Instant>,
    /// Read back at this time what was asked for.
    check: Option<(u32, Instant)>,
    used: Instant,
}

impl<F: FnMut(isize) -> Option<Box<dyn Panel>>> Keeper<F> {
    fn new(open: F, now: Instant) -> Self {
        Keeper { open, display: 0, panel: None, want: None, free: None, check: None, used: now }
    }

    fn state(&self, percent: Option<u32>, refused: bool) -> Brightness {
        Brightness { display: self.display.to_string(), percent, refused }
    }

    /// Turn to this display. What was still waiting for another one is dropped.
    fn turn(&mut self, display: isize, now: Instant) {
        self.used = now;
        if self.display != display {
            self.display = display;
            self.panel = None;
            self.want = None;
            self.check = None;
        }
    }

    /// Fresh from the display. A handle that went stale (sleep, a cable) is
    /// opened again once.
    fn read(&mut self) -> Option<Range> {
        for _ in 0..2 {
            if self.panel.is_none() {
                let mut p = (self.open)(self.display)?;
                let r = p.read().filter(|r| r.hi > r.lo)?;
                self.panel = Some((p, r));
                return Some(r);
            }
            let (p, r) = self.panel.as_mut()?;
            if let Some(new) = p.read().filter(|r| r.hi > r.lo) {
                *r = new;
                return Some(new);
            }
            self.panel = None;
        }
        None
    }

    /// What it is now. While our slider moves, what was asked for.
    fn look(&mut self, display: isize, now: Instant) -> Brightness {
        self.turn(display, now);
        let percent = self.want.or(self.check.map(|c| c.0)).or_else(|| self.read().map(Range::percent));
        self.state(percent, false)
    }

    /// The person moved the slider.
    fn set(&mut self, display: isize, percent: u32, now: Instant) {
        self.turn(display, now);
        self.want = Some(percent.clamp(LEAST, 100));
    }

    /// How long until `step` has something to do. None: nothing is waiting.
    fn wait(&self, now: Instant) -> Option<Duration> {
        let at = if self.want.is_some() {
            self.free.unwrap_or(now)
        } else if let Some((_, at)) = self.check {
            at
        } else if self.panel.is_some() {
            self.used + IDLE
        } else {
            return None;
        };
        Some(at.saturating_duration_since(now))
    }

    fn step(&mut self, now: Instant) -> Option<Brightness> {
        if self.wait(now)? > Duration::ZERO {
            return None;
        }
        if let Some(percent) = self.want.take() {
            if self.panel.is_none() && self.read().is_none() {
                return Some(self.state(None, false));
            }
            let (panel, range) = self.panel.as_mut()?;
            let raw = range.raw(percent);
            // The same step again (a slow drag) is no new value. A value set
            // elsewhere since is not known here, so only right after our own.
            if self.check.is_none() || range.now != raw {
                let begun = Instant::now();
                let taken = panel.write(raw);
                let took = begun.elapsed();
                self.free = Some(now + panel.every().max(took + REST));
                if !taken {
                    self.panel = None;
                    self.check = None;
                    let is = self.read().map(Range::percent);
                    return Some(self.state(is, is.is_some()));
                }
                range.now = raw;
            }
            self.check = Some((percent, now + SETTLE));
            return None;
        }
        if let Some((asked, _)) = self.check.take() {
            let is = self.read().map(Range::percent);
            return Some(self.state(is, is.is_some_and(|p| p.abs_diff(asked) > 3)));
        }
        self.panel = None;
        None
    }
}

// ------------------------------------------------------------- the real ones

mod real {
    use super::{Panel, Range};
    use windows::Win32::Devices::Display::*;
    use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::System::Com::*;
    use windows::Win32::System::Ole::*;
    use windows::Win32::System::Variant::*;
    use windows::Win32::System::Wmi::*;
    use windows::core::{BSTR, PCWSTR, w};

    pub fn open(display: isize) -> Option<Box<dyn Panel>> {
        let monitor = HMONITOR(display as *mut _);
        if let Some(mut d) = Cable::open(monitor)
            && d.read().is_some()
        {
            return Some(Box::new(d));
        }
        Laptop::open(&device(monitor)?).map(|p| Box::new(p) as Box<dyn Panel>)
    }

    struct Cable(PHYSICAL_MONITOR);
    impl Cable {
        fn open(m: HMONITOR) -> Option<Cable> {
            unsafe {
                let mut n = 0u32;
                GetNumberOfPhysicalMonitorsFromHMONITOR(m, &mut n).ok()?;
                let mut all = vec![PHYSICAL_MONITOR::default(); n as usize];
                GetPhysicalMonitorsFromHMONITOR(m, &mut all).ok()?;
                let mut all = all.into_iter();
                let first = all.next()?;
                let rest: Vec<_> = all.collect();
                if !rest.is_empty() {
                    let _ = DestroyPhysicalMonitors(&rest);
                }
                Some(Cable(first))
            }
        }
    }
    impl Panel for Cable {
        fn read(&mut self) -> Option<Range> {
            let (mut lo, mut now, mut hi) = (0u32, 0u32, 0u32);
            let ok = unsafe { GetMonitorBrightness(self.0.hPhysicalMonitor, &mut lo, &mut now, &mut hi) } != 0;
            ok.then_some(Range { lo, now, hi })
        }
        fn write(&mut self, raw: u32) -> bool {
            unsafe { SetMonitorBrightness(self.0.hPhysicalMonitor, raw) != 0 }
        }
    }
    impl Drop for Cable {
        fn drop(&mut self) {
            let _ = unsafe { DestroyPhysicalMonitors(&[self.0]) };
        }
    }

    /// `DISPLAY\MAKER\INSTANCE` of the monitor, as WMI names it.
    fn device(m: HMONITOR) -> Option<String> {
        unsafe {
            let mut info = MONITORINFOEXW::default();
            info.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
            GetMonitorInfoW(m, &mut info.monitorInfo).ok().ok()?;
            let mut dev = DISPLAY_DEVICEW { cb: size_of::<DISPLAY_DEVICEW>() as u32, ..Default::default() };
            // 1 = EDD_GET_DEVICE_INTERFACE_NAME
            EnumDisplayDevicesW(PCWSTR(info.szDevice.as_ptr()), 0, &mut dev, 1).ok().ok()?;
            let end = dev.DeviceID.iter().position(|&c| c == 0)?;
            super::instance(&String::from_utf16_lossy(&dev.DeviceID[..end]))
        }
    }

    struct Laptop {
        wmi: IWbemServices,
        name: String,
        levels: Vec<u8>,
    }
    impl Laptop {
        fn open(device: &str) -> Option<Laptop> {
            unsafe {
                let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
                if hr.is_err() && hr != RPC_E_CHANGED_MODE {
                    return None;
                }
                let finder: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER).ok()?;
                let none = BSTR::new();
                let wmi = finder.ConnectServer(&BSTR::from("ROOT\\WMI"), &none, &none, &none, 0, &none, None).ok()?;
                // 10 = this Windows account, 0 = no other name.
                CoSetProxyBlanket(&wmi, 10, 0, None, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE, None, EOAC_NONE).ok()?;
                let mut p = Laptop { wmi, name: String::new(), levels: vec![] };
                let (name, levels, _) = p.ask(|n| n.to_uppercase().starts_with(&device.to_uppercase()))?;
                p.name = name;
                p.levels = levels;
                Some(p)
            }
        }
        /// Name, steps and brightness of the first panel that fits.
        fn ask(&self, fits: impl Fn(&str) -> bool) -> Option<(String, Vec<u8>, u8)> {
            unsafe {
                let rows = self
                    .wmi
                    .ExecQuery(&BSTR::from("WQL"), &BSTR::from("SELECT * FROM WmiMonitorBrightness WHERE Active = TRUE"), WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY, None)
                    .ok()?;
                loop {
                    let mut row = [None; 1];
                    let mut n = 0;
                    let _ = rows.Next(2000, &mut row, &mut n);
                    let row = row[0].take()?;
                    let get = |name: PCWSTR| {
                        let mut v = VARIANT::default();
                        row.Get(name, 0, &mut v, None, None).ok().map(|()| v)
                    };
                    let name = get(w!("InstanceName")).and_then(|v| BSTR::try_from(&v).ok()).map(|b| String::from_utf16_lossy(&b)).unwrap_or_default();
                    if !fits(&name) {
                        continue;
                    }
                    let now = get(w!("CurrentBrightness")).map(|v| v.Anonymous.Anonymous.Anonymous.bVal)?;
                    let mut levels = vec![];
                    if let Some(v) = get(w!("Level")).filter(|v| v.Anonymous.Anonymous.vt == VARENUM(VT_ARRAY.0 | VT_UI1.0)) {
                        let a = v.Anonymous.Anonymous.Anonymous.parray;
                        let mut data = std::ptr::null_mut();
                        if !a.is_null() && SafeArrayAccessData(a, &mut data).is_ok() {
                            levels = std::slice::from_raw_parts(data as *const u8, (*a).rgsabound[0].cElements as usize).to_vec();
                            let _ = SafeArrayUnaccessData(a);
                        }
                    }
                    return Some((name, levels, now));
                }
            }
        }
        fn put(&self, percent: u8) -> windows::core::Result<()> {
            unsafe {
                let (class, method) = (BSTR::from("WmiMonitorBrightnessMethods"), BSTR::from("WmiSetBrightness"));
                let (mut object, mut shape) = (None, None);
                self.wmi.GetObject(&class, WBEM_GENERIC_FLAG_TYPE(0), None, Some(&mut object), None)?;
                object.ok_or_else(windows::core::Error::empty)?.GetMethod(&method, 0, &mut shape, std::ptr::null_mut())?;
                let args = shape.ok_or_else(windows::core::Error::empty)?.SpawnInstance(0)?;
                args.Put(w!("Timeout"), 0, &VARIANT::from(1i32), 0)?;
                args.Put(w!("Brightness"), 0, &VARIANT::from(percent), 0)?;
                let path = format!("WmiMonitorBrightnessMethods.InstanceName=\"{}\"", self.name.replace('\\', "\\\\"));
                self.wmi.ExecMethod(&BSTR::from(path), &method, WBEM_GENERIC_FLAG_TYPE(0), None, &args, None, None)
            }
        }
    }
    impl Panel for Laptop {
        fn read(&mut self) -> Option<Range> {
            let (_, _, now) = self.ask(|n| n == self.name)?;
            Some(Range { lo: 0, now: now as u32, hi: 100 })
        }
        fn write(&mut self, raw: u32) -> bool {
            self.put(super::nearest(&self.levels, raw.min(100) as u8)).is_ok()
        }
        /// No cable and no memory that wears out: as smooth as it looks.
        fn every(&self) -> std::time::Duration {
            std::time::Duration::from_millis(50)
        }
    }
}

/// `\\?\DISPLAY#ABC1234#5&1&0&UID1#{…}` is `DISPLAY\ABC1234\5&1&0&UID1` to WMI.
fn instance(path: &str) -> Option<String> {
    let mut parts = path.strip_prefix(r"\\?\")?.split('#');
    Some(format!("{}\\{}\\{}", parts.next()?, parts.next()?, parts.next()?))
}

/// The panel's own step closest to `v`.
fn nearest(levels: &[u8], v: u8) -> u8 {
    levels.iter().copied().min_by_key(|l| l.abs_diff(v)).unwrap_or(v)
}

// ---------------------------------------------------------------- the thread

enum Ask {
    Look(isize, Sender<Brightness>),
    Set(isize, u32),
}

/// Everything that has come in, in one go: a write may have taken long, and
/// of the values that came meanwhile only the newest counts.
fn take<F: FnMut(isize) -> Option<Box<dyn Panel>>>(keeper: &mut Keeper<F>, first: Option<Ask>, rx: &Receiver<Ask>) {
    for ask in first.into_iter().chain(rx.try_iter()) {
        match ask {
            Ask::Look(display, answer) => {
                let _ = answer.send(keeper.look(display, Instant::now()));
            }
            Ask::Set(display, percent) => keeper.set(display, percent, Instant::now()),
        }
    }
}

fn work(rx: Receiver<Ask>) {
    let mut keeper = Keeper::new(real::open, Instant::now());
    loop {
        let ask = match keeper.wait(Instant::now()) {
            Some(d) => rx.recv_timeout(d),
            None => rx.recv().map_err(|_| RecvTimeoutError::Disconnected),
        };
        match ask {
            Ok(first) => take(&mut keeper, Some(first), &rx),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        if let (Some(state), Some(app)) = (keeper.step(Instant::now()), crate::hub::app()) {
            let _ = app.emit("brightness-changed", state);
        }
    }
}

fn thread() -> Sender<Ask> {
    static TO: OnceLock<Mutex<Sender<Ask>>> = OnceLock::new();
    let to = TO.get_or_init(|| {
        let (tx, rx) = channel();
        std::thread::Builder::new().name("uis-brightness".into()).spawn(move || work(rx)).expect("brightness thread");
        Mutex::new(tx)
    });
    to.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// The display a window is on: its slider is about that one only.
fn display_of(window: &tauri::WebviewWindow) -> isize {
    use windows::Win32::Graphics::Gdi::{MONITOR_DEFAULTTONEAREST, MonitorFromWindow};
    window.hwnd().map_or(0, |h| unsafe { MonitorFromWindow(windows::Win32::Foundation::HWND(h.0 as _), MONITOR_DEFAULTTONEAREST) }.0 as isize)
}

/// Read only.
#[tauri::command]
pub async fn brightness_get(window: tauri::WebviewWindow) -> Option<Brightness> {
    let display = display_of(&window);
    tauri::async_runtime::spawn_blocking(move || {
        let (tx, rx) = channel();
        thread().send(Ask::Look(display, tx)).ok()?;
        rx.recv().ok()
    })
    .await
    .ok()
    .flatten()
}

/// The person moved the slider. What came of it arrives as `brightness-changed`.
#[tauri::command]
pub fn brightness_set(window: tauri::WebviewWindow, percent: u32) {
    if crate::system::actions::dry() {
        return uis_restore::log::line("app", &format!("brightness -> {percent} (dry run: not done)"));
    }
    let _ = thread().send(Ask::Set(display_of(&window), percent));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    /// A display that remembers every value ever written to it.
    #[derive(Default)]
    struct Fake {
        now: u32,
        hi: u32,
        writes: Vec<u32>,
        reads: u32,
        gone: bool,
        stubborn: bool,
        refuses: bool,
    }
    struct Shared(Rc<RefCell<Fake>>);
    impl Panel for Shared {
        fn read(&mut self) -> Option<Range> {
            let mut f = self.0.borrow_mut();
            f.reads += 1;
            (!f.gone).then_some(Range { lo: 0, now: f.now, hi: f.hi })
        }
        fn write(&mut self, raw: u32) -> bool {
            let mut f = self.0.borrow_mut();
            if f.gone || f.refuses {
                return false;
            }
            f.writes.push(raw);
            if !f.stubborn {
                f.now = raw;
            }
            true
        }
    }
    type Open = Box<dyn FnMut(isize) -> Option<Box<dyn Panel>>>;
    fn desk(now: u32) -> (Rc<RefCell<Fake>>, Keeper<Open>, Instant) {
        let f = Rc::new(RefCell::new(Fake { now, hi: 100, ..Default::default() }));
        let g = f.clone();
        let t = Instant::now();
        (f, Keeper::new(Box::new(move |_| Some(Box::new(Shared(g.clone())) as Box<dyn Panel>)), t), t)
    }
    fn ms(n: u64) -> Duration {
        Duration::from_millis(n)
    }
    /// Lets the thread's loop run until `until`, as `work` does.
    fn run(k: &mut Keeper<Open>, mut now: Instant, until: Instant) -> Vec<Brightness> {
        let mut out = vec![];
        while let Some(d) = k.wait(now) {
            if now + d > until {
                break;
            }
            now += d;
            out.extend(k.step(now));
        }
        out
    }

    #[test]
    fn it_never_writes_without_the_person_moving_the_slider() {
        let (f, mut k, t) = desk(85);
        // A day of everything else: panels opening and looking, brightness
        // changed on the monitor, the cable out and in, sleep, two displays.
        for i in 0..2000u64 {
            let now = t + ms(i * 2500);
            match i % 9 {
                3 => f.borrow_mut().now = (i % 101) as u32,
                5 => f.borrow_mut().gone = true,
                6 => f.borrow_mut().gone = false,
                _ => {}
            }
            k.look((i % 7 == 0) as isize, now);
            run(&mut k, now, now + ms(2400));
        }
        assert!(f.borrow().reads > 1000);
        assert_eq!(f.borrow().writes, [0u32; 0], "a write nobody asked for");
    }

    #[test]
    fn dragging_sends_few_values_and_always_the_last() {
        let (f, mut k, t) = desk(85);
        k.look(1, t);
        // 3 s of movement at 120 Hz.
        for i in 0..360u64 {
            let now = t + ms(i * 8);
            run(&mut k, now, now);
            k.set(1, 80 - (i / 8) as u32, now);
            run(&mut k, now, now + ms(7));
        }
        let end = t + ms(360 * 8);
        let said = run(&mut k, end, end + ms(3000));
        let w = f.borrow().writes.clone();
        assert!(w.len() <= 31, "{} writes in 3 s", w.len());
        assert_eq!(*w.last().unwrap(), 80 - 359 / 8);
        assert_eq!(said.last().unwrap().percent, Some(80 - 359 / 8), "read back at the end");
        // And then silence.
        let before = f.borrow().writes.len();
        run(&mut k, end + ms(3000), end + ms(600_000));
        assert_eq!(f.borrow().writes.len(), before);
    }

    #[test]
    fn the_first_movement_goes_out_at_once_and_a_slow_monitor_never_lags_behind() {
        let (f, mut k, t) = desk(85);
        k.set(1, 84, t);
        k.step(t);
        assert_eq!(f.borrow().writes, [84], "no waiting before the first");
        // While that was written, 40 more came in: the newest is next, alone.
        let (tx, rx) = channel();
        for p in 0..40 {
            tx.send(Ask::Set(1, 83 - p)).unwrap();
        }
        let first = rx.recv().ok();
        take(&mut k, first, &rx);
        run(&mut k, t + ms(200), t + ms(210));
        assert_eq!(f.borrow().writes, [84, 44]);
    }

    #[test]
    fn a_monitor_that_takes_long_gets_its_rest() {
        struct Slow;
        impl Panel for Slow {
            fn read(&mut self) -> Option<Range> {
                Some(Range { lo: 0, now: 50, hi: 100 })
            }
            fn write(&mut self, _: u32) -> bool {
                std::thread::sleep(ms(80));
                true
            }
        }
        let t = Instant::now();
        let mut k = Keeper::new(|_| Some(Box::new(Slow) as Box<dyn Panel>), t);
        k.set(1, 40, t);
        k.step(t);
        k.set(1, 41, t);
        assert!(k.wait(t).unwrap() >= ms(130), "80 ms of writing and 50 ms of rest");
    }

    #[test]
    fn holding_still_writes_once_and_ten_percent_is_the_floor() {
        let (f, mut k, t) = desk(85);
        for i in 0..100u64 {
            k.set(1, 0, t + ms(i * 20));
            run(&mut k, t + ms(i * 20), t + ms(i * 20 + 19));
        }
        assert_eq!(f.borrow().writes, [LEAST]);
    }

    #[test]
    fn a_value_set_elsewhere_is_shown_and_left_alone() {
        let (f, mut k, t) = desk(85);
        k.set(1, 60, t);
        run(&mut k, t, t + ms(2000));
        f.borrow_mut().now = 30;
        assert_eq!(k.look(1, t + ms(4000)).percent, Some(30));
        run(&mut k, t + ms(4000), t + ms(60_000));
        assert_eq!(f.borrow().writes, [60]);
        // The slider back to what we sent last is a new value now.
        k.set(1, 60, t + ms(70_000));
        run(&mut k, t + ms(70_000), t + ms(72_000));
        assert_eq!(f.borrow().writes, [60, 60]);
    }

    #[test]
    fn a_failed_write_is_dropped_and_said() {
        let (f, mut k, t) = desk(85);
        f.borrow_mut().refuses = true;
        k.set(1, 40, t);
        let said = run(&mut k, t, t + ms(2000));
        assert_eq!((said[0].percent, said[0].refused), (Some(85), true));
        f.borrow_mut().refuses = false;
        run(&mut k, t + ms(2000), t + ms(60_000));
        assert_eq!(f.borrow().writes, [0u32; 0], "tried again by itself");
        // One that takes a value and does not keep it (HDR).
        f.borrow_mut().stubborn = true;
        k.set(1, 40, t + ms(61_000));
        let said = run(&mut k, t + ms(61_000), t + ms(63_000));
        assert!(said[0].refused && f.borrow().writes.len() == 1);
    }

    #[test]
    fn a_change_of_display_drops_what_was_waiting() {
        let (f, mut k, t) = desk(85);
        k.set(1, 40, t);
        run(&mut k, t, t);
        k.set(1, 30, t + ms(10));
        k.look(2, t + ms(20));
        run(&mut k, t + ms(20), t + ms(5000));
        assert_eq!(f.borrow().writes, [40]);
    }

    #[test]
    fn ranges_round_both_ways_and_names_fit() {
        for hi in [100u32, 255, 63, 10] {
            for p in [10u32, 20, 50, 90, 100] {
                let r = Range { lo: 0, now: 0, hi };
                let back = Range { now: r.raw(p), ..r }.percent();
                assert!(back.abs_diff(p) * hi <= 100, "{hi} {p} {back}");
            }
        }
        assert_eq!(instance(r"\\?\DISPLAY#ABC1234#5&1&0&UID1#{e6f0}").as_deref(), Some(r"DISPLAY\ABC1234\5&1&0&UID1"));
        assert_eq!((nearest(&[0, 25, 50, 100], 40), nearest(&[], 41)), (50, 41));
    }

    /// The write is called from `Keeper::step` alone, and asked for by the
    /// slider's command alone.
    #[test]
    fn there_is_one_way_to_a_write() {
        let code = include_str!("brightness.rs").split("#[cfg(test)]").next().unwrap();
        let count = |s: &str| code.matches(s).count();
        assert_eq!((count("panel.write("), count(".set(display"), count("Ask::Set(display_of")), (1, 1, 1));
        assert_eq!(count("SetMonitorBrightness("), 1);
    }

    /// Reads this PC's displays, changes nothing. Run by hand.
    #[test]
    #[ignore]
    fn read_only_look_at_the_real_display() {
        use windows::Win32::Foundation::POINT;
        use windows::Win32::Graphics::Gdi::{MONITOR_DEFAULTTOPRIMARY, MonitorFromPoint};
        let m = unsafe { MonitorFromPoint(POINT::default(), MONITOR_DEFAULTTOPRIMARY) }.0 as isize;
        let mut k = Keeper::new(real::open, Instant::now());
        println!("{:?}", k.look(m, Instant::now()));
    }

    /// Two steps darker for a second, then back to what it was. By hand, with
    /// UIS_BRIGHTNESS_STEP=1 (the owner allowed tiny steps, 22 Dec 2026).
    #[test]
    #[ignore]
    fn a_tiny_step_on_the_real_display_and_back() {
        use windows::Win32::Foundation::POINT;
        use windows::Win32::Graphics::Gdi::{MONITOR_DEFAULTTOPRIMARY, MonitorFromPoint};
        if std::env::var_os("UIS_BRIGHTNESS_STEP").is_none() {
            return;
        }
        let m = unsafe { MonitorFromPoint(POINT::default(), MONITOR_DEFAULTTOPRIMARY) }.0 as isize;
        let mut k = Keeper::new(real::open, Instant::now());
        let Some(was) = k.look(m, Instant::now()).percent.filter(|p| *p >= LEAST + 2) else { return };
        let mut go = |to: u32| {
            k.set(m, to, Instant::now());
            let end = Instant::now() + Duration::from_secs(2);
            let mut said = None;
            while Instant::now() < end {
                said = k.step(Instant::now()).or(said);
                std::thread::sleep(Duration::from_millis(20));
            }
            said
        };
        let (down, back) = (go(was - 2), go(was));
        println!("was {was}, then {down:?}, then {back:?}");
        assert_eq!(back.and_then(|b| b.percent), Some(was), "put back");
        assert!(down.is_some_and(|d| !d.refused));
    }
}
