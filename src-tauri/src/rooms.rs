//! The open profiles. Each is a room of its own: its database, its vault, its terminals,
//! tunnels, transfers and history. A window belongs to one room for as long as it exists, and
//! a command finds its room by the window it came from, so one profile can't touch another's.
//!
//! Going to another profile only changes which window is seen. What runs in a room stops when
//! the room is closed, and only then.

use std::collections::{BTreeMap, HashMap};
use std::fs::File;
use std::marker::PhantomData;
use std::ops::Deref;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, RwLock};
use std::time::{Duration, Instant};

use hopsh_core::AppError;
use hopsh_store::Store;
use serde::{Deserialize, Serialize};
use specta::Type;
use specta::datatype::DataType;
use specta::function::FunctionArg;
use tauri::ipc::{CommandArg, CommandItem, InvokeError};
use tauri::{AppHandle, Manager, Runtime, WebviewWindow};
use tauri_specta::Event;
use tokio::sync::oneshot;

use crate::glance::Glances;
use crate::grouprun::GroupRuns;
use crate::history::HistoryState;
use crate::platform::TrayHost;
use crate::profiles::{self, Profiles};
use crate::sessions::SessionManager;
use crate::sftp::Files;
use crate::state::{AppState, Keys, VaultLockedEvent};
use crate::sync::SyncLock;
use crate::tunnels::TunnelManager;
use crate::vault::VaultUnlockedEvent;
use crate::{spare, winmgr};

/// A profile nobody sees, with nothing running, closes after this long.
const UNUSED: Duration = Duration::from_secs(10 * 60);
/// Longest wait for a new window's first picture before it is shown anyway.
const FIRST_PICTURE: Duration = Duration::from_secs(6);

/// The list of profiles, or which of them are open, changed.
#[derive(Serialize, Deserialize, Clone, Type, Event)]
pub struct ProfilesChangedEvent;

/// One open profile.
pub struct Room {
    pub id: String,
    app: AppHandle,
    state: Arc<AppState>,
    sessions: SessionManager,
    files: Files,
    tunnels: TunnelManager,
    history: HistoryState,
    runs: GroupRuns,
    glances: Glances,
    sync: SyncLock,
    /// Its recent hosts, for the tray while this profile is the one in front.
    recent: Mutex<Vec<TrayHost>>,
    /// Windows that went out of sight when another profile took their place, the last one last.
    away: Mutex<Vec<String>>,
    /// Its first window was closed, but stays (unseen) for the others.
    pub(crate) shut: AtomicBool,
    unused_since: Mutex<Option<Instant>>,
    /// Keeps other copies of Hopsh out of its folder.
    held: Mutex<Option<File>>,
}

fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// What a room has one of.
pub trait InRoom: Send + Sync + 'static {
    fn of(room: &Room) -> &Self;
}

macro_rules! in_room {
    ($($field:ident: $t:ty),* $(,)?) => {
        $(impl InRoom for $t {
            fn of(room: &Room) -> &Self {
                &room.$field
            }
        })*
    };
}
in_room! {
    state: Arc<AppState>,
    sessions: SessionManager,
    files: Files,
    tunnels: TunnelManager,
    history: HistoryState,
    runs: GroupRuns,
    glances: Glances,
    sync: SyncLock,
}

/// A profile, as a command gets it: the one whose window asked.
#[derive(Clone)]
pub struct Ctx(Arc<Room>);

impl Deref for Ctx {
    type Target = Room;
    fn deref(&self) -> &Room {
        &self.0
    }
}

impl Ctx {
    pub fn handle(&self) -> &AppHandle {
        &self.app
    }

    /// This profile's own `T`.
    pub fn state<T: InRoom>(&self) -> &T {
        T::of(&self.0)
    }

    /// Tell this profile's windows, and no others.
    pub fn tell<E: Event + Serialize + Clone>(&self, event: &E) {
        for label in self.app.state::<Rooms>().windows_of(&self.id) {
            let _ = event.clone().emit_to(&self.app, &label);
        }
    }

