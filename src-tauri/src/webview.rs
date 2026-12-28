//! The web views' shared settings: where WebView2 keeps its data and how much cache it may
//! use. Every Hopsh window must be built with the same values (WebView2 refuses to mix
//! settings in one data folder).

use std::path::{Path, PathBuf};

use tauri::window::Color;
use tauri::{AppHandle, Manager, Runtime, WebviewWindowBuilder};

/// The Hopsh theme's window (`surface-1`) in light and dark: what shows until the page is drawn.
const LIGHT: Color = Color(0xf3, 0xf3, 0xf0, 0xff);
const DARK: Color = Color(0x08, 0x0a, 0x08, 0xff);

/// Whether the system is set to light for apps.
#[cfg(windows)]
fn system_light() -> bool {
    use winreg::RegKey;
    use winreg::enums::HKEY_CURRENT_USER;
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|k| k.get_value::<u32, _>("AppsUseLightTheme"))
        .is_ok_and(|v| v == 1)
}
#[cfg(not(windows))]
fn system_light() -> bool {
    crate::system::light().unwrap_or(false)
}

/// WebView2's own defaults (no mini menu, no SmartScreen on local pages), plus a 32 MiB
/// limit on the HTTP cache: Hopsh's pages ship inside the app, so a big cache buys nothing.
const BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disk-cache-size=33554432";

/// Caches WebView2 rebuilds on its own; cleared when the app version changes, since they
/// only hold copies of the previous version's pages.
const CACHES: [&str; 3] = ["Cache", "Code Cache", "GPUCache"];

/// Where the web views keep their data: dev builds use their own folder, so the many
/// separate files the dev server serves never fill the installed app's cache.
/// A custom data folder keeps its web data with it, away from the installed app's.
pub fn data_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    if let Some(root) = std::env::var_os("HOPSH_DATA_DIR") {
        return Some(PathBuf::from(root).join("webview"));
    }
    let base = app.path().app_local_data_dir().ok()?;
    Some(if cfg!(debug_assertions) {
        base.join("dev")
    } else {
        base
    })
}

/// Apply the shared settings to a window being built.
pub fn apply<'a, R: Runtime, M: Manager<R>>(
    b: WebviewWindowBuilder<'a, R, M>,
    app: &AppHandle<R>,
) -> WebviewWindowBuilder<'a, R, M> {
    let b = b
        .additional_browser_args(BROWSER_ARGS)
        .background_color(if system_light() { LIGHT } else { DARK });
    let b = frame(b);
    // A Mac knows stores, not folders: test copies and dev builds get their own.
    #[cfg(target_os = "macos")]
    let b = match store() {
        Some(id) => b.data_store_identifier(id),
        None => b,
    };
    match data_dir(app) {
        Some(dir) => b.data_directory(dir),
        None => b,
    }
}

/// Hopsh draws the top of its windows itself.
#[cfg(not(target_os = "macos"))]
fn frame<'a, R: Runtime, M: Manager<R>>(
    b: WebviewWindowBuilder<'a, R, M>,
) -> WebviewWindowBuilder<'a, R, M> {
    b.decorations(false)
}

/// A Mac keeps its own round buttons (the page leaves room for them: `--wl` in the styles), its
/// rounded corners and its full screen.
#[cfg(target_os = "macos")]
fn frame<'a, R: Runtime, M: Manager<R>>(
    b: WebviewWindowBuilder<'a, R, M>,
) -> WebviewWindowBuilder<'a, R, M> {
    b.decorations(true)
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(14.0, 38.0))
}

/// The store of this copy; the installed Hopsh has the usual one.
#[cfg(target_os = "macos")]
fn store() -> Option<[u8; 16]> {
    // The scope is a fingerprint of 16 letters.
    if let Some(scope) = crate::state::keychain::scope() {
        return scope.as_bytes().try_into().ok();
    }
    cfg!(debug_assertions).then_some(*b"hopsh-dev-build!")
}

/// At start-up, before any window: a new app version drops the old version's caches.
pub fn clear_stale_caches<R: Runtime>(app: &AppHandle<R>) {
    if let Some(dir) = data_dir(app) {
        clear_if_new_version(&dir, env!("CARGO_PKG_VERSION"));
    }
}

fn clear_if_new_version(dir: &Path, version: &str) {
    let marker = dir.join("hopsh-cache-version");
    if std::fs::read_to_string(&marker).is_ok_and(|v| v.trim() == version) {
        return;
    }
    let profile = dir.join("EBWebView").join("Default");
    for name in CACHES {
        let _ = std::fs::remove_dir_all(profile.join(name));
    }
    let _ = std::fs::create_dir_all(dir);
    let _ = std::fs::write(&marker, version);
}

#[cfg(test)]
mod tests {
    use super::clear_if_new_version;

    #[test]
    fn a_new_version_clears_the_caches_once() {
        let dir = std::env::temp_dir().join(format!("hopsh-wv-{}", uuid::Uuid::new_v4().simple()));
        let cache = dir.join("EBWebView").join("Default").join("Code Cache");
        let keep = dir.join("EBWebView").join("Default").join("Local Storage");
        for d in [&cache, &keep] {
            std::fs::create_dir_all(d).unwrap();
        }
        clear_if_new_version(&dir, "1.0.0");
        assert!(!cache.exists(), "old cache cleared");
        assert!(keep.exists(), "settings kept");

        std::fs::create_dir_all(&cache).unwrap();
        clear_if_new_version(&dir, "1.0.0");
        assert!(cache.exists(), "same version: nothing cleared");

        clear_if_new_version(&dir, "1.0.1");
        assert!(!cache.exists(), "next version clears again");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
