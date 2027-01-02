//! SFTP IPC (Phase 4a): one SFTP session per saved host, reused by the file drawer and the
//! transfer queue; file operations; preview; the transfer queue (concurrency 3, resume,
//! 3 retries, pause/cancel, progress at most 10 Hz); and "edit locally".

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::{Arc, Mutex};

use hopsh_core::{AppError, ErrorCode};
use hopsh_sftp::Sftp;
use hopsh_ssh::ConnectParams;
use tokio::sync::Semaphore;

use crate::rooms::Ctx;
use crate::sessions;
use crate::state::AppState;

pub mod browse;
pub mod dragout;
pub mod edit;
pub mod enqueue;
pub mod local;
mod names;
pub mod transfers;

use edit::Edit;
use transfers::Job;
pub use transfers::{CONCURRENCY_KEY, LIMIT_KEY, Transfer, TransferSettings};

/// Transfers running at once (HOPSH_PLAN §4).
const CONCURRENCY: usize = 3;
/// Attempts per transfer before it is marked failed.
const ATTEMPTS: u32 = 3;
/// Largest text shown in the preview.
const PREVIEW_MAX: usize = 256 * 1024;
/// Largest image shown in the preview.
const IMAGE_MAX: usize = 4 * 1024 * 1024;

/// Open SFTP sessions by host id, plus the transfer queue and local edits.
pub struct Files {
    sessions: tokio::sync::Mutex<HashMap<String, Arc<Sftp>>>,
    /// Held per host while its session opens, so a slow server holds up nobody else.
    opening: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    /// Goes up when everything closes: a session that was still opening is then unwanted.
    era: std::sync::atomic::AtomicU64,
    jobs: Mutex<Vec<Job>>,
    queue: Mutex<VecDeque<String>>,
    slots: Arc<Semaphore>,
    edits: Mutex<HashMap<String, Edit>>,
    /// Where the local copies being edited are.
    temp: std::path::PathBuf,
    concurrency: std::sync::atomic::AtomicUsize,
    throttle: Arc<hopsh_sftp::Throttle>,
    /// Hosts nothing shows any more, whose session closes when their last transfer ends.
    close_when_idle: Mutex<HashSet<String>>,
}

impl Files {
    /// For the profile `id`.
    pub fn new(id: &str) -> Self {
        Self {
            sessions: tokio::sync::Mutex::new(HashMap::new()),
            opening: Mutex::new(HashMap::new()),
            era: std::sync::atomic::AtomicU64::new(0),
            jobs: Mutex::new(Vec::new()),
            queue: Mutex::new(VecDeque::new()),
            slots: Arc::new(Semaphore::new(CONCURRENCY)),
            edits: Mutex::new(HashMap::new()),
            temp: edit::temp_root().join(id),
            concurrency: std::sync::atomic::AtomicUsize::new(CONCURRENCY),
            throttle: Arc::new(hopsh_sftp::Throttle::default()),
            close_when_idle: Mutex::new(HashSet::new()),
        }
    }

    /// Transfers running or waiting to.
    pub fn active(&self) -> usize {
        self.jobs
            .lock()
            .map_or(0, |jobs| jobs.iter().filter(|j| j.is_active()).count())
    }

    /// Files of servers open in an editor here.
    pub fn editing(&self) -> usize {
        self.edits.lock().map_or(0, |e| e.len())
    }
}

/// Close everything SFTP holds for a profile: transfers, sessions, local edits.
pub(crate) async fn reset(app: &Ctx) {
    let files = app.state::<Files>();
    files.era.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    transfers::cancel_all(files);
    if let Ok(mut idle) = files.close_when_idle.lock() {
        idle.clear();
    }
    if let Ok(mut edits) = files.edits.lock() {
        for e in edits.values() {
            e.stop.store(true, std::sync::atomic::Ordering::Relaxed);
        }
        edits.clear();
    }
    let _ = std::fs::remove_dir_all(&files.temp);
    let sessions: Vec<Arc<Sftp>> = files
        .sessions
        .lock()
        .await
        .drain()
        .map(|(_, s)| s)
        .collect();
    for s in sessions {
        s.close().await;
    }
}

/// The lock a host's session opens under.
fn opening(files: &Files, host_id: &str) -> Arc<tokio::sync::Mutex<()>> {
    files
        .opening
        .lock()
        .map(|mut m| m.entry(host_id.to_owned()).or_default().clone())
        .unwrap_or_default()
}

/// Drop a host's SFTP session and close its connection.
async fn close_session(app: &Ctx, host_id: &str) {
    let turn = opening(app.state::<Files>(), host_id);
    let _turn = turn.lock().await;
    let s = app.state::<Files>().sessions.lock().await.remove(host_id);
    if let Some(s) = s {
        s.close().await;
    }
}

async fn params_for(state: &Arc<AppState>, host_id: &str) -> Result<ConnectParams, AppError> {
    let route = sessions::host_route(state, host_id, None).await?;
    Ok(route.quiet(hopsh_ssh::SessionHooks::default()))
}

/// The SFTP session for a host, opening (or reopening a dropped) one as needed.
async fn sftp(app: &Ctx, host_id: &str) -> Result<Arc<Sftp>, AppError> {
    let state = app.state::<Arc<AppState>>().clone();
    state.require_unlocked()?;
    let files = app.state::<Files>();
    let era = files.era.load(std::sync::atomic::Ordering::SeqCst);
    let turn = opening(files, host_id);
    let _turn = turn.lock().await;
    let old = {
        let mut map = files.sessions.lock().await;
        match map.get(host_id) {
            Some(s) if s.is_open() => return Ok(s.clone()),
            _ => map.remove(host_id),
        }
    };
    // Its SFTP may have ended with the connection still up.
    if let Some(old) = old {
        old.close().await;
    }
    let params = params_for(&state, host_id).await?;
    let s = Arc::new(hopsh_sftp::connect_throttled(params, files.throttle.clone()).await?);
    let mut map = files.sessions.lock().await;
    if files.era.load(std::sync::atomic::Ordering::SeqCst) != era {
        drop(map);
        s.close().await;
        return Err(AppError::new(
            ErrorCode::Disconnected,
            "Closed while connecting",
        ));
    }
    map.insert(host_id.to_owned(), s.clone());
    Ok(s)
}

async fn label_of(app: &Ctx, host_id: &str) -> String {
    let state = app.state::<Arc<AppState>>().clone();
    state
        .store
        .get_host(host_id)
        .await
        .map(|h| h.label)
        .unwrap_or_else(|_| host_id.to_owned())
}

fn check_path(path: &str) -> Result<(), AppError> {
    if path.is_empty() || path.len() > 4096 || path.contains('\0') {
        return Err(AppError::invalid("Invalid path"));
    }
    Ok(())
}

fn check_name(name: &str) -> Result<(), AppError> {
    let n = name.trim();
    if n.is_empty() || n.contains('/') || n == "." || n == ".." || n.len() > 255 {
        return Err(AppError::invalid("Enter a name without slashes"));
    }
    Ok(())
}
