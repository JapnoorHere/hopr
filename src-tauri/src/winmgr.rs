//! Hopsh's windows: which window to bring up on the virtual desktop in front, and tabs dragged
//! out of a window (merged into the window under the pointer, or a new window there).
//!
//! Window kinds, by label: `main`, a profile's first window, and `main-*`, that of one more open
//! profile (`rooms.rs` knows whose each window is); `win-*`, another full window (opened on a virtual desktop
//! with no Hopsh window); `tab-*`, a window holding torn-off tabs (it closes with its last
//! tab); `quick` and `quick-*`, quick terminals.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use hopsh_core::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_specta::Event;
use tokio::sync::oneshot;

use crate::rooms::{Ctx, Mine, rooms};
use crate::state::AppState;

/// Biggest handoff accepted (scrollback for every pane of a tab).
const MAX_HANDOFF: usize = 64 * 1024 * 1024;

pub fn is_quick(label: &str) -> bool {
    label == "quick" || label.starts_with("quick-")
}

/// A profile's first window: it owns what is done once per profile (autosave, sync, the tray).
pub fn is_home(label: &str) -> bool {
    label == "main" || label.starts_with("main-")
}

/// A window that shows the app with tabs (not a quick terminal).
pub fn is_app(label: &str) -> bool {
    is_home(label) || label.starts_with("win-") || label.starts_with("tab-")
}

pub(crate) fn new_label(prefix: &str) -> String {
    let id = uuid::Uuid::new_v4().simple().to_string();
    format!("{prefix}-{}", &id[..12])
}

/// Whether a window is on the virtual desktop in front. If Windows can't verify it, don't focus it.
#[cfg(windows)]
#[allow(unsafe_code)] // IVirtualDesktopManager has no safe API (CODING-STANDARDS §3.4).
pub(crate) fn on_this_desktop(w: &WebviewWindow) -> bool {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
    };
    use windows::Win32::UI::Shell::{IVirtualDesktopManager, VirtualDesktopManager};
    let Ok(hwnd) = w.hwnd() else {
        return false;
    };
    // SAFETY: the handle belongs to a live window. Balance our COM initialization on
    // this thread after the desktop manager is released. An existing STA stays initialized.
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let here =
            CoCreateInstance::<_, IVirtualDesktopManager>(&VirtualDesktopManager, None, CLSCTX_ALL)
                .and_then(|m| m.IsWindowOnCurrentVirtualDesktop(HWND(hwnd.0)))
                .is_ok_and(|on| on.as_bool());
        if initialized {
            CoUninitialize();
        }
        here
    }
}

#[cfg(not(windows))]
pub(crate) fn on_this_desktop(_: &WebviewWindow) -> bool {
    true
}

/// A window of a kind to bring up here: one on the desktop in front, focused first, then
/// visible ones. Never a visible one on another desktop: focusing it would switch desktops.
/// A hidden window also has to belong to this desktop.
pub fn window_here(app: &AppHandle, kind: impl Fn(&str) -> bool) -> Option<WebviewWindow> {
    let mut found: Vec<WebviewWindow> = app
        .webview_windows()
        .into_iter()
        .filter(|(label, w)| kind(label) && on_this_desktop(w))
        .map(|(_, w)| w)
        .collect();
    let rank = |w: &WebviewWindow| {
        (
            !w.is_focused().unwrap_or(false),
            !w.is_visible().unwrap_or(false),
        )
    };
    found.sort_by_key(rank);
    found.into_iter().next()
}

pub fn bring_up(w: &WebviewWindow) {
    let here = on_this_desktop(w);
    if here {
        let _ = w.unminimize();
    }
    let _ = w.show();
    if on_this_desktop(w) {
        let _ = w.set_focus();
    }
}

/// A new full Hopsh window on the desktop in front (`win-*`), of the profile used last.
pub fn open_app_window(app: &AppHandle) {
    let Some(room) = rooms(app).front_room() else {
        return;
    };
    tauri::async_runtime::spawn(async move {
        if let Err(e) = window_new(room).await {
            eprintln!("hopsh: window failed: {e}");
        }
    });
}

/// Open a full Hopsh window on this desktop.
#[tauri::command]
#[specta::specta]
pub async fn window_new(room: Ctx) -> Result<String, AppError> {
    let label = new_label("win");
    build_window(room.handle(), &label, &room.id, None).await?;
    Ok(label)
}

#[derive(Default)]
pub struct TabDrags {
    bars: Mutex<HashMap<String, DragBar>>,
    drags: Mutex<HashMap<String, DragSource>>,
    /// Windows being moved by their title bar.
    title_drags: Mutex<HashSet<String>>,
}

/// Where a window takes tabs from other windows: the strip along the top, or the list in the
/// side menu (logical pixels in the page).
#[derive(Clone, Copy, Deserialize, Type)]
pub struct DragBar {
    left: f64,
    top: f64,
    width: f64,
    height: f64,
    /// The window holds one tab: dragging its title bar onto another strip moves the tab.
    single: bool,
}

