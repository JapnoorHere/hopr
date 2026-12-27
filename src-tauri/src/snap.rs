//! Windows 11 snap layouts on Hopsh's own Maximize button.
//!
//! Windows offers them only over something that answers "this is a maximize button" to a hit
//! test, and the page can't: it lives in a child window of its own. So a small window that
//! draws nothing sits over the button and answers. The button then never sees the mouse, so
//! the page is told when the pointer is over it.

use hopsh_core::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::WebviewWindow;
use tauri_specta::Event;

/// Where the Maximize button is in the page (logical pixels).
#[derive(Clone, Copy, Deserialize, Type)]
#[cfg_attr(not(windows), allow(dead_code))] // Only Windows has snap layouts.
pub struct ButtonBox {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// The pointer came over, or left, the Maximize button.
#[derive(Clone, Serialize, Deserialize, Type, Event)]
pub struct SnapHoverEvent {
    over: bool,
}

/// Put the cover over the Maximize button, or take it away.
#[tauri::command]
#[specta::specta]
pub fn window_snap_button(window: WebviewWindow, at: Option<ButtonBox>) -> Result<(), AppError> {
    #[cfg(windows)]
    {
        let w = window.clone();
        window
            .run_on_main_thread(move || windows_impl::place(&w, at))
            .map_err(|e| AppError::internal("Could not place the maximize button", e))?;
    }
    #[cfg(not(windows))]
    let _ = (window, at);
    Ok(())
}

#[cfg(windows)]
#[allow(unsafe_code)] // Hit testing and child windows have no safe API (CODING-STANDARDS §3.4).
mod windows_impl {
    use super::{ButtonBox, SnapHoverEvent};
    use tauri::{AppHandle, Manager, WebviewWindow};
    use tauri_specta::Event;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::Graphics::Gdi::ValidateRect;
    use windows::Win32::UI::Controls::WM_MOUSELEAVE;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT, TrackMouseEvent,
    };
    use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, FindWindowExW, HTMAXBUTTON, HWND_TOP, IDC_ARROW, LoadCursorW, SW_HIDE,
        SWP_NOACTIVATE, SWP_SHOWWINDOW, SetCursor, SetWindowPos, ShowWindow, WINDOW_EX_STYLE,
        WM_ERASEBKGND, WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDBLCLK, WM_NCLBUTTONDOWN,
        WM_NCLBUTTONUP, WM_NCMOUSELEAVE, WM_NCMOUSEMOVE, WM_PAINT, WM_SETCURSOR, WS_CHILD,
        WS_CLIPSIBLINGS,
    };
    use windows::core::w;

    const SUBCLASS: usize = 0x686f_7072;

    struct Cover {
        app: AppHandle,
        label: String,
        over: std::cell::Cell<bool>,
    }

    impl Cover {
        fn hover(&self, over: bool) {
            if self.over.replace(over) != over {
                let _ = SnapHoverEvent { over }.emit_to(&self.app, &self.label);
            }
        }
    }

    pub fn place(window: &WebviewWindow, at: Option<ButtonBox>) {
        let Ok(parent) = window.hwnd() else { return };
        let parent = HWND(parent.0);
        let scale = window.scale_factor().unwrap_or(1.0);
        // SAFETY: runs on the thread that owns the window, whose handle is live. The cover is a
        // child of it, so Windows destroys it with its parent, and `watch` then frees `Cover`.
        unsafe {
            let found = FindWindowExW(Some(parent), None, w!("STATIC"), w!("hopsh-snap")).ok();
            let Some(at) = at else {
                if let Some(cover) = found {
                    let _ = ShowWindow(cover, SW_HIDE);
                }
                return;
            };
            let cover = match found {
                Some(cover) => cover,
                None => {
                    let Ok(cover) = CreateWindowExW(
                        WINDOW_EX_STYLE(0),
                        w!("STATIC"),
                        w!("hopsh-snap"),
                        WS_CHILD | WS_CLIPSIBLINGS,
                        0,
                        0,
                        0,
                        0,
                        Some(parent),
                        None,
                        None,
                        None,
                    ) else {
                        return;
                    };
                    let data = Box::into_raw(Box::new(Cover {
                        app: window.app_handle().clone(),
                        label: window.label().to_owned(),
                        over: std::cell::Cell::new(false),
                    }));
                    if !SetWindowSubclass(cover, Some(watch), SUBCLASS, data as usize).as_bool() {
                        drop(Box::from_raw(data));
                        return;
                    }
                    cover
                }
            };
            let px = |v: f64| (v * scale).round() as i32;
            let _ = SetWindowPos(
                cover,
                Some(HWND_TOP),
                px(at.x),
                px(at.y),
                px(at.width),
                px(at.height),
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }

    unsafe extern "system" fn watch(
        hwnd: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        id: usize,
        data: usize,
    ) -> LRESULT {
        // SAFETY: `data` is the `Cover` boxed in `place`; it is freed only on WM_NCDESTROY, the
        // last message this window gets, after the subclass is removed.
        unsafe {
            let cover = &*(data as *const Cover);
            match message {
                WM_NCHITTEST => return LRESULT(HTMAXBUTTON as isize),
                WM_NCMOUSEMOVE => {
                    if !cover.over.get() {
                        let mut track = TRACKMOUSEEVENT {
                            cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                            dwFlags: TME_LEAVE | TME_NONCLIENT,
                            hwndTrack: hwnd,
                            dwHoverTime: 0,
                        };
                        let _ = TrackMouseEvent(&mut track);
                    }
                    cover.hover(true);
                    return LRESULT(0);
                }
                WM_NCMOUSELEAVE | WM_MOUSELEAVE => cover.hover(false),
                // Handled on release, like any button; a double-click is two of them.
                WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK => return LRESULT(0),
                WM_NCLBUTTONUP => {
                    if let Some(w) = cover.app.get_webview_window(&cover.label) {
                        let _ = if w.is_maximized().unwrap_or(false) {
                            w.unmaximize()
                        } else {
                            w.maximize()
                        };
                    }
                    return LRESULT(0);
                }
                WM_SETCURSOR => {
                    if let Ok(arrow) = LoadCursorW(None, IDC_ARROW) {
                        SetCursor(Some(arrow));
                    }
                    return LRESULT(1);
                }
                // Draws nothing: the button in the page shows through.
                WM_ERASEBKGND => return LRESULT(1),
                WM_PAINT => {
                    let _ = ValidateRect(Some(hwnd), None);
                    return LRESULT(0);
                }
                WM_NCDESTROY => {
                    let _ = RemoveWindowSubclass(hwnd, Some(watch), id);
                    drop(Box::from_raw(data as *mut Cover));
                }
                _ => {}
            }
            DefSubclassProc(hwnd, message, wparam, lparam)
        }
    }
}
