//! App-wide state: the database, the unlocked vault (if any) and auto-lock bookkeeping.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use hopsh_core::{AppError, ErrorCode};
use hopsh_store::Store;
use hopsh_vault::UnlockedVault;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::AppHandle;
use tauri_specta::Event;

/// Settings key for the auto-lock timeout (minutes, 0 = never).
pub const AUTO_LOCK_KEY: &str = "vault.auto_lock_minutes";
/// Default auto-lock (HOPSH_PLAN §6).
pub const AUTO_LOCK_DEFAULT: u32 = 15;

/// Emitted when the vault locks on its own (idle timeout).
#[derive(Serialize, Deserialize, Clone, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct VaultLockedEvent {
    /// "idle".
    pub reason: String,
}

pub struct AppState {
    pub store: Store,
    vault: RwLock<Option<Arc<UnlockedVault>>>,
    pub(crate) vault_creation: tokio::sync::Mutex<()>,
    last_activity: AtomicU64,
    auto_lock_minutes: AtomicU32,
    clipboard_clear_secs: AtomicU32,
    /// Where `hopsh.db` and `backups/` live (changes when another profile is opened).
    data_dir: RwLock<PathBuf>,
    /// Tabs handed to a window (torn off, or dropped on it), by window label, in order,
    /// until it picks them up.
    pub(crate) handoffs: Mutex<HashMap<String, Vec<crate::winmgr::PendingHandoff>>>,
    pub(crate) workspace_windows:
        tokio::sync::Mutex<std::collections::BTreeMap<String, crate::workspaces::WindowLayout>>,
}

/// A host named in an audit entry: `(id, label)`.
pub type AuditHost<'a> = Option<(&'a str, &'a str)>;

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

impl AppState {
    pub fn new(
        store: Store,
        data_dir: PathBuf,
        auto_lock_minutes: u32,
        clipboard_clear_secs: u32,
    ) -> Self {
        Self {
            store,
            vault: RwLock::new(None),
            vault_creation: tokio::sync::Mutex::new(()),
            last_activity: AtomicU64::new(now_secs()),
            auto_lock_minutes: AtomicU32::new(auto_lock_minutes),
            clipboard_clear_secs: AtomicU32::new(clipboard_clear_secs),
            data_dir: RwLock::new(data_dir),
            handoffs: Mutex::new(HashMap::new()),
            workspace_windows: tokio::sync::Mutex::new(std::collections::BTreeMap::new()),
        }
    }

    pub fn data_dir(&self) -> PathBuf {
        self.data_dir.read().map(|d| d.clone()).unwrap_or_default()
    }

    pub fn set_data_dir(&self, dir: PathBuf) {
        if let Ok(mut d) = self.data_dir.write() {
            *d = dir;
        }
    }

    pub fn db_path(&self) -> PathBuf {
        self.data_dir().join("hopsh.db")
    }

    pub fn backups_dir(&self) -> PathBuf {
        self.data_dir().join("backups")
    }

    /// Record an audit event in the background (X7). Failures are logged, never surfaced:
    /// auditing must not break the action it describes.
    pub fn audit(&self, kind: &'static str, host: AuditHost<'_>, detail: impl Into<String>) {
        let store = self.store.clone();
        let host = host.map(|(id, label)| (id.to_owned(), label.to_owned()));
        let detail = detail.into();
        tauri::async_runtime::spawn(async move {
            let res = store
                .audit(hopsh_store::NewAudit {
                    kind,
                    host_id: host.as_ref().map(|h| h.0.as_str()),
                    host_label: host.as_ref().map(|h| h.1.as_str()),
                    detail: &detail,
                })
                .await;
            if let Err(e) = res {
                eprintln!("hopsh: failed to write audit event: {e}");
            }
        });
    }

    pub fn clipboard_clear_secs(&self) -> u32 {
        self.clipboard_clear_secs.load(Ordering::Relaxed)
    }

    pub fn set_clipboard_clear_secs(&self, secs: u32) {
        self.clipboard_clear_secs.store(secs, Ordering::Relaxed);
    }

    /// The unlocked vault, or `VaultLocked`. Counts as activity.
    pub fn vault(&self) -> Result<Arc<UnlockedVault>, AppError> {
        let v = self.vault_quietly()?;
        self.touch();
        Ok(v)
    }

    /// The unlocked vault for work Hopsh does by itself: not activity, so it never holds off the
    /// auto-lock.
    pub fn vault_quietly(&self) -> Result<Arc<UnlockedVault>, AppError> {
        let v = self.vault.read().ok().and_then(|g| g.clone());
        v.ok_or_else(|| AppError::new(ErrorCode::VaultLocked, "Unlock Hopsh to continue"))
    }

    /// Fail unless unlocked (for commands that don't need the key itself).
    pub fn require_unlocked(&self) -> Result<(), AppError> {
        self.vault().map(|_| ())
    }

    pub fn is_unlocked(&self) -> bool {
        self.vault.read().map(|g| g.is_some()).unwrap_or(false)
    }

    pub fn set_vault(&self, vault: UnlockedVault) {
        if let Ok(mut g) = self.vault.write() {
            *g = Some(Arc::new(vault));
        }
        self.touch();
    }

    /// Lock: drop our reference so the DEK is zeroized once in-flight users finish.
    pub fn lock(&self) {
        if let Ok(mut g) = self.vault.write() {
            *g = None;
        }
    }

    pub fn touch(&self) {
        self.last_activity.store(now_secs(), Ordering::Relaxed);
    }

    pub fn auto_lock_minutes(&self) -> u32 {
        self.auto_lock_minutes.load(Ordering::Relaxed)
    }