#[derive(Default)]
struct DragSource {
    original: Option<tauri::PhysicalPosition<i32>>,
    anchor: Option<(f64, f64)>,
    target: Option<String>,
}

#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DragPointer {
    x: f64,
    y: f64,
    start_x: f64,
    start_y: f64,
    floating: bool,
    tracking: bool,
    title: String,
}

/// A tab from another window is over this window's tab bar (`title`, and where: `x`, `y` in the
/// page), or no longer is (no title). The spare window gets it too, to say what it will hold.
#[derive(Clone, Serialize, Deserialize, Type, Event)]
pub struct TabAttachPreviewEvent {
    source: String,
    title: Option<String>,
    x: f64,
    y: f64,
}

/// This window's title bar was dropped on another window's tab bar: its tab goes there.
#[derive(Clone, Serialize, Deserialize, Type, Event)]
pub struct TabJoinEvent {
    to: String,
}

/// Where a dragged tab would land.
struct Hit {
    label: String,
    /// The pointer within that window's page (logical pixels).
    x: f64,
    y: f64,
    /// Bottom of its tab bar on the screen (physical pixels).
    bottom: f64,
}

#[tauri::command]
#[specta::specta]
pub fn window_drag_bar(window: WebviewWindow, drags: State<'_, TabDrags>, bar: Option<DragBar>) {
    if let Ok(mut bars) = drags.bars.lock() {
        if let Some(bar) = bar.filter(|b| {
            [b.left, b.top, b.width, b.height]
                .iter()
                .all(|v| v.is_finite() && *v >= 0.0)
                && b.width > 0.0
                && b.height > 0.0
        }) {
            bars.insert(window.label().to_owned(), bar);
        } else {
            bars.remove(window.label());
        }
    }
}

fn accepts_tab(from: &str, to: &str, unlocked: bool) -> bool {
    from != to && ((is_app(to) && unlocked) || (is_quick(from) && is_quick(to)))
}

#[cfg(windows)]
#[allow(unsafe_code)] // The handles are inspected for stacking order only.
fn window_order() -> Vec<isize> {
    use windows::Win32::UI::WindowsAndMessaging::{GW_HWNDNEXT, GetTopWindow, GetWindow};
    let mut order = Vec::new();
    // SAFETY: these calls query the stacking order, and handles are used as opaque IDs.
    unsafe {
        let mut next = GetTopWindow(None).ok();
        for _ in 0..4096 {
            let Some(hwnd) = next.filter(|h| !h.is_invalid()) else {
                break;
            };
            order.push(hwnd.0 as isize);
            next = GetWindow(hwnd, GW_HWNDNEXT).ok();
        }
    }
    order
}

fn bar_at(app: &AppHandle, from: &str, point: (f64, f64), unlocked: bool) -> Option<Hit> {
    // Every window says it is in the corner there: the wrong one would take the tab.
    if crate::system::wayland_windows() {
        return None;
    }
    let bars = app.state::<TabDrags>().bars.lock().ok()?.clone();
    #[cfg(windows)]
    let order = window_order();
    let mut hit = None;
    for (label, w) in app.webview_windows() {
        if label == from
            || crate::spare::is(app, &label)
            // A tab's terminal lives in its profile.
            || !rooms(app).same(from, &label)
            || (!is_app(&label) && !is_quick(&label))
            || !w.is_visible().unwrap_or(false)
            || w.is_minimized().unwrap_or(true)
        {
            continue;
        }
        let (Ok(pos), Ok(size)) = (w.inner_position(), w.inner_size()) else {
            continue;
        };
        let scale = w.scale_factor().unwrap_or(1.0);
        let left = f64::from(pos.x);
        let top = f64::from(pos.y);
        if point.0 < left
            || point.0 >= left + f64::from(size.width)
            || point.1 < top
            || point.1 >= top + f64::from(size.height)
            || !on_this_desktop(&w)
        {
            continue;
        }
        #[cfg(windows)]
        let rank = w
            .hwnd()
            .ok()
            .and_then(|hwnd| order.iter().position(|h| *h == hwnd.0 as isize))
            .unwrap_or(usize::MAX);
        #[cfg(not(windows))]
        let rank = usize::from(!w.is_focused().unwrap_or(false));
        if hit
            .as_ref()
            .is_none_or(|(previous, _, _, _, _)| rank < *previous)
        {
            hit = Some((rank, label, top, scale, left));
        }
    }
    let (_, label, top, scale, left) = hit?;
    let bar = bars.get(&label)?;
    let start = top + bar.top * scale;
    let bottom = start + bar.height * scale;
    let x = (point.0 - left) / scale;
    let inside = x >= bar.left && x < bar.left + bar.width && point.1 >= start && point.1 < bottom;
    (inside && accepts_tab(from, &label, unlocked)).then_some(Hit {
        x,
        y: (point.1 - top) / scale,
        label,
        bottom,
    })
}

fn preview(app: &AppHandle, target: &str, source: &str, title: Option<String>, at: (f64, f64)) {
    let _ = TabAttachPreviewEvent {
        source: source.to_owned(),
        title,
        x: at.0,
        y: at.1,
    }
    .emit_to(app, target);
}

