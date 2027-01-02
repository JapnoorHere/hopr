//! Running tunnels: binding, forwarding, live stats and stopping.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use hopsh_core::AppError;
use hopsh_core::model::{Tunnel, TunnelKind};
use hopsh_ssh::forward::{ForwardStats, RemoteForwards, serve_local, serve_socks};
use hopsh_ssh::{ConnectParams, QuietConnection, SessionHooks};
use tokio::net::TcpListener;
use tokio::sync::watch;

use crate::rooms::Ctx;
use crate::sessions;
use crate::state::AppState;

use super::*;

pub(super) struct Running {
    /// Which start this is: a stop and a new start must not be mistaken for the old one.
    run: u64,
    stop: watch::Sender<bool>,
    stats: Arc<ForwardStats>,
    conn: Option<Arc<QuietConnection>>,
    bound_port: Option<u16>,
    remote: Option<(String, u32)>,
    state: TunnelState,
    error: Option<String>,
    last: (u64, u64, Instant),
    rates: (f64, f64),
}

/// Live tunnels by id.
#[derive(Default)]
pub struct TunnelManager {
    running: Mutex<HashMap<String, Running>>,
    ticking: AtomicBool,
    runs: AtomicU64,
}

#[allow(clippy::cast_precision_loss)] // byte counters stay far below 2^53
pub(super) fn status_of(id: &str, r: &Running) -> TunnelStatus {
    TunnelStatus {
        id: id.to_owned(),
        state: r.state,
        error: r.error.clone(),
        bound_port: r.bound_port,
        up: r.stats.up.load(Ordering::Relaxed) as f64,
        down: r.stats.down.load(Ordering::Relaxed) as f64,
        up_rate: r.rates.0,
        down_rate: r.rates.1,
        active: r.stats.active.load(Ordering::Relaxed),
        total: u32::try_from(r.stats.total.load(Ordering::Relaxed)).unwrap_or(u32::MAX),
    }
}

impl TunnelManager {
    /// The tunnels that are on.
    pub(crate) fn running_ids(&self) -> Vec<String> {
        self.running
            .lock()
            .map(|m| {
                m.iter()
                    .filter(|(_, r)| !matches!(r.state, TunnelState::Stopped | TunnelState::Failed))
                    .map(|(id, _)| id.clone())
                    .collect()
            })
            .unwrap_or_default()
    }

    pub(super) fn status(&self, id: &str) -> TunnelStatus {
        self.running
            .lock()
            .ok()
            .and_then(|m| m.get(id).map(|r| status_of(id, r)))
            .unwrap_or_else(|| TunnelStatus::idle(id))
    }

    fn fail(&self, id: &str, run: u64, error: String) {
        self.with(id, run, |r| {
            r.state = TunnelState::Failed;
            r.error = Some(error);
            let _ = r.stop.send(true);
        });
    }

    /// Change the tunnel if this start of it is still the current one.
    fn with<T>(&self, id: &str, run: u64, f: impl FnOnce(&mut Running) -> T) -> Option<T> {
        let mut m = self.running.lock().ok()?;
        m.get_mut(id).filter(|r| r.run == run).map(f)
    }

    /// Update rates.
    #[allow(clippy::cast_precision_loss)]
    fn tick(&self) -> Vec<TunnelStatus> {
        let Ok(mut m) = self.running.lock() else {
            return Vec::new();
        };
        let now = Instant::now();
        let mut out = Vec::new();
        for (id, r) in m.iter_mut() {
            let (up, down) = (
                r.stats.up.load(Ordering::Relaxed),
                r.stats.down.load(Ordering::Relaxed),
            );
            let secs = now.duration_since(r.last.2).as_secs_f64().max(0.001);
            r.rates = (
                up.saturating_sub(r.last.0) as f64 / secs,
                down.saturating_sub(r.last.1) as f64 / secs,
            );
            r.last = (up, down, now);
            out.push(status_of(id, r));
        }
        out
    }
}

/// Emit stats once a second while anything is running or starting.
pub(super) fn ensure_ticker(app: &Ctx) {
    let mgr = app.state::<TunnelManager>();
    if mgr.ticking.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            let mgr = app.state::<TunnelManager>();
            let tunnels = mgr.tick();
            let busy = tunnels
                .iter()
                .any(|t| !matches!(t.state, TunnelState::Stopped | TunnelState::Failed));
            app.tell(&TunnelStatsEvent { tunnels });
            if !busy {
                mgr.ticking.store(false, Ordering::SeqCst);
                break;
            }
        }
    });
}

