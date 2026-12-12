//! Full screen in one step.
//!
//! The window library gets there through other sizes (a maximized window shrinks first, a
//! normal one grows its frame), and each of them shows. Here the frame and the size change
//! together, and going back puts the window exactly where it was.

use hopsh_core::AppError;
use tauri::WebviewWindow;

/// Go to full screen, or back to the window as it was.
#[tauri::command]
#[specta::specta]
pub fn window_set_full_screen(window: WebviewWindow, on: bool) -> Result<(), AppError> {
    #[cfg(windows)]
    let done = {
        let w = window.clone();
        window.run_on_main_thread(move || {
            if let Ok(hwnd) = w.hwnd() {
                windows_impl::set(hwnd.0 as isize, on);
            }
        })
    };
    #[cfg(not(windows))]
    let done = window.set_fullscreen(on);
    done.map_err(|e| AppError::internal("Could not change full screen", e))
}

#[tauri::command]
#[specta::specta]
pub fn window_is_full_screen(window: WebviewWindow) -> bool {
    is_on(&window)
}

pub fn is_on(window: &WebviewWindow) -> bool {
    #[cfg(windows)]
    let on = window
        .hwnd()
        .is_ok_and(|h| windows_impl::is_on(h.0 as isize));
    #[cfg(not(windows))]
    let on = window.is_fullscreen().unwrap_or(false);
    on
}

