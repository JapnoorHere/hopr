//! The transfer queue: jobs, progress events, retries, pause/resume/cancel and settings.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use hopsh_core::{AppError, ErrorCode};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{Manager, State};
use tauri_specta::Event;

use super::*;
use crate::rooms::Mine;

/// Upload or download.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Type)]
#[serde(rename_all = "snake_case")]
pub enum Direction {
    /// Local → remote.
    Upload,
    /// Remote → local.
    Download,
}

/// Where a transfer is.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Type)]
#[serde(rename_all = "snake_case")]
pub enum TransferStatus {
    /// Waiting for a slot.
    Queued,
    /// Moving bytes.
    Running,
    /// Stopped by the user; resumes from where it stopped.
    Paused,
    /// Finished.
    Done,
    /// Gave up after retries.
    Failed,
    /// Stopped for good.
    Cancelled,
}

/// One transfer as the UI sees it (also the progress event).
#[derive(Serialize, Deserialize, Clone, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct Transfer {
    /// Id.
    pub id: String,
    /// Direction.
    pub direction: Direction,
    /// File name.
    pub name: String,
    /// Local path.
    pub local: String,
    /// Remote path.
    pub remote: String,
    /// Host id.
    pub host_id: String,
    /// Host label.
    pub host_label: String,
    /// Total bytes.
    #[specta(type = u32)]
    pub size: f64,
    /// Bytes done.
    #[specta(type = u32)]
    pub done: f64,
    /// Bytes per second during this run.
    #[specta(type = u32)]
    pub speed: f64,
    /// Status.
    pub status: TransferStatus,
    /// Why it failed.
    pub error: Option<String>,
}

pub(super) struct Job {
    info: Transfer,
    cancel: Arc<AtomicBool>,
    /// Already counted in a "finished" notification.
    notified: AtomicBool,
    /// Pause (true) rather than cancel (false) when `cancel` is set.
    pausing: Arc<AtomicBool>,
    wrote: Arc<Wrote>,
}

impl Job {
    /// Not over yet: closing its profile would stop it.
    pub(super) fn is_active(&self) -> bool {
        matches!(
            self.info.status,
            TransferStatus::Queued | TransferStatus::Running | TransferStatus::Paused
        )
    }
}

/// What a transfer has put at its target, across attempts. Only its own bytes are continued:
/// anything else there belongs to another file, or to an older version of this one.
#[derive(Default)]
pub(super) struct Wrote {
    bytes: AtomicU64,
    /// The target wasn't there before, so cancelling can remove it.
    created: AtomicBool,
}

impl Wrote {
    fn started(&self) -> bool {
        self.bytes.load(Ordering::Relaxed) > 0
    }
}

/// Finished transfers kept in the list.
const KEEP_FINISHED: usize = 50;

fn finished(s: TransferStatus) -> bool {
    matches!(s, TransferStatus::Done | TransferStatus::Cancelled)
}

pub(super) fn emit(app: &Ctx, t: &Transfer) {
    app.tell(t);
}

pub(super) fn update(app: &Ctx, id: &str, f: impl FnOnce(&mut Transfer)) -> Option<Transfer> {
    let files = app.state::<Files>();
    let mut jobs = files.jobs.lock().ok()?;
    let job = jobs.iter_mut().find(|j| j.info.id == id)?;
    f(&mut job.info);
    Some(job.info.clone())
}

pub(super) fn enqueue(app: &Ctx, info: Transfer) {
    let files = app.state::<Files>();
    let id = info.id.clone();
    emit(app, &info);
    if let Ok(mut jobs) = files.jobs.lock() {
        jobs.push(Job {
            info,
            cancel: Arc::new(AtomicBool::new(false)),
            notified: AtomicBool::new(false),
            pausing: Arc::new(AtomicBool::new(false)),
            wrote: Arc::default(),
        });
        // Only the newest finished ones stay in the list.
        let over = jobs
            .iter()
            .filter(|j| finished(j.info.status))
            .count()
            .saturating_sub(KEEP_FINISHED);
        let mut dropped = 0;
        jobs.retain(|j| {
            let drop = dropped < over && finished(j.info.status);
            dropped += usize::from(drop);
            !drop
        });
    }
    if let Ok(mut q) = files.queue.lock() {
        q.push_back(id);
    }
    pump(app.clone());
}