    /// What would stop if it closed.
    pub fn running(&self) -> OpenProfile {
        let named = self.state.is_unlocked();
        let show = |names: Vec<String>| if named { names } else { Vec::new() };
        let terminals = self.sessions.labels(None);
        let tunnels = self.tunnels.running_ids();
        OpenProfile {
            id: self.id.clone(),
            terminals: count(terminals.len()),
            tunnels: count(tunnels.len()),
            transfers: count(self.files.active()),
            files: count(self.files.editing()),
            names: show(terminals),
            unlocked: named,
        }
    }

    fn is_idle(&self) -> bool {
        self.running().nothing() && self.runs.none()
    }
}

fn count(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

/// The part of its profile a command works with.
pub struct Mine<T: InRoom>(Ctx, PhantomData<fn() -> T>);

impl<T: InRoom> Mine<T> {
    pub fn inner(&self) -> &T {
        T::of(&self.0)
    }
}

impl<T: InRoom> Deref for Mine<T> {
    type Target = T;
    fn deref(&self) -> &T {
        self.inner()
    }
}

fn from_window<R: Runtime>(command: &CommandItem<'_, R>) -> Result<Ctx, InvokeError> {
    let webview = command.message.webview();
    webview
        .try_state::<Rooms>()
        .and_then(|rooms| rooms.of_window(webview.label()))
        .ok_or_else(|| InvokeError::from("This profile is closed"))
}

impl<'de, R: Runtime> CommandArg<'de, R> for Ctx {
    fn from_command(command: CommandItem<'de, R>) -> Result<Self, InvokeError> {
        from_window(&command)
    }
}

impl<'de, R: Runtime, T: InRoom> CommandArg<'de, R> for Mine<T> {
    fn from_command(command: CommandItem<'de, R>) -> Result<Self, InvokeError> {
        from_window(&command).map(|room| Self(room, PhantomData))
    }
}

// Given by the backend, not by the page: not part of the commands' bindings.
impl FunctionArg for Ctx {
    fn to_datatype(_: &mut specta::Types) -> Option<DataType> {
        None
    }
}
impl<T: InRoom> FunctionArg for Mine<T> {
    fn to_datatype(_: &mut specta::Types) -> Option<DataType> {
        None
    }
}

/// What runs in an open profile.
#[derive(Serialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct OpenProfile {
    /// Profile id.
    pub id: String,
    pub terminals: u32,
    pub tunnels: u32,
    pub transfers: u32,
    /// Files of servers open in an editor here.
    pub files: u32,
    /// Where the terminals are; empty while that profile is locked.
    pub names: Vec<String>,
    pub unlocked: bool,
}

impl OpenProfile {
    pub fn nothing(&self) -> bool {
        self.terminals == 0 && self.tunnels == 0 && self.transfers == 0 && self.files == 0
    }
}

/// Managed state: which profiles are open, and whose each window is.
pub struct Rooms {
    open: RwLock<BTreeMap<String, Arc<Room>>>,
    /// Window label → profile id.
    windows: Mutex<HashMap<String, String>>,
    /// The profile used last: the tray and the hotkey are about it.
    front: Mutex<String>,
    /// The window that asks which profile to open.
    asking: Mutex<Option<String>>,
    /// Waiting for a new window's first picture.
    painting: Mutex<HashMap<String, oneshot::Sender<()>>>,
    /// One change of what is open at a time.
    moving: tokio::sync::Mutex<()>,
    pub keys: Arc<Keys>,
}

impl Rooms {
    pub fn new(front: String, asking: Option<String>) -> Self {
        Self {
            open: RwLock::new(BTreeMap::new()),
            windows: Mutex::new(HashMap::new()),
            front: Mutex::new(front),
            asking: Mutex::new(asking),
            painting: Mutex::new(HashMap::new()),
            moving: tokio::sync::Mutex::new(()),
            keys: Arc::new(Keys::default()),
        }
    }

    pub fn get(&self, id: &str) -> Option<Ctx> {
        let open = self.open.read().unwrap_or_else(PoisonError::into_inner);
        open.get(id).cloned().map(Ctx)
    }

    pub fn all(&self) -> Vec<Ctx> {
        let open = self.open.read().unwrap_or_else(PoisonError::into_inner);
        open.values().cloned().map(Ctx).collect()
    }

