// No console window, in debug builds too: a console program started from
// Windows (the Run entry at sign-in, a shortcut, a test) gets a console window
// of its own, which Windows Terminal shows. The command-line modes write to the
// console they were started from (lib.rs, `attach_console`).
#![windows_subsystem = "windows"]

fn main() {
    ui_system_lib::run();
}
