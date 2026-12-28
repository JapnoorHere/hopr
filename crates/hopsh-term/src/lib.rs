//! Local terminals (HOPSH_PLAN §9.16): shell detection and a PTY-backed session actor that
//! speaks the same `SessionHandle` protocol as SSH sessions, so the UI treats them alike.

#![warn(missing_docs)]

mod integration;
pub mod serial;
pub mod telnet;

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use hopsh_core::session::{COMMAND_CAPACITY, FlowControl, SessionCommand, SessionHandle};
use hopsh_core::{AppError, CloseReason, SessionId, SessionState};
use portable_pty::{CommandBuilder, PtySize, native_pty_system};
use serde::{Deserialize, Serialize};
use specta::Type;
use tokio::sync::{mpsc, watch};
use tracing::{Instrument, info};

/// A launchable local shell.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ShellProfile {
    /// Stable id, e.g. "pwsh", "wsl:Ubuntu".
    pub id: String,
    /// Display name.
    pub name: String,
    /// Executable path or name.
    pub program: String,
    /// Arguments.
    pub args: Vec<String>,
}

fn find_in_path(exe: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .map(|d| d.join(exe))
        .find(|p| p.is_file())
}

fn profile(id: &str, name: &str, program: impl AsRef<Path>, args: &[&str]) -> ShellProfile {
    ShellProfile {
        id: id.into(),
        name: name.into(),
        program: program.as_ref().to_string_lossy().into_owned(),
        args: args.iter().map(|s| (*s).to_owned()).collect(),
    }
}

/// Decode `wsl -l -q` output (UTF-16LE on Windows) into distro names.
pub fn parse_wsl_list(raw: &[u8]) -> Vec<String> {
    let text = if raw.len() >= 2 && raw.iter().skip(1).step_by(2).take(8).all(|&b| b == 0) {
        let units: Vec<u16> = raw
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_le_bytes(*c))
            .collect();
        String::from_utf16_lossy(&units)
    } else {
        String::from_utf8_lossy(raw).into_owned()
    };
    text.lines()
        .map(|l| {
            l.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}' || c == '\0')
                .to_owned()
        })
        .filter(|l| !l.is_empty())
        .collect()
}

/// Shells available on this machine, best first. Found once per run: listing WSL distros starts
/// `wsl.exe`, which is slow, and the list is asked for on every hosts screen and palette open.
pub fn detect_shells() -> Vec<ShellProfile> {
    static SHELLS: std::sync::OnceLock<Vec<ShellProfile>> = std::sync::OnceLock::new();
    SHELLS.get_or_init(find_shells).clone()
}

