//! Edit locally: download to a temp file, upload again on every save.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use hopsh_core::model::RemoteKind;
use hopsh_core::{AppError, ErrorCode};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tauri_specta::Event;

use super::*;

pub(super) struct Edit {
    host_id: String,
    remote: String,
    local: PathBuf,
    /// Remote mtime when we last downloaded or uploaded it.
    remote_mtime: Option<u32>,
    /// The local copy as last sent or fetched: a newer one is a save to upload.
    seen: Option<std::time::SystemTime>,
    pub(super) stop: Arc<AtomicBool>,
}

/// What happened to a locally edited file.
#[derive(Serialize, Deserialize, Clone, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct EditEvent {
    /// Edit id.
    pub edit_id: String,
    /// Host the file is on.
    pub host_id: String,
    /// Remote path.
    pub remote: String,
    /// `opened`, `saved`, `conflict` (changed on the server too) or `error`.
    pub status: String,
    /// Detail for errors.
    pub message: Option<String>,
}

/// Where local copies of remote files live while they are edited. Copies of Hopsh that can run
/// side by side (dev builds, custom data folders) each get their own: starting one must never
/// delete the files another has open.
pub(super) fn temp_root() -> PathBuf {
    let own = match crate::state::keychain::scope() {
        Some(scope) => format!("hopsh-edit-{scope}"),
        None if cfg!(debug_assertions) => "hopsh-edit-dev".to_owned(),
        None => "hopsh-edit".to_owned(),
    };
    let own = match crate::instance::side() {
        Some(profile) => format!("{own}-{profile}"),
        None => own,
    };
    std::env::temp_dir().join(own)
}

/// Delete every local copy: at startup (left from a crash or a previous run) and on exit.
pub fn clear_temp() {
    let _ = std::fs::remove_dir_all(temp_root());
}

pub(super) fn edit_event(
    app: &AppHandle,
    edit_id: &str,
    host_id: &str,
    remote: &str,
    status: &str,
    message: Option<String>,
) {
    let _ = EditEvent {
        edit_id: edit_id.to_owned(),
        host_id: host_id.to_owned(),
        remote: remote.to_owned(),
        status: status.to_owned(),
        message,
    }
    .emit(app);
}

pub(super) fn local_mtime(p: &Path) -> Option<std::time::SystemTime> {
    std::fs::metadata(p).and_then(|m| m.modified()).ok()
}

pub(super) async fn upload_edit(
    app: &AppHandle,
    edit_id: &str,
    force: bool,
) -> Result<&'static str, AppError> {
    let (host_id, remote, local, known) = {
        let files = app.state::<Files>();
        let edits = files
            .edits
            .lock()
            .map_err(|_| AppError::new(ErrorCode::Internal, "Edits poisoned"))?;
        let e = edits
            .get(edit_id)
            .ok_or_else(|| AppError::invalid("That edit has ended"))?;
        (
            e.host_id.clone(),
            e.remote.clone(),
            e.local.clone(),
            e.remote_mtime,
        )
    };
    let s = sftp(app, &host_id).await?;
    let now = s.stat(&remote).await.ok().and_then(|e| e.modified);
    if !force && now != known {
        return Ok("conflict");
    }
    s.upload(&local, &remote, false, &AtomicBool::new(false), |_, _| {})
        .await?;
    let mtime = s.stat(&remote).await.ok().and_then(|e| e.modified);
    if let Ok(mut edits) = app.state::<Files>().edits.lock()
        && let Some(e) = edits.get_mut(edit_id)
    {
        e.remote_mtime = mtime;
    }
    Ok("saved")
}

/// Open the local copy in the chosen editor, or in the file type's own app.
fn open_in_editor(app: &AppHandle, local: &Path) -> Result<(), AppError> {
    let fail = |e: &dyn std::fmt::Display| AppError::internal("Couldn't open an editor", e);
    // The chosen editor may have been uninstalled since.
    let editor = app
        .state::<crate::device::Device>()
        .get()
        .editor
        .filter(|e| Path::new(e).exists());
    match editor {
        Some(e) if !cfg!(target_os = "macos") => std::process::Command::new(e)
            .arg(local)
            .spawn()
            .map(drop)
            .map_err(|e| fail(&e)),
        editor => app
            .opener()
            .open_path(local.to_string_lossy(), editor)
            .map_err(|e| fail(&e)),
    }
}

