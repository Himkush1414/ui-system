//! UI System app entry point.

pub mod appbar;
pub mod apps;
pub mod autostart;
pub mod config;
pub mod confirm;
pub mod corners;
pub mod overview;
pub mod saver;
pub mod dockcover;
pub mod edges;
pub mod profiles;
pub mod pulse;
pub mod quick;
pub mod glass;
pub mod notch;
pub mod notices;
pub mod carry;
pub mod clip;
pub mod drag;
pub mod drops;
pub mod http;
pub mod footprint;
pub mod kept;
pub mod backs;
pub mod me;
pub mod picture;
pub mod screentime;
#[cfg(not(feature = "store"))]
pub mod agents;
#[cfg(feature = "store")]
#[path = "agents_none.rs"]
pub mod agents;
pub mod seal;
pub mod wallpaper;
pub mod weather;
pub mod timers;
#[cfg(not(feature = "store"))]
pub mod grab;
#[cfg(feature = "store")]
#[path = "grab_none.rs"]
pub mod grab;
pub mod hub;
pub mod icons;
pub mod modules;
pub mod monitors;
pub mod names;
pub mod safety;
pub mod shortcuts;
pub mod grid;
pub mod launcher;
pub mod lyrics;
pub mod shape;
pub mod notes;
pub mod popup;
pub mod uiprofile;
#[cfg(not(feature = "store"))]
pub mod updater;
#[cfg(feature = "store")]
#[path = "updater_none.rs"]
pub mod updater;
pub mod updates;
pub mod shell;
pub mod starts;
pub mod system;
pub mod themes;
pub mod tracker;

use tauri::{WebviewUrl, WebviewWindowBuilder};

/// The product's name (from `productName` in tauri.conf.json, see build.rs).
pub const APP_NAME: &str = env!("APP_NAME");

/// Frontend diagnostics into `logs\ui.log` (length-capped; never user content).
#[tauri::command]
fn ui_log(window: tauri::WebviewWindow, msg: String) {
    let msg: String = msg.chars().take(400).collect();
    uis_restore::log::line("ui", &format!("{}: {msg}", window.label()));
}

#[tauri::command]
fn settings_open(app: tauri::AppHandle) {
    open_settings(&app);
}

/// Debug builds only: the freeze of 21 Dec 2026 on purpose, a window made
/// inside the web view's callback (scripts/test/self-click.ps1 -Stuck).
#[cfg(debug_assertions)]
#[tauri::command]
fn dev_stuck(app: tauri::AppHandle) {
    settings_window(&app);
}

