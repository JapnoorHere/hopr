//! Hopr's windows: which window to bring up on the virtual desktop in front, and tabs dragged
//! out of a window (merged into the window under the pointer, or a new window there).
//!
//! Window kinds, by label: `main`; `win-*`, another full window (opened on a virtual desktop
//! with no Hopr window); `tab-*`, a window holding torn-off tabs (it closes with its last
//! tab); `quick` and `quick-*`, quick terminals.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use hopr_core::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_specta::Event;
use tokio::sync::oneshot;

use crate::state::AppState;

/// Biggest handoff accepted (scrollback for every pane of a tab).
const MAX_HANDOFF: usize = 64 * 1024 * 1024;

pub fn is_quick(label: &str) -> bool {
    label == "quick" || label.starts_with("quick-")
}

/// A window that shows the app with tabs (not a quick terminal).
pub fn is_app(label: &str) -> bool {
    label == "main" || label.starts_with("win-") || label.starts_with("tab-")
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

/// A new full Hopr window on the desktop in front (`win-*`).
pub fn open_app_window(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = window_new(app).await {
            eprintln!("hopr: window failed: {e}");
        }
    });
}

/// Open a full Hopr window on this desktop.
#[tauri::command]
#[specta::specta]
pub async fn window_new(app: AppHandle) -> Result<String, AppError> {
    let label = new_label("win");
    build_window(&app, &label, None).await?;
    Ok(label)
}

#[derive(Default)]
pub struct TabDrags {
    bars: Mutex<HashMap<String, DragBar>>,
    drags: Mutex<HashMap<String, DragSource>>,
}

