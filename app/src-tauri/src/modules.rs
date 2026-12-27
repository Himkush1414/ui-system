//! Modules: every feature is an independent module with its own switch.
//!
//! `config.json` keeps `modules.<id>.enabled` (plus module options such as
//! `modules.dock.replaceTaskbar`). From that, `plan()` works out what must
//! exist (a pure function, tested over every combination), and `reconcile()`
//! moves from one plan to the next through an `Effects` implementation: the
//! real one calls Windows, the tests use a recording mock.
//!
//! Rules (docs/SAFETY.md, docs/FEATURES.md):
//! * Only the Dock module with its "Replace the Windows taskbar" option ever
//!   hides the taskbar. Dock Off: the taskbar is not touched at all.
//! * Order: the taskbar comes back before the dock goes, and the dock is there
//!   before the taskbar hides, so there is never a moment with neither.
//! * Turning a module off removes everything it added (windows, hooks, watched
//!   edges, open overlays); nothing is left behind.

use serde_json::{json, Value};

/// Every module, in the order Settings lists them.
pub const ALL: [&str; 19] = [
    "dock", "topBar", "clock", "controlCentre", "hotCorners", "desktopStrip", "windowOverview",
    "rightPanel", "grabDesktops", "screensaver", "browserProfiles", "launcher", "appGrid", "customIcons", "customCursor", "notch", "statusWings", "sidePanel", "wallpaper",
];

/// Modules that are built (the others are listed as "coming later" and stay off).
pub const BUILT: [&str; 17] = [
    "dock", "topBar", "clock", "controlCentre", "hotCorners", "desktopStrip", "windowOverview",
    "rightPanel", "grabDesktops", "screensaver", "browserProfiles", "launcher", "appGrid", "notch", "statusWings", "sidePanel", "wallpaper",
];

/// The per-monitor host window (label `topbar-N`) carries the top bar and the
/// watchers of these modules; it exists while any of them is on.
pub const HOSTED: [&str; 5] = ["topBar", "hotCorners", "rightPanel", "grabDesktops", "desktopStrip"];

/// Not in the Microsoft Store flavour, whatever a settings file says: hiding
/// Windows' taskbar and the grab gesture with its mouse hook (policy 10.2.8,
/// docs/STORE-READINESS.md). The gesture's code is not even in that build.
const STORE: bool = cfg!(feature = "store");

/// What should exist, worked out from the modules.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub struct Plan {
    /// One dock window per monitor.
    pub dock: bool,
    /// The Windows taskbar hidden and its space released (Dock + its option).
    pub hide_taskbar: bool,
    /// One host window per monitor (top bar and the hosted watchers).
    pub host: bool,
    pub corners: bool,
    pub grab: bool,
    pub right_edge: bool,
    pub overview: bool,
    pub saver: bool,
    pub launcher: bool,
    /// Every app on pages of icons; its window exists only after the first use.
    pub app_grid: bool,
    /// One notch window per monitor, with the media and timer services.
    pub notch: bool,
    /// Two pills beside the notch, one window per monitor.
    pub wings: bool,
    /// The panel on the left or right edge, one window per monitor.
    pub side: bool,
    /// Other apps' notifications in the notch (only with the user's consent).
    pub notices: bool,
    /// The live wallpaper, behind the desktop icons.
    pub wallpaper: bool,
}

pub fn on(modules: &Value, id: &str) -> bool {
    BUILT.contains(&id) && modules[id]["enabled"].as_bool().unwrap_or(false)
}

/// `cfg` is the whole config (with `modules`).
pub fn plan(cfg: &Value) -> Plan {
    plan_for(cfg, STORE)
}