/// Move a floating window and preview an eligible receiving tab bar without changing focus.
#[tauri::command]
#[specta::specta]
pub async fn window_drag_track(
    window: WebviewWindow,
    pointer: DragPointer,
    state: Mine<Arc<AppState>>,
) -> Result<Option<String>, AppError> {
    let app = window.app_handle();
    let drags = app.state::<TabDrags>();
    let label = window.label();
    let scale = window.scale_factor().unwrap_or(1.0);
    let position = window
        .inner_position()
        .map_err(|e| AppError::internal("Could not locate the tab window", e))?;
    let point = if pointer.floating {
        let cursor = app
            .cursor_position()
            .map_err(|e| AppError::internal("Could not read the pointer", e))?;
        (cursor.x, cursor.y)
    } else {
        (
            f64::from(position.x) + pointer.x * scale,
            f64::from(position.y) + pointer.y * scale,
        )
    };
    let target = pointer
        .tracking
        .then(|| bar_at(app, label, point, state.is_unlocked()))
        .flatten();
    let selected = target.as_ref().map(|hit| hit.label.clone());
    let title = pointer.title;
    let outer = window
        .outer_position()
        .map_err(|e| AppError::internal("Could not locate the tab window frame", e))?;
    let (previous, anchor) = {
        let mut all = drags
            .drags
            .lock()
            .map_err(|e| AppError::internal("Could not track the tab drag", e))?;
        let source = all.entry(label.to_owned()).or_default();
        if pointer.floating && source.anchor.is_none() {
            source.original = Some(outer);
            source.anchor = Some((
                f64::from(position.x - outer.x) + pointer.start_x * scale,
                f64::from(position.y - outer.y) + pointer.start_y * scale,
            ));
        }
        (
            std::mem::replace(&mut source.target, selected.clone()),
            source.anchor,
        )
    };
    if previous != selected
        && let Some(previous) = previous
    {
        preview(app, &previous, label, None, (0.0, 0.0));
    }
    if let Some(hit) = &target {
        preview(app, &hit.label, label, Some(title.clone()), (hit.x, hit.y));
    }
    if !pointer.floating {
        // Outside every window's tab bar, the tab's own window-to-be follows the pointer.
        let rect = (pointer.tracking && target.is_none())
            .then(|| detached_rect(app, point, detached_size(&window), true));
        if crate::spare::follow(app, rect.map(round))
            && let Some(spare) = crate::spare::label(app)
        {
            preview(app, &spare, label, Some(title), (0.0, 0.0));
        } else if let Some(spare) = crate::spare::label(app) {
            preview(app, &spare, label, None, (0.0, 0.0));
        }
    }
    if let Some((dx, dy)) = anchor {
        // Keep the receiving strip exposed while the floating window overlaps it.
        let y = target
            .as_ref()
            .map_or(point.1 - dy, |hit| (point.1 - dy).max(hit.bottom + 3.0));
        let next = tauri::PhysicalPosition::new((point.0 - dx).round() as i32, y.round() as i32);
        if outer != next {
            window
                .set_position(next)
                .map_err(|e| AppError::internal("Could not move the tab window", e))?;
        }
    }
    Ok(selected)
}

pub(crate) fn clear_tab_drag(app: &AppHandle, label: &str, cancel: bool) {
    let drags = app.state::<TabDrags>();
    let source = drags
        .drags
        .lock()
        .ok()
        .and_then(|mut all| all.remove(label));
    if let Some(source) = source {
        if let Some(target) = source.target {
            preview(app, &target, label, None, (0.0, 0.0));
        }
        if cancel
            && let Some(original) = source.original
            && let Some(w) = app.get_webview_window(label)
        {
            let _ = w.set_position(original);
        }
    }
}

pub(crate) fn remove_tab_drag_window(app: &AppHandle, label: &str) {
    clear_tab_drag(app, label, false);
    if let Ok(mut bars) = app.state::<TabDrags>().bars.lock() {
        bars.remove(label);
    }
}

#[tauri::command]
#[specta::specta]
pub fn window_drag_end(window: WebviewWindow, cancel: bool) {
    let app = window.app_handle();
    if cancel {
        crate::spare::follow(app, None);
    }
    clear_tab_drag(app, window.label(), cancel);
}

#[cfg(windows)]
#[allow(unsafe_code)] // Reading a mouse button outside our own events has no safe API.
fn button_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SWAPBUTTON};
    // SAFETY: both calls only read global input state.
    unsafe {
        let key = if GetSystemMetrics(SM_SWAPBUTTON) != 0 {
            VK_RBUTTON
        } else {
            VK_LBUTTON
        };
        GetAsyncKeyState(i32::from(key.0)) < 0
    }
}

#[cfg(target_os = "macos")]
fn button_down() -> bool {
    objc2_app_kit::NSEvent::pressedMouseButtons() & 1 != 0
}

