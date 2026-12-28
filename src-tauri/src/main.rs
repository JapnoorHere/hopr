// No console window on Windows, dev builds included (their logs still reach `pnpm tauri dev`,
// which pipes them). Do not remove.
#![windows_subsystem = "windows"]

fn main() {
    hopsh_lib::before_start();
    hopsh_lib::run();
}
