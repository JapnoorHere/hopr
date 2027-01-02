//! Desktop integration (U5, T18): tray menu, close-to-tray, the global quick-terminal
//! hotkey and its window, and torn-off tab windows.

use std::collections::HashMap;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use hopsh_core::AppError;
use hopsh_core::hotkey::to_accelerator;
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
use crate::rooms::{Ctx, Mine, OpenProfile, rooms};
use crate::state::AppState;
use crate::winmgr;

/// Settings key: closing the main window keeps Hopsh in the tray.
pub const CLOSE_TO_TRAY_KEY: &str = "app.close_to_tray";
/// Settings key: global quick-terminal hotkey ("" = off).
pub const HOTKEY_KEY: &str = "app.quick_hotkey";
/// Default quick-terminal hotkey (HOPSH_PLAN §11). A Mac has ⌘` for the next window; ⌃ is there.
pub const HOTKEY_DEFAULT: &str = if cfg!(target_os = "macos") {
    "Control+`"
} else {
    "Ctrl+`"
};

const QUICK: &str = "quick";
/// `hopsh --quick` opens only the quick terminal; Hopsh itself opens from its "Open Hopsh" button.
pub const QUICK_ARG: &str = "--quick";
/// The quick terminal's taskbar identity: its own button, pinnable apart from Hopsh.
#[cfg(windows)]
const QUICK_APP_ID: &str = "app.hopsh.desktop.quick";

/// Whether this run was started as the quick terminal alone.
pub fn quick_mode() -> bool {
    std::env::args().any(|a| a == QUICK_ARG)
}
const TRAY_ID: &str = "hopsh";

/// Window-integration state.
pub struct Platform {
    close_to_tray: AtomicBool,
    hotkey: Mutex<String>,
    /// Why the hotkey doesn't work, if it doesn't.
    hotkey_trouble: Mutex<Option<String>>,
    /// There is a tray icon to come back from.
    tray: AtomicBool,
    opening_main: Mutex<Option<String>>,
    pending_tray: Mutex<HashMap<String, Vec<String>>>,
    opening_quick: AtomicBool,
}

impl Platform {
    pub fn new(close_to_tray: bool, hotkey: String) -> Self {
        Self {
            close_to_tray: AtomicBool::new(close_to_tray),
            hotkey: Mutex::new(hotkey),
            hotkey_trouble: Mutex::new(None),
            tray: AtomicBool::new(false),
            opening_main: Mutex::new(None),
            pending_tray: Mutex::new(HashMap::new()),
            opening_quick: AtomicBool::new(false),
        }
    }

    /// Closing the window only hides it: wanted, and there is a way back.
    fn hides(&self) -> bool {
        self.close_to_tray.load(Ordering::Relaxed) && self.tray.load(Ordering::Relaxed)
    }
}

/// Least and most of the screen the quick terminal covers, in percent.
const QUICK_HEIGHT: std::ops::RangeInclusive<u32> = 20..=100;
/// The quick terminal in the middle of the screen, in logical pixels: at first, and at least.
const QUICK_SIZE: (u32, u32) = (900, 540);
const QUICK_LEAST: (u32, u32) = (480, 280);
/// Time for its content to slide out before the window goes.
const SLIDE_OUT: std::time::Duration = std::time::Duration::from_millis(110);

/// The quick terminal comes or goes: its content slides (the window itself doesn't move).
#[derive(Serialize, Deserialize, Clone, Type, Event)]
pub struct QuickSlideEvent {
    pub show: bool,
    /// From the top edge of the screen, not in the middle.
    pub drop: bool,
}

/// The first quick terminal of a desktop, not a tab torn off it.
fn is_quick_home(label: &str) -> bool {
    winmgr::is_quick(label) && !label.starts_with("quick-tab-")
}

fn drops_down(app: &AppHandle) -> bool {
    app.state::<Device>().get().quick_drop.unwrap_or(false)
}

/// A maximized or full-screen window keeps its place.
fn free_size(w: &WebviewWindow) -> bool {
    !w.is_maximized().unwrap_or(false) && !crate::fullscreen::is_on(w)
}

