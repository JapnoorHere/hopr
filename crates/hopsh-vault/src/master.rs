//! One password for several vaults.
//!
//! A master key, itself locked by the master password and one recovery key, locks the keys of the
//! vaults that use it. The vaults keep their own keys, so joining or leaving never touches data.
//! Each vault carries a copy of the locked master key: any one of them, or a backup, still opens
//! when everything else is lost.

use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

use crate::{
    AAD_CHECK, CHECK_PLAINTEXT, KEY_LEN, KdfParams, NewVault, UnlockedVault, VaultError,
    VaultHeader, create, dek_from, lock_up, random, seal, unlock_with_dek,
};

const AAD_VAULT_KEY: &[u8] = b"hopsh:v1:vault-key-in-master";

/// The master key as it is stored: locked by the master password and its recovery key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MasterHeader {
    /// Tells this master key from others (a backup may come from another computer).
    pub id: String,
    /// Goes up with every new password: of two copies, the higher one is current.
    pub rev: u32,
    /// The lock.
    pub lock: Box<VaultHeader>,
}

/// How a vault is opened by a master key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Shared {
    /// A copy of the master key's lock, as it was when this vault was last opened.
    pub master: MasterHeader,
    /// The vault's key, encrypted under the master key.
    pub key: Vec<u8>,
}

/// A new master key. The recovery key is shown once.
pub fn new_master(
    password: &SecretString,
    kdf: KdfParams,
) -> Result<(MasterHeader, UnlockedVault, SecretString), VaultError> {
    let NewVault {
        header,
        vault,
        recovery_key,
    } = create(password, kdf)?;
    let master = MasterHeader {
        id: data_encoding::HEXLOWER.encode(&random::<16>()?),
        rev: 1,
        lock: Box::new(header),
    };
    Ok((master, vault, recovery_key))
}

impl MasterHeader {
    /// The same key under a new password. The recovery key stays.
    pub fn with_password(
        &self,
        open: &UnlockedVault,
        password: &SecretString,
    ) -> Result<Self, VaultError> {
        Ok(Self {
            id: self.id.clone(),
            rev: self.rev.saturating_add(1),
            lock: Box::new(open.rewrap(&self.lock, password)?),
        })
    }
}

/// A new vault that the master password opens.
pub fn create_in(
    master: &MasterHeader,
    open: &UnlockedVault,
) -> Result<(VaultHeader, UnlockedVault), VaultError> {
    let dek = Zeroizing::new(random::<KEY_LEN>()?);
    let header = VaultHeader {
        version: 2,
        kdf: master.lock.kdf,
        salt: Vec::new(),
        dek_wrapped: Vec::new(),
        recovery_salt: Vec::new(),
        recovery_wrapped: Vec::new(),
        check: seal(&dek, AAD_CHECK, CHECK_PLAINTEXT)?,
        shared: None,
    };
    let vault = dek_from(dek.as_ref())?;
    Ok((join(&header, &vault, master, open)?, vault))
}

/// The header of a vault that the master password opens from now on. Its own password and
/// recovery key are gone: an old, weaker one must not stay a way in.
pub fn join(
    header: &VaultHeader,
    vault: &UnlockedVault,
    master: &MasterHeader,
    open: &UnlockedVault,
) -> Result<VaultHeader, VaultError> {
    let key = open.encrypt(AAD_VAULT_KEY, vault.export_dek().as_ref())?;
    let joined = VaultHeader {
        version: 2,
        salt: Vec::new(),
        dek_wrapped: Vec::new(),
        recovery_salt: Vec::new(),
        recovery_wrapped: Vec::new(),
        shared: Some(Shared {
            master: master.clone(),
            key,
        }),
        ..header.clone()
    };
    // Never hand out a lock that doesn't open.
    open_with_master(&joined, open)?;
    Ok(joined)
}

/// The header of a vault with a password and recovery key of its own again.
pub fn leave(
    header: &VaultHeader,
    vault: &UnlockedVault,
    password: &SecretString,
    kdf: KdfParams,
) -> Result<(VaultHeader, SecretString), VaultError> {
    let new = lock_up(
        vault.dek.expose_secret(),
        Some(header.check.clone()),
        password,
        kdf,
    )?;
    unlock_with_dek(&new.header, vault.export_dek().as_ref())?;
    Ok((new.header, new.recovery_key))
}