fn plan_for(cfg: &Value, store: bool) -> Plan {
    let m = &cfg["modules"];
    let dock = on(m, "dock");
    let corners = on(m, "hotCorners");
    Plan {
        dock,
        hide_taskbar: !store && dock && m["dock"]["replaceTaskbar"].as_bool().unwrap_or(false),
        host: HOSTED.iter().any(|id| on(m, id) && !(store && *id == "grabDesktops")),
        corners,
        grab: !store && on(m, "grabDesktops"),
        right_edge: on(m, "rightPanel"),
        // Both open from a hot corner (and the launcher, later); off, they are closed.
        overview: on(m, "windowOverview"),
        saver: on(m, "screensaver"),
        launcher: on(m, "launcher"),
        app_grid: on(m, "appGrid"),
        notch: on(m, "notch"),
        wings: on(m, "statusWings"),
        side: on(m, "sidePanel"),
        notices: on(m, "notch") && cfg["general"]["readNotifications"].as_bool().unwrap_or(false),
        wallpaper: on(m, "wallpaper"),
    }
}

/// Defaults for a new install: the Mac look without touching the taskbar
/// (the first-run setup asks before anything replaces it). New modules are Off.
pub fn defaults() -> Value {
    let mut m = serde_json::Map::new();
    for id in ALL {
        let enabled = BUILT.contains(&id) && !matches!(id, "grabDesktops" | "launcher" | "appGrid" | "notch" | "statusWings" | "sidePanel" | "wallpaper");
        m.insert(id.to_string(), json!({ "enabled": enabled }));
    }
    m.insert("dock".into(), json!({ "enabled": true, "replaceTaskbar": false }));
    Value::Object(m)
}

/// Settings version this build writes. 2: modules. 3: the welcome screen.
pub const VERSION: u64 = 3;

/// Bring a user's config.json (before it is merged with the defaults) up to
/// `VERSION`, one step at a time. Returns true when something was changed.
/// (A new install has no file at all: it gets the defaults, welcome included.)
pub fn migrate(user: &mut Value) -> bool {
    let v = user["version"].as_u64().unwrap_or(1);
    if v >= VERSION || !user.is_object() {
        return false;
    }
    if v < 2 {
        to_modules(user);
    }
    if v < 3 {
        // Someone upgrading has set things up already: no welcome screen.
        if !user["general"].is_object() {
            user["general"] = json!({});
        }
        user["general"]["firstRunDone"] = json!(true);
    }
    user["version"] = json!(VERSION);
    true
}

/// Version 1 had no modules: they are derived from its switches, so nothing
/// changes for the user.
fn to_modules(user: &mut Value) {
    let o = &user["overrides"];
    let mode = o["topbar"]["mode"].as_str().unwrap_or("macbook");
    let items: Option<Vec<&str>> = o["topbar"]["items"].as_array().map(|a| a.iter().filter_map(|x| x.as_str()).collect());
    let has = |id: &str| items.as_ref().map(|l| l.contains(&id)).unwrap_or(true);
    let not_false = |x: &Value| x.as_bool() != Some(false);
    let mut m = defaults();
    let set = |m: &mut Value, id: &str, on: bool| m[id]["enabled"] = json!(on);
    set(&mut m, "dock", not_false(&o["dock"]["enabled"]));
    m["dock"]["replaceTaskbar"] = json!(not_false(&user["general"]["hideTaskbar"]));
    set(&mut m, "topBar", mode != "hidden" && mode != "island");
    set(&mut m, "clock", has("clock"));
    set(&mut m, "controlCentre", has("controlCenter") || has("controls"));
    set(&mut m, "rightPanel", not_false(&o["reveal"]["rightEdge"]));
    set(&mut m, "grabDesktops", not_false(&o["gestures"]["grabDesktop"]));
    user["modules"] = m;
}

/// What turning modules on and off does to Windows and to UI System's windows.
pub trait Effects {
    fn taskbar_hidden(&mut self, hidden: bool);
    fn dock_windows(&mut self, on: bool);
    fn host_windows(&mut self, on: bool);
    fn corners_off(&mut self);
    fn grab_off(&mut self);
    fn right_edge_off(&mut self);
    fn overview_off(&mut self);
    fn saver_off(&mut self);
    fn launcher(&mut self, on: bool);
    fn app_grid(&mut self, on: bool);
    fn notch(&mut self, on: bool);
    fn wings(&mut self, on: bool);
    fn side(&mut self, on: bool);
    fn notices(&mut self, on: bool);
    fn wallpaper(&mut self, on: bool);
}

