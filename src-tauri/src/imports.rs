//! Import hosts from OpenSSH, PuTTY, MobaXterm, SecureCRT and CSV files (§9.24): what is on
//! this computer, what a source holds, and creating the chosen hosts.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use hopsh_core::model::{AuthKind, Environment, Host, HostInput, Protocol, SecretChange};
use hopsh_core::{AppError, ErrorCode};
use hopsh_import::FsIncludes;
use hopsh_import::foreign::{self, ForeignHost, ForeignImport, ForeignSource};
use hopsh_vault::UnlockedVault;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;

use crate::library::keys::new_key;
use crate::library::{ImportSummary, home_dir};
use crate::state::AppState;

fn read_file(path: &Path) -> Result<String, AppError> {
    let meta = std::fs::metadata(path).map_err(|e| {
        AppError::invalid(format!("Couldn't open {}", path.display())).with_detail(e.to_string())
    })?;
    if meta.len() > 32 * 1024 * 1024 {
        return Err(AppError::invalid(
            "That file is too large to be a session export",
        ));
    }
    std::fs::read(path)
        .map(|b| foreign::decode_text(&b))
        .map_err(|e| {
            AppError::invalid(format!("Couldn't read {}", path.display()))
                .with_detail(e.to_string())
        })
}

#[cfg(windows)]
fn putty_registry() -> Result<foreign::PuttySessions, AppError> {
    use winreg::RegKey;
    use winreg::enums::{HKEY_CURRENT_USER, RegType};
    let root = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\SimonTatham\\PuTTY\\Sessions")
        .map_err(|_| AppError::invalid("PuTTY has no saved sessions on this computer"))?;
    let mut out = Vec::new();
    for name in root.enum_keys().flatten() {
        let Ok(key) = root.open_subkey(&name) else {
            continue;
        };
        let mut values = HashMap::new();
        for (vname, v) in key.enum_values().flatten() {
            let value = match v.vtype {
                RegType::REG_DWORD => v
                    .bytes
                    .get(..4)
                    .and_then(|b| <[u8; 4]>::try_from(b).ok())
                    .map(|b| foreign::PuttyValue::Dword(u32::from_le_bytes(b))),
                RegType::REG_SZ | RegType::REG_EXPAND_SZ => {
                    let units: Vec<u16> = v
                        .bytes
                        .as_chunks::<2>()
                        .0
                        .iter()
                        .map(|c| u16::from_le_bytes(*c))
                        .take_while(|u| *u != 0)
                        .collect();
                    Some(foreign::PuttyValue::Str(String::from_utf16_lossy(&units)))
                }
                _ => None,
            };
            if let Some(value) = value {
                values.insert(vname, value);
            }
        }
        out.push((name, values));
    }
    Ok(out)
}

#[cfg(not(windows))]
fn putty_registry() -> Result<foreign::PuttySessions, AppError> {
    Err(AppError::invalid(
        "Choose a PuTTY .reg export (sessions live in the Windows registry)",
    ))
}

fn openssh() -> Result<ForeignImport, AppError> {
    let home = home_dir()?;
    let dir = home.join(".ssh");
    let path = dir.join("config");
    let text = std::fs::read_to_string(&path)
        .map_err(|_| AppError::invalid(format!("There is no {}", path.display())))?;
    Ok(foreign::from_openssh(hopsh_import::parse_ssh_config(
        &text,
        &dir,
        &home,
        &FsIncludes,
    )))
}

/// Where each app keeps its sessions unless told otherwise.
fn usual_place(source: ForeignSource) -> Option<PathBuf> {
    let roaming = std::env::var_os("APPDATA").map(PathBuf::from);
    let candidates = match source {
        ForeignSource::Mobaxterm => vec![
            roaming.map(|p| p.join("MobaXterm").join("MobaXterm.ini")),
            home_dir()
                .ok()
                .map(|p| p.join("Documents").join("MobaXterm").join("MobaXterm.ini")),
        ],
        ForeignSource::Securecrt => vec![
            roaming.map(|p| p.join("VanDyke").join("Config").join("Sessions")),
            home_dir().ok().map(|p| {
                p.join(".vandyke")
                    .join("SecureCRT")
                    .join("Config")
                    .join("Sessions")
            }),
        ],
        _ => Vec::new(),
    };
    candidates.into_iter().flatten().find(|p| p.exists())
}

