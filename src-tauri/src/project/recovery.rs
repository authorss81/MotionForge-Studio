use crate::error::AppError;
use crate::project::schema::ProjectDocument;
use crate::project::storage::{atomic_write_bytes, OpenProjectResponse, MAX_PROJECT_FILE_BYTES};
use crate::project::validation::{is_safe_id, validate_project};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const RECOVERY_DIR_NAME: &str = "recovery";
const RECOVERY_EXT: &str = "mfrecovery";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryEntry {
    pub project_id: String,
    pub project_name: String,
    pub source_path: Option<String>,
    pub saved_at: String,
    pub byte_size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RecoveryEnvelope {
    pub entry: RecoveryEntry,
    pub document: ProjectDocument,
}

fn recovery_dir(app_data_root: &Path) -> PathBuf {
    app_data_root.join(RECOVERY_DIR_NAME)
}

fn recovery_file_path(app_data_root: &Path, project_id: &str) -> Result<PathBuf, AppError> {
    if !is_safe_id(project_id) {
        return Err(AppError::invalid_path(
            "Recovery project ID contains unsupported characters.",
        ));
    }
    Ok(recovery_dir(app_data_root).join(format!("{project_id}.{RECOVERY_EXT}")))
}

pub fn write_recovery_snapshot(
    app_data_root: &Path,
    document: &ProjectDocument,
    source_path: Option<String>,
) -> Result<RecoveryEntry, AppError> {
    validate_project(document)?;

    let target = recovery_file_path(app_data_root, &document.id)?;
    let saved_at = Utc::now().to_rfc3339();
    let mut entry = RecoveryEntry {
        project_id: document.id.clone(),
        project_name: document.metadata.name.clone(),
        source_path,
        saved_at,
        byte_size: 0,
    };

    let envelope = RecoveryEnvelope {
        entry: entry.clone(),
        document: document.clone(),
    };

    let serialized = serde_json::to_string_pretty(&envelope).map_err(|err| {
        AppError::internal(format!("Failed to serialize recovery snapshot: {err}"))
    })?;
    let bytes = serialized.as_bytes();
    if bytes.len() as u64 > MAX_PROJECT_FILE_BYTES {
        return Err(AppError::FileTooLarge(bytes.len() as u64));
    }

    entry.byte_size = bytes.len() as u64;
    let final_envelope = RecoveryEnvelope {
        entry: entry.clone(),
        document: document.clone(),
    };
    let final_serialized = serde_json::to_string_pretty(&final_envelope).map_err(|err| {
        AppError::internal(format!("Failed to finalize recovery snapshot: {err}"))
    })?;

    atomic_write_bytes(&target, final_serialized.as_bytes())?;
    Ok(entry)
}

pub fn list_recovery_snapshots(app_data_root: &Path) -> Result<Vec<RecoveryEntry>, AppError> {
    let dir = recovery_dir(app_data_root);
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut entries = Vec::new();
    for dir_entry in fs::read_dir(dir)? {
        let Ok(dir_entry) = dir_entry else {
            continue;
        };
        let path = dir_entry.path();
        let is_recovery = path
            .extension()
            .and_then(std::ffi::OsStr::to_str)
            .is_some_and(|ext| ext.eq_ignore_ascii_case(RECOVERY_EXT));
        if !is_recovery || !path.is_file() {
            continue;
        }
        let Ok(metadata) = fs::metadata(&path) else {
            continue;
        };
        if metadata.len() > MAX_PROJECT_FILE_BYTES {
            continue;
        }
        let Ok(raw) = fs::read_to_string(path) else {
            continue;
        };
        let Ok(envelope) = serde_json::from_str::<RecoveryEnvelope>(&raw) else {
            continue;
        };
        if validate_project(&envelope.document).is_ok() {
            let mut entry = envelope.entry;
            entry.byte_size = metadata.len();
            entries.push(entry);
        }
    }

    entries.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
    Ok(entries)
}

pub fn restore_recovery_snapshot(
    app_data_root: &Path,
    project_id: &str,
) -> Result<OpenProjectResponse, AppError> {
    let path = recovery_file_path(app_data_root, project_id)?;
    if !path.exists() {
        return Err(AppError::not_found(format!(
            "Recovery snapshot not found for project '{project_id}'."
        )));
    }

    let metadata = fs::metadata(&path)?;
    if metadata.len() > MAX_PROJECT_FILE_BYTES {
        return Err(AppError::FileTooLarge(metadata.len()));
    }

    let raw = fs::read_to_string(path)?;
    let envelope: RecoveryEnvelope = serde_json::from_str(&raw)
        .map_err(|err| AppError::malformed(format!("Corrupted recovery snapshot: {err}")))?;
    validate_project(&envelope.document)?;

    Ok(OpenProjectResponse {
        document: envelope.document,
        path: envelope.entry.source_path,
        byte_size: metadata.len(),
    })
}

pub fn discard_recovery_snapshot(app_data_root: &Path, project_id: &str) -> Result<(), AppError> {
    let path = recovery_file_path(app_data_root, project_id)?;
    if path.exists() {
        fs::remove_file(&path)?;
    }
    let file_name = path
        .file_name()
        .and_then(std::ffi::OsStr::to_str)
        .unwrap_or("recovery");
    let backup = path.with_file_name(format!("{file_name}.bak"));
    if backup.exists() {
        let _ = fs::remove_file(backup);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::schema::CreateProjectInput;
    use tempfile::tempdir;

    fn sample_doc() -> ProjectDocument {
        ProjectDocument::new(CreateProjectInput {
            name: "Recovery Scene".to_string(),
            author: None,
            description: None,
            width: 1920,
            height: 1080,
            fps: 24.0,
            total_frames: 24,
            background_color: "#FFFFFF".to_string(),
            background_transparent: false,
        })
    }

    #[test]
    fn writes_lists_restores_and_discards_recovery_snapshot() {
        let dir = tempdir().expect("tempdir");
        let doc = sample_doc();

        let entry = write_recovery_snapshot(
            dir.path(),
            &doc,
            Some("C:\\Projects\\recovery_scene.mfproj".to_string()),
        )
        .expect("write recovery");
        assert_eq!(entry.project_id, doc.id);

        let listed = list_recovery_snapshots(dir.path()).expect("list");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].project_name, "Recovery Scene");

        let restored = restore_recovery_snapshot(dir.path(), &doc.id).expect("restore");
        assert_eq!(restored.document.id, doc.id);
        assert_eq!(
            restored.path.as_deref(),
            Some("C:\\Projects\\recovery_scene.mfproj")
        );

        discard_recovery_snapshot(dir.path(), &doc.id).expect("discard");
        let after = list_recovery_snapshots(dir.path()).expect("list after");
        assert!(after.is_empty());
    }

    #[test]
    fn rejects_traversal_project_ids() {
        let dir = tempdir().expect("tempdir");
        let err = restore_recovery_snapshot(dir.path(), "../evil").expect_err("must reject");
        assert_eq!(err.code(), "INVALID_PATH");
    }
}