/// Move from `old` to `new`. Safe order: whatever gives Windows back goes
/// first, whatever takes something over goes last.
pub fn reconcile(old: &Plan, new: &Plan, fx: &mut impl Effects) {
    if old.hide_taskbar && !new.hide_taskbar {
        fx.taskbar_hidden(false);
    }
    if old.corners && !new.corners {
        fx.corners_off();
    }
    if old.grab && !new.grab {
        fx.grab_off();
    }
    if old.right_edge && !new.right_edge {
        fx.right_edge_off();
    }
    if old.overview && !new.overview {
        fx.overview_off();
    }
    if old.saver && !new.saver {
        fx.saver_off();
    }
    if old.launcher && !new.launcher {
        fx.launcher(false);
    }
    if old.app_grid && !new.app_grid {
        fx.app_grid(false);
    }
    if old.notices && !new.notices {
        fx.notices(false);
    }
    if old.notch != new.notch {
        fx.notch(new.notch);
    }
    if old.wings != new.wings {
        fx.wings(new.wings);
    }
    if old.side != new.side {
        fx.side(new.side);
    }
    if !old.notices && new.notices {
        fx.notices(true);
    }
    if old.wallpaper != new.wallpaper {
        fx.wallpaper(new.wallpaper);
    }
    if old.dock != new.dock {
        fx.dock_windows(new.dock);
    }
    if old.host != new.host {
        fx.host_windows(new.host);
    }
    if !old.launcher && new.launcher {
        fx.launcher(true);
    }
    if !old.app_grid && new.app_grid {
        fx.app_grid(true);
    }
    if !old.hide_taskbar && new.hide_taskbar {
        fx.taskbar_hidden(true);
    }
}

/// Everything off (UI System Off, quit): the same path as switching every
/// module off.
pub fn off() -> Plan {
    Plan::default()
}

// ------------------------------------------------------------------ live

static CURRENT: std::sync::Mutex<Option<Plan>> = std::sync::Mutex::new(None);

/// The real effects: Windows and UI System's own windows.
struct Live<'a> {
    app: &'a tauri::AppHandle,
}

impl Effects for Live<'_> {
    fn taskbar_hidden(&mut self, _hidden: bool) {
        // safety.rs reads the plan; it backs up first and only hides with a
        // ready watchdog. Restoring is synchronous (it must finish before the
        // dock goes); hiding happens on its own thread (it waits on Explorer).
        if _hidden {
            let a = self.app.clone();
            std::thread::spawn(move || crate::safety::sync(&a));
        } else {
            crate::safety::sync(self.app);
        }
    }
    fn dock_windows(&mut self, _on: bool) {
        crate::shell::ensure(self.app);
    }
    fn host_windows(&mut self, _on: bool) {
        crate::shell::ensure(self.app);
    }
    fn corners_off(&mut self) {
        crate::corners::clear();
    }
    fn grab_off(&mut self) {
        crate::grab::grab_set(None);
    }
    fn right_edge_off(&mut self) {
        crate::edges::forget_id("right");
    }
    fn overview_off(&mut self) {
        use tauri::Manager;
        for (label, w) in self.app.webview_windows() {
            if label.starts_with("overview-") {
                crate::overview::forget(&label);
                let _ = w.destroy();
            }
        }
    }
    fn saver_off(&mut self) {
        if crate::saver::saver_active() {
            crate::saver::close(self.app, false);
        }
    }
    fn launcher(&mut self, on: bool) {
        if on { crate::launcher::start(self.app) } else { crate::launcher::stop(self.app) }
    }
    fn app_grid(&mut self, on: bool) {
        if on { crate::grid::start(self.app) } else { crate::grid::stop(self.app) }
    }
    fn notch(&mut self, on: bool) {
        crate::system::media::watch(on);
        if !on {
            crate::timers::clear();
            crate::clip::stop();
            crate::screentime::watch(false);
            crate::system::usage::sys_detail_stop();
            crate::weather::forget();
        }
        crate::shell::ensure(self.app);
    }
    fn wings(&mut self, _on: bool) {
        crate::shell::ensure(self.app);
    }
    fn side(&mut self, _on: bool) {
        crate::shell::ensure(self.app);
    }
    fn notices(&mut self, on: bool) {
        crate::notices::watch(on);
    }
    fn wallpaper(&mut self, on: bool) {
        if on { crate::wallpaper::set(true) } else { crate::wallpaper::stop() }
    }
}