#[cfg(not(any(windows, target_os = "macos")))]
fn button_down() -> bool {
    false
}

/// A one-tab window is being moved by its title bar: over another window's tab bar it offers
/// to join, and joins on release. Windows moves the window itself, so snapping still works.
pub fn moved(app: &AppHandle, label: &str) {
    let drags = app.state::<TabDrags>();
    if !label.starts_with("tab-")
        || !drags
            .bars
            .lock()
            .is_ok_and(|b| b.get(label).is_some_and(|b| b.single))
        || drags.drags.lock().map_or(true, |d| d.contains_key(label))
        || crate::spare::is(app, label)
        || !button_down()
    {
        return;
    }
    if !drags
        .title_drags
        .lock()
        .is_ok_and(|mut t| t.insert(label.to_owned()))
    {
        return;
    }
    let app = app.clone();
    let label = label.to_owned();
    tauri::async_runtime::spawn(async move {
        let title = app
            .get_webview_window(&label)
            .and_then(|w| w.title().ok())
            .unwrap_or_default()
            .replace("Hopsh — ", "");
        let mut over: Option<String> = None;
        while button_down() {
            let hit = app.cursor_position().ok().and_then(|p| {
                let unlocked = rooms(&app)
                    .of_window(&label)
                    .is_some_and(|r| r.state::<Arc<AppState>>().is_unlocked());
                bar_at(&app, &label, (p.x, p.y), unlocked)
            });
            let now = hit.as_ref().map(|h| h.label.clone());
            if over != now
                && let Some(old) = &over
            {
                preview(&app, old, &label, None, (0.0, 0.0));
            }
            if let Some(h) = &hit {
                preview(&app, &h.label, &label, Some(title.clone()), (h.x, h.y));
            }
            over = now;
            tokio::time::sleep(Duration::from_millis(30)).await;
        }
        if let Some(to) = over {
            preview(&app, &to, &label, None, (0.0, 0.0));
            let _ = TabJoinEvent { to }.emit_to(&app, &label);
        }
        if let Ok(mut t) = app.state::<TabDrags>().title_drags.lock() {
            t.remove(&label);
        }
    });
}

/// The size a tab's new window gets: that of the window it left, unless that one fills the
/// screen.
pub(crate) fn detached_size(source: &WebviewWindow) -> (f64, f64) {
    let filled = source.is_maximized().unwrap_or(false) || crate::fullscreen::is_on(source);
    match source.inner_size() {
        Ok(size) if !filled => {
            let scale = source.scale_factor().unwrap_or(1.0);
            (
                f64::from(size.width) / scale,
                f64::from(size.height) / scale,
            )
        }
        _ => SIZE,
    }
}

/// Where a window of `size` (logical) goes for a tab at a screen point: the tab stays under
/// the pointer and the window stays on that screen.
fn detached_rect(app: &AppHandle, (x, y): (f64, f64), size: (f64, f64), held: bool) -> Rect {
    let monitor = work_area_at(app, x, y);
    let scale = monitor.map_or(1.0, |(_, scale)| scale);
    let at = (x - 120.0 * scale, y - 18.0 * scale);
    let size = (size.0 * scale, size.1 * scale);
    if held {
        (at.0, at.1, size.0, size.1)
    } else {
        settle(at, size, monitor.map(|(area, _)| area))
    }
}

fn round(r: Rect) -> (i32, i32, i32, i32) {
    (
        r.0.round() as i32,
        r.1.round() as i32,
        r.2.round() as i32,
        r.3.round() as i32,
    )
}

/// Tabs arrived in this window (merged by a drag): take them with `window_handoff_take`.
#[derive(Serialize, Deserialize, Clone, Type, Event)]
pub struct TabsArrivedEvent;

/// Open a new window for a tab dropped outside, at (x, y) relative to the source webview. `handoff` is
/// the tabs with their live session ids and scrollback (JSON), as for a tear-off.
/// Returns the label of the window that takes them.
#[tauri::command]
#[specta::specta]
pub async fn window_tab_drop(
    app: AppHandle,
    window: WebviewWindow,
    state: Mine<Arc<AppState>>,
    handoff: String,
    x: f64,
    y: f64,
) -> Result<String, AppError> {
    let pos = window
        .inner_position()
        .map_err(|e| AppError::internal("Could not locate the source window", e))?;
    let scale = window.scale_factor().unwrap_or(1.0);
    let point = (f64::from(pos.x) + x * scale, f64::from(pos.y) + y * scale);
    tear_off(&app, &state, &window, handoff, Some(point)).await
}

/// Another Hopsh window a tab can move to (tab menu, "Move to window").
#[derive(Serialize, Deserialize, Clone, Type)]
pub struct WindowEntry {
    pub label: String,
    /// The window's title: Hopsh, then the tab in front.
    pub title: String,
}

