//! Keys that live on a security key (`ssh-keygen -t ed25519-sk`). The saved file only says
//! which credential to use; the signature comes from the device, after a touch. Windows
//! talks to it (webauthn.dll) and shows its own "touch your security key" window.

use std::sync::Arc;

use hopsh_core::{AppError, ErrorCode};
use russh::client::Handle;
use russh::keys::agent::AgentIdentity;
use russh::keys::ssh_key::private::KeypairData;
use russh::keys::{HashAlg, PrivateKey};

use crate::connect::Client;

/// The key was made with "ask for the PIN" (`-O verify-required`).
const NEEDS_PIN: u8 = 0x04;

const ED25519: &str = "sk-ssh-ed25519@openssh.com";
const ECDSA: &str = "sk-ecdsa-sha2-nistp256@openssh.com";

/// Which credential on the device a key file points at.
#[cfg_attr(not(windows), allow(dead_code))] // Only Windows can ask the key so far.
struct Credential {
    algorithm: &'static str,
    /// Relying party, `ssh:` unless chosen otherwise.
    application: String,
    handle: Vec<u8>,
    pin: bool,
}

/// What the device answers with.
struct Assertion {
    /// Hash of the application (32), flags (1), counter (4).
    authenticator_data: Vec<u8>,
    signature: Vec<u8>,
}

fn credential(key: &PrivateKey) -> Option<Credential> {
    let (algorithm, application, handle, flags) = match key.key_data() {
        KeypairData::SkEd25519(k) => (ED25519, k.public().application(), k.key_handle(), k.flags()),
        KeypairData::SkEcdsaSha2NistP256(k) => {
            (ECDSA, k.public().application(), k.key_handle(), k.flags())
        }
        _ => return None,
    };
    Some(Credential {
        algorithm,
        application: application.to_owned(),
        handle: handle.to_vec(),
        pin: flags & NEEDS_PIN != 0,
    })
}

/// The private half is on a device, not in the file.
pub fn on_device(key: &PrivateKey) -> bool {
    credential(key).is_some()
}

fn put_string(out: &mut Vec<u8>, bytes: &[u8]) {
    out.extend_from_slice(&u32::try_from(bytes.len()).unwrap_or(u32::MAX).to_be_bytes());
    out.extend_from_slice(bytes);
}

/// `SEQUENCE { INTEGER r, INTEGER s }` as SSH writes it: two mpints. (Both formats store the
/// numbers the same way, so only the wrapping changes.)
fn der_to_mpints(der: &[u8]) -> Option<Vec<u8>> {
    fn integer(b: &[u8]) -> Option<(&[u8], &[u8])> {
        let [0x02, len, rest @ ..] = b else {
            return None;
        };
        rest.split_at_checked(usize::from(*len))
    }
    let [0x30, len, body @ ..] = der else {
        return None;
    };
    let body = body.get(..usize::from(*len))?;
    let (r, rest) = integer(body)?;
    let (s, _) = integer(rest)?;
    let mut out = Vec::with_capacity(der.len() + 4);
    put_string(&mut out, r);
    put_string(&mut out, s);
    Some(out)
}

/// The signature field of the login request (OpenSSH's PROTOCOL.u2f).
fn signature_field(algorithm: &str, answer: &Assertion) -> Option<Vec<u8>> {
    let flags_and_counter = answer.authenticator_data.get(32..37)?;
    let mut inner = Vec::new();
    put_string(&mut inner, algorithm.as_bytes());
    if algorithm == ECDSA {
        put_string(&mut inner, &der_to_mpints(&answer.signature)?);
    } else {
        put_string(&mut inner, &answer.signature);
    }
    inner.extend_from_slice(flags_and_counter);
    let mut out = Vec::with_capacity(inner.len() + 4);
    put_string(&mut out, &inner);
    Some(out)
}

/// Why a login with a security key ended.
pub(crate) enum Failed {
    Connection,
    Key(AppError),
}

impl From<russh::SendError> for Failed {
    fn from(_: russh::SendError) -> Self {
        Self::Connection
    }
}

struct Signer(Arc<PrivateKey>);

impl russh::Signer for Signer {
    type Error = Failed;

    async fn auth_sign(
        &mut self,
        _key: &AgentIdentity,
        _hash: Option<HashAlg>,
        mut to_sign: Vec<u8>,
    ) -> Result<Vec<u8>, Failed> {
        let unusable = || Failed::Key(AppError::invalid("The security key gave no usable answer"));
        let cred = credential(&self.0).ok_or_else(unusable)?;
        let algorithm = cred.algorithm;
        // The call blocks until the key is touched.
        let (field, data) = tokio::task::spawn_blocking(move || {
            let answer = device::sign(&cred, &mut to_sign)?;
            Ok::<_, AppError>((signature_field(algorithm, &answer), to_sign))
        })
        .await
        .map_err(|_| unusable())?
        .map_err(Failed::Key)?;
        let mut data = data;
        data.extend_from_slice(&field.ok_or_else(unusable)?);
        Ok(data)
    }
}

