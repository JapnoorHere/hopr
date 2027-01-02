//! Session IPC: open (saved host / quick connect / local shell), write, resize, ack,
//! host-key and prompt answers, close, plus state events.
//! Output streams over a per-session binary `Channel` (ADR 0006).

use std::collections::HashMap;
use std::fs::File;
use std::io::BufWriter;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use hopsh_core::cast::CastWriter;
use hopsh_core::session::SessionHandle;
use hopsh_core::{AppError, ErrorCode, SessionId, SessionState};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::ipc::{Channel, InvokeResponseBody, IpcResponse};
use tauri_specta::Event;

pub mod commands;
mod route;

pub(crate) use route::{draft_route, host_route, quiet_params};

/// Registry of live session actors. The lock is never held across an `.await`.
#[derive(Default)]
pub struct SessionManager {
    sessions: Mutex<HashMap<SessionId, SessionHandle>>,
    lives: Mutex<HashMap<SessionId, Arc<Live>>>,
}

/// Where a session's output goes. Swappable, so a tab can move to another window (T18)
/// without reconnecting: while it moves, output is held (bounded by flow control, since
/// held bytes are never acknowledged).
enum Sink {
    Window(Channel<RawBytes>),
    Held(Vec<u8>),
}

/// Who a session is for (history, recordings).
pub(crate) struct Who {
    pub host_id: Option<String>,
    pub label: String,
    /// "ssh" or "local".
    pub kind: &'static str,
}

/// An asciicast recording in progress.
pub(crate) struct Recorder {
    pub name: String,
    pub writer: CastWriter<BufWriter<File>>,
    /// Output bytes written so far (a recording stops at [`crate::recording::MAX_FILE`]).
    pub written: u64,
}

/// Per-session bookkeeping beside the actor: output sink, recording, counters.
pub(crate) struct Live {
    sink: Mutex<Sink>,
    owner: Mutex<String>,
    pub rec: Mutex<Option<Recorder>>,
    bytes_in: AtomicU64,
    bytes_out: AtomicU64,
    /// Current grid size (a recording starts with it).
    pub size: Mutex<(u32, u32)>,
    pub who: Who,
    /// The local shell's process, to see whether something runs in it.
    pid: Option<u32>,
    /// Connection history row, once the session was ready.
    conn_id: Mutex<Option<String>>,
}

impl Live {
    /// Stop recording, if it is. Returns the file name.
    pub fn stop_recording(&self) -> Option<String> {
        let mut rec = self.rec.lock().ok()?.take()?;
        let _ = rec.writer.flush();
        Some(rec.name)
    }
}

impl SessionManager {
    fn get(&self, id: &str) -> Result<SessionHandle, AppError> {
        self.lock()?
            .get(id)
            .cloned()
            .ok_or_else(|| AppError::new(ErrorCode::SessionNotFound, "This session has ended"))
    }

    fn insert(&self, handle: SessionHandle, live: Arc<Live>) -> Result<(), AppError> {
        if let Ok(mut lives) = self.lives.lock() {
            lives.insert(handle.id.clone(), live);
        }
        self.lock()?.insert(handle.id.clone(), handle);
        Ok(())
    }

    /// Close the sessions left in a destroyed window. Tabs already transferred belong to their destination.
    pub(crate) async fn close_window(&self, label: &str) {
        let ids: Vec<_> = self
            .lives
            .lock()
            .map(|lives| {
                lives
                    .iter()
                    .filter(|(_, live)| live.owner.lock().is_ok_and(|owner| *owner == label))
                    .map(|(id, _)| id.clone())
                    .collect()
            })
            .unwrap_or_default();
        for id in ids {
            if let Ok(handle) = self.get(&id) {
                let _ = handle.close().await;
            }
        }
    }

    pub(crate) fn move_owner(&self, id: &str, from: &str, to: &str) {
        if let Ok(live) = self.live(id)
            && let Ok(mut label) = live.owner.lock()
            && *label == from
        {
            *label = to.to_owned();
        }
    }

