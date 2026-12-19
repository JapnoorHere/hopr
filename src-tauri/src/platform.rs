//! Desktop integration (U5, T18): tray menu, close-to-tray, the global quick-terminal
//! hotkey and its window, and torn-off tab windows.

use std::collections::HashMap;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use hopr_core::AppError;
use hopr_core::hotkey::to_accelerator;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window,
    WindowEvent, Wry,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_specta::Event;

use crate::device::Device;
use crate::state::{AppState, VaultLockedEvent};
use crate::winmgr;

/// Settings key: closing the main window keeps Hopr in the tray.
pub const CLOSE_TO_TRAY_KEY: &str = "app.close_to_tray";
/// Settings key: global quick-terminal hotkey ("" = off).
pub const HOTKEY_KEY: &str = "app.quick_hotkey";
/// Default quick-terminal hotkey (HOPR_PLAN §11).
pub const HOTKEY_DEFAULT: &str = "Ctrl+`";

const QUICK: &str = "quick";
/// `hopr --quick` opens only the quick terminal; Hopr itself opens from its "Open Hopr" button.
pub const QUICK_ARG: &str = "--quick";
/// The quick terminal's taskbar identity: its own button, pinnable apart from Hopr.
#[cfg(windows)]
const QUICK_APP_ID: &str = "app.hopr.desktop.quick";

/// Whether this run was started as the quick terminal alone.
pub fn quick_mode() -> bool {
    std::env::args().any(|a| a == QUICK_ARG)
}
const TRAY_ID: &str = "hopr";

/// Window-integration state.
pub struct Platform {
    close_to_tray: AtomicBool,
    hotkey: Mutex<String>,
    opening_main: Mutex<Option<String>>,
    pending_tray: Mutex<HashMap<String, Vec<String>>>,
    opening_quick: AtomicBool,
    main_closed: AtomicBool,
}

impl Platform {
    pub fn new(close_to_tray: bool, hotkey: String) -> Self {
        Self {
            close_to_tray: AtomicBool::new(close_to_tray),
            hotkey: Mutex::new(hotkey),
            opening_main: Mutex::new(None),
            pending_tray: Mutex::new(HashMap::new()),
            opening_quick: AtomicBool::new(false),
            main_closed: AtomicBool::new(false),
        }
    }
}

fn show_quick(w: &WebviewWindow) {
    winmgr::bring_up(w);
}

/// A host listed under "Recent hosts" in the tray.
#[derive(Serialize, Deserialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct TrayHost {
    /// Host id.
    pub id: String,
    /// Label.
    pub label: String,
}

/// The user picked a host in the tray menu.
#[derive(Serialize, Deserialize, Clone, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct TrayConnectEvent {
    /// Host id.
    pub host_id: String,
}

/// Desktop preferences shown in Settings.
#[derive(Serialize, Deserialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct DesktopPrefs {
    /// Closing the window keeps Hopr running in the tray.
    pub close_to_tray: bool,
    /// Global quick-terminal hotkey ("" = off).
    pub quick_hotkey: String,
}

fn internal(e: impl std::fmt::Display) -> AppError {
    AppError::internal("Window operation failed", e)
}

fn register_hotkey(app: &AppHandle, chord: &str) -> Result<(), AppError> {
    if chord.is_empty() {
        return Ok(());
    }
    let accel = to_accelerator(chord)
        .ok_or_else(|| AppError::invalid("Use a modifier plus a key, like Ctrl+`"))?;
    let shortcut = Shortcut::from_str(&accel)
        .map_err(|_| AppError::invalid("That key can't be a global hotkey"))?;
    app.global_shortcut().register(shortcut).map_err(|e| {
        AppError::invalid("Another app already uses that hotkey").with_detail(e.to_string())
    })
}

/// Called at startup: register the saved hotkey (a failure only logs).
pub fn init_hotkey(app: &AppHandle) {
    let chord = app
        .state::<Platform>()
        .hotkey
        .lock()
        .map(|h| h.clone())
        .unwrap_or_default();
    if let Err(e) = register_hotkey(app, &chord) {
        eprintln!(
            "hopr: quick-terminal hotkey {chord} not registered: {}",
            e.message
        );
    }
}

/// Global-shortcut handler: the only registered shortcut toggles the quick terminal.
pub fn on_shortcut(app: &AppHandle, state: ShortcutState) {
    if state == ShortcutState::Pressed {
        toggle_quick(app);
    }
}

