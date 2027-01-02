//! Choosing between one password for all profiles and one for each. Every change goes the same
//! way: the new locks are made and checked in memory, the page shows the recovery keys, and only
//! once those are safe does `master_apply` write anything (see `master.rs` for how).

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Arc;

use hopsh_core::AppError;
use hopsh_vault::{KdfParams, MasterHeader, UnlockedVault, VaultHeader};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri_specta::Event;

use crate::master::{self, Lock, Master};
use crate::rooms::{Ctx, Mine, ProfilesChangedEvent, rooms};
use crate::state::{AppState, keychain};
use crate::vault::{blocking, check_new_password, load_lock_times, open_master, vault_err};

type S = Mine<Arc<AppState>>;

/// New locks, ready to be put on.
pub struct Change {
    /// A new master password; none when the one there is stays (or goes).
    new: Option<MasterHeader>,
    /// Its key.
    key: Arc<UnlockedVault>,
    locks: BTreeMap<String, VaultHeader>,
    /// The shortest lock time among the profiles that join.
    lock_minutes: Option<u32>,
    closing: bool,
}

#[derive(Serialize, Clone, Copy, Type, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LockKind {
    /// Not set up yet.
    None,
    Master,
    Own,
}

impl From<Lock> for LockKind {
    fn from(l: Lock) -> Self {
        match l {
            Lock::None => Self::None,
            Lock::Master => Self::Master,
            Lock::Own => Self::Own,
        }
    }
}

#[derive(Serialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfileLock {
    pub id: String,
    pub lock: LockKind,
    /// Another copy of Hopsh has it open: its password can't be changed from here.
    pub busy: bool,
}

/// One way or the other, and how each profile opens.
#[derive(Serialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct PasswordsView {
    /// One password for all profiles, except those with their own.
    pub one: bool,
    /// The master password was typed since the last lock.
    pub master_open: bool,
    pub profiles: Vec<ProfileLock>,
}

/// A profile that gets its own password.
#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OwnPassword {
    pub id: String,
    /// None: the same as the master password for now.
    pub password: Option<String>,
}

#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OwnRecovery {
    pub id: String,
    pub recovery_key: String,
}

const IN_USE: &str = "Another copy of Hopsh has it open";

fn elsewhere(ctx: &Ctx, id: &str) -> bool {
    let root = &ctx.state::<Arc<AppState>>().root;
    rooms(ctx.handle()).get(id).is_none() && crate::instance::taken(&crate::profiles::dir(root, id))
}

/// How a profile opens. One that can't be read counts as having its own password: nothing is
/// changed about it then.
pub async fn lock(root: &Path, id: &str) -> Lock {
    let file = master::load(root);
    match master::see(root, id).await {
        Ok(s) => master::lock_of(s.header.as_ref(), file.as_ref()),
        Err(_) => Lock::Own,
    }
}

#[tauri::command]
#[specta::specta]
pub async fn passwords_get(state: S, ctx: Ctx) -> Result<PasswordsView, AppError> {
    let mut out = Vec::new();
    for p in crate::profiles::load(&state.root).profiles {
        out.push(ProfileLock {
            lock: lock(&state.root, &p.id).await.into(),
            busy: elsewhere(&ctx, &p.id),
            id: p.id,
        });
    }
    let shared = out.iter().any(|p| p.lock == LockKind::Master);
    Ok(PasswordsView {
        one: shared || master::load(&state.root).is_some(),
        master_open: state.master().is_some(),
        profiles: out,
    })
}

/// Start giving all profiles one password: `current` is what opens this profile, and becomes the
/// master password unless a new one is given. Returns the recovery key. Nothing is changed yet.
#[tauri::command]
#[specta::specta]
pub async fn master_begin(
    state: S,
    ctx: Ctx,
    current: String,
    new_password: Option<String>,
) -> Result<String, AppError> {
    state.require_unlocked()?;
    if master::load(&state.root).is_some() {
        return Err(AppError::invalid("There is a master password already"));
    }
    if let Some(p) = &new_password {
        check_new_password(p)?;
    }
    let id = ctx.id.clone();
    let (header, vault, minutes) = open_seen(&ctx, &id, &current).await?;
    let password = SecretString::from(new_password.unwrap_or(current));
    let (new, key, recovery) =
        blocking(move || hopsh_vault::new_master(&password, KdfParams::DEFAULT))
            .await?
            .map_err(vault_err)?;
    let joined = hopsh_vault::join(&header, &vault, &new, &key).map_err(vault_err)?;
    *state.change.lock().await = Some(Change {
        new: Some(new),
        key: Arc::new(key),
        locks: BTreeMap::from([(id, joined)]),
        lock_minutes: minutes,
        closing: false,
    });
    Ok(recovery.expose_secret().to_owned())
}

