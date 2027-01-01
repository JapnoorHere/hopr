//! One password for all profiles, as it is kept on this computer: `master.json` beside
//! `profiles.json`. It holds the master key's lock, what belongs to it (Windows Hello, the
//! lock timer), and locks still to be put on profiles.
//!
//! That last part is what makes a change of several profiles safe: all new locks are written
//! here first, in one step, and then go into the profiles' databases one by one. If Hopsh stops
//! in between, the next start carries on. Each lock was checked to open before it got here.
//!
//! No file: every profile has its own password.

use std::collections::BTreeMap;
use std::fs::File;
use std::path::Path;

use hopsh_core::{AppError, ErrorCode};
use hopsh_store::Store;
use hopsh_vault::{MasterHeader, VaultHeader};
use serde::{Deserialize, Serialize};

use crate::profiles;
use crate::state::AUTO_LOCK_KEY;

const FILE: &str = "master.json";
const LOCK: &str = "master.lock";
/// Setting of a profile with its own password: the id of the master password it isn't to join.
/// A later one may ask again.
pub const JOIN_ASKED: &str = "vault.join_asked";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Master {
    pub master: MasterHeader,
    /// Windows Hello or Touch ID opens it.
    #[serde(default)]
    pub hello: bool,
    /// Minutes without use before Hopsh locks (0: never). None: as each profile has it.
    #[serde(default)]
    pub auto_lock_minutes: Option<u32>,
    /// New locks by profile, not yet in their databases.
    #[serde(default)]
    pub waiting: BTreeMap<String, VaultHeader>,
    /// Every profile gets its own password: this file goes once none is waiting.
    #[serde(default)]
    pub closing: bool,
}

impl Master {
    pub fn new(master: MasterHeader) -> Self {
        Self {
            master,
            hello: false,
            auto_lock_minutes: None,
            waiting: BTreeMap::new(),
            closing: false,
        }
    }
}

fn io(e: std::io::Error) -> AppError {
    AppError::new(ErrorCode::Storage, format!("Master password: {e}"))
}

/// What is set up now. A file that can't be read counts as none: a profile's own copy of the
/// master key's lock then takes its place.
pub fn load(root: &Path) -> Option<Master> {
    let bytes = std::fs::read(root.join(FILE)).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn save(root: &Path, m: &Master) -> Result<(), AppError> {
    let json = serde_json::to_vec_pretty(m)
        .map_err(|e| AppError::new(ErrorCode::Internal, e.to_string()))?;
    let tmp = root.join(format!("{FILE}.tmp"));
    {
        use std::io::Write;
        let mut f = File::create(&tmp).map_err(io)?;
        f.write_all(&json).map_err(io)?;
        // On the disk before it counts: a power cut must not leave an empty file.
        f.sync_all().map_err(io)?;
    }
    std::fs::rename(&tmp, root.join(FILE)).map_err(io)
}

/// Change the file, one copy of Hopsh at a time. `None` afterwards removes it.
pub fn edit<T>(
    root: &Path,
    change: impl FnOnce(&mut Option<Master>) -> Result<T, AppError>,
) -> Result<T, AppError> {
    let guard = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(root.join(LOCK))
        .map_err(io)?;
    guard.lock().map_err(io)?;
    let before = load(root);
    let mut now = before.clone();
    let out = change(&mut now)?;
    match &now {
        Some(m) if now != before => save(root, m)?,
        None if root.join(FILE).exists() => std::fs::remove_file(root.join(FILE)).map_err(io)?,
        _ => {}
    }
    Ok(out)
}

/// How a profile opens.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lock {
    /// Not set up yet.
    None,
    /// With the master password.
    Master,
    /// With a password of its own.
    Own,
}

pub fn lock_of(header: Option<&VaultHeader>, master: Option<&Master>) -> Lock {
    match header {
        None => Lock::None,
        Some(h) => match (&h.shared, master) {
            (Some(s), Some(m)) if s.master.id == m.master.id => Lock::Master,
            // The file is lost: this profile's copy brings it back when it opens.
            (Some(_), None) => Lock::Master,
            _ => Lock::Own,
        },
    }
}

/// Where a waiting lock went.
enum Put {
    Done,
    /// Another copy of Hopsh has the profile open.
    Busy,
}

/// Whether `new` is a lock for the vault that has `old`.
fn fits(old: Option<&VaultHeader>, new: &VaultHeader) -> bool {
    old.is_none_or(|h| h.check == new.check)
}

async fn put_in(store: &Store, new: &VaultHeader) -> Result<(), AppError> {
    let old = store.vault_header().await?;
    if fits(old.as_ref(), new) {
        store.set_setting(crate::hello::KEY, &false).await?;
        // Leaving a master password is an answer about that one.
        if let (None, Some(s)) = (&new.shared, old.and_then(|h| h.shared)) {
            store.set_setting(JOIN_ASKED, &s.master.id).await?;
        }
        store.replace_lock(new).await?;
    }
    Ok(())
}

