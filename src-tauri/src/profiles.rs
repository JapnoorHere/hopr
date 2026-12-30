//! Profiles: fully separate data folders, each with its own database and vault password.
//!
//! `profiles.json` in the data root lists them. The original data (the root folder itself)
//! is the profile `default`, so nothing moves; new profiles live in `profiles/<id>/`.
//! Folder names come from random ids, never from the name people type.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use hopsh_core::{AppError, ErrorCode};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;

pub const REGISTRY: &str = "profiles.json";
/// The profile whose data is the data root (everything from before profiles existed).
pub const DEFAULT_ID: &str = "default";
const NAME_MAX: usize = 40;

#[derive(Serialize, Deserialize, Clone, Type, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    /// What the person called it. Empty for the original data until they name it.
    pub name: String,
    /// The avatar's colour in an older Hopsh, which drops profiles without one. Not used any more:
    /// every avatar has the theme's colour.
    #[serde(default = "old_color")]
    #[specta(skip)]
    pub color: String,
    /// Unix seconds.
    #[specta(type = u32)]
    pub created_at: u64,
    /// When it was last open, in Unix seconds.
    #[serde(default)]
    #[specta(type = Option<u32>)]
    pub last_used: Option<u64>,
    /// Hosts saved in it, counted while it was open.
    #[serde(default)]
    pub hosts: Option<u32>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Registry {
    pub profiles: Vec<Profile>,
    pub last: String,
    /// Show the profile picker every time Hopsh opens.
    #[serde(default = "yes")]
    pub ask_at_start: bool,
    /// Open this one at every start, whichever was used last.
    #[serde(default)]
    pub always: Option<String>,
    /// Set by a switch: the restart that follows opens the chosen profile without asking again.
    #[serde(default)]
    pub skip_ask_once: bool,
}

fn yes() -> bool {
    true
}

/// What the UI sees.
#[derive(Serialize, Clone, Type, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProfilesView {
    pub profiles: Vec<Profile>,
    /// The open profile.
    pub current: String,
    pub ask_at_start: bool,
    /// The profile that opens at every start, if one was chosen.
    pub always: Option<String>,
    /// Show the picker now (this launch).
    pub ask_now: bool,
}

/// Managed state: where the data root is, which profile is open, and the registry.
pub struct Profiles {
    root: PathBuf,
    current: Mutex<String>,
    ask_now: AtomicBool,
    registry: Mutex<Registry>,
    /// Keeps other copies of Hopsh out of the open profile's folder.
    held: Mutex<Option<std::fs::File>>,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn io(e: std::io::Error) -> AppError {
    AppError::new(ErrorCode::Storage, format!("Profiles: {e}"))
}

fn old_color() -> String {
    "#7aa2f7".to_owned()
}

fn original(created_at: u64) -> Profile {
    Profile {
        id: DEFAULT_ID.to_owned(),
        name: String::new(),
        color: old_color(),
        created_at,
        last_used: None,
        hosts: None,
    }
}

/// A profile id is `default` or a v4 UUID: safe to use as a folder name.
pub(crate) fn valid_id(id: &str) -> bool {
    id == DEFAULT_ID || uuid::Uuid::parse_str(id).is_ok_and(|u| u.hyphenated().to_string() == id)
}

fn valid_color(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|ch| ch.is_ascii_hexdigit())
}

impl Registry {
    fn fresh() -> Self {
        Self {
            profiles: vec![original(now())],
            last: DEFAULT_ID.to_owned(),
            ask_at_start: true,
            always: None,
            skip_ask_once: false,
        }
    }

    /// Drop anything malformed and make sure the original data is always listed.
    fn repaired(mut self) -> Self {
        self.profiles.retain(|p| valid_id(&p.id));
        for p in self.profiles.iter_mut().filter(|p| !valid_color(&p.color)) {
            p.color = old_color();
        }
        let mut seen = std::collections::HashSet::new();
        self.profiles.retain(|p| seen.insert(p.id.clone()));
        if !self.profiles.iter().any(|p| p.id == DEFAULT_ID) {
            self.profiles.insert(0, original(now()));
        }
        if !self.profiles.iter().any(|p| p.id == self.last) {
            self.last = DEFAULT_ID.to_owned();
        }
        if !self
            .profiles
            .iter()
            .any(|p| Some(&p.id) == self.always.as_ref())
        {
            self.always = None;
        }
        self
    }