    /// The open profiles' databases, by profile.
    pub fn stores(&self) -> Vec<(String, Store)> {
        self.all()
            .iter()
            .map(|r| (r.id.clone(), r.state.store.clone()))
            .collect()
    }

    pub fn id_of_window(&self, label: &str) -> Option<String> {
        locked(&self.windows).get(label).cloned()
    }

    pub fn of_window(&self, label: &str) -> Option<Ctx> {
        self.get(&self.id_of_window(label)?)
    }

    pub fn same(&self, a: &str, b: &str) -> bool {
        let windows = locked(&self.windows);
        windows.get(a).is_some() && windows.get(a) == windows.get(b)
    }

    pub fn windows_of(&self, id: &str) -> Vec<String> {
        locked(&self.windows)
            .iter()
            .filter(|(_, room)| *room == id)
            .map(|(label, _)| label.clone())
            .collect()
    }

    /// From here on this window is that profile's.
    pub fn bind(&self, label: &str, id: &str) {
        locked(&self.windows).insert(label.to_owned(), id.to_owned());
    }

    /// The window is gone. Gives the profile it was of.
    pub fn unbind(&self, label: &str) -> Option<Ctx> {
        let id = locked(&self.windows).remove(label)?;
        self.get(&id)
    }

    pub fn front(&self) -> String {
        locked(&self.front).clone()
    }

    pub fn front_room(&self) -> Option<Ctx> {
        self.get(&self.front())
    }

    /// True when it wasn't already.
    pub fn set_front(&self, id: &str) -> bool {
        let mut front = locked(&self.front);
        let new = *front != id;
        if new {
            id.clone_into(&mut front);
        }
        new
    }

    pub fn asks(&self, label: &str) -> bool {
        locked(&self.asking).as_deref() == Some(label)
    }

    pub fn ask(&self, label: Option<&str>) {
        *locked(&self.asking) = label.map(str::to_owned);
    }

    /// Its first window: `main`, or a second one while another profile has that.
    pub fn home_of(&self, id: &str) -> Option<String> {
        self.windows_of(id)
            .into_iter()
            .find(|label| winmgr::is_home(label))
    }

    /// A label for a profile's first window.
    pub fn new_home(&self) -> String {
        if locked(&self.windows).contains_key("main") {
            winmgr::new_label("main")
        } else {
            "main".to_owned()
        }
    }

    /// A new window has its first picture. True when somebody waits for it to show it.
    pub fn painted(&self, label: &str) -> bool {
        locked(&self.painting)
            .remove(label)
            .is_some_and(|tx| tx.send(()).is_ok())
    }

    /// Windows that are out of sight for good unless something brings them back.
    fn is_away(&self, label: &str) -> bool {
        self.of_window(label).is_some_and(|r| {
            locked(&r.away).iter().any(|l| l == label)
                || (winmgr::is_home(label) && r.shut.load(Ordering::Relaxed))
        })
    }
}

pub fn rooms(app: &AppHandle) -> tauri::State<'_, Rooms> {
    app.state::<Rooms>()
}

/// Write down what is open and in front; the tray is about that profile.
pub fn came_to_front(app: &AppHandle, label: &str) {
    let rooms = rooms(app);
    let Some(room) = rooms.of_window(label) else {
        return;
    };
    if winmgr::is_quick(label) || rooms.asks(label) || !rooms.set_front(&room.id) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = app.state::<Profiles>().used(&room.id) {
            eprintln!("hopsh: the profile used last wasn't noted: {}", e.message);
        }
        crate::platform::show_recent(&app, &locked(&room.recent));
    });
}

/// This profile's recent hosts, for the tray.
pub fn set_recent(room: &Ctx, hosts: Vec<TrayHost>) {
    *locked(&room.recent) = hosts;
    if rooms(&room.app).front() == room.id {
        crate::platform::show_recent(&room.app, &locked(&room.recent));
    }
}

fn io(e: std::io::Error) -> AppError {
    AppError::internal("This profile's folder can't be used", e)
}

