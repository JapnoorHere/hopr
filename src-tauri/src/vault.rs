//! Vault IPC: onboarding, unlock (password / remembered / recovery), lock, password change,
//! auto-lock setting. Argon2 runs on a blocking thread so the UI stays responsive.

use std::sync::Arc;

use hopsh_core::AppError;
use hopsh_vault::{KdfParams, UnlockedVault, VaultError, VaultHeader};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};
use tauri_specta::Event;

use crate::master::{self, JOIN_ASKED, Lock, Master};
use crate::profiles::Profiles;
use crate::state::{AUTO_LOCK_DEFAULT, AUTO_LOCK_KEY, AppState, keychain, lock_now};
use crate::{backups, clipboard, hello};

type S<'a> = State<'a, Arc<AppState>>;

#[derive(Serialize, Deserialize, Clone, Type, Event)]
pub struct VaultUnlockedEvent;

/// What the UI needs to decide between onboarding, unlock and the app.
#[derive(Serialize, Deserialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    /// A vault has been created.
    pub exists: bool,
    /// The vault is unlocked.
    pub unlocked: bool,
    /// A remembered key is in the OS keychain.
    pub remembered: bool,
    /// Windows Hello is set up on this computer.
    pub hello_ready: bool,
    /// The remembered key asks for Windows Hello first.
    pub hello: bool,
    /// Auto-lock timeout in minutes (0 = never).
    pub auto_lock_minutes: u32,
    /// Seconds before a copied secret is cleared from the clipboard (0 = never).
    pub clipboard_clear_secs: u32,
    /// One password opens all profiles, except those that keep their own.
    pub one: bool,
    /// This profile opens with it.
    pub shared: bool,
    /// The master password was typed: opening another profile won't ask.
    pub master_open: bool,
    /// This profile kept its own password when the others got one: ask, once, if it joins.
    pub offer_join: bool,
}

pub(crate) fn vault_err(e: VaultError) -> AppError {
    match e {
        VaultError::WrongPassword => AppError::invalid("Incorrect password"),
        VaultError::MalformedRecoveryKey => {
            AppError::invalid("That doesn't look like a recovery key")
        }
        other => AppError::internal("Vault error", other),
    }
}

const MIN_MASTER_PASSWORD: usize = 4;

pub(crate) fn check_new_password(p: &str) -> Result<(), AppError> {
    if p.chars().count() < MIN_MASTER_PASSWORD {
        return Err(AppError::invalid(format!(
            "Use at least {MIN_MASTER_PASSWORD} characters"
        )));
    }
    if p.len() > 1024 {
        return Err(AppError::invalid("That password is too long"));
    }
    Ok(())
}

pub(crate) async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> T + Send + 'static,
) -> Result<T, AppError> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| AppError::internal("Background task failed", e))
}

pub(crate) async fn header(state: &AppState) -> Result<VaultHeader, AppError> {
    state
        .store
        .vault_header()
        .await?
        .ok_or_else(|| AppError::invalid("Create a vault first"))
}

/// What opens the open profile.
pub(crate) enum Door {
    /// Its own password (or the master password of another computer, for a restored backup).
    Own(VaultHeader),
    /// The master password of this computer.
    Master(VaultHeader, Master),
}

pub(crate) async fn door(state: &AppState) -> Result<Door, AppError> {
    let header = header(state).await?;
    let file = master::load(&state.root);
    if master::lock_of(Some(&header), file.as_ref()) != Lock::Master {
        return Ok(Door::Own(header));
    }
    let Some(copy) = header.shared.as_ref().map(|s| s.master.clone()) else {
        return Ok(Door::Own(header));
    };
    let current = file.filter(|m| m.master.rev >= copy.rev);
    let m = match current {
        Some(m) => m,
        // The file is lost, or older than this profile's copy of it.
        None => master::edit(&state.root, |now| {
            let m = now.get_or_insert_with(|| Master::new(copy.clone()));
            if m.master.rev < copy.rev {
                m.master = copy;
            }
            Ok(m.clone())
        })?,
    };
    Ok(Door::Master(header, m))
}