/// Start queued jobs while slots are free.
pub(super) fn pump(app: Ctx) {
    tauri::async_runtime::spawn(async move {
        loop {
            let slots = app.state::<Files>().slots.clone();
            let Ok(permit) = slots.try_acquire_owned() else {
                return;
            };
            let next = app
                .state::<Files>()
                .queue
                .lock()
                .ok()
                .and_then(|mut q| q.pop_front());
            let Some(id) = next else {
                return;
            };
            let app2 = app.clone();
            tauri::async_runtime::spawn(async move {
                run_job(&app2, &id).await;
                notify_if_idle(&app2);
                drop(permit);
                pump(app2);
            });
        }
    });
}

pub(super) fn retryable(e: &AppError) -> bool {
    matches!(
        e.code,
        ErrorCode::Disconnected | ErrorCode::Timeout | ErrorCode::ConnectFailed
    )
}

/// Cancel and forget every transfer (another profile is being opened).
pub(super) fn cancel_all(files: &Files) {
    if let Ok(mut jobs) = files.jobs.lock() {
        for j in jobs.iter() {
            j.pausing.store(false, Ordering::Relaxed);
            j.cancel.store(true, Ordering::Relaxed);
        }
        jobs.clear();
    }
    if let Ok(mut q) = files.queue.lock() {
        q.clear();
    }
}

/// A host with transfers queued or running keeps its SFTP session.
pub(super) fn host_busy(files: &Files, host_id: &str) -> bool {
    files.jobs.lock().is_ok_and(|jobs| {
        jobs.iter().any(|j| {
            j.info.host_id == host_id
                && matches!(
                    j.info.status,
                    TransferStatus::Queued | TransferStatus::Running
                )
        })
    })
}

/// A close asked for while transfers ran happens once the host's last one ends.
async fn release_if_idle(app: &Ctx, host_id: &str) {
    let asked = {
        let files = app.state::<Files>();
        !host_busy(files, host_id)
            && files
                .close_when_idle
                .lock()
                .is_ok_and(|mut idle| idle.remove(host_id))
    };
    if asked {
        close_session(app, host_id).await;
    }
}

pub(super) async fn run_job(app: &Ctx, id: &str) {
    let (info, cancel, pausing, wrote) = {
        let files = app.state::<Files>();
        let Ok(jobs) = files.jobs.lock() else { return };
        let Some(j) = jobs.iter().find(|j| j.info.id == id) else {
            return;
        };
        if j.info.status != TransferStatus::Queued {
            return;
        }
        (
            j.info.clone(),
            j.cancel.clone(),
            j.pausing.clone(),
            j.wrote.clone(),
        )
    };
    cancel.store(false, Ordering::Relaxed);
    pausing.store(false, Ordering::Relaxed);
    if let Some(t) = update(app, id, |t| {
        t.status = TransferStatus::Running;
        t.error = None;
    }) {
        emit(app, &t);
    }

    let mut attempt = 0;
    let result = loop {
        attempt += 1;
        let r = transfer_once(app, &info, &wrote, &cancel).await;
        match r {
            Err(e) if retryable(&e) && attempt < ATTEMPTS && !cancel.load(Ordering::Relaxed) => {
                // Drop the session so the next attempt reconnects.
                app.state::<Files>()
                    .sessions
                    .lock()
                    .await
                    .remove(&info.host_id);
                tokio::time::sleep(Duration::from_secs(u64::from(attempt))).await;
            }
            other => break other,
        }
    };
    let stopped = cancel.load(Ordering::Relaxed);
    let paused = pausing.load(Ordering::Relaxed);
    let t = update(app, id, |t| {
        t.speed = 0.0;
        match &result {
            Ok(()) => {
                t.status = TransferStatus::Done;
                t.done = t.size;
            }
            Err(_) if stopped => {
                t.status = if paused {
                    TransferStatus::Paused
                } else {
                    TransferStatus::Cancelled
                };
            }
            Err(e) => {
                t.status = TransferStatus::Failed;
                t.error = Some(e.message.clone());
            }
        }
    });
    if let Some(t) = t {
        emit(app, &t);
        if t.status == TransferStatus::Cancelled {
            discard(app, &t, &wrote).await;
        }
    }
    release_if_idle(app, &info.host_id).await;
}

