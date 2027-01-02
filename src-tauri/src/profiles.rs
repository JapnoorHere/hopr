//! Profiles: fully separate data folders, each with its own database and vault password.
//!
//! `profiles.json` in the data root lists them. The original data (the root folder itself)
//! is the profile `default`, so nothing moves; new profiles live in `profiles/<id>/`.
//! Folder names come from random ids, never from the name people type.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use hopsh_core::{AppError, ErrorCode};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State, WebviewWindow};
use tauri_specta::Event;

use crate::rooms::{self, Ctx, OpenProfile, ProfilesChangedEvent};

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
#[derive(Serialize, Clone, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProfilesView {
    pub profiles: Vec<Profile>,
    /// The profile of this window.
    pub current: String,
    pub ask_at_start: bool,
    /// The profile that opens at every start, if one was chosen.
    pub always: Option<String>,
    /// This window asks which profile to open.
    pub ask_now: bool,
    /// The open profiles, and what runs in them.
    pub open: Vec<OpenProfile>,
}

/// Managed state: where the data root is, and the list of profiles. What is open: `rooms.rs`.
pub struct Profiles {
    root: PathBuf,
    registry: Mutex<Registry>,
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

/// What to open at a start.
pub struct Start {
    pub id: String,
    /// Show the profile picker first.
    pub ask: bool,
    /// The chosen profile's folder, taken for this copy.
    pub held: Option<std::fs::File>,
}

impl Profiles {
    /// Read the list and pick the profile to open: the one used last, unless another always
    /// opens. A pending "skip asking" is used up.
    pub fn open(root: PathBuf) -> (Self, Start) {
        let mut reg = load(&root);
        // With a single profile there is nothing to choose.
        let mut ask = reg.ask_at_start && !reg.skip_ask_once && reg.profiles.len() > 1;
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
            // Another copy has it open: take one that isn't, and ask.
            for p in &reg.profiles {
                held = crate::instance::hold(&dir(&root, &p.id));
                if held.is_some() {
                    id = p.id.clone();
                    ask = true;
                    break;
                }
            }
        }
        reg.used(&id);
        let _ = save(&root, &reg);
        let profiles = Self {
            root,
            registry: Mutex::new(reg),
        };
        (profiles, Start { id, ask, held })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// A profile of the list.
    pub fn check(&self, id: &str) -> Result<(), AppError> {
        if valid_id(id) && self.list().get(id).is_some() {
            Ok(())
        } else {
            Err(AppError::invalid("That profile no longer exists"))
        }
    }

    /// Note that a profile came to the front: the next start opens it.
    pub fn used(&self, id: &str) -> Result<(), AppError> {
        self.edit(|r| {
            if r.get(id).is_some() {
                r.last = id.to_owned();
                r.used(id);
            }
            Ok(())
        })
    }

    pub fn last_used(&self, id: &str) -> Option<u64> {
        self.list().get(id)?.last_used
    }

    /// The list as it is on disk now.
    fn list(&self) -> Registry {
        let mut reg = self.registry.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(saved) = read(&self.root) {
            *reg = saved;
        }
        reg.clone()
    }