/// Windows Hello guards the remembered key that opens this profile.
async fn hello_on(state: &AppState, door: Option<&Door>) -> bool {
    if let Some(Door::Master(_, m)) = door {
        return m.hello;
    }
    let on = state.store.setting::<bool>(hello::KEY).await;
    on.ok().flatten().unwrap_or(false)
}

fn remembered(door: Option<&Door>) -> bool {
    match door {
        Some(Door::Master(..)) => keychain::load_master().is_some(),
        _ => keychain::exists(),
    }
}

/// Keep, on this computer, the key that opens this profile; or forget it.
fn remember_key(remember: bool, state: &AppState, vault: &UnlockedVault) {
    let kept = match (state.master(), remember) {
        (Some(m), true) => keychain::store_master(&m.export_dek()),
        (Some(_), false) => {
            keychain::forget_master();
            true
        }
        (None, true) => keychain::store(&vault.export_dek()),
        (None, false) => {
            keychain::forget();
            true
        }
    };
    if !kept {
        eprintln!("hopsh: could not store the vault key in the OS keychain");
    }
}

/// How long this profile, and the master key, stay unlocked without use.
pub(crate) async fn load_lock_times(state: &AppState) {
    let saved = state.store.setting::<u32>(AUTO_LOCK_KEY).await;
    let own = saved.ok().flatten().unwrap_or(AUTO_LOCK_DEFAULT);
    let file = master::load(&state.root);
    let shared = file.as_ref().and_then(|m| m.auto_lock_minutes);
    let header = state.store.vault_header().await.ok().flatten();
    let joined = master::lock_of(header.as_ref(), file.as_ref()) == Lock::Master;
    state.set_master_lock_minutes(shared.unwrap_or(own));
    state.set_auto_lock_minutes(if joined { shared.unwrap_or(own) } else { own });
}

/// Open the profile with the unlocked master key.
async fn open_with(
    state: &AppState,
    header: &VaultHeader,
    m: &Master,
    key: &UnlockedVault,
) -> Result<UnlockedVault, AppError> {
    let vault = hopsh_vault::open_with_master(header, key).map_err(vault_err)?;
    // This profile's copy of the lock still has an older master password.
    if header
        .shared
        .as_ref()
        .is_some_and(|s| s.master.rev < m.master.rev)
    {
        let new = hopsh_vault::join(header, &vault, &m.master, key).map_err(vault_err)?;
        state.store.replace_lock(&new).await?;
    }
    Ok(vault)
}

/// After a profile was opened: unlock it if the master key is there and is its key. Quiet
/// otherwise; its unlock screen asks.
pub(crate) async fn open_shared(state: &Arc<AppState>) {
    load_lock_times(state).await;
    let (Some(key), Ok(Door::Master(header, m))) = (state.master(), door(state).await) else {
        return;
    };
    if let Ok(vault) = open_with(state, &header, &m, &key).await {
        state.set_vault(vault);
        state.audit("vault.unlock", None, "Master password, in another profile");
        backups::spawn_auto_backup(state.clone());
    }
}

/// This window was opened from an unlocked one, which handed over the master key.
pub(crate) async fn open_handed(state: &Arc<AppState>, key: &[u8]) {
    if let Some(m) = master::load(&state.root)
        && let Ok(key) = hopsh_vault::unlock_with_dek(&m.master.lock, key)
    {
        state.set_master(Some(key));
    }
    open_shared(state).await;
}

/// Current vault status.
#[tauri::command]
#[specta::specta]
pub async fn vault_status(state: S<'_>) -> Result<VaultStatus, AppError> {
    let exists = state.store.vault_header().await?.is_some();
    let door = if exists {
        Some(door(&state).await?)
    } else {
        None
    };
    let shared = matches!(door, Some(Door::Master(..)));
    let file = master::load(&state.root);
    let one = shared || file.is_some();
    let asked = state
        .store
        .setting::<String>(JOIN_ASKED)
        .await
        .ok()
        .flatten();
    Ok(VaultStatus {
        exists,
        unlocked: state.is_unlocked(),
        remembered: remembered(door.as_ref()),
        hello_ready: hello::available().await,
        hello: hello_on(&state, door.as_ref()).await,
        auto_lock_minutes: state.auto_lock_minutes(),
        clipboard_clear_secs: state.clipboard_clear_secs(),
        one,
        shared,
        master_open: state.master().is_some(),
        offer_join: exists && !shared && file.is_some_and(|m| asked != Some(m.master.id)),
    })
}