/// Parse a source. `path` is the export file (a folder for SecureCRT); without one, what
/// this computer has.
fn parse(source: ForeignSource, path: Option<&Path>) -> Result<ForeignImport, AppError> {
    let usual = if path.is_none() {
        usual_place(source)
    } else {
        None
    };
    match (source, path.or(usual.as_deref())) {
        (ForeignSource::Openssh, _) => openssh(),
        (ForeignSource::Putty, None) => Ok(foreign::from_putty(putty_registry()?)),
        (ForeignSource::Putty, Some(p)) => Ok(foreign::from_putty(foreign::parse_putty_reg(
            &read_file(p)?,
        ))),
        (ForeignSource::Mobaxterm, Some(p)) => Ok(foreign::parse_mobaxterm(&read_file(p)?)),
        (ForeignSource::Securecrt, Some(p)) if p.is_dir() => Ok(foreign::read_securecrt_dir(p)),
        (ForeignSource::Securecrt, Some(p)) => {
            let name = p
                .file_stem()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| "session".into());
            let mut out = ForeignImport::default();
            match foreign::parse_securecrt_session(&name, None, &read_file(p)?) {
                Ok(h) => out.hosts.push(h),
                Err(why) => out.warnings.push(format!("{name}: {why}")),
            }
            Ok(out)
        }
        (ForeignSource::Csv, Some(p)) => Ok(foreign::parse_csv(&read_file(p)?)),
        (_, None) => Err(AppError::invalid("Choose the file to import")),
    }
}

async fn parse_async(
    source: ForeignSource,
    path: Option<String>,
) -> Result<ForeignImport, AppError> {
    tokio::task::spawn_blocking(move || parse(source, path.as_deref().map(Path::new)))
        .await
        .map_err(|e| AppError::internal("Background task failed", e))?
}

/// Sessions another app has on this computer.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundSource {
    /// Which app.
    pub source: ForeignSource,
    /// How many sessions can be imported.
    pub count: u32,
}

/// Look in the usual places of each app. Apps without sessions here are left out.
#[tauri::command]
#[specta::specta]
pub async fn import_found(state: State<'_, Arc<AppState>>) -> Result<Vec<FoundSource>, AppError> {
    state.require_unlocked()?;
    tokio::task::spawn_blocking(|| {
        [
            ForeignSource::Openssh,
            ForeignSource::Putty,
            ForeignSource::Mobaxterm,
            ForeignSource::Securecrt,
        ]
        .into_iter()
        .filter_map(|source| {
            let count = u32::try_from(parse(source, None).ok()?.hosts.len()).ok()?;
            (count > 0).then_some(FoundSource { source, count })
        })
        .collect()
    })
    .await
    .map_err(|e| AppError::internal("Background task failed", e))
}

/// One session, as the review table shows it.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportRow {
    /// The session. Its user is filled in: ssh logs in as you when none is set.
    pub host: ForeignHost,
    /// The saved host it is the same as, if any.
    pub existing: Option<String>,
}

/// What a source holds.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    /// Sessions that can be imported, in the order `ImportPick::index` counts them.
    pub rows: Vec<ImportRow>,
    /// What was skipped and why.
    pub warnings: Vec<String>,
}

fn same_host(a: &Host, b: &ForeignHost) -> bool {
    a.protocol == b.protocol
        && a.hostname.eq_ignore_ascii_case(&b.hostname)
        && a.port == b.port
        && a.username == b.username
}

