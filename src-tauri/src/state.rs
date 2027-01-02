//! A profile's state: the database, the unlocked vault (if any) and auto-lock bookkeeping.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{SystemTime, UNIX_EPOCH};

use hopsh_core::{AppError, ErrorCode};
use hopsh_store::Store;
use hopsh_vault::UnlockedVault;
use serde::{Deserialize, Serialize};
use specta::Type;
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
    /// What all open profiles share: the master key.
    keys: Arc<Keys>,
    /// The master password opens this profile, so it locks when that one does.
    joined: AtomicBool,
    /// The profile.
    pub id: String,
    /// The folder all profiles are in.
    pub root: PathBuf,
    /// New locks for profiles, made but not applied: their recovery keys are being saved.
    pub(crate) change: tokio::sync::Mutex<Option<crate::passwords::Change>>,
    pub(crate) vault_creation: tokio::sync::Mutex<()>,
    last_activity: AtomicU64,
    auto_lock_minutes: AtomicU32,
    clipboard_clear_secs: AtomicU32,
    /// Where `hopsh.db` and `backups/` live.
    data_dir: PathBuf,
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
        root: PathBuf,
        id: String,
        data_dir: PathBuf,
        keys: Arc<Keys>,
        clipboard_clear_secs: u32,
    ) -> Self {
        Self {
            store,
            vault: RwLock::new(None),
            keys,
            joined: AtomicBool::new(false),
            id,
            root,
            change: tokio::sync::Mutex::new(None),
            vault_creation: tokio::sync::Mutex::new(()),
            last_activity: AtomicU64::new(now_secs()),
            auto_lock_minutes: AtomicU32::new(AUTO_LOCK_DEFAULT),
            clipboard_clear_secs: AtomicU32::new(clipboard_clear_secs),
            data_dir,
            handoffs: Mutex::new(HashMap::new()),
            workspace_windows: tokio::sync::Mutex::new(std::collections::BTreeMap::new()),
        }
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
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

    /// Lock: drop our reference, so the key is zeroized once in-flight users finish.
    pub fn lock_profile(&self) {
        if let Ok(mut g) = self.vault.write() {
            *g = None;
        }
    }

    /// The unlocked master key, if there is one.
    pub fn master(&self) -> Option<Arc<UnlockedVault>> {
        self.keys.get()
    }

    pub fn set_master(&self, key: Option<UnlockedVault>) {
        self.keys.set(key.map(Arc::new));
        self.touch();
    }

    pub fn keep_master(&self, key: Arc<UnlockedVault>) {
        self.keys.set(Some(key));
    }

    /// Somebody uses this profile.
    pub fn touch(&self) {
        self.last_activity.store(now_secs(), Ordering::Relaxed);
        if self.joined() {
            self.keys.touch();
        }
    }

    pub fn auto_lock_minutes(&self) -> u32 {
        self.auto_lock_minutes.load(Ordering::Relaxed)
    }

    /// How long this profile, and the master key, stay unlocked without use.
    pub fn set_lock_times(&self, joined: bool, own: u32, master: u32) {
        self.joined.store(joined, Ordering::Relaxed);
        self.auto_lock_minutes.store(own, Ordering::Relaxed);
        // A profile with its own password only has a say while nothing else set a time.
        if joined || self.keys.minutes.load(Ordering::Relaxed) == 0 {
            self.keys.minutes.store(master, Ordering::Relaxed);
        }
    }

    /// The master password opens it, and locks it when that one's time is over.
    pub fn joined(&self) -> bool {
        self.joined.load(Ordering::Relaxed)
    }

    /// Unused for too long, by itself: with the master key there, that one's time counts.
    pub fn idle_expired(&self) -> bool {
        self.is_unlocked()
            && !(self.joined() && self.master().is_some())
            && over(
                self.auto_lock_minutes(),
                self.last_activity.load(Ordering::Relaxed),
            )
    }
}

fn over(minutes: u32, last: u64) -> bool {
    minutes > 0 && now_secs().saturating_sub(last) >= u64::from(minutes) * 60
}

/// The master key, for all open profiles. Use of any profile it opens keeps it.
#[derive(Default)]
pub struct Keys {
    key: RwLock<Option<Arc<UnlockedVault>>>,
    used: AtomicU64,
    /// Minutes without use before it goes (0 = never).
    minutes: AtomicU32,
}

impl Keys {
    pub fn get(&self) -> Option<Arc<UnlockedVault>> {
        self.key.read().ok().and_then(|g| g.clone())
    }

    pub fn set(&self, key: Option<Arc<UnlockedVault>>) {
        if let Ok(mut g) = self.key.write() {
            *g = key;
        }
        self.touch();
    }

    fn touch(&self) {
        self.used.store(now_secs(), Ordering::Relaxed);
    }

    pub fn expired(&self) -> bool {
        self.get().is_some()
            && over(
                self.minutes.load(Ordering::Relaxed),
                self.used.load(Ordering::Relaxed),
            )
    }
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

    /// A custom data folder (HOPSH_DATA_DIR: tests, portable copies) gets its own names, so its
    /// profiles never overwrite the keys remembered by the normal install.
    static SCOPE: std::sync::OnceLock<String> = std::sync::OnceLock::new();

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

    /// Each profile remembers its own key. The original profile keeps the old name, so a key
    /// remembered before profiles existed still works.
    fn entry(id: &str) -> Option<keyring::Entry> {
        keyring::Entry::new(SERVICE, &user_for(id)).ok()
    }

    /// The master key's place, beside those of the profiles (whose ids are never "master").
    fn master_entry() -> Option<keyring::Entry> {
        keyring::Entry::new(SERVICE, &user_for("master")).ok()
    }

    pub fn store_master(key: &[u8]) -> bool {
        let encoded = Zeroizing::new(BASE64.encode(key));
        master_entry().is_some_and(|e| e.set_password(&encoded).is_ok())
    }

    pub fn load_master() -> Option<Zeroizing<Vec<u8>>> {
        let text = Zeroizing::new(master_entry()?.get_password().ok()?);
        BASE64.decode(text.as_bytes()).ok().map(Zeroizing::new)
    }

    pub fn forget_master() {
        if let Some(e) = master_entry() {
            let _ = e.delete_credential();
        }
    }

    /// The remembered key, taken over from its old place the first time.
    fn saved(id: &str) -> Option<Zeroizing<String>> {
        if let Ok(text) = entry(id)?.get_password() {
            return Some(Zeroizing::new(text));
        }
        let old = keyring::Entry::new(OLD_SERVICE, &user_for(id)).ok()?;
        let text = Zeroizing::new(old.get_password().ok()?);
        let _ = entry(id)?.set_password(&text);
        Some(text)
    }

    /// Forget a profile's remembered key.
    pub fn forget(id: &str) {
        for service in [SERVICE, OLD_SERVICE] {
            if let Ok(e) = keyring::Entry::new(service, &user_for(id)) {
                let _ = e.delete_credential();
            }
        }
    }

    pub fn store(id: &str, dek: &[u8]) -> bool {
        let encoded = Zeroizing::new(BASE64.encode(dek));
        entry(id).is_some_and(|e| e.set_password(&encoded).is_ok())
    }

    pub fn load(id: &str) -> Option<Zeroizing<Vec<u8>>> {
        let text = saved(id)?;
        BASE64.decode(text.as_bytes()).ok().map(Zeroizing::new)
    }

    pub fn exists(id: &str) -> bool {
        saved(id).is_some()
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