    /// Note that a profile is open now.
    fn used(&mut self, id: &str) {
        if let Some(p) = self.profiles.iter_mut().find(|p| p.id == id) {
            p.last_used = Some(now());
        }
    }

    pub fn get(&self, id: &str) -> Option<&Profile> {
        self.profiles.iter().find(|p| p.id == id)
    }

    /// A trimmed, unique (ignoring case) name of 1–40 characters.
    pub fn check_name(&self, name: &str, except: Option<&str>) -> Result<String, AppError> {
        let name = name.trim();
        if name.is_empty() {
            return Err(AppError::invalid("Give the profile a name"));
        }
        if name.chars().count() > NAME_MAX {
            return Err(AppError::invalid("Keep the name to 40 characters or fewer"));
        }
        let taken = self
            .profiles
            .iter()
            .any(|p| Some(p.id.as_str()) != except && p.name.to_lowercase() == name.to_lowercase());
        if taken {
            return Err(AppError::invalid("Another profile already has that name"));
        }
        Ok(name.to_owned())
    }

    pub fn create(&mut self, name: &str) -> Result<Profile, AppError> {
        let name = self.check_name(name, None)?;
        let p = Profile {
            id: uuid::Uuid::new_v4().hyphenated().to_string(),
            name,
            color: old_color(),
            created_at: now(),
            last_used: None,
            hosts: None,
        };
        self.profiles.push(p.clone());
        Ok(p)
    }

    pub fn rename(&mut self, id: &str, name: &str) -> Result<Profile, AppError> {
        let name = self.check_name(name, Some(id))?;
        let p = self
            .profiles
            .iter_mut()
            .find(|p| p.id == id)
            .ok_or_else(|| AppError::invalid("That profile no longer exists"))?;
        p.name = name;
        Ok(p.clone())
    }

    /// Remove a profile from the list. The open one and the only one can't go.
    pub fn remove(&mut self, id: &str, current: &str) -> Result<(), AppError> {
        if id == current {
            return Err(AppError::invalid(
                "Switch to another profile before deleting this one",
            ));
        }
        if self.profiles.len() <= 1 {
            return Err(AppError::invalid("Hopsh needs at least one profile"));
        }
        let before = self.profiles.len();
        self.profiles.retain(|p| p.id != id);
        if self.profiles.len() == before {
            return Err(AppError::invalid("That profile no longer exists"));
        }
        if self.always.as_deref() == Some(id) {
            self.always = None;
            self.ask_at_start = true;
        }
        if self.last == id {
            self.last = current.to_owned();
        }
        Ok(())
    }
}

/// Read the registry. Missing or unreadable: just the original data, so nothing is lost.
pub fn load(root: &Path) -> Registry {
    read(root).unwrap_or_else(Registry::fresh)
}

fn read(root: &Path) -> Option<Registry> {
    let bytes = std::fs::read(root.join(REGISTRY)).ok()?;
    serde_json::from_slice::<Registry>(&bytes)
        .ok()
        .map(Registry::repaired)
}

/// Write the registry atomically (temp file, then rename).
pub fn save(root: &Path, reg: &Registry) -> Result<(), AppError> {
    std::fs::create_dir_all(root).map_err(io)?;
    let tmp = root.join(format!("{REGISTRY}.tmp"));
    let json = serde_json::to_vec_pretty(reg)
        .map_err(|e| AppError::new(ErrorCode::Internal, e.to_string()))?;
    std::fs::write(&tmp, json).map_err(io)?;
    std::fs::rename(&tmp, root.join(REGISTRY)).map_err(io)
}

/// A profile's data folder.
pub fn dir(root: &Path, id: &str) -> PathBuf {
    if id == DEFAULT_ID {
        root.to_path_buf()
    } else {
        root.join("profiles").join(id)
    }
}

/// Delete a profile's data. The original profile's folder is the data root, so only its own
/// files go (never `profiles/` or the registry).
fn delete_data(root: &Path, id: &str) -> Result<(), AppError> {
    let d = dir(root, id);
    if id != DEFAULT_ID {
        return match std::fs::remove_dir_all(&d) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(io(e)),
            _ => Ok(()),
        };
    }
    for f in ["hopsh.db", "hopsh.db-wal", "hopsh.db-shm"] {
        let _ = std::fs::remove_file(d.join(f));
    }
    for sub in ["backups", "recordings"] {
        let _ = std::fs::remove_dir_all(d.join(sub));
    }
    Ok(())
}