/// Download a file to a temp folder, open it in the default app, and upload it back each
/// time it is saved. If the server copy changed meanwhile, an `EditEvent` with status
/// `conflict` asks first. `open` is false only in tests.
#[tauri::command]
#[specta::specta]
pub async fn sftp_edit(
    app: AppHandle,
    host_id: String,
    path: String,
    open: bool,
) -> Result<String, AppError> {
    check_path(&path)?;
    let s = sftp(&app, &host_id).await?;
    let entry = s.stat(&path).await?;
    if entry.kind != RemoteKind::File {
        return Err(AppError::invalid("Only files can be edited"));
    }
    let edit_id = uuid::Uuid::new_v4().to_string();
    // On Linux everybody shares the folder for temporary files.
    let root = temp_root();
    std::fs::create_dir_all(&root)
        .and_then(|()| crate::system::keep_private(&root))
        .map_err(|e| AppError::internal("Couldn't make a place for the file", e))?;
    let local = root.join(&edit_id[..8]).join(&entry.name);
    s.download(&path, &local, false, &AtomicBool::new(false), |_, _| {})
        .await?;
    let stop = Arc::new(AtomicBool::new(false));
    if let Ok(mut edits) = app.state::<Files>().edits.lock() {
        edits.insert(
            edit_id.clone(),
            Edit {
                host_id: host_id.clone(),
                remote: path.clone(),
                local: local.clone(),
                remote_mtime: entry.modified,
                seen: local_mtime(&local),
                stop: stop.clone(),
            },
        );
    }
    if open {
        open_in_editor(&app, &local)?;
    }
    edit_event(&app, &edit_id, &host_id, &path, "opened", None);

    // Watch the local copy; upload on every save.
    let app2 = app.clone();
    let (id, host) = (edit_id.clone(), host_id.clone());
    tauri::async_runtime::spawn(async move {
        while !stop.load(Ordering::Relaxed) {
            tokio::time::sleep(Duration::from_millis(700)).await;
            let now = local_mtime(&local);
            let saved = now.is_some()
                && app2.state::<Files>().edits.lock().is_ok_and(|mut edits| {
                    edits.get_mut(&id).is_some_and(|e| {
                        let new = e.seen != now;
                        e.seen = now;
                        new
                    })
                });
            if !saved {
                continue;
            }
            match upload_edit(&app2, &id, false).await {
                Ok(status) => edit_event(&app2, &id, &host, &path, status, None),
                Err(e) => edit_event(&app2, &id, &host, &path, "error", Some(e.message)),
            }
        }
    });
    Ok(edit_id)
}

/// After a conflict: upload anyway (`overwrite`), or take the server's version into the local
/// copy (editors offer to reload it).
#[tauri::command]
#[specta::specta]
pub async fn sftp_edit_resolve(
    app: AppHandle,
    edit_id: String,
    overwrite: bool,
) -> Result<(), AppError> {
    let (host_id, remote, local) = edit_of(&app, &edit_id)?;
    if overwrite {
        let status = upload_edit(&app, &edit_id, true).await?;
        edit_event(&app, &edit_id, &host_id, &remote, status, None);
        return Ok(());
    }
    let s = sftp(&app, &host_id).await?;
    s.download(&remote, &local, false, &AtomicBool::new(false), |_, _| {})
        .await?;
    let mtime = s.stat(&remote).await.ok().and_then(|e| e.modified);
    if let Ok(mut edits) = app.state::<Files>().edits.lock()
        && let Some(e) = edits.get_mut(&edit_id)
    {
        e.remote_mtime = mtime;
        e.seen = local_mtime(&local);
    }
    Ok(())
}

fn edit_of(app: &AppHandle, edit_id: &str) -> Result<(String, String, PathBuf), AppError> {
    app.state::<Files>()
        .edits
        .lock()
        .ok()
        .and_then(|e| {
            e.get(edit_id)
                .map(|e| (e.host_id.clone(), e.remote.clone(), e.local.clone()))
        })
        .ok_or_else(|| AppError::invalid("That edit has ended"))
}

/// Both versions of a file that changed in two places.
#[derive(Serialize, Deserialize, Clone, Type)]
pub struct EditVersions {
    /// The local copy.
    pub mine: String,
    /// What the server has now.
    pub theirs: String,
}

/// The two versions behind a conflict, to compare. Text files only.
#[tauri::command]
#[specta::specta]
pub async fn sftp_edit_versions(app: AppHandle, edit_id: String) -> Result<EditVersions, AppError> {
    let (host_id, remote, local) = edit_of(&app, &edit_id)?;
    let theirs = sftp(&app, &host_id)
        .await?
        .read_head(&remote, PREVIEW_MAX + 1)
        .await?;
    let mine =
        std::fs::read(&local).map_err(|e| AppError::internal("Couldn't read your copy", e))?;
    if mine.len() > PREVIEW_MAX || theirs.len() > PREVIEW_MAX {
        return Err(AppError::invalid("The file is too large to compare here"));
    }
    if mine.contains(&0) || theirs.contains(&0) {
        return Err(AppError::invalid("Only text files can be compared"));
    }
    Ok(EditVersions {
        mine: String::from_utf8_lossy(&mine).into_owned(),
        theirs: String::from_utf8_lossy(&theirs).into_owned(),
    })
}

/// Stop watching a locally edited file and delete the temp copy.
#[tauri::command]
#[specta::specta]
pub fn sftp_edit_stop(app: AppHandle, edit_id: String) {
    let edit = app
        .state::<Files>()
        .edits
        .lock()
        .ok()
        .and_then(|mut e| e.remove(&edit_id));
    if let Some(e) = edit {
        e.stop.store(true, Ordering::Relaxed);
        if let Some(dir) = e.local.parent() {
            let _ = std::fs::remove_dir_all(dir);
        }
    }
}

/// Local path of an edit (tests write to it to simulate saving in an editor).
#[tauri::command]
#[specta::specta]
pub fn sftp_edit_path(app: AppHandle, edit_id: String) -> Option<String> {
    app.state::<Files>().edits.lock().ok().and_then(|e| {
        e.get(&edit_id)
            .map(|e| e.local.to_string_lossy().into_owned())
    })
}
