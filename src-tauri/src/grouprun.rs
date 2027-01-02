//! Run on group (§9.13 mode B, R3): one command on many hosts over exec, a few at a
//! time, with stop-on-fail and cancel. Each host's result streams to the UI as an event.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use hopsh_core::model::{Host, Protocol};
use hopsh_core::{AppError, ErrorCode};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri_specta::Event;
use tokio::sync::Semaphore;
use zeroize::Zeroizing;

use crate::rooms::{Ctx, Mine};
use crate::sessions;
use crate::snippets::{fill_builtin, fill_secrets};
use crate::state::AppState;

/// Longest one host may take.
const PER_HOST_TIMEOUT: Duration = Duration::from_secs(300);
/// Output kept per stream in an event.
const MAX_EVENT_OUTPUT: usize = 64 * 1024;

/// Where one host is in a run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum HostRunState {
    /// Waiting for a slot.
    Queued,
    /// Running now.
    Running,
    /// Exited 0.
    Ok,
    /// Non-zero exit, or couldn't run.
    Failed,
    /// Not run (cancelled, or stopped after a failure).
    Skipped,
}

/// One host's progress or result.
#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct GroupRunEvent {
    /// Run id.
    pub run_id: String,
    /// Host id.
    pub host_id: String,
    /// Host label.
    pub label: String,
    /// State.
    pub state: HostRunState,
    /// Exit status, when it ran.
    pub exit_status: Option<u32>,
    /// How long it took.
    pub duration_ms: Option<u32>,
    /// Standard output (last 64 KB).
    pub stdout: String,
    /// Standard error (last 64 KB).
    pub stderr: String,
    /// Why it couldn't run.
    pub error: Option<String>,
}

/// Cancel flags of runs in progress.
#[derive(Default)]
pub struct GroupRuns(Mutex<HashMap<String, Arc<AtomicBool>>>);

impl GroupRuns {
    pub fn none(&self) -> bool {
        self.0.lock().is_ok_and(|m| m.is_empty())
    }

    /// Hosts not started yet are skipped.
    pub fn cancel_all(&self) {
        if let Ok(m) = self.0.lock() {
            for cancel in m.values() {
                cancel.store(true, Ordering::Relaxed);
            }
        }
    }
}

fn tail(s: String) -> String {
    if s.len() <= MAX_EVENT_OUTPUT {
        return s;
    }
    let mut start = s.len() - MAX_EVENT_OUTPUT;
    while !s.is_char_boundary(start) {
        start += 1;
    }
    s[start..].to_owned()
}

fn event(run: &str, host: &Host, state: HostRunState) -> GroupRunEvent {
    GroupRunEvent {
        run_id: run.to_owned(),
        host_id: host.id.clone(),
        label: host.label.clone(),
        state,
        exit_status: None,
        duration_ms: None,
        stdout: String::new(),
        stderr: String::new(),
        error: None,
    }
}

struct Run {
    room: Ctx,
    state: Arc<AppState>,
    slots: Arc<Semaphore>,
    cancel: Arc<AtomicBool>,
    failed: Arc<AtomicBool>,
    run_id: String,
    command: Zeroizing<String>,
    stop_on_fail: bool,
}

/// The command as this host runs it: `{{host}}` and `{{user}}` become its own.
fn command_for(command: &str, h: &Host) -> Zeroizing<String> {
    let text = Zeroizing::new(fill_builtin(command, "host", &h.hostname));
    Zeroizing::new(fill_builtin(&text, "user", &h.username))
}