/// Type the master password, to let another profile use it.
#[tauri::command]
#[specta::specta]
pub async fn master_open(state: S, password: String) -> Result<(), AppError> {
    state.require_unlocked()?;
    let m = master::load(&state.root)
        .ok_or_else(|| AppError::invalid("There is no master password yet"))?;
    open_master(&state, &m, password).await?;
    load_lock_times(&state).await;
    Ok(())
}

/// A profile's header and its opened vault, with its password or its recovery key.
async fn open_seen(
    ctx: &Ctx,
    id: &str,
    password: &str,
) -> Result<(VaultHeader, UnlockedVault, Option<u32>), AppError> {
    if elsewhere(ctx, id) {
        return Err(AppError::invalid(IN_USE));
    }
    let seen = master::see(&ctx.state::<Arc<AppState>>().root, id).await?;
    let header = seen
        .header
        .ok_or_else(|| AppError::invalid("That profile isn't set up yet"))?;
    let h = header.clone();
    let typed = SecretString::from(password.to_owned());
    let vault = blocking(move || {
        hopsh_vault::unlock(&h, &typed)
            .or_else(|e| hopsh_vault::unlock_with_recovery(&h, &typed).map_err(|_| e))
    })
    .await?
    .map_err(vault_err)?;
    Ok((header, vault, seen.auto_lock))
}

/// Let one more profile open with the master password, given its own password or recovery key.
#[tauri::command]
#[specta::specta]
pub async fn master_add(state: S, ctx: Ctx, id: String, password: String) -> Result<(), AppError> {
    state.require_unlocked()?;
    let (header, vault, minutes) = open_seen(&ctx, &id, &password).await?;
    let mut change = state.change.lock().await;
    let file = master::load(&state.root);
    let c = match &mut *change {
        Some(c) if !c.closing => c,
        other => other.insert(Change {
            new: None,
            key: state
                .master()
                .ok_or_else(|| AppError::invalid("Enter your master password"))?,
            locks: BTreeMap::new(),
            lock_minutes: None,
            closing: false,
        }),
    };
    let master = c
        .new
        .as_ref()
        .or(file.as_ref().map(|m| &m.master))
        .ok_or_else(|| AppError::invalid("There is no master password yet"))?;
    let joined = hopsh_vault::join(&header, &vault, master, &c.key).map_err(vault_err)?;
    c.locks.insert(id, joined);
    c.lock_minutes = shorter(c.lock_minutes, minutes);
    Ok(())
}

/// The shorter of two lock times; 0 means never.
fn shorter(a: Option<u32>, b: Option<u32>) -> Option<u32> {
    match (a, b) {
        (Some(0), b) if b.is_some() => b,
        (a, Some(0)) if a.is_some() => a,
        (Some(a), Some(b)) => Some(a.min(b)),
        (a, b) => a.or(b),
    }
}

/// Take a profile out of the change again.
#[tauri::command]
#[specta::specta]
pub async fn master_drop(state: S, id: String) -> Result<(), AppError> {
    if let Some(c) = &mut *state.change.lock().await {
        c.locks.remove(&id);
    }
    Ok(())
}

/// Start giving profiles their own passwords. Returns a recovery key for each. Nothing is
/// changed yet. With every profile that uses it, the master password goes.
#[tauri::command]
#[specta::specta]
pub async fn master_leave(
    state: S,
    ctx: Ctx,
    password: String,
    picks: Vec<OwnPassword>,
) -> Result<Vec<OwnRecovery>, AppError> {
    state.require_unlocked()?;
    let m = master::load(&state.root)
        .ok_or_else(|| AppError::invalid("There is no master password"))?;
    for p in picks.iter().filter_map(|p| p.password.as_ref()) {
        check_new_password(p)?;
    }
    open_master(&state, &m, password.clone()).await?;
    let key = state
        .master()
        .ok_or_else(|| AppError::invalid("Enter your master password"))?;
    let mut locks = BTreeMap::new();
    let mut keys = Vec::new();
    for pick in picks {
        if elsewhere(&ctx, &pick.id) {
            return Err(AppError::invalid(IN_USE));
        }
        let header = master::see(&state.root, &pick.id)
            .await?
            .header
            .filter(|h| master::lock_of(Some(h), Some(&m)) == Lock::Master)
            .ok_or_else(|| AppError::invalid("That profile has its own password already"))?;
        let new = SecretString::from(pick.password.unwrap_or_else(|| password.clone()));
        let key = key.clone();
        let (own, recovery) = blocking(move || {
            let v = hopsh_vault::open_with_master(&header, &key)?;
            hopsh_vault::leave(&header, &v, &new, KdfParams::DEFAULT)
        })
        .await?
        .map_err(vault_err)?;
        locks.insert(pick.id.clone(), own);
        keys.push(OwnRecovery {
            id: pick.id,
            recovery_key: recovery.expose_secret().to_owned(),
        });
    }
    // Does anybody still need the master password afterwards?
    let mut closing = true;
    for p in crate::profiles::load(&state.root).profiles {
        if !locks.contains_key(&p.id) {
            let seen = master::see(&state.root, &p.id).await;
            closing &=
                seen.is_ok_and(|s| master::lock_of(s.header.as_ref(), Some(&m)) != Lock::Master);
        }
    }
    *state.change.lock().await = Some(Change {
        new: None,
        key,
        locks,
        lock_minutes: None,
        closing,
    });
    Ok(keys)
}