/// Clear away what a cancelled transfer left. A file it was replacing can't be brought back, so
/// that is said instead.
async fn discard(app: &Ctx, t: &Transfer, wrote: &Wrote) {
    if !wrote.started() {
        return;
    }
    match t.direction {
        Direction::Download => {
            let _ = std::fs::remove_file(hopsh_sftp::part_path(Path::new(&t.local)));
        }
        Direction::Upload if wrote.created.load(Ordering::Relaxed) => {
            let removed = match sftp(app, &t.host_id).await {
                Ok(s) => s.remove(&t.remote).await.is_ok(),
                Err(_) => false,
            };
            if !removed {
                return;
            }
        }
        Direction::Upload => {
            let t = update(app, &t.id, |t| {
                t.error = Some(
                    "Stopped while replacing the file, so the one on the server is incomplete"
                        .to_owned(),
                );
            });
            if let Some(t) = t {
                emit(app, &t);
            }
            return;
        }
    }
    wrote.bytes.store(0, Ordering::Relaxed);
}

pub(super) async fn transfer_once(
    app: &Ctx,
    info: &Transfer,
    wrote: &Wrote,
    cancel: &AtomicBool,
) -> Result<(), AppError> {
    let s = sftp(app, &info.host_id).await?;
    let resume = wrote.started();
    if !resume && info.direction == Direction::Upload {
        wrote
            .created
            .store(!s.exists(&info.remote).await, Ordering::Relaxed);
    }
    let started = Instant::now();
    let last_emit = Mutex::new(None::<Instant>);
    let base = AtomicU64::new(u64::MAX);
    let progress = |done: u64, size: u64| {
        wrote.bytes.store(done, Ordering::Relaxed);
        let start =
            match base.compare_exchange(u64::MAX, done, Ordering::Relaxed, Ordering::Relaxed) {
                Ok(_) => done,
                Err(b) => b,
            };
        let now = Instant::now();
        let due = last_emit.lock().is_ok_and(|mut l| {
            let due = l.is_none_or(|t| now.duration_since(t) >= Duration::from_millis(100));
            if due {
                *l = Some(now);
            }
            due
        });
        if due {
            let secs = started.elapsed().as_secs_f64().max(0.001);
            #[allow(clippy::cast_precision_loss)]
            let t = update(app, &info.id, |t| {
                t.done = done as f64;
                t.size = size as f64;
                t.speed = done.saturating_sub(start) as f64 / secs;
            });
            if let Some(t) = t {
                emit(app, &t);
            }
        }
    };
    let local = PathBuf::from(&info.local);
    match info.direction {
        Direction::Upload => {
            s.upload(&local, &info.remote, resume, cancel, progress)
                .await
        }
        Direction::Download => {
            s.download(&info.remote, &local, resume, cancel, progress)
                .await
        }
    }
    .map(|_| ())
}

pub(super) fn new_transfer(
    direction: Direction,
    host_id: &str,
    label: &str,
    local: &Path,
    remote: &str,
    size: u64,
) -> Transfer {
    #[allow(clippy::cast_precision_loss)]
    Transfer {
        id: uuid::Uuid::new_v4().to_string(),
        direction,
        name: hopsh_sftp::file_name(remote).to_owned(),
        local: local.to_string_lossy().into_owned(),
        remote: remote.to_owned(),
        host_id: host_id.to_owned(),
        host_label: label.to_owned(),
        size: size as f64,
        done: 0.0,
        speed: 0.0,
        status: TransferStatus::Queued,
        error: None,
    }
}

/// Transfer settings (S5).
#[derive(Serialize, Deserialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferSettings {
    /// Transfers at once (1–8).
    pub concurrency: u32,
    /// Total speed limit in KiB/s (0 = none).
    pub limit_kbps: u32,
    /// Where downloads land; none = the Downloads folder.
    pub download_dir: Option<String>,
    /// Program that opens remote files for editing; none = the file type's own app.
    pub editor: Option<String>,
}