    pub fn set_auto_lock_minutes(&self, minutes: u32) {
        self.auto_lock_minutes.store(minutes, Ordering::Relaxed);
    }

    fn idle_expired(&self) -> bool {
        let minutes = self.auto_lock_minutes();
        minutes > 0
            && now_secs().saturating_sub(self.last_activity.load(Ordering::Relaxed))
                >= u64::from(minutes) * 60
    }
}

/// Lock the vault after the configured idle time.
pub fn spawn_auto_lock(app: AppHandle, state: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(15));
        loop {
            tick.tick().await;
            if state.is_unlocked() && state.idle_expired() {
                state.lock();
                state.audit("vault.lock", None, "Locked after inactivity");
                let _ = VaultLockedEvent {
                    reason: "idle".into(),
                }
                .emit(&app);
            }
        }
    });
}

/// "Remember on this device": the DEK in the OS keychain (Credential Manager, Keychain,
/// Secret Service). Never written to disk by Hopsh.
pub mod keychain {
    use data_encoding::BASE64;
    use zeroize::Zeroizing;

    const SERVICE: &str = "dev.hopsh.app";
    /// Where a key was remembered while Hopsh was called Hopr.
    const OLD_SERVICE: &str = "dev.hopr.app";
    const USER: &str = "vault-dek";

    /// The open profile: each profile remembers its own key. The original profile keeps the
    /// old name, so a key remembered before profiles existed still works.
    static PROFILE: std::sync::RwLock<String> = std::sync::RwLock::new(String::new());

    /// A custom data folder (HOPSH_DATA_DIR: tests, portable copies) gets its own names, so its
    /// profiles never overwrite the keys remembered by the normal install.
    static SCOPE: std::sync::OnceLock<String> = std::sync::OnceLock::new();

    pub fn set_profile(id: &str) {
        if let Ok(mut p) = PROFILE.write() {
            id.clone_into(&mut p);
        }
    }

    pub fn set_data_scope(root: &std::path::Path) {
        let path = root.to_string_lossy();
        // Elsewhere, "Test" and "test" are two folders.
        let _ = SCOPE.set(if cfg!(windows) {
            fingerprint(&path.to_lowercase())
        } else {
            fingerprint(&path)
        });
    }

    /// A custom data folder's short name, for other per-copy folders. None for the install.
    pub fn scope() -> Option<&'static str> {
        SCOPE.get().map(String::as_str)
    }

    /// FNV-1a: a short, stable fingerprint of the folder path (same every run and build).
    fn fingerprint(text: &str) -> String {
        let hash = text.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| {
            (h ^ u64::from(b)).wrapping_mul(0x0000_0100_0000_01b3)
        });
        format!("{hash:016x}")
    }

    fn user_for(id: &str) -> String {
        scoped(id, SCOPE.get().map(String::as_str))
    }

    fn scoped(id: &str, scope: Option<&str>) -> String {
        let base = if id == crate::profiles::DEFAULT_ID {
            USER.to_owned()
        } else {
            format!("{USER}.{id}")
        };
        match scope {
            Some(s) => format!("{base}@{s}"),
            None => base,
        }
    }

    fn entry() -> Option<keyring::Entry> {
        entry_in(SERVICE)
    }

    fn entry_in(service: &str) -> Option<keyring::Entry> {
        let id = PROFILE.read().ok().map(|p| p.clone()).unwrap_or_default();
        let id = if id.is_empty() {
            crate::profiles::DEFAULT_ID
        } else {
            id.as_str()
        };
        keyring::Entry::new(service, &user_for(id)).ok()
    }

    /// The remembered key, taken over from its old place the first time.
    fn saved() -> Option<Zeroizing<String>> {
        if let Ok(text) = entry()?.get_password() {
            return Some(Zeroizing::new(text));
        }
        let text = Zeroizing::new(entry_in(OLD_SERVICE)?.get_password().ok()?);
        let _ = entry()?.set_password(&text);
        Some(text)
    }

    /// Forget a (deleted) profile's remembered key.
    pub fn forget_for(id: &str) {
        for service in [SERVICE, OLD_SERVICE] {
            if let Ok(e) = keyring::Entry::new(service, &user_for(id)) {
                let _ = e.delete_credential();
            }
        }
    }

    pub fn store(dek: &[u8]) -> bool {
        let encoded = Zeroizing::new(BASE64.encode(dek));
        entry().is_some_and(|e| e.set_password(&encoded).is_ok())
    }

    pub fn load() -> Option<Zeroizing<Vec<u8>>> {
        let text = saved()?;
        BASE64.decode(text.as_bytes()).ok().map(Zeroizing::new)
    }

    pub fn exists() -> bool {
        saved().is_some()
    }

    pub fn forget() {
        for service in [SERVICE, OLD_SERVICE] {
            if let Some(e) = entry_in(service) {
                let _ = e.delete_credential();
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn the_normal_install_keeps_the_original_names() {
            assert_eq!(scoped(crate::profiles::DEFAULT_ID, None), "vault-dek");
            assert_eq!(scoped("abc", None), "vault-dek.abc");
        }

        #[test]
        fn a_custom_data_folder_gets_its_own_names() {
            let a = fingerprint("d:/hopsh-tmp/one");
            assert_eq!(a, fingerprint("d:/hopsh-tmp/one"));
            assert_ne!(a, fingerprint("d:/hopsh-tmp/two"));
            assert_eq!(
                scoped(crate::profiles::DEFAULT_ID, Some(&a)),
                format!("vault-dek@{a}")
            );
        }
    }
}
