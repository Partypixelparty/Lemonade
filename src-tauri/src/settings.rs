//! Persisted, non-secret application preferences.
//! Stored at `%APPDATA%\Lemonade\settings.json`.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Idle timeout in minutes before the vault locks (UI offers 1 / 5 / 15).
    pub auto_lock_minutes: u32,
    /// Seconds before the clipboard is scrubbed. 0 disables the auto-clear.
    pub clipboard_clear_seconds: u32,
    /// WDA_EXCLUDEFROMCAPTURE screen-capture protection on the main window.
    pub capture_protection: bool,
    /// Lock the vault when the window is minimized.
    pub lock_on_minimize: bool,
    /// Lock the vault when Windows locks / suspends the session.
    pub lock_on_suspend: bool,
    /// Windows Hello gated quick unlock (master password is kept DPAPI-sealed).
    pub hello_quick_unlock: bool,
    /// Compact icon-only sidebar instead of the labelled navigation panel.
    pub compact_sidebar: bool,
    /// Sidebar section visibility.
    pub show_favorites: bool,
    pub show_types: bool,
    pub show_folders: bool,
    /// Load website favicons from the Bitwarden icon server (sends item hostnames).
    pub show_favicons: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            auto_lock_minutes: 5,
            clipboard_clear_seconds: 30,
            capture_protection: true,
            lock_on_minimize: true,
            lock_on_suspend: true,
            hello_quick_unlock: false,
            compact_sidebar: false,
            show_favorites: true,
            show_types: true,
            show_folders: true,
            show_favicons: false,
        }
    }
}

impl Settings {
    fn sanitize(&mut self) {
        self.auto_lock_minutes = self.auto_lock_minutes.clamp(1, 120);
        if self.clipboard_clear_seconds > 600 {
            self.clipboard_clear_seconds = 600;
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub auto_lock_minutes: Option<u32>,
    pub clipboard_clear_seconds: Option<u32>,
    pub capture_protection: Option<bool>,
    pub lock_on_minimize: Option<bool>,
    pub lock_on_suspend: Option<bool>,
    pub compact_sidebar: Option<bool>,
    pub show_favorites: Option<bool>,
    pub show_types: Option<bool>,
    pub show_folders: Option<bool>,
    pub show_favicons: Option<bool>,
}

impl Settings {
    pub fn apply(&mut self, patch: &SettingsPatch) {
        if let Some(v) = patch.auto_lock_minutes {
            self.auto_lock_minutes = v;
        }
        if let Some(v) = patch.clipboard_clear_seconds {
            self.clipboard_clear_seconds = v;
        }
        if let Some(v) = patch.capture_protection {
            self.capture_protection = v;
        }
        if let Some(v) = patch.lock_on_minimize {
            self.lock_on_minimize = v;
        }
        if let Some(v) = patch.lock_on_suspend {
            self.lock_on_suspend = v;
        }
        if let Some(v) = patch.compact_sidebar {
            self.compact_sidebar = v;
        }
        if let Some(v) = patch.show_favorites {
            self.show_favorites = v;
        }
        if let Some(v) = patch.show_types {
            self.show_types = v;
        }
        if let Some(v) = patch.show_folders {
            self.show_folders = v;
        }
        if let Some(v) = patch.show_favicons {
            self.show_favicons = v;
        }
        self.sanitize();
    }
}

/// `%APPDATA%\Lemonade`
pub fn app_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .data_dir()
        .map(|d| d.join("Lemonade"))
        .unwrap_or_else(|_| PathBuf::from(".").join("Lemonade"))
}

/// One-time migration from the pre-rename `%APPDATA%\VaultUI` folder so the
/// existing CLI profile, settings and quick-unlock blob carry over.
pub fn migrate_legacy_dir(app: &AppHandle) {
    let Ok(base) = app.path().data_dir() else { return };
    let legacy = base.join("VaultUI");
    let current = base.join("Lemonade");
    if legacy.is_dir() && !current.exists() {
        if let Err(e) = std::fs::rename(&legacy, &current) {
            eprintln!("Lemonade: could not migrate legacy data folder: {e}");
        }
    }
}

/// Isolated Bitwarden CLI profile so Lemonade never collides with a `bw` login
/// kept in the default `%APPDATA%\Bitwarden CLI` directory.
pub fn bw_data_dir(app: &AppHandle) -> PathBuf {
    app_dir(app).join("bwdata")
}

pub fn settings_path(app: &AppHandle) -> PathBuf {
    app_dir(app).join("settings.json")
}

pub fn quick_unlock_path(app: &AppHandle) -> PathBuf {
    app_dir(app).join("quickunlock.bin")
}

/// Master password sealed with DPAPI + PIN entropy.
pub fn pin_unlock_path(app: &AppHandle) -> PathBuf {
    app_dir(app).join("pinunlock.bin")
}

/// Count of consecutive wrong PIN attempts (survives restarts).
pub fn pin_failures_path(app: &AppHandle) -> PathBuf {
    app_dir(app).join("pinunlock.fail")
}

pub fn load(app: &AppHandle) -> Settings {
    let path = settings_path(app);
    match std::fs::read_to_string(&path) {
        Ok(raw) => serde_json::from_str::<Settings>(&raw)
            .map(|mut s| {
                s.sanitize();
                s
            })
            .unwrap_or_default(),
        Err(_) => Settings::default(),
    }
}

pub fn save(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let dir = app_dir(app);
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    let raw = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    std::fs::write(settings_path(app), raw).map_err(|e| e.to_string())
}