/// Bring UI System in line with the modules in config.json (start, a module
/// switched in Settings, UI System turned On). While UI System is Off there
/// is nothing: the plan is "everything off".
pub fn apply(app: &tauri::AppHandle) {
    use tauri::Manager;
    let new = if crate::safety::is_suspended() { off() } else { app.state::<crate::config::Config>().plan() };
    let old = CURRENT.lock().unwrap().unwrap_or_default();
    uis_restore::log::line("app", "modules: reconciling");
    reconcile(&old, &new, &mut Live { app });
    // Windows that should exist may be missing for other reasons (a monitor
    // came back): ensure is idempotent.
    crate::shell::ensure(app);
    *CURRENT.lock().unwrap() = Some(new);
    // The dock's room changes with the taskbar option: it lays out again.
    if crate::shell::set_dock_full(new.hide_taskbar) {
        let _ = tauri::Emitter::emit(app, "displays-changed", ());
    }
    uis_restore::log::line("app", &format!("modules: {new:?}"));
}

/// UI System Off: every module off, in the same safe order.
pub fn all_off(app: &tauri::AppHandle) {
    let old = CURRENT.lock().unwrap().unwrap_or_default();
    reconcile(&old, &off(), &mut Live { app });
    *CURRENT.lock().unwrap() = Some(off());
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A stand-in for Windows: records the calls and the resulting state.
    #[derive(Default)]
    struct Mock {
        taskbar_hidden: bool,
        dock: bool,
        host: bool,
        corners: bool,
        grab: bool,
        right: bool,
        overview: bool,
        saver: bool,
        launcher: bool,
        app_grid: bool,
        notch: bool,
        wings: bool,
        side: bool,
        notices: bool,
        wallpaper: bool,
        calls: Vec<String>,
    }
    impl Mock {
        fn check(&self) {
            assert!(!(self.taskbar_hidden && !self.dock), "taskbar hidden with no dock: {:?}", self.calls);
        }
    }
    impl Effects for Mock {
        fn taskbar_hidden(&mut self, hidden: bool) {
            assert!(!hidden || self.dock, "hiding the taskbar before the dock exists");
            self.taskbar_hidden = hidden;
            self.calls.push(format!("taskbar_hidden({hidden})"));
            self.check();
        }
        fn dock_windows(&mut self, on: bool) {
            self.dock = on;
            self.calls.push(format!("dock({on})"));
            self.check();
        }
        fn host_windows(&mut self, on: bool) {
            self.host = on;
            // The host's watchers go with it.
            if !on {
                self.corners = false;
                self.grab = false;
                self.right = false;
            }
            self.calls.push(format!("host({on})"));
        }
        fn corners_off(&mut self) {
            self.corners = false;
            self.overview = false;
            self.calls.push("corners_off".into());
        }
        fn grab_off(&mut self) {
            self.grab = false;
            self.calls.push("grab_off".into());
        }
        fn right_edge_off(&mut self) {
            self.right = false;
            self.calls.push("right_off".into());
        }
        fn overview_off(&mut self) {
            self.overview = false;
            self.calls.push("overview_off".into());
        }
        fn saver_off(&mut self) {
            self.saver = false;
            self.calls.push("saver_off".into());
        }
        fn launcher(&mut self, on: bool) {
            self.launcher = on;
            self.calls.push(format!("launcher({on})"));
        }
        fn app_grid(&mut self, on: bool) {
            self.app_grid = on;
            self.calls.push(format!("app_grid({on})"));
        }
        fn notch(&mut self, on: bool) {
            self.notch = on;
            self.calls.push(format!("notch({on})"));
        }
        fn wings(&mut self, on: bool) {
            self.wings = on;
            self.calls.push(format!("wings({on})"));
        }
        fn side(&mut self, on: bool) {
            self.side = on;
            self.calls.push(format!("side({on})"));
        }
        fn notices(&mut self, on: bool) {
            assert!(!on || self.notch, "reading notifications without the notch");
            self.notices = on;
            self.calls.push(format!("notices({on})"));
        }
        fn wallpaper(&mut self, on: bool) {
            self.wallpaper = on;
            self.calls.push(format!("wallpaper({on})"));
        }
    }
    impl Mock {
        /// What the views do once their windows exist (they install the
        /// watchers their settings ask for).
        fn views_follow(&mut self, p: &Plan) {
            if self.host {
                self.corners = p.corners;
                self.grab = p.grab;
                self.right = p.right_edge;
            }
            self.overview = p.overview && self.overview;
            self.saver = p.saver && self.saver;
        }
        fn nothing_left(&self) -> bool {
            !(self.taskbar_hidden || self.dock || self.host || self.corners || self.grab || self.right || self.overview || self.saver || self.launcher || self.app_grid || self.notch || self.wings || self.side || self.notices || self.wallpaper)
        }
    }

    /// Every combination of the modules that are built, as bits of `ALL`.
    fn combinations() -> impl Iterator<Item = u32> {
        let coming: u32 = ALL.iter().enumerate().filter(|(_, id)| !BUILT.contains(id)).map(|(i, _)| 1 << i).sum();
        (0..(1u32 << ALL.len())).filter(move |bits| bits & coming == 0)
    }

    fn cfg_from_bits(bits: u32, replace: bool) -> Value {
        let mut m = serde_json::Map::new();
        for (i, id) in ALL.iter().enumerate() {
            m.insert(id.to_string(), json!({ "enabled": bits & (1 << i) != 0 }));
        }
        m.get_mut("dock").unwrap()["replaceTaskbar"] = json!(replace);
        // The consent to read notifications goes along with the taskbar option,
        // so both values are tried with every combination.
        json!({ "modules": m, "general": { "readNotifications": replace } })
    }

    #[test]
    fn the_store_flavour_never_touches_the_taskbar_or_hooks_the_mouse() {
        for bits in combinations() {
            let cfg = cfg_from_bits(bits, true);
            let (direct, store) = (plan_for(&cfg, false), plan_for(&cfg, true));
            assert!(!store.hide_taskbar && !store.grab, "{bits:b}");
            // Nothing else differs, but the host window that only the gesture asked for.
            assert_eq!(Plan { hide_taskbar: direct.hide_taskbar, grab: direct.grab, host: direct.host, ..store }, direct, "{bits:b}");
            assert!(!store.host || direct.host);
        }
    }

    /// The test matrix: every combination of every module there is (both values
    /// of the taskbar option), on from nothing and back off. Many of them make
    /// the same plan; what a plan does is tried once.
    #[test]
    fn every_combination_on_and_off_leaves_nothing() {
        let mut n = 0;
        let mut tried = std::collections::HashSet::new();
        for replace in [false, true] {
            for bits in combinations() {
                let cfg = cfg_from_bits(bits, replace);
                let p = plan(&cfg);
                let m = &cfg["modules"];
                // Only the Dock (with its option) hides the taskbar.
                assert_eq!(p.hide_taskbar, on(m, "dock") && replace);
                if !on(m, "dock") {
                    assert!(!p.hide_taskbar, "dock off must leave the taskbar alone");
                }
                // Modules not built never turn anything on.
                assert_eq!(p.dock, on(m, "dock"));
                // The host exists exactly when a hosted module is on.
                assert_eq!(p.host, HOSTED.iter().any(|id| on(m, id)));
                n += 1;
                if !tried.insert(p) {
                    continue;
                }
                let mut fx = Mock::default();
                reconcile(&off(), &p, &mut fx);
                fx.views_follow(&p);
                assert_eq!(fx.taskbar_hidden, p.hide_taskbar);
                assert_eq!(fx.dock, p.dock);
                assert_eq!(fx.host, p.host);
                assert_eq!((fx.notch, fx.notices), (on(m, "notch"), on(m, "notch") && replace));
                reconcile(&p, &off(), &mut fx);
                assert!(fx.nothing_left(), "leftovers after off: {:?}", fx.calls);
            }
        }
        assert_eq!(n, 2 * (1 << BUILT.len()));
    }

    /// Switching between any two of a spread of combinations keeps the order
    /// rule and ends exactly in the new plan.
    #[test]
    fn switching_between_combinations() {
        // About 170 of them, spread over all, however many modules there are.
        let picks: Vec<[Plan; 2]> = (0..(1u32 << ALL.len())).step_by(((1usize << ALL.len()) / 170) | 1).map(|b| [false, true].map(|r| plan(&cfg_from_bits(b, r)))).collect();
        for a in &picks {
            for b in &picks {
                for (ra, rb) in [(false, true), (true, false), (true, true)] {
                    let (pa, pb) = (a[ra as usize], b[rb as usize]);
                    let mut fx = Mock::default();
                    reconcile(&off(), &pa, &mut fx);
                    fx.views_follow(&pa);
                    reconcile(&pa, &pb, &mut fx);
                    fx.views_follow(&pb);
                    assert_eq!((fx.taskbar_hidden, fx.dock, fx.host), (pb.hide_taskbar, pb.dock, pb.host));
                    if !pb.corners {
                        assert!(!fx.corners);
                    }
                    if !pb.grab {
                        assert!(!fx.grab);
                    }
                    if !pb.right_edge {
                        assert!(!fx.right);
                    }
                }
            }
        }
    }

    #[test]
    fn dock_off_never_touches_the_taskbar() {
        let cfg = json!({ "modules": { "dock": { "enabled": false, "replaceTaskbar": true }, "topBar": { "enabled": true } } });
        let p = plan(&cfg);
        assert!(!p.hide_taskbar && !p.dock && p.host);
        let mut fx = Mock::default();
        reconcile(&off(), &p, &mut fx);
        assert!(!fx.calls.iter().any(|c| c.starts_with("taskbar")), "{:?}", fx.calls);
    }

    #[test]
    fn upgrades_skip_the_welcome_and_keep_modules() {
        let mut u = json!({ "version": 1 });
        assert!(migrate(&mut u));
        assert_eq!(u["general"]["firstRunDone"], json!(true));
        // A v2 file (modules already chosen) keeps them exactly.
        let mods = json!({ "dock": { "enabled": false, "replaceTaskbar": false }, "topBar": { "enabled": true } });
        let mut v2 = json!({ "version": 2, "modules": mods.clone(), "general": { "monitors": "all" } });
        assert!(migrate(&mut v2));
        assert_eq!(v2["modules"], mods);
        assert_eq!(v2["general"]["firstRunDone"], json!(true));
        assert_eq!(v2["general"]["monitors"], json!("all"));
        assert_eq!(v2["version"], json!(VERSION));
        // A new install has no file: the defaults show the welcome.
        assert_eq!(crate::config::defaults()["general"]["firstRunDone"], json!(false));
    }

    #[test]
    fn migrate_v1_keeps_what_the_user_had() {
        let mut u = json!({
            "general": { "hideTaskbar": true },
            "overrides": { "topbar": { "mode": "hidden" }, "gestures": { "grabDesktop": false } }
        });
        assert!(migrate(&mut u));
        let m = &u["modules"];
        assert_eq!(u["version"], json!(VERSION));
        assert!(on(m, "dock") && m["dock"]["replaceTaskbar"] == json!(true));
        assert!(!on(m, "topBar") && !on(m, "grabDesktops") && on(m, "hotCorners"));
        assert!(!on(m, "launcher") && !on(m, "customIcons"));
        // Already current: untouched.
        assert!(!migrate(&mut u));
        // A v1 user without hideTaskbar (it defaulted to true) keeps it replaced.
        let mut u2 = json!({ "version": 1 });
        migrate(&mut u2);
        assert_eq!(u2["modules"]["dock"]["replaceTaskbar"], json!(true));
    }

    #[test]
    fn new_install_defaults_do_not_touch_the_taskbar() {
        let p = plan(&json!({ "modules": defaults() }));
        assert!(p.dock && !p.hide_taskbar && p.host && !p.launcher && !p.notch);
    }
}