/// Shared tail of every successful unlock.
fn unlocked(state: &S<'_>, vault: hopsh_vault::UnlockedVault, how: &str) {
    state.set_vault(vault);
    state.audit("vault.unlock", None, how.to_owned());
    backups::spawn_auto_backup(state.inner().clone());
}

/// Create the vault. Returns the recovery key, shown to the user exactly once. With `remember`,
/// this device keeps the key (as an unlock with "remember" would) without deriving it again.
/// `one`: the password opens every profile made from now on too.
#[tauri::command]
#[specta::specta]
pub async fn vault_create(
    app: AppHandle,
    state: S<'_>,
    password: String,
    remember: bool,
    one: bool,
) -> Result<String, AppError> {
    let _creation = state.vault_creation.lock().await;
    if state.store.vault_header().await?.is_some() {
        return Err(AppError::invalid("A vault already exists"));
    }
    check_new_password(&password)?;
    let password = SecretString::from(password);
    let (vault, recovery) = if one {
        if master::load(&state.root).is_some() {
            return Err(AppError::invalid("There is a master password already"));
        }
        let (m, key, recovery) =
            blocking(move || hopsh_vault::new_master(&password, KdfParams::DEFAULT))
                .await?
                .map_err(vault_err)?;
        let (header, vault) = hopsh_vault::create_in(&m, &key).map_err(vault_err)?;
        // The master password first: a vault without it couldn't be opened.
        master::edit(&state.root, |now| {
            *now = Some(Master::new(m));
            Ok(())
        })?;
        state.store.save_vault_header(&header).await?;
        state.set_master(Some(key));
        (vault, recovery)
    } else {
        let nv = blocking(move || hopsh_vault::create(&password, KdfParams::DEFAULT))
            .await?
            .map_err(vault_err)?;
        state.store.save_vault_header(&nv.header).await?;
        // A choice, so nobody has to be asked about it later.
        no_join(&state).await?;
        // The master key may be here from another profile: this one doesn't use it.
        if remember && !keychain::store(&nv.vault.export_dek()) {
            eprintln!("hopsh: could not store the vault key in the OS keychain");
        }
        (nv.vault, nv.recovery_key)
    };
    if one {
        remember_key(remember, &state, &vault);
    }
    state.set_vault(vault);
    load_lock_times(&state).await;
    let recovery = recovery.expose_secret().to_owned();
    let _ = VaultUnlockedEvent.emit(&app);
    Ok(recovery)
}

/// Create the vault of one more profile, opened by the master password. That is asked for only
/// if it wasn't typed since the last lock.
#[tauri::command]
#[specta::specta]
pub async fn vault_create_shared(
    app: AppHandle,
    state: S<'_>,
    password: Option<String>,
) -> Result<(), AppError> {
    let _creation = state.vault_creation.lock().await;
    if state.store.vault_header().await?.is_some() {
        return Err(AppError::invalid("A vault already exists"));
    }
    let m = master::load(&state.root)
        .ok_or_else(|| AppError::invalid("There is no master password yet"))?;
    let key = match (state.master(), password) {
        (Some(k), _) => k,
        (None, Some(p)) => {
            open_master(&state, &m, p).await?;
            state.master().ok_or_else(ask_master)?
        }
        (None, None) => return Err(ask_master()),
    };
    let (header, vault) = hopsh_vault::create_in(&m.master, &key).map_err(vault_err)?;
    state.store.save_vault_header(&header).await?;
    state.set_vault(vault);
    load_lock_times(&state).await;
    let _ = VaultUnlockedEvent.emit(&app);
    Ok(())
}

fn ask_master() -> AppError {
    AppError::invalid("Enter your master password")
}

/// Unlock the master key.
pub(crate) async fn open_master(
    state: &AppState,
    m: &Master,
    password: String,
) -> Result<(), AppError> {
    let lock = m.master.lock.clone();
    let password = SecretString::from(password);
    let key = blocking(move || hopsh_vault::unlock(&lock, &password))
        .await?
        .map_err(|e| {
            if matches!(e, VaultError::WrongPassword) {
                state.audit("vault.unlock_failed", None, "Wrong master password");
            }
            vault_err(e)
        })?;
    state.set_master(Some(key));
    Ok(())
}