/// Bring the quick terminal to the front (opening it on first use), or hide it when it is
/// already in front. It is an ordinary window: it stays open when another window is clicked.
pub fn toggle_quick(app: &AppHandle) {
    if let Some(w) = winmgr::window_here(app, |label| {
        winmgr::is_quick(label) && !label.starts_with("quick-tab-")
    }) {
        let in_front = w.is_visible().unwrap_or(false)
            && !w.is_minimized().unwrap_or(false)
            && w.is_focused().unwrap_or(false);
        if in_front {
            let _ = w.hide();
            return;
        }
    }
    open_quick(app);
}

/// Bring the quick terminal to the front, opening it if it isn't open. With quick
/// terminals open only on other virtual desktops, a new one opens on this desktop.
pub fn open_quick(app: &AppHandle) {
    if let Some(w) = winmgr::window_here(app, |label| {
        winmgr::is_quick(label) && !label.starts_with("quick-tab-")
    }) {
        show_quick(&w);
        return;
    }
    if app
        .state::<Platform>()
        .opening_quick
        .swap(true, Ordering::AcqRel)
    {
        return;
    }
    let label = if app.get_webview_window(QUICK).is_some() {
        format!(
            "{QUICK}-{}",
            &uuid::Uuid::new_v4().simple().to_string()[..8]
        )
    } else {
        QUICK.to_owned()
    };
    // Built off the event-loop thread: the hotkey handler runs on it, and creating a
    // window there would wait on itself.
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let b = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()));
        let built = crate::webview::apply(b, &app)
            .title("Hopr quick terminal")
            .inner_size(900.0, 520.0)
            .min_inner_size(480.0, 280.0)
            .center()
            .decorations(false)
            .visible(false)
            .build();
        app.state::<Platform>()
            .opening_quick
            .store(false, Ordering::Release);
        match built {
            Ok(w) => {
                #[cfg(windows)]
                {
                    let tagged = w.clone();
                    let _ = w.run_on_main_thread(move || set_quick_taskbar_identity(&tagged));
                }
                show_quick(&w);
            }
            Err(e) => eprintln!("hopr: quick terminal window failed: {e}"),
        }
    });
}

/// Give the quick terminal its own taskbar button: pinning it relaunches `hopr --quick`,
/// which opens only the terminal. Runs on the main thread (the property store needs COM).
#[cfg(windows)]
#[allow(unsafe_code)] // Win32 property store: the one place Hopr needs unsafe (CODING-STANDARDS).
pub(crate) fn set_quick_taskbar_identity(w: &WebviewWindow) {
    use windows::Win32::Foundation::{HWND, PROPERTYKEY};
    use windows::Win32::Storage::EnhancedStorage::{
        PKEY_AppUserModel_ID, PKEY_AppUserModel_RelaunchCommand,
        PKEY_AppUserModel_RelaunchDisplayNameResource, PKEY_AppUserModel_RelaunchIconResource,
    };
    use windows::Win32::System::Com::StructuredStorage::{PROPVARIANT, PropVariantClear};
    use windows::Win32::System::Variant::VT_LPWSTR;
    use windows::Win32::UI::Shell::PropertiesSystem::{
        IPropertyStore, SHGetPropertyStoreForWindow,
    };
    use windows::Win32::UI::Shell::SHStrDupW;
    use windows::core::HSTRING;

    let (Ok(hwnd), Ok(exe)) = (w.hwnd(), std::env::current_exe()) else {
        return;
    };
    let exe = exe.display().to_string();
    // The relaunch details first: the taskbar reads them when the id is set.
    let props: [(PROPERTYKEY, String); 4] = [
        (
            PKEY_AppUserModel_RelaunchCommand,
            format!("\"{exe}\" {QUICK_ARG}"),
        ),
        (
            PKEY_AppUserModel_RelaunchDisplayNameResource,
            "Hopr quick terminal".to_owned(),
        ),
        (PKEY_AppUserModel_RelaunchIconResource, format!("{exe},0")),
        (PKEY_AppUserModel_ID, QUICK_APP_ID.to_owned()),
    ];
    // SAFETY: the window handle is live (we're on its thread); each PROPVARIANT owns a
    // CoTaskMem string from SHStrDupW and is cleared after the store has copied it.
    unsafe {
        let Ok(store) = SHGetPropertyStoreForWindow::<IPropertyStore>(HWND(hwnd.0)) else {
            return;
        };
        for (key, value) in props {
            let Ok(text) = SHStrDupW(&HSTRING::from(value)) else {
                return;
            };
            let mut pv = PROPVARIANT::default();
            (*pv.Anonymous.Anonymous).vt = VT_LPWSTR;
            (*pv.Anonymous.Anonymous).Anonymous.pwszVal = text;
            if let Err(e) = store.SetValue(&key, &pv) {
                eprintln!("hopr: quick terminal taskbar identity: {e}");
            }
            let _ = PropVariantClear(&mut pv);
        }
        let _ = store.Commit();
    }
}

