//! The text of open terminals, kept for the next start when the user asks for it (Settings,
//! Terminal). One file per terminal, encrypted with the vault like every other secret: server
//! output often holds some.

use std::path::PathBuf;

use hopsh_core::{AppError, ErrorCode};
use tauri::State;

use crate::state::AppState;

/// Bound to its terminal, so one file can't be passed off as another's.
fn aad(key: &str) -> Vec<u8> {
    format!("terminal.scrollback:{key}").into_bytes()
}

/// Most text kept for one terminal.
const MAX_TEXT: usize = 1024 * 1024;

fn io_err(e: &std::io::Error) -> AppError {
    AppError::new(ErrorCode::Storage, "Couldn't keep the terminal's text")
        .with_detail(e.to_string())
}

fn dir(state: &AppState) -> PathBuf {
    state.data_dir().join("scrollback")
}

/// A terminal's file, refusing any key that isn't one the UI makes (a UUID).
fn path_of(state: &AppState, key: &str) -> Result<PathBuf, AppError> {
    uuid::Uuid::parse_str(key)
        .map(|id| dir(state).join(id.to_string()))
        .map_err(|_| AppError::invalid("Not a terminal"))
}

/// Keep a terminal's text. Saving happens by itself, so it doesn't count as activity and never
/// holds off the auto-lock.
#[tauri::command]
#[specta::specta]
pub async fn scrollback_save(
    state: State<'_, std::sync::Arc<AppState>>,
    key: String,
    text: String,
) -> Result<(), AppError> {
    if text.len() > MAX_TEXT {
        return Err(AppError::invalid("Too much text to keep"));
    }
    let path = path_of(&state, &key)?;
    let vault = state.vault_quietly()?;
    tokio::task::spawn_blocking(move || {
        let sealed = vault
            .encrypt(&aad(&key), text.as_bytes())
            .map_err(|e| AppError::internal("Couldn't keep the terminal's text", e))?;
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| io_err(&e))?;
        }
        std::fs::write(&path, sealed).map_err(|e| io_err(&e))
    })
    .await
    .map_err(|e| AppError::internal("Background task failed", e))?
}

/// A terminal's kept text; nothing when there is none, or it can't be read any more.
#[tauri::command]
#[specta::specta]
pub async fn scrollback_load(
    state: State<'_, std::sync::Arc<AppState>>,
    key: String,
) -> Result<Option<String>, AppError> {
    let path = path_of(&state, &key)?;
    let vault = state.vault_quietly()?;
    let Ok(sealed) = tokio::fs::read(&path).await else {
        return Ok(None);
    };
    Ok(vault
        .decrypt(&aad(&key), &sealed)
        .ok()
        .and_then(|text| String::from_utf8(text.to_vec()).ok()))
}

/// Delete the kept text of every terminal not listed.
#[tauri::command]
#[specta::specta]
pub async fn scrollback_keep(
    state: State<'_, std::sync::Arc<AppState>>,
    keys: Vec<String>,
) -> Result<(), AppError> {
    let Ok(mut files) = tokio::fs::read_dir(dir(&state)).await else {
        return Ok(());
    };
    while let Ok(Some(file)) = files.next_entry().await {
        let name = file.file_name();
        if !keys.iter().any(|k| name.to_str() == Some(k)) {
            tokio::fs::remove_file(file.path())
                .await
                .map_err(|e| io_err(&e))?;
        }
    }
    Ok(())
}
