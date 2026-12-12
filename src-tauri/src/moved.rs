//! Hopsh was called Hopr until December 2026. On its first start it takes over what Hopr kept on
//! this computer: servers, keys, profiles, backups, history, and the settings of its windows.
//! Hopr's own folders are only read, so the old app still opens as it was.

use std::io;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, Runtime};

const OLD_FOLDER: &str = "app.hopr.desktop";
const OLD_DB: &str = "hopr.db";
const NEW_DB: &str = "hopsh.db";
/// The settings of the windows, in a web view's data folder.
const WINDOW_SETTINGS: [&str; 3] = ["EBWebView", "Default", "Local Storage"];

/// Before anything is opened: bring Hopr's data over, once. False: the person chose to stop.
pub fn take_over<R: Runtime>(app: &AppHandle<R>, root: &Path) -> bool {
    let old = root.with_file_name(OLD_FOLDER);
    if has_data(root) || !has_data(&old) {
        return true;
    }
    let windows = app
        .path()
        .app_local_data_dir()
        .ok()
        .map(|new| (new.with_file_name(OLD_FOLDER), new));
    loop {
        let problem = if in_use(&old) {
            "Hopr is still open. Close it first (also its icon beside the clock), so that your \
             servers and settings can come along."
                .to_owned()
        } else {
            match copy_all(&old, root, windows.as_ref()) {
                Ok(()) => return true,
                Err(e) => format!("Your data from Hopr couldn't be copied ({e})."),
            }
        };
        if !ask_again(&problem) {
            return false;
        }
    }
}

/// A folder of an older version: its files get their new names where they are.
pub fn rename_in(root: &Path) -> io::Result<()> {
    let mut dirs = vec![root.to_path_buf()];
    dirs.extend(entries(&root.join("profiles"))?);
    for dir in dirs.iter().filter(|d| d.is_dir()) {
        // The database itself last: while it has its old name, there is still work to do.
        let mut files: Vec<(PathBuf, PathBuf)> = entries(dir)?
            .into_iter()
            .filter_map(|p| {
                let rest = p.file_name()?.to_str()?.strip_prefix(OLD_DB)?.to_owned();
                Some((p, dir.join(format!("{NEW_DB}{rest}"))))
            })
            .collect();
        files.sort_by_key(|(from, _)| std::cmp::Reverse(from.as_os_str().len()));
        for p in entries(&dir.join("backups"))? {
            if p.extension().is_some_and(|x| x == "hopr") {
                files.insert(0, (p.clone(), p.with_extension("hopsh")));
            }
        }
        for (from, to) in files {
            if !to.exists() {
                std::fs::rename(from, to)?;
            }
        }
    }
    Ok(())
}

fn has_data(root: &Path) -> bool {
    [OLD_DB, NEW_DB, "profiles.json"]
        .iter()
        .any(|f| root.join(f).exists())
}

/// Whether a running Hopr has one of its profiles open.
fn in_use(old: &Path) -> bool {
    std::iter::once(old.to_path_buf())
        .chain(entries(&old.join("profiles")).unwrap_or_default())
        .any(|d| crate::instance::taken(&d))
}

fn copy_all(old: &Path, new: &Path, windows: Option<&(PathBuf, PathBuf)>) -> io::Result<()> {
    if let Some((from, to)) = windows {
        let mut settings = PathBuf::new();
        settings.extend(WINDOW_SETTINGS);
        let (from, to) = (from.join(&settings), to.join(&settings));
        if from.is_dir() && !to.exists() {
            copy_dir(&from, &to)?;
        }
    }
    // Beside its place first: a copy that was cut short never looks like the real thing.
    let part = new.with_extension("part");
    if part.exists() {
        std::fs::remove_dir_all(&part)?;
    }
    copy_dir(old, &part)?;
    rename_in(&part)?;
    std::fs::create_dir_all(new)?;
    // The database last: from then on it counts as done.
    let mut all = entries(&part)?;
    all.sort_by_key(|p| {
        p.file_name()
            .is_some_and(|n| n == NEW_DB || n == "profiles.json")
    });
    for p in all {
        if let Some(name) = p.file_name() {
            let to = new.join(name);
            if to.is_dir() {
                std::fs::remove_dir_all(&to)?;
            }
            std::fs::rename(&p, to)?;
        }
    }
    std::fs::remove_dir(&part)
}

