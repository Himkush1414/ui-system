//! UI System app entry point.

pub mod appbar;
pub mod apps;
pub mod config;
pub mod hub;
pub mod icons;
pub mod monitors;
pub mod names;
pub mod safety;
pub mod popup;
pub mod shell;
pub mod system;
pub mod themes;
pub mod tracker;

use tauri::{WebviewUrl, WebviewWindowBuilder};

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

pub fn run() {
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
        d["recycle"] = serde_json::to_value(system::recycle::query()).unwrap_or_default();
        d["net"] = serde_json::to_value(system::net::net_state()).unwrap_or_default();
        d["wifiNetworks"] = serde_json::to_value(system::net::wifi_networks().len()).unwrap_or_default();
        println!("{}", serde_json::to_string_pretty(&d).unwrap_or_default());
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Launching UI System again opens its Settings.
            open_settings(app);
        }))
        .manage(config::Config::load())
        .invoke_handler(tauri::generate_handler![
            config::get_config,
            config::set_config,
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
            system::audio::audio_state,
            system::audio::audio_set,
            system::net::net_state,
            system::net::radio_set,
            system::net::wifi_networks,
            system::net::wifi_connect,
            system::net::wifi_disconnect,
            system::recycle::recycle_state,
            system::recycle::recycle_empty,
            safety::safety_state,
            safety::safety_restore,
            safety::safety_resume,
            tracker::tracker_state,
            icons::app_icon,
            apps::app_launch,
            apps::app_reveal,
            apps::window_activate,
            apps::window_minimize,
            apps::window_close,
            apps::pinned_defaults,
            themes::themes_list,
            ui_log,
            settings_open,
            themes::theme_asset,
        ])
        .setup(|app| {
            let autostart = std::env::args().any(|a| a == "--autostart");
            if safety::is_suspended() && !autostart {
                // Started by hand after a restore: the user wants it back.
                let _ = std::fs::remove_file(safety::suspended_marker());
                uis_restore::log::line("app", "resumed (started manually while paused)");
            }
            hub::start(app.handle().clone());
            tracker::start(app.handle().clone());
            system::audio::start();
            system::net::start();
            shell::ensure(app.handle());
            safety::start(app.handle().clone());
            if std::env::args().any(|a| a == "--settings") || safety::is_suspended() && !autostart {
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

pub fn open_settings(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let _ = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("index.html?view=settings".into()))
        .title("UI System")
        .inner_size(1040.0, 720.0)
        .min_inner_size(760.0, 560.0)
        .center()
        .build();
}
