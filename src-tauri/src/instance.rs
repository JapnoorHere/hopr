//! Copies of Hopsh running side by side. The first one has the tray icon and the global hotkey.
//! `hopsh --profile <id>` is one more, with only that profile in it, so two profiles can be open
//! at once. A file lock on the profile's folder keeps two copies out of the same data.

use std::fs::{File, OpenOptions};
use std::path::Path;
use std::sync::OnceLock;
use std::time::Duration;

const PROFILE_ARG: &str = "--profile";
pub const LOCK: &str = "open.lock";

fn profile_arg(args: impl IntoIterator<Item = String>) -> Option<String> {
    let mut args = args.into_iter().skip_while(|a| a != PROFILE_ARG).skip(1);
    args.next().filter(|id| crate::profiles::valid_id(id))
}

/// The one profile this copy was started for; none for the first copy.
pub fn side() -> Option<&'static str> {
    static SIDE: OnceLock<Option<String>> = OnceLock::new();
    SIDE.get_or_init(|| profile_arg(std::env::args()))
        .as_deref()
}

/// Take a profile's folder for this copy. None: another copy has it. The lock lasts as long as
/// the file is kept, and goes by itself if Hopsh crashes.
pub fn hold(dir: &Path) -> Option<File> {
    std::fs::create_dir_all(dir).ok()?;
    let file = OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join(LOCK))
        .ok()?;
    file.try_lock().ok().map(|()| file)
}

/// Whether a copy has this folder now. Nothing is made there.
pub fn taken(dir: &Path) -> bool {
    dir.join(LOCK).is_file() && hold(dir).is_none()
}

/// Like `hold`, waiting a moment: after a restart the copy before this one may still be closing.
pub fn hold_soon(dir: &Path) -> Option<File> {
    for _ in 0..20 {
        if let Some(file) = hold(dir) {
            return Some(file);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    None
}

/// Start another copy with one profile in it.
pub fn start(id: &str) -> std::io::Result<()> {
    std::process::Command::new(std::env::current_exe()?)
        .args([PROFILE_ARG, id])
        .spawn()
        .map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_folder_is_held_by_one_at_a_time() {
        let dir = std::env::temp_dir().join(format!("hopsh-lock-{}", uuid::Uuid::new_v4()));
        let first = hold(&dir);
        assert!(first.is_some());
        assert!(hold(&dir).is_none());
        drop(first);
        assert!(hold(&dir).is_some());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn only_a_real_profile_id_counts() {
        let args = |a: &[&str]| profile_arg(a.iter().map(|s| (*s).to_owned()));
        assert_eq!(
            args(&["hopsh", "--profile", "default"]).as_deref(),
            Some("default")
        );
        assert_eq!(args(&["hopsh", "--profile", "../up"]), None);
        assert_eq!(args(&["hopsh", "--profile"]), None);
        assert_eq!(args(&["hopsh", "default"]), None);
    }
}