async fn run_one(ctx: Arc<Run>, h: Host) {
    let Ok(_permit) = ctx.slots.clone().acquire_owned().await else {
        return;
    };
    if ctx.cancel.load(Ordering::Relaxed)
        || (ctx.stop_on_fail && ctx.failed.load(Ordering::Relaxed))
    {
        ctx.room
            .tell(&event(&ctx.run_id, &h, HostRunState::Skipped));
        return;
    }
    let mut ev = event(&ctx.run_id, &h, HostRunState::Running);
    ctx.room.tell(&ev);
    let started = Instant::now();
    let result = if h.protocol == Protocol::Ssh {
        match sessions::quiet_params(&ctx.state, &h.id, hopsh_ssh::SessionHooks::default()).await {
            Ok(params) => {
                let command = command_for(&ctx.command, &h);
                tokio::time::timeout(PER_HOST_TIMEOUT, hopsh_ssh::exec(params, &command, &[]))
                    .await
                    .unwrap_or_else(|_| {
                        Err(AppError::new(
                            ErrorCode::Timeout,
                            "Took longer than 5 minutes",
                        ))
                    })
            }
            Err(e) => Err(e),
        }
    } else {
        Err(AppError::invalid("Not an SSH host"))
    };
    ev.duration_ms = Some(u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX));
    match result {
        Ok(out) => {
            ev.exit_status = out.exit_status;
            ev.stdout = tail(out.stdout);
            ev.stderr = tail(out.stderr);
            ev.state = if out.exit_status == Some(0) {
                HostRunState::Ok
            } else {
                HostRunState::Failed
            };
        }
        Err(e) => {
            ev.state = HostRunState::Failed;
            ev.error = Some(e.message);
        }
    }
    if ev.state == HostRunState::Failed {
        ctx.failed.store(true, Ordering::Relaxed);
    }
    ctx.room.tell(&ev);
}

/// Start running `command` on `host_ids`. Returns the run id at once; results arrive as
/// `GroupRunEvent`s.
#[tauri::command]
#[specta::specta]
pub async fn group_run(
    room: Ctx,
    state: Mine<Arc<AppState>>,
    runs: Mine<GroupRuns>,
    host_ids: Vec<String>,
    command: String,
    parallel: u32,
    stop_on_fail: bool,
) -> Result<String, AppError> {
    state.require_unlocked()?;
    if host_ids.is_empty() || host_ids.len() > 500 {
        return Err(AppError::invalid("Choose between 1 and 500 hosts"));
    }
    if command.trim().is_empty() || command.len() > 16 * 1024 {
        return Err(AppError::invalid("Enter a command (up to 16 KB)"));
    }
    let parallel = parallel.clamp(1, 32);
    let mut hosts = Vec::with_capacity(host_ids.len());
    for id in &host_ids {
        hosts.push(state.store.get_host(id).await?);
    }
    // The audit log keeps the name of a secret, never its value.
    let shown = command.lines().next().unwrap_or_default().to_owned();
    let command = fill_secrets(&state, command).await?;
    let run_id = uuid::Uuid::new_v4().to_string();
    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut m) = runs.0.lock() {
        m.insert(run_id.clone(), cancel.clone());
    }
    state.audit(
        "group.run",
        None,
        format!(
            "Ran on {} hosts ({parallel} at a time): {}",
            hosts.len(),
            shown
        ),
    );
    for h in &hosts {
        room.tell(&event(&run_id, h, HostRunState::Queued));
    }
    let ctx = Arc::new(Run {
        room: room.clone(),
        state: state.inner().clone(),
        slots: Arc::new(Semaphore::new(usize::try_from(parallel).unwrap_or(1))),
        cancel,
        failed: Arc::new(AtomicBool::new(false)),
        run_id: run_id.clone(),
        command,
        stop_on_fail,
    });
    tauri::async_runtime::spawn(async move {
        let tasks: Vec<_> = hosts
            .into_iter()
            .map(|h| tauri::async_runtime::spawn(run_one(ctx.clone(), h)))
            .collect();
        for t in tasks {
            let _ = t.await;
        }
        if let Ok(mut m) = ctx.room.state::<GroupRuns>().0.lock() {
            m.remove(&ctx.run_id);
        }
    });
    Ok(run_id)
}

/// Stop a run: hosts not started yet are skipped (running ones finish).
#[tauri::command]
#[specta::specta]
pub fn group_run_cancel(runs: Mine<GroupRuns>, run_id: String) {
    if let Ok(m) = runs.0.lock()
        && let Some(c) = m.get(&run_id)
    {
        c.store(true, Ordering::Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::{MAX_EVENT_OUTPUT, tail};

    #[test]
    fn tail_keeps_the_end_on_a_char_boundary() {
        assert_eq!(tail("short".into()), "short");
        let long = format!("é{}", "x".repeat(MAX_EVENT_OUTPUT));
        let t = tail(long);
        assert_eq!(t.len(), MAX_EVENT_OUTPUT);
        assert!(t.chars().all(|c| c == 'x'));
    }
}
