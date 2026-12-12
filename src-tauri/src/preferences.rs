use crate::error::AppError;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;

const PREFERENCES_FILENAME: &str = "preferences.json";
const MAX_PREFERENCES_BYTES: u64 = 256 * 1024;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ThemePreference {
    #[default]
    System,
    Dark,
    Light,
    NeutralGray,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceLayoutPreferences {
    pub left_panel_visible: bool,
    pub right_panel_visible: bool,
    pub timeline_panel_visible: bool,
    pub left_panel_width: u32,
    pub right_panel_width: u32,
    pub timeline_panel_height: u32,
    pub show_stage_grid: bool,
    pub show_stage_rulers: bool,
}

impl Default for WorkspaceLayoutPreferences {
    fn default() -> Self {
        Self {
            left_panel_visible: true,
            right_panel_visible: true,
            timeline_panel_visible: true,
            left_panel_width: 248,
            right_panel_width: 300,
            timeline_panel_height: 210,
            show_stage_grid: true,
            show_stage_rulers: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowGeometryPreferences {
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

impl Default for WindowGeometryPreferences {
    fn default() -> Self {
        Self {
            width: 1400,
            height: 880,
            maximized: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPreferences {
    pub theme: ThemePreference,
    pub autosave_enabled: bool,
    pub autosave_interval_seconds: u32,
    pub default_canvas_width: u32,
    pub default_canvas_height: u32,
    pub default_fps: f64,
    pub layout: WorkspaceLayoutPreferences,
    pub window: WindowGeometryPreferences,
}

impl Default for AppPreferences {
    fn default() -> Self {
        Self {
            theme: ThemePreference::System,
            autosave_enabled: true,
            autosave_interval_seconds: 60,
            default_canvas_width: 1920,
            default_canvas_height: 1080,
            default_fps: 24.0,
            layout: WorkspaceLayoutPreferences::default(),
            window: WindowGeometryPreferences::default(),
        }
    }
}

pub fn sanitize_preferences(mut prefs: AppPreferences) -> AppPreferences {
    prefs.autosave_interval_seconds = prefs.autosave_interval_seconds.clamp(15, 3600);
    prefs.default_canvas_width = prefs.default_canvas_width.clamp(16, 8192);
    prefs.default_canvas_height = prefs.default_canvas_height.clamp(16, 8192);
    if !prefs.default_fps.is_finite() {
        prefs.default_fps = 24.0;
    } else {
        prefs.default_fps = prefs.default_fps.clamp(1.0, 240.0);
    }
    prefs.layout.left_panel_width = prefs.layout.left_panel_width.clamp(180, 420);
    prefs.layout.right_panel_width = prefs.layout.right_panel_width.clamp(220, 460);
    prefs.layout.timeline_panel_height = prefs.layout.timeline_panel_height.clamp(140, 420);
    prefs.window.width = prefs.window.width.clamp(960, 7680);
    prefs.window.height = prefs.window.height.clamp(640, 4320);
    prefs
}

pub fn load_preferences_from_dir(config_dir: &Path) -> Result<AppPreferences, AppError> {
    let path = config_dir.join(PREFERENCES_FILENAME);
    if !path.exists() {
        return Ok(AppPreferences::default());
    }
    let metadata = fs::metadata(&path)?;
    if metadata.len() > MAX_PREFERENCES_BYTES {
        return Ok(AppPreferences::default());
    }
    let content = fs::read_to_string(&path)?;
    match serde_json::from_str::<AppPreferences>(&content) {
        Ok(prefs) => Ok(sanitize_preferences(prefs)),
        Err(_) => Ok(AppPreferences::default()),
    }
}

pub fn save_preferences_to_dir(
    config_dir: &Path,
    preferences: AppPreferences,
) -> Result<AppPreferences, AppError> {
    fs::create_dir_all(config_dir)?;
    let sanitized = sanitize_preferences(preferences);
    let payload = serde_json::to_string_pretty(&sanitized)
        .map_err(|err| AppError::internal(format!("Failed to serialize preferences: {err}")))?;

    let target = config_dir.join(PREFERENCES_FILENAME);
    let temp = config_dir.join(format!("{PREFERENCES_FILENAME}.tmp"));

    {
        let mut file = File::create(&temp)?;
        file.write_all(payload.as_bytes())?;
        file.sync_all()?;
    }
    fs::rename(&temp, &target)?;
    Ok(sanitized)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn defaults_use_system_theme() {
        let prefs = AppPreferences::default();
        assert_eq!(prefs.theme, ThemePreference::System);
        assert!(prefs.autosave_enabled);
        assert_eq!(prefs.default_canvas_width, 1920);
    }

    #[test]
    fn saves_and_reloads_sanitized_preferences() {
        let dir = tempdir().expect("tempdir");
        let prefs = AppPreferences {
            theme: ThemePreference::NeutralGray,
            autosave_interval_seconds: 5, // Below min -> clamps to 15
            layout: WorkspaceLayoutPreferences {
                left_panel_width: 9999, // Above max -> clamps to 420
                ..WorkspaceLayoutPreferences::default()
            },
            ..AppPreferences::default()
        };

        let saved = save_preferences_to_dir(dir.path(), prefs).expect("save prefs");
        assert_eq!(saved.autosave_interval_seconds, 15);
        assert_eq!(saved.layout.left_panel_width, 420);

        let loaded = load_preferences_from_dir(dir.path()).expect("load prefs");
        assert_eq!(loaded, saved);
    }

    #[test]
    fn malformed_preferences_file_falls_back_to_defaults() {
        let dir = tempdir().expect("tempdir");
        fs::write(dir.path().join(PREFERENCES_FILENAME), "{ broken json").expect("write");
        let loaded = load_preferences_from_dir(dir.path()).expect("fallback");
        assert_eq!(loaded, AppPreferences::default());
    }
}
