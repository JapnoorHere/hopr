//! What a Mac or a Linux desktop needs that Windows doesn't: settings made before the first
//! window opens, and questions about the desktop Hopsh runs on.

/// The very first thing the program does: these are read while the window library starts.
pub fn before_start() {
    #[cfg(target_os = "linux")]
    linux::graphics();
    #[cfg(target_os = "macos")]
    mac::environment();
}

/// Set an environment variable of this process.
#[cfg(not(windows))]
#[allow(unsafe_code)] // Changing the environment is unsafe while other threads read it.
fn set_env(key: &str, value: &str) {
    // SAFETY: only called from `before_start`, when the program has a single thread.
    unsafe { std::env::set_var(key, value) };
}

/// Only this user may look into the folder. Windows' own folders for apps already are so.
pub fn keep_private(dir: &std::path::Path) -> std::io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
    }
    let _ = dir;
    Ok(())
}

/// Others on this computer can read the file. `ssh` refuses such a key.
pub fn others_can_read(file: &std::path::Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::metadata(file).is_ok_and(|m| m.permissions().mode() & 0o077 != 0)
    }
    #[cfg(not(unix))]
    {
        let _ = file;
        false
    }
}

/// The desktop is a Wayland one: apps can't see keys pressed in other apps there.
pub fn wayland_desktop() -> bool {
    cfg!(target_os = "linux")
        && (std::env::var_os("WAYLAND_DISPLAY").is_some_and(|v| !v.is_empty())
            || std::env::var("XDG_SESSION_TYPE").is_ok_and(|v| v == "wayland"))
}

/// Our windows are Wayland ones: they don't know where they are, and can't be put anywhere.
pub fn wayland_windows() -> bool {
    wayland_desktop() && !std::env::var("GDK_BACKEND").is_ok_and(|v| v.starts_with("x11"))
}

/// Whether this desktop shows tray icons. Plain GNOME doesn't.
pub fn has_tray() -> bool {
    #[cfg(target_os = "linux")]
    return linux::has_tray();
    #[cfg(not(target_os = "linux"))]
    true
}

/// Whether the system is set to light, for the first moment of a window. None: it doesn't say.
#[cfg(not(windows))]
pub fn light() -> Option<bool> {
    #[cfg(target_os = "macos")]
    return Some(mac::light());
    #[cfg(not(target_os = "macos"))]
    linux::light()
}

/// What to type in the system's own shortcut settings to open the quick terminal.
pub fn quick_command() -> String {
    let own = std::env::var("APPIMAGE").ok().or_else(|| {
        let exe = std::env::current_exe().ok()?;
        // Installed from a package: it is on everybody's PATH.
        let packaged = exe.parent() == Some(std::path::Path::new("/usr/bin"));
        Some(if packaged {
            exe.file_name()?.to_string_lossy().into_owned()
        } else {
            exe.to_string_lossy().into_owned()
        })
    });
    let own = own.unwrap_or_else(|| "hopsh".into());
    let own = if own.contains(' ') {
        format!("\"{own}\"")
    } else {
        own
    };
    format!("{own} {}", crate::platform::QUICK_ARG)
}

#[cfg(target_os = "linux")]
mod linux {
    use std::sync::mpsc;
    use std::time::Duration;

    use zbus::blocking::{Connection, Proxy};

    /// The web view stays blank (or closes the app) on NVIDIA's driver, for a different reason on
    /// each kind of desktop. Turn off just the part that breaks, and only there. Whoever set
    /// these already knows better.
    pub(super) fn graphics() {
        if !std::path::Path::new("/proc/driver/nvidia/version").exists() {
            return;
        }
        let key = if super::wayland_windows() {
            "__NV_DISABLE_EXPLICIT_SYNC"
        } else {
            "WEBKIT_DISABLE_DMABUF_RENDERER"
        };
        if std::env::var_os(key).is_none() {
            super::set_env(key, "1");
        }
    }

    /// Ask the desktop something, on a thread of its own (the answer may need an event loop) and
    /// not for long: a window waits for it.
    fn ask<T: Send + 'static>(
        f: impl FnOnce(&Connection) -> Option<T> + Send + 'static,
    ) -> Option<T> {
        let (tx, rx) = mpsc::sync_channel(1);
        std::thread::spawn(move || {
            let _ = tx.send(Connection::session().ok().and_then(|c| f(&c)));
        });
        rx.recv_timeout(Duration::from_millis(400)).ok().flatten()
    }

    pub(super) fn has_tray() -> bool {
        ask(|c| {
            Proxy::new(
                c,
                "org.freedesktop.DBus",
                "/org/freedesktop/DBus",
                "org.freedesktop.DBus",
            )
            .ok()?
            .call::<_, _, bool>("NameHasOwner", &("org.kde.StatusNotifierWatcher",))
            .ok()
        })
        .unwrap_or(false)
    }

    pub(super) fn light() -> Option<bool> {
        ask(|c| {
            let answer: zbus::zvariant::OwnedValue = Proxy::new(
                c,
                "org.freedesktop.portal.Desktop",
                "/org/freedesktop/portal/desktop",
                "org.freedesktop.portal.Settings",
            )
            .ok()?
            .call("ReadOne", &("org.freedesktop.appearance", "color-scheme"))
            .ok()?;
            // 1 is dark, 2 light, 0 no wish: what apps show then is light.
            u32::try_from(answer).ok().map(|v| v != 1)
        })
    }
}

#[cfg(target_os = "macos")]
mod mac {
    use objc2_foundation::{NSLocale, NSUserDefaults, ns_string};

    pub(super) fn light() -> bool {
        // Only there while dark is on.
        NSUserDefaults::standardUserDefaults()
            .stringForKey(ns_string!("AppleInterfaceStyle"))
            .is_none()
    }

    /// Opened from the Dock an app gets no language and a short PATH. Without the first, programs
    /// in the terminal can't show accents; without the second, jump commands don't find what
    /// Homebrew installed.
    pub(super) fn environment() {
        let set = |k: &str| std::env::var_os(k).is_some_and(|v| !v.is_empty());
        if !["LANG", "LC_ALL", "LC_CTYPE"].into_iter().any(set) {
            super::set_env("LANG", &language());
        }
        let path = std::env::var("PATH").unwrap_or_else(|_| "/usr/bin:/bin:/usr/sbin:/sbin".into());
        let mut dirs: Vec<&str> = path.split(':').filter(|d| !d.is_empty()).collect();
        for dir in ["/usr/local/bin", "/opt/homebrew/bin"] {
            if !dirs.contains(&dir) && std::path::Path::new(dir).is_dir() {
                dirs.insert(0, dir);
            }
        }
        super::set_env("PATH", &dirs.join(":"));
    }

    /// "de_DE.UTF-8", if the system knows that one: an English Mac in Germany says "en_DE".
    fn language() -> String {
        // Like "de_DE", "zh-Hans_CN" or "en_US@calendar=japanese".
        let id = NSLocale::currentLocale().localeIdentifier().to_string();
        let id = id.split('@').next().unwrap_or_default();
        let language = id.split(['-', '_']).next().unwrap_or_default();
        let country = id.rsplit_once('_').map_or("", |(_, c)| c);
        let own = format!("{language}_{country}.UTF-8");
        if std::path::Path::new("/usr/share/locale")
            .join(&own)
            .is_dir()
        {
            own
        } else {
            "en_US.UTF-8".into()
        }
    }
}
