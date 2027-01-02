//! Queueing uploads and downloads, with names that never overwrite by accident.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use hopsh_core::model::RemoteKind;
use hopsh_core::{AppError, ErrorCode};
use hopsh_sftp::Sftp;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::Manager;

use super::transfers::*;
use super::*;

/// A local path not taken yet: `name`, then `name (1)`, `name (2)`…
pub(super) fn free_local(path: PathBuf) -> PathBuf {
    if !path.exists() {
        return path;
    }
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    let ext = path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    for n in 1..1000 {
        let p = path.with_file_name(format!("{stem} ({n}){ext}"));
        if !p.exists() {
            return p;
        }
    }
    path
}

/// What to do with one transfer whose target already exists.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Type)]
#[serde(rename_all = "snake_case")]
pub enum ConflictPolicy {
    /// Replace the existing file (folders merge).
    Overwrite,
    /// Leave the existing file alone.
    Skip,
    /// Keep both: `name (1).ext`.
    Rename,
}

/// What each name that is already taken should do.
type Answers = HashMap<String, ConflictPolicy>;

/// One of the two files a clash is about.
#[derive(Serialize, Deserialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct ClashSide {
    /// A folder.
    pub dir: bool,
    /// Size in bytes.
    #[specta(type = u32)]
    pub size: f64,
    /// Modified, Unix seconds.
    pub modified: Option<u32>,
}

/// A name that is already taken at the target.
#[derive(Serialize, Deserialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct Clash {
    /// The name both have.
    pub name: String,
    /// What is being transferred.
    pub incoming: ClashSide,
    /// What is there now.
    pub existing: ClashSide,
}

/// Result of queueing transfers.
#[derive(Serialize, Deserialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct QueueResult {
    /// Transfers queued.
    pub queued: u32,
    /// Taken names without an answer. Nothing is queued while there are any, so everything
    /// is asked before the first byte moves.
    pub conflicts: Vec<Clash>,
}

fn local_side(path: &Path) -> Option<ClashSide> {
    let m = std::fs::metadata(path).ok()?;
    #[allow(clippy::cast_precision_loss)]
    Some(ClashSide {
        dir: m.is_dir(),
        size: m.len() as f64,
        modified: super::local::modified(&m),
    })
}

async fn remote_side(s: &Sftp, path: &str) -> Option<ClashSide> {
    let e = s.stat(path).await.ok()?;
    Some(ClashSide {
        dir: e.kind == RemoteKind::Dir,
        size: e.size,
        modified: e.modified,
    })
}

fn asked(conflicts: Vec<Clash>) -> QueueResult {
    QueueResult {
        queued: 0,
        conflicts,
    }
}

/// A remote path not taken yet: `name`, then `name (1)`, `name (2)`…
pub(super) async fn free_remote(s: &Sftp, path: &str) -> String {
    if !s.exists(path).await {
        return path.to_owned();
    }
    let dir = hopsh_sftp::parent(path);
    let name = hopsh_sftp::file_name(path);
    let (stem, ext) = match name.rsplit_once('.') {
        Some((st, ex)) if !st.is_empty() => (st.to_owned(), format!(".{ex}")),
        _ => (name.to_owned(), String::new()),
    };
    for n in 1..1000 {
        let p = hopsh_sftp::join(&dir, &format!("{stem} ({n}){ext}"));
        if !s.exists(&p).await {
            return p;
        }
    }
    path.to_owned()
}

