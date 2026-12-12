//! Vault IPC: onboarding, unlock (password / remembered / recovery), lock, password change,
//! auto-lock setting. Argon2 runs on a blocking thread so the UI stays responsive.

use std::sync::Arc;

use hopsh_core::AppError;
use hopsh_vault::{KdfParams, VaultError, VaultHeader};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};
use tauri_specta::Event;

use crate::state::{AUTO_LOCK_KEY, AppState, VaultLockedEvent, keychain};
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
}

fn vault_err(e: VaultError) -> AppError {
    match e {
        VaultError::WrongPassword => AppError::invalid("Incorrect password"),
        VaultError::MalformedRecoveryKey => {
            AppError::invalid("That doesn't look like a recovery key")
        }
        other => AppError::internal("Vault error", other),
    }
}

const MIN_MASTER_PASSWORD: usize = 4;

fn check_new_password(p: &str) -> Result<(), AppError> {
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

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> T + Send + 'static,
) -> Result<T, AppError> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| AppError::internal("Background task failed", e))
}

async fn header(state: &AppState) -> Result<VaultHeader, AppError> {
    state
        .store
        .vault_header()
        .await?
        .ok_or_else(|| AppError::invalid("Create a vault first"))
}

/// Windows Hello guards the remembered key of this profile.
async fn hello_on(state: &AppState) -> bool {
    let on = state.store.setting::<bool>(hello::KEY).await;
    on.ok().flatten().unwrap_or(false)
}

/// Current vault status.
#[tauri::command]
#[specta::specta]
pub async fn vault_status(state: S<'_>) -> Result<VaultStatus, AppError> {
    Ok(VaultStatus {
        exists: state.store.vault_header().await?.is_some(),
        unlocked: state.is_unlocked(),
        remembered: keychain::exists(),
        hello_ready: hello::available().await,
        hello: hello_on(&state).await,
        auto_lock_minutes: state.auto_lock_minutes(),
        clipboard_clear_secs: state.clipboard_clear_secs(),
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
#[tauri::command]
#[specta::specta]
pub async fn vault_create(
    app: AppHandle,
    state: S<'_>,
    password: String,
    remember: bool,
) -> Result<String, AppError> {
    let _creation = state.vault_creation.lock().await;
    if state.store.vault_header().await?.is_some() {
        return Err(AppError::invalid("A vault already exists"));
    }
    check_new_password(&password)?;
    let password = SecretString::from(password);
    let nv = blocking(move || hopsh_vault::create(&password, KdfParams::DEFAULT))
        .await?
        .map_err(vault_err)?;
    state.store.save_vault_header(&nv.header).await?;
    let recovery = nv.recovery_key.expose_secret().to_owned();
    if remember && !keychain::store(&nv.vault.export_dek()) {
        eprintln!("hopsh: could not store the vault key in the OS keychain");
    }
    state.set_vault(nv.vault);
    let _ = VaultUnlockedEvent.emit(&app);
    Ok(recovery)
}

/// Unlock with the master password, optionally remembering this device.
#[tauri::command]
#[specta::specta]
pub async fn vault_unlock(
    app: AppHandle,
    state: S<'_>,
    password: String,
    remember: bool,
) -> Result<(), AppError> {
    let header = header(&state).await?;
    let password = SecretString::from(password);
    let vault = blocking(move || hopsh_vault::unlock(&header, &password))
        .await?
        .map_err(|e| {
            if matches!(e, VaultError::WrongPassword) {
                state.audit("vault.unlock_failed", None, "Wrong master password");
            }
            vault_err(e)
        })?;
    // With Windows Hello on, the key stays remembered: Hello is what guards it.
    let remember = remember || hello_on(&state).await;
    if remember {
        if !keychain::store(&vault.export_dek()) {
            eprintln!("hopsh: could not store the vault key in the OS keychain");
        }
    } else {
        keychain::forget();
    }
    unlocked(
        &state,
        vault,
        if remember {
            "Master password (remember this device)"
        } else {
            "Master password"
        },
    );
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
    let header = header(&state).await?;
    let dek = keychain::load()
        .ok_or_else(|| AppError::invalid("This device doesn't remember the vault key"))?;
    let guarded = hello_on(&state).await;
    if guarded {
        hello::verify(&window, "Unlock Hopsh").await?;
    }
    match hopsh_vault::unlock_with_dek(&header, &dek) {
        Ok(v) => {
            let how = if guarded {
                "Windows Hello"
            } else {
                "Remembered device key"
            };
            unlocked(&state, v, how);
            let _ = VaultUnlockedEvent.emit(&app);
            Ok(())
        }
        Err(_) => {
            keychain::forget(); // stale (e.g. vault re-created)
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
    recovery_key: String,
    new_password: String,
) -> Result<(), AppError> {
    check_new_password(&new_password)?;
    let header = header(&state).await?;
    let rk = SecretString::from(recovery_key);
    let np = SecretString::from(new_password);
    let (vault, new_header) = blocking(move || {
        let v = hopsh_vault::unlock_with_recovery(&header, &rk)?;
        let h = v.rewrap(&header, &np)?;
        Ok::<_, VaultError>((v, h))
    })
    .await?
    .map_err(vault_err)?;
    state.store.save_vault_header(&new_header).await?;
    keychain::forget();
    state.set_vault(vault);
    state.audit(
        "vault.recover",
        None,
        "Master password reset with the recovery key",
    );
    let _ = VaultUnlockedEvent.emit(&app);
    Ok(())
}

/// Change the master password (data is not re-encrypted).
#[tauri::command]
#[specta::specta]
pub async fn vault_change_password(
    state: S<'_>,
    current: String,
    new_password: String,
) -> Result<(), AppError> {
    check_new_password(&new_password)?;
    let header = header(&state).await?;
    let cur = SecretString::from(current);
    let np = SecretString::from(new_password);
    let new_header = blocking(move || {
        let v = hopsh_vault::unlock(&header, &cur)?;
        v.rewrap(&header, &np)
    })
    .await?
    .map_err(vault_err)?;
    state.store.save_vault_header(&new_header).await?;
    state.audit("vault.password_changed", None, "Master password changed");
    Ok(())
}

/// Lock now (Ctrl+Shift+L). Sessions keep running behind the lock screen.
#[tauri::command]
#[specta::specta]
pub fn vault_lock(app: AppHandle, state: S<'_>) {
    if state.is_unlocked() {
        state.audit("vault.lock", None, "Locked manually");
    }
    state.lock();
    // Every window hears it (the quick terminal, torn-off tabs), not only the one that locked.
    let _ = VaultLockedEvent {
        reason: "manual".into(),
    }
    .emit(&app);
}

/// Forget the remembered key on this device.
#[tauri::command]
#[specta::specta]
pub async fn vault_forget_device(state: S<'_>) -> Result<(), AppError> {
    keychain::forget();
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
    if on {
        hello::verify(&window, "Use Windows Hello to unlock Hopsh").await?;
        if !keychain::store(&vault.export_dek()) {
            return Err(AppError::invalid(
                "This computer's credential store didn't take the key",
            ));
        }
    } else {
        keychain::forget();
    }
    state.store.set_setting(hello::KEY, &on).await?;
    let what = if on { "turned on" } else { "turned off" };
    state.audit("settings.hello", None, format!("Windows Hello {what}"));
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
    state.store.set_setting(AUTO_LOCK_KEY, &minutes).await?;
    state.set_auto_lock_minutes(minutes);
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
