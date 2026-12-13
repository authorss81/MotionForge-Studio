use crate::error::AppError;
use crate::project::storage::{
    atomic_write_bytes, open_project_file, save_project_file, validate_project_file_path,
};
use crate::project::validation::{
    is_safe_id, is_valid_png_data_url, MAX_NAME_LEN, MAX_THUMBNAIL_DATA_BYTES,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const RECENT_INDEX_FILENAME: &str = "recent-projects.json";
const MAX_RECENT_PROJECTS: usize = 30;
const MAX_RECENT_INDEX_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentProjectEntry {
    pub id: String,
    pub name: String,
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub total_frames: u32,
    pub layer_count: usize,
    pub updated_at: String,
    pub last_opened_at: String,
    pub exists: bool,
    pub byte_size: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thumbnail_data_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordRecentProjectInput {
    pub id: String,
    pub name: String,
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub total_frames: u32,
    pub layer_count: usize,
    pub updated_at: String,
    pub byte_size: u64,
    #[serde(default)]
    pub thumbnail_data_url: Option<String>,
}

fn recent_index_path(app_data_root: &Path) -> PathBuf {
    app_data_root.join(RECENT_INDEX_FILENAME)
}

fn read_recent_index(app_data_root: &Path) -> Result<Vec<RecentProjectEntry>, AppError> {
    let index_path = recent_index_path(app_data_root);
    if !index_path.exists() {
        return Ok(Vec::new());
    }
    let metadata = fs::metadata(&index_path)?;
    if metadata.len() > MAX_RECENT_INDEX_BYTES {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(index_path)?;
    match serde_json::from_str::<Vec<RecentProjectEntry>>(&raw) {
        Ok(entries) => Ok(entries),
        Err(_) => Ok(Vec::new()),
    }
}

fn write_recent_index(
    app_data_root: &Path,
    entries: &[RecentProjectEntry],
) -> Result<(), AppError> {
    let index_path = recent_index_path(app_data_root);
    let payload = serde_json::to_string_pretty(entries)
        .map_err(|err| AppError::internal(format!("Failed to serialize recent index: {err}")))?;
    atomic_write_bytes(&index_path, payload.as_bytes())
}

pub fn list_recent_projects(app_data_root: &Path) -> Result<Vec<RecentProjectEntry>, AppError> {
    let mut entries = read_recent_index(app_data_root)?;
    for entry in &mut entries {
        let candidate = Path::new(&entry.path);
        match fs::metadata(candidate) {
            Ok(meta) if meta.is_file() => {
                entry.exists = true;
                entry.byte_size = meta.len();
            }
            _ => {
                entry.exists = false;
            }
        }
        let invalid_thumb = entry
            .thumbnail_data_url
            .as_deref()
            .is_some_and(|thumb| !is_valid_png_data_url(thumb, MAX_THUMBNAIL_DATA_BYTES));
        if invalid_thumb {
            entry.thumbnail_data_url = None;
        }
    }
    entries.sort_by(|a, b| b.last_opened_at.cmp(&a.last_opened_at));
    Ok(entries)
}

pub fn record_recent_project(
    app_data_root: &Path,
    input: RecordRecentProjectInput,
) -> Result<Vec<RecentProjectEntry>, AppError> {
    if !is_safe_id(&input.id) {
        return Err(AppError::validation(
            "Recent project ID is empty or malformed.",
        ));
    }
    let trimmed_name = input.name.trim();
    if trimmed_name.is_empty() || trimmed_name.len() > MAX_NAME_LEN {
        return Err(AppError::validation(format!(
            "Project name must be between 1 and {MAX_NAME_LEN} characters."
        )));
    }
    let validated_path = validate_project_file_path(&input.path)?;
    let path_str = validated_path.to_string_lossy().to_string();

    let sanitized_thumb = match input.thumbnail_data_url {
        Some(ref data_url) if is_valid_png_data_url(data_url, MAX_THUMBNAIL_DATA_BYTES) => {
            Some(data_url.clone())
        }
        _ => None,
    };

    let mut entries = read_recent_index(app_data_root)?;
    entries.retain(|item| !item.path.eq_ignore_ascii_case(&path_str));

    let file_meta = fs::metadata(validated_path).ok();
    let exists = file_meta.as_ref().is_some_and(fs::Metadata::is_file);
    let byte_size = file_meta.map_or(input.byte_size, |m| m.len());

    entries.insert(
        0,
        RecentProjectEntry {
            id: input.id,
            name: trimmed_name.to_string(),
            path: path_str,
            width: input.width,
            height: input.height,
            fps: input.fps,
            total_frames: input.total_frames,
            layer_count: input.layer_count,
            updated_at: input.updated_at,
            last_opened_at: Utc::now().to_rfc3339(),
            exists,
            byte_size,
            thumbnail_data_url: sanitized_thumb,
        },
    );

    entries.truncate(MAX_RECENT_PROJECTS);
    write_recent_index(app_data_root, &entries)?;
    Ok(entries)
}

pub fn remove_recent_project(
    app_data_root: &Path,
    raw_path: &str,
) -> Result<Vec<RecentProjectEntry>, AppError> {
    let mut entries = read_recent_index(app_data_root)?;
    entries.retain(|item| !item.path.eq_ignore_ascii_case(raw_path.trim()));
    write_recent_index(app_data_root, &entries)?;
    list_recent_projects(app_data_root)
}

pub fn rename_recent_project(
    app_data_root: &Path,
    raw_path: &str,
    new_name: &str,
) -> Result<Vec<RecentProjectEntry>, AppError> {
    let trimmed = new_name.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_NAME_LEN {
        return Err(AppError::validation(format!(
            "Project name must be between 1 and {MAX_NAME_LEN} characters."
        )));
    }

    let opened = open_project_file(raw_path)?;
    let mut doc = opened.document;
    doc.metadata.name = trimmed.to_string();
    let saved = save_project_file(raw_path, doc)?;

    let mut entries = read_recent_index(app_data_root)?;
    for entry in &mut entries {
        if entry.path.eq_ignore_ascii_case(&saved.path) {
            entry.name = trimmed.to_string();
            entry.updated_at = saved.saved_at.clone();
            entry.byte_size = saved.byte_size;
            entry.exists = true;
        }
    }
    write_recent_index(app_data_root, &entries)?;
    list_recent_projects(app_data_root)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::schema::CreateProjectInput;
    use crate::project::storage::create_project_document;
    use tempfile::tempdir;

    #[test]
    fn records_detects_missing_renames_and_removes_recent_projects() {
        let dir = tempdir().expect("tempdir");
        let proj_path = dir.path().join("walk_cycle.mfproj");
        let path_str = proj_path.to_string_lossy().to_string();

        let doc = create_project_document(CreateProjectInput {
            name: "Walk Cycle".to_string(),
            author: None,
            description: None,
            width: 1920,
            height: 1080,
            fps: 24.0,
            total_frames: 48,
            background_color: "#FFFFFF".to_string(),
            background_transparent: false,
        })
        .expect("create");
        let saved = save_project_file(&path_str, doc.clone()).expect("save");

        let recorded = record_recent_project(
            dir.path(),
            RecordRecentProjectInput {
                id: doc.id.clone(),
                name: doc.metadata.name.clone(),
                path: saved.path.clone(),
                width: doc.settings.width,
                height: doc.settings.height,
                fps: doc.settings.fps,
                total_frames: doc.settings.total_frames,
                layer_count: 1,
                updated_at: saved.saved_at,
                byte_size: saved.byte_size,
                thumbnail_data_url: Some("data:image/svg+xml;base64,PHN2Zz4=".to_string()),
            },
        )
        .expect("record");

        assert_eq!(recorded.len(), 1);
        assert!(recorded[0].exists);
        // Non-PNG thumbnail must be rejected/stripped
        assert!(recorded[0].thumbnail_data_url.is_none());

        let renamed = rename_recent_project(dir.path(), &path_str, "Run Cycle").expect("rename");
        assert_eq!(renamed[0].name, "Run Cycle");

        fs::remove_file(proj_path).expect("delete file");
        let after_delete = list_recent_projects(dir.path()).expect("list after delete");
        assert!(!after_delete[0].exists);

        let after_remove = remove_recent_project(dir.path(), &path_str).expect("remove");
        assert!(after_remove.is_empty());
    }
}
