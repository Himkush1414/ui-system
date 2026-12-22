//! The notch's quick actions that are the app's own (lib/quick.ts has the whole
//! list). A name out of this list does nothing: no command, path or address
//! ever comes from the page.

use tauri::{AppHandle, WebviewWindow};

#[derive(Debug, PartialEq, Clone, Copy)]
enum Own {
    Desktop,
    Overview,
    Screensaver,
    Restore,
}

fn own(name: &str) -> Option<Own> {
    Some(match name {
        "desktop" => Own::Desktop,
        "overview" => Own::Overview,
        "screensaver" => Own::Screensaver,
        "restore" => Own::Restore,
        _ => return None,
    })
}

/// Off the main thread: two of them make windows (D-074, D-095).
#[tauri::command(async)]
pub fn quick_do(app: AppHandle, window: WebviewWindow, name: String) -> Result<(), String> {
    let what = own(&name).ok_or("not a quick action")?;
    let dry = crate::safety::dry_apply();
    uis_restore::log::line("app", &format!("quick action: {name}{}", if dry { " (dry run: not done)" } else { "" }));
    if dry {
        return Ok(());
    }
    match what {
        Own::Desktop => crate::system::actions::show_desktop(),
        Own::Overview => crate::overview::open(&app, window.label())?,
        Own::Screensaver => {
            let c = tauri::Manager::state::<crate::config::Config>(&app).get();
            let lock = c.pointer("/overrides/hotCorners/lockSaver").and_then(|v| v.as_bool()).unwrap_or(true);
            crate::saver::open(&app, lock);
        }
        // Off first (it gives Windows back), then the app ends; on its way out
        // it restores once more.
        Own::Restore => {
            let a = app.clone();
            app.run_on_main_thread(move || {
                crate::safety::turn_off(&a, "restore asked for in the notch");
                a.exit(0);
            })
            .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_four_names_do_anything() {
        assert_eq!(own("restore"), Some(Own::Restore));
        for no in ["", "RESTORE", "cmd.exe", "powershell", "restore ", "shutdown", "module:dock"] {
            assert_eq!(own(no), None, "{no}");
        }
    }
}