/// This profile keeps its own password: don't offer the master password again.
#[tauri::command]
#[specta::specta]
pub async fn vault_no_join(state: S<'_>) -> Result<(), AppError> {
    no_join(&state).await
}

async fn no_join(state: &AppState) -> Result<(), AppError> {
    if let Some(m) = master::load(&state.root) {
        state.store.set_setting(JOIN_ASKED, &m.master.id).await?;
    }
    Ok(())
}

/// Unlock with the password this profile opens with, optionally remembering this device.
#[tauri::command]
#[specta::specta]
pub async fn vault_unlock(
    app: AppHandle,
    state: S<'_>,
    password: String,
    remember: bool,
) -> Result<(), AppError> {
    let door = door(&state).await?;
    let on = hello_on(&state, Some(&door)).await;
    let (vault, what) = match door {
        Door::Master(header, m) => {
            open_master(&state, &m, password).await?;
            let key = state.master().ok_or_else(ask_master)?;
            let vault = open_with(&state, &header, &m, &key).await?;
            remember_key(remember || on, &state, &vault);
            (vault, "Master password")
        }
        Door::Own(header) => {
            let password = SecretString::from(password);
            let vault = blocking(move || hopsh_vault::unlock(&header, &password))
                .await?
                .map_err(|e| {
                    if matches!(e, VaultError::WrongPassword) {
                        state.audit("vault.unlock_failed", None, "Wrong password");
                    }
                    vault_err(e)
                })?;
            // With Windows Hello on, the key stays remembered: Hello is what guards it.
            if !(remember || on) {
                keychain::forget();
            } else if !keychain::store(&vault.export_dek()) {
                eprintln!("hopsh: could not store the vault key in the OS keychain");
            }
            (vault, "Password")
        }
    };
    load_lock_times(&state).await;
    let how = if remember || on {
        format!("{what} (remember this device)")
    } else {
        what.to_owned()
    };
    unlocked(&state, vault, &how);
    let _ = VaultUnlockedEvent.emit(&app);
    Ok(())
}

/// Unlock with the key remembered in the OS keychain, after Windows Hello if that is on.
#[tauri::command]
#[specta::specta]
pub async fn vault_unlock_remembered(
    app: AppHandle,
    window: tauri::WebviewWindow,
    state: S<'_>,
) -> Result<(), AppError> {
    let door = door(&state).await?;
    let dek = match &door {
        Door::Master(..) => keychain::load_master(),
        Door::Own(_) => keychain::load(),
    }
    .ok_or_else(|| AppError::invalid("This device doesn't remember the vault key"))?;
    let guarded = hello_on(&state, Some(&door)).await;
    if guarded {
        hello::verify(&window, hello::WHY).await?;
    }
    let opened = match &door {
        Door::Own(header) => hopsh_vault::unlock_with_dek(header, &dek).map_err(vault_err),
        Door::Master(header, m) => match hopsh_vault::unlock_with_dek(&m.master.lock, &dek) {
            Ok(key) => {
                let vault = open_with(&state, header, m, &key).await;
                if vault.is_ok() {
                    state.set_master(Some(key));
                }
                vault
            }
            Err(e) => Err(vault_err(e)),
        },
    };
    match opened {
        Ok(v) => {
            load_lock_times(&state).await;
            let how = if guarded {
                hello::NAME
            } else {
                "Remembered device key"
            };
            unlocked(&state, v, how);
            let _ = VaultUnlockedEvent.emit(&app);
            Ok(())
        }
        Err(_) => {
            // Stale (e.g. vault re-created).
            match door {
                Door::Master(..) => keychain::forget_master(),
                Door::Own(_) => keychain::forget(),
            }
            Err(AppError::invalid(
                "The remembered key no longer matches; enter your password",
            ))
        }
    }
}

