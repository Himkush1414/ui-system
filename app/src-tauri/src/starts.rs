//! What a start does (docs/SAFETY.md, "Starting"): what was On when Windows
//! was last shut down is On again after sign-in, without a question. Three
//! things never come back by themselves:
//! * what takes the Windows taskbar's place or reserves a strip of the screen
//!   (the Dock with "Replace the Windows taskbar", the Top Bar). It is held
//!   back and asked about, unless the user has said once that it may;
//! * anything after two starts in a row that did not end well: this one is Off;
//! * anything at all while the switch is Off.
//!
//! `starts.json` in our own folder holds one start at a time: three small
//! values, no times and no names.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use uis_restore::{log, paths};

/// A start has gone well once it has run this long.
const WELL_AFTER: std::time::Duration = std::time::Duration::from_secs(120);
/// This many bad starts in a row, and the next one is Off.
const TOO_MANY: u32 = 2;

/// What waits for a yes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Held {
    /// The Dock in place of the Windows taskbar (the dock itself is there).
    pub taskbar: bool,
    /// The Top Bar, which keeps a strip of the screen for itself.
    pub bar: bool,
}

impl Held {
    pub fn any(self) -> bool {
        self.taskbar || self.bar
    }
}

/// One start, as far as the next one has to know.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Ledger {
    /// It has begun, and has not yet gone well or ended properly.
    pub open: bool,
    /// Starts before it, in a row, that never did.
    pub bad: u32,
    /// The user has been shown why it is Off.
    pub told: bool,
}

