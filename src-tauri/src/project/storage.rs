use crate::error::AppError;
use crate::project::schema::{CreateProjectInput, ProjectDocument};
use crate::project::validation::validate_project;
use chrono::Utc;
use serde::Serialize;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

pub const PROJECT_FILE_EXTENSION: &str = "mfproj";
pub const MAX_PROJECT_FILE_BYTES: u64 = 50 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenProjectResponse {
    pub document: ProjectDocument,
    pub path: Option<String>,
    pub byte_size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProjectResponse {
    pub document: ProjectDocument,
    pub path: String,
    pub byte_size: u64,
    pub saved_at: String,
}

pub fn validate_project_file_path(raw_path: &str) -> Result<PathBuf, AppError> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid_path("Project file path cannot be empty."));
    }
    if trimmed.contains('\0') {
        return Err(AppError::invalid_path(
            "Project file path contains illegal null byte.",
        ));
    }

    let path = PathBuf::from(trimmed);
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase());

    if ext.as_deref() != Some(PROJECT_FILE_EXTENSION) {
        return Err(AppError::invalid_path(format!(
            "Project file must use the .{PROJECT_FILE_EXTENSION} extension."
        )));
    }

    Ok(path)
}

pub fn create_project_document(input: CreateProjectInput) -> Result<ProjectDocument, AppError> {
    let document = ProjectDocument::new(input);
    validate_project(&document)?;
    Ok(document)
}

pub fn open_project_file(raw_path: &str) -> Result<OpenProjectResponse, AppError> {
    let path = validate_project_file_path(raw_path)?;
    if !path.exists() {
        return Err(AppError::not_found(format!(
            "Project file does not exist: {}",
            path.display()
        )));
    }

    let metadata = fs::metadata(&path)?;
    if !metadata.is_file() {
        return Err(AppError::invalid_path("Selected path is not a regular file."));
    }
    if metadata.len() > MAX_PROJECT_FILE_BYTES {
        return Err(AppError::FileTooLarge(metadata.len()));
    }

    let content = fs::read_to_string(&path)
        .map_err(|err| AppError::malformed(format!("Unable to read project UTF-8 text: {err}")))?;

    let document: ProjectDocument = serde_json::from_str(&content)
        .map_err(|err| AppError::malformed(format!("Invalid project JSON syntax: {err}")))?;

    validate_project(&document)?;

    Ok(OpenProjectResponse {
        document,
        path: Some(path.to_string_lossy().to_string()),
        byte_size: metadata.len(),
    })
}

pub fn atomic_write_bytes(target_path: &Path, bytes: &[u8]) -> Result<(), AppError> {
    let parent = target_path.parent().ok_or_else(|| {
        AppError::invalid_path("Target file path does not have a valid parent directory.")
    })?;
    if !parent.as_os_str().is_empty() {
        fs::create_dir_all(parent)?;
    }

    let file_name = target_path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| AppError::invalid_path("Target file path has no valid file name."))?;

    let temp_path = parent.join(format!(".{file_name}.{}.tmp", uuid::Uuid::new_v4()));

    let write_result = (|| -> Result<(), AppError> {
        let mut temp_file = File::create(&temp_path)?;
        temp_file.write_all(bytes)?;
        temp_file.sync_all()?;
        Ok(())
    })();

    if let Err(err) = write_result {
        let _ = fs::remove_file(&temp_path);
        return Err(err);
    }

    // Preserve a backup copy of the previous saved version before replacing.
    if target_path.exists() {
        let backup_path = parent.join(format!("{file_name}.bak"));
        let _ = fs::copy(target_path, &backup_path);
    }

    if let Err(err) = fs::rename(&temp_path, target_path) {
        let _ = fs::remove_file(&temp_path);
        return Err(AppError::io(format!(
            "Failed to atomically commit saved project file: {err}"
        )));
    }

    Ok(())
}

pub fn save_project_file(
    raw_path: &str,
    mut document: ProjectDocument,
) -> Result<SaveProjectResponse, AppError> {
    let path = validate_project_file_path(raw_path)?;
    let saved_at = Utc::now().to_rfc3339();
    document.metadata.updated_at = saved_at.clone();

    validate_project(&document)?;

    let serialized = serde_json::to_string_pretty(&document)
        .map_err(|err| AppError::internal(format!("Failed to serialize project: {err}")))?;
    let bytes = serialized.as_bytes();

    if bytes.len() as u64 > MAX_PROJECT_FILE_BYTES {
        return Err(AppError::FileTooLarge(bytes.len() as u64));
    }

    atomic_write_bytes(&path, bytes)?;

    Ok(SaveProjectResponse {
        document,
        path: path.to_string_lossy().to_string(),
        byte_size: bytes.len() as u64,
        saved_at,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn sample_input() -> CreateProjectInput {
        CreateProjectInput {
            name: "Bouncing Ball".to_string(),
            author: Some("Studio QA".to_string()),
            description: Some("Persistence roundtrip test".to_string()),
            width: 1920,
            height: 1080,
            fps: 24.0,
            total_frames: 48,
            background_color: "#FFFFFF".to_string(),
            background_transparent: false,
        }
    }

    #[test]
    fn saves_and_reopens_project_roundtrip() {
        let dir = tempdir().expect("tempdir");
        let file_path = dir.path().join("bouncing_ball.mfproj");
        let path_str = file_path.to_string_lossy().to_string();

        let doc = create_project_document(sample_input()).expect("create");
        let save_resp = save_project_file(&path_str, doc.clone()).expect("save");
        assert!(save_resp.byte_size > 0);

        let open_resp = open_project_file(&path_str).expect("open");
        assert_eq!(open_resp.document.id, doc.id);
        assert_eq!(open_resp.document.metadata.name, "Bouncing Ball");
        assert_eq!(open_resp.document.settings.width, 1920);
    }

    #[test]
    fn rejects_non_mfproj_extension() {
        let dir = tempdir().expect("tempdir");
        let bad_path = dir.path().join("project.txt");
        let doc = create_project_document(sample_input()).expect("create");
        let err = save_project_file(&bad_path.to_string_lossy(), doc).expect_err("must reject");
        assert_eq!(err.code(), "INVALID_PATH");
    }

    #[test]
    fn rejects_malformed_json_file_safely() {
        let dir = tempdir().expect("tempdir");
        let file_path = dir.path().join("corrupt.mfproj");
        fs::write(&file_path, "{ not valid json").expect("write");
        let err = open_project_file(&file_path.to_string_lossy()).expect_err("must fail");
        assert_eq!(err.code(), "MALFORMED_DOCUMENT");
    }

    #[test]
    fn creates_backup_when_overwriting_existing_project() {
        let dir = tempdir().expect("tempdir");
        let file_path = dir.path().join("overwrite.mfproj");
        let path_str = file_path.to_string_lossy().to_string();

        let mut doc = create_project_document(sample_input()).expect("create");
        save_project_file(&path_str, doc.clone()).expect("first save");

        doc.metadata.name = "Updated Title".to_string();
        save_project_file(&path_str, doc).expect("second save");

        let backup_path = dir.path().join("overwrite.mfproj.bak");
        assert!(backup_path.exists());
    }
}
