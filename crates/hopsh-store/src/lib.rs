//! SQLite persistence (ADR 0004). Repository methods that touch secrets take an
//! `&UnlockedVault` and encrypt/decrypt at this boundary, so callers never handle
//! ciphertext and the database never sees plaintext.

#![warn(missing_docs)]

mod audit;
pub mod backup;
pub mod history;
mod hosts;
mod keys;
mod known;
pub mod snippets;
pub mod sync;
mod tunnels;
mod workspaces;

use std::path::Path;
use std::str::FromStr;
use std::sync::{Arc, PoisonError, RwLock};

use hopsh_core::{AppError, ErrorCode};
use hopsh_vault::{VaultError, VaultHeader};
use serde::Serialize;
use serde::de::DeserializeOwned;
use sqlx::SqlitePool;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};

pub use audit::{AUDIT_KEEP, NewAudit};
pub use history::{CommandFilter, NewCommand};
pub use hosts::HostCredentials;
pub use keys::NewKey;
pub use known::TrustKey;

/// Storage failures.
#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    /// SQLite error.
    #[error("database error: {0}")]
    Db(#[from] sqlx::Error),
    /// Migration failed.
    #[error("migration failed: {0}")]
    Migrate(#[from] sqlx::migrate::MigrateError),
    /// Encryption or decryption failed.
    #[error(transparent)]
    Vault(#[from] VaultError),
    /// JSON (de)serialization failed.
    #[error("bad stored value: {0}")]
    Json(#[from] serde_json::Error),
    /// File system error (backup).
    #[error("file error: {0}")]
    Io(#[from] std::io::Error),
    /// Row does not exist.
    #[error("{0} not found")]
    NotFound(&'static str),
    /// Row is referenced elsewhere.
    #[error("{0}")]
    InUse(String),
}

impl From<StoreError> for AppError {
    fn from(e: StoreError) -> Self {
        match e {
            StoreError::NotFound(what) => {
                AppError::invalid(format!("That {what} no longer exists"))
            }
            StoreError::InUse(msg) => AppError::invalid(msg),
            StoreError::Vault(VaultError::WrongPassword) => AppError::invalid("Incorrect password"),
            other => AppError::new(
                ErrorCode::Storage,
                "Couldn't read or write the Hopsh database",
            )
            .with_detail(other.to_string()),
        }
    }
}

/// Result alias.
pub type Result<T, E = StoreError> = std::result::Result<T, E>;

pub(crate) fn now() -> String {
    time::OffsetDateTime::now_utc()
        .format(&time::format_description::well_known::Rfc3339)
        .unwrap_or_default()
}

pub(crate) fn new_id() -> String {
    uuid::Uuid::now_v7().to_string()
}

/// Handle to the Hopsh database. Clones share it: `reopen` moves every clone to another file
/// (switching profile without restarting the app).
#[derive(Clone)]
pub struct Store {
    pool: Arc<RwLock<SqlitePool>>,
}

impl Store {
    /// The connection pool for one query (a cheap handle).
    pub(crate) fn pool(&self) -> SqlitePool {
        self.pool
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    /// Switch this store, and every clone of it, to the database at `path`. The old one is
    /// closed once its running queries finish.
    pub async fn reopen(&self, path: &Path) -> Result<()> {
        let next = Self::open(path).await?.pool();
        let old = std::mem::replace(
            &mut *self.pool.write().unwrap_or_else(PoisonError::into_inner),
            next,
        );
        old.close().await;
        Ok(())
    }

    /// Open (or create) the database at `path`, back it up, and run migrations.
    pub async fn open(path: &Path) -> Result<Self> {
        if path.exists() {
            // Cheap insurance before migrations or any write (HOPSH_PLAN §5).
            std::fs::copy(path, path.with_extension("db.bak"))?;
        } else if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let opts = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Wal)
            .synchronous(SqliteSynchronous::Normal)
            .foreign_keys(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(4)
            .connect_with(opts)
            .await?;
        Self::migrate(pool).await
    }

    /// In-memory database (tests).
    pub async fn open_memory() -> Result<Self> {
        let opts = SqliteConnectOptions::from_str("sqlite::memory:")?.foreign_keys(true);
        // One connection: every in-memory connection would otherwise be its own database.
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(opts)
            .await?;
        Self::migrate(pool).await
    }

    async fn migrate(pool: SqlitePool) -> Result<Self> {
        sqlx::migrate!("./migrations").run(&pool).await?;
        Ok(Self {
            pool: Arc::new(RwLock::new(pool)),
        })
    }

    /// The vault header, if a vault has been created.
    pub async fn vault_header(&self) -> Result<Option<VaultHeader>> {
        let row: Option<(String,)> =
            sqlx::query_as("SELECT header_json FROM vault_meta WHERE id = 1")
                .fetch_optional(&self.pool())
                .await?;
        row.map(|(json,)| serde_json::from_str(&json).map_err(StoreError::from))
            .transpose()
    }

    /// Create or replace the vault header (password change re-wraps the DEK).
    pub async fn save_vault_header(&self, header: &VaultHeader) -> Result<()> {
        let json = serde_json::to_string(header)?;
        let ts = now();
        sqlx::query(
            "INSERT INTO vault_meta (id, header_json, created_at, updated_at) VALUES (1, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET header_json = excluded.header_json, updated_at = excluded.updated_at",
        )
        .bind(json)
        .bind(&ts)
        .bind(&ts)
        .execute(&self.pool())
        .await?;
        Ok(())
    }

    /// Put another lock on the vault, leaving nothing of the old one in the database's files.
    pub async fn replace_lock(&self, header: &VaultHeader) -> Result<()> {
        let mut conn = self.pool().acquire().await?;
        sqlx::query("PRAGMA secure_delete = ON")
            .execute(&mut *conn)
            .await?;
        sqlx::query(
            "INSERT INTO vault_meta (id, header_json, created_at, updated_at) VALUES (1, ?1, ?2, ?2)
             ON CONFLICT(id) DO UPDATE SET header_json = excluded.header_json, updated_at = excluded.updated_at",
        )
        .bind(serde_json::to_string(header)?)
        .bind(now())
        .execute(&mut *conn)
        .await?;
        // Off the write-ahead log too. Busy readers can hold it up; the next one gets it.
        sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)")
            .fetch_all(&mut *conn)
            .await?;
        Ok(())
    }

    /// Look at the vault header and one setting of a database that isn't open here. Nothing is
    /// made, migrated or changed. None: no such file, or no vault in it.
    pub async fn peek<T: DeserializeOwned>(
        path: &Path,
        setting: &str,
    ) -> Result<Option<(VaultHeader, Option<T>)>> {
        if !path.is_file() {
            return Ok(None);
        }
        let opts = SqliteConnectOptions::new().filename(path).read_only(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(opts)
            .await?;
        let store = Self {
            pool: Arc::new(RwLock::new(pool)),
        };
        let found = async {
            // An empty file: made, but never opened to the end.
            let made: Option<(i64,)> = sqlx::query_as(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'vault_meta'",
            )
            .fetch_optional(&store.pool())
            .await?;
            if made.is_none() {
                return Ok(None);
            }
            let header = store.vault_header().await?;
            let value = store.setting(setting).await?;
            Ok(header.map(|h| (h, value)))
        }
        .await;
        store.close().await;
        found
    }

    /// Close the database.
    pub async fn close(&self) {
        self.pool().close().await;
    }

    /// Read a non-secret setting.
    pub async fn setting<T: DeserializeOwned>(&self, key: &str) -> Result<Option<T>> {
        let row: Option<(String,)> =
            sqlx::query_as("SELECT value_json FROM app_settings WHERE key = ?")
                .bind(key)
                .fetch_optional(&self.pool())
                .await?;
        row.map(|(json,)| serde_json::from_str(&json).map_err(StoreError::from))
            .transpose()
    }

    /// Remove a setting.
    pub async fn delete_setting(&self, key: &str) -> Result<()> {
        sqlx::query("DELETE FROM app_settings WHERE key = ?")
            .bind(key)
            .execute(&self.pool())
            .await?;
        Ok(())
    }

    /// Write a non-secret setting.
    pub async fn set_setting<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        sqlx::query(
            "INSERT INTO app_settings (key, value_json) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
        )
        .bind(key)
        .bind(serde_json::to_string(value)?)
        .execute(&self.pool())
        .await?;
        Ok(())
    }
}

#[cfg(test)]
pub(crate) mod test_util {
    use hopsh_vault::{KdfParams, UnlockedVault};
    use secrecy::SecretString;

    pub async fn store_and_vault() -> (super::Store, UnlockedVault) {
        let store = super::Store::open_memory().await.unwrap();
        let nv =
            hopsh_vault::create(&SecretString::from("pw".to_owned()), KdfParams::TEST).unwrap();
        store.save_vault_header(&nv.header).await.unwrap();
        (store, nv.vault)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn vault_header_and_settings_roundtrip() {
        let (store, _vault) = test_util::store_and_vault().await;
        assert!(store.vault_header().await.unwrap().is_some());
        assert_eq!(store.setting::<u32>("auto_lock").await.unwrap(), None);
        store.set_setting("auto_lock", &15u32).await.unwrap();
        store.set_setting("auto_lock", &30u32).await.unwrap();
        assert_eq!(store.setting::<u32>("auto_lock").await.unwrap(), Some(30));
    }

    #[tokio::test]
    async fn reopen_moves_every_clone_to_the_other_database() {
        let dir = std::env::temp_dir().join(format!("hopsh-store-reopen-{}", new_id()));
        let (a, b) = (dir.join("a.db"), dir.join("b.db"));
        Store::open(&b)
            .await
            .unwrap()
            .set_setting("who", &"b")
            .await
            .unwrap();
        let store = Store::open(&a).await.unwrap();
        store.set_setting("who", &"a").await.unwrap();
        let clone = store.clone();
        store.reopen(&b).await.unwrap();
        assert_eq!(
            clone.setting::<String>("who").await.unwrap().as_deref(),
            Some("b")
        );
        store.pool().close().await;
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn file_database_persists_and_backs_up() {
        let dir = std::env::temp_dir().join(format!("hopsh-store-test-{}", new_id()));
        let path = dir.join("hopsh.db");
        {
            let s = Store::open(&path).await.unwrap();
            s.set_setting("k", &"v").await.unwrap();
            s.pool().close().await;
        }
        let s = Store::open(&path).await.unwrap();
        assert_eq!(
            s.setting::<String>("k").await.unwrap().as_deref(),
            Some("v")
        );
        assert!(path.with_extension("db.bak").exists());
        s.pool().close().await;
        let _ = std::fs::remove_dir_all(dir);
    }
}