/// Bring the main window back (from the tray or the quick terminal), opening it if this run
/// started as the quick terminal alone.
pub fn show_main(app: &AppHandle) {
    show_main_with_host(app, None);
}

fn show_main_with_host(app: &AppHandle, host: Option<&str>) {
    let platform = app.state::<Platform>();
    if let Some(w) = winmgr::window_here(app, |label| {
        winmgr::is_app(label) && !label.starts_with("tab-")
    }) {
        if w.label() == "main" {
            platform.main_closed.store(false, Ordering::Relaxed);
        }
        queue_tray_host(&platform, w.label(), host);
        winmgr::bring_up(&w);
        if let Some(host_id) = host {
            let _ = TrayConnectEvent {
                host_id: host_id.to_owned(),
            }
            .emit_to(app, w.label());
        }
        return;
    }
    let Ok(mut opening) = platform.opening_main.lock() else {
        return;
    };
    if let Some(label) = opening.as_deref() {
        queue_tray_host(&platform, label, host);
        return;
    }
    let config = if app.get_webview_window("main").is_none() {
        app.config()
            .app
            .windows
            .iter()
            .find(|w| w.label == "main")
            .cloned()
    } else {
        None
    };
    let label = config
        .as_ref()
        .map(|w| w.label.clone())
        .unwrap_or_else(|| winmgr::new_label("win"));
    queue_tray_host(&platform, &label, host);
    *opening = Some(label.clone());
    drop(opening);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let built = if let Some(config) = config {
            WebviewWindowBuilder::from_config(&app, &config)
                .and_then(|b| crate::webview::apply(b, &app).build())
                .inspect(|w| winmgr::show_when_painted(w.clone()))
                .map_err(internal)
        } else {
            winmgr::build_window(&app, &label, None).await
        };
        let platform = app.state::<Platform>();
        if let Ok(mut opening) = platform.opening_main.lock() {
            *opening = None;
        }
        if let Err(e) = built {
            if let Ok(mut pending) = platform.pending_tray.lock() {
                pending.remove(&label);
            }
            eprintln!("hopr: window failed: {e}");
        }
    });
}

fn queue_tray_host(platform: &Platform, label: &str, host: Option<&str>) {
    if let Some(host) = host
        && let Ok(mut pending) = platform.pending_tray.lock()
    {
        pending
            .entry(label.to_owned())
            .or_default()
            .push(host.to_owned());
    }
}

/// Host connections requested from the tray for this window.
#[tauri::command]
#[specta::specta]
pub fn tray_hosts_take(window: WebviewWindow, platform: State<'_, Platform>) -> Vec<String> {
    platform
        .pending_tray
        .lock()
        .ok()
        .and_then(|mut pending| pending.remove(window.label()))
        .unwrap_or_default()
}

/// Hopr was launched again while running: bring up what that launch asked for, here.
pub fn on_second_instance(app: &AppHandle, args: &[String]) {
    if args.iter().any(|a| a == QUICK_ARG) {
        open_quick(app);
    } else {
        show_main(app);
    }
}