fn entries(dir: &Path) -> io::Result<Vec<PathBuf>> {
    match std::fs::read_dir(dir) {
        Ok(all) => all.map(|e| e.map(|e| e.path())).collect(),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e),
    }
}

fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    std::fs::create_dir_all(to)?;
    for p in entries(from)? {
        let Some(name) = p.file_name() else { continue };
        if p.is_dir() {
            copy_dir(&p, &to.join(name))?;
        } else if name != crate::instance::LOCK && name != "LOCK" {
            std::fs::copy(&p, to.join(name))?;
        }
    }
    Ok(())
}

/// Before there is a window: Windows' own question. True: try again.
#[cfg(windows)]
#[allow(unsafe_code)] // Before there is a window, Windows' own message box is all there is.
fn ask_again(problem: &str) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{
        IDRETRY, MB_ICONINFORMATION, MB_RETRYCANCEL, MB_SETFOREGROUND, MessageBoxW,
    };
    use windows::core::HSTRING;
    // SAFETY: both strings outlive the call, and no owner window is passed.
    let answer = unsafe {
        MessageBoxW(
            None,
            &HSTRING::from(problem),
            &HSTRING::from("Hopsh"),
            MB_RETRYCANCEL | MB_ICONINFORMATION | MB_SETFOREGROUND,
        )
    };
    answer == IDRETRY
}
#[cfg(not(windows))]
fn ask_again(problem: &str) -> bool {
    eprintln!("hopsh: {problem}");
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put(path: PathBuf, text: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    fn read(path: PathBuf) -> String {
        std::fs::read_to_string(path).unwrap()
    }

    #[test]
    fn everything_comes_along_and_the_old_stays() {
        let base = std::env::temp_dir().join(format!("hopsh-moved-{}", uuid::Uuid::new_v4()));
        let old = base.join("roaming").join(OLD_FOLDER);
        let new = base.join("roaming").join("app.hopsh.desktop");
        let (old_web, new_web) = (base.join("local").join(OLD_FOLDER), base.join("local/new"));
        put(old.join("hopr.db"), "db");
        put(old.join("hopr.db-wal"), "wal");
        put(old.join("hopr.db.bak"), "bak");
        put(old.join("open.lock"), "");
        put(old.join("profiles.json"), "{}");
        put(old.join("backups/auto-1.hopr"), "b1");
        put(old.join("profiles/p2/hopr.db"), "db2");
        put(old.join("profiles/p2/backups/auto-2.hopr"), "b2");
        put(old.join("recordings/r.cast"), "rec");
        put(
            old_web.join("EBWebView/Default/Local Storage/leveldb/1.log"),
            "settings",
        );
        put(old_web.join("EBWebView/Default/Cache/big"), "cache");
        // A copy that was cut short, and what a first start may have made already.
        put(new.with_extension("part").join("junk"), "x");
        put(new.join("device.json"), "{}");

        assert!(has_data(&old) && !has_data(&new));
        copy_all(&old, &new, Some(&(old_web, new_web.clone()))).unwrap();

        assert_eq!(read(new.join("hopsh.db")), "db");
        assert_eq!(read(new.join("hopsh.db-wal")), "wal");
        assert_eq!(read(new.join("hopsh.db.bak")), "bak");
        assert_eq!(read(new.join("backups/auto-1.hopsh")), "b1");
        assert_eq!(read(new.join("profiles/p2/hopsh.db")), "db2");
        assert_eq!(read(new.join("profiles/p2/backups/auto-2.hopsh")), "b2");
        assert_eq!(read(new.join("recordings/r.cast")), "rec");
        let web = new_web.join("EBWebView/Default");
        assert_eq!(read(web.join("Local Storage/leveldb/1.log")), "settings");
        assert!(!web.join("Cache").exists());
        assert!(!new.join("junk").exists() && !new.with_extension("part").exists());
        // Hopr itself still opens.
        assert_eq!(read(old.join("hopr.db")), "db");
        assert_eq!(read(old.join("backups/auto-1.hopr")), "b1");
        assert!(has_data(&new));
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn a_running_hopr_is_noticed() {
        let base = std::env::temp_dir().join(format!("hopsh-held-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(base.join("profiles/p2")).unwrap();
        assert!(!in_use(&base));
        let held = crate::instance::hold(&base.join("profiles/p2"));
        assert!(held.is_some() && in_use(&base));
        drop(held);
        assert!(!in_use(&base));
        let _ = std::fs::remove_dir_all(base);
    }
}