pub fn run() {
    // Command-line modes print to the console they were started from.
    if std::env::args().any(|a| a == "--diagnose" || a == "--add-shortcuts") {
        unsafe {
            let _ = windows::Win32::System::Console::AttachConsole(windows::Win32::System::Console::ATTACH_PARENT_PROCESS);
        }
    }
    if std::env::args().any(|a| a == "--diagnose") {
        let mut d = tracker::diagnose();
        d["monitors"] = serde_json::to_value(monitors::list()).unwrap_or_default();
        let pins = apps::pinned_defaults();
        if std::env::args().any(|a| a == "--icons") {
            let mut sources: Vec<String> = pins.iter().map(|p| p.icon.clone()).collect();
            for a in d["apps"].as_array().cloned().unwrap_or_default() {
                if let Some(src) = a["aumid"].as_str().or(a["exe"].as_str()) {
                    sources.push(src.to_string());
                }
            }
            d["icons"] = sources
                .iter()
                .map(|s| serde_json::json!({ "source": s, "png": icons::icon_png(s, 256).map(|p| p.to_string_lossy().into_owned()) }))
                .collect();
        }
        d["pins"] = serde_json::to_value(pins).unwrap_or_default();
        system::audio::start();
        system::net::start();
        std::thread::sleep(std::time::Duration::from_millis(1500));
        d["audio"] = serde_json::to_value(system::audio::audio_state()).unwrap_or_default();
        d["power"] = serde_json::to_value(system::power::power_state()).unwrap_or_default();
        d["windowsBuild"] = popup::windows_build().into();
        d["desktops"] = serde_json::to_value(system::desktops::desktops_state()).unwrap_or_default();
        d["recycle"] = serde_json::to_value(system::recycle::query()).unwrap_or_default();
        d["net"] = serde_json::to_value(system::net::net_state()).unwrap_or_default();
        d["wifiNetworks"] = serde_json::to_value(system::net::wifi_networks(true).len()).unwrap_or_default();
        println!("{}", serde_json::to_string_pretty(&d).unwrap_or_default());
        return;
    }
    // Safety net (docs/SAFETY.md): if an earlier run left its changes applied
    // and is gone (crash of both processes, power loss), put Windows back now,
    // even while UI System is switched Off.
    if let Some(r) = uis_restore::recovery::recover_if_dirty("startup check (an earlier run did not restore)") {
        uis_restore::log::line("app", &format!("startup check restored: ok={} {:?}", r.ok(), r.errors));
    }
    // Start menu and desktop shortcuts for this program (only where no file of
    // that name exists); prints what it did. Nothing else starts.
    // Before an uninstall: the lock screen picture from before comes back.
    if std::env::args().any(|a| a == "--restore-lock-screen") {
        std::process::exit(if wallpaper::lock::restore().is_ok() { 0 } else { 1 });
    }
    if std::env::args().any(|a| a == "--add-shortcuts") {
        for p in [shortcuts::Place::StartMenu, shortcuts::Place::Desktop] {
            println!("{p:?}: {:?}", shortcuts::create(p));
        }
        return;
    }
    // A crash is written to the log (no personal data: log::line scrubs it)
    // before the process ends; the watchdog then restores and restarts UI.
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        uis_restore::log::line("app", &format!("crash: {info}"));
        default_hook(info);
    }));
    if std::env::args().any(|a| a == "--after-crash") {
        uis_restore::log::line("app", "started again after a crash");
    }
    updater::wait_for_the_one_before();
    let autostart = std::env::args().any(|a| a == "--autostart") || autostart::by_task();
    if starts::stays_out(autostart) {
        // Switched Off: stay off after a restart. Nothing starts, nothing changes.
        uis_restore::log::line("app", "autostart: UI System is switched off; not starting");
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // Debug builds only: apply a settings patch exactly as the Settings
            // window does, so live updates can be tested without touching the screen.
            #[cfg(debug_assertions)]
            // Debug builds only: open a popup on the first dock (or top bar,
            // `"opener":"topbar"`) with made-up data
            // (`{"kind":..,"anchor":[x,y,w,h],"data":..}`), to check a layout
            // without the user's own data on screen.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-popup") {
                if let Some(v) = args.get(i + 1).and_then(|p| serde_json::from_str::<serde_json::Value>(p).ok()) {
                    let opener = if v["opener"].as_str() == Some("topbar") { "topbar-0" } else { "dock-0" };
                    if let Some(dock) = tauri::Manager::get_webview_window(app, opener) {
                        let anchor: [f64; 4] = serde_json::from_value(v["anchor"].clone()).unwrap_or([900.0, 1000.0, 60.0, 60.0]);
                        let kind = v["kind"].as_str().unwrap_or("dock-app").to_string();
                        let _ = popup::popup_open(app.clone(), dock, kind, anchor, v["data"].clone());
                    }
                }
                return;
            }
            // Debug builds only: the desktop-grab gesture's dry run (my own test
            // window stands in for the desktop; switches are only logged).
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-grab-dry-run") {
                let on = args.get(i + 1).map(|v| v == "on").unwrap_or(true);
                grab::DRY_RUN.store(on, std::sync::atomic::Ordering::SeqCst);
                uis_restore::log::line("app", &format!("grab: dry run {}", if on { "on" } else { "off" }));
                return;
            }
            // Debug builds only: the screen saver (`close` ends it as input would).
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-saver") {
                if args.get(i + 1).is_some_and(|v| v == "close") {
                    saver::close(app, true);
                } else {
                    saver::open(app, true);
                }
                return;
            }
            // Debug builds only: open the window overview on the first monitor.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-overview") {
                if args.get(i + 1).is_some_and(|v| v == "close") {
                    let _ = tauri::Emitter::emit_to(app, tauri::EventTarget::webview_window("overview-0"), "overview-dismiss", ());
                } else if let Err(e) = overview::open(app, "topbar-0") {
                    uis_restore::log::line("app", &format!("dev overview: {e}"));
                }
                return;
            }
            // Debug builds only: open Settings at a page (screenshots).
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-page") {
                open_settings(app);
                if let Some(id) = args.get(i + 1).cloned() {
                    // Again once a Settings window opened just now is listening.
                    let app = app.clone();
                    std::thread::spawn(move || {
                        for wait in [0, 900] {
                            std::thread::sleep(std::time::Duration::from_millis(wait));
                            let _ = tauri::Emitter::emit_to(&app, tauri::EventTarget::webview_window("settings"), "dev-page", id.clone());
                        }
                    });
                }
                return;
            }
            // Debug builds only: the system monitor's reading (two samples 1 s
            // apart) and a notes round trip, logged (lengths only, never text).
            // Debug builds only: crash on purpose (a panic, then the exit code
            // a panic gives), to test that it is logged and recovered. Not an
            // abort, so no Windows error dialog can appear during a test.
            #[cfg(debug_assertions)]
            if args.iter().any(|a| a == "--dev-crash") {
                std::thread::spawn(|| {
                    let _ = std::thread::spawn(|| panic!("test crash (--dev-crash)")).join();
                    std::process::exit(101);
                });
                return;
            }
            // Debug builds only: one update check now (the result is logged).
            #[cfg(debug_assertions)]
            if args.iter().any(|a| a == "--dev-update-check") {
                std::thread::spawn(|| {
                    let _ = updates::check();
                });
                return;
            }
            #[cfg(debug_assertions)]
            if args.iter().any(|a| a == "--dev-usage") {
                std::thread::spawn(|| {
                    let _ = system::usage::sys_usage();
                    std::thread::sleep(std::time::Duration::from_millis(1000));
                    let u = system::usage::sys_usage();
                    uis_restore::log::line("app", &format!("dev usage {}", serde_json::to_string(&u).unwrap_or_default()));
                });
                return;
            }
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-notes") {
                let text = args.get(i + 1).cloned().unwrap_or_default();
                let w = notes::notes_write(text.clone());
                let back = notes::notes_read();
                let big = notes::notes_write("x".repeat(70 * 1024)).err().unwrap_or_default();
                uis_restore::log::line("app", &format!("dev notes write={} same={} len={} big-refused={}", w.is_ok(), back == text, back.len(), !big.is_empty()));
                return;
            }
            // Debug builds only: open or close the launcher as its hotkey does
            // (no real key), and type a query into it.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-launcher") {
                let q = args.get(i + 1).cloned();
                let a = app.clone();
                let _ = app.run_on_main_thread(move || {
                    launcher::toggle(&a);
                    if let Some(q) = q {
                        let b = a.clone();
                        std::thread::spawn(move || {
                            for wait in [700, 900] {
                                std::thread::sleep(std::time::Duration::from_millis(wait));
                                let _ = tauri::Emitter::emit_to(&b, tauri::EventTarget::webview_window("launcher"), "launcher-dev-query", q.clone());
                            }
                        });
                    }
                });
                return;
            }
            // Debug builds only: open or close the app grid.
            #[cfg(debug_assertions)]
            if args.iter().any(|a| a == "--dev-app-grid") {
                grid::toggle(app);
                return;
            }
            // Debug builds only: the README showcase (`close` closes it).
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-showcase") {
                let q = args.get(i + 1).cloned().unwrap_or_default();
                // Window work off this event, or making and closing windows here deadlocks.
                let a = app.clone();
                std::thread::spawn(move || {
                    let b = a.clone();
                    let _ = a.run_on_main_thread(move || showcase(&b, &q));
                });
                return;
            }
            // Debug builds only: time Settings' frames (logged to ui.log).
            #[cfg(debug_assertions)]
            if args.iter().position(|a| a == "--dev-frames").is_some_and(|i| args.get(i + 1).is_none_or(|v| v.parse::<u64>().is_err())) {
                let _ = tauri::Emitter::emit_to(app, tauri::EventTarget::webview_window("settings"), "dev-frames", "");
                return;
            }
            // Debug builds only: press a key inside Settings (dispatched to the
            // focused element in the page; never a real key, so nothing else
            // can receive it). `ctrl+k`, `ArrowDown`, `Escape`...
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-key") {
                if let Some(k) = args.get(i + 1) {
                    let _ = tauri::Emitter::emit_to(app, tauri::EventTarget::webview_window("settings"), "dev-key", k.clone());
                }
                return;
            }
            // Debug builds only: `--dev-notch open:controls|closed|off`: hold the
            // notch in a state, for screenshots and tests.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-notch") {
                let _ = tauri::Emitter::emit(app, "dev-notch", args.get(i + 1).cloned().unwrap_or_default());
                return;
            }
            // Debug builds only: `--dev-side open|close`: the side panel of the first monitor.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-side") {
                let _ = tauri::Emitter::emit_to(app, tauri::EventTarget::webview_window("side-0"), "dev-side", args.get(i + 1).cloned().unwrap_or_default());
                return;
            }
            // Debug builds only: `--dev-dock <item key> [times]`: click an icon of
            // the dock through the page itself (no mouse input).
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-dock") {
                let times: u32 = args.get(i + 2).and_then(|v| v.parse().ok()).unwrap_or(1);
                let _ = tauri::Emitter::emit(app, "dev-dock", (args.get(i + 1).cloned().unwrap_or_default(), times));
                return;
            }
            // Debug builds only: `--dev-clip <file>`: test items in the clipboard
            // history (a text, a picture, that file), not on the clipboard.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-clip") {
                clip::dev_items(args.get(i + 1).map(String::as_str).unwrap_or_default());
                return;
            }
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-wall-video") {
                wallpaper::dev_video(args.get(i + 1).map(String::as_str).unwrap_or_default());
                return;
            }
            // Debug builds only: log what the modules have made exist (windows,
            // hooks, watchers, the taskbar change) as one JSON line in app.log.
            #[cfg(debug_assertions)]
            if args.iter().any(|a| a == "--dev-modules-state") {
                let mut wins: Vec<String> = tauri::Manager::webview_windows(app).keys().filter(|l| shell::KINDS.iter().any(|k| l.starts_with(&format!("{k}-")))).cloned().collect();
                wins.sort();
                let st = serde_json::json!({
                    "windows": wins,
                    "corners": corners::active(),
                    "grab": grab::is_on(),
                    "edges": edges::ids(),
                    "applied": safety::state().applied,
                    "launcher": launcher::is_on(),
                    "launcherWindow": tauri::Manager::get_webview_window(app, "launcher").map(|w| w.is_visible().unwrap_or(false)),
                    "notices": format!("{:?}", notices::count()),
                    "timers": timers::timers_state().len(),
                    "launcherKey": launcher::launcher_state(),
                    "appGrid": grid::grid_state(),
                    "appGridWindow": tauri::Manager::get_webview_window(app, "appgrid").map(|w| w.is_visible().unwrap_or(false)),
                    "wallpaper": wallpaper::dev_state(),
                    "plan": format!("{:?}", tauri::Manager::state::<config::Config>(app).plan()),
                });
                uis_restore::log::line("app", &format!("dev modules state {st}"));
                return;
            }
            // Debug builds only: `--dev-size <w> <h> [zoom]`: size the Settings
            // window (logical px) and zoom its page, for screenshots.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-size") {
                let num = |k: usize, d: f64| args.get(i + k).and_then(|v| v.parse::<f64>().ok()).unwrap_or(d);
                if let Some(win) = tauri::Manager::get_webview_window(app, "settings") {
                    let _ = win.unmaximize();
                    let _ = win.set_size(tauri::LogicalSize::new(num(1, SETTINGS_MIN.0), num(2, SETTINGS_MIN.1)));
                    let _ = win.set_zoom(num(3, 1.0));
                    let _ = win.center();
                }
                return;
            }
            // Debug builds only: `--dev-layout <w> <h> <zoom> [textScale]`: size
            // the Settings window (logical px) and zoom its page (zoom 1.5 lays the
            // page out as 150 % scaling does at the same physical size), then the
            // page visits every Settings page and logs anything that would need
            // sideways scrolling (ui.log, "layout ...").
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-layout") {
                let num = |k: usize, d: f64| args.get(i + k).and_then(|v| v.parse::<f64>().ok()).unwrap_or(d);
                let (w, h, zoom, text) = (num(1, SETTINGS_MIN.0), num(2, SETTINGS_MIN.1), num(3, 1.0), num(4, 1.0));
                open_settings(app);
                let app = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(900));
                    if let Some(win) = tauri::Manager::get_webview_window(&app, "settings") {
                        let _ = win.unmaximize();
                        let _ = win.set_size(tauri::LogicalSize::new(w, h));
                        let _ = win.set_zoom(zoom);
                        std::thread::sleep(std::time::Duration::from_millis(500));
                        let _ = tauri::Emitter::emit_to(&app, tauri::EventTarget::webview_window("settings"), "dev-layout-check", serde_json::json!({ "label": format!("{w}x{h} zoom {zoom} text {text}"), "text": text }));
                    }
                });
                return;
            }
            // Debug builds only: act as if Windows high contrast were on (or
            // `off`) and repaint the glass, without changing the setting.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-high-contrast") {
                let on = args.get(i + 1).map(|v| v != "off").unwrap_or(true);
                glass::DEV_HC.store(on, std::sync::atomic::Ordering::SeqCst);
                glass::refresh_contrast();
                return;
            }
            // Debug builds only: mark the primary monitor full screen as if the
            // shell had said so, with no full-screen app open. The heartbeat must
            // find no covering window and clear it (scripts/test/shell-events.ps1).
            #[cfg(debug_assertions)]
            if args.iter().any(|a| a == "--dev-fullscreen-mark") {
                appbar::dev_mark_fullscreen();
                return;
            }
            // Debug builds only: the bars ignore covering windows (screenshots
            // over a test backdrop).
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-uncover") {
                let on = args.get(i + 1).map(|v| v != "off").unwrap_or(true);
                dockcover::dev_ignore(on);
                appbar::dev_ignore_fullscreen(on);
                return;
            }
            // Debug builds only: answer the "Keep UI System on?" dialog
            // (`keep` or `revert`) without synthetic mouse input.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-confirm") {
                confirm::dev_answer(args.get(i + 1).map(|v| v == "keep").unwrap_or(false));
                return;
            }
            // Debug builds only: block the main thread for the given seconds,
            // so the watchdog's hang detection can be tested.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-hang") {
                let secs: u64 = args.get(i + 1).and_then(|v| v.parse().ok()).unwrap_or(40);
                uis_restore::log::line("app", &format!("dev: hanging the main thread for {secs} s"));
                let _ = app.run_on_main_thread(move || std::thread::sleep(std::time::Duration::from_secs(secs)));
                return;
            }
            // Debug builds only: deliver a sign-out to the hub window, as
            // Windows does at sign-out or shutdown (nothing actually ends).
            #[cfg(debug_assertions)]
            if args.iter().any(|a| a == "--dev-end-session") {
                hub::dev_end_session();
                return;
            }
            // Debug builds only: every view measures its frame times for the
            // given milliseconds and writes a summary to ui.log.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-frames") {
                let ms: u64 = args.get(i + 1).and_then(|v| v.parse().ok()).unwrap_or(3000);
                let _ = tauri::Emitter::emit(app, "dev-frames", ms);
                return;
            }
            // `--dev-profile export|import <file>`: the profile code without
            // Windows' file dialog (tests); the result goes to the log.
            #[cfg(debug_assertions)]
            if let Some(i) = args.iter().position(|a| a == "--dev-profile") {
                if let (Some(what), Some(file)) = (args.get(i + 1), args.get(i + 2)) {
                    if what == "dialog" {
                        // Opens the real Export dialog; the result (a cancel when a
                        // test closes it) goes to the log, never a path.
                        let a = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let r = uiprofile::dev_dialog(&a).await;
                            uis_restore::log::line("app", &format!("dev-profile dialog: {r}"));
                        });
                        return;
                    }
                    let path = std::path::Path::new(file);
                    let r = if what == "export" { uiprofile::export_to(app, path) } else { uiprofile::import_from(app, path).map(|_| ()) };
                    uis_restore::log::line("app", &format!("dev-profile {what}: {}", r.err().unwrap_or_else(|| "ok".into())));
                }
                return;
            }
            if let Some(i) = args.iter().position(|a| a == "--dev-config-patch") {
                if let Some(patch) = args.get(i + 1).and_then(|p| serde_json::from_str::<serde_json::Value>(p).ok()) {
                    let cfg = tauri::Manager::state::<config::Config>(app);
                    let _ = config::set_config(app.clone(), cfg, patch);
                }
                return;
            }
            let _ = &args;
            // Launching UI System again opens its Settings.
            open_settings(app);
        }))
        .manage(config::Config::load())
        .invoke_handler(tauri::generate_handler![
            config::get_config,
            config::set_config,
            uiprofile::profile_export,
            launcher::launcher_apps,
            notes::notes_read,
            wallpaper::wallpaper_state,
            wallpaper::wallpaper_preview,
            wallpaper::wallpaper_add,
            wallpaper::wallpaper_cancel,
            wallpaper::wallpaper_remove,
            updates::update_check,
            updates::update_state,
            updates::update_open_release,
            updater::update_progress,
            updater::update_download,
            updater::update_stop,
            updater::update_finish,
            quick::quick_do,
            notes::notes_write,
            system::usage::sys_usage,
            system::usage::input_language,
            launcher::launcher_state,
            launcher::launcher_hide,
            launcher::launcher_open,
            grid::grid_open,
            grid::grid_take,
            grid::grid_show,
            grid::grid_hide,
            grid::grid_state,
            launcher::settings_jump,
            uiprofile::profile_import,
            uiprofile::profile_undo,
            shell::shell_monitor,
            shell::shell_place,
            shell::shell_hit,
            shell::shell_cursor,
            appbar::shell_reserve,
            popup::popup_open,
            popup::popup_close,
            popup::popup_show,
            popup::popup_take,
            system::actions::sys_action,
            system::actions::sys_open_settings,
            system::power::power_state,
            system::wireless::wireless_state,
            system::audio::audio_state,
            system::audio::audio_set,
            system::net::net_state,
            system::net::radio_set,
            system::net::wifi_networks,
            system::net::wifi_connect,
            system::net::wifi_disconnect,
            system::recycle::recycle_state,
            safety::safety_state,
            starts::held_release,
            safety::uis_set_enabled,
            shortcuts::shortcuts_state,
            shortcuts::shortcuts_set,
            tracker::tracker_state,
            dockcover::dock_area,
            carry::dock_carry,
            notch::notch_shape,
            notch::notch_look,
            notch::notch_hit,
            notch::notch_keyboard,
            notices::notices_state,
            notices::notices_access,
            notices::notice_open,
            notices::notice_hide,
            clip::clip_set,
            clip::clip_state,
            clip::clip_do,
            clip::clip_add,
            drag::drag_out,
            drops::drop_area,
            footprint::footprint,
            footprint::caches_clear,
            lyrics::lyrics_folder,
            lyrics::lyrics_choose,
            lyrics::lyrics_forget,
            lyrics::lyrics_find,
            backs::back_add,
            backs::back_list,
            backs::back_read,
            backs::back_remove,
            me::me_read,
            me::me_write,
            kept::kept_read,
            kept::kept_write,
            kept::recent_files,
            kept::files_info,
            kept::shelf_paste,
            kept::shelf_choose,
            screentime::screentime_set,
            screentime::screentime_state,
            screentime::someone_there,
            screentime::screentime_clear,
            agents::agents_look,
            weather::weather_get,
            weather::cities_find,
            system::audio::audio_peak,
            system::beat::audio_beat,
            system::mic::mic_state,
            system::mic::mic_mute,
            system::usage::sys_detail,
            system::usage::sys_detail_stop,
            timers::timers_state,
            timers::timer_add,
            timers::timer_do,
            glass::glass_place,
            glass::glass_style,
            glass::glass_items,
            glass::glass_outlines,
            glass::glass_slide,
            glass::glass_fade,
            glass::glass_track,
            edges::edge_watch,
            corners::corners_set,
            overview::overview_open,
            overview::overview_take,
            overview::overview_show,
            overview::overview_close,
            saver::saver_active,
            profiles::window_profiles,
            profiles::profile_report,
            system::brightness::brightness_get,
            system::brightness::brightness_set,
            system::media::media_state,
            system::media::media_key,
            system::media::media_do,
            system::media::media_choose,
            system::privacy::privacy_state,
            system::desktops::desktops_state,
            system::desktops::desktops_of,
            system::desktops::desktops_walls,
            grab::grab_set,
            system::desktops::desktops_thumbs,
            system::desktops::desktops_switch,
            system::desktops::desktops_step,
            dockcover::dock_covered,
            icons::app_icon,
            apps::app_launch,
            apps::app_reveal,
            apps::window_activate,
            apps::window_minimize,
            apps::window_close,
            apps::pinned_defaults,
            apps::pin_for,
            themes::themes_list,
            themes::themes_open_user_dir,
            ui_log,
            settings_open,
            #[cfg(debug_assertions)]
            dev_stuck,
            themes::theme_asset,
        ])
        .setup(move |app| {
            // Shortcuts of ours under an earlier name get the current one.
            if uis_restore::paths::package_family().is_none() {
                std::thread::spawn(shortcuts::rename_legacy);
            }
            // (And the live tests theirs in a folder of the test: debug builds only.)
            if cfg!(debug_assertions) || uis_restore::paths::package_family().is_some() {
                // The Store's copy keeps its files in its package's folder:
                // pictures may be shown from there, and from no other package.
                let scope = tauri::Manager::asset_protocol_scope(app.handle());
                for d in [uis_restore::paths::local_dir(), uis_restore::paths::config_dir()] {
                    let _ = scope.allow_directory(d, true);
                }
            }
            // A picture that was dragged out before the app ended unexpectedly.
            std::thread::spawn(drag::tidy);
            // Before anything is made: what comes back, and what waits.
            let after_crash = std::env::args().any(|a| a == "--after-crash");
            let start = starts::begin(&tauri::Manager::state::<config::Config>(app).get(), autostart, after_crash);
            hub::start(app.handle().clone());
            tracker::start(app.handle().clone());
            system::audio::start();
            system::net::start();
            system::desktops::start();
            system::privacy::start();
            modules::apply(app.handle());
            safety::start(app.handle().clone());
            updates::start(app.handle());
            updater::start();
            footprint::start(app.handle());
            tray(app.handle());
            match start {
                // Opened by hand while On: "Keep these changes?", and no answer
                // in 15 s turns it Off again (docs/SAFETY.md).
                starts::Start::Ask => confirm::ask_to_keep(app.handle(), "started"),
                // After sign-in only what takes the taskbar's place is asked about.
                starts::Start::Back(held) if held.any() => confirm::ask_for_the_rest(app.handle(), held),
                _ => {}
            }
            // Opened by hand (Start menu, desktop shortcut), or it has to say why
            // it is Off: show Settings. Only the switch there turns UI System on or off.
            if !autostart || matches!(start, starts::Start::Off | starts::Start::GiveUp) {
                open_settings(app.handle());
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building UI System")
        .run(|_app, event| match event {
            // Last window closed: a shell app keeps running (paused state shows Settings only).
            tauri::RunEvent::ExitRequested { code: None, api, .. } if !safety::is_suspended() => api.prevent_exit(),
            tauri::RunEvent::Exit => safety::shutdown(),
            _ => {}
        });
}

/// The app's icon in the notification area: left click opens Settings; its
/// menu has Settings and the Off switch. Gone with the process.
fn tray(app: &tauri::AppHandle) {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let build = || -> tauri::Result<()> {
        let settings = MenuItem::with_id(app, "uis-settings", format!("{APP_NAME} Settings…"), true, None::<&str>)?;
        let off = MenuItem::with_id(app, "uis-off", format!("Turn {APP_NAME} Off"), true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&settings, &PredefinedMenuItem::separator(app)?, &off])?;
        let b = TrayIconBuilder::with_id("uis").tooltip(APP_NAME).icon(tauri::include_image!("icons/tray.png")).menu(&menu).show_menu_on_left_click(false);
        b.on_menu_event(|app, e| match e.id().as_ref() {
            "uis-settings" => open_settings(app),
            "uis-off" => safety::turn_off(app, "tray menu"),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                open_settings(tray.app_handle());
            }
        })
        .build(app)?;
        Ok(())
    };
    if let Err(e) = build() {
        uis_restore::log::line("app", &format!("tray icon: {e}"));
    }
}