/// Where a window of this inner size (logical) goes to sit in the middle of a screen, never
/// larger than nine tenths of it. `frame` is what Windows adds around it (physical).
fn centred(area: winmgr::Rect, scale: f64, size: (u32, u32), frame: (f64, f64)) -> winmgr::Rect {
    let fit = |want: u32, least: u32, room: f64| {
        (f64::from(want.max(least)) * scale).min(room * 0.9).round()
    };
    let width = fit(size.0, QUICK_LEAST.0, area.2);
    let height = fit(size.1, QUICK_LEAST.1, area.3);
    (
        area.0 + (area.2 - width - frame.0) / 2.0,
        area.1 + (area.3 - height - frame.1) / 2.0,
        width,
        height,
    )
}

/// Put the quick terminal on the screen the pointer is on: small and in the middle, or from
/// the top edge and as wide as the screen.
fn place_quick(w: &WebviewWindow) {
    let app = w.app_handle();
    let at = app.cursor_position().unwrap_or_default();
    let Some((area, scale)) = winmgr::work_area_at(app, at.x, at.y) else {
        return;
    };
    let device = app.state::<Device>().get();
    let place = || {
        // Windows keeps an invisible border for resizing around the window.
        let frame = match (w.outer_size(), w.inner_size()) {
            (Ok(outer), Ok(inner)) => (
                f64::from(outer.width.saturating_sub(inner.width)),
                f64::from(outer.height.saturating_sub(inner.height)),
            ),
            _ => (0.0, 0.0),
        };
        if device.quick_drop.unwrap_or(false) {
            let percent = device.quick_height.unwrap_or(50);
            let (x, y, width, height) = area;
            // The border at each side goes off screen.
            let x = x - frame.0 / 2.0;
            (x, y, width, height * f64::from(percent) / 100.0)
        } else {
            centred(area, scale, device.quick_size.unwrap_or(QUICK_SIZE), frame)
        }
    };
    winmgr::put(w, place());
    // On a screen with another scale the first call only moves it there.
    winmgr::put(w, place());
}

/// Show the quick terminal where it belongs.
fn show_quick(w: &WebviewWindow) {
    let app = w.app_handle();
    let visible = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
    if !visible {
        if free_size(w) {
            place_quick(w);
        }
        let drop = drops_down(app);
        let _ = QuickSlideEvent { show: true, drop }.emit_to(app, w.label());
    }
    winmgr::bring_up(w);
}

/// Remember the size the quick terminal was dragged to.
fn keep_quick_size(w: &WebviewWindow) {
    let app = w.app_handle();
    let (Ok(at), Ok(size)) = (w.outer_position(), w.inner_size()) else {
        return;
    };
    let device = app.state::<Device>();
    let mut next = device.get();
    if drops_down(app) {
        let Some((area, _)) =
            winmgr::work_area_at(app, f64::from(at.x) + 20.0, f64::from(at.y) + 1.0)
        else {
            return;
        };
        let share = (f64::from(size.height) / area.3 * 100.0).round();
        let percent = (share as u32).clamp(*QUICK_HEIGHT.start(), *QUICK_HEIGHT.end());
        if next.quick_height.unwrap_or(50) == percent {
            return;
        }
        next.quick_height = Some(percent);
    } else {
        let size = size.to_logical::<f64>(w.scale_factor().unwrap_or(1.0));
        let now = (size.width.round() as u32, size.height.round() as u32);
        let was = next.quick_size.unwrap_or(QUICK_SIZE);
        // Rounding between scales isn't a new size.
        if now.0.abs_diff(was.0) < 2 && now.1.abs_diff(was.1) < 2 {
            return;
        }
        next.quick_size = Some(now);
    }
    if let Err(e) = device.update(|d| {
        d.quick_height = next.quick_height;
        d.quick_size = next.quick_size;
    }) {
        eprintln!("hopsh: quick terminal size not saved: {}", e.message);
    }
}

