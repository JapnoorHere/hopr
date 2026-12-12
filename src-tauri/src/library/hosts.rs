//! Saved hosts and groups: create, edit, delete, duplicate, bulk edit, export, reachability, favourites.

use std::time::{Duration, Instant};

use hopsh_core::model::{BulkEdit, Group, Host, HostInput, Protocol};
use hopsh_core::{AppError, ErrorCode};
use hopsh_import::export::{ExportHost, to_csv, to_ssh_config};
use secrecy::ExposeSecret;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::clipboard;
use crate::sessions;

use super::*;

/// Create a host.
#[tauri::command]
#[specta::specta]
pub async fn host_create(state: S<'_>, input: HostInput) -> Result<Host, AppError> {
    let vault = state.vault()?;
    Ok(state.store.create_host(&vault, input.normalized()?).await?)
}

/// Update a host.
#[tauri::command]
#[specta::specta]
pub async fn host_update(state: S<'_>, id: String, input: HostInput) -> Result<Host, AppError> {
    let vault = state.vault()?;
    Ok(state
        .store
        .update_host(&vault, &id, input.normalized()?)
        .await?)
}

/// What trying a host's settings found.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HostTest {
    /// Time to get in, in milliseconds.
    pub ms: u32,
    /// Signed in. False: the server answered, but signing in needs a person (a new host key,
    /// a password that isn't saved); `note` says which.
    pub signed_in: bool,
    /// What still has to happen, when it didn't sign in.
    pub note: Option<String>,
}

/// Try the settings in the host editor without saving them: connect, sign in, hang up.
#[tauri::command]
#[specta::specta]
pub async fn host_test(
    state: S<'_>,
    id: Option<String>,
    input: HostInput,
) -> Result<HostTest, AppError> {
    state.require_unlocked()?;
    let input = input.normalized()?;
    let start = Instant::now();
    let ms = || u32::try_from(start.elapsed().as_millis()).unwrap_or(u32::MAX);
    match input.protocol {
        Protocol::Serial => {
            let found = system::serial_ports().await?;
            if !found
                .iter()
                .any(|p| p.eq_ignore_ascii_case(&input.hostname))
            {
                return Err(AppError::new(
                    ErrorCode::ConnectFailed,
                    format!(
                        "There is no serial port {} on this computer",
                        input.hostname
                    ),
                ));
            }
        }
        Protocol::Telnet => {
            let dial = tokio::net::TcpStream::connect((input.hostname.as_str(), input.port));
            match tokio::time::timeout(Duration::from_secs(10), dial).await {
                Ok(Ok(_)) => {}
                Ok(Err(e)) => {
                    return Err(AppError::new(
                        ErrorCode::ConnectFailed,
                        format!("Couldn't connect to {}:{}", input.hostname, input.port),
                    )
                    .with_detail(e.to_string()));
                }
                Err(_) => {
                    return Err(AppError::new(
                        ErrorCode::Timeout,
                        format!("{}:{} didn't answer", input.hostname, input.port),
                    ));
                }
            }
        }
        Protocol::Ssh => {
            let route = sessions::draft_route(state.inner(), id.as_deref(), &input).await?;
            let params = route.quiet(hopsh_ssh::SessionHooks::default());
            match hopsh_ssh::connect_quiet(&params).await {
                Ok(c) => c.disconnect().await,
                Err(e) if e.code == ErrorCode::NeedsPerson => {
                    return Ok(HostTest {
                        ms: ms(),
                        signed_in: false,
                        note: Some(e.message),
                    });
                }
                Err(e) => return Err(e),
            }
        }
    }
    Ok(HostTest {
        ms: ms(),
        signed_in: true,
        note: None,
    })
}

/// Soft-delete hosts (the UI offers Undo).
#[tauri::command]
#[specta::specta]
pub async fn hosts_delete(state: S<'_>, ids: Vec<String>) -> Result<(), AppError> {
    state.require_unlocked()?;
    for id in &ids {
        let label = state.store.get_host(id).await.ok().map(|h| h.label);
        state.store.delete_host(id).await?;
        if let Some(label) = label {
            state.audit("host.delete", Some((id, &label)), "Deleted");
        }
    }
    Ok(())
}

