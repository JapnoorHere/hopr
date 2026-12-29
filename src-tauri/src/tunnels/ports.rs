//! Which program listens on a port, and a free one nearby (P8).

use hopsh_core::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use tokio::net::TcpListener;
use tokio::process::Command;

/// Whether a port can be listened on, and what to do when it can't.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PortCheck {
    /// Nothing listens there.
    pub free: bool,
    /// The program that does, when the system says.
    pub owner: Option<String>,
    /// A free port close to it.
    pub suggestion: Option<u16>,
}

/// How far to look for a free port before letting the system choose.
const NEARBY: u16 = 50;

async fn is_free(addr: &str, port: u16) -> bool {
    TcpListener::bind((addr, port)).await.is_ok()
}

async fn nearby(addr: &str, port: u16) -> Option<u16> {
    for p in (1..=NEARBY).filter_map(|n| port.checked_add(n)) {
        if is_free(addr, p).await {
            return Some(p);
        }
    }
    let any = TcpListener::bind((addr, 0)).await.ok()?;
    any.local_addr().ok().map(|a| a.port())
}

/// Look at `addr:port` on this computer.
#[tauri::command]
#[specta::specta]
pub async fn port_check(addr: String, port: u16) -> Result<PortCheck, AppError> {
    if is_free(&addr, port).await {
        return Ok(PortCheck {
            free: true,
            owner: None,
            suggestion: None,
        });
    }
    Ok(PortCheck {
        free: false,
        owner: owner(port).await,
        suggestion: nearby(&addr, port).await,
    })
}

async fn output(program: &str, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(program);
    cmd.args(args).kill_on_drop(true);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = tokio::time::timeout(std::time::Duration::from_secs(4), cmd.output())
        .await
        .ok()?
        .ok()?;
    Some(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The program listening on `port`, from the system's own tools.
#[cfg(windows)]
async fn owner(port: u16) -> Option<String> {
    let pid = listener_pid(&output("netstat", &["-ano", "-p", "TCP"]).await?, port)?;
    let list = output(
        "tasklist",
        &["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"],
    )
    .await?;
    image_name(&list)
}

/// The program listening on `port`, from the system's own tools.
#[cfg(not(windows))]
async fn owner(port: u16) -> Option<String> {
    let out = output(
        "lsof",
        &["-nP", &format!("-iTCP:{port}"), "-sTCP:LISTEN", "-Fc"],
    )
    .await;
    let found = out.as_deref().and_then(|o| {
        o.lines()
            .find_map(|l| l.strip_prefix('c'))
            .map(str::to_owned)
    });
    if found.is_some() || cfg!(target_os = "macos") {
        return found;
    }
    // Many a Linux has no `lsof`, but every one has `ss`.
    let filter = format!("sport = :{port}");
    ss_program(&output("ss", &["-Hltnp", &filter]).await?)
}

/// The program in a line of `ss -p`: `users:(("postgres",pid=812,fd=6))`.
#[cfg(any(not(windows), test))]
fn ss_program(ss: &str) -> Option<String> {
    let (_, rest) = ss.split_once("users:((\"")?;
    rest.split('"').next().map(str::to_owned)
}

/// The process listening on `port` in `netstat -ano`. The state column is translated on a
/// Windows in another language, so a listener is told by its peer, port 0.
#[cfg(any(windows, test))]
fn listener_pid(netstat: &str, port: u16) -> Option<u32> {
    netstat.lines().find_map(|line| {
        let cols: Vec<&str> = line.split_whitespace().collect();
        let (local, peer) = (cols.get(1)?, cols.get(2)?);
        let on = local.rsplit_once(':')?.1.parse::<u16>().ok()?;
        let listening = peer.rsplit_once(':')?.1 == "0";
        (on == port && listening)
            .then(|| cols.last()?.parse().ok())
            .flatten()
    })
}

/// The image name in a one-line `tasklist /FO CSV /NH`.
#[cfg(any(windows, test))]
fn image_name(csv: &str) -> Option<String> {
    let line = csv.lines().find(|l| l.starts_with('"'))?;
    line.trim_start_matches('"')
        .split('"')
        .next()
        .map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;

    const NETSTAT: &str = "\r\nAktive Verbindungen\r\n\r\n  Proto  Lokale Adresse         Remoteadresse          Status           PID\r\n  TCP    0.0.0.0:135            0.0.0.0:0              ABHÖREN         1234\r\n  TCP    127.0.0.1:5432         127.0.0.1:60000        HERGESTELLT     77\r\n  TCP    127.0.0.1:5432         0.0.0.0:0              ABHÖREN         4321\r\n  TCP    127.0.0.1:15432        0.0.0.0:0              ABHÖREN         9\r\n";

    #[test]
    fn finds_the_listener_whatever_the_language() {
        assert_eq!(listener_pid(NETSTAT, 5432), Some(4321));
        assert_eq!(listener_pid(NETSTAT, 543), None);
    }

    #[test]
    fn reads_the_program_name() {
        assert_eq!(
            image_name("\r\n\"postgres.exe\",\"4321\",\"Services\",\"0\",\"9 K\"\r\n").as_deref(),
            Some("postgres.exe")
        );
        assert_eq!(image_name("INFO: No tasks are running"), None);
    }

    #[test]
    fn reads_the_program_of_ss() {
        let line = "LISTEN 0 244 127.0.0.1:5432 0.0.0.0:* users:((\"postgres\",pid=812,fd=6))";
        assert_eq!(ss_program(line).as_deref(), Some("postgres"));
        // Another user's program: ss doesn't say which.
        assert_eq!(ss_program("LISTEN 0 244 0.0.0.0:80 0.0.0.0:*"), None);
    }

    #[tokio::test]
    async fn a_busy_port_comes_with_a_free_one() {
        let Ok(held) = TcpListener::bind(("127.0.0.1", 0)).await else {
            return;
        };
        let port = held.local_addr().map_or(0, |a| a.port());
        let Ok(c) = port_check("127.0.0.1".into(), port).await else {
            return;
        };
        assert!(!c.free);
        assert!(c.suggestion.is_some_and(|p| p != port));
    }
}