/// The other app windows (not quick terminals), main first.
#[tauri::command]
#[specta::specta]
pub fn window_list(
    app: AppHandle,
    window: WebviewWindow,
    state: Mine<Arc<AppState>>,
) -> Vec<WindowEntry> {
    let mut out: Vec<WindowEntry> = app
        .webview_windows()
        .into_iter()
        .filter(|(label, w)| {
            accepts_tab(window.label(), label, state.is_unlocked())
                && rooms(&app).same(window.label(), label)
                && w.is_visible().unwrap_or(false)
                && on_this_desktop(w)
        })
        .map(|(label, w)| WindowEntry {
            title: w.title().unwrap_or_else(|_| "Hopsh".to_owned()),
            label,
        })
        .collect();
    out.sort_by_key(|e| (!is_home(&e.label), e.label.clone()));
    out
}

/// Move tabs (a handoff, as for a tear-off) into another open window, and bring it up.
#[tauri::command]
#[specta::specta]
pub async fn window_tab_send(
    app: AppHandle,
    state: Mine<Arc<AppState>>,
    window: WebviewWindow,
    handoff: String,
    to: String,
) -> Result<(), AppError> {
    let Some(w) = app.get_webview_window(&to).filter(|w| {
        accepts_tab(window.label(), &to, state.is_unlocked())
            && rooms(&app).same(window.label(), &to)
            && on_this_desktop(w)
    }) else {
        return Err(AppError::invalid("That window is unavailable"));
    };
    send_handoff(&app, &state, window.label(), handoff, w).await
}

pub(crate) struct PendingHandoff {
    id: uuid::Uuid,
    data: String,
    from: String,
    session_ids: Vec<String>,
    taken: oneshot::Sender<()>,
}

fn queue_handoff(
    state: &AppState,
    label: &str,
    from: &str,
    data: String,
) -> Result<(uuid::Uuid, oneshot::Receiver<()>), AppError> {
    if data.len() > MAX_HANDOFF {
        return Err(AppError::invalid("Too much to move to another window"));
    }
    let payload: serde_json::Value =
        serde_json::from_str(&data).map_err(|_| AppError::invalid("Invalid tab data"))?;
    let adopted = payload
        .get("adopted")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| AppError::invalid("Invalid tab data"))?;
    let session_ids = adopted
        .iter()
        .filter_map(|pane| pane.get("id")?.as_str().map(str::to_owned))
        .collect();
    let id = uuid::Uuid::new_v4();
    let (taken, received) = oneshot::channel();
    state
        .handoffs
        .lock()
        .map_err(|e| AppError::internal("Could not queue the tab", e))?
        .entry(label.to_owned())
        .or_default()
        .push(PendingHandoff {
            id,
            data,
            from: from.to_owned(),
            session_ids,
            taken,
        });
    Ok((id, received))
}

fn cancel_handoff(state: &AppState, label: &str, id: uuid::Uuid) {
    if let Ok(mut all) = state.handoffs.lock()
        && let Some(queue) = all.get_mut(label)
    {
        queue.retain(|item| item.id != id);
        if queue.is_empty() {
            all.remove(label);
        }
    }
}

pub(crate) fn take_handoff(
    manager: &crate::sessions::SessionManager,
    state: &AppState,
    label: &str,
) -> Option<String> {
    let mut all = state.handoffs.lock().ok()?;
    let queue = all.get_mut(label)?;
    while !queue.is_empty() {
        let item = queue.remove(0);
        if !item.taken.is_closed() {
            for id in item.session_ids {
                manager.move_owner(&id, &item.from, label);
            }
            let _ = item.taken.send(());
            if queue.is_empty() {
                all.remove(label);
            }
            return Some(item.data);
        }
    }
    all.remove(label);
    None
}

async fn wait_for_handoff(
    state: &AppState,
    label: &str,
    id: uuid::Uuid,
    mut received: oneshot::Receiver<()>,
) -> Result<(), AppError> {
    if let Ok(Ok(())) = tokio::time::timeout(Duration::from_secs(12), &mut received).await {
        return Ok(());
    }
    // Cancel under the same lock as take_handoff, then check whether take won the race.
    cancel_handoff(state, label, id);
    received
        .try_recv()
        .map_err(|_| AppError::invalid("The destination window did not receive the tab"))
}

async fn send_handoff(
    app: &AppHandle,
    state: &AppState,
    from: &str,
    data: String,
    window: WebviewWindow,
) -> Result<(), AppError> {
    let label = window.label();
    let (id, received) = queue_handoff(state, label, from, data)?;
    if let Err(e) = TabsArrivedEvent.emit_to(app, label) {
        cancel_handoff(state, label, id);
        return Err(AppError::internal(
            "Could not notify the destination window",
            e,
        ));
    }
    if on_this_desktop(&window) {
        bring_up(&window);
    }
    wait_for_handoff(state, label, id, received).await
}

