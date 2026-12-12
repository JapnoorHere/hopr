//! One window kept ready for a tab that leaves its window. It is made when a tab drag first
//! leaves the strip, follows the pointer like a real window, and becomes the tab's window on
//! release, so nothing has to start at that moment. Unused, it goes away after a minute.
//!
//! It must never take focus while it follows the pointer: the page being dragged from would
//! lose the mouse and the drag with it. Tauri has no "show without activating", so showing,
//! moving and hiding go to Windows directly.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use hopsh_core::AppError;
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::winmgr;

/// How long an unused spare window is kept.
const KEEP: Duration = Duration::from_secs(60);

#[derive(Default)]
struct Slot {
    label: Option<String>,
    /// Its page has painted, so it can be shown.
    painted: bool,
    shown: bool,
}

#[derive(Default)]
pub struct Spare {
    slot: Mutex<Slot>,
    /// Counts uses, so an old expiry timer doesn't remove a window used since.
    uses: AtomicU64,
}

fn spare(app: &AppHandle) -> tauri::State<'_, Spare> {
    app.state::<Spare>()
}

/// Whether a window is the spare one (it isn't "open" as far as people are concerned).
pub fn is(app: &AppHandle, label: &str) -> bool {
    spare(app)
        .slot
        .lock()
        .is_ok_and(|s| s.label.as_deref() == Some(label))
}

/// Windows people can see or bring back: every one but the spare and the main window.
pub fn others_open(app: &AppHandle) -> bool {
    app.webview_windows()
        .keys()
        .any(|label| label != "main" && !is(app, label))
}

/// The spare window's page painted: true when this was the spare (which must not be shown yet).
pub fn painted(app: &AppHandle, label: &str) -> bool {
    let state = spare(app);
    let Ok(mut slot) = state.slot.lock() else {
        return false;
    };
    let mine = slot.label.as_deref() == Some(label);
    if mine {
        slot.painted = true;
    }
    mine
}

/// Its window is gone.
pub fn forget(app: &AppHandle, label: &str) {
    let state = spare(app);
    if let Ok(mut slot) = state.slot.lock()
        && slot.label.as_deref() == Some(label)
    {
        *slot = Slot::default();
    }
}

/// Close it, if there is one (Hopsh is quitting).
pub fn close(app: &AppHandle) {
    let label = spare(app)
        .slot
        .lock()
        .ok()
        .and_then(|mut s| std::mem::take(&mut *s).label);
    if let Some(w) = label.and_then(|l| app.get_webview_window(&l)) {
        let _ = w.destroy();
    }
}

/// Its label, while there is one.
pub fn label(app: &AppHandle) -> Option<String> {
    spare(app).slot.lock().ok()?.label.clone()
}

/// Take it for a tab, when there is one.
pub fn take(app: &AppHandle) -> Option<WebviewWindow> {
    let state = spare(app);
    let label = std::mem::take(&mut *state.slot.lock().ok()?).label?;
    app.get_webview_window(&label)
}

#[cfg(windows)]
#[allow(unsafe_code)] // Showing a window without activating it has no safe API.
fn place(w: &WebviewWindow, rect: Option<(i32, i32, i32, i32)>) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        HWND_TOP, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
        SWP_SHOWWINDOW, SetWindowPos,
    };
    let Ok(hwnd) = w.hwnd() else { return };
    let hwnd = HWND(hwnd.0);
    // SAFETY: the handle belongs to a live window of this app; the call only moves, shows or
    // hides it.
    unsafe {
        let _ = match rect {
            Some((x, y, width, height)) => SetWindowPos(
                hwnd,
                Some(HWND_TOP),
                x,
                y,
                width,
                height,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            ),
            None => SetWindowPos(
                hwnd,
                None,
                0,
                0,
                0,
                0,
                SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_HIDEWINDOW,
            ),
        };
    }
}

#[cfg(not(windows))]
fn place(_: &WebviewWindow, _: Option<(i32, i32, i32, i32)>) {}

/// Show it at a place (physical pixels), or hide it. True while it is shown.
pub fn follow(app: &AppHandle, rect: Option<(i32, i32, i32, i32)>) -> bool {
    let state = spare(app);
    let label = {
        let Ok(mut slot) = state.slot.lock() else {
            return false;
        };
        if !slot.painted || (rect.is_none() && !slot.shown) {
            return false;
        }
        slot.shown = rect.is_some();
        slot.label.clone()
    };
    if let Some(w) = label.and_then(|l| app.get_webview_window(&l)) {
        place(&w, rect);
    }
    cfg!(windows) && rect.is_some()
}

/// A tab is being dragged out: have a window ready for it.
#[tauri::command]
#[specta::specta]
pub async fn window_prepare(app: AppHandle) -> Result<(), AppError> {
    let state = spare(&app);
    let used = state.uses.fetch_add(1, Ordering::Relaxed) + 1;
    let fresh = {
        let mut slot = state
            .slot
            .lock()
            .map_err(|e| AppError::internal("Could not prepare a window", e))?;
        if slot.label.is_none() {
            let label = winmgr::new_label("tab");
            slot.label = Some(label.clone());
            Some(label)
        } else {
            None
        }
    };
    if let Some(label) = fresh
        && let Err(e) = winmgr::build_hidden(&app, &label).await
    {
        forget(&app, &label);
        return Err(e);
    }
    let later = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(KEEP).await;
        if spare(&later).uses.load(Ordering::Relaxed) == used {
            close(&later);
        }
    });
    Ok(())
}