impl Profiles {
    /// Pick the profile to open: `side` (the one this copy was started for), else the last used
    /// one, which consumes a pending "skip asking".
    pub fn open(root: PathBuf, side: Option<&str>) -> Self {
        let mut reg = load(&root);
        if let Some(id) = side.filter(|id| reg.get(id).is_some()) {
            let held = crate::instance::hold_soon(&dir(&root, id));
            reg.used(id);
            let _ = save(&root, &reg);
            return Self::with(root, id.to_owned(), false, reg, held);
        }
        // With a single profile there is nothing to choose.
        let mut ask_now = reg.ask_at_start && !reg.skip_ask_once && reg.profiles.len() > 1;
        if reg.skip_ask_once {
            reg.skip_ask_once = false;
        } else if !reg.ask_at_start
            && let Some(id) = reg.always.clone()
        {
            reg.last = id;
        }
        let mut id = reg.last.clone();
        let mut held = crate::instance::hold_soon(&dir(&root, &id));
        if held.is_none() {
            // It is still open in its own window: take one that isn't, and ask.
            for p in &reg.profiles {
                held = crate::instance::hold(&dir(&root, &p.id));
                if held.is_some() {
                    id = p.id.clone();
                    ask_now = true;
                    break;
                }
            }
        }
        reg.used(&id);
        let _ = save(&root, &reg);
        Self::with(root, id, ask_now, reg, held)
    }

    fn with(
        root: PathBuf,
        current: String,
        ask_now: bool,
        registry: Registry,
        held: Option<std::fs::File>,
    ) -> Self {
        Self {
            root,
            current: Mutex::new(current),
            ask_now: AtomicBool::new(ask_now),
            registry: Mutex::new(registry),
            held: Mutex::new(held),
        }
    }

    /// Whether another copy of Hopsh has this profile open.
    pub fn elsewhere(&self, id: &str) -> bool {
        id != self.current() && crate::instance::hold(&dir(&self.root, id)).is_none()
    }

    /// Whether this copy has the open profile's folder to itself.
    pub fn holds(&self) -> bool {
        self.held.lock().is_ok_and(|h| h.is_some())
    }