async fn put(
    root: &Path,
    id: &str,
    new: &VaultHeader,
    open: Option<(&str, &Store)>,
) -> Result<Put, AppError> {
    let dir = profiles::dir(root, id);
    let db = dir.join("hopsh.db");
    if let Some((_, store)) = open.filter(|(current, _)| *current == id) {
        put_in(store, new).await?;
    } else {
        if !db.is_file() {
            return Ok(Put::Done); // deleted since
        }
        let Some(_held) = crate::instance::hold(&dir) else {
            return Ok(Put::Busy);
        };
        let store = Store::open(&db).await?;
        let put = put_in(&store, new).await;
        store.close().await;
        put?;
    }
    // The copy made at the last start has the old lock.
    let _ = std::fs::remove_file(db.with_extension("db.bak"));
    Ok(Put::Done)
}

/// Put waiting locks on their profiles. `open` is the profile this copy has open. Those another
/// copy has open keep waiting. One that fails doesn't hold up the rest.
pub async fn settle(root: &Path, open: Option<(&str, &Store)>) -> Result<(), AppError> {
    let Some(m) = load(root) else { return Ok(()) };
    if m.waiting.is_empty() && !m.closing {
        return Ok(());
    }
    let mut done = Vec::new();
    let mut failed = None;
    for (id, new) in &m.waiting {
        match put(root, id, new, open).await {
            Ok(Put::Done) => done.push(id.clone()),
            Ok(Put::Busy) => {}
            Err(e) => failed = Some(e),
        }
    }
    edit(root, |now| {
        if let Some(n) = now {
            for id in &done {
                if n.waiting.get(id) == m.waiting.get(id) {
                    n.waiting.remove(id);
                }
            }
            if n.closing && n.waiting.is_empty() {
                *now = None;
            }
        }
        Ok(())
    })?;
    failed.map_or(Ok(()), Err)
}

/// A profile as seen from outside, without opening it.
pub struct Seen {
    pub header: Option<VaultHeader>,
    pub auto_lock: Option<u32>,
}

pub async fn see(root: &Path, id: &str) -> Result<Seen, AppError> {
    let db = profiles::dir(root, id).join("hopsh.db");
    let found = Store::peek::<u32>(&db, AUTO_LOCK_KEY).await?;
    Ok(match found {
        Some((header, auto_lock)) => Seen {
            header: Some(header),
            auto_lock,
        },
        None => Seen {
            header: None,
            auto_lock: None,
        },
    })
}

