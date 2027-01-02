//! Opening something from outside: `hopsh ssh web-01`, `hopsh --here C:\work` and "Open in Hopsh"
//! on a folder in Explorer.

use std::path::Path;
use std::sync::Mutex;

use hopsh_core::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_specta::Event;

/// `hopsh --here <folder>`.
const HERE_ARG: &str = "--here";

/// What was asked for on the command line.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LaunchAsk {
    /// A terminal in this folder.
    Folder {
        /// Absolute path.
        path: String,
    },
    /// A connection: a saved host's name, or `user@host:port`.
    Ssh {
        /// As typed.
        target: String,
    },
}

/// Something is waiting to be opened (see `launch_take`).
#[derive(Clone, Serialize, Deserialize, Type, Event)]
pub struct LaunchEvent;

/// Asks not yet picked up by a window (Hopsh may still be starting, or locked).
#[derive(Default)]
pub struct Launches(Mutex<Vec<LaunchAsk>>);

/// Read a command line (without the program itself). `cwd` is where it was typed.
fn parse(args: &[String], cwd: &Path) -> Option<LaunchAsk> {
    let mut args = args.iter().map(String::as_str);
    match args.next()? {
        "ssh" => Some(LaunchAsk::Ssh {
            target: args.next()?.to_owned(),
        }),
        HERE_ARG => {
            let raw = args.next().unwrap_or(".");
            // Explorer's command ends in a dot, so a drive's trailing backslash ("C:\") can't
            // escape the closing quote; folder names never end in one.
            let raw = match raw.strip_suffix('.') {
                Some(path) if cfg!(windows) && !path.is_empty() && raw != ".." => path,
                _ => raw,
            };
            let path = if raw == "." {
                cwd.to_owned()
            } else {
                cwd.join(raw)
            };
            path.is_dir().then(|| LaunchAsk::Folder {
                path: path.to_string_lossy().into_owned(),
            })
        }
        // `hopsh .`, `hopsh src`
        other => (!other.starts_with('-') && cwd.join(other).is_dir())
            .then(|| parse(&[HERE_ARG.to_owned(), other.to_owned()], cwd))
            .flatten(),
    }
}

/// Note what this command line asks for. True when it asked for something.
pub fn ask(app: &AppHandle, args: &[String], cwd: &Path) -> bool {
    let Some(ask) = parse(args.get(1..).unwrap_or_default(), cwd) else {
        return false;
    };
    if let Ok(mut list) = app.state::<Launches>().0.lock() {
        list.push(ask);
    }
    // The profile used last opens it.
    if let Some(room) = crate::rooms::rooms(app).front_room() {
        room.tell(&LaunchEvent);
    }
    true
}

/// Take what is waiting to be opened (a window that can open it asks).
#[tauri::command]
#[specta::specta]
pub fn launch_take(room: crate::rooms::Ctx, launches: State<'_, Launches>) -> Vec<LaunchAsk> {
    if crate::rooms::rooms(room.handle()).front() != room.id {
        return Vec::new();
    }
    launches
        .0
        .lock()
        .map(|mut l| std::mem::take(&mut *l))
        .unwrap_or_default()
}

/// How Hopsh can be opened from outside.
#[derive(Serialize, Type, Default)]
#[serde(rename_all = "camelCase")]
pub struct Outside {
    /// This system can do it at all.
    pub supported: bool,
    /// "Open in Hopsh" is on folders in Explorer.
    pub explorer: bool,
    /// The `hopsh` command works in terminals.
    pub command: bool,
}

/// What is set up now.
#[tauri::command]
#[specta::specta]
pub fn outside_get() -> Outside {
    system::get()
}

/// Add or remove "Open in Hopsh" on folders in Explorer (for this user only).
#[tauri::command]
#[specta::specta]
pub fn outside_set_explorer(on: bool) -> Result<(), AppError> {
    system::set_explorer(on)
}

/// Add or remove the `hopsh` command (for this user only).
#[tauri::command]
#[specta::specta]
pub fn outside_set_command(on: bool) -> Result<(), AppError> {
    system::set_command(on)
}

#[cfg(windows)]
mod system {
    use std::path::PathBuf;

    use hopsh_core::AppError;
    use winreg::RegKey;
    use winreg::enums::HKEY_CURRENT_USER;

    use super::{HERE_ARG, Outside};