fn with_user(mut h: ForeignHost) -> ForeignHost {
    if h.username.is_empty() && h.protocol == Protocol::Ssh {
        h.username = std::env::var(if cfg!(windows) { "USERNAME" } else { "USER" })
            .unwrap_or_else(|_| "root".into());
    }
    h
}

/// What an export (or this computer, with no `path`) holds.
#[tauri::command]
#[specta::specta]
pub async fn import_preview(
    state: State<'_, Arc<AppState>>,
    source: ForeignSource,
    path: Option<String>,
) -> Result<ImportPreview, AppError> {
    state.require_unlocked()?;
    let parsed = parse_async(source, path).await?;
    let saved = state.store.list_hosts().await?;
    Ok(ImportPreview {
        rows: parsed
            .hosts
            .into_iter()
            .map(with_user)
            .map(|host| ImportRow {
                existing: saved
                    .iter()
                    .find(|s| same_host(s, &host))
                    .map(|s| s.id.clone()),
                host,
            })
            .collect(),
        warnings: parsed.warnings,
    })
}

/// What to do with one session.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ImportAction {
    /// Add it (also next to one just like it).
    Add,
    /// Update the saved host it is the same as: name, group, key and route.
    Replace,
}

/// A session chosen in the review table.
#[derive(Debug, Clone, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportPick {
    /// Position in `ImportPreview::rows`.
    pub index: u32,
    /// Its name there, to notice when the source changed in between.
    pub label: String,
    /// Add or replace.
    pub action: ImportAction,
}

/// The first of a session's key files that can be used: a key Hopsh has, or one stored now.
async fn key_for(
    state: &AppState,
    vault: &UnlockedVault,
    h: &ForeignHost,
    summary: &mut ImportSummary,
) -> Result<Option<String>, AppError> {
    for file in &h.key_files {
        let Ok(text) = std::fs::read_to_string(file) else {
            continue;
        };
        match hopsh_ssh::keys::import(&text, None) {
            Ok(k) => {
                let known = state.store.list_keys().await?;
                if let Some(found) = known.iter().find(|x| x.fingerprint == k.fingerprint) {
                    return Ok(Some(found.id.clone()));
                }
                let label = Path::new(file)
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| "imported key".into());
                let info = state.store.add_key(vault, new_key(label, k)).await?;
                summary.keys += 1;
                return Ok(Some(info.id));
            }
            Err(e) if e.code == ErrorCode::PassphraseRequired => summary.warnings.push(format!(
                "{}: {file} has a passphrase. Import it on the Keys page.",
                h.label
            )),
            Err(_) => summary.warnings.push(format!(
                "{}: couldn't read the key {file}. Add it on the Keys page.",
                h.label
            )),
        }
    }
    Ok(None)
}

/// Link imported hosts to their jump hosts, once every host exists.
async fn link_jumps(
    state: &AppState,
    jumps: Vec<(String, String, String)>,
    summary: &mut ImportSummary,
) -> Result<(), AppError> {
    let hosts = state.store.list_hosts().await?;
    for (id, label, jump) in jumps {
        if jump.contains(',') {
            summary.warnings.push(format!(
                "{label}: it goes through several hosts ({jump}). Set the jump host yourself."
            ));
            continue;
        }
        // `user@host:port` names a host directly; match on its name.
        let name = jump.rsplit('@').next().unwrap_or(&jump);
        let name = name.split(':').next().unwrap_or(name);
        let Some(j) = hosts
            .iter()
            .find(|x| x.id != id && (x.label == name || x.hostname == name))
        else {
            summary.warnings.push(format!(
                "{label}: its jump host {jump} isn't saved. Set it when you edit the host."
            ));
            continue;
        };
        if let Err(e) = state.store.set_jump_host(&id, Some(&j.id)).await {
            summary.warnings.push(format!("{label}: {e}"));
        }
    }
    Ok(())
}

