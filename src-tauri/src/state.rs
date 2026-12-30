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
    /// The unlocked master key, when one password opens all profiles. It stays when another
    /// profile is opened, and goes with a lock.
    master: RwLock<Option<Arc<UnlockedVault>>>,
    /// When it was last unlocked here. A lock in another window only counts after that.
    unlocked_at: Mutex<Option<SystemTime>>,
    /// Minutes without use before the master key goes (0 = never).
    master_lock_minutes: AtomicU32,
    /// The folder all profiles are in.
    pub root: PathBuf,
    /// New locks for profiles, made but not applied: their recovery keys are being saved.
    pub(crate) change: tokio::sync::Mutex<Option<crate::passwords::Change>>,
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
        root: PathBuf,
        data_dir: PathBuf,
        auto_lock_minutes: u32,
        clipboard_clear_secs: u32,
    ) -> Self {
        Self {
            store,
            vault: RwLock::new(None),
            master: RwLock::new(None),
            unlocked_at: Mutex::new(None),
            master_lock_minutes: AtomicU32::new(0),
            root,
            change: tokio::sync::Mutex::new(None),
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
        if let Ok(mut t) = self.unlocked_at.lock() {
            *t = Some(SystemTime::now());
        }
        self.touch();
    }

    /// Lock: drop our references so the keys are zeroized once in-flight users finish.
    pub fn lock(&self) {
        self.lock_profile();
        self.set_master(None);
        // Locks being prepared hold keys too.
        if let Ok(mut c) = self.change.try_lock() {
            *c = None;
        }
    }

    /// Lock the open profile only: another one is about to open.
    pub fn lock_profile(&self) {
        if let Ok(mut g) = self.vault.write() {
            *g = None;
        }
    }

    /// The unlocked master key, if there is one.
    pub fn master(&self) -> Option<Arc<UnlockedVault>> {
        self.master.read().ok().and_then(|g| g.clone())
    }

    pub fn set_master(&self, key: Option<UnlockedVault>) {
        if let Ok(mut g) = self.master.write() {
            *g = key.map(Arc::new);
        }
        self.touch();
    }

    pub fn keep_master(&self, key: Arc<UnlockedVault>) {
        if let Ok(mut g) = self.master.write() {
            *g = Some(key);
        }
    }

    pub fn touch(&self) {
        let now = now_secs();
        let before = self.last_activity.swap(now, Ordering::Relaxed);
        // Another window of Hopsh with the master key counts this as use too.
        if now >= before + USED_EVERY && self.master().is_some() {
            together::used(&self.root);
        }
    }

    pub fn auto_lock_minutes(&self) -> u32 {
        self.auto_lock_minutes.load(Ordering::Relaxed)
    }

    pub fn set_auto_lock_minutes(&self, minutes: u32) {
        self.auto_lock_minutes.store(minutes, Ordering::Relaxed);
    }

    pub fn set_master_lock_minutes(&self, minutes: u32) {
        self.master_lock_minutes.store(minutes, Ordering::Relaxed);
    }

    fn idle_expired(&self) -> bool {
        let master = self.master().is_some();
        let over = |minutes: u32, last: u64| {
            minutes > 0 && now_secs().saturating_sub(last) >= u64::from(minutes) * 60
        };
        let last = self.last_activity.load(Ordering::Relaxed);
        let own = self.auto_lock_minutes();
        let shared = self.master_lock_minutes.load(Ordering::Relaxed);
        let expired = |last| self.is_unlocked() && over(own, last) || master && over(shared, last);
        // Look at the other windows only when it matters.
        expired(last) && !(master && !expired(last.max(together::last_used(&self.root))))
    }
}

/// How often, at most, use here is told to other windows (seconds).
const USED_EVERY: u64 = 20;

/// What copies of Hopsh with the same master password tell each other, through the times of two
/// files: that somebody uses one, and that one was locked.
mod together {
    use std::path::Path;
    use std::time::{SystemTime, UNIX_EPOCH};

    const USED: &str = "master.used";
    const LOCKED: &str = "master.locked";

    pub fn used(root: &Path) {
        stamp(root, USED);
    }

    pub fn last_used(root: &Path) -> u64 {
        changed(root, USED)
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_secs())
    }

    pub fn lock(root: &Path) {
        stamp(root, LOCKED);
    }

    pub fn last_lock(root: &Path) -> Option<SystemTime> {
        changed(root, LOCKED)
    }

    fn stamp(root: &Path, file: &str) {
        let _ = std::fs::write(root.join(file), format!("{:?}", SystemTime::now()));
    }

    fn changed(root: &Path, file: &str) -> Option<SystemTime> {
        std::fs::metadata(root.join(file)).ok()?.modified().ok()
    }
}

/// Lock because somebody asked for it. With one password for all profiles, every window locks.
pub fn lock_now(app: &AppHandle, state: &AppState, why: &'static str) {
    if state.is_unlocked() {
        state.audit("vault.lock", None, why);
    }
    if crate::master::load(&state.root).is_some() {
        together::lock(&state.root);
    }
    locked(app, state, "manual");
}

fn locked(app: &AppHandle, state: &AppState, reason: &str) {
    state.lock();
    let _ = VaultLockedEvent {
        reason: reason.into(),
    }
    .emit(app);
}

/// Lock after the configured time without use, or when another window with the same master
/// password was locked.
pub fn spawn_auto_lock(app: AppHandle, state: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(2));
        let mut seen = together::last_lock(&state.root);
        loop {
            tick.tick().await;
            let now = together::last_lock(&state.root);
            let since = state.unlocked_at.lock().ok().and_then(|t| *t);
            let elsewhere = now != seen && now > since;
            seen = now;
            if !state.is_unlocked() && state.master().is_none() {
                continue;
            }
            if elsewhere {
                locked(&app, &state, "manual");
            } else if state.idle_expired() {
                if state.is_unlocked() {
                    state.audit("vault.lock", None, "Locked after inactivity");
                }
                locked(&app, &state, "idle");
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