pub(crate) async fn tear_off(
    app: &AppHandle,
    state: &AppState,
    source: &WebviewWindow,
    data: String,
    at: Option<(f64, f64)>,
) -> Result<String, AppError> {
    let from = source.label();
    let profile = rooms(app)
        .id_of_window(from)
        .ok_or_else(|| AppError::invalid("This profile is closed"))?;
    let size = detached_size(source);
    if !is_quick(from)
        && let Some(ready) = crate::spare::take(app, &profile)
    {
        let label = ready.label().to_owned();
        let point = at.or_else(|| {
            let p = source.outer_position().ok()?;
            let scale = source.scale_factor().unwrap_or(1.0);
            Some((
                f64::from(p.x) + 160.0 * scale,
                f64::from(p.y) + 58.0 * scale,
            ))
        });
        if let Some(point) = point {
            put(&ready, detached_rect(app, point, size, false));
        }
        let (id, received) = queue_handoff(state, &label, from, data)?;
        // Its page takes the tab now, or as soon as it has loaded.
        let _ = TabsArrivedEvent.emit_to(app, &label);
        if let Err(e) = wait_for_handoff(state, &label, id, received).await {
            let _ = ready.destroy();
            return Err(e);
        }
        bring_up(&ready);
        return Ok(label);
    }
    let label = new_label(if is_quick(from) { "quick-tab" } else { "tab" });
    let (id, received) = queue_handoff(state, &label, from, data)?;
    let window = match build_window(app, &label, &profile, at.map(|p| (p, size))).await {
        Ok(window) => window,
        Err(e) => {
            cancel_handoff(state, &label, id);
            return Err(e);
        }
    };
    if let Err(e) = wait_for_handoff(state, &label, id, received).await {
        let _ = window.destroy();
        return Err(e);
    }
    Ok(label)
}

/// Longest a new window stays hidden waiting for its first frame.
const SHOW_FALLBACK: std::time::Duration = std::time::Duration::from_secs(4);

/// A new window opens hidden and the page shows it once it has painted (no black frame
/// while WebView2 starts). If the page never says so, it is shown anyway.
pub fn show_when_painted(w: WebviewWindow) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SHOW_FALLBACK).await;
        if !w.is_visible().unwrap_or(true) {
            bring_up(&w);
        }
    });
}

/// A new window's size (logical pixels).
const SIZE: (f64, f64) = (1000.0, 680.0);

/// A rectangle: x, y, width, height (logical pixels).
pub(crate) type Rect = (f64, f64, f64, f64);

/// The usable area (screen minus taskbar) of the monitor showing a screen point, or the
/// nearest monitor's when the point is on none (e.g. past the taskbar edge).
pub(crate) fn work_area_at(app: &AppHandle, x: f64, y: f64) -> Option<(Rect, f64)> {
    let areas: Vec<(Rect, f64)> = app
        .available_monitors()
        .ok()?
        .iter()
        .map(|m| {
            let scale = m.scale_factor();
            let a = m.work_area();
            (
                (
                    f64::from(a.position.x),
                    f64::from(a.position.y),
                    f64::from(a.size.width),
                    f64::from(a.size.height),
                ),
                scale,
            )
        })
        .collect();
    let gap = |r: &Rect| {
        let dx = (r.0 - x).max(0.0).max(x - (r.0 + r.2));
        let dy = (r.1 - y).max(0.0).max(y - (r.1 + r.3));
        dx.hypot(dy)
    };
    areas
        .into_iter()
        .min_by(|a, b| gap(&a.0).total_cmp(&gap(&b.0)))
}

/// How much of a window's width stays on the screen when it is dropped at the side.
const GRIP: f64 = 240.0;

/// Where a window let go at `at` stays: under the pointer, as far off the side as it was
/// held, but never below the screen or out of reach.
fn settle(at: (f64, f64), size: (f64, f64), area: Option<Rect>) -> Rect {
    let mut r = fit(at, size, area);
    if let Some((ax, _, aw, _)) = area {
        let grip = GRIP.min(r.2);
        r.0 = at.0.clamp(ax + grip - r.2, ax + aw - grip);
    }
    r
}

/// Place a window of `size` at `at`, moved (and shrunk if need be) to lie inside `area`.
fn fit(at: (f64, f64), size: (f64, f64), area: Option<Rect>) -> Rect {
    let Some((ax, ay, aw, ah)) = area else {
        return (at.0.max(0.0), at.1.max(0.0), size.0, size.1);
    };
    let w = size.0.min(aw);
    let h = size.1.min(ah);
    let x = at.0.clamp(ax, ax + aw - w);
    let y = at.1.clamp(ay, ay + ah - h);
    (x, y, w, h)
}

/// A full Hopsh window (any handoff for it is already stored), centred or at a screen point.
/// Built off the event-loop thread: callers may run on it, and creating a window there
/// would wait on itself.
pub async fn build_window(
    app: &AppHandle,
    label: &str,
    profile: &str,
    at: Option<((f64, f64), (f64, f64))>,
) -> Result<WebviewWindow, AppError> {
    let window = build_hidden(app, label, profile).await?;
    if let Some((point, size)) = at {
        put(&window, detached_rect(app, point, size, false));
    }
    show_when_painted(window.clone());
    Ok(window)
}