/// Open a profile: its data, and its vault too if the master password was typed already.
pub async fn open(app: &AppHandle, id: &str) -> Result<Ctx, AppError> {
    let root = app.state::<Profiles>().root().to_path_buf();
    if let Some(room) = rooms(app).get(id) {
        return Ok(room);
    }
    let held = crate::instance::hold(&profiles::dir(&root, id))
        .ok_or_else(|| AppError::invalid("Another copy of Hopsh has that profile open"))?;
    open_held(app, id, &root, Some(held)).await
}

pub async fn open_held(
    app: &AppHandle,
    id: &str,
    root: &Path,
    held: Option<File>,
) -> Result<Ctx, AppError> {
    let rooms = rooms(app);
    let dir: PathBuf = profiles::dir(root, id);
    std::fs::create_dir_all(&dir).map_err(io)?;
    crate::system::keep_private(&dir).map_err(io)?;
    let db = dir.join("hopsh.db");
    // A backup chosen earlier replaces the database now.
    if hopsh_store::backup::apply_pending_restore(&db)? {
        eprintln!("hopsh: restored the database from a backup");
    }
    let store = Store::open(&db).await?;
    // New password locks that a change of all profiles didn't get to.
    let mut stores = rooms.stores();
    stores.push((id.to_owned(), store.clone()));
    if let Err(e) = crate::master::settle(root, &stores).await {
        eprintln!("hopsh: a new password lock is still waiting: {}", e.message);
    }
    // Cut off while making the first vault: the master password opens nothing.
    if store.vault_header().await?.is_none() {
        let _ = crate::master::drop_if_unused(root).await;
    }
    let _ = store.purge_deleted_hosts().await;
    let _ = store.prune_history().await;
    let history = store
        .setting::<crate::history::HistorySettings>(crate::history::SETTINGS_KEY)
        .await
        .ok()
        .flatten()
        .unwrap_or_default();
    let clear = store
        .setting::<u32>(crate::clipboard::CLEAR_KEY)
        .await?
        .unwrap_or(crate::clipboard::CLEAR_DEFAULT);
    let state = Arc::new(AppState::new(
        store,
        root.to_path_buf(),
        id.to_owned(),
        dir,
        rooms.keys.clone(),
        clear,
    ));
    crate::vault::open_shared(&state).await;
    let room = Ctx(Arc::new(Room {
        id: id.to_owned(),
        app: app.clone(),
        state,
        sessions: SessionManager::default(),
        files: Files::new(id),
        tunnels: TunnelManager::default(),
        history: HistoryState::default(),
        runs: GroupRuns::default(),
        glances: Glances::default(),
        sync: SyncLock::default(),
        recent: Mutex::default(),
        away: Mutex::default(),
        shut: AtomicBool::new(false),
        unused_since: Mutex::new(None),
        held: Mutex::new(held),
    }));
    room.history.set(history);
    if let Some(device) = app.try_state::<crate::device::Device>() {
        room.files
            .apply(&crate::sftp::TransferSettings::saved(&device.get()));
    }
    rooms
        .open
        .write()
        .unwrap_or_else(PoisonError::into_inner)
        .insert(id.to_owned(), room.0.clone());
    let _ = ProfilesChangedEvent.emit(app);
    Ok(room)
}

/// Close a profile: its windows (except `keep`), then all that runs in it, then its data.
async fn close(room: &Ctx, keep: Option<&str>) {
    let app = &room.app;
    let rooms = rooms(app);
    rooms
        .open
        .write()
        .unwrap_or_else(PoisonError::into_inner)
        .remove(&room.id);
    for label in rooms.windows_of(&room.id) {
        if keep == Some(label.as_str()) {
            continue;
        }
        // First not its window any more, so the saved layout keeps what was in it.
        rooms.unbind(&label);
        if let Some(w) = app.get_webview_window(&label) {
            let _ = w.destroy();
        }
    }
    room.runs.cancel_all();
    room.sessions.close_all().await;
    crate::tunnels::runtime::stop_all(room).await;
    crate::sftp::reset(room).await;
    room.glances.close_all().await;
    room.state.lock_profile();
    *room.state.change.lock().await = None;
    if let Ok(mut handoffs) = room.state.handoffs.lock() {
        handoffs.clear();
    }
    room.state.store.close().await;
    // Only now is the folder free for another copy.
    *locked(&room.held) = None;
    let _ = ProfilesChangedEvent.emit(app);
}

