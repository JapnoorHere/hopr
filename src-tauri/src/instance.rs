//! A file lock on a profile's folder: two copies of Hopsh never write to the same data. Copies
//! run side by side only from their own data folders (tests, portable installs) or dev builds.

use std::fs::{File, OpenOptions};
use std::path::Path;
use std::time::Duration;

pub const LOCK: &str = "open.lock";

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
}
