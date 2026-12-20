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
        if self.keep_alive_secs.is_some_and(|s| s > MAX_KEEP_ALIVE) {
            return Err(AppError::invalid(format!(
                "Keep-alive must be at most {MAX_KEEP_ALIVE} seconds"
            )));
        }
        Ok(self)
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
    fn reads_options_saved_by_other_versions() {
        let o: HostOptions = serde_json::from_str(r#"{"theme":"nord","later":1}"#).unwrap();
        assert_eq!(o.theme.as_deref(), Some("nord"));
    }
}