/// Unlock what the master password, just typed, opens too.
pub async fn open_with_master(app: &AppHandle) {
    for room in rooms(app).all() {
        if !room.state.is_unlocked() {
            crate::vault::open_shared(&room.state).await;
            if room.state.is_unlocked() {
                room.tell(&VaultUnlockedEvent);
            }
        }
    }
}

/// Read again how long each profile stays unlocked: what opens it has changed.
pub async fn load_lock_times(app: &AppHandle) {
    for room in rooms(app).all() {
        crate::vault::load_lock_times(&room.state).await;
    }
}

fn lock(room: &Ctx, reason: &str, why: &'static str) {
    if room.state.is_unlocked() {
        room.state.audit("vault.lock", None, why);
    }
    room.state.lock_profile();
    // Locks being prepared hold keys too.
    if let Ok(mut c) = room.state.change.try_lock() {
        *c = None;
    }
    room.tell(&VaultLockedEvent {
        reason: reason.to_owned(),
    });
}

/// Lock because somebody asked for it: every open profile. Terminals keep running.
pub fn lock_all(app: &AppHandle, why: &'static str) {
    let rooms = rooms(app);
    rooms.keys.set(None);
    for room in rooms.all() {
        lock(&room, "manual", why);
    }
}

const IDLE: &str = "Locked after inactivity";

/// Lock after the configured time without use, and close profiles nobody uses.
pub fn spawn_watch(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(2));
        loop {
            tick.tick().await;
            let rooms = rooms(&app);
            let over = rooms.keys.expired();
            if over {
                rooms.keys.set(None);
            }
            for room in rooms.all() {
                if over && room.state.joined() || room.state.idle_expired() {
                    lock(&room, "idle", IDLE);
                }
            }
            close_unused(&app).await;
        }
    });
}

fn unused_limit() -> Duration {
    // The tests don't wait ten minutes.
    #[cfg(debug_assertions)]
    if let Some(secs) = std::env::var("HOPSH_UNUSED_SECS")
        .ok()
        .and_then(|s| s.parse().ok())
    {
        return Duration::from_secs(secs);
    }
    UNUSED
}

fn seen(app: &AppHandle, id: &str) -> bool {
    rooms(app).windows_of(id).iter().any(|label| {
        !spare::is(app, label)
            && app
                .get_webview_window(label)
                .is_some_and(|w| w.is_visible().unwrap_or(true))
    })
}

async fn close_unused(app: &AppHandle) {
    let rooms = rooms(app);
    let front = rooms.front();
    for room in rooms.all() {
        let unused = room.id != front && !seen(app, &room.id) && room.is_idle();
        let since = {
            let mut since = locked(&room.unused_since);
            *since = unused.then(|| since.unwrap_or_else(Instant::now));
            *since
        };
        if since.is_some_and(|t| t.elapsed() >= unused_limit()) {
            let Ok(_moving) = rooms.moving.try_lock() else {
                return;
            };
            // Somebody may have come back to it while we looked.
            if rooms.front() != room.id && !seen(app, &room.id) && room.is_idle() {
                close(&room, None).await;
            }
        }
    }
}

/// Where to go when a profile is asked for.
enum Way {
    /// A window of it that is out of sight takes this one's place.
    Back(Vec<WebviewWindow>),
    /// It is in sight already.
    Seen(WebviewWindow),
    New(WebviewWindow),
}

