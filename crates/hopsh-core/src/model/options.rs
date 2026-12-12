//! Choices that belong to one host: how its terminal looks and what happens after login.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::AppError;

/// Longest keep-alive pause, in seconds (one hour).
const MAX_KEEP_ALIVE: u16 = 3600;

/// Everything here is optional: a missing value means "as set for the app".
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", default)]
pub struct HostOptions {
    /// Terminal theme id.
    pub theme: Option<String>,
    /// Typed into the shell after login.
    pub start_command: Option<String>,
    /// Folder to go to after login.
    pub start_folder: Option<String>,
    /// Seconds between keep-alive messages (0 = none).
    pub keep_alive_secs: Option<u16>,
    /// Character encoding of the terminal, by its web name (`gbk`, `windows-1252`).
    pub encoding: Option<String>,
    /// SSH agent to use instead of the system one: a named pipe or socket path.
    pub agent_path: Option<String>,
    /// Ports to knock on before connecting, in order: `7000, 8000/udp, 9000`.
    pub knock: Option<String>,
    /// Hardware address (MAC) to wake the computer by when it doesn't answer.
    pub wake_mac: Option<String>,
}

/// Most ports in one knocking sequence.
const MAX_KNOCKS: usize = 16;

/// How a port is knocked on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KnockKind {
    /// A connection attempt.
    Tcp,
    /// One small datagram.
    Udp,
}

/// One port of a knocking sequence.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Knock {
    /// Port to try.
    pub port: u16,
    /// Over TCP or UDP.
    pub kind: KnockKind,
}

/// Read a knocking sequence, written as knockd does: `7000:udp` or `7000/udp`, TCP if not said.
fn parse_knock(text: &str) -> Result<Vec<Knock>, AppError> {
    let bad = |what: &str| {
        AppError::invalid(format!(
            "Knocking ports: \"{what}\" isn't a port. Write them like 7000, 8000, 9000/udp"
        ))
    };
    let out = text
        .split([',', ' ', ';'])
        .filter(|p| !p.is_empty())
        .map(|p| {
            let (port, kind) = match p.split_once(['/', ':']) {
                None => (p, KnockKind::Tcp),
                Some((n, k)) if k.eq_ignore_ascii_case("tcp") => (n, KnockKind::Tcp),
                Some((n, k)) if k.eq_ignore_ascii_case("udp") => (n, KnockKind::Udp),
                Some(_) => return Err(bad(p)),
            };
            match port.parse() {
                Ok(port) if port > 0 => Ok(Knock { port, kind }),
                _ => Err(bad(p)),
            }
        })
        .collect::<Result<Vec<_>, _>>()?;
    if out.len() > MAX_KNOCKS {
        return Err(AppError::invalid(format!(
            "Knocking ports: at most {MAX_KNOCKS}"
        )));
    }
    Ok(out)
}

/// Read a hardware address however it was copied: `AA:BB:…`, `aa-bb-…`, `aabb.ccdd.eeff`.
fn parse_mac(text: &str) -> Result<[u8; 6], AppError> {
    let bad = || AppError::invalid("The wake address looks like 00:11:22:33:44:55");
    let hex: Vec<char> = text
        .chars()
        .filter(|c| !matches!(c, ':' | '-' | '.' | ' '))
        .collect();
    if hex.len() != 12 {
        return Err(bad());
    }
    let mut out = [0; 6];
    for (byte, pair) in out.iter_mut().zip(hex.as_chunks::<2>().0) {
        let pair: String = pair.iter().collect();
        *byte = u8::from_str_radix(&pair, 16).map_err(|_| bad())?;
    }
    Ok(out)
}

fn clean(v: &mut Option<String>, max: usize, what: &str) -> Result<(), AppError> {
    *v = v
        .take()
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());
    match v {
        Some(s) if s.len() > max || s.chars().any(char::is_control) => Err(AppError::invalid(
            format!("{what} must be one line of up to {max} characters"),
        )),
        _ => Ok(()),
    }
}

