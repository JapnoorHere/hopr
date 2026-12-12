//! Your home folder, and trusting the servers OpenSSH already knows.

use std::path::PathBuf;

use hopsh_core::{AppError, ErrorCode};
use hopsh_store::TrustKey;

use super::*;

pub(crate) fn home_dir() -> Result<PathBuf, AppError> {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .ok_or_else(|| AppError::new(ErrorCode::Internal, "Couldn't find your home folder"))
}

/// Trust every key in `~/.ssh/known_hosts`.
#[tauri::command]
#[specta::specta]
pub async fn import_known_hosts(state: S<'_>) -> Result<ImportSummary, AppError> {
    state.require_unlocked()?;
    let path = home_dir()?.join(".ssh").join("known_hosts");
    let text = std::fs::read_to_string(&path)
        .map_err(|_| AppError::invalid(format!("There is no {}", path.display())))?;
    let parsed = hopsh_import::parse_known_hosts(&text);
    let mut summary = ImportSummary {
        warnings: parsed.warnings,
        ..ImportSummary::default()
    };
    for e in &parsed.entries {
        state
            .store
            .trust_key(TrustKey {
                host_pattern: &e.host_pattern,
                port: e.port,
                key_type: &e.key_type,
                key_b64: &e.key_b64,
                fingerprint: &e.fingerprint,
                source: "imported",
            })
            .await?;
        summary.known_hosts += 1;
    }
    Ok(summary)
}