/// Queue uploads of local files and folders into `remote_dir` (folders recursively).
#[tauri::command]
#[specta::specta]
pub async fn transfers_upload(
    app: Ctx,
    host_id: String,
    local_paths: Vec<String>,
    remote_dir: String,
    answers: Answers,
) -> Result<QueueResult, AppError> {
    check_path(&remote_dir)?;
    let s = sftp(&app, &host_id).await?;
    let mut conflicts = Vec::new();
    for p in &local_paths {
        let name = Path::new(p)
            .file_name()
            .map(|n| names::sent(&n.to_string_lossy()))
            .unwrap_or_default();
        if answers.contains_key(&name) {
            continue;
        }
        if let Some(existing) = remote_side(&s, &hopsh_sftp::join(&remote_dir, &name)).await
            && let Some(incoming) = local_side(Path::new(p))
        {
            conflicts.push(Clash {
                name,
                incoming,
                existing,
            });
        }
    }
    if !conflicts.is_empty() {
        return Ok(asked(conflicts));
    }
    let label = label_of(&app, &host_id).await;
    let mut queued = 0;
    let mut stack: Vec<(PathBuf, String, bool)> = local_paths
        .iter()
        .map(|p| (PathBuf::from(p), remote_dir.clone(), true))
        .collect();
    while let Some((local, dir, top)) = stack.pop() {
        let name = local
            .file_name()
            .map(|n| names::sent(&n.to_string_lossy()))
            .ok_or_else(|| AppError::invalid("Invalid file"))?;
        let mut remote = hopsh_sftp::join(&dir, &name);
        let meta = std::fs::metadata(&local)
            .map_err(|_| AppError::invalid(format!("Can't read {}", local.display())))?;
        if top && s.exists(&remote).await {
            // A file that appeared since the question was asked is left alone.
            match answers.get(&name).unwrap_or(&ConflictPolicy::Skip) {
                ConflictPolicy::Skip => continue,
                ConflictPolicy::Rename => remote = free_remote(&s, &remote).await,
                ConflictPolicy::Overwrite => {}
            }
        }
        if meta.is_dir() {
            if !s.exists(&remote).await {
                s.mkdir(&remote).await?;
            }
            let entries = std::fs::read_dir(&local)
                .map_err(|_| AppError::invalid("Can't read that folder"))?;
            for e in entries.flatten() {
                stack.push((e.path(), remote.clone(), false));
            }
        } else {
            enqueue(
                &app,
                new_transfer(
                    Direction::Upload,
                    &host_id,
                    &label,
                    &local,
                    &remote,
                    meta.len(),
                ),
            );
            queued += 1;
        }
    }
    Ok(QueueResult {
        queued,
        conflicts: Vec::new(),
    })
}

/// Queue downloads of remote files and folders into `local_dir` (default: Downloads).
#[tauri::command]
#[specta::specta]
pub async fn transfers_download(
    app: Ctx,
    host_id: String,
    remote_paths: Vec<String>,
    local_dir: Option<String>,
    answers: Answers,
) -> Result<QueueResult, AppError> {
    let s = sftp(&app, &host_id).await?;
    // The chosen folder may be on a drive that isn't there now.
    let chosen = app
        .handle()
        .state::<crate::device::Device>()
        .get()
        .download_dir
        .filter(|d| Path::new(d).is_dir());
    let base = match local_dir.or(chosen) {
        Some(d) => PathBuf::from(d),
        None => app
            .handle()
            .path()
            .download_dir()
            .map_err(|_| AppError::new(ErrorCode::Internal, "No Downloads folder"))?,
    };
    let mut conflicts = Vec::new();
    for p in &remote_paths {
        let name = hopsh_sftp::file_name(p).to_owned();
        if answers.contains_key(&name) {
            continue;
        }
        if let Some(existing) = local_side(&base.join(&name))
            && let Some(incoming) = remote_side(&s, p).await
        {
            conflicts.push(Clash {
                name,
                incoming,
                existing,
            });
        }
    }
    if !conflicts.is_empty() {
        return Ok(asked(conflicts));
    }
    let label = label_of(&app, &host_id).await;
    let mut queued = 0;
    let mut made = names::Made::default();
    let mut stack: Vec<(String, PathBuf, bool)> = remote_paths
        .into_iter()
        .map(|p| (p, base.clone(), true))
        .collect();
    while let Some((remote, dir, top)) = stack.pop() {
        check_path(&remote)?;
        let entry = s.stat(&remote).await?;
        let mut target = dir.join(&entry.name);
        if top && target.exists() {
            match answers.get(&entry.name).unwrap_or(&ConflictPolicy::Skip) {
                ConflictPolicy::Skip => continue,
                ConflictPolicy::Rename => target = free_local(target),
                ConflictPolicy::Overwrite => {}
            }
        }
        if entry.kind == RemoteKind::Dir {
            std::fs::create_dir_all(&target)
                .map_err(|_| AppError::invalid(format!("Can't create {}", target.display())))?;
            for child in s.list(&remote).await? {
                stack.push((child.path, target.clone(), false));
            }
        } else {
            let target = made.claim(target);
            #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
            let size = entry.size as u64;
            enqueue(
                &app,
                new_transfer(
                    Direction::Download,
                    &host_id,
                    &label,
                    &target,
                    &remote,
                    size,
                ),
            );
            queued += 1;
        }
    }
    Ok(QueueResult {
        queued,
        conflicts: Vec::new(),
    })
}