/// Log in with a key on a device. `Ok(false)`: the server doesn't accept that key.
pub(crate) async fn authenticate(
    handle: &mut Handle<Client>,
    user: String,
    key: Arc<PrivateKey>,
) -> Result<bool, Failed> {
    let public = key.public_key().clone();
    Ok(handle
        .authenticate_publickey_with(user, public, None, &mut Signer(key))
        .await?
        .success())
}

#[cfg(windows)]
mod device {
    use hopsh_core::{AppError, ErrorCode};
    use windows::Win32::Networking::WindowsWebServices::{
        WEBAUTHN_ASSERTION, WEBAUTHN_AUTHENTICATOR_ATTACHMENT_CROSS_PLATFORM,
        WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS, WEBAUTHN_CLIENT_DATA, WEBAUTHN_CREDENTIAL,
        WEBAUTHN_CREDENTIAL_TYPE_PUBLIC_KEY, WEBAUTHN_CREDENTIALS, WEBAUTHN_HASH_ALGORITHM_SHA_256,
        WEBAUTHN_USER_VERIFICATION_REQUIREMENT_DISCOURAGED,
        WEBAUTHN_USER_VERIFICATION_REQUIREMENT_REQUIRED, WebAuthNAuthenticatorGetAssertion,
        WebAuthNFreeAssertion, WebAuthNGetErrorName,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    use windows::core::HSTRING;

    use super::{Assertion, Credential};

    const TIMEOUT_MS: u32 = 60_000;

    fn len(b: &[u8]) -> u32 {
        u32::try_from(b.len()).unwrap_or(u32::MAX)
    }

    /// What Windows' answer means for the person holding the key.
    fn explain(name: &str) -> &'static str {
        match name {
            "NotAllowedError" => {
                "The security key wasn't used. Try again and touch it when it blinks."
            }
            "InvalidStateError" | "NotFoundError" => {
                "That isn't the security key this key was made with."
            }
            _ => "Windows couldn't use the security key.",
        }
    }

    /// Have the device sign `data`; Windows hashes it (SHA-256) on the way.
    #[allow(unsafe_code)] // webauthn.dll has no safe binding; every pointer outlives the call.
    pub(super) fn sign(cred: &Credential, data: &mut [u8]) -> Result<Assertion, AppError> {
        let application = HSTRING::from(cred.application.as_str());
        let mut id = cred.handle.clone();
        let mut allowed = WEBAUTHN_CREDENTIAL {
            dwVersion: 1,
            cbId: len(&id),
            pbId: id.as_mut_ptr(),
            pwszCredentialType: WEBAUTHN_CREDENTIAL_TYPE_PUBLIC_KEY,
        };
        let client = WEBAUTHN_CLIENT_DATA {
            dwVersion: 1,
            cbClientDataJSON: len(data),
            pbClientDataJSON: data.as_mut_ptr(),
            pwszHashAlgId: WEBAUTHN_HASH_ALGORITHM_SHA_256,
        };
        let options = WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS {
            dwVersion: 1,
            dwTimeoutMilliseconds: TIMEOUT_MS,
            CredentialList: WEBAUTHN_CREDENTIALS {
                cCredentials: 1,
                pCredentials: &raw mut allowed,
            },
            dwAuthenticatorAttachment: WEBAUTHN_AUTHENTICATOR_ATTACHMENT_CROSS_PLATFORM,
            dwUserVerificationRequirement: if cred.pin {
                WEBAUTHN_USER_VERIFICATION_REQUIREMENT_REQUIRED
            } else {
                WEBAUTHN_USER_VERIFICATION_REQUIREMENT_DISCOURAGED
            },
            ..Default::default()
        };
        // SAFETY: all buffers are locals of this function (or `data`) and stay put until the
        // blocking call returns.
        let found = unsafe {
            WebAuthNAuthenticatorGetAssertion(
                GetForegroundWindow(),
                &application,
                &raw const client,
                Some(&raw const options),
            )
        }
        .map_err(|e| {
            // SAFETY: returns a static string for any code.
            let name = unsafe { WebAuthNGetErrorName(e.code()).to_string() }.unwrap_or_default();
            AppError::new(ErrorCode::AuthFailed, explain(&name)).with_detail(format!("{name} {e}"))
        })?;
        // SAFETY: on success Windows hands over a filled assertion, freed below after copying.
        unsafe {
            let WEBAUTHN_ASSERTION {
                cbAuthenticatorData,
                pbAuthenticatorData,
                cbSignature,
                pbSignature,
                ..
            } = *found;
            let copy = |p: *const u8, n: u32| {
                if p.is_null() {
                    Vec::new()
                } else {
                    std::slice::from_raw_parts(p, n as usize).to_vec()
                }
            };
            let answer = Assertion {
                authenticator_data: copy(pbAuthenticatorData, cbAuthenticatorData),
                signature: copy(pbSignature, cbSignature),
            };
            WebAuthNFreeAssertion(found);
            Ok(answer)
        }
    }
}