/// Open a vault with the unlocked master key.
pub fn open_with_master(
    header: &VaultHeader,
    open: &UnlockedVault,
) -> Result<UnlockedVault, VaultError> {
    let shared = header.shared.as_ref().ok_or(VaultError::WrongPassword)?;
    let dek = open.decrypt(AAD_VAULT_KEY, &shared.key)?;
    unlock_with_dek(header, &dek)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{unlock, unlock_with_recovery};

    const T: KdfParams = KdfParams::TEST;

    fn pw(s: &str) -> SecretString {
        SecretString::from(s.to_owned())
    }

    #[test]
    fn one_password_opens_two_vaults_and_the_old_ones_stop() {
        let a = create(&pw("aaaa"), T).unwrap();
        let b = create(&pw("bbbb"), T).unwrap();
        let secret = b.vault.encrypt(b"x", b"hello").unwrap();
        let (m, open, recovery) = new_master(&pw("one"), T).unwrap();
        let ja = join(&a.header, &a.vault, &m, &open).unwrap();
        let jb = join(&b.header, &b.vault, &m, &open).unwrap();
        for j in [&ja, &jb] {
            assert!(unlock(j, &pw("one")).is_ok());
            assert!(unlock_with_recovery(j, &recovery).is_ok());
            assert!(unlock(j, &pw("aaaa")).is_err());
            assert!(unlock(j, &pw("bbbb")).is_err());
            assert!(unlock_with_recovery(j, &a.recovery_key).is_err());
        }
        // The data is as it was, and one vault's key doesn't open the other.
        let vb = open_with_master(&jb, &open).unwrap();
        assert_eq!(vb.decrypt(b"x", &secret).unwrap().as_slice(), b"hello");
        let mut mixed = jb;
        mixed.shared.clone_from(&ja.shared);
        assert!(open_with_master(&mixed, &open).is_err());
    }

    #[test]
    fn a_new_master_password_needs_no_change_in_the_vaults() {
        let (m, open, recovery) = new_master(&pw("one"), T).unwrap();
        let (h, v) = create_in(&m, &open).unwrap();
        let next = m.with_password(&open, &pw("two")).unwrap();
        assert_eq!((next.id.as_str(), next.rev), (m.id.as_str(), 2));
        assert!(unlock(&next.lock, &pw("one")).is_err());
        let again = unlock(&next.lock, &pw("two")).unwrap();
        assert!(open_with_master(&h, &again).is_ok());
        assert!(unlock_with_recovery(&next.lock, &recovery).is_ok());
        // The vault's copy catches up when it is joined again.
        let caught_up = join(&h, &v, &next, &again).unwrap();
        assert!(unlock(&caught_up, &pw("two")).is_ok());
        assert_eq!(caught_up.check, h.check);
    }

    #[test]
    fn leaving_gives_back_a_lock_of_its_own() {
        let (m, open, master_recovery) = new_master(&pw("one"), T).unwrap();
        let (h, v) = create_in(&m, &open).unwrap();
        let secret = v.encrypt(b"x", b"hello").unwrap();
        let (own, recovery) = leave(&h, &v, &pw("mine"), T).unwrap();
        assert!(own.shared.is_none());
        assert!(unlock(&own, &pw("one")).is_err());
        assert!(unlock_with_recovery(&own, &master_recovery).is_err());
        for v in [
            unlock(&own, &pw("mine")).unwrap(),
            unlock_with_recovery(&own, &recovery).unwrap(),
        ] {
            assert_eq!(v.decrypt(b"x", &secret).unwrap().as_slice(), b"hello");
        }
    }

    #[test]
    fn headers_from_before_still_read_and_joined_ones_survive_json() {
        let own = create(&pw("aaaa"), T).unwrap().header;
        let json = serde_json::to_string(&own).unwrap();
        assert!(!json.contains("shared"));
        assert_eq!(serde_json::from_str::<VaultHeader>(&json).unwrap(), own);
        let (m, open, _) = new_master(&pw("one"), T).unwrap();
        let (h, _) = create_in(&m, &open).unwrap();
        let back: VaultHeader = serde_json::from_str(&serde_json::to_string(&h).unwrap()).unwrap();
        assert!(unlock(&back, &pw("one")).is_ok());
    }

    #[test]
    fn a_damaged_joined_vault_is_an_error_not_a_crash() {
        let (m, open, _) = new_master(&pw("one"), T).unwrap();
        let (mut h, _) = create_in(&m, &open).unwrap();
        if let Some(s) = &mut h.shared {
            s.key.truncate(10);
        }
        assert!(unlock(&h, &pw("one")).is_err());
        h.shared = None;
        assert!(unlock(&h, &pw("one")).is_err());
    }
}