/// Settings key: transfers at once.
pub const CONCURRENCY_KEY: &str = "transfers.concurrency";
/// Settings key: speed limit in KiB/s.
pub const LIMIT_KEY: &str = "transfers.limit_kbps";

impl TransferSettings {
    /// As this computer has them.
    pub fn saved(d: &crate::device::DeviceSettings) -> Self {
        Self {
            concurrency: d.transfer_concurrency.unwrap_or(3),
            limit_kbps: d.transfer_limit_kbps.unwrap_or(0),
            download_dir: d.download_dir.clone(),
            editor: d.editor.clone(),
        }
    }
}

impl Files {
    /// Apply settings: resize the slot pool and set the shared speed limit.
    pub fn apply(&self, s: &TransferSettings) {
        let want = s.concurrency.clamp(1, 8) as usize;
        let have = self.concurrency.swap(want, Ordering::Relaxed);
        if want > have {
            self.slots.add_permits(want - have);
        } else if have > want {
            // Retire permits as running transfers hand them back.
            let slots = self.slots.clone();
            let n = u32::try_from(have - want).unwrap_or(0);
            tauri::async_runtime::spawn(async move {
                if let Ok(p) = slots.acquire_many_owned(n).await {
                    p.forget();
                }
            });
        }
        self.throttle.set(u64::from(s.limit_kbps) * 1024);
    }

    fn settings(&self, d: crate::device::DeviceSettings) -> TransferSettings {
        TransferSettings {
            download_dir: d.download_dir,
            editor: d.editor,
            concurrency: u32::try_from(self.concurrency.load(Ordering::Relaxed)).unwrap_or(3),
            limit_kbps: u32::try_from(self.throttle.get() / 1024).unwrap_or(0),
        }
    }
}

/// Current transfer settings.
#[tauri::command]
#[specta::specta]
pub fn transfers_settings(
    files: Mine<Files>,
    device: State<'_, crate::device::Device>,
) -> TransferSettings {
    files.settings(device.get())
}

/// Change transfer settings (applies to running transfers too).
#[tauri::command]
#[specta::specta]
pub async fn transfers_set_settings(app: Ctx, settings: TransferSettings) -> Result<(), AppError> {
    if !(1..=8).contains(&settings.concurrency) || settings.limit_kbps > 10_000_000 {
        return Err(AppError::invalid(
            "Choose 1–8 transfers and a sensible limit",
        ));
    }
    if let Some(dir) = &settings.download_dir
        && !std::path::Path::new(dir).is_dir()
    {
        return Err(AppError::invalid("That folder doesn't exist"));
    }
    if let Some(editor) = &settings.editor
        && !std::path::Path::new(editor).exists()
    {
        return Err(AppError::invalid("That program doesn't exist"));
    }
    app.handle().state::<crate::device::Device>().update(|d| {
        d.download_dir.clone_from(&settings.download_dir);
        d.editor.clone_from(&settings.editor);
        d.transfer_concurrency = Some(settings.concurrency);
        d.transfer_limit_kbps = Some(settings.limit_kbps);
    })?;
    // They are this computer's: every open profile has the same.
    for room in crate::rooms::rooms(app.handle()).all() {
        room.state::<Files>().apply(&settings);
    }
    Ok(())
}