fn build_menu(app: &AppHandle, recent: &[TrayHost]) -> tauri::Result<Menu<Wry>> {
    let show = MenuItem::with_id(app, "show", "Show Hopr", true, None::<&str>)?;
    let new = MenuItem::with_id(app, "new", "New Hopr window", true, None::<&str>)?;
    let quick = MenuItem::with_id(app, "quick", "Quick terminal", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let recent_menu = Submenu::with_id(app, "recent", "Recent hosts", !recent.is_empty())?;
    for h in recent.iter().take(8) {
        recent_menu.append(&MenuItem::with_id(
            app,
            format!("host:{}", h.id),
            &h.label,
            true,
            None::<&str>,
        )?)?;
    }
    let sep2 = PredefinedMenuItem::separator(app)?;
    let lock = MenuItem::with_id(app, "lock", "Lock", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Hopr", true, None::<&str>)?;
    Menu::with_items(
        app,
        &[
            &show,
            &new,
            &quick,
            &sep1,
            &recent_menu,
            &sep2,
            &lock,
            &quit,
        ],
    )
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "show" => show_main(app),
        "new" => winmgr::open_app_window(app),
        "quick" => toggle_quick(app),
        "lock" => {
            let state = app.state::<Arc<AppState>>();
            if state.is_unlocked() {
                state.lock();
                state.audit("vault.lock", None, "Locked from the tray");
                let _ = VaultLockedEvent {
                    reason: "manual".into(),
                }
                .emit(app);
            }
        }
        "quit" => app.exit(0),
        other => {
            if let Some(host_id) = other.strip_prefix("host:") {
                show_main_with_host(app, Some(host_id));
            }
        }
    }
}

/// Create the tray icon.
pub fn init_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_menu(app, &[])?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Hopr")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| on_menu(app, e.id.as_ref()))
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = e
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// The primary window owns app-level tasks. Keep its webview alive while other windows use them.
#[derive(Serialize, Deserialize, Clone, Type, Event)]
pub struct MainTabsClosedEvent;

/// Close the requested window after its latest layout was saved.
#[tauri::command]
#[specta::specta]
pub async fn window_close(window: WebviewWindow) -> Result<(), AppError> {
    let app = window.app_handle();
    let platform = app.state::<Platform>();
    if window.label() == "main" {
        if platform.close_to_tray.load(Ordering::Relaxed) {
            window.hide().map_err(internal)?;
            tray_notice(app);
            return Ok(());
        }
        if crate::spare::others_open(app) {
            platform.main_closed.store(true, Ordering::Relaxed);
            window.hide().map_err(internal)?;
            let _ = MainTabsClosedEvent.emit_to(app, "main");
            app.state::<crate::sessions::SessionManager>()
                .close_window("main")
                .await;
            return Ok(());
        }
    }
    window.destroy().map_err(internal)
}

/// The first time closing the window only hides it, say where Hopr went.
fn tray_notice(app: &AppHandle) {
    let device = app.state::<Device>();
    if device.get().tray_notice == Some(true) {
        return;
    }
    let _ = device.update(|d| d.tray_notice = Some(true));
    let _ = crate::history::notify(
        app.clone(),
        "Hopr is still running".into(),
        "Your sessions stay open. Find Hopr in the tray, or turn this off in Settings → App."
            .into(),
    );
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if matches!(event, WindowEvent::Moved(_)) {
        winmgr::moved(window.app_handle(), window.label());
        return;
    }
    if !matches!(event, WindowEvent::Destroyed) {
        return;
    }
    let app = window.app_handle().clone();
    let label = window.label().to_owned();
    winmgr::remove_tab_drag_window(&app, &label);
    crate::spare::forget(&app, &label);
    if label == "main" {
        crate::spare::close(&app);
    }
    tauri::async_runtime::spawn(async move {
        app.state::<crate::sessions::SessionManager>()
            .close_window(&label)
            .await;
        crate::workspaces::forget_window(&app.state::<Arc<AppState>>(), &label).await;
        let platform = app.state::<Platform>();
        if let Ok(mut pending) = platform.pending_tray.lock() {
            pending.remove(&label);
        }
        if platform.main_closed.load(Ordering::Relaxed)
            && !platform.close_to_tray.load(Ordering::Relaxed)
            && !crate::spare::others_open(&app)
        {
            app.exit(0);
        }
    });
}

/// Desktop preferences.
#[tauri::command]
#[specta::specta]
pub fn desktop_prefs(platform: State<'_, Platform>) -> DesktopPrefs {
    DesktopPrefs {
        close_to_tray: platform.close_to_tray.load(Ordering::Relaxed),
        quick_hotkey: platform
            .hotkey
            .lock()
            .map(|h| h.clone())
            .unwrap_or_default(),
    }
}

/// Keep Hopr running in the tray when the window is closed.
#[tauri::command]
#[specta::specta]
pub async fn desktop_set_close_to_tray(
    device: State<'_, Device>,
    platform: State<'_, Platform>,
    enabled: bool,
) -> Result<(), AppError> {
    device.update(|d| d.close_to_tray = Some(enabled))?;
    platform.close_to_tray.store(enabled, Ordering::Relaxed);
    Ok(())
}

/// Change the global quick-terminal hotkey ("" turns it off). If the new one can't be
/// registered, the old one is put back.
#[tauri::command]
#[specta::specta]
pub async fn desktop_set_quick_hotkey(
    app: AppHandle,
    device: State<'_, Device>,
    platform: State<'_, Platform>,
    chord: String,
) -> Result<(), AppError> {
    let chord = chord.trim().to_owned();
    let old = platform
        .hotkey
        .lock()
        .map(|h| h.clone())
        .unwrap_or_default();
    if chord == old {
        return Ok(());
    }
    let _ = app.global_shortcut().unregister_all();
    if let Err(e) = register_hotkey(&app, &chord) {
        let _ = register_hotkey(&app, &old);
        return Err(e);
    }
    device.update(|d| d.hotkey = Some(chord.clone()))?;
    if let Ok(mut h) = platform.hotkey.lock() {
        *h = chord;
    }
    Ok(())
}

/// Replace the tray's "Recent hosts" list.
#[tauri::command]
#[specta::specta]
pub fn tray_set_recent(app: AppHandle, hosts: Vec<TrayHost>) -> Result<(), AppError> {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let menu = build_menu(&app, &hosts).map_err(internal)?;
        tray.set_menu(Some(menu)).map_err(internal)?;
    }
    Ok(())
}