async fn way_to(app: &AppHandle, room: &Ctx) -> Result<Way, AppError> {
    let rooms = rooms(app);
    let window = |label: &String| app.get_webview_window(label);
    let away: Vec<_> = locked(&room.away).iter().filter_map(window).collect();
    if !away.is_empty() {
        return Ok(Way::Back(away));
    }
    let mut labels: Vec<String> = rooms
        .windows_of(&room.id)
        .into_iter()
        .filter(|l| winmgr::is_app(l) && !spare::is(app, l))
        .collect();
    labels.sort_by_key(|l| !winmgr::is_home(l));
    if let Some(w) = labels
        .iter()
        .filter_map(window)
        .find(|w| w.is_visible().unwrap_or(false))
    {
        return Ok(Way::Seen(w));
    }
    if let Some(w) = rooms.home_of(&room.id).as_ref().and_then(window) {
        return Ok(Way::Back(vec![w]));
    }
    let label = rooms.new_home();
    let (tx, rx) = oneshot::channel();
    locked(&rooms.painting).insert(label.clone(), tx);
    let built = winmgr::build_hidden(app, &label, &room.id).await;
    if built.is_ok() {
        let _ = tokio::time::timeout(FIRST_PICTURE, rx).await;
    }
    locked(&rooms.painting).remove(&label);
    built.map(Way::New)
}

/// Go to a profile from `window`: its window takes this one's place, or (`beside`) opens next
/// to it. True when this window itself became the other profile's, and has to load again.
pub async fn go(window: &WebviewWindow, id: &str, beside: bool) -> Result<bool, AppError> {
    let app = window.app_handle();
    let rooms = rooms(app);
    // A second click while one opens changes nothing.
    let Ok(_moving) = rooms.moving.try_lock() else {
        return Ok(false);
    };
    let label = window.label();
    let from = rooms
        .of_window(label)
        .ok_or_else(|| AppError::invalid("This profile is closed"))?;
    let asked = rooms.asks(label);
    if id == from.id {
        if asked {
            rooms.ask(None);
            came_to_front(app, label);
        }
        return Ok(false);
    }
    app.state::<Profiles>().check(id)?;
    let room = open(app, id).await?;
    if !room.state.is_unlocked() {
        crate::vault::open_shared(&room.state).await;
        if room.state.is_unlocked() {
            room.tell(&VaultUnlockedEvent);
        }
    }
    // Asked at the start: nothing was used here yet, so this window becomes the chosen one's.
    if asked && !beside {
        rooms.ask(None);
        if from.is_idle() && rooms.home_of(id).is_none() && winmgr::is_home(label) {
            rooms.bind(label, id);
            app.state::<Profiles>().used(id)?;
            rooms.set_front(id);
            close(&from, None).await;
            return Ok(true);
        }
    }
    let way = way_to(app, &room).await?;
    room.shut.store(false, Ordering::Relaxed);
    let beside = beside || winmgr::is_quick(label);
    match way {
        Way::Seen(w) => winmgr::come_up(&w),
        Way::Back(windows) => {
            locked(&room.away).clear();
            let last = windows.len() - 1;
            for (i, w) in windows.iter().enumerate() {
                if i == last && !beside {
                    swap(&from, window, w);
                } else {
                    winmgr::come_up(w);
                }
            }
        }
        Way::New(w) if beside => {
            winmgr::place_beside(&w, window);
            winmgr::come_up(&w);
        }
        Way::New(w) => swap(&from, window, &w),
    }
    app.state::<Profiles>().used(id)?;
    rooms.set_front(id);
    crate::platform::show_recent(app, &locked(&room.recent));
    Ok(false)
}

/// `to` appears where `here` is, and `here` goes out of sight.
fn swap(from: &Ctx, here: &WebviewWindow, to: &WebviewWindow) {
    winmgr::take_place(to, here);
    let mut away = locked(&from.away);
    away.retain(|l| l != here.label());
    away.push(here.label().to_owned());
    drop(away);
    winmgr::leave(here);
}

/// A window of a profile was brought up in another way (the tray): it isn't away any more.
pub fn is_back(app: &AppHandle, label: &str) {
    if let Some(room) = rooms(app).of_window(label) {
        locked(&room.away).retain(|l| l != label);
        if winmgr::is_home(label) {
            room.shut.store(false, Ordering::Relaxed);
        }
    }
}