/// Bring a window up because the person asked for that one, wherever it is.
pub fn come_up(w: &WebviewWindow) {
    crate::rooms::is_back(w.app_handle(), w.label());
    if w.is_minimized().unwrap_or(false) {
        let _ = w.unminimize();
    }
    let _ = w.show();
    let _ = w.set_focus();
}

/// Show `to` exactly where `here` is, at once: the page changes, the window seems to stay.
pub fn take_place(to: &WebviewWindow, here: &WebviewWindow) {
    let filled = here.is_maximized().unwrap_or(false) || crate::fullscreen::is_on(here);
    still(to, true);
    same_desktop(to, here);
    if let (Ok(at), Ok(size)) = (here.outer_position(), here.outer_size()) {
        if to.is_maximized().unwrap_or(false) && !filled {
            let _ = to.unmaximize();
        }
        if filled {
            // On the same screen, and a size to go back to.
            let _ = to.set_position(tauri::PhysicalPosition::new(at.x + 60, at.y + 60));
        } else {
            frame(to, at, size);
        }
    }
    come_up(to);
    if filled {
        let _ = to.maximize();
    }
    still(to, false);
}

/// Put a new window next to another one, not exactly over it.
pub fn place_beside(to: &WebviewWindow, here: &WebviewWindow) {
    if here.is_maximized().unwrap_or(false) || crate::fullscreen::is_on(here) {
        return;
    }
    let (Ok(at), Ok(size)) = (here.outer_position(), here.outer_size()) else {
        return;
    };
    let step = 36.0 * here.scale_factor().unwrap_or(1.0);
    let (x, y) = (f64::from(at.x), f64::from(at.y));
    let area = work_area_at(here.app_handle(), x + step, y + step).map(|(area, _)| area);
    let size = (f64::from(size.width), f64::from(size.height));
    let (x, y, width, height) = fit((x + step, y + step), size, area);
    frame(
        to,
        tauri::PhysicalPosition::new(x as i32, y as i32),
        tauri::PhysicalSize::new(width as u32, height as u32),
    );
}

/// Give a window exactly this outer frame. One that was never shown still counts a title bar it
/// doesn't have when it is told a size for its content.
#[cfg(windows)]
#[allow(unsafe_code)] // No safe API for it.
fn frame(w: &WebviewWindow, at: tauri::PhysicalPosition<i32>, size: tauri::PhysicalSize<u32>) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{SWP_NOACTIVATE, SWP_NOZORDER, SetWindowPos};
    let Ok(hwnd) = w.hwnd() else { return };
    let (width, height) = (size.width.cast_signed(), size.height.cast_signed());
    // SAFETY: the handle is of a live window of ours.
    unsafe {
        let _ = SetWindowPos(
            HWND(hwnd.0),
            None,
            at.x,
            at.y,
            width,
            height,
            SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
}

#[cfg(not(windows))]
fn frame(w: &WebviewWindow, at: tauri::PhysicalPosition<i32>, size: tauri::PhysicalSize<u32>) {
    let _ = w.set_position(at);
    let _ = w.set_size(size);
}

/// Out of sight; what it shows goes on.
pub fn leave(w: &WebviewWindow) {
    still(w, true);
    let _ = w.hide();
    still(w, false);
}

/// Windows fades windows in and out; not when one takes another's place.
#[cfg(windows)]
#[allow(unsafe_code)] // No safe API for it.
fn still(w: &WebviewWindow, on: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{DWMWA_TRANSITIONS_FORCEDISABLED, DwmSetWindowAttribute};
    use windows::core::BOOL;
    let Ok(hwnd) = w.hwnd() else { return };
    let on = BOOL::from(on);
    // SAFETY: the handle is of a live window of ours, and the value outlives the call.
    unsafe {
        let _ = DwmSetWindowAttribute(
            HWND(hwnd.0),
            DWMWA_TRANSITIONS_FORCEDISABLED,
            (&raw const on).cast(),
            size_of::<BOOL>() as u32,
        );
    }
}

#[cfg(not(windows))]
fn still(_: &WebviewWindow, _: bool) {}

/// A window that was last seen on another virtual desktop comes to this one's.
#[cfg(windows)]
#[allow(unsafe_code)] // IVirtualDesktopManager has no safe API.
fn same_desktop(to: &WebviewWindow, here: &WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
    };
    use windows::Win32::UI::Shell::{IVirtualDesktopManager, VirtualDesktopManager};
    let (Ok(to), Ok(here)) = (to.hwnd(), here.hwnd()) else {
        return;
    };
    // SAFETY: both handles are of live windows of ours; COM is balanced on this thread after
    // the manager is released.
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        if let Ok(m) =
            CoCreateInstance::<_, IVirtualDesktopManager>(&VirtualDesktopManager, None, CLSCTX_ALL)
            && let Ok(desktop) = m.GetWindowDesktopId(HWND(here.0))
        {
            let _ = m.MoveWindowToDesktop(HWND(to.0), &raw const desktop);
        }
        if initialized {
            CoUninitialize();
        }
    }
}

#[cfg(not(windows))]
fn same_desktop(_: &WebviewWindow, _: &WebviewWindow) {}

