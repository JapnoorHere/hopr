//! Hosts from `~/.ssh/config`, read each time they are needed: what `ssh web-01` would do,
//! without copying anything into Hopsh. The file is never written.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use hopsh_core::AppError;
use hopsh_core::model::KnownHost;
use hopsh_import::{ConfigImport, FsIncludes, ImportedHost};
use hopsh_ssh::{Credential, Hop};
use secrecy::SecretString;
use serde::Serialize;
use specta::Type;

use crate::library::home_dir;
use crate::state::AppState;

/// The keys ssh tries when the config names none.
const DEFAULT_KEYS: [&str; 5] = [
    "id_ed25519",
    "id_ecdsa",
    "id_rsa",
    "id_ed25519_sk",
    "id_ecdsa_sk",
];
/// Longest chain of `ProxyJump`s followed (a config can point back at itself).
const MAX_HOPS: usize = 8;

/// One host of the config, as the Hosts page lists it.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ConfigHost {
    /// Its name in the file.
    pub alias: String,
    /// Address.
    pub hostname: String,
    /// Port.
    pub port: u16,
    /// Remote user (yours, when the file names none).
    pub username: String,
    /// First key file, for saving it as a host.
    pub identity: Option<String>,
    /// Others on this computer can read a key file it uses.
    pub key_exposed: bool,
    /// `ProxyJump`, as written.
    pub jump: Option<String>,
    /// `ProxyCommand`.
    pub proxy_command: Option<String>,
}

/// How to reach a config host.
pub(crate) struct ConfigRoute {
    pub hops: Vec<Hop>,
    pub proxy_command: Option<String>,
    /// "bastion › web-01".
    pub trail: String,
}

fn ssh_dir() -> Result<PathBuf, AppError> {
    // Tests and portable copies bring their own folder.
    if let Some(dir) = std::env::var_os("HOPSH_SSH_DIR") {
        return Ok(PathBuf::from(dir));
    }
    Ok(home_dir()?.join(".ssh"))
}

fn read_config(dir: &Path) -> Option<ConfigImport> {
    let text = std::fs::read_to_string(dir.join("config")).ok()?;
    let home = home_dir().ok()?;
    Some(hopsh_import::parse_ssh_config(
        &text,
        dir,
        &home,
        &FsIncludes,
    ))
}

fn me() -> String {
    std::env::var(if cfg!(windows) { "USERNAME" } else { "USER" }).unwrap_or_else(|_| "root".into())
}

fn listed(h: ImportedHost) -> ConfigHost {
    ConfigHost {
        key_exposed: h
            .identity_files
            .iter()
            .any(|f| crate::system::others_can_read(Path::new(f))),
        username: h.user.unwrap_or_else(me),
        alias: h.alias,
        hostname: h.hostname,
        port: h.port,
        identity: h.identity_files.into_iter().next(),
        jump: h.proxy_jump.filter(|j| !j.eq_ignore_ascii_case("none")),
        proxy_command: h.proxy_command,
    }
}

/// The hosts in `~/.ssh/config`, as it is now. Empty without one.
#[tauri::command]
#[specta::specta]
pub async fn ssh_config_hosts() -> Result<Vec<ConfigHost>, AppError> {
    tokio::task::spawn_blocking(|| {
        let dir = ssh_dir()?;
        Ok(read_config(&dir)
            .map(|c| c.hosts.into_iter().map(listed).collect())
            .unwrap_or_default())
    })
    .await
    .map_err(|e| AppError::internal("Background task failed", e))?
}

/// `user@host:port`, each part but the host optional. The host may be IPv6 in brackets.
fn parse_jump(text: &str) -> (Option<&str>, &str, Option<u16>) {
    let (user, rest) = match text.rsplit_once('@') {
        Some((u, r)) => (Some(u), r),
        None => (None, text),
    };
    if let Some(inner) = rest.strip_prefix('[')
        && let Some((host, tail)) = inner.split_once(']')
    {
        return (
            user,
            host,
            tail.strip_prefix(':').and_then(|p| p.parse().ok()),
        );
    }
    match rest.rsplit_once(':') {
        Some((host, port)) if !host.contains(':') => (user, host, port.parse().ok()),
        _ => (user, rest, None),
    }
}