/// Smallest Settings window (logical px, the 18 px glass margin included). It
/// fits a 1920 x 1080 screen at 200 % scaling (960 x 516 logical work area)
/// and a 1366 x 768 screen at 150 %; below ~680 px wide the page shows its
/// sidebar as a rail of icons, and nothing on any page scrolls sideways.
pub const SETTINGS_MIN: (f64, f64) = (560.0, 440.0);

/// The first size: DESIGN_SPEC's 760 x 760 (plus margin), shrunk to fit the
/// main display's work area at its scaling, never below the minimum.
fn settings_size(app: &tauri::AppHandle) -> (f64, f64) {
    let want = (760.0 + 36.0, 760.0 + 36.0);
    let Ok(Some(m)) = app.primary_monitor() else { return want };
    let s = m.scale_factor().max(1.0);
    let wa = m.work_area().size;
    fit_size(want, (wa.width as f64 / s, wa.height as f64 / s))
}

fn fit_size(want: (f64, f64), room: (f64, f64)) -> (f64, f64) {
    let w = want.0.min(room.0 - 24.0).max(SETTINGS_MIN.0);
    let h = want.1.min(room.1 - 24.0).max(SETTINGS_MIN.1);
    (w, h)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn settings_fits_every_scaling() {
        // 1920 x 1080 minus a 48 px taskbar at 100, 150, 200 %.
        for (s, expect) in [(1.0, (796.0, 796.0)), (1.5, (796.0, 664.0)), (2.0, (936.0f64.min(796.0), 492.0))] {
            let room = (1920.0 / s, 1032.0 / s);
            let got = fit_size((796.0, 796.0), room);
            assert_eq!(got, expect, "scale {s}");
            assert!(got.0 <= room.0 && got.1 <= room.1, "scale {s}: window larger than the screen");
        }
        // The minimum itself fits 200 % on 1080p and 150 % on 1366 x 768.
        assert!(SETTINGS_MIN.0 <= 960.0 && SETTINGS_MIN.1 <= 516.0);
        assert!(SETTINGS_MIN.0 <= 1366.0 / 1.5 && SETTINGS_MIN.1 <= (768.0 - 48.0) / 1.5);
    }
}