/// Drop the master password once no profile uses it. One that can't be read counts as using it.
pub async fn drop_if_unused(root: &Path) -> Result<bool, AppError> {
    let Some(m) = load(root) else {
        return Ok(false);
    };
    if !m.waiting.is_empty() {
        return Ok(false);
    }
    for p in profiles::load(root).profiles {
        match see(root, &p.id).await {
            Ok(s) if lock_of(s.header.as_ref(), Some(&m)) != Lock::Master => {}
            _ => return Ok(false),
        }
    }
    edit(root, |now| {
        *now = None;
        Ok(true)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use hopsh_vault::{KdfParams, UnlockedVault, create, join, leave, new_master, unlock};
    use secrecy::SecretString;
    use std::path::PathBuf;

    const T: KdfParams = KdfParams::TEST;

    fn pw(s: &str) -> SecretString {
        SecretString::from(s.to_owned())
    }

    struct Bench {
        root: PathBuf,
        ids: Vec<String>,
        vaults: Vec<UnlockedVault>,
    }

    /// Three profiles, each with its own password: "p0", "p1", "p2".
    async fn bench() -> Bench {
        let root = std::env::temp_dir().join(format!("hopsh-master-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let mut reg = profiles::load(&root);
        reg.create("Work").unwrap();
        reg.create("Lab").unwrap();
        profiles::save(&root, &reg).unwrap();
        let ids: Vec<String> = reg.profiles.iter().map(|p| p.id.clone()).collect();
        let mut vaults = Vec::new();
        for (i, id) in ids.iter().enumerate() {
            let nv = create(&pw(&format!("p{i}")), T).unwrap();
            let store = Store::open(&profiles::dir(&root, id).join("hopsh.db"))
                .await
                .unwrap();
            store.save_vault_header(&nv.header).await.unwrap();
            store.close().await;
            vaults.push(nv.vault);
        }
        Bench { root, ids, vaults }
    }

    impl Bench {
        async fn header(&self, i: usize) -> VaultHeader {
            see(&self.root, &self.ids[i]).await.unwrap().header.unwrap()
        }

        /// Everything up to the moment where the locks are written down.
        async fn write_down(&self, which: &[usize]) -> (MasterHeader, UnlockedVault) {
            let (master, open, _) = new_master(&pw("one"), T).unwrap();
            let mut m = Master::new(master.clone());
            for &i in which {
                let h = join(&self.header(i).await, &self.vaults[i], &master, &open).unwrap();
                m.waiting.insert(self.ids[i].clone(), h);
            }
            edit(&self.root, |now| {
                *now = Some(m);
                Ok(())
            })
            .unwrap();
            (master, open)
        }
    }

    #[tokio::test]
    async fn a_change_cut_short_is_finished_at_the_next_start() {
        let b = bench().await;
        b.write_down(&[0, 1, 2]).await;
        // Hopsh stopped here: nothing in the databases yet, all three open as before.
        assert!(unlock(&b.header(1).await, &pw("p1")).is_ok());
        settle(&b.root, None).await.unwrap();
        for i in 0..3 {
            let h = b.header(i).await;
            assert!(unlock(&h, &pw("one")).is_ok());
            assert!(unlock(&h, &pw(&format!("p{i}"))).is_err());
        }
        let m = load(&b.root).unwrap();
        assert!(m.waiting.is_empty());
        assert_eq!(lock_of(Some(&b.header(0).await), Some(&m)), Lock::Master);
    }

    #[tokio::test]
    async fn a_profile_open_elsewhere_waits_and_the_others_go_on() {
        let b = bench().await;
        b.write_down(&[1, 2]).await;
        let held = crate::instance::hold(&profiles::dir(&b.root, &b.ids[1]));
        settle(&b.root, None).await.unwrap();
        assert!(unlock(&b.header(1).await, &pw("p1")).is_ok());
        assert!(unlock(&b.header(2).await, &pw("one")).is_ok());
        assert_eq!(load(&b.root).unwrap().waiting.len(), 1);
        drop(held);
        settle(&b.root, None).await.unwrap();
        assert!(unlock(&b.header(1).await, &pw("one")).is_ok());
    }

    #[tokio::test]
    async fn one_for_each_again_removes_the_file_last() {
        let b = bench().await;
        let (_, open) = b.write_down(&[0, 1, 2]).await;
        settle(&b.root, None).await.unwrap();
        let mut waiting = BTreeMap::new();
        for i in 0..3 {
            let h = b.header(i).await;
            let v = hopsh_vault::open_with_master(&h, &open).unwrap();
            let (own, _) = leave(&h, &v, &pw(&format!("n{i}")), T).unwrap();
            waiting.insert(b.ids[i].clone(), own);
        }
        edit(&b.root, |now| {
            if let Some(m) = now {
                m.waiting = waiting;
                m.closing = true;
            }
            Ok(())
        })
        .unwrap();
        let held = crate::instance::hold(&profiles::dir(&b.root, &b.ids[2]));
        settle(&b.root, None).await.unwrap();
        // One still needs the master password, so it stays.
        assert!(load(&b.root).is_some());
        assert!(unlock(&b.header(2).await, &pw("one")).is_ok());
        drop(held);
        settle(&b.root, None).await.unwrap();
        assert!(load(&b.root).is_none());
        for i in 0..3 {
            assert!(unlock(&b.header(i).await, &pw(&format!("n{i}"))).is_ok());
        }
    }

    #[tokio::test]
    async fn a_lock_for_another_vault_is_never_put_on() {
        let b = bench().await;
        let (master, open) = b.write_down(&[]).await;
        // The profile's data was replaced while its lock waited.
        let other = create(&pw("x"), T).unwrap();
        let h = join(&other.header, &other.vault, &master, &open).unwrap();
        edit(&b.root, |now| {
            if let Some(m) = now {
                m.waiting.insert(b.ids[1].clone(), h);
            }
            Ok(())
        })
        .unwrap();
        settle(&b.root, None).await.unwrap();
        assert!(unlock(&b.header(1).await, &pw("p1")).is_ok());
        assert!(load(&b.root).unwrap().waiting.is_empty());
    }

    #[tokio::test]
    async fn nothing_of_the_old_lock_stays_in_the_files() {
        let b = bench().await;
        let old = b.header(1).await;
        b.write_down(&[1]).await;
        settle(&b.root, None).await.unwrap();
        // The header is kept as JSON: its numbers would be there word for word.
        let needle = serde_json::to_string(&old.dek_wrapped).unwrap();
        let dir = profiles::dir(&b.root, &b.ids[1]);
        for f in std::fs::read_dir(dir).unwrap().flatten() {
            let bytes = std::fs::read(f.path()).unwrap_or_default();
            let found = bytes.windows(needle.len()).any(|w| w == needle.as_bytes());
            assert!(!found, "{}", f.path().display());
        }
    }

    #[tokio::test]
    async fn a_damaged_file_counts_as_none_and_an_unused_one_goes() {
        let b = bench().await;
        b.write_down(&[1]).await;
        settle(&b.root, None).await.unwrap();
        assert!(!drop_if_unused(&b.root).await.unwrap());
        std::fs::write(b.root.join(FILE), b"{half").unwrap();
        assert!(load(&b.root).is_none());
        // The joined profile is still known as one, and its copy opens it.
        let h = b.header(1).await;
        assert_eq!(lock_of(Some(&h), None), Lock::Master);
        assert!(unlock(&h, &pw("one")).is_ok());
        // A master password from elsewhere isn't this computer's.
        let (m2, _, _) = new_master(&pw("two"), T).unwrap();
        assert_eq!(lock_of(Some(&h), Some(&Master::new(m2.clone()))), Lock::Own);
        edit(&b.root, |now| {
            *now = Some(Master::new(m2));
            Ok(())
        })
        .unwrap();
        assert!(drop_if_unused(&b.root).await.unwrap());
        assert!(load(&b.root).is_none());
    }
}