/// Reset the master password with the recovery key.
#[tauri::command]
#[specta::specta]
pub async fn vault_recover(
    app: AppHandle,
    state: S<'_>,
    profiles: State<'_, Profiles>,
    recovery_key: String,
    new_password: String,
) -> Result<(), AppError> {
    check_new_password(&new_password)?;
    let rk = SecretString::from(recovery_key);
    let np = SecretString::from(new_password);
    match door(&state).await? {
        Door::Master(header, m) => {
            let old = m.master.clone();
            let (key, new) = blocking(move || {
                let key = hopsh_vault::unlock_with_recovery(&old.lock, &rk)?;
                let new = old.with_password(&key, &np)?;
                Ok::<_, VaultError>((key, new))
            })
            .await?
            .map_err(vault_err)?;
            let m = new_master_password(&state, new)?;
            let vault = open_with(&state, &header, &m, &key).await?;
            keychain::forget_master();
            state.set_master(Some(key));
            state.set_vault(vault);
            crate::passwords::catch_up(&state, &profiles.current()).await;
            state.audit(
                "vault.recover",
                None,
                "New master password, with the recovery key",
            );
        }
        Door::Own(header) => {
            let (vault, new_header) = blocking(move || {
                let v = hopsh_vault::unlock_with_recovery(&header, &rk)?;
                let h = own_password(&header, &v, &rk, &np, true)?;
                Ok::<_, VaultError>((v, h))
            })
            .await?
            .map_err(vault_err)?;
            state.store.replace_lock(&new_header).await?;
            keychain::forget();
            state.set_vault(vault);
            state.audit("vault.recover", None, "New password, with the recovery key");
        }
    }
    load_lock_times(&state).await;
    let _ = VaultUnlockedEvent.emit(&app);
    Ok(())
}

/// Write down a new master password, unless another window was quicker.
fn new_master_password(
    state: &AppState,
    new: hopsh_vault::MasterHeader,
) -> Result<Master, AppError> {
    master::edit(&state.root, |now| match now {
        Some(m) if m.master.id == new.id && m.master.rev + 1 == new.rev => {
            m.master = new;
            Ok(m.clone())
        }
        _ => Err(AppError::invalid(
            "The master password was changed in another window. Try again.",
        )),
    })
}

/// A new password on a profile that has its own. One restored from another computer can still
/// have that one's master password: then the change is to its own copy of that.
fn own_password(
    header: &VaultHeader,
    vault: &UnlockedVault,
    old: &SecretString,
    new: &SecretString,
    recovery: bool,
) -> Result<VaultHeader, VaultError> {
    let Some(s) = &header.shared else {
        return vault.rewrap(header, new);
    };
    let key = if recovery {
        hopsh_vault::unlock_with_recovery(&s.master.lock, old)?
    } else {
        hopsh_vault::unlock(&s.master.lock, old)?
    };
    hopsh_vault::join(header, vault, &s.master.with_password(&key, new)?, &key)
}

/// Change the password this profile opens with (data is not re-encrypted). With one password
/// for all, that is the master password.
#[tauri::command]
#[specta::specta]
pub async fn vault_change_password(
    state: S<'_>,
    profiles: State<'_, Profiles>,
    current: String,
    new_password: String,
) -> Result<(), AppError> {
    check_new_password(&new_password)?;
    let cur = SecretString::from(current);
    let np = SecretString::from(new_password);
    match door(&state).await? {
        Door::Master(_, m) => {
            let old = m.master;
            let (key, new) = blocking(move || {
                let key = hopsh_vault::unlock(&old.lock, &cur)?;
                let new = old.with_password(&key, &np)?;
                Ok::<_, VaultError>((key, new))
            })
            .await?
            .map_err(vault_err)?;
            new_master_password(&state, new)?;
            state.set_master(Some(key));
            crate::passwords::catch_up(&state, &profiles.current()).await;
            state.audit("vault.password_changed", None, "Master password changed");
        }
        Door::Own(header) => {
            let new_header = blocking(move || {
                let v = hopsh_vault::unlock(&header, &cur)?;
                own_password(&header, &v, &cur, &np, false)
            })
            .await?
            .map_err(vault_err)?;
            state.store.replace_lock(&new_header).await?;
            state.audit("vault.password_changed", None, "Password changed");
        }
    }
    Ok(())
}