    /// Change the registry and save it; nothing is kept if saving fails.
    fn edit<T>(&self, f: impl FnOnce(&mut Registry) -> Result<T, AppError>) -> Result<T, AppError> {
        let mut reg = self.registry.lock().unwrap_or_else(|e| e.into_inner());
        // Another copy of Hopsh may have changed it since.
        let mut next = read(&self.root).unwrap_or_else(|| reg.clone());
        let out = f(&mut next)?;
        save(&self.root, &next)?;
        *reg = next;
        Ok(out)
    }
}

type S<'a> = State<'a, Profiles>;

fn changed(app: &AppHandle) {
    let _ = ProfilesChangedEvent.emit(app);
}

/// Every profile, which are open, this window's own, and whether to show the picker now.
#[tauri::command]
#[specta::specta]
pub fn profiles_get(window: WebviewWindow, ctx: Ctx, state: S<'_>) -> ProfilesView {
    let reg = state.list();
    let rooms = rooms::rooms(ctx.handle());
    ProfilesView {
        profiles: reg.profiles,
        current: ctx.id.clone(),
        ask_at_start: reg.ask_at_start,
        always: reg.always,
        ask_now: rooms.asks(window.label()),
        open: rooms.all().iter().map(Ctx::running).collect(),
    }
}

/// A new, empty profile (its vault is set up the first time it opens).
#[tauri::command]
#[specta::specta]
pub fn profile_create(app: AppHandle, state: S<'_>, name: String) -> Result<Profile, AppError> {
    let p = state.edit(|r| r.create(&name))?;
    std::fs::create_dir_all(dir(&state.root, &p.id)).map_err(io)?;
    changed(&app);
    Ok(p)
}

/// Rename a profile.
#[tauri::command]
#[specta::specta]
pub fn profile_rename(
    app: AppHandle,
    state: S<'_>,
    id: String,
    name: String,
) -> Result<Profile, AppError> {
    let p = state.edit(|r| r.rename(&id, &name))?;
    changed(&app);
    Ok(p)
}

/// How many hosts this window's profile has, for the picker.
#[tauri::command]
#[specta::specta]
pub fn profile_set_hosts(ctx: Ctx, state: S<'_>, hosts: u32) -> Result<(), AppError> {
    state.edit(|r| {
        if let Some(p) = r.profiles.iter_mut().find(|p| p.id == ctx.id) {
            p.hosts = Some(hosts);
        }
        Ok(())
    })
}

/// What opens at a start: the picker (`ask`), always the same profile, or the last one.
#[tauri::command]
#[specta::specta]
pub fn profiles_set_start(
    app: AppHandle,
    state: S<'_>,
    ask: bool,
    always: Option<String>,
) -> Result<(), AppError> {
    state.edit(|r| {
        if always.as_deref().is_some_and(|id| r.get(id).is_none()) {
            return Err(AppError::invalid("That profile no longer exists"));
        }
        r.ask_at_start = ask;
        r.always = if ask { None } else { always };
        Ok(())
    })?;
    changed(&app);
    Ok(())
}

/// Delete a profile and all its data (hosts, keys, history, backups). Not an open one.
#[tauri::command]
#[specta::specta]
pub async fn profile_delete(
    window: WebviewWindow,
    ctx: Ctx,
    state: S<'_>,
    id: String,
) -> Result<(), AppError> {
    let rooms = rooms::rooms(ctx.handle());
    // Open with nothing running in it: it closes by itself. Otherwise this says so.
    if id != ctx.id {
        rooms::close_from(&window, &id, false).await?;
    }
    if rooms.get(&id).is_none() && crate::instance::taken(&dir(&state.root, &id)) {
        return Err(AppError::invalid(
            "Another copy of Hopsh has that profile open",
        ));
    }
    state.edit(|r| r.remove(&id, &ctx.id))?;
    crate::state::keychain::forget(&id);
    delete_data(&state.root, &id)?;
    // The last profile that used the master password: nothing is left for it to open.
    if crate::master::drop_if_unused(&state.root)
        .await
        .unwrap_or(false)
    {
        crate::state::keychain::forget_master();
        rooms.keys.set(None);
    }
    changed(ctx.handle());
    Ok(())
}

/// Go to another profile. Its window takes this one's place, or opens `beside` it; nothing that
/// runs here stops. True when this window itself turned to that profile and has to load again
/// (chosen at a start, before anything was opened).
#[tauri::command]
#[specta::specta]
pub async fn profile_switch(
    window: WebviewWindow,
    id: String,
    beside: bool,
) -> Result<bool, AppError> {
    rooms::go(&window, &id, beside).await
}

/// Close a profile with everything that runs in it, in all its windows. `sure`: the person was
/// told what stops. True when this window has to load again, to ask which profile to open.
#[tauri::command]
#[specta::specta]
pub async fn profile_close(
    window: WebviewWindow,
    id: String,
    sure: bool,
) -> Result<bool, AppError> {
    rooms::close_from(&window, &id, sure).await
}

/// Open this window's profile again, so a restored backup goes in. This window has to load
/// again; other profiles don't notice.
#[tauri::command]
#[specta::specta]
pub async fn profile_reopen(window: WebviewWindow) -> Result<(), AppError> {
    rooms::reopen(&window).await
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
        let (_, start) = Profiles::open(root.clone());
        assert_eq!(start.id, p.id);
        assert!(!start.ask);
        drop(start);
        assert!(Profiles::open(root).1.ask);
    }

    #[test]
    fn a_profile_open_in_its_own_window_is_left_alone() {
        let root = temp();
        let mut reg = Registry::fresh();
        let p = reg.create("Work").unwrap();
        reg.last = p.id.clone();
        reg.ask_at_start = false;
        save(&root, &reg).unwrap();
        let held = crate::instance::hold(&dir(&root, &p.id));
        // The next copy takes a free profile and asks, instead of sharing the data.
        let (first, start) = Profiles::open(root.clone());
        assert_eq!(start.id, DEFAULT_ID);
        assert!(start.ask);
        // What one copy saves, the other keeps when it saves too.
        let second = Profiles {
            root: root.clone(),
            registry: Mutex::new(load(&root)),
        };
        second.edit(|r| r.rename(&p.id, "Office")).unwrap();
        first.edit(|r| r.create("Home lab")).unwrap();
        let saved = load(&root);
        assert_eq!(saved.get(&p.id).unwrap().name, "Office");
        assert_eq!(saved.profiles.len(), 3);
        drop(held);
        assert!(crate::instance::hold(&dir(&root, &p.id)).is_some());
    }

    #[test]
    fn the_profile_in_front_is_the_next_to_open() {
        let root = temp();
        let mut reg = Registry::fresh();
        let p = reg.create("Work").unwrap();
        save(&root, &reg).unwrap();
        let (list, _start) = Profiles::open(root.clone());
        list.used(&p.id).unwrap();
        assert_eq!(load(&root).last, p.id);
        list.used("gone").unwrap();
        assert_eq!(load(&root).last, p.id);
        assert!(list.check("gone").is_err() && list.check(&p.id).is_ok());
    }

    #[test]
    fn one_profile_can_open_at_every_start() {
        let root = temp();
        let mut reg = Registry::fresh();
        let p = reg.create("Work").unwrap();
        reg.ask_at_start = false;
        reg.always = Some(p.id.clone());
        save(&root, &reg).unwrap();
        let (opened, start) = Profiles::open(root.clone());
        assert_eq!(start.id, p.id);
        assert!(load(&root).get(&p.id).unwrap().last_used.is_some());
        drop((opened, start));
        // A switch wins once: the person just asked for another one.
        let mut reg = load(&root);
        reg.last = DEFAULT_ID.to_owned();
        reg.skip_ask_once = true;
        save(&root, &reg).unwrap();
        assert_eq!(Profiles::open(root.clone()).1.id, DEFAULT_ID);
        assert_eq!(Profiles::open(root).1.id, p.id);
        // Deleting it goes back to asking.
        reg.remove(&p.id, DEFAULT_ID).unwrap();
        assert!(reg.always.is_none() && reg.ask_at_start);
    }

    #[test]
    fn one_profile_opens_without_asking() {
        let root = temp();
        save(&root, &Registry::fresh()).unwrap();
        assert!(!Profiles::open(root).1.ask);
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
