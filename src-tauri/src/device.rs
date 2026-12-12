//! Settings that belong to this computer, not to a profile: closing to the tray, the global
//! hotkey and transfer limits. Kept in `device.json` next to `profiles.json`, so switching
//! profile doesn't change how the window or the hotkey behave.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use hopsh_core::AppError;
use serde::{Deserialize, Serialize};

const FILE: &str = "device.json";

/// Unset values fall back to the defaults (or, once, to what the open profile had saved).
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceSettings {
    pub close_to_tray: Option<bool>,
    /// The "still running in the tray" notice was shown.
    pub tray_notice: Option<bool>,
    pub hotkey: Option<String>,
    /// The quick terminal drops down from the top of the screen (unset: no, it opens as a
    /// small window in the middle).
    pub quick_drop: Option<bool>,
    /// It hides when another app is clicked (unset: no).
    pub quick_auto_hide: Option<bool>,
    /// How much of the screen it covers from the top, in percent (unset: half).
    pub quick_height: Option<u32>,
    /// Width and height of the window in the middle, in logical pixels (unset: small).
    pub quick_size: Option<(u32, u32)>,
    pub transfer_concurrency: Option<u32>,
    pub transfer_limit_kbps: Option<u32>,
    /// Where downloads land (unset: the Downloads folder).
    pub download_dir: Option<String>,
    /// Program that opens remote files for editing (unset: the file type's own app).
    pub editor: Option<String>,
}

pub struct Device {
    root: PathBuf,
    settings: Mutex<DeviceSettings>,
}

impl Device {
    /// Read `device.json` in the data root; missing or unreadable means all defaults.
    pub fn open(root: PathBuf) -> Self {
        let settings = read(&root).unwrap_or_default();
        Self {
            root,
            settings: Mutex::new(settings),
        }
    }

    pub fn get(&self) -> DeviceSettings {
        self.settings.lock().map(|s| s.clone()).unwrap_or_default()
    }

    /// Change the settings and write them at once.
    pub fn update(&self, f: impl FnOnce(&mut DeviceSettings)) -> Result<(), AppError> {
        let next = {
            let mut s = self
                .settings
                .lock()
                .map_err(|e| AppError::internal("Couldn't save this device's settings", e))?;
            // Another copy of Hopsh (a second profile) may have changed something since.
            if let Some(saved) = read(&self.root) {
                *s = saved;
            }
            f(&mut s);
            s.clone()
        };
        save(&self.root, &next)
    }
}

fn read(root: &Path) -> Option<DeviceSettings> {
    let bytes = std::fs::read(root.join(FILE)).ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// Write atomically (temp file, then rename).
fn save(root: &Path, s: &DeviceSettings) -> Result<(), AppError> {
    let fail =
        |e: &dyn std::fmt::Display| AppError::internal("Couldn't save this device's settings", e);
    std::fs::create_dir_all(root).map_err(|e| fail(&e))?;
    let tmp = root.join(format!("{FILE}.tmp"));
    let json = serde_json::to_vec_pretty(s).map_err(|e| fail(&e))?;
    std::fs::write(&tmp, json).map_err(|e| fail(&e))?;
    std::fs::rename(&tmp, root.join(FILE)).map_err(|e| fail(&e))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("hopsh-device-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn starts_empty_and_round_trips() {
        let root = temp();
        let device = Device::open(root.clone());
        assert_eq!(device.get(), DeviceSettings::default());
        device
            .update(|s| {
                s.close_to_tray = Some(false);
                s.hotkey = Some("Ctrl+Alt+T".into());
            })
            .unwrap();
        let again = Device::open(root);
        assert_eq!(again.get().close_to_tray, Some(false));
        assert_eq!(again.get().hotkey.as_deref(), Some("Ctrl+Alt+T"));
    }

    #[test]
    fn a_broken_file_means_defaults() {
        let root = temp();
        std::fs::write(root.join(FILE), b"{not json").unwrap();
        assert_eq!(Device::open(root).get(), DeviceSettings::default());
    }
}
