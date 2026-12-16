//! UI System app entry point.

pub mod config;
pub mod monitors;
pub mod names;
pub mod shell;
pub mod tracker;

use tauri::{WebviewUrl, WebviewWindowBuilder};

pub fn run() {
    if std::env::args().any(|a| a == "--diagnose") {
        let mut d = tracker::diagnose();
        d["monitors"] = serde_json::to_value(monitors::list()).unwrap_or_default();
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
            tracker::tracker_state,
        ])
        .setup(|app| {
            tracker::start(app.handle().clone());
            shell::ensure(app.handle());
            if std::env::args().any(|a| a == "--settings") {
                open_settings(app.handle());
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running UI System");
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