/// Create (or update) the chosen sessions as hosts. Folders become groups; readable key files
/// are stored as keys; passwords are never imported.
#[tauri::command]
#[specta::specta]
pub async fn import_apply(
    state: State<'_, Arc<AppState>>,
    source: ForeignSource,
    path: Option<String>,
    picks: Vec<ImportPick>,
) -> Result<ImportSummary, AppError> {
    let vault = state.vault()?;
    let parsed = parse_async(source, path).await?;
    let mut summary = ImportSummary {
        warnings: Vec::new(),
        ..ImportSummary::default()
    };
    let saved = state.store.list_hosts().await?;
    let mut groups: HashMap<String, String> = state
        .store
        .list_groups()
        .await?
        .into_iter()
        .map(|g| (g.name.to_lowercase(), g.id))
        .collect();
    let mut jumps = Vec::new();

    for pick in picks {
        let found = usize::try_from(pick.index)
            .ok()
            .and_then(|i| parsed.hosts.get(i))
            .filter(|h| h.label == pick.label);
        let Some(h) = found.cloned().map(with_user) else {
            return Err(AppError::invalid(
                "The file changed while you were choosing. Open it again.",
            ));
        };
        let group_id = match &h.group {
            Some(name) => match groups.get(&name.to_lowercase()) {
                Some(id) => Some(id.clone()),
                None => {
                    let g = state.store.create_group(name).await?;
                    groups.insert(name.to_lowercase(), g.id.clone());
                    summary.groups.push(g.id.clone());
                    Some(g.id)
                }
            },
            None => None,
        };
        let key_id = key_for(&state, &vault, &h, &mut summary).await?;
        let old = match pick.action {
            ImportAction::Replace => saved.iter().find(|s| same_host(s, &h)),
            ImportAction::Add => None,
        };
        let input = HostInput {
            label: h.label.clone(),
            protocol: h.protocol,
            hostname: h.hostname.clone(),
            port: h.port,
            serial: h.serial,
            proxy_command: h.proxy_command.clone(),
            username: h.username.clone(),
            group_id: group_id.or_else(|| old.and_then(|o| o.group_id.clone())),
            tags: old
                .map(|o| o.tags.clone())
                .unwrap_or_else(|| vec![source.tag().into()]),
            auth: match (&key_id, old) {
                (Some(_), _) => AuthKind::Key,
                (None, Some(o)) => o.auth,
                (None, None) => AuthKind::Password,
            },
            key_id: key_id.or_else(|| old.and_then(|o| o.key_id.clone())),
            jump_host_id: old
                .filter(|_| h.proxy_command.is_none())
                .and_then(|o| o.jump_host_id.clone()),
            agent_forwarding: old.is_some_and(|o| o.agent_forwarding),
            proxy: old
                .filter(|_| h.proxy_command.is_none())
                .and_then(|o| o.proxy.clone()),
            proxy_password: SecretChange::Keep,
            favorite: old.is_some_and(|o| o.favorite),
            environment: old.map_or(Environment::None, |o| o.environment),
            notes: old.map(|o| o.notes.clone()).unwrap_or_default(),
            options: old.map(|o| o.options.clone()).unwrap_or_default(),
            password: SecretChange::Keep,
            totp_seed: SecretChange::Keep,
        };
        let input = match input.normalized() {
            Ok(i) => i,
            Err(e) => {
                summary.warnings.push(format!("{}: {}", h.label, e.message));
                continue;
            }
        };
        let id = match old {
            Some(o) => {
                state.store.update_host(&vault, &o.id, input).await?;
                summary.replaced += 1;
                o.id.clone()
            }
            None => {
                let created = state.store.create_host(&vault, input).await?;
                summary.hosts += 1;
                summary.created.push(created.id.clone());
                created.id
            }
        };
        if let Some(jump) = h.proxy_jump {
            jumps.push((id, h.label, jump));
        }
    }
    link_jumps(&state, jumps, &mut summary).await?;
    state.audit(
        "import",
        None,
        format!(
            "Imported {} hosts from {}",
            summary.hosts + summary.replaced,
            source.tag()
        ),
    );
    Ok(summary)
}