/// Hide the quick terminal, remembering its size.
fn hide_quick(w: &WebviewWindow) {
    let app = w.app_handle().clone();
    if free_size(w) {
        keep_quick_size(w);
    }
    let drop = drops_down(&app);
    let _ = QuickSlideEvent { show: false, drop }.emit_to(&app, w.label());
    let w = w.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SLIDE_OUT).await;
        let _ = w.hide();
    });
}

/// Another window was clicked: hide the quick terminal if that is wanted. A window of ours
/// (a file picker, Hopsh itself) doesn't count.
fn quick_lost_focus(app: &AppHandle, label: &str) {
    if !is_quick_home(label) || app.state::<Device>().get().quick_auto_hide != Some(true) {
        return;
    }
    let (app, label) = (app.clone(), label.to_owned());
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SLIDE_OUT).await;
        if let Some(w) = app.get_webview_window(&label)
            && w.is_visible().unwrap_or(false)
            && !winmgr::hopsh_in_front(&app)
        {
            hide_quick(&w);
        }
    });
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
    /// Closing the window keeps Hopsh running in the tray.
    pub close_to_tray: bool,
    /// Global quick-terminal hotkey ("" = off).
    pub quick_hotkey: String,
    /// The quick terminal drops down from the top of the screen.
    pub quick_drop: bool,
    /// It hides when another app is clicked.
    pub quick_auto_hide: bool,
    /// Why the hotkey doesn't work, if it doesn't.
    pub hotkey_trouble: Option<String>,
    /// What opens the quick terminal from the system's own shortcut settings.
    pub quick_command: String,
    /// This desktop shows a tray icon.
    pub tray: bool,
}

fn internal(e: impl std::fmt::Display) -> AppError {
    AppError::internal("Window operation failed", e)
}

fn register_hotkey(app: &AppHandle, chord: &str) -> Result<(), AppError> {
    if chord.is_empty() {
        return Ok(());
    }
    // It would seem to work, but only while a window of an old kind is in front.
    if crate::system::wayland_desktop() {
        return Err(AppError::invalid(
            "This desktop (Wayland) doesn't let apps have shortcuts of their own",
        ));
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
            "hopsh: quick-terminal hotkey {chord} not registered: {}",
            e.message
        );
        set_hotkey_trouble(app, Some(e.message));
    }
}

fn set_hotkey_trouble(app: &AppHandle, trouble: Option<String>) {
    if let Ok(mut t) = app.state::<Platform>().hotkey_trouble.lock() {
        *t = trouble;
    }
}

/// Global-shortcut handler: the only registered shortcut toggles the quick terminal.
pub fn on_shortcut(app: &AppHandle, state: ShortcutState) {
    if state == ShortcutState::Pressed {
        toggle_quick(app);
    }
}

/// Bring the quick terminal to the front (opening it on first use), or hide it when it is
/// already in front.
pub fn toggle_quick(app: &AppHandle) {
    if let Some(w) = winmgr::window_here(app, is_quick_home) {
        let in_front = w.is_visible().unwrap_or(false)
            && !w.is_minimized().unwrap_or(false)
            && w.is_focused().unwrap_or(false);
        if in_front {
            hide_quick(&w);
            return;
        }
    }
    open_quick(app);
}

/// Bring the quick terminal to the front, opening it if it isn't open. With quick
/// terminals open only on other virtual desktops, a new one opens on this desktop.
pub fn open_quick(app: &AppHandle) {
    if let Some(w) = winmgr::window_here(app, is_quick_home) {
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
    let Some(room) = rooms(app).front_room() else {
        return;
    };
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
        // It stays with this profile, whichever is in front later.
        rooms(&app).bind(&label, &room.id);
        let b = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()));
        let built = crate::webview::apply(b, &app)
            .title("Hopsh quick terminal")
            .inner_size(f64::from(QUICK_SIZE.0), f64::from(QUICK_SIZE.1))
            .min_inner_size(f64::from(QUICK_LEAST.0), f64::from(QUICK_LEAST.1))
            .center()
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
            Err(e) => eprintln!("hopsh: quick terminal window failed: {e}"),
        }
    });
}