/// Debug builds only: the README showcase window (views/Showcase.tsx). Its
/// pages run in demo mode: they never call Rust, so it needs no capability.
/// `query` gives w and h in physical pixels; the page is zoomed so one CSS
/// pixel is one physical pixel, for crisp pictures at any scaling.
#[cfg(debug_assertions)]
fn showcase(app: &tauri::AppHandle, query: &str) {
    // A new label each time: closing the last one finishes later.
    static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    for (label, old) in tauri::Manager::webview_windows(app) {
        if label.starts_with("showcase-") {
            let _ = old.destroy();
        }
    }
    if query == "close" {
        return;
    }
    let num = |k: &str, d: f64| query.split('&').find_map(|kv| kv.strip_prefix(&format!("{k}=")).and_then(|v| v.parse::<f64>().ok())).unwrap_or(d);
    let (w, h) = (num("w", 1600.0), num("h", 1000.0));
    let label = format!("showcase-{}", N.fetch_add(1, std::sync::atomic::Ordering::SeqCst));
    let made = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(format!("index.html?view=showcase&demo=1&{query}").into()))
        .title("Showcase")
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .resizable(false)
        .position(0.0, 0.0)
        .inner_size(100.0, 100.0)
        .build();
    match made {
        Ok(win) => {
            let s = win.scale_factor().unwrap_or(1.0);
            let _ = win.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
            let _ = win.set_zoom(1.0 / s);
            uis_restore::log::line("app", &format!("showcase open {w}x{h} (scale {s})"));
        }
        Err(e) => uis_restore::log::line("app", &format!("showcase: {e}")),
    }
}