/// Undo a delete.
#[tauri::command]
#[specta::specta]
pub async fn hosts_restore(state: S<'_>, ids: Vec<String>) -> Result<(), AppError> {
    state.require_unlocked()?;
    for id in &ids {
        state.store.restore_host(id).await?;
    }
    Ok(())
}

/// Copy a host with its settings and secrets ("label (copy)").
#[tauri::command]
#[specta::specta]
pub async fn host_duplicate(state: S<'_>, id: String) -> Result<Host, AppError> {
    let vault = state.vault()?;
    Ok(state.store.duplicate_host(&vault, &id).await?)
}

/// Apply one change to many hosts. Returns how many changed.
#[tauri::command]
#[specta::specta]
pub async fn hosts_bulk_edit(state: S<'_>, edit: BulkEdit) -> Result<u32, AppError> {
    state.require_unlocked()?;
    if edit.ids.len() > 10_000 {
        return Err(AppError::invalid("Too many hosts in one edit"));
    }
    let n = state.store.bulk_edit(&edit).await?;
    Ok(u32::try_from(n).unwrap_or(u32::MAX))
}

/// Export formats (H8).
#[derive(Deserialize, Serialize, Clone, Copy, Type)]
#[serde(rename_all = "snake_case")]
pub enum ExportFormat {
    /// OpenSSH client config.
    SshConfig,
    /// Spreadsheet.
    Csv,
}

/// Export hosts (all when `ids` is empty) without any secrets.
#[tauri::command]
#[specta::specta]
pub async fn hosts_export(
    state: S<'_>,
    format: ExportFormat,
    ids: Vec<String>,
) -> Result<String, AppError> {
    state.require_unlocked()?;
    let hosts = state.store.list_hosts().await?;
    let groups = state.store.list_groups().await?;
    let label_of = |id: &Option<String>| {
        id.as_ref()
            .and_then(|id| hosts.iter().find(|h| &h.id == id))
            .map(|h| h.label.as_str())
    };
    let picked: Vec<&Host> = hosts
        .iter()
        .filter(|h| ids.is_empty() || ids.contains(&h.id))
        .collect();
    let rows: Vec<ExportHost<'_>> = picked
        .iter()
        .map(|h| ExportHost {
            label: &h.label,
            hostname: &h.hostname,
            port: h.port,
            username: &h.username,
            jump_label: label_of(&h.jump_host_id),
            group: h
                .group_id
                .as_ref()
                .and_then(|g| groups.iter().find(|x| &x.id == g))
                .map(|g| g.name.as_str()),
            tags: &h.tags,
            environment: h.environment.as_str(),
            proxy: h
                .proxy
                .as_ref()
                .map(|p| (p.protocol.as_str(), p.host.as_str(), p.port)),
            notes: &h.notes,
        })
        .collect();
    let (text, name) = match format {
        ExportFormat::SshConfig => (to_ssh_config(&rows), "ssh_config"),
        ExportFormat::Csv => (to_csv(&rows), "CSV"),
    };
    state.audit(
        "hosts.export",
        None,
        format!("Exported {} hosts as {name}", rows.len()),
    );
    Ok(text)
}

/// Reachability of one host.
#[derive(Serialize, Deserialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct PingResult {
    /// Host id.
    pub id: String,
    /// TCP connect time in milliseconds; `None` when unreachable or not probed.
    pub ms: Option<u32>,
    /// `reachable`, `unreachable`, or `skipped` (behind a jump host or proxy).
    pub status: String,
}