pub(super) async fn params_for(
    state: &Arc<AppState>,
    host_id: &str,
    remote_forwards: Option<RemoteForwards>,
) -> Result<ConnectParams, AppError> {
    let route = sessions::host_route(state, host_id, None).await?;
    Ok(route.quiet(SessionHooks {
        remote_forwards,
        ..SessionHooks::default()
    }))
}

pub(super) fn bind_error(addr: &str, port: u16, e: &std::io::Error) -> AppError {
    let message = if e.kind() == std::io::ErrorKind::AddrInUse {
        format!("Port {port} on {addr} is already in use; pick another, or 0 for any free port")
    } else if e.kind() == std::io::ErrorKind::PermissionDenied {
        // Only an administrator may, below 1024: always on Linux, on some addresses on a Mac.
        if cfg!(not(windows)) && (1..1024).contains(&port) {
            format!(
                "Ports below 1024 are for the system. Pick another, like {}",
                port + 8000
            )
        } else {
            format!("Not allowed to listen on {addr}:{port}")
        }
    } else {
        format!("Couldn't listen on {addr}:{port}")
    };
    AppError::invalid(message).with_detail(e.to_string())
}

/// How to reach the host. Kept while the tunnel runs, so one that dropped comes back without
/// asking the vault, which may be locked by then.
struct Way {
    params: ConnectParams,
    routes: Option<RemoteForwards>,
}

/// Connect and start forwarding, listening on `port`.
async fn open(app: &Ctx, t: &Tunnel, way: &Way, port: u16, run: u64) -> Result<(), AppError> {
    let mgr = app.state::<TunnelManager>();
    let (stats, stop_rx) = mgr
        .with(&t.id, run, |r| (r.stats.clone(), r.stop.subscribe()))
        .ok_or_else(|| AppError::invalid("The tunnel was stopped"))?;
    // Listen locally first, so a busy port fails before connecting.
    let listener = match t.kind {
        TunnelKind::Local | TunnelKind::Dynamic => Some(
            TcpListener::bind((t.bind_addr.as_str(), port))
                .await
                .map_err(|e| bind_error(&t.bind_addr, port, &e))?,
        ),
        TunnelKind::Remote => None,
    };
    let conn = Arc::new(hopsh_ssh::connect_quiet(&way.params).await?);
    let (bound, remote) = match listener {
        Some(l) => {
            let bound = l.local_addr().map(|a| a.port()).unwrap_or(port);
            if t.kind == TunnelKind::Dynamic {
                tauri::async_runtime::spawn(serve_socks(conn.clone(), l, stats, stop_rx));
            } else {
                tauri::async_runtime::spawn(serve_local(
                    conn.clone(),
                    l,
                    t.dest_host.clone(),
                    t.dest_port,
                    stats,
                    stop_rx,
                ));
            }
            (bound, None)
        }
        None => {
            let bound = conn.tcpip_forward(&t.bind_addr, port).await?;
            if let Some(r) = &way.routes {
                r.insert(bound, t.dest_host.clone(), t.dest_port, stats);
            }
            (
                u16::try_from(bound).unwrap_or(port),
                Some((t.bind_addr.clone(), bound)),
            )
        }
    };
    let kept = mgr.with(&t.id, run, |r| {
        r.conn = Some(conn.clone());
        r.bound_port = Some(bound);
        r.remote = remote;
        r.state = TunnelState::Running;
        r.error = None;
    });
    if kept.is_none() {
        conn.disconnect().await; // stopped while connecting
    }
    Ok(())
}