#[derive(Debug, Clone, Default)]
pub struct Facts {
    /// Started by Windows at sign-in, not by hand.
    pub autostart: bool,
    pub after_crash: bool,
    /// Why it is Off ("off", "hotkey", "hung", "crashed", "starts"), if it is.
    pub off: Option<String>,
    /// The welcome is done.
    pub set_up: bool,
    /// "Bring everything back": also what is held back otherwise.
    pub all: bool,
    /// What the modules in config.json would hold back.
    pub wants: Held,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Start {
    /// Off, and the user knows: nothing starts at all.
    Exit,
    /// Off, with Settings open: opened by hand, or it has to say why.
    Off,
    /// Two bad starts in a row: Off from now on, and Settings says so.
    GiveUp,
    /// Everything, and "Keep these changes?" (opened by hand).
    Ask,
    /// What was On is On again; this waits for a yes.
    Back(Held),
}

/// What this start does, and what the next one will read.
pub fn decide(f: &Facts, last: &Ledger) -> (Start, Ledger) {
    if let Some(why) = &f.off {
        let news = matches!(why.as_str(), "hung" | "crashed" | "starts") && !last.told;
        let start = if f.autostart && !news { Start::Exit } else { Start::Off };
        return (start, Ledger { told: true, ..Default::default() });
    }
    let bad = if last.open { last.bad + 1 } else { 0 };
    if bad >= TOO_MANY {
        return (Start::GiveUp, Ledger { told: true, ..Default::default() });
    }
    let start = if !f.autostart || !f.set_up {
        Start::Ask
    } else if f.all && !f.after_crash {
        Start::Back(Held::default())
    } else {
        Start::Back(f.wants)
    };
    (start, Ledger { open: true, bad, told: false })
}

static TASKBAR: AtomicBool = AtomicBool::new(false);
static BAR: AtomicBool = AtomicBool::new(false);

pub fn held() -> Held {
    Held { taskbar: TASKBAR.load(Ordering::SeqCst), bar: BAR.load(Ordering::SeqCst) }
}

pub fn hold(h: Held) {
    TASKBAR.store(h.taskbar, Ordering::SeqCst);
    BAR.store(h.bar, Ordering::SeqCst);
}

/// What these modules have that is not simply brought back.
pub fn wants(cfg: &Value) -> Held {
    Held { taskbar: crate::modules::plan(cfg).hide_taskbar, bar: crate::modules::on(&cfg["modules"], "topBar") }
}

/// The settings without what is held back. (config.json keeps the switches.)
pub fn without(mut cfg: Value, h: Held) -> Value {
    if h.taskbar {
        cfg["modules"]["dock"]["replaceTaskbar"] = json!(false);
    }
    if h.bar {
        cfg["modules"]["topBar"]["enabled"] = json!(false);
    }
    cfg
}

/// For the pages: the settings, and which switches still wait (`held`).
pub fn told(mut cfg: Value) -> Value {
    let h = held();
    if h.any() {
        cfg["held"] = json!({ "taskbar": h.taskbar, "bar": h.bar });
    }
    cfg
}

/// The user moved these switches: they decide now, not the start.
pub fn moved(patch: &Value) {
    let mut h = held();
    h.taskbar &= patch["modules"].get("dock").is_none();
    h.bar &= patch["modules"].get("topBar").is_none();
    hold(h);
}

/// Tests start and stop the app all day; they must not count as bad starts.
fn file() -> Option<std::path::PathBuf> {
    let name = match (crate::safety::dry_apply(), std::env::var("UIS_TEST_STARTS").as_deref() == Ok("1")) {
        (false, _) => "starts.json",
        (true, true) => "starts.test.json",
        (true, false) => return None,
    };
    Some(paths::config_dir().join(name))
}

fn read() -> Ledger {
    file().and_then(|f| std::fs::read(f).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write(l: &Ledger) {
    if let (Some(f), Ok(b)) = (file(), serde_json::to_vec(l)) {
        let _ = paths::write_atomic(&f, &b);
    }
}

fn off_reason() -> Option<String> {
    let m = crate::safety::suspended_marker();
    m.exists().then(|| std::fs::read_to_string(m).unwrap_or_default().trim().to_string())
}

/// Before anything is made: is there nothing to do at all? Changes nothing.
pub fn stays_out(autostart: bool) -> bool {
    let f = Facts { autostart, off: off_reason(), ..Default::default() };
    f.off.is_some() && decide(&f, &read()).0 == Start::Exit
}

/// This start, decided and written down. Only the one running copy calls this.
pub fn begin(cfg: &Value, autostart: bool, after_crash: bool) -> Start {
    let f = Facts {
        autostart,
        after_crash,
        off: off_reason(),
        set_up: cfg["general"]["firstRunDone"] == true,
        all: cfg["general"]["bringAllBack"] == true,
        wants: wants(cfg),
    };
    let (start, ledger) = decide(&f, &read());
    write(&ledger);
    match start {
        Start::GiveUp => {
            let _ = paths::write_atomic(&crate::safety::suspended_marker(), b"starts");
            log::line("app", "two starts in a row did not end well: this one is Off");
        }
        Start::Back(h) => {
            hold(h);
            log::line("app", &format!("start: what was on is on again; waiting for a yes: {h:?}"));
        }
        _ => {}
    }
    if ledger.open {
        let _ = std::thread::Builder::new().name("uis-start-well".into()).spawn(|| {
            std::thread::sleep(WELL_AFTER);
            well();
        });
    }
    start
}

/// It has run for a while, or ended the way it should.
pub fn well() {
    let l = read();
    if l.open {
        write(&Ledger { open: false, bad: 0, ..l });
    }
}

/// Turned on by hand: the count begins again, nothing is held back.
pub fn afresh() {
    hold(Held::default());
    write(&Ledger::default());
}

/// "Bring back" in Settings, for what still waits.
#[tauri::command]
pub fn held_release(app: tauri::AppHandle) {
    let was = held();
    if !was.any() {
        return;
    }
    bring_back(&app);
    if was.taskbar {
        // The same as switching it on: anything but "Keep" and it waits again.
        crate::confirm::ask_then(&app, "the rest was brought back", move |a| {
            hold(was);
            changed(a);
        });
    }
}

pub fn bring_back(app: &tauri::AppHandle) {
    hold(Held::default());
    log::line("app", "start: the rest is brought back");
    changed(app);
}

fn changed(app: &tauri::AppHandle) {
    tauri::Manager::state::<crate::config::Config>(app).say(app);
    crate::config::later_on_main(app, crate::modules::apply);
}

#[cfg(test)]
mod tests {
    use super::*;

    const BOTH: Held = Held { taskbar: true, bar: true };

    fn sign_in() -> Facts {
        Facts { autostart: true, set_up: true, wants: BOTH, ..Default::default() }
    }

    /// A PC that is started again and again, with this file between the starts.
    #[derive(Default)]
    struct Pc {
        off: Option<String>,
        ledger: Ledger,
    }

    impl Pc {
        fn start(&mut self, f: &Facts) -> Start {
            let (s, l) = decide(&Facts { off: self.off.clone(), ..f.clone() }, &self.ledger);
            self.ledger = l;
            if s == Start::GiveUp {
                self.off = Some("starts".into());
            }
            s
        }
        /// Shut down as it should be (or it has run for two minutes).
        fn ends(&mut self) {
            if self.ledger.open {
                self.ledger = Ledger { open: false, bad: 0, told: self.ledger.told };
            }
        }
    }

    #[test]
    fn on_stays_on_over_restarts() {
        let mut pc = Pc::default();
        for _ in 0..5 {
            assert_eq!(pc.start(&sign_in()), Start::Back(BOTH));
            pc.ends();
        }
        assert_eq!(pc.ledger, Ledger::default());
    }

    #[test]
    fn off_stays_off_and_starts_nothing() {
        for why in ["off", "hotkey"] {
            let mut pc = Pc { off: Some(why.into()), ..Default::default() };
            for _ in 0..3 {
                assert_eq!(pc.start(&sign_in()), Start::Exit);
            }
            assert_eq!(pc.start(&Facts { autostart: false, ..sign_in() }), Start::Off, "opened by hand: Settings");
        }
    }

    #[test]
    fn the_watchdog_fired_so_the_next_start_is_off_and_says_so_once() {
        for why in ["hung", "crashed"] {
            let mut pc = Pc::default();
            pc.start(&sign_in());
            pc.off = Some(why.into());
            assert_eq!(pc.start(&sign_in()), Start::Off);
            assert_eq!(pc.start(&sign_in()), Start::Exit);
            // On again, and the same later: it is said again.
            pc.off = None;
            assert_eq!(pc.start(&sign_in()), Start::Back(BOTH));
            pc.off = Some(why.into());
            assert_eq!(pc.start(&sign_in()), Start::Off);
        }
    }

    #[test]
    fn two_bad_starts_and_the_third_is_off() {
        let mut pc = Pc::default();
        assert_eq!(pc.start(&sign_in()), Start::Back(BOTH));
        assert_eq!(pc.start(&sign_in()), Start::Back(BOTH), "one bad start is forgiven");
        assert_eq!(pc.start(&sign_in()), Start::GiveUp);
        assert_eq!(pc.start(&sign_in()), Start::Exit, "said once, then quiet");
        // A good one in between starts the count again.
        let mut pc = Pc::default();
        for _ in 0..4 {
            pc.start(&sign_in());
            assert_ne!(pc.start(&sign_in()), Start::GiveUp);
            pc.ends();
        }
        // By hand it is the same: a loop is a loop.
        let by_hand = Facts { autostart: false, ..sign_in() };
        let mut pc = Pc::default();
        assert_eq!([pc.start(&by_hand), pc.start(&by_hand), pc.start(&by_hand)], [Start::Ask, Start::Ask, Start::GiveUp]);
    }

    #[test]
    fn what_uses_the_taskbars_place_waits_for_a_yes() {
        let none = Held::default();
        let last = Ledger::default();
        assert_eq!(decide(&sign_in(), &last).0, Start::Back(BOTH));
        assert_eq!(decide(&Facts { wants: none, ..sign_in() }, &last).0, Start::Back(none));
        assert_eq!(decide(&Facts { all: true, ..sign_in() }, &last).0, Start::Back(none), "the user said it may");
        assert_eq!(decide(&Facts { all: true, after_crash: true, ..sign_in() }, &last).0, Start::Back(BOTH), "not after a crash");
        assert_eq!(decide(&Facts { set_up: false, ..sign_in() }, &last).0, Start::Ask, "nothing was chosen yet");
    }

    #[test]
    fn held_back_means_not_there_and_not_forgotten() {
        let cfg = json!({ "modules": { "dock": { "enabled": true, "replaceTaskbar": true }, "topBar": { "enabled": true }, "notch": { "enabled": true } } });
        let store = cfg!(feature = "store");
        let w = wants(&cfg);
        assert_eq!(w, Held { taskbar: !store, bar: true });
        let p = crate::modules::plan(&without(cfg.clone(), w));
        assert!(p.dock && p.notch && !p.hide_taskbar && !p.host);
        assert_eq!(without(cfg.clone(), Held::default()), cfg);
        let p = crate::modules::plan(&without(cfg, Held { taskbar: true, bar: false }));
        assert!(p.host && !p.hide_taskbar);
    }
}
