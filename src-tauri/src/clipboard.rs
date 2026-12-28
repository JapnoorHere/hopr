//! Copying secrets (X9): written from Rust so the secret never passes through the web view,
//! kept out of clipboard history/sync where the OS allows, and cleared after a delay unless
//! the user has copied something else since.

use std::hash::{BuildHasher, RandomState};
use std::time::Duration;

use hopsh_core::AppError;

/// Settings key: seconds before a copied secret is cleared (0 = never).
pub const CLEAR_KEY: &str = "security.clipboard_clear_secs";
/// Default delay.
pub const CLEAR_DEFAULT: u32 = 30;

fn clip_err(e: arboard::Error) -> AppError {
    AppError::internal("Couldn't use the clipboard", e)
}

fn set_secret(clip: &mut arboard::Clipboard, text: &str) -> Result<(), arboard::Error> {
    #[cfg(windows)]
    {
        use arboard::SetExtWindows;
        clip.set().exclude_from_history().text(text)
    }
    #[cfg(target_os = "macos")]
    {
        use arboard::SetExtApple;
        clip.set().exclude_from_history().text(text)
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        use arboard::SetExtLinux;
        clip.set().exclude_from_history().text(text)
    }
}

/// On Linux what is copied lives in the program it came from: without this it would be gone as
/// soon as the copying is done.
fn keep(clip: arboard::Clipboard) {
    #[cfg(target_os = "linux")]
    {
        static KEPT: std::sync::Mutex<Option<arboard::Clipboard>> = std::sync::Mutex::new(None);
        if let Ok(mut kept) = KEPT.lock() {
            *kept = Some(clip);
        }
    }
    #[cfg(not(target_os = "linux"))]
    drop(clip);
}

/// Copy text the page has (not a secret). The web views of macOS and Linux only allow it right
/// after a click, not when a program in the terminal asks for it.
#[tauri::command]
#[specta::specta]
pub async fn clipboard_write_text(text: String) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || {
        let mut clip = arboard::Clipboard::new().map_err(clip_err)?;
        clip.set_text(text).map_err(clip_err)?;
        keep(clip);
        Ok(())
    })
    .await
    .map_err(|e| AppError::internal("Background task failed", e))?
}

/// Copy `text`, then clear it after `clear_after_secs` (0 = leave it).
pub async fn copy_secret(text: String, clear_after_secs: u32) -> Result<(), AppError> {
    // Only a keyed hash of the secret is kept for the later comparison.
    let hasher = RandomState::new();
    let digest = hasher.hash_one(&text);
    tokio::task::spawn_blocking(move || {
        let mut clip = arboard::Clipboard::new().map_err(clip_err)?;
        set_secret(&mut clip, &text).map_err(clip_err)?;
        keep(clip);
        Ok::<_, AppError>(())
    })
    .await
    .map_err(|e| AppError::internal("Background task failed", e))??;
    if clear_after_secs > 0 {
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_secs(u64::from(clear_after_secs))).await;
            let _ = tokio::task::spawn_blocking(move || {
                let Ok(mut clip) = arboard::Clipboard::new() else {
                    return;
                };
                let still_ours = clip
                    .get_text()
                    .is_ok_and(|current| hasher.hash_one(&current) == digest);
                if still_ours {
                    let _ = clip.clear();
                }
            })
            .await;
        });
    }
    Ok(())
}

/// Most text a paste reads (a larger clipboard is refused rather than flooding a terminal).
const READ_MAX: usize = 16 * 1024 * 1024;

/// The clipboard's text, read here so the web view never asks for clipboard permission.
/// Empty when the clipboard holds no text.
#[tauri::command]
#[specta::specta]
pub async fn clipboard_read_text() -> Result<String, AppError> {
    let text = tokio::task::spawn_blocking(|| {
        arboard::Clipboard::new()
            .and_then(|mut c| c.get_text())
            .unwrap_or_default()
    })
    .await
    .map_err(|e| AppError::internal("Background task failed", e))?;
    if text.len() > READ_MAX {
        return Err(AppError::invalid(
            "The clipboard holds too much text to paste",
        ));
    }
    Ok(text)
}
