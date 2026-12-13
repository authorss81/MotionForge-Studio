#![forbid(unsafe_code)]

pub mod error;
pub mod preferences;
pub mod project;

use error::AppError;
use preferences::{AppPreferences, load_preferences_from_dir, save_preferences_to_dir};
use project::recent::{
    RecentProjectEntry, RecordRecentProjectInput, list_recent_projects, record_recent_project,
    remove_recent_project, rename_recent_project,
};
use project::recovery::{
    RecoveryEntry, discard_recovery_snapshot, list_recovery_snapshots, restore_recovery_snapshot,
    write_recovery_snapshot,
};
use project::schema::{CreateProjectInput, ProjectDocument};
use project::storage::{
    OpenProjectResponse, SaveProjectResponse, create_project_document, open_project_file,
    save_project_file,
};
use serde::Serialize;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub schema_version: u32,
    pub platform: String,
    pub runtime: String,
}

fn app_data_root() -> Result<PathBuf, AppError> {
    let dirs = directories::ProjectDirs::from("com", "motionforge", "MotionForge Studio")
        .ok_or_else(|| {
            AppError::internal("Unable to determine local application data directory.")
        })?;
    Ok(dirs.data_local_dir().to_path_buf())
}

fn app_config_root() -> Result<PathBuf, AppError> {
    let dirs = directories::ProjectDirs::from("com", "motionforge", "MotionForge Studio")
        .ok_or_else(|| {
            AppError::internal("Unable to determine local application config directory.")
        })?;
    Ok(dirs.config_dir().to_path_buf())
}

#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        name: "MotionForge Studio".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        schema_version: project::schema::CURRENT_SCHEMA_VERSION,
        platform: std::env::consts::OS.to_string(),
        runtime: "tauri".to_string(),
    }
}

#[tauri::command]
fn create_project(input: CreateProjectInput) -> Result<ProjectDocument, AppError> {
    create_project_document(input)
}

#[tauri::command]
fn open_project(path: String) -> Result<OpenProjectResponse, AppError> {
    open_project_file(&path)
}

#[tauri::command]
fn save_project(path: String, document: ProjectDocument) -> Result<SaveProjectResponse, AppError> {
    save_project_file(&path, document)
}

#[tauri::command]
fn write_autosave(
    document: ProjectDocument,
    source_path: Option<String>,
) -> Result<RecoveryEntry, AppError> {
    let root = app_data_root()?;
    write_recovery_snapshot(&root, &document, source_path)
}

#[tauri::command]
fn list_recoveries() -> Result<Vec<RecoveryEntry>, AppError> {
    let root = app_data_root()?;
    list_recovery_snapshots(&root)
}

#[tauri::command]
fn restore_recovery(project_id: String) -> Result<OpenProjectResponse, AppError> {
    let root = app_data_root()?;
    restore_recovery_snapshot(&root, &project_id)
}

#[tauri::command]
fn discard_recovery(project_id: String) -> Result<(), AppError> {
    let root = app_data_root()?;
    discard_recovery_snapshot(&root, &project_id)
}

#[tauri::command]
fn load_preferences() -> Result<AppPreferences, AppError> {
    let root = app_config_root()?;
    load_preferences_from_dir(&root)
}

#[tauri::command]
fn save_preferences(preferences: AppPreferences) -> Result<AppPreferences, AppError> {
    let root = app_config_root()?;
    save_preferences_to_dir(&root, preferences)
}

#[tauri::command]
fn list_recent() -> Result<Vec<RecentProjectEntry>, AppError> {
    let root = app_data_root()?;
    list_recent_projects(&root)
}

#[tauri::command]
fn record_recent(input: RecordRecentProjectInput) -> Result<Vec<RecentProjectEntry>, AppError> {
    let root = app_data_root()?;
    record_recent_project(&root, input)
}

#[tauri::command]
fn remove_recent(path: String) -> Result<Vec<RecentProjectEntry>, AppError> {
    let root = app_data_root()?;
    remove_recent_project(&root, &path)
}

#[tauri::command]
fn rename_recent(path: String, new_name: String) -> Result<Vec<RecentProjectEntry>, AppError> {
    let root = app_data_root()?;
    rename_recent_project(&root, &path, &new_name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            create_project,
            open_project,
            save_project,
            write_autosave,
            list_recoveries,
            restore_recovery,
            discard_recovery,
            load_preferences,
            save_preferences,
            list_recent,
            record_recent,
            remove_recent,
            rename_recent,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MotionForge Studio");
}