#[cfg(windows)]
#[allow(unsafe_code)] // Window styles and sizes in one step have no safe API (CODING-STANDARDS).
mod windows_impl {
    use std::collections::HashMap;
    use std::sync::{LazyLock, Mutex, MutexGuard, PoisonError};

    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, HMONITOR, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
    };
    use windows::Win32::System::Com::{CLSCTX_ALL, CoCreateInstance};
    use windows::Win32::UI::Shell::{
        DefSubclassProc, ITaskbarList2, RemoveWindowSubclass, SetWindowSubclass, TaskbarList,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GWL_STYLE, GetWindowLongW, GetWindowPlacement, GetWindowRect, HTCLIENT, IsIconic,
        SET_WINDOW_POS_FLAGS, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER,
        SWP_NOSIZE, SWP_NOZORDER, SetWindowLongW, SetWindowPlacement, SetWindowPos,
        WINDOWPLACEMENT, WM_DISPLAYCHANGE, WM_NCCALCSIZE, WM_NCDESTROY, WM_NCHITTEST,
        WM_WINDOWPOSCHANGED, WS_CAPTION, WS_MAXIMIZE, WS_THICKFRAME,
    };

    const SUBCLASS: usize = 0x686f_6673;
    const FRAME: i32 = (WS_CAPTION.0 | WS_THICKFRAME.0) as i32;
    const MAXIMIZED: i32 = WS_MAXIMIZE.0 as i32;
    const STILL: SET_WINDOW_POS_FLAGS =
        SET_WINDOW_POS_FLAGS(SWP_NOZORDER.0 | SWP_NOOWNERZORDER.0 | SWP_NOACTIVATE.0);

    /// How a window looked before, and the screen it fills now.
    #[derive(Clone, Copy)]
    struct Before {
        style: i32,
        rect: RECT,
        placement: WINDOWPLACEMENT,
        screen: isize,
        /// In the middle of a change of ours.
        changing: bool,
    }

    /// The windows in full screen. Never held while a window is changed: that calls `watch`.
    static FULL: LazyLock<Mutex<HashMap<isize, Before>>> = LazyLock::new(Mutex::default);

    fn full() -> MutexGuard<'static, HashMap<isize, Before>> {
        FULL.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn is_on(window: isize) -> bool {
        full().contains_key(&window)
    }

    pub fn set(window: isize, on: bool) {
        if on == is_on(window) {
            return;
        }
        let hwnd = HWND(window as _);
        // SAFETY: runs on the thread that owns the window, whose handle is live.
        unsafe { if on { enter(hwnd) } else { leave(hwnd) } }
    }

    /// The screen a window is on: which one, and its bounds.
    unsafe fn screen(hwnd: HWND) -> (HMONITOR, RECT) {
        unsafe {
            let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            let _ = GetMonitorInfoW(monitor, &mut info);
            (monitor, info.rcMonitor)
        }
    }

    unsafe fn move_to(hwnd: HWND, r: RECT) {
        let flags = STILL | SWP_FRAMECHANGED;
        unsafe {
            let _ = SetWindowPos(
                hwnd,
                None,
                r.left,
                r.top,
                r.right - r.left,
                r.bottom - r.top,
                flags,
            );
        }
    }

    /// Without this the taskbar can stay in front.
    unsafe fn tell_taskbar(hwnd: HWND, on: bool) {
        unsafe {
            if let Ok(bar) = CoCreateInstance::<_, ITaskbarList2>(&TaskbarList, None, CLSCTX_ALL)
                && bar.HrInit().is_ok()
            {
                let _ = bar.MarkFullscreenWindow(hwnd, on);
            }
        }
    }

    unsafe fn enter(hwnd: HWND) {
        unsafe {
            let mut placement = WINDOWPLACEMENT {
                length: size_of::<WINDOWPLACEMENT>() as u32,
                ..Default::default()
            };
            let mut rect = RECT::default();
            if GetWindowPlacement(hwnd, &mut placement).is_err()
                || GetWindowRect(hwnd, &mut rect).is_err()
                || !SetWindowSubclass(hwnd, Some(watch), SUBCLASS, 0).as_bool()
            {
                return;
            }
            let style = GetWindowLongW(hwnd, GWL_STYLE);
            let (monitor, bounds) = screen(hwnd);
            let before = Before {
                style,
                rect,
                placement,
                screen: monitor.0 as isize,
                changing: true,
            };
            full().insert(hwnd.0 as isize, before);
            // A normal window grows first: without its frame it would show at its old size.
            if style & MAXIMIZED == 0 {
                move_to(hwnd, bounds);
            }
            SetWindowLongW(hwnd, GWL_STYLE, style & !(FRAME | MAXIMIZED));
            move_to(hwnd, bounds);
            tell_taskbar(hwnd, true);
            if let Some(b) = full().get_mut(&(hwnd.0 as isize)) {
                b.changing = false;
            }
        }
    }

    unsafe fn leave(hwnd: HWND) {
        let Some(before) = full().remove(&(hwnd.0 as isize)) else {
            return;
        };
        unsafe {
            let style = GetWindowLongW(hwnd, GWL_STYLE);
            let was = before.style & (FRAME | MAXIMIZED);
            SetWindowLongW(hwnd, GWL_STYLE, style | was);
            move_to(hwnd, before.rect);
            // Already there: this only gives back the size to restore to.
            if was & MAXIMIZED != 0 {
                let _ = SetWindowPlacement(hwnd, &before.placement);
            }
            tell_taskbar(hwnd, false);
        }
    }

    /// Fill the screen the window is on now.
    unsafe fn refit(hwnd: HWND) {
        unsafe {
            let (monitor, bounds) = screen(hwnd);
            if let Some(b) = full().get_mut(&(hwnd.0 as isize)) {
                b.screen = monitor.0 as isize;
                b.changing = true;
            }
            move_to(hwnd, bounds);
            if let Some(b) = full().get_mut(&(hwnd.0 as isize)) {
                b.changing = false;
            }
        }
    }

    /// Windows itself moved a full-screen window: to another screen it keeps filling, or to a
    /// size of its own, which ends full screen.
    unsafe fn moved(hwnd: HWND) {
        let key = hwnd.0 as isize;
        let Some(before) = full().get(&key).copied() else {
            return;
        };
        unsafe {
            if before.changing || IsIconic(hwnd).as_bool() {
                return;
            }
            let (monitor, bounds) = screen(hwnd);
            let mut rect = RECT::default();
            if GetWindowRect(hwnd, &mut rect).is_err() || rect == bounds {
                return;
            }
            if monitor.0 as isize != before.screen {
                refit(hwnd);
                return;
            }
            full().remove(&key);
            let style = GetWindowLongW(hwnd, GWL_STYLE);
            SetWindowLongW(hwnd, GWL_STYLE, style | before.style & FRAME);
            let flags = STILL | SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE;
            let _ = SetWindowPos(hwnd, None, 0, 0, 0, 0, flags);
            tell_taskbar(hwnd, false);
        }
    }

    unsafe extern "system" fn watch(
        hwnd: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        id: usize,
        _: usize,
    ) -> LRESULT {
        // SAFETY: called by Windows on the window's own thread with a live handle.
        unsafe {
            match message {
                // The page fills the whole window, and no edge can be dragged.
                WM_NCCALCSIZE if wparam.0 != 0 && is_on(hwnd.0 as isize) => return LRESULT(0),
                WM_NCHITTEST if is_on(hwnd.0 as isize) => return LRESULT(HTCLIENT as isize),
                WM_WINDOWPOSCHANGED => {
                    let done = DefSubclassProc(hwnd, message, wparam, lparam);
                    moved(hwnd);
                    return done;
                }
                WM_DISPLAYCHANGE => {
                    let done = DefSubclassProc(hwnd, message, wparam, lparam);
                    if is_on(hwnd.0 as isize) && !IsIconic(hwnd).as_bool() {
                        refit(hwnd);
                    }
                    return done;
                }
                WM_NCDESTROY => {
                    full().remove(&(hwnd.0 as isize));
                    let _ = RemoveWindowSubclass(hwnd, Some(watch), id);
                }
                _ => {}
            }
            DefSubclassProc(hwnd, message, wparam, lparam)
        }
    }
}