#[derive(Clone, Copy, Deserialize, Type)]
pub struct DragBar {
    top: f64,
    height: f64,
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

#[derive(Clone, Serialize, Deserialize, Type, Event)]
pub struct TabAttachPreviewEvent {
    source: String,
    title: Option<String>,
}

#[tauri::command]
#[specta::specta]
pub fn window_drag_bar(window: WebviewWindow, drags: State<'_, TabDrags>, bar: Option<DragBar>) {
    if let Ok(mut bars) = drags.bars.lock() {
        if let Some(bar) = bar
            .filter(|b| b.height.is_finite() && b.height > 0.0 && b.top.is_finite() && b.top >= 0.0)
        {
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

fn bar_at(app: &AppHandle, from: &str, point: (f64, f64), unlocked: bool) -> Option<(String, f64)> {
    let bars = app.state::<TabDrags>().bars.lock().ok()?.clone();
    #[cfg(windows)]
    let order = window_order();
    let mut hit = None;
    for (label, w) in app.webview_windows() {
        if label == from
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
            .is_none_or(|(previous, _, _, _)| rank < *previous)
        {
            hit = Some((rank, label, top, scale));
        }
    }
    let (_, label, top, scale) = hit?;
    let bar = bars.get(&label)?;
    let start = top + bar.top * scale;
    let bottom = start + bar.height * scale;
    (point.1 >= start && point.1 < bottom && accepts_tab(from, &label, unlocked))
        .then_some((label, bottom))
}

fn preview(app: &AppHandle, target: &str, source: &str, title: Option<String>) {
    let _ = TabAttachPreviewEvent {
        source: source.to_owned(),
        title,
    }
    .emit_to(app, target);
}

/// Move a floating window and preview an eligible receiving tab bar without changing focus.
#[tauri::command]
#[specta::specta]
pub async fn window_drag_track(
    window: WebviewWindow,
    pointer: DragPointer,
    state: State<'_, Arc<AppState>>,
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
    let selected = target.as_ref().map(|(label, _)| label.clone());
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
    if previous != selected {
        if let Some(previous) = previous {
            preview(app, &previous, label, None);
        }
        if let Some(target) = &selected {
            preview(app, target, label, Some(pointer.title));
        }
    }
    if let Some((dx, dy)) = anchor {
        // Keep the receiving strip exposed while the floating window overlaps it.
        let y = target
            .as_ref()
            .map_or(point.1 - dy, |(_, bottom)| (point.1 - dy).max(bottom + 3.0));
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
            preview(app, &target, label, None);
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
    clear_tab_drag(window.app_handle(), window.label(), cancel);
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
    state: State<'_, Arc<AppState>>,
    handoff: String,
    x: f64,
    y: f64,
) -> Result<String, AppError> {
    let pos = window
        .inner_position()
        .map_err(|e| AppError::internal("Could not locate the source window", e))?;
    let scale = window.scale_factor().unwrap_or(1.0);
    let point = (f64::from(pos.x) + x * scale, f64::from(pos.y) + y * scale);
    tear_off(&app, &state, window.label(), handoff, Some(point)).await
}

/// Another Hopr window a tab can move to (tab menu, "Move to window").
#[derive(Serialize, Deserialize, Clone, Type)]
pub struct WindowEntry {
    pub label: String,
    /// The window's title: Hopr, then the tab in front.
    pub title: String,
}

/// The other app windows (not quick terminals), main first.
#[tauri::command]
#[specta::specta]
pub fn window_list(app: AppHandle, window: WebviewWindow) -> Vec<WindowEntry> {
    let mut out: Vec<WindowEntry> = app
        .webview_windows()
        .into_iter()
        .filter(|(label, w)| {
            accepts_tab(
                window.label(),
                label,
                app.state::<Arc<AppState>>().is_unlocked(),
            ) && w.is_visible().unwrap_or(false)
                && on_this_desktop(w)
        })
        .map(|(label, w)| WindowEntry {
            title: w.title().unwrap_or_else(|_| "Hopr".to_owned()),
            label,
        })
        .collect();
    out.sort_by_key(|e| (e.label != "main", e.label.clone()));
    out
}

/// Move tabs (a handoff, as for a tear-off) into another open window, and bring it up.
#[tauri::command]
#[specta::specta]
pub async fn window_tab_send(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    window: WebviewWindow,
    handoff: String,
    to: String,
) -> Result<(), AppError> {
    let Some(w) = app
        .get_webview_window(&to)
        .filter(|w| accepts_tab(window.label(), &to, state.is_unlocked()) && on_this_desktop(w))
    else {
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
    source: &str,
    data: String,
    at: Option<(f64, f64)>,
) -> Result<String, AppError> {
    let label = new_label(if is_quick(source) { "quick-tab" } else { "tab" });
    let (id, received) = queue_handoff(state, &label, source, data)?;
    let window = match build_window(app, &label, at).await {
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
type Rect = (f64, f64, f64, f64);

/// The usable area (screen minus taskbar) of the monitor showing a screen point, or the
/// nearest monitor's when the point is on none (e.g. past the taskbar edge).
fn work_area_at(app: &AppHandle, x: f64, y: f64) -> Option<(Rect, f64)> {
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

/// A full Hopr window (any handoff for it is already stored), centred or at a screen point.
/// Built off the event-loop thread: callers may run on it, and creating a window there
/// would wait on itself.
pub async fn build_window(
    app: &AppHandle,
    label: &str,
    at: Option<(f64, f64)>,
) -> Result<WebviewWindow, AppError> {
    let quick = is_quick(label);
    let size = if quick { (900.0, 520.0) } else { SIZE };
    let b = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()));
    let window = crate::webview::apply(b, app)
        .title(if quick { "Hopr quick terminal" } else { "Hopr" })
        .inner_size(size.0, size.1)
        .min_inner_size(
            if quick { 480.0 } else { 720.0 },
            if quick { 280.0 } else { 460.0 },
        )
        .center()
        .decorations(false)
        .visible(false)
        .build()
        .map_err(|e| AppError::internal("Could not open the destination window", e))?;
    if let Some((x, y)) = at {
        let monitor = work_area_at(app, x, y);
        let scale = monitor.map(|(_, scale)| scale).unwrap_or(1.0);
        let (x, y, width, height) = fit(
            (x - 120.0 * scale, y - 18.0 * scale),
            (size.0 * scale, size.1 * scale),
            monitor.map(|(area, _)| area),
        );
        let _ = window.set_position(tauri::PhysicalPosition::new(
            x.round() as i32,
            y.round() as i32,
        ));
        let _ = window.set_size(tauri::PhysicalSize::new(
            width.round() as u32,
            height.round() as u32,
        ));
    }
    #[cfg(windows)]
    if quick {
        let tagged = window.clone();
        let _ =
            window.run_on_main_thread(move || crate::platform::set_quick_taskbar_identity(&tagged));
    }
    show_when_painted(window.clone());
    Ok(window)
}

#[cfg(test)]
mod fit_tests {
    use super::fit;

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
        for app in ["main", "win-abc", "tab-abc"] {
            assert!(is_app(app), "{app}");
        }
        assert!(!is_app("quick") && !is_app("settings"));
    }
}