    /// Test builds use their own names, so they never touch what an installed Hopsh set up.
    const NAME: &str = if cfg!(debug_assertions) {
        "HopshDev"
    } else {
        "Hopsh"
    };
    const LABEL: &str = if cfg!(debug_assertions) {
        "Open in Hopsh (dev)"
    } else {
        "Open in Hopsh"
    };
    /// A folder itself, and the empty space inside an open one.
    const PLACES: [&str; 2] = [
        "Software\\Classes\\Directory\\shell",
        "Software\\Classes\\Directory\\Background\\shell",
    ];

    fn failed(e: impl std::fmt::Display) -> AppError {
        AppError::internal("Windows didn't allow the change", e)
    }

    /// `hopsh.cmd` in the folder Windows keeps on every user's PATH for app commands.
    fn shim() -> Option<PathBuf> {
        let base = PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
        let dir = base.join("Microsoft").join("WindowsApps");
        dir.is_dir()
            .then(|| dir.join(format!("{}.cmd", NAME.to_lowercase())))
    }

    pub(super) fn get() -> Outside {
        let user = RegKey::predef(HKEY_CURRENT_USER);
        Outside {
            supported: true,
            explorer: PLACES
                .iter()
                .all(|p| user.open_subkey(format!("{p}\\{NAME}")).is_ok()),
            command: shim().is_some_and(|p| p.is_file()),
        }
    }

    pub(super) fn set_explorer(on: bool) -> Result<(), AppError> {
        let user = RegKey::predef(HKEY_CURRENT_USER);
        let exe = std::env::current_exe().map_err(failed)?;
        let exe = exe.display();
        for place in PLACES {
            let path = format!("{place}\\{NAME}");
            if !on {
                if user.open_subkey(&path).is_ok() {
                    user.delete_subkey_all(&path).map_err(failed)?;
                }
                continue;
            }
            let (key, _) = user.create_subkey(&path).map_err(failed)?;
            key.set_value("", &LABEL).map_err(failed)?;
            key.set_value("Icon", &format!("\"{exe}\",0"))
                .map_err(failed)?;
            let (command, _) = key.create_subkey("command").map_err(failed)?;
            command
                .set_value("", &format!("\"{exe}\" {HERE_ARG} \"%V.\""))
                .map_err(failed)?;
        }
        Ok(())
    }

    pub(super) fn set_command(on: bool) -> Result<(), AppError> {
        let shim = shim().ok_or_else(|| {
            AppError::invalid("This Windows account has no folder for app commands")
        })?;
        if on {
            let exe = std::env::current_exe().map_err(failed)?;
            let script = format!("@start \"\" \"{}\" %*\r\n", exe.display());
            std::fs::write(&shim, script).map_err(failed)
        } else if shim.is_file() {
            std::fs::remove_file(&shim).map_err(failed)
        } else {
            Ok(())
        }
    }
}

#[cfg(not(windows))]
mod system {
    use hopsh_core::AppError;

    use super::Outside;

    pub(super) fn get() -> Outside {
        Outside::default()
    }

    pub(super) fn set_explorer(_on: bool) -> Result<(), AppError> {
        Err(AppError::invalid("Only on Windows for now"))
    }

    pub(super) fn set_command(_on: bool) -> Result<(), AppError> {
        Err(AppError::invalid("Only on Windows for now"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(args: &[&str]) -> Option<LaunchAsk> {
        let args: Vec<String> = args.iter().map(|s| (*s).to_owned()).collect();
        parse(&args, &std::env::temp_dir())
    }

    #[test]
    fn reads_what_to_open() {
        assert_eq!(
            read(&["ssh", "deploy@web-01:2222"]),
            Some(LaunchAsk::Ssh {
                target: "deploy@web-01:2222".into()
            })
        );
        let here = Some(LaunchAsk::Folder {
            path: std::env::temp_dir().to_string_lossy().into_owned(),
        });
        assert_eq!(read(&["--here"]), here);
        assert_eq!(read(&["--here", "."]), here);
        assert_eq!(read(&["--here", "no-such-folder-here"]), None);
        assert_eq!(read(&["."]), here);
        assert_eq!(read(&["no-such-folder-here"]), None);
        assert_eq!(read(&["ssh"]), None);
        assert_eq!(read(&["--quick"]), None);
        assert_eq!(read(&[]), None);
    }

    #[cfg(windows)]
    #[test]
    fn explorer_paths_lose_their_guard_dot() {
        let dir = std::env::temp_dir().to_string_lossy().into_owned();
        assert_eq!(
            read(&["--here", &format!("{dir}.")]),
            Some(LaunchAsk::Folder { path: dir })
        );
    }
}