/// The hosts on the way to `alias`, outermost first and `alias` last.
fn chain(config: &ConfigImport, alias: &str) -> Result<Vec<ImportedHost>, AppError> {
    let find = |name: &str| config.hosts.iter().find(|h| h.alias == name).cloned();
    let target = find(alias)
        .ok_or_else(|| AppError::invalid(format!("“{alias}” is no longer in your SSH config")))?;
    let mut out = Vec::new();
    // Hosts still to place, target first; each one's own jumps come before it.
    let mut todo = vec![target];
    while let Some(h) = todo.pop() {
        if out.len() + todo.len() >= MAX_HOPS {
            return Err(AppError::invalid(format!(
                "The jump hosts of “{alias}” in your SSH config go in circles"
            )));
        }
        let jumps: Vec<&str> = h
            .proxy_jump
            .as_deref()
            .filter(|j| !j.eq_ignore_ascii_case("none"))
            .map(|j| {
                j.split(',')
                    .map(str::trim)
                    .filter(|j| !j.is_empty())
                    .collect()
            })
            .unwrap_or_default();
        for (i, jump) in jumps.iter().enumerate() {
            let (user, name, port) = parse_jump(jump);
            let mut hop = find(name).unwrap_or_else(|| ImportedHost {
                alias: name.to_owned(),
                hostname: name.to_owned(),
                port: 22,
                user: None,
                identity_files: Vec::new(),
                proxy_jump: None,
                proxy_command: None,
            });
            // Only the first jump is reached by its own route; the rest go through it.
            if i > 0 {
                hop.proxy_jump = None;
                hop.proxy_command = None;
            }
            hop.user = user.map(str::to_owned).or(hop.user);
            hop.port = port.unwrap_or(hop.port);
            todo.push(hop);
        }
        out.push(ImportedHost {
            proxy_jump: None,
            ..h
        });
    }
    out.reverse();
    Ok(out)
}

/// What to log in with: keys that need nothing, the agent, locked keys, then a password.
fn credentials(h: &ImportedHost, dir: &Path) -> Vec<Credential> {
    let files: Vec<PathBuf> = if h.identity_files.is_empty() {
        DEFAULT_KEYS.iter().map(|k| dir.join(k)).collect()
    } else {
        h.identity_files.iter().map(PathBuf::from).collect()
    };
    let (mut open, mut locked) = (Vec::new(), Vec::new());
    for file in files {
        let Ok(text) = std::fs::read_to_string(&file) else {
            continue;
        };
        let text = SecretString::from(text);
        match hopsh_ssh::keys::open_file(&text, None) {
            Ok(Some(key)) => open.push(Credential::Key(key)),
            Ok(None) => locked.push(Credential::LockedKey {
                name: file
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                text,
            }),
            Err(e) => eprintln!("hopsh: skipping {}: {}", file.display(), e.message),
        }
    }
    open.push(Credential::Agent(None));
    open.append(&mut locked);
    open.push(Credential::KeyboardInteractive {
        password: None,
        totp_seed: None,
    });
    open.push(Credential::PromptPassword);
    open
}

/// Servers ssh already trusts, as Hopsh's own list has them.
fn known(dir: &Path) -> Vec<KnownHost> {
    let text = std::fs::read_to_string(dir.join("known_hosts")).unwrap_or_default();
    hopsh_import::parse_known_hosts(&text)
        .entries
        .into_iter()
        .map(|e| KnownHost {
            id: String::new(),
            host_pattern: e.host_pattern,
            port: e.port,
            key_type: e.key_type,
            key_b64: e.key_b64,
            fingerprint: e.fingerprint,
            first_seen_at: String::new(),
            last_seen_at: String::new(),
            source: "openssh".into(),
        })
        .collect()
}