impl HostOptions {
    /// Trim, drop empty values, and check lengths.
    pub fn normalized(mut self) -> Result<Self, AppError> {
        clean(&mut self.theme, 64, "The theme")?;
        clean(&mut self.start_command, 1000, "The start command")?;
        clean(&mut self.start_folder, 1000, "The start folder")?;
        clean(&mut self.encoding, 40, "The encoding")?;
        clean(&mut self.agent_path, 400, "The agent path")?;
        clean(&mut self.knock, 200, "The knocking ports")?;
        clean(&mut self.wake_mac, 40, "The wake address")?;
        if let Some(k) = &self.knock {
            parse_knock(k)?;
        }
        if let Some(m) = &self.wake_mac {
            let hex = parse_mac(m)?.map(|b| format!("{b:02X}"));
            self.wake_mac = Some(hex.join(":"));
        }
        if self.keep_alive_secs.is_some_and(|s| s > MAX_KEEP_ALIVE) {
            return Err(AppError::invalid(format!(
                "Keep-alive must be at most {MAX_KEEP_ALIVE} seconds"
            )));
        }
        Ok(self)
    }

    /// The ports to knock on, in order.
    pub fn knocks(&self) -> Vec<Knock> {
        let text = self.knock.as_deref().unwrap_or_default();
        parse_knock(text).unwrap_or_default()
    }

    /// The address that wakes the computer.
    pub fn wake_address(&self) -> Option<[u8; 6]> {
        parse_mac(self.wake_mac.as_deref()?).ok()
    }

    /// Nothing is set.
    pub fn is_default(&self) -> bool {
        *self == Self::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trims_and_drops_empty_values() {
        let o = HostOptions {
            theme: Some("  ".into()),
            start_folder: Some(" /var/www ".into()),
            ..Default::default()
        }
        .normalized()
        .unwrap();
        assert!(o.theme.is_none());
        assert_eq!(o.start_folder.as_deref(), Some("/var/www"));
        assert!(!o.is_default());
    }

    #[test]
    fn rejects_two_lines_and_long_pauses() {
        let two = HostOptions {
            start_command: Some("a\nb".into()),
            ..Default::default()
        };
        assert!(two.normalized().is_err());
        let slow = HostOptions {
            keep_alive_secs: Some(9000),
            ..Default::default()
        };
        assert!(slow.normalized().is_err());
    }

    #[test]
    fn reads_knocking_ports_and_wake_addresses() {
        let o = HostOptions {
            knock: Some("7000, 8000/udp 9000:tcp".into()),
            wake_mac: Some("aa-bb-cc-00-11-22".into()),
            ..Default::default()
        }
        .normalized()
        .unwrap();
        let kinds: Vec<_> = o.knocks().iter().map(|k| (k.port, k.kind)).collect();
        assert_eq!(
            kinds,
            [
                (7000, KnockKind::Tcp),
                (8000, KnockKind::Udp),
                (9000, KnockKind::Tcp)
            ]
        );
        assert_eq!(o.wake_mac.as_deref(), Some("AA:BB:CC:00:11:22"));
        assert_eq!(o.wake_address(), Some([0xaa, 0xbb, 0xcc, 0, 0x11, 0x22]));
        for (knock, mac) in [
            (Some("0"), None),
            (Some("80/icmp"), None),
            (Some("70000"), None),
            (None, Some("aa:bb")),
            (None, Some("zz:bb:cc:00:11:22")),
        ] {
            let o = HostOptions {
                knock: knock.map(Into::into),
                wake_mac: mac.map(Into::into),
                ..Default::default()
            };
            assert!(o.normalized().is_err());
        }
    }

    #[test]
    fn reads_options_saved_by_other_versions() {
        let o: HostOptions = serde_json::from_str(r#"{"theme":"nord","later":1}"#).unwrap();
        assert_eq!(o.theme.as_deref(), Some("nord"));
    }
}