/// Open Settings, or bring it to the front. From any thread, as often as one
/// likes: asked again before it is there, it is still one window.
///
/// Never here and now: a click in one of our pages arrives inside that web
/// view's callback, and a new web view made in there waits for ever (D-095).
pub fn open_settings(app: &tauri::AppHandle) {
    use std::sync::atomic::{AtomicBool, Ordering};
    static ASKED: AtomicBool = AtomicBool::new(false);
    if ASKED.swap(true, Ordering::SeqCst) {
        return;
    }
    config::later_on_main(app, |app| {
        settings_window(app);
        ASKED.store(false, Ordering::SeqCst);
    });
}

fn settings_window(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    // DESIGN_SPEC §7: 760 × 760, our own traffic lights, rounded corners.
    // A clear window; the page lays our native glass (glass.rs: real blur of
    // what is behind, tint, edge light, reflection, soft shadow, 22 px curve)
    // inside an 18 px margin that holds the shadow. Windows' acrylic and
    // rounding would cap the curve at 8 px, so both are off.
    let bg = tauri::window::Color(0, 0, 0, 0);
    let (w, h) = settings_size(app);
    match WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("index.html?view=settings".into()))
        .title(crate::APP_NAME)
        .inner_size(w, h)
        .min_inner_size(SETTINGS_MIN.0, SETTINGS_MIN.1)
        .decorations(false)
        .shadow(false)
        .transparent(true)
        .background_color(bg)
        .center()
        .build()
    {
        Ok(w) => {
            if let Some(h) = shell::hwnd(&w) {
                use windows::Win32::Graphics::Dwm::*;
                let pref = DWMWCP_DONOTROUND;
                unsafe {
                    let _ = DwmSetWindowAttribute(h, DWMWA_WINDOW_CORNER_PREFERENCE, &pref as *const _ as _, 4);
                }
            }
            let _ = w.set_focus();
        }
        Err(e) => uis_restore::log::line("app", &format!("cannot open Settings: {e}")),
    }
}