/// Everything needed to connect to `alias`, from the files as they are now.
pub(crate) async fn route(state: &Arc<AppState>, alias: &str) -> Result<ConfigRoute, AppError> {
    let name = alias.to_owned();
    let (chain, trusted, mut creds) = tokio::task::spawn_blocking(move || {
        let dir = ssh_dir()?;
        let config = read_config(&dir)
            .ok_or_else(|| AppError::invalid("Your SSH config is gone (~/.ssh/config)"))?;
        let chain = chain(&config, &name)?;
        let creds: Vec<_> = chain.iter().map(|h| credentials(h, &dir)).collect();
        Ok::<_, AppError>((chain, known(&dir), creds))
    })
    .await
    .map_err(|e| AppError::internal("Background task failed", e))??;

    let trail = chain
        .iter()
        .map(|h| h.alias.as_str())
        .collect::<Vec<_>>()
        .join(" › ");
    let proxy_command = chain.first().and_then(|h| h.proxy_command.clone());
    let mut hops = Vec::with_capacity(chain.len());
    for (h, credentials) in chain.into_iter().zip(creds.drain(..)) {
        let mut known_hosts = state
            .store
            .known_host_candidates(&h.hostname, h.port)
            .await?;
        // A key accepted in Hopsh wins over an older one in the file.
        if known_hosts
            .iter()
            .all(|k| !hopsh_ssh::known::entry_matches(k, &h.hostname, h.port))
        {
            known_hosts.extend(trusted.iter().cloned());
        }
        hops.push(Hop {
            host: h.hostname,
            port: h.port,
            username: h.user.unwrap_or_else(me),
            credentials,
            known_hosts,
            on_save_password: None,
            arrival: hopsh_ssh::Arrival::default(),
        });
    }
    Ok(ConfigRoute {
        hops,
        proxy_command,
        trail,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(text: &str) -> ConfigImport {
        hopsh_import::parse_ssh_config(text, Path::new("/s"), Path::new("/h"), &FsIncludes)
    }

    fn names(text: &str, alias: &str) -> Result<Vec<String>, AppError> {
        chain(&config(text), alias).map(|c| {
            c.into_iter()
                .map(|h| format!("{}@{}:{}", h.user.unwrap_or_default(), h.hostname, h.port))
                .collect()
        })
    }

    const NESTED: &str = "
Host outer
  HostName 1.1.1.1
  User o
Host inner
  HostName 2.2.2.2
  User i
  ProxyJump outer
Host web
  HostName 3.3.3.3
  User w
  ProxyJump inner
Host list
  HostName 4.4.4.4
  ProxyJump outer,dev@5.5.5.5:2222
Host a
  ProxyJump b
Host b
  ProxyJump a
Host direct
  HostName 9.9.9.9
  ProxyJump none
";

    #[test]
    fn jumps_are_followed_through_the_file() {
        assert_eq!(
            names(NESTED, "web").unwrap(),
            ["o@1.1.1.1:22", "i@2.2.2.2:22", "w@3.3.3.3:22"]
        );
        assert_eq!(
            names(NESTED, "list").unwrap(),
            ["o@1.1.1.1:22", "dev@5.5.5.5:2222", "@4.4.4.4:22"]
        );
        assert_eq!(names(NESTED, "direct").unwrap(), ["@9.9.9.9:22"]);
    }

    #[test]
    fn circles_and_missing_names_are_refused() {
        assert!(names(NESTED, "a").unwrap_err().message.contains("circles"));
        assert!(names(NESTED, "gone").unwrap_err().message.contains("gone"));
    }

    #[test]
    fn jump_targets_are_read() {
        assert_eq!(parse_jump("dev@h:22"), (Some("dev"), "h", Some(22)));
        assert_eq!(parse_jump("[::1]:2200"), (None, "::1", Some(2200)));
        assert_eq!(parse_jump("::1"), (None, "::1", None));
        assert_eq!(parse_jump("bastion"), (None, "bastion", None));
    }
}