/// When the queue has finished and the app isn't in front, say so (S4).
pub(super) fn notify_if_idle(app: &Ctx) {
    use tauri_plugin_notification::NotificationExt;
    let (active, done, failed) = {
        let files = app.state::<Files>();
        let Ok(jobs) = files.jobs.lock() else { return };
        let active = jobs.iter().any(|j| {
            matches!(
                j.info.status,
                TransferStatus::Queued | TransferStatus::Running
            )
        });
        let unseen = |s: TransferStatus| {
            jobs.iter()
                .filter(|j| j.info.status == s && !j.notified.load(Ordering::Relaxed))
                .count()
        };
        (
            active,
            unseen(TransferStatus::Done),
            unseen(TransferStatus::Failed),
        )
    };
    if active || done + failed == 0 {
        return;
    }
    if let Ok(jobs) = app.state::<Files>().jobs.lock() {
        for j in jobs.iter() {
            j.notified.store(true, Ordering::Relaxed);
        }
    }
    // Another profile's window in front shows nothing of this one.
    let rooms = app.handle().state::<crate::rooms::Rooms>();
    let focused = rooms.windows_of(&app.id).iter().any(|l| {
        let window = app.handle().get_webview_window(l);
        window.is_some_and(|w| w.is_focused().unwrap_or(false))
    });
    if focused {
        return;
    }
    let body = match (done, failed) {
        (d, 0) => format!("{d} transfer{} finished", if d == 1 { "" } else { "s" }),
        (0, f) => format!("{f} transfer{} failed", if f == 1 { "" } else { "s" }),
        (d, f) => format!("{d} finished, {f} failed"),
    };
    let _ = app
        .handle()
        .notification()
        .builder()
        .title("Hopsh")
        .body(body)
        .show();
}

/// Every transfer in this run (oldest first).
#[tauri::command]
#[specta::specta]
pub fn transfers_list(files: Mine<Files>) -> Vec<Transfer> {
    files
        .jobs
        .lock()
        .map(|j| j.iter().map(|j| j.info.clone()).collect())
        .unwrap_or_default()
}

pub(super) fn signal(app: &Ctx, id: &str, pause: bool) -> Result<(), AppError> {
    let files = app.state::<Files>();
    let (waiting, wrote) = {
        let jobs = files
            .jobs
            .lock()
            .map_err(|_| AppError::new(ErrorCode::Internal, "Queue poisoned"))?;
        let j = jobs
            .iter()
            .find(|j| j.info.id == id)
            .ok_or_else(|| AppError::invalid("No such transfer"))?;
        j.pausing.store(pause, Ordering::Relaxed);
        j.cancel.store(true, Ordering::Relaxed);
        let waiting = matches!(
            j.info.status,
            TransferStatus::Queued | TransferStatus::Paused
        );
        (waiting, j.wrote.clone())
    };
    if waiting {
        // Not running: take it out of the queue right away.
        if let Ok(mut q) = files.queue.lock() {
            q.retain(|x| x != id);
        }
        let t = update(app, id, |t| {
            t.status = if pause {
                TransferStatus::Paused
            } else {
                TransferStatus::Cancelled
            };
        });
        if let Some(t) = t {
            emit(app, &t);
            if !pause {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    discard(&app, &t, &wrote).await;
                    release_if_idle(&app, &t.host_id).await;
                });
            }
        }
    }
    Ok(())
}

/// Stop a transfer for good.
#[tauri::command]
#[specta::specta]
pub fn transfer_cancel(app: Ctx, id: String) -> Result<(), AppError> {
    signal(&app, &id, false)
}

/// Pause a transfer (it resumes from the same byte).
#[tauri::command]
#[specta::specta]
pub fn transfer_pause(app: Ctx, id: String) -> Result<(), AppError> {
    signal(&app, &id, true)
}

/// Resume a paused transfer, or retry a failed or cancelled one (from where it stopped).
#[tauri::command]
#[specta::specta]
pub fn transfer_resume(app: Ctx, id: String) -> Result<(), AppError> {
    let t = update(&app, &id, |t| {
        if matches!(
            t.status,
            TransferStatus::Paused | TransferStatus::Failed | TransferStatus::Cancelled
        ) {
            t.status = TransferStatus::Queued;
            t.error = None;
        }
    })
    .ok_or_else(|| AppError::invalid("No such transfer"))?;
    if t.status == TransferStatus::Queued {
        emit(&app, &t);
        if let Ok(mut q) = app.state::<Files>().queue.lock() {
            q.push_back(id);
        }
        pump(app);
    }
    Ok(())
}

/// Forget finished, failed and cancelled transfers.
#[tauri::command]
#[specta::specta]
pub fn transfers_clear(files: Mine<Files>) {
    if let Ok(mut jobs) = files.jobs.lock() {
        jobs.retain(|j| {
            matches!(
                j.info.status,
                TransferStatus::Queued | TransferStatus::Running | TransferStatus::Paused
            )
        });
    }
}