    /// Close every session (its profile closes), and wait a moment for each to end well.
    pub(crate) async fn close_all(&self) {
        let handles: Vec<SessionHandle> = self
            .lock()
            .map(|m| m.values().cloned().collect())
            .unwrap_or_default();
        for h in handles {
            let _ = h.close().await;
        }
        // Each takes itself off the list once its end is in the history.
        for _ in 0..30 {
            if self.lock().is_ok_and(|m| m.is_empty()) {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        if let Ok(mut m) = self.lock() {
            m.clear();
        }
        if let Ok(mut l) = self.lives.lock() {
            l.clear();
        }
    }

    /// Where the live sessions are ("web-01", "PowerShell"), except those in one window.
    pub(crate) fn labels(&self, except: Option<&str>) -> Vec<String> {
        let Ok(lives) = self.lives.lock() else {
            return Vec::new();
        };
        let mut labels: Vec<String> = lives
            .values()
            .filter(|l| {
                except.is_none() || l.owner.lock().is_ok_and(|o| Some(o.as_str()) != except)
            })
            .map(|l| l.who.label.clone())
            .collect();
        labels.sort_by_key(|l| l.to_lowercase());
        labels
    }

    fn remove(&self, id: &str) {
        if let Ok(mut map) = self.lock() {
            map.remove(id);
        }
        if let Ok(mut lives) = self.lives.lock() {
            lives.remove(id);
        }
    }

    /// Send input to a session (snippets, broadcast), counted like typed input.
    pub(crate) fn write(&self, id: &str, data: Vec<u8>) -> Result<(), AppError> {
        let handle = self.get(id)?;
        if let Ok(live) = self.live(id) {
            live.bytes_out
                .fetch_add(data.len() as u64, Ordering::Relaxed);
        }
        handle.try_write(data)
    }

    pub(crate) fn live(&self, id: &str) -> Result<Arc<Live>, AppError> {
        self.lives
            .lock()
            .ok()
            .and_then(|s| s.get(id).cloned())
            .ok_or_else(|| AppError::new(ErrorCode::SessionNotFound, "This session has ended"))
    }

    fn lock(
        &self,
    ) -> Result<std::sync::MutexGuard<'_, HashMap<SessionId, SessionHandle>>, AppError> {
        self.sessions
            .lock()
            .map_err(|_| AppError::new(ErrorCode::Internal, "Session registry poisoned"))
    }
}

/// Terminal bytes. Sent to JS as a raw `ArrayBuffer`, not a JSON number array.
#[derive(Type)]
pub struct RawBytes(Vec<u8>);

impl IpcResponse for RawBytes {
    fn body(self) -> tauri::Result<InvokeResponseBody> {
        Ok(InvokeResponseBody::Raw(self.0))
    }
}

/// What to connect to. Deliberately not `Debug`: quick connect may carry a password.
#[derive(Deserialize, Type)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ConnectTarget {
    /// A saved host (credentials come from the vault).
    #[serde(rename_all = "camelCase")]
    Host {
        /// Host id.
        host_id: String,
    },
    /// An ad-hoc connection.
    Quick {
        /// Hostname or IP.
        host: String,
        /// Port.
        port: u16,
        /// Remote user.
        username: String,
        /// Password, if typed up front; otherwise the server will be asked how to log in.
        password: Option<String>,
    },
    /// A host of `~/.ssh/config`, as the file is now.
    Config {
        /// Its name there.
        alias: String,
    },
    /// A local shell.
    #[serde(rename_all = "camelCase")]
    Local {
        /// Shell profile id from `shells_list`.
        shell_id: String,
        /// Folder to start in (the home folder if it is gone).
        cwd: Option<String>,
        /// Have the shell report its folder and commands.
        integrate: bool,
        /// Leave a line empty between one command and the next.
        spaced: bool,
        /// The terminal's colours are light.
        light: bool,
    },
}

/// Answer to an authentication prompt. Not `Debug`: carries secrets.
#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PromptReply {
    /// One value per prompt field.
    pub responses: Vec<String>,
    /// Save the typed password to the vault after a successful login.
    pub remember: bool,
}

/// A program still running in a session.
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Running {
    /// Session id.
    pub id: SessionId,
    /// Its name, e.g. "node".
    pub program: String,
}

/// Emitted on every session state transition.
#[derive(Serialize, Deserialize, Clone, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct SessionStateEvent {
    /// Session id.
    pub id: SessionId,
    /// New state.
    pub state: SessionState,
}

fn check_size(cols: u32, rows: u32) -> Result<(), AppError> {
    if !(1..=1000).contains(&cols) || !(1..=1000).contains(&rows) {
        return Err(AppError::invalid("Invalid terminal size"));
    }
    Ok(())
}

fn check_quick(host: &str, port: u16, username: &str) -> Result<(), AppError> {
    let host = host.trim();
    if host.is_empty()
        || host.len() > 253
        || host.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err(AppError::invalid("Enter a valid hostname or IP address"));
    }
    if username.trim().is_empty() || username.len() > 64 || username.chars().any(char::is_control) {
        return Err(AppError::invalid("Enter a valid username"));
    }
    if port == 0 {
        return Err(AppError::invalid("Port must be between 1 and 65535"));
    }
    Ok(())
}