/// Bring the tunnel back on the same port whenever its connection drops, for as long as it is
/// on: after sleep, a network change or a server restart.
async fn keep_up(app: Ctx, t: Tunnel, way: Way, run: u64) {
    let mgr = app.state::<TunnelManager>();
    loop {
        tokio::time::sleep(Duration::from_secs(1)).await;
        let Some(up) = mgr.with(&t.id, run, |r| r.conn.as_ref().is_some_and(|c| c.is_open()))
        else {
            return;
        };
        if up {
            continue;
        }
        let Some(port) = mgr.with(&t.id, run, |r| {
            let _ = r.stop.send(true);
            r.stop = watch::channel(false).0;
            r.conn = None;
            r.state = TunnelState::Reconnecting;
            r.bound_port.unwrap_or(t.bind_port)
        }) else {
            return;
        };
        let mut attempt = 0;
        loop {
            attempt += 1;
            tokio::time::sleep(hopsh_ssh::reconnect_delay(attempt)).await;
            match open(&app, &t, &way, port, run).await {
                Ok(()) => break,
                Err(e) if e.retryable => {
                    if mgr
                        .with(&t.id, run, |r| r.error = Some(e.message))
                        .is_none()
                    {
                        return;
                    }
                }
                Err(e) => {
                    mgr.fail(&t.id, run, e.message);
                    return;
                }
            }
        }
    }
}

pub(super) fn describe(t: &Tunnel, bound: Option<u16>) -> String {
    let port = bound.unwrap_or(t.bind_port);
    match t.kind {
        TunnelKind::Local => format!(
            "-L {}:{port} → {}:{}",
            t.bind_addr, t.dest_host, t.dest_port
        ),
        TunnelKind::Remote => format!(
            "-R {}:{port} → {}:{}",
            t.bind_addr, t.dest_host, t.dest_port
        ),
        TunnelKind::Dynamic => format!("-D {}:{port} (SOCKS5)", t.bind_addr),
    }
}

/// Start a tunnel (no-op if it runs already). Returns its status once it is listening
/// or has failed.
pub(super) async fn start(app: &Ctx, id: &str) -> Result<TunnelStatus, AppError> {
    let state = app.state::<Arc<AppState>>().clone();
    state.require_unlocked()?;
    let t = state.store.get_tunnel(id).await?;
    let mgr = app.state::<TunnelManager>();
    let run = mgr.runs.fetch_add(1, Ordering::Relaxed);
    {
        let mut m = mgr.running.lock().map_err(|_| poisoned())?;
        if let Some(r) = m.get(id)
            && r.state != TunnelState::Failed
        {
            return Ok(status_of(id, r));
        }
        let (stop, _) = watch::channel(false);
        m.insert(
            id.to_owned(),
            Running {
                run,
                stop,
                stats: Arc::new(ForwardStats::default()),
                conn: None,
                bound_port: None,
                remote: None,
                state: TunnelState::Starting,
                error: None,
                last: (0, 0, Instant::now()),
                rates: (0.0, 0.0),
            },
        );
    }
    ensure_ticker(app);
    let routes = (t.kind == TunnelKind::Remote).then(RemoteForwards::default);
    let opened = match params_for(&state, &t.host_id, routes.clone()).await {
        Ok(params) => {
            let way = Way { params, routes };
            open(app, &t, &way, t.bind_port, run).await.map(|()| way)
        }
        Err(e) => Err(e),
    };
    match opened {
        Ok(way) => {
            tauri::async_runtime::spawn(keep_up(app.clone(), t.clone(), way, run));
        }
        Err(e) => {
            mgr.fail(id, run, e.message.clone());
            return Err(e);
        }
    }
    let host = state
        .store
        .get_host(&t.host_id)
        .await
        .map(|h| h.label)
        .unwrap_or_default();
    state.audit(
        "tunnel.start",
        Some((&t.host_id, &host)),
        describe(&t, mgr.status(id).bound_port),
    );
    Ok(mgr.status(id))
}

/// Stop every running tunnel (the profile closes).
pub(crate) async fn stop_all(app: &Ctx) {
    let ids: Vec<String> = app
        .state::<TunnelManager>()
        .running
        .lock()
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default();
    for id in ids {
        stop(app, &id).await;
    }
}

pub(super) async fn stop(app: &Ctx, id: &str) {
    let mgr = app.state::<TunnelManager>();
    let removed = mgr.running.lock().ok().and_then(|mut m| m.remove(id));
    if let Some(r) = removed {
        let _ = r.stop.send(true);
        if let Some(conn) = r.conn {
            if let Some((addr, port)) = &r.remote {
                conn.cancel_tcpip_forward(addr, *port).await;
            }
            conn.disconnect().await;
        }
    }
    app.tell(&TunnelStatsEvent {
        tunnels: vec![TunnelStatus::idle(id)],
    });
}
