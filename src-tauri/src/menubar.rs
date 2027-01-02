//! The menu bar a Mac app has at the top of the screen. The window sees a key first: these run
//! what it leaves, and are where people look things up.

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri_specta::Event;

#[cfg(target_os = "macos")]
pub use bar::init;

/// A command of the app (its id in `commands.ts`) was picked in the menu bar.
#[derive(Clone, Serialize, Deserialize, Type, Event)]
pub struct MenuCommandEvent {
    /// Command id.
    pub id: String,
}

#[cfg(target_os = "macos")]
mod bar {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
    use tauri::{AppHandle, Manager};
    use tauri_specta::Event;

    use super::MenuCommandEvent;

    /// Marks our own items: the tray's menu has some too, and every menu tells everyone.
    const RUN: &str = "run:";
    const QUIT: &str = "bar:quit";
    const WINDOW: &str = "bar:window";

    pub fn init(app: &AppHandle) -> tauri::Result<()> {
        let run = |id: &str, text: &str, keys: Option<&str>| {
            MenuItem::with_id(app, format!("{RUN}{id}"), text, true, keys)
        };
        let line = || PredefinedMenuItem::separator(app);
        let bar = Menu::with_items(
            app,
            &[
                &Submenu::with_items(
                    app,
                    "Hopsh",
                    true,
                    &[
                        &PredefinedMenuItem::about(app, None, None)?,
                        &line()?,
                        &run("settings", "Settings…", Some("Cmd+,"))?,
                        &run("lock", "Lock", None)?,
                        &line()?,
                        &PredefinedMenuItem::services(app, None)?,
                        &line()?,
                        &PredefinedMenuItem::hide(app, None)?,
                        &PredefinedMenuItem::hide_others(app, None)?,
                        &PredefinedMenuItem::show_all(app, None)?,
                        &line()?,
                        &MenuItem::with_id(app, QUIT, "Quit Hopsh", true, Some("Cmd+Q"))?,
                    ],
                )?,
                &Submenu::with_items(
                    app,
                    "File",
                    true,
                    &[
                        &run("tab.new", "New Tab", Some("Cmd+T"))?,
                        &MenuItem::with_id(app, WINDOW, "New Window", true, None::<&str>)?,
                        &run("host.new", "New Server", None)?,
                        &line()?,
                        &run("tab.close", "Close", Some("Cmd+W"))?,
                    ],
                )?,
                &Submenu::with_items(
                    app,
                    "Edit",
                    true,
                    &[
                        &PredefinedMenuItem::undo(app, None)?,
                        &PredefinedMenuItem::redo(app, None)?,
                        &line()?,
                        &PredefinedMenuItem::cut(app, None)?,
                        &PredefinedMenuItem::copy(app, None)?,
                        &PredefinedMenuItem::paste(app, None)?,
                        &PredefinedMenuItem::select_all(app, None)?,
                        &line()?,
                        &run("term.find", "Find", Some("Cmd+F"))?,
                    ],
                )?,
                &Submenu::with_items(
                    app,
                    "View",
                    true,
                    &[
                        &run("palette", "Search Everything", Some("Cmd+Shift+P"))?,
                        &line()?,
                        &run("pane.split.right", "Split Right", Some("Cmd+D"))?,
                        &run("pane.split.down", "Split Down", Some("Cmd+Shift+D"))?,
                        &line()?,
                        &run("font.bigger", "Bigger Text", Some("Cmd+="))?,
                        &run("font.smaller", "Smaller Text", Some("Cmd+-"))?,
                        &run("font.reset", "Normal Text", Some("Cmd+0"))?,
                        &line()?,
                        &run("view.fullscreen", "Full Screen", Some("Ctrl+Cmd+F"))?,
                    ],
                )?,
                &Submenu::with_items(
                    app,
                    "Window",
                    true,
                    &[
                        &PredefinedMenuItem::minimize(app, None)?,
                        &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
                        &line()?,
                        &run("tab.next", "Next Tab", None)?,
                        &run("tab.prev", "Previous Tab", None)?,
                    ],
                )?,
            ],
        )?;
        app.set_menu(bar)?;
        app.on_menu_event(|app, e| on_pick(app, e.id.as_ref()));
        Ok(())
    }

    fn on_pick(app: &AppHandle, id: &str) {
        match id {
            QUIT => crate::platform::quit(app),
            WINDOW => crate::winmgr::open_app_window(app),
            _ => {
                let Some(id) = id.strip_prefix(RUN) else {
                    return;
                };
                let front = app
                    .webview_windows()
                    .into_values()
                    .find(|w| w.is_focused().unwrap_or(false));
                // Every window is closed, and Hopsh waits in the Dock: this is why it was called.
                let Some(front) = front else {
                    crate::platform::show_main(app);
                    return;
                };
                let _ = MenuCommandEvent { id: id.to_owned() }.emit_to(app, front.label());
            }
        }
    }
}