/// The recovery keys are safe: put the new locks on. Returns the profiles that have them.
#[tauri::command]
#[specta::specta]
pub async fn master_apply(state: S, ctx: Ctx) -> Result<Vec<String>, AppError> {
    state.require_unlocked()?;
    let c = state
        .change
        .lock()
        .await
        .take()
        .ok_or_else(|| AppError::invalid("Nothing to change. Start again."))?;
    let ids: Vec<String> = c.locks.keys().cloned().collect();
    // Profiles that weren't the master password's before, or won't be any more.
    let new = c.new.is_some();
    master::edit(&state.root, |now| {
        if let Some(master) = c.new {
            if now.is_some() {
                return Err(AppError::invalid(
                    "A master password was set in another window meanwhile",
                ));
            }
            *now = Some(Master::new(master));
        }
        let m = now
            .as_mut()
            .ok_or_else(|| AppError::invalid("There is no master password any more"))?;
        m.auto_lock_minutes = shorter(m.auto_lock_minutes, c.lock_minutes);
        m.waiting.extend(c.locks);
        m.closing = c.closing;
        Ok(())
    })?;
    // From here on the change is safe, whatever happens: what fails now is tried at each start.
    if let Err(e) = master::settle(&state.root, &rooms(ctx.handle()).stores()).await {
        eprintln!(
            "hopsh: a profile's new password lock is still waiting: {}",
            e.message
        );
    }
    for id in &ids {
        keychain::forget(id);
    }
    if c.closing {
        keychain::forget_master();
        state.set_master(None);
    } else {
        state.keep_master(c.key);
    }
    crate::rooms::load_lock_times(ctx.handle()).await;
    let _ = ProfilesChangedEvent.emit(ctx.handle());
    state.audit(
        "vault.passwords",
        None,
        match (new, c.closing) {
            (true, _) => "One password for all profiles",
            (_, true) => "One password for each profile",
            _ => "A profile's password changed",
        },
    );
    Ok(ids)
}

/// Forget a change that wasn't applied.
#[tauri::command]
#[specta::specta]
pub async fn master_cancel(state: S) -> Result<(), AppError> {
    *state.change.lock().await = None;
    Ok(())
}

/// After a new master password: put it on the copies the other profiles carry, so the old one
/// opens nothing. Those another copy of Hopsh has open get it when they next open.
pub async fn catch_up(ctx: &Ctx) {
    let state = ctx.state::<Arc<AppState>>();
    let (Some(m), Some(key)) = (master::load(&state.root), state.master()) else {
        return;
    };
    let mut locks = BTreeMap::new();
    for p in crate::profiles::load(&state.root).profiles {
        let Ok(seen) = master::see(&state.root, &p.id).await else {
            continue;
        };
        if let Some(h) = seen.header
            && h.shared
                .as_ref()
                .is_some_and(|s| s.master.id == m.master.id && s.master.rev < m.master.rev)
            && let Ok(v) = hopsh_vault::open_with_master(&h, &key)
            && let Ok(new) = hopsh_vault::join(&h, &v, &m.master, &key)
        {
            locks.insert(p.id, new);
        }
    }
    let written = master::edit(&state.root, |now| {
        if let Some(m) = now {
            m.waiting.extend(locks);
        }
        Ok(())
    });
    let done = match written {
        Ok(()) => master::settle(&state.root, &rooms(ctx.handle()).stores()).await,
        Err(e) => Err(e),
    };
    if let Err(e) = done {
        eprintln!(
            "hopsh: a copy of the old master password's lock stays: {}",
            e.message
        );
    }
}

#[cfg(test)]
mod tests {
    use super::shorter;

    #[test]
    fn the_shorter_lock_time_counts_and_never_is_the_longest() {
        assert_eq!(shorter(Some(15), Some(5)), Some(5));
        assert_eq!(shorter(Some(0), Some(60)), Some(60));
        assert_eq!(shorter(Some(60), Some(0)), Some(60));
        assert_eq!(shorter(Some(0), Some(0)), Some(0));
        assert_eq!(shorter(None, Some(0)), Some(0));
        assert_eq!(shorter(None, None), None);
    }
}