    /// Don't show the profile picker this run (`hopsh --quick` opens the last profile).
    pub fn skip_ask(&self) {
        self.ask_now.store(false, Ordering::Relaxed);
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn current(&self) -> String {
        self.current.lock().map(|c| c.clone()).unwrap_or_default()
    }

    pub fn data_dir(&self) -> PathBuf {
        dir(&self.root, &self.current())
    }

    fn view(&self, reg: &Registry) -> ProfilesView {
        ProfilesView {
            profiles: reg.profiles.clone(),
            current: self.current(),
            ask_at_start: reg.ask_at_start,
            always: reg.always.clone(),
            ask_now: self.ask_now.load(Ordering::Relaxed),
        }
    }

    /// Change the registry and save it; nothing is kept if saving fails.
    fn edit<T>(&self, f: impl FnOnce(&mut Registry) -> Result<T, AppError>) -> Result<T, AppError> {
        let mut reg = self.registry.lock().unwrap_or_else(|e| e.into_inner());
        // Another copy of Hopsh (a second profile) may have changed it since.
        let mut next = read(&self.root).unwrap_or_else(|| reg.clone());
        let out = f(&mut next)?;
        save(&self.root, &next)?;
        *reg = next;
        Ok(out)
    }
}

type S<'a> = State<'a, Profiles>;

/// Every profile, the open one, and whether to show the picker now.
#[tauri::command]
#[specta::specta]
pub fn profiles_get(state: S<'_>) -> ProfilesView {
    let mut reg = state.registry.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(saved) = read(&state.root) {
        *reg = saved;
    }
    state.view(&reg)
}

/// A new, empty profile (its vault is set up the first time it opens).
#[tauri::command]
#[specta::specta]
pub fn profile_create(state: S<'_>, name: String) -> Result<Profile, AppError> {
    let p = state.edit(|r| r.create(&name))?;
    std::fs::create_dir_all(dir(&state.root, &p.id)).map_err(io)?;
    Ok(p)
}

/// Rename a profile.
#[tauri::command]
#[specta::specta]
pub fn profile_rename(state: S<'_>, id: String, name: String) -> Result<Profile, AppError> {
    state.edit(|r| r.rename(&id, &name))
}

/// How many hosts the open profile has, for the picker.
#[tauri::command]
#[specta::specta]
pub fn profile_set_hosts(state: S<'_>, hosts: u32) -> Result<(), AppError> {
    let current = state.current();
    state.edit(|r| {
        if let Some(p) = r.profiles.iter_mut().find(|p| p.id == current) {
            p.hosts = Some(hosts);
        }
        Ok(())
    })
}

/// What opens at a start: the picker (`ask`), always the same profile, or the last one.
#[tauri::command]
#[specta::specta]
pub fn profiles_set_start(state: S<'_>, ask: bool, always: Option<String>) -> Result<(), AppError> {
    state.edit(|r| {
        if always.as_deref().is_some_and(|id| r.get(id).is_none()) {
            return Err(AppError::invalid("That profile no longer exists"));
        }
        r.ask_at_start = ask;
        r.always = if ask { None } else { always };
        Ok(())
    })
}

/// Delete a profile and all its data (hosts, keys, history, backups). Not the open one.
#[tauri::command]
#[specta::specta]
pub async fn profile_delete(
    state: S<'_>,
    vaults: State<'_, std::sync::Arc<crate::state::AppState>>,
    id: String,
) -> Result<(), AppError> {
    let current = state.current();
    if state.elsewhere(&id) {
        return Err(AppError::invalid("Close that profile's window first"));
    }
    state.edit(|r| r.remove(&id, &current))?;
    crate::state::keychain::forget_for(&id);
    delete_data(&state.root, &id)?;
    // The last profile that used the master password: nothing is left for it to open.
    if crate::master::drop_if_unused(&state.root)
        .await
        .unwrap_or(false)
    {
        crate::state::keychain::forget_master();
        vaults.set_master(None);
    }
    Ok(())
}

/// Open another profile in a window of its own; what runs here stays.
#[tauri::command]
#[specta::specta]
pub async fn profile_open_window(
    state: S<'_>,
    vaults: State<'_, std::sync::Arc<crate::state::AppState>>,
    id: String,
) -> Result<(), AppError> {
    let known = read(&state.root).is_none_or(|r| r.get(&id).is_some());
    if !valid_id(&id) || !known {
        return Err(AppError::invalid("That profile no longer exists"));
    }
    if id == state.current() {
        return Err(AppError::invalid("That profile is open in this window"));
    }
    if state.elsewhere(&id) {
        return Err(AppError::invalid(
            "That profile is already open in its own window",
        ));
    }
    // Unlocked here with the master password: it opens unlocked, if that is its password too.
    let key = if crate::passwords::lock(&state.root, &id).await == crate::master::Lock::Master {
        vaults.master().map(|m| m.export_dek())
    } else {
        None
    };
    crate::instance::start(&id, key.as_ref().map(|k| k.as_slice())).map_err(io)
}

/// Open another profile in place, without restarting: what belongs to the open one closes
/// (tabs, tunnels, transfers, the vault), the database and remembered key switch over, and the
/// UI reloads itself once this returns.
#[tauri::command]
#[specta::specta]
pub async fn profile_switch(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    state: S<'_>,
    id: String,
) -> Result<(), AppError> {
    use tauri::Manager;
    if !valid_id(&id) {
        return Err(AppError::invalid("That profile no longer exists"));
    }
    let held = if id == state.current() {
        None
    } else {
        Some(
            crate::instance::hold(&dir(&state.root, &id)).ok_or_else(|| {
                AppError::invalid("That profile is already open in its own window")
            })?,
        )
    };
    state.edit(|r| {
        if r.get(&id).is_none() {
            return Err(AppError::invalid("That profile no longer exists"));
        }
        r.used(&state.current());
        // The next start opens what the first copy had, not what a second one switched to.
        if crate::instance::side().is_none() {
            r.last = id.clone();
        }
        r.used(&id);
        Ok(())
    })?;
    state.ask_now.store(false, Ordering::Relaxed);

    app.state::<crate::sessions::SessionManager>()
        .close_all()
        .await;
    crate::tunnels::runtime::stop_all(&app).await;
    crate::sftp::reset(&app).await;

    let app_state = app
        .state::<std::sync::Arc<crate::state::AppState>>()
        .inner()
        .clone();
    // The master key stays: with one password for all, the next profile opens without asking.
    app_state.lock_profile();
    *app_state.change.lock().await = None;
    app_state.workspace_windows.lock().await.clear();
    if let Ok(mut handoffs) = app_state.handoffs.lock() {
        handoffs.clear();
    }
    crate::state::keychain::set_profile(&id);
    if let Ok(mut c) = state.current.lock() {
        id.clone_into(&mut c);
    }
    let data_dir = state.data_dir();
    std::fs::create_dir_all(&data_dir).map_err(io)?;
    let db = data_dir.join("hopsh.db");
    hopsh_store::backup::apply_pending_restore(&db)?;
    let store = &app_state.store;
    store.reopen(&db).await?;
    // Only now is the old profile's data closed, and free for another copy.
    if let Some(held) = held
        && let Ok(mut h) = state.held.lock()
    {
        *h = Some(held);
    }
    if let Err(e) = crate::master::settle(&state.root, Some((&id, store))).await {
        eprintln!(
            "hopsh: a profile's new password lock is still waiting: {}",
            e.message
        );
    }
    let _ = store.purge_deleted_hosts().await;
    let _ = store.prune_history().await;
    app_state.set_data_dir(data_dir);
    crate::vault::open_shared(&app_state).await;
    app_state.set_clipboard_clear_secs(
        store
            .setting::<u32>(crate::clipboard::CLEAR_KEY)
            .await?
            .unwrap_or(crate::clipboard::CLEAR_DEFAULT),
    );
    app.state::<crate::history::HistoryState>().set(
        store
            .setting::<crate::history::HistorySettings>(crate::history::SETTINGS_KEY)
            .await
            .ok()
            .flatten()
            .unwrap_or_default(),
    );
    // Keep the caller alive for the reply. All other windows belonged to the old profile.
    for (label, w) in app.webview_windows() {
        if label == window.label() {
            continue;
        }
        if label == "main" {
            let _ = w.eval("location.reload()");
        } else {
            let _ = w.close();
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("hopsh-profiles-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn missing_or_broken_registry_keeps_the_original_data() {
        let root = temp();
        let reg = load(&root);
        assert_eq!(reg.profiles.len(), 1);
        assert_eq!(reg.last, DEFAULT_ID);
        assert_eq!(dir(&root, DEFAULT_ID), root);
        std::fs::write(root.join(REGISTRY), b"{not json").unwrap();
        assert_eq!(load(&root).profiles[0].id, DEFAULT_ID);
    }

    #[test]
    fn names_are_required_unique_and_short() {
        let mut reg = Registry::fresh();
        assert!(reg.create("").is_err());
        let a = reg.create("  Side projects ").unwrap();
        assert_eq!(a.name, "Side projects");
        assert!(reg.create("side PROJECTS").is_err());
        assert!(reg.create(&"x".repeat(41)).is_err());
        // Renaming to its own name is fine.
        assert!(reg.rename(&a.id, "Side projects").is_ok());
    }

    #[test]
    fn ids_are_safe_folder_names() {
        let mut reg = Registry::fresh();
        let p = reg.create("A").unwrap();
        assert!(valid_id(&p.id));
        assert!(!valid_id("../evil"));
        assert!(!valid_id("C:\\x"));
        let root = PathBuf::from("data");
        assert_eq!(dir(&root, &p.id), root.join("profiles").join(&p.id));
    }

    #[test]
    fn the_open_and_the_only_profile_cannot_be_deleted() {
        let mut reg = Registry::fresh();
        assert!(reg.remove(DEFAULT_ID, "other").is_err());
        let p = reg.create("B").unwrap();
        assert!(reg.remove(&p.id, &p.id).is_err());
        reg.last = p.id.clone();
        reg.remove(&p.id, DEFAULT_ID).unwrap();
        assert_eq!(reg.last, DEFAULT_ID);
        assert!(reg.remove("nope", DEFAULT_ID).is_err());
    }

    #[test]
    fn repair_drops_bad_entries_and_restores_the_original() {
        let root = temp();
        std::fs::write(
            root.join(REGISTRY),
            r##"{"profiles":[{"id":"../x","name":"Bad","color":"#112233","createdAt":1,"look":null}],"last":"../x"}"##,
        )
        .unwrap();
        let reg = load(&root);
        assert_eq!(reg.profiles.len(), 1);
        assert_eq!(reg.profiles[0].id, DEFAULT_ID);
        assert_eq!(reg.last, DEFAULT_ID);
        assert!(reg.ask_at_start);
    }

    #[test]
    fn a_switch_skips_the_picker_once() {
        let root = temp();
        let mut reg = Registry::fresh();
        let p = reg.create("C").unwrap();
        reg.last = p.id.clone();
        reg.skip_ask_once = true;
        save(&root, &reg).unwrap();
        let opened = Profiles::open(root.clone(), None);
        assert_eq!(opened.current(), p.id);
        assert!(!opened.ask_now.load(Ordering::Relaxed));
        drop(opened);
        assert!(Profiles::open(root, None).ask_now.load(Ordering::Relaxed));
    }

    #[test]
    fn a_profile_open_in_its_own_window_is_left_alone() {
        let root = temp();
        let mut reg = Registry::fresh();
        let p = reg.create("Work").unwrap();
        reg.last = p.id.clone();
        reg.ask_at_start = false;
        save(&root, &reg).unwrap();
        let side = Profiles::open(root.clone(), Some(&p.id));
        assert_eq!(side.current(), p.id);
        // The next copy takes a free profile and asks, instead of sharing the data.
        let first = Profiles::open(root.clone(), None);
        assert_eq!(first.current(), DEFAULT_ID);
        assert!(first.ask_now.load(Ordering::Relaxed));
        assert!(first.elsewhere(&p.id));
        // What one copy saves, the other keeps when it saves too.
        side.edit(|r| r.rename(&p.id, "Office")).unwrap();
        first.edit(|r| r.create("Home lab")).unwrap();
        let saved = load(&root);
        assert_eq!(saved.get(&p.id).unwrap().name, "Office");
        assert_eq!(saved.profiles.len(), 3);
        drop(side);
        assert!(!first.elsewhere(&p.id));
    }

    #[test]
    fn one_profile_can_open_at_every_start() {
        let root = temp();
        let mut reg = Registry::fresh();
        let p = reg.create("Work").unwrap();
        reg.ask_at_start = false;
        reg.always = Some(p.id.clone());
        save(&root, &reg).unwrap();
        let opened = Profiles::open(root.clone(), None);
        assert_eq!(opened.current(), p.id);
        assert!(load(&root).get(&p.id).unwrap().last_used.is_some());
        drop(opened);
        // A switch wins once: the person just asked for another one.
        let mut reg = load(&root);
        reg.last = DEFAULT_ID.to_owned();
        reg.skip_ask_once = true;
        save(&root, &reg).unwrap();
        assert_eq!(Profiles::open(root.clone(), None).current(), DEFAULT_ID);
        assert_eq!(Profiles::open(root, None).current(), p.id);
        // Deleting it goes back to asking.
        reg.remove(&p.id, DEFAULT_ID).unwrap();
        assert!(reg.always.is_none() && reg.ask_at_start);
    }

    #[test]
    fn one_profile_opens_without_asking() {
        let root = temp();
        save(&root, &Registry::fresh()).unwrap();
        assert!(!Profiles::open(root, None).ask_now.load(Ordering::Relaxed));
    }

    #[test]
    fn deleting_the_original_keeps_other_profiles() {
        let root = temp();
        std::fs::write(root.join("hopsh.db"), b"x").unwrap();
        let other = dir(&root, &uuid::Uuid::new_v4().to_string());
        std::fs::create_dir_all(&other).unwrap();
        delete_data(&root, DEFAULT_ID).unwrap();
        assert!(!root.join("hopsh.db").exists());
        assert!(other.exists());
    }

    #[test]
    fn profiles_of_an_older_hopsh_stay_and_keep_a_colour_for_it() {
        let saved = r##"{"profiles":[
            {"id":"default","name":"","color":"#bb9af7","createdAt":1,"look":{"bg":"#000000","text":"#ffffff","accent":"#ff0000"}},
            {"id":"6f1c9a52-6a0e-4a3b-9c55-0d5b1f1f7a10","name":"Work","color":"red","createdAt":2,"look":null},
            {"id":"6f1c9a52-6a0e-4a3b-9c55-0d5b1f1f7a11","name":"Lab","createdAt":3}
        ],"last":"default"}"##;
        let reg = serde_json::from_str::<Registry>(saved).unwrap().repaired();
        let colors: Vec<_> = reg.profiles.iter().map(|p| p.color.as_str()).collect();
        assert_eq!(colors, ["#bb9af7", "#7aa2f7", "#7aa2f7"]);
        assert!(serde_json::to_string(&reg).unwrap().contains(r#""color""#));
    }
}
