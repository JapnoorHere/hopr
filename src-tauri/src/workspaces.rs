//! Workspace IPC (R6): named layouts, the autosaved last session, the startup workspace.

use std::collections::BTreeMap;
use std::sync::Arc;

use hopsh_core::AppError;
use hopsh_core::model::Workspace;
use serde::Deserialize;
use serde_json::{Value, json};
use tauri::{Manager, WebviewWindow};

use crate::rooms::Mine;
use crate::state::AppState;

type S = Mine<Arc<AppState>>;

fn check_layout(layout_json: &str) -> Result<(), AppError> {
    if layout_json.len() > 512 * 1024
        || serde_json::from_str::<serde_json::Value>(layout_json).is_err()
    {
        return Err(AppError::invalid("Invalid workspace layout"));
    }
    Ok(())
}

/// Every workspace (the autosave first).
#[tauri::command]
#[specta::specta]
pub async fn workspaces_list(state: S) -> Result<Vec<Workspace>, AppError> {
    state.require_unlocked()?;
    Ok(state.store.list_workspaces().await?)
}

/// Save the current layout under a name (same name replaces).
#[tauri::command]
#[specta::specta]
pub async fn workspace_save(
    state: S,
    name: String,
    layout_json: String,
) -> Result<Workspace, AppError> {
    state.require_unlocked()?;
    let name = name.trim();
    if name.is_empty() || name.len() > 80 || name.chars().any(char::is_control) {
        return Err(AppError::invalid("Enter a name (up to 80 characters)"));
    }
    check_layout(&layout_json)?;
    Ok(state.store.save_workspace(name, &layout_json).await?)
}

/// Tabs in a single full Hopsh window, sent using the saved-workspace format.
#[derive(Deserialize)]
pub(crate) struct WindowLayout {
    version: u32,
    tabs: Vec<Value>,
    active: usize,
}

fn combined_layout(windows: &BTreeMap<String, WindowLayout>) -> String {
    let mut tabs = Vec::new();
    let mut active = 0;
    for (label, layout) in windows {
        if crate::winmgr::is_home(label) {
            active = tabs.len() + layout.active.min(layout.tabs.len().saturating_sub(1));
        }
        tabs.extend_from_slice(&layout.tabs);
    }
    json!({"version": 1, "tabs": tabs, "active": active}).to_string()
}

pub(crate) async fn forget_window(state: &AppState, label: &str) {
    let mut windows = state.workspace_windows.lock().await;
    let removed = windows.remove(label).is_some();
    if removed && !windows.is_empty() && state.is_unlocked() {
        let _ = state
            .store
            .autosave_workspace(&combined_layout(&windows))
            .await;
    }
}

/// Overwrite this window's contribution to the autosaved last session.
#[tauri::command]
#[specta::specta]
pub async fn workspace_autosave(
    window: WebviewWindow,
    state: S,
    layout_json: String,
) -> Result<(), AppError> {
    // Autosave isn't user activity, so it must not postpone auto-lock.
    if !state.is_unlocked() {
        return Ok(());
    }
    check_layout(&layout_json)?;
    let layout: WindowLayout = serde_json::from_str(&layout_json)
        .map_err(|_| AppError::invalid("Invalid workspace layout"))?;
    if layout.version != 1 {
        return Err(AppError::invalid("Invalid workspace layout"));
    }
    let mut windows = state.workspace_windows.lock().await;
    let label = window.label();
    if window.app_handle().get_webview_window(label).is_none() || !state.is_unlocked() {
        return Ok(());
    }
    if layout.tabs.is_empty() {
        windows.remove(label);
    } else {
        windows.insert(label.to_owned(), layout);
    }
    Ok(state
        .store
        .autosave_workspace(&combined_layout(&windows))
        .await?)
}

/// Delete a named workspace.
#[tauri::command]
#[specta::specta]
pub async fn workspace_delete(state: S, id: String) -> Result<(), AppError> {
    state.require_unlocked()?;
    Ok(state.store.delete_workspace(&id).await?)
}

/// Open this workspace at startup (`null` = none).
#[tauri::command]
#[specta::specta]
pub async fn workspace_set_startup(state: S, id: Option<String>) -> Result<(), AppError> {
    state.require_unlocked()?;
    Ok(state.store.set_startup_workspace(id.as_deref()).await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn autosave_combines_windows_and_keeps_primary_focus() {
        let windows = BTreeMap::from([
            (
                "main".to_owned(),
                WindowLayout {
                    version: 1,
                    tabs: vec![json!("one"), json!("two")],
                    active: 1,
                },
            ),
            (
                "win-other".to_owned(),
                WindowLayout {
                    version: 1,
                    tabs: vec![json!("three")],
                    active: 0,
                },
            ),
        ]);
        let saved: Value = serde_json::from_str(&combined_layout(&windows)).unwrap();
        assert_eq!(
            saved,
            json!({"version": 1, "tabs": ["one", "two", "three"], "active": 1})
        );
    }
}