/// Give the quick terminal its own taskbar button: pinning it relaunches `hopsh --quick`,
/// which opens only the terminal. Runs on the main thread (the property store needs COM).
#[cfg(windows)]
#[allow(unsafe_code)] // Win32 property store: the one place Hopsh needs unsafe (CODING-STANDARDS).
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
            "Hopsh quick terminal".to_owned(),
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
                eprintln!("hopsh: quick terminal taskbar identity: {e}");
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
    let rooms = rooms(app);
    let front = rooms.front();
    if let Some(w) = winmgr::window_here(app, |label| {
        winmgr::is_app(label)
            && !label.starts_with("tab-")
            && rooms.id_of_window(label).as_deref() == Some(&front)
    }) {
        crate::rooms::is_back(app, w.label());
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
    let label = if rooms.home_of(&front).is_none() {
        rooms.new_home()
    } else {
        winmgr::new_label("win")
    };
    // The very first window comes as the app's configuration has it.
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == label)
        .cloned();
    queue_tray_host(&platform, &label, host);
    *opening = Some(label.clone());
    drop(opening);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let built = if let Some(config) = config {
            crate::rooms::rooms(&app).bind(&label, &front);
            WebviewWindowBuilder::from_config(&app, &config)
                .and_then(|b| crate::webview::apply(b, &app).build())
                .inspect(|w| winmgr::show_when_painted(w.clone()))
                .map_err(internal)
        } else {
            winmgr::build_window(&app, &label, &front, None).await
        };
        let platform = app.state::<Platform>();
        if let Ok(mut opening) = platform.opening_main.lock() {
            *opening = None;
        }
        if let Err(e) = built {
            if let Ok(mut pending) = platform.pending_tray.lock() {
                pending.remove(&label);
            }
            eprintln!("hopsh: window failed: {e}");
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

/// Hopsh was launched again while running: bring up what that launch asked for, here.
pub fn on_second_instance(app: &AppHandle, args: &[String]) {
    if args.iter().any(|a| a == QUICK_ARG) {
        // On Linux this is often a shortcut of the desktop, which hides it again too.
        if cfg!(target_os = "linux") {
            toggle_quick(app);
        } else {
            open_quick(app);
        }
    } else {
        show_main(app);
    }
}

fn build_menu(app: &AppHandle, recent: &[TrayHost]) -> tauri::Result<Menu<Wry>> {
    let show = MenuItem::with_id(app, "show", "Open Hopsh", true, None::<&str>)?;
    let new = MenuItem::with_id(app, "new", "New Hopsh window", true, None::<&str>)?;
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
    let quit = MenuItem::with_id(app, "quit", "Quit Hopsh", true, None::<&str>)?;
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
        "lock" => crate::rooms::lock_all(app, "Locked from the tray"),
        "quit" => quit(app),
        other => {
            if let Some(host_id) = other.strip_prefix("host:") {
                show_main_with_host(app, Some(host_id));
            }
        }
    }
}

/// Quit Hopsh was picked. With something running in any profile, the window in front asks first.
pub fn quit(app: &AppHandle) {
    let rooms = rooms(app);
    let running = rooms.all().iter().any(|r| !r.running().nothing());
    let home = rooms.home_of(&rooms.front());
    match home.filter(|_| running) {
        Some(label) => {
            show_main(app);
            let _ = QuitAskEvent.emit_to(app, &label);
        }
        None => app.exit(0),
    }
}

/// Quitting would stop something: this window says what, and asks.
#[derive(Serialize, Deserialize, Clone, Type, Event)]
pub struct QuitAskEvent;

/// Quit: the person knows what stops.
#[tauri::command]
#[specta::specta]
pub fn app_quit(app: AppHandle) {
    app.exit(0);
}

/// What closing this window would stop beyond what is in it, when Hopsh ends with it.
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CloseStops {
    /// It only goes to the tray: nothing stops.
    pub hides: bool,
    pub elsewhere: Vec<OpenProfile>,
}

