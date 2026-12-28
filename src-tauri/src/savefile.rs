//! Saving text the page made (a recovery key, a list of servers) where the user picks. Windows'
//! web view downloads it; the others have nothing for that.

use hopsh_core::AppError;
use tauri::AppHandle;

/// Ask where, and write. False: cancelled.
#[tauri::command]
#[specta::specta]
pub async fn save_text(app: AppHandle, name: String, text: String) -> Result<bool, AppError> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_file_name(name).blocking_save_file()
    })
    .await
    .map_err(|e| AppError::internal("Save dialog failed", e))?;
    let Some(dest) = picked.and_then(|p| p.into_path().ok()) else {
        return Ok(false);
    };
    let failed = |e| AppError::internal("Couldn't save the file", e);
    write_private(&dest, text.as_bytes()).map_err(failed)?;
    Ok(true)
}

/// Only its owner may read it: it can hold a recovery key.
fn write_private(path: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    std::fs::write(path, b"")?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
    }
    std::fs::write(path, bytes)
}