/// A console program (`wsl.exe`) started without its own window: a GUI app would otherwise
/// flash a console on screen for a moment.
fn hidden(program: &Path) -> std::process::Command {
    #[allow(unused_mut)]
    let mut cmd = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Listed in `/etc/shells` for other reasons.
const NOT_SHELLS: [&str; 7] = [
    "nologin",
    "false",
    "git-shell",
    "tmux",
    "screen",
    "rbash",
    "systemd-home-fallback-shell",
];

fn find_shells() -> Vec<ShellProfile> {
    let mut out = Vec::new();
    if cfg!(windows) {
        if let Some(p) = find_in_path("pwsh.exe") {
            out.push(profile("pwsh", "PowerShell 7", p, &["-NoLogo"]));
        }
        if let Some(p) = find_in_path("powershell.exe") {
            out.push(profile("powershell", "Windows PowerShell", p, &["-NoLogo"]));
        }
        if let Some(p) = find_in_path("cmd.exe") {
            out.push(profile("cmd", "Command Prompt", p, &[]));
        }
        for base in [
            std::env::var_os("ProgramFiles"),
            std::env::var_os("ProgramW6432"),
        ]
        .into_iter()
        .flatten()
        {
            let bash = PathBuf::from(base).join("Git").join("bin").join("bash.exe");
            if bash.is_file() && !out.iter().any(|p| p.id == "git-bash") {
                out.push(profile("git-bash", "Git Bash", bash, &["--login", "-i"]));
            }
        }
        if let Some(wsl) = find_in_path("wsl.exe")
            && let Ok(o) = hidden(&wsl).args(["-l", "-q"]).output()
            && o.status.success()
        {
            for distro in parse_wsl_list(&o.stdout) {
                out.push(profile(
                    &format!("wsl:{distro}"),
                    &format!("WSL: {distro}"),
                    &wsl,
                    &["-d", &distro],
                ));
            }
        }
    } else {
        let mut seen = Vec::new();
        if let Ok(sh) = std::env::var("SHELL") {
            seen.push(sh);
        }
        // Its own shell comes first where nothing says which one is yours.
        if cfg!(target_os = "macos") {
            seen.push("/bin/zsh".to_owned());
        }
        if let Ok(list) = std::fs::read_to_string("/etc/shells") {
            seen.extend(
                list.lines()
                    .map(str::trim)
                    .filter(|l| l.starts_with('/'))
                    .map(str::to_owned),
            );
        }
        // Installed, but not named in that list.
        seen.extend(
            ["zsh", "fish", "nu", "pwsh"]
                .iter()
                .filter_map(|name| find_in_path(name))
                .map(|p| p.to_string_lossy().into_owned()),
        );
        for path in seen {
            let name = Path::new(&path)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            // The same one is often listed twice (/bin and /usr/bin), and some aren't for people.
            if !Path::new(&path).is_file()
                || NOT_SHELLS.contains(&name.as_str())
                || out.iter().any(|p: &ShellProfile| p.id == name)
            {
                continue;
            }
            // As the terminal of each system does it: a Mac sets the PATH in the login files.
            let args: &[&str] = match name.as_str() {
                "pwsh" => &["-NoLogo"],
                "nu" => &[],
                _ if cfg!(target_os = "macos") => &["-l"],
                _ => &[],
            };
            out.push(profile(&name, &name, &path, args));
        }
    }
    out
}

fn pty_size(cols: u32, rows: u32) -> PtySize {
    PtySize {
        cols: cols.clamp(1, 1000) as u16,
        rows: rows.clamp(1, 1000) as u16,
        pixel_width: 0,
        pixel_height: 0,
    }
}

/// Most typed or pasted input held while the shell isn't reading it.
const PENDING_INPUT_CAP: usize = 4 * 1024 * 1024;

fn pty_error(e: impl std::fmt::Display) -> AppError {
    AppError::internal("Couldn't start the local shell", e)
}

/// How a local shell starts.
#[derive(Debug, Clone, Default)]
pub struct LocalStart {
    /// Folder to start in, as a shell reported it; the home folder when missing or gone.
    pub cwd: Option<String>,
    /// Have the shell report its folder and commands (see [`integration`]).
    pub integrate: bool,
    /// Leave a line empty between one command and the next (needs `integrate`).
    pub spaced: bool,
    /// The terminal is light: programs choose their colours by it when they start.
    pub light: bool,
}

/// A folder a shell reported ("C:/x", "/c/x" from Git Bash) as one this system can open.
fn usable_dir(raw: &str) -> Option<PathBuf> {
    let git_bash = cfg!(windows)
        .then(|| {
            let mut c = raw.strip_prefix('/')?.chars();
            let drive = c.next().filter(char::is_ascii_alphabetic)?;
            let rest = c.as_str();
            (rest.is_empty() || rest.starts_with('/')).then(|| format!("{drive}:{rest}/"))
        })
        .flatten();
    let dir = PathBuf::from(git_bash.as_deref().unwrap_or(raw));
    (dir.is_absolute() && dir.is_dir()).then_some(dir)
}

/// Start a local shell in a PTY. Output goes to `output` (bounded). Also returns the
/// shell's process id.
pub fn spawn_local(
    id: SessionId,
    shell: &ShellProfile,
    start: &LocalStart,
    cols: u32,
    rows: u32,
    output: mpsc::Sender<Vec<u8>>,
    flow: Arc<FlowControl>,
) -> Result<(SessionHandle, Option<u32>), AppError> {
    let pair = native_pty_system()
        .openpty(pty_size(cols, rows))
        .map_err(pty_error)?;
    let mut cmd = CommandBuilder::new(&shell.program);
    cmd.args(&shell.args);
    for (key, value) in hopsh_core::env::changes() {
        match value {
            Some(v) => cmd.env(key, v),
            None => cmd.env_remove(key),
        }
    }
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    // Windows' console layer answers no question about the background colour, so it is said here:
    // text and background as numbers of the 16 colours.
    cmd.env("COLORFGBG", if start.light { "0;15" } else { "15;0" });
    cmd.env("TERM_PROGRAM", "Hopsh");
    cmd.env("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION"));
    if start.integrate {
        let extra = integration::for_shell(&shell.id);
        cmd.args(&extra.args);
        for (key, value) in &extra.env {
            cmd.env(key, value);
        }
        if start.spaced {
            cmd.env("HOPSH_GAP", "1");
        }
    }
    if shell.id.starts_with("wsl:") {
        // The folder is inside the distro, so WSL opens it itself.
        let dir = start.cwd.as_deref().filter(|d| d.starts_with('/'));
        cmd.args(["--cd", dir.unwrap_or("~")]);
    }
    let home = || std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" });
    if let Some(dir) = start
        .cwd
        .as_deref()
        .and_then(usable_dir)
        .map(PathBuf::into_os_string)
        .or_else(home)
    {
        cmd.cwd(dir);
    }
    let mut child = pair.slave.spawn_command(cmd).map_err(pty_error)?;
    let pid = child.process_id();
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(pty_error)?;
    let writer = pair.master.take_writer().map_err(pty_error)?;
    let master = pair.master;
    let mut killer = child.clone_killer();

    // PTY reads and the child wait are blocking: dedicated threads feed async channels.
    std::thread::spawn(move || {
        let mut buf = [0u8; 32 * 1024];
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 || output.blocking_send(buf[..n].to_vec()).is_err() {
                break;
            }
        }
    });
    let (exit_tx, mut exit_rx) = mpsc::channel::<()>(1);
    std::thread::spawn(move || {
        let _ = child.wait();
        let _ = exit_tx.blocking_send(());
    });
    // Writes can block on a full PTY (a big paste while the program isn't reading); keep
    // them off the async runtime.
    let (write_tx, mut write_rx) = mpsc::channel::<Vec<u8>>(COMMAND_CAPACITY);
    std::thread::spawn(move || {
        let mut writer = writer;
        while let Some(data) = write_rx.blocking_recv() {
            if writer
                .write_all(&data)
                .and_then(|()| writer.flush())
                .is_err()
            {
                break;
            }
        }
    });

    let (cmd_tx, mut cmd_rx) = mpsc::channel(COMMAND_CAPACITY);
    let (state_tx, state_rx) = watch::channel(SessionState::Ready);
    let span = tracing::info_span!("local", session_id = %id, shell = %shell.id);
    tokio::spawn(
        async move {
            // Input the writer had no room for yet. The loop never waits on the writer, so
            // a resize or Close behind a stuck paste still goes through at once (a resize
            // that waited would be refused when the command queue filled, leaving the
            // program drawing for the wrong screen size). Bounded: past the cap, commands
            // wait in their own queue.
            let mut pending: Vec<u8> = Vec::new();
            let end = loop {
                tokio::select! {
                    biased;
                    permit = write_tx.reserve(), if !pending.is_empty() => match permit {
                        Ok(permit) => permit.send(std::mem::take(&mut pending)),
                        Err(_) => break CloseReason::RemoteExited,
                    },
                    cmd = cmd_rx.recv(), if pending.len() < PENDING_INPUT_CAP => match cmd {
                        Some(SessionCommand::Write(data)) if !pending.is_empty() => {
                            pending.extend_from_slice(&data);
                        }
                        Some(SessionCommand::Write(data)) => match write_tx.try_send(data) {
                            Ok(()) => {}
                            Err(mpsc::error::TrySendError::Full(data)) => pending = data,
                            Err(mpsc::error::TrySendError::Closed(_)) => {
                                break CloseReason::RemoteExited;
                            }
                        },
                        Some(SessionCommand::Resize { cols, rows }) => {
                            let _ = master.resize(pty_size(cols, rows));
                        }
                        Some(SessionCommand::HostKeyDecision(_) | SessionCommand::PromptResponse(_) | SessionCommand::RetryNow) => {}
                        Some(SessionCommand::Close) | None => {
                            let _ = killer.kill();
                            break CloseReason::UserClosed;
                        }
                    },
                    _ = exit_rx.recv() => break CloseReason::RemoteExited,
                }
            };
            info!(?end, "local shell ended");
            state_tx.send_replace(SessionState::Closed { reason: end });
        }
        .instrument(span),
    );
    Ok((SessionHandle::new(id, cmd_tx, state_rx, flow), pid))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_utf16_and_utf8_wsl_lists() {
        let utf16: Vec<u8> = "Ubuntu\r\nDebian\r\n"
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect();
        assert_eq!(parse_wsl_list(&utf16), vec!["Ubuntu", "Debian"]);
        assert_eq!(parse_wsl_list(b"Ubuntu\n\n"), vec!["Ubuntu"]);
    }

    #[test]
    fn only_real_folders_are_used() {
        let here = std::env::temp_dir();
        assert_eq!(usable_dir(&here.to_string_lossy()), Some(here.clone()));
        assert_eq!(usable_dir("relative"), None);
        assert_eq!(usable_dir("/no/such/folder/anywhere"), None);
        #[cfg(windows)]
        assert!(usable_dir("/c/Windows").is_some_and(|d| d.is_absolute()));
    }

    #[test]
    fn detects_at_least_one_shell() {
        assert!(!detect_shells().is_empty());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn local_shell_runs_a_command_and_closes() {
        let shell = if cfg!(windows) {
            profile(
                "cmd",
                "cmd",
                "cmd.exe",
                &["/Q", "/K", "echo hopsh-local-ok"],
            )
        } else {
            profile(
                "sh",
                "sh",
                "/bin/sh",
                &["-c", "echo hopsh-local-ok; sleep 5"],
            )
        };
        let (tx, mut rx) = mpsc::channel(64);
        let (handle, pid) = spawn_local(
            "t".into(),
            &shell,
            &LocalStart::default(),
            80,
            24,
            tx,
            Arc::new(FlowControl::default()),
        )
        .unwrap();
        assert!(pid.is_some());
        let mut got = Vec::new();
        let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(15);
        let mut answered = false;
        while !String::from_utf8_lossy(&got).contains("hopsh-local-ok") {
            let chunk = tokio::time::timeout_at(deadline, rx.recv())
                .await
                .unwrap_or_else(|_| panic!("timed out; got {:?}", String::from_utf8_lossy(&got)))
                .unwrap();
            got.extend_from_slice(&chunk);
            // ConPTY asks for the cursor position at startup and waits for the answer, which
            // xterm.js gives in the app. Play the terminal here.
            if !answered && got.windows(4).any(|w| w == b"\x1b[6n") {
                answered = true;
                handle.try_write(b"\x1b[1;1R".to_vec()).unwrap();
            }
        }
        handle.close().await.unwrap();
        let mut state = handle.state();
        let end = tokio::time::timeout(
            std::time::Duration::from_secs(10),
            state.wait_for(SessionState::is_terminal),
        )
        .await
        .unwrap()
        .unwrap()
        .clone();
        assert!(matches!(end, SessionState::Closed { .. }));
    }
}