#[tauri::command]
#[specta::specta]
pub fn window_close_stops(window: WebviewWindow, platform: State<'_, Platform>) -> CloseStops {
    let hides = winmgr::is_home(window.label()) && platform.hides();
    CloseStops {
        hides,
        elsewhere: if platform.hides() {
            Vec::new()
        } else {
            crate::rooms::stops_with(&window)
        },
    }
}

/// Create the tray icon, where there is a tray.
pub fn init_tray(app: &AppHandle) -> tauri::Result<()> {
    if !crate::system::has_tray() {
        return Ok(());
    }
    let menu = build_menu(app, &[])?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Hopsh")
        .menu(&menu)
        // In a Mac's menu bar a click opens the menu. (Linux always does, and says nothing of it.)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, e| on_menu(app, e.id.as_ref()))
        .on_tray_icon_event(|tray, e| {
            if cfg!(target_os = "macos") {
                return;
            }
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
    app.state::<Platform>().tray.store(true, Ordering::Relaxed);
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
    let label = window.label();
    if winmgr::is_home(label)
        && let Some(room) = rooms(app).of_window(label)
    {
        if platform.hides() {
            window.hide().map_err(internal)?;
            tray_notice(app);
            return Ok(());
        }
        let others = rooms(app)
            .windows_of(&room.id)
            .iter()
            .any(|l| l != label && !crate::spare::is(app, l));
        if others {
            room.shut.store(true, Ordering::Relaxed);
            window.hide().map_err(internal)?;
            let _ = MainTabsClosedEvent.emit_to(app, label);
            room.state::<crate::sessions::SessionManager>()
                .close_window(label)
                .await;
            return Ok(());
        }
    }
    window.destroy().map_err(internal)
}

/// The first time closing the window only hides it, say where Hopsh went.
fn tray_notice(app: &AppHandle) {
    let device = app.state::<Device>();
    if device.get().tray_notice == Some(true) {
        return;
    }
    let _ = device.update(|d| d.tray_notice = Some(true));
    let _ = crate::history::notify(
        app.clone(),
        "Hopsh is still running".into(),
        format!(
            "Your sessions stay open. Find Hopsh in {}, or turn this off in Settings → App.",
            if cfg!(target_os = "macos") {
                "the Dock"
            } else {
                "the tray"
            }
        ),
    );
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if matches!(event, WindowEvent::Moved(_)) {
        winmgr::moved(window.app_handle(), window.label());
        return;
    }
    if matches!(event, WindowEvent::Focused(true)) {
        crate::rooms::came_to_front(window.app_handle(), window.label());
        return;
    }
    if matches!(event, WindowEvent::Focused(false)) {
        quick_lost_focus(window.app_handle(), window.label());
        return;
    }
    if !matches!(event, WindowEvent::Destroyed) {
        return;
    }
    let app = window.app_handle().clone();
    let label = window.label().to_owned();
    winmgr::remove_tab_drag_window(&app, &label);
    crate::spare::forget(&app, &label);
    if winmgr::is_home(&label) {
        crate::spare::close(&app);
    }
    tauri::async_runtime::spawn(async move {
        let platform = app.state::<Platform>();
        if let Ok(mut pending) = platform.pending_tray.lock() {
            pending.remove(&label);
        }
        crate::rooms::window_gone(&app, &label, platform.hides()).await;
    });
}

/// Desktop preferences.
#[tauri::command]
#[specta::specta]
pub fn desktop_prefs(device: State<'_, Device>, platform: State<'_, Platform>) -> DesktopPrefs {
    let saved = device.get();
    DesktopPrefs {
        close_to_tray: saved
            .close_to_tray
            .unwrap_or_else(|| platform.close_to_tray.load(Ordering::Relaxed)),
        quick_hotkey: platform
            .hotkey
            .lock()
            .map(|h| h.clone())
            .unwrap_or_default(),
        quick_drop: saved.quick_drop.unwrap_or(false),
        quick_auto_hide: saved.quick_auto_hide.unwrap_or(false),
        hotkey_trouble: platform.hotkey_trouble.lock().ok().and_then(|t| t.clone()),
        quick_command: crate::system::quick_command(),
        tray: platform.tray.load(Ordering::Relaxed),
    }
}

/// Keep Hopsh running in the tray when the window is closed.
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
    set_hotkey_trouble(&app, None);
    device.update(|d| d.hotkey = Some(chord.clone()))?;
    if let Ok(mut h) = platform.hotkey.lock() {
        *h = chord;
    }
    Ok(())
}

/// How the quick terminal comes and goes: from the top of the screen or as its own window, and
/// whether clicking elsewhere hides it.
#[tauri::command]
#[specta::specta]
pub async fn desktop_set_quick(
    app: AppHandle,
    device: State<'_, Device>,
    drop: bool,
    auto_hide: bool,
) -> Result<(), AppError> {
    let was = device.get().quick_drop.unwrap_or(false);
    device.update(|d| {
        d.quick_drop = Some(drop);
        d.quick_auto_hide = Some(auto_hide);
    })?;
    // One that is open goes to its new place.
    if was != drop {
        for (label, w) in app.webview_windows() {
            if is_quick_home(&label) && free_size(&w) {
                place_quick(&w);
            }
        }
    }
    Ok(())
}

/// This profile's "Recent hosts" for the tray, which lists those of the profile used last.
#[tauri::command]
#[specta::specta]
pub fn tray_set_recent(room: Ctx, hosts: Vec<TrayHost>) {
    crate::rooms::set_recent(&room, hosts);
}

pub fn show_recent(app: &AppHandle, hosts: &[TrayHost]) {
    if let Some(tray) = app.tray_by_id(TRAY_ID)
        && let Ok(menu) = build_menu(app, hosts)
    {
        let _ = tray.set_menu(Some(menu));
    }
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

/// Restart Hopsh, first noting why in `restarts.log` (the app's log folder), so a restart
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
    // Under `pnpm dev:app`, exit and let its loop start Hopsh again: restarting in place would end
    // the process `tauri dev` watches and take the dev server with it.
    if cfg!(debug_assertions) && std::env::var_os("HOPSH_DEV_LOOP").is_some() {
        let _ = std::fs::write(std::env::temp_dir().join("hopsh-dev-restart"), reason);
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
    let (app, label) = (window.app_handle(), window.label());
    // Another window waits to show it, in its own place.
    if !rooms(app).painted(label) && !crate::spare::painted(app, label) {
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
    state: Mine<Arc<AppState>>,
    handoff: String,
) -> Result<String, AppError> {
    winmgr::tear_off(&app, &state, &window, handoff, None).await
}

/// The next tabs handed to this window (a tear-off, or tabs dropped on it), once each.
#[tauri::command]
#[specta::specta]
pub fn window_handoff_take(
    manager: Mine<crate::sessions::SessionManager>,
    window: WebviewWindow,
    state: Mine<Arc<AppState>>,
) -> Option<String> {
    if !winmgr::is_quick(window.label()) && !state.is_unlocked() {
        return None;
    }
    winmgr::take_handoff(&manager, &state, window.label())
}

#[cfg(test)]
mod tests {
    use super::centred;

    #[test]
    fn quick_terminal_sits_in_the_middle() {
        let screen = (0.0, 0.0, 1920.0, 1040.0);
        assert_eq!(
            centred(screen, 1.0, (860, 500), (0.0, 0.0)),
            (530.0, 270.0, 860.0, 500.0)
        );
        // Larger pixels, a second screen on the left, and the border Windows adds.
        assert_eq!(
            centred(
                (-2880.0, 0.0, 2880.0, 1560.0),
                1.5,
                (860, 500),
                (20.0, 10.0)
            ),
            (-2095.0, 400.0, 1290.0, 750.0)
        );
    }

    #[test]
    fn quick_terminal_fits_a_small_screen() {
        let (_, _, width, height) = centred((0.0, 0.0, 800.0, 500.0), 1.0, (1600, 900), (0.0, 0.0));
        assert_eq!((width, height), (720.0, 450.0));
    }
}