/// Close a profile and all that runs in it. From one of its own windows, another open profile
/// comes up, or else the choice of profiles, here (true: this window has to load again).
pub async fn close_from(window: &WebviewWindow, id: &str, sure: bool) -> Result<bool, AppError> {
    let app = window.app_handle();
    let rooms = rooms(app);
    let Some(room) = rooms.get(id) else {
        return Ok(false); // closed already
    };
    // The page asked and was told yes; without that nothing that runs is ever stopped.
    if !sure && !room.is_idle() {
        return Err(AppError::invalid(
            "Something is still running in it. Close the profile first",
        ));
    }
    let own = rooms.id_of_window(window.label()).as_deref() == Some(id);
    if own {
        let mut others: Vec<Ctx> = rooms.all();
        others.retain(|r| r.id != id);
        let list = app.state::<Profiles>();
        others.sort_by_key(|r| std::cmp::Reverse(list.last_used(&r.id)));
        match others.first() {
            Some(next) => {
                go(window, &next.id, false).await?;
                if rooms.front() == id {
                    return Err(AppError::invalid("Another profile is opening. Try again"));
                }
            }
            None => {
                let _moving = rooms.moving.lock().await;
                let here = window.label();
                let label = rooms.home_of(id).unwrap_or_else(|| here.to_owned());
                again(app, &room, &label, id).await?;
                rooms.ask(Some(&label));
                if label == here {
                    return Ok(true);
                }
                if let Some(w) = app.get_webview_window(&label) {
                    let _ = w.eval("location.reload()");
                    winmgr::come_up(&w);
                }
                return Ok(false);
            }
        }
    }
    let _moving = rooms.moving.lock().await;
    close(&room, None).await;
    Ok(false)
}

/// Close a profile and open it again, keeping this window.
async fn again(app: &AppHandle, room: &Ctx, label: &str, id: &str) -> Result<(), AppError> {
    close(room, Some(label)).await;
    open(app, id).await?;
    rooms(app).bind(label, id);
    Ok(())
}

/// Open the profile of this window again (a restored backup goes in). Other profiles go on.
pub async fn reopen(window: &WebviewWindow) -> Result<(), AppError> {
    let app = window.app_handle();
    let rooms = rooms(app);
    let _moving = rooms.moving.lock().await;
    let room = rooms
        .of_window(window.label())
        .ok_or_else(|| AppError::invalid("This profile is closed"))?;
    again(app, &room, window.label(), &room.id).await
}

/// OpenProfile elsewhere than in this window, if closing it ends Hopsh: all of it would stop.
pub fn stops_with(window: &WebviewWindow) -> Vec<OpenProfile> {
    let app = window.app_handle();
    let label = window.label();
    if others_alive(app, label) {
        return Vec::new();
    }
    let rooms = rooms(app);
    let here = rooms.id_of_window(label);
    rooms
        .all()
        .into_iter()
        .map(|r| {
            let mut running = r.running();
            if here.as_deref() == Some(r.id.as_str()) {
                // What is in this window its page knows better.
                let names = r.sessions.labels(Some(label));
                running.terminals = count(names.len());
                running.names = if running.unlocked { names } else { Vec::new() };
            }
            running
        })
        .filter(|r| !r.nothing())
        .collect()
}

/// Whether Hopsh has a window besides this one that isn't out of sight for good.
pub fn others_alive(app: &AppHandle, except: &str) -> bool {
    let rooms = rooms(app);
    app.webview_windows()
        .keys()
        .any(|l| l != except && !spare::is(app, l) && !rooms.is_away(l))
}

/// A window was destroyed: tidy up after it, and after its profile if it was the last one.
pub async fn window_gone(app: &AppHandle, label: &str, hides: bool) {
    let rooms = rooms(app);
    if let Some(room) = rooms.unbind(label) {
        locked(&room.away).retain(|l| l != label);
        room.sessions.close_window(label).await;
        crate::workspaces::forget_window(&room.state, label).await;
        let left: Vec<String> = rooms
            .windows_of(&room.id)
            .into_iter()
            .filter(|l| !spare::is(app, l))
            .collect();
        let shut = room.shut.load(Ordering::Relaxed);
        // Its first window only stayed for the others.
        if left.is_empty() || (shut && left.iter().all(|l| winmgr::is_home(l))) {
            let _moving = rooms.moving.lock().await;
            close(&room, None).await;
        }
    }
    if !hides && !app.webview_windows().is_empty() && !others_alive(app, "") {
        app.exit(0);
    }
}