/// TCP-probe hosts (H9). Hosts behind a jump host or proxy are skipped: only their first
/// hop is reachable from here.
#[tauri::command]
#[specta::specta]
pub async fn hosts_ping(state: S<'_>, ids: Vec<String>) -> Result<Vec<PingResult>, AppError> {
    state.require_unlocked()?;
    let hosts = state.store.list_hosts().await?;
    let mut set = tokio::task::JoinSet::new();
    for h in hosts.into_iter().filter(|h| ids.contains(&h.id)).take(500) {
        set.spawn(async move {
            // A TCP probe says nothing about these: they are reached some other way.
            let direct = h.jump_host_id.is_none()
                && h.proxy.is_none()
                && h.proxy_command.is_none()
                && h.options.knock.is_none()
                && h.protocol != Protocol::Serial;
            if !direct {
                return PingResult {
                    id: h.id,
                    ms: None,
                    status: "skipped".into(),
                };
            }
            let start = Instant::now();
            let probe = tokio::time::timeout(
                Duration::from_secs(3),
                tokio::net::TcpStream::connect((h.hostname.as_str(), h.port)),
            )
            .await;
            match probe {
                Ok(Ok(_)) => PingResult {
                    id: h.id,
                    ms: Some(u32::try_from(start.elapsed().as_millis()).unwrap_or(u32::MAX)),
                    status: "reachable".into(),
                },
                _ => PingResult {
                    id: h.id,
                    ms: None,
                    status: "unreachable".into(),
                },
            }
        });
    }
    let mut out = Vec::new();
    while let Some(r) = set.join_next().await {
        if let Ok(r) = r {
            out.push(r);
        }
    }
    Ok(out)
}

/// Send a host its wake-up packet.
#[tauri::command]
#[specta::specta]
pub async fn host_wake(state: S<'_>, id: String) -> Result<(), AppError> {
    state.require_unlocked()?;
    let h = state.store.get_host(&id).await?;
    let mac = h.options.wake_address().ok_or_else(|| {
        AppError::invalid(format!("{} has no wake address. Add it in Edit", h.label))
    })?;
    hopsh_ssh::wake(&h.hostname, mac).await.map_err(|e| {
        AppError::new(
            ErrorCode::ConnectFailed,
            format!("Couldn't send a wake-up packet to {}", h.label),
        )
        .with_detail(e.to_string())
    })
}

/// Copy a host's saved password to the clipboard without it passing through the UI.
/// Returns the seconds until it is cleared (0 = not cleared).
#[tauri::command]
#[specta::specta]
pub async fn host_copy_password(state: S<'_>, id: String) -> Result<u32, AppError> {
    let vault = state.vault()?;
    let host = state.store.get_host(&id).await?;
    let creds = state.store.host_credentials(&vault, &id).await?;
    let pw = creds
        .password
        .ok_or_else(|| AppError::invalid(format!("{} has no saved password", host.label)))?;
    let secs = state.clipboard_clear_secs();
    clipboard::copy_secret(pw.expose_secret().to_owned(), secs).await?;
    state.audit(
        "host.copy_password",
        Some((&host.id, &host.label)),
        "Password copied to the clipboard",
    );
    Ok(secs)
}

/// Pin or unpin a host.
#[tauri::command]
#[specta::specta]
pub async fn host_set_favorite(state: S<'_>, id: String, favorite: bool) -> Result<(), AppError> {
    state.require_unlocked()?;
    Ok(state.store.set_favorite(&id, favorite).await?)
}

/// Create a group.
#[tauri::command]
#[specta::specta]
pub async fn group_create(state: S<'_>, name: String) -> Result<Group, AppError> {
    state.require_unlocked()?;
    Ok(state.store.create_group(&label_ok(&name)?).await?)
}

/// Rename a group.
#[tauri::command]
#[specta::specta]
pub async fn group_rename(state: S<'_>, id: String, name: String) -> Result<(), AppError> {
    state.require_unlocked()?;
    Ok(state.store.rename_group(&id, &label_ok(&name)?).await?)
}

/// Delete a group (its hosts become ungrouped).
#[tauri::command]
#[specta::specta]
pub async fn group_delete(state: S<'_>, id: String) -> Result<(), AppError> {
    state.require_unlocked()?;
    Ok(state.store.delete_group(&id).await?)
}