/// Toggle the quick terminal (also bound to the global hotkey).
#[tauri::command]
#[specta::specta]
pub fn quick_toggle(app: AppHandle) {
    toggle_quick(&app);
}

/// Whether a window exists and is showing (the end-to-end suite checks the tray and the quick
/// terminal with it).
#[tauri::command]
#[specta::specta]
pub fn window_visible(app: AppHandle, label: String) -> bool {
    app.get_webview_window(&label)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

/// Restart Hopr, first noting why in `restarts.log` (the app's log folder), so a restart
/// nobody expected can be traced.
pub fn restart(app: &AppHandle, reason: &str) -> ! {
    if let Ok(dir) = app.path().app_log_dir() {
        let _ = std::fs::create_dir_all(&dir);
        let secs = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_secs());
        let line = format!("{secs} {reason}\n");
        let _ = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("restarts.log"))
            .and_then(|mut f| std::io::Write::write_all(&mut f, line.as_bytes()));
    }
    // Under `pnpm dev:app`, exit and let its loop start Hopr again: restarting in place would end
    // the process `tauri dev` watches and take the dev server with it.
    if cfg!(debug_assertions) && std::env::var_os("HOPR_DEV_LOOP").is_some() {
        let _ = std::fs::write(std::env::temp_dir().join("hopr-dev-restart"), reason);
        std::process::exit(0);
    }
    app.restart()
}

/// Restart from the UI (after a restore is staged), with the reason logged.
#[tauri::command]
#[specta::specta]
pub fn app_restart(app: AppHandle, reason: String) {
    restart(&app, &reason)
}

/// Bring the main window to the front.
#[tauri::command]
#[specta::specta]
pub fn main_show(app: AppHandle) {
    show_main(&app);
}

/// Show a newly painted window without switching Windows virtual desktops.
#[tauri::command]
#[specta::specta]
pub fn window_present(window: WebviewWindow) {
    if !crate::spare::painted(window.app_handle(), window.label()) {
        winmgr::bring_up(&window);
    }
}

/// Open a new window for tabs torn off another one. `handoff` (the tabs, their live
/// session ids and scrollback, as JSON) waits until the new window takes it.
#[tauri::command]
#[specta::specta]
pub async fn window_tear_off(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Arc<AppState>>,
    handoff: String,
) -> Result<String, AppError> {
    winmgr::tear_off(&app, &state, &window, handoff, None).await
}

/// The next tabs handed to this window (a tear-off, or tabs dropped on it), once each.
#[tauri::command]
#[specta::specta]
pub fn window_handoff_take(
    manager: State<'_, crate::sessions::SessionManager>,
    window: WebviewWindow,
    state: State<'_, Arc<AppState>>,
) -> Option<String> {
    if !winmgr::is_quick(window.label()) && !state.is_unlocked() {
        return None;
    }
    winmgr::take_handoff(&manager, &state, window.label())
}