#[cfg(not(windows))]
mod device {
    use hopsh_core::AppError;

    use super::{Assertion, Credential};

    pub(super) fn sign(cred: &Credential, _data: &mut [u8]) -> Result<Assertion, AppError> {
        // Apple leaves security keys out of its own OpenSSH.
        let own = if cfg!(target_os = "macos") {
            " The agent that comes with macOS can't use security keys: the one of Homebrew's openssh can."
        } else {
            ""
        };
        Err(AppError::invalid(format!(
            "Add this security key to your SSH agent (ssh-add), then choose Agent.{own} ({})",
            cred.application
        )))
    }
}

/// The message for a login that ended early.
impl From<Failed> for AppError {
    fn from(f: Failed) -> Self {
        match f {
            Failed::Key(e) => e,
            Failed::Connection => AppError::new(
                ErrorCode::Disconnected,
                "The server closed the connection during login",
            ),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use russh::keys::signature::{Signer as _, Verifier as _};
    use russh::keys::ssh_key::private::{Ed25519Keypair, SkEd25519};
    use russh::keys::ssh_key::public;
    use sha2::{Digest, Sha256};

    /// What a device would answer: it signs application hash, flags, counter, message hash.
    fn device_answer(pair: &Ed25519Keypair, message: &[u8]) -> Assertion {
        let mut data = Sha256::digest(b"ssh:").to_vec();
        data.push(0x01); // touched
        data.extend_from_slice(&7u32.to_be_bytes());
        let mut signed = data.clone();
        signed.extend_from_slice(&Sha256::digest(message));
        let signature = pair.try_sign(&signed).unwrap();
        Assertion {
            authenticator_data: data,
            signature: signature.as_bytes().to_vec(),
        }
    }

    fn device_key(flags: u8) -> (Ed25519Keypair, PrivateKey) {
        let pair = Ed25519Keypair::from_seed(&[9; 32]);
        let public = public::SkEd25519::new(pair.public, "ssh:");
        let sk = SkEd25519::new(public, flags, vec![1, 2, 3]).unwrap();
        let key = PrivateKey::new(KeypairData::SkEd25519(sk), "yubikey").unwrap();
        (pair, key)
    }

    #[test]
    fn the_signature_field_is_what_servers_verify() {
        let (pair, key) = device_key(0x01);
        let message = b"session id and login request";
        let field = signature_field(ED25519, &device_answer(&pair, message)).unwrap();
        // Skip the outer length; the rest is an SSH signature.
        let sig = russh::keys::ssh_key::Signature::try_from(&field[4..]).unwrap();
        assert_eq!(
            u32::from_be_bytes(field[..4].try_into().unwrap()) as usize,
            field.len() - 4
        );
        key.public_key().key_data().verify(message, &sig).unwrap();
        assert!(key.public_key().key_data().verify(b"other", &sig).is_err());
    }

    #[test]
    fn a_key_file_survives_being_stored() {
        let (_, key) = device_key(0x05);
        let text = key
            .to_openssh(russh::keys::ssh_key::LineEnding::LF)
            .unwrap();
        let stored = crate::keys::import(&text, None).unwrap();
        assert_eq!(stored.algorithm, ED25519);
        let loaded = crate::keys::load(&stored.private_openssh).unwrap();
        let cred = credential(&loaded).unwrap();
        assert_eq!((cred.application.as_str(), cred.pin), ("ssh:", true));
        assert_eq!(cred.handle, [1, 2, 3]);
        assert!(!on_device(&PrivateKey::from(Ed25519Keypair::from_seed(
            &[1; 32]
        ))));
    }

    #[test]
    fn ecdsa_answers_are_rewrapped() {
        // r = 0x0081, s = 0x05
        let der = [0x30, 0x07, 0x02, 0x02, 0x00, 0x81, 0x02, 0x01, 0x05];
        assert_eq!(
            der_to_mpints(&der).unwrap(),
            [0, 0, 0, 2, 0x00, 0x81, 0, 0, 0, 1, 0x05]
        );
        assert!(der_to_mpints(&der[..6]).is_none());
        assert!(der_to_mpints(b"").is_none());
    }
}