/// Lock now (Ctrl+Shift+L). Sessions keep running behind the lock screen.
#[tauri::command]
#[specta::specta]
pub fn vault_lock(app: AppHandle, state: S<'_>) {
    // Every window hears it (the quick terminal, torn-off tabs), not only the one that locked.
    lock_now(&app, &state, "Locked manually");
}

/// Forget the remembered key on this device.
#[tauri::command]
#[specta::specta]
pub async fn vault_forget_device(state: S<'_>) -> Result<(), AppError> {
    if matches!(door(&state).await?, Door::Master(..)) {
        keychain::forget_master();
    } else {
        keychain::forget();
    }
    state.audit(
        "vault.forget_device",
        None,
        "This device no longer remembers the vault key",
    );
    Ok(())
}

/// Unlock with Windows Hello from now on, or stop. Turning it on asks once to be sure it works;
/// turning it off also forgets the key, so nobody gets in without the password.
#[tauri::command]
#[specta::specta]
pub async fn vault_set_hello(
    window: tauri::WebviewWindow,
    state: S<'_>,
    on: bool,
) -> Result<(), AppError> {
    let vault = state.vault()?;
    let shared = matches!(door(&state).await?, Door::Master(..));
    let master = state.master().filter(|_| shared);
    if shared && master.is_none() {
        return Err(ask_master());
    }
    if on {
        hello::verify(&window, hello::WHY_FIRST).await?;
        let kept = match &master {
            Some(m) => keychain::store_master(&m.export_dek()),
            None => keychain::store(&vault.export_dek()),
        };
        if !kept {
            return Err(AppError::invalid(
                "This computer's password store didn't take the key",
            ));
        }
    } else if shared {
        keychain::forget_master();
    } else {
        keychain::forget();
    }
    if shared {
        master::edit(&state.root, |now| {
            if let Some(m) = now {
                m.hello = on;
            }
            Ok(())
        })?;
    } else {
        state.store.set_setting(hello::KEY, &on).await?;
    }
    let what = if on { "turned on" } else { "turned off" };
    state.audit("settings.hello", None, format!("{} {what}", hello::NAME));
    Ok(())
}

/// The user is active (throttled pings from the UI): postpones auto-lock.
#[tauri::command]
#[specta::specta]
pub fn vault_activity(state: S<'_>) {
    if state.is_unlocked() {
        state.touch();
    }
}

/// Set the auto-lock timeout (0 = never).
#[tauri::command]
#[specta::specta]
pub async fn vault_set_auto_lock(state: S<'_>, minutes: u32) -> Result<(), AppError> {
    state.require_unlocked()?;
    if minutes > 24 * 60 {
        return Err(AppError::invalid("Choose at most 24 hours"));
    }
    if matches!(door(&state).await?, Door::Master(..)) {
        master::edit(&state.root, |now| {
            if let Some(m) = now {
                m.auto_lock_minutes = Some(minutes);
            }
            Ok(())
        })?;
    } else {
        state.store.set_setting(AUTO_LOCK_KEY, &minutes).await?;
    }
    load_lock_times(&state).await;
    state.audit(
        "settings.auto_lock",
        None,
        if minutes == 0 {
            "Auto-lock turned off".to_owned()
        } else {
            format!("Auto-lock after {minutes} min")
        },
    );
    Ok(())
}

/// Set how long a copied secret stays on the clipboard (0 = until replaced).
#[tauri::command]
#[specta::specta]
pub async fn vault_set_clipboard_clear(state: S<'_>, seconds: u32) -> Result<(), AppError> {
    state.require_unlocked()?;
    if seconds > 600 {
        return Err(AppError::invalid("Choose at most 10 minutes"));
    }
    state
        .store
        .set_setting(clipboard::CLEAR_KEY, &seconds)
        .await?;
    state.set_clipboard_clear_secs(seconds);
    state.audit(
        "settings.clipboard_clear",
        None,
        if seconds == 0 {
            "Copied secrets are no longer cleared".to_owned()
        } else {
            format!("Copied secrets clear after {seconds} s")
        },
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::check_new_password;

    #[test]
    fn new_master_password_counts_characters() {
        assert!(check_new_password("a😀b").is_err());
        assert!(check_new_password("a😀b4").is_ok());
        assert!(check_new_password(&"x".repeat(1025)).is_err());
    }
}