/// Whether the window in front belongs to Hopsh (a file picker of ours counts).
#[cfg(windows)]
#[allow(unsafe_code)] // Which program is in front has no safe API.
pub fn hopsh_in_front(_: &AppHandle) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    let mut pid = 0;
    // SAFETY: a null or stale handle leaves `pid` at 0.
    unsafe { GetWindowThreadProcessId(GetForegroundWindow(), Some(&raw mut pid)) };
    pid == std::process::id()
}

#[cfg(target_os = "macos")]
pub fn hopsh_in_front(_: &AppHandle) -> bool {
    objc2_app_kit::NSRunningApplication::currentApplication().isActive()
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn hopsh_in_front(app: &AppHandle) -> bool {
    app.webview_windows()
        .values()
        .any(|w| w.is_focused().unwrap_or(false))
}

/// Move and size a window (physical pixels).
pub(crate) fn put(window: &WebviewWindow, rect: Rect) {
    let (x, y, width, height) = round(rect);
    let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    let _ = window.set_size(tauri::PhysicalSize::new(
        width.unsigned_abs(),
        height.unsigned_abs(),
    ));
}

/// A window of a profile that isn't shown yet.
pub(crate) async fn build_hidden(
    app: &AppHandle,
    label: &str,
    profile: &str,
) -> Result<WebviewWindow, AppError> {
    // Before it is there: its page asks at once.
    rooms(app).bind(label, profile);
    let quick = is_quick(label);
    let size = if quick { (900.0, 520.0) } else { SIZE };
    let b = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()));
    let built = crate::webview::apply(b, app)
        .title(if quick {
            "Hopsh quick terminal"
        } else {
            "Hopsh"
        })
        .inner_size(size.0, size.1)
        .min_inner_size(
            if quick { 480.0 } else { 720.0 },
            if quick { 280.0 } else { 460.0 },
        )
        .center()
        .visible(false)
        // Opening must not take the mouse from the page a tab is being dragged from.
        .focused(false)
        .build();
    let window = match built {
        Ok(window) => window,
        Err(e) => {
            rooms(app).unbind(label);
            return Err(AppError::internal("Could not open the window", e));
        }
    };
    #[cfg(windows)]
    if quick {
        let tagged = window.clone();
        let _ =
            window.run_on_main_thread(move || crate::platform::set_quick_taskbar_identity(&tagged));
    }
    Ok(window)
}

#[cfg(test)]
mod fit_tests {
    use super::{fit, settle};

    const SCREEN: Option<(f64, f64, f64, f64)> = Some((0.0, 0.0, 1920.0, 1150.0));

    #[test]
    fn dropped_on_the_taskbar_opens_above_it() {
        assert_eq!(
            fit((800.0, 1170.0), (1000.0, 680.0), SCREEN),
            (800.0, 470.0, 1000.0, 680.0)
        );
    }

    #[test]
    fn off_the_left_or_right_edge_comes_back_on_screen() {
        assert_eq!(fit((-300.0, 100.0), (1000.0, 680.0), SCREEN).0, 0.0);
        assert_eq!(fit((1800.0, 100.0), (1000.0, 680.0), SCREEN).0, 920.0);
    }

    #[test]
    fn let_go_at_the_side_stays_there_within_reach() {
        let size = (1000.0, 680.0);
        assert_eq!(settle((1300.0, 100.0), size, SCREEN).0, 1300.0);
        assert_eq!(settle((1900.0, 100.0), size, SCREEN).0, 1680.0);
        assert_eq!(settle((-990.0, 100.0), size, SCREEN).0, -760.0);
        assert_eq!(settle((100.0, 1100.0), size, SCREEN).1, 470.0);
    }

    #[test]
    fn a_small_screen_shrinks_the_window() {
        let r = fit((0.0, 0.0), (1000.0, 680.0), Some((0.0, 0.0, 800.0, 600.0)));
        assert_eq!(r, (0.0, 0.0, 800.0, 600.0));
    }

    #[test]
    fn inside_the_screen_stays_where_dropped() {
        assert_eq!(
            fit((200.0, 150.0), (1000.0, 680.0), SCREEN),
            (200.0, 150.0, 1000.0, 680.0)
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attach_respects_window_kind_and_vault_state() {
        assert!(!accepts_tab("main", "main", true));
        assert!(accepts_tab("tab-1", "main", true));
        assert!(!accepts_tab("tab-1", "main", false));
        assert!(!accepts_tab("main", "quick", true));
        assert!(accepts_tab("quick-tab-1", "quick", false));
    }

    #[test]
    fn window_kinds() {
        assert!(is_quick("quick") && is_quick("quick-1a2b"));
        assert!(!is_quick("main") && !is_quick("quicker"));
        assert!(is_home("main") && is_home("main-abc"));
        assert!(!is_home("win-abc") && !is_home("mainly"));
        for app in ["main", "main-abc", "win-abc", "tab-abc"] {
            assert!(is_app(app), "{app}");
        }
        assert!(!is_app("quick") && !is_app("settings"));
    }
}
