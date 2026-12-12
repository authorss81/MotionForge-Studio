use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const PROJECT_FORMAT_ID: &str = "motionforge-project";
pub const CURRENT_SCHEMA_VERSION: u32 = 1;
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMetadata {
    pub name: String,
    pub author: String,
    pub description: String,
    pub created_at: String,
    pub updated_at: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasSettings {
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub background_color: String,
    pub background_transparent: bool,
    pub color_space: String,
    pub total_frames: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LayerKind {
    Raster,
    Vector,
    Group,
    Audio,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum BlendMode {
    Normal,
    Multiply,
    Screen,
    Overlay,
    Darken,
    Lighten,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CelDocument {
    pub id: String,
    pub frame_index: u32,
    pub duration_frames: u32,
    pub asset_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyframeDocument {
    pub id: String,
    pub frame_index: u32,
    pub value: f64,
    pub easing: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyframeTrack {
    pub property: String,
    pub keyframes: Vec<KeyframeDocument>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayerDocument {
    pub id: String,
    pub name: String,
    pub kind: LayerKind,
    pub visible: bool,
    pub locked: bool,
    pub opacity: f64,
    pub blend_mode: BlendMode,
    pub parent_id: Option<String>,
    pub cels: Vec<CelDocument>,
    pub keyframe_tracks: Vec<KeyframeTrack>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraSettings {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
    pub rotation_degrees: f64,
}

impl Default for CameraSettings {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            zoom: 1.0,
            rotation_degrees: 0.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneDocument {
    pub id: String,
    pub name: String,
    pub duration_frames: u32,
    pub layers: Vec<LayerDocument>,
    pub camera: CameraSettings,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetReference {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub relative_path: String,
    pub mime_type: String,
    pub byte_size: u64,
    pub sha256: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetManifest {
    pub raster_assets: Vec<AssetReference>,
    pub vector_assets: Vec<AssetReference>,
    pub audio_assets: Vec<AssetReference>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineState {
    pub current_frame: u32,
    pub zoom_px_per_frame: u32,
    pub active_layer_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDocument {
    pub format: String,
    pub schema_version: u32,
    pub app_version: String,
    pub id: String,
    pub metadata: ProjectMetadata,
    pub settings: CanvasSettings,
    pub active_scene_id: String,
    pub scenes: Vec<SceneDocument>,
    pub timeline: TimelineState,
    pub assets: AssetManifest,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectInput {
    pub name: String,
    pub author: Option<String>,
    pub description: Option<String>,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub total_frames: u32,
    pub background_color: String,
    pub background_transparent: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub schema_version: u32,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub scene_count: usize,
    pub layer_count: usize,
    pub asset_count: usize,
    pub updated_at: String,
}

impl From<&ProjectDocument> for ProjectSummary {
    fn from(doc: &ProjectDocument) -> Self {
        let layer_count = doc.scenes.iter().map(|s| s.layers.len()).sum();
        let asset_count = doc.assets.raster_assets.len()
            + doc.assets.vector_assets.len()
            + doc.assets.audio_assets.len();
        Self {
            id: doc.id.clone(),
            name: doc.metadata.name.clone(),
            schema_version: doc.schema_version,
            width: doc.settings.width,
            height: doc.settings.height,
            fps: doc.settings.fps,
            scene_count: doc.scenes.len(),
            layer_count,
            asset_count,
            updated_at: doc.metadata.updated_at.clone(),
        }
    }
}

impl ProjectDocument {
    pub fn new(input: CreateProjectInput) -> Self {
        let now = Utc::now().to_rfc3339();
        let project_id = Uuid::new_v4().to_string();
        let scene_id = Uuid::new_v4().to_string();
        let layer_id = Uuid::new_v4().to_string();
        let cel_id = Uuid::new_v4().to_string();

        let default_layer = LayerDocument {
            id: layer_id.clone(),
            name: "Layer 1".to_string(),
            kind: LayerKind::Raster,
            visible: true,
            locked: false,
            opacity: 1.0,
            blend_mode: BlendMode::Normal,
            parent_id: None,
            cels: vec![CelDocument {
                id: cel_id,
                frame_index: 1,
                duration_frames: 1,
                asset_id: None,
            }],
            keyframe_tracks: Vec::new(),
        };

        let default_scene = SceneDocument {
            id: scene_id.clone(),
            name: "Scene 1".to_string(),
            duration_frames: input.total_frames,
            layers: vec![default_layer],
            camera: CameraSettings::default(),
        };

        Self {
            format: PROJECT_FORMAT_ID.to_string(),
            schema_version: CURRENT_SCHEMA_VERSION,
            app_version: APP_VERSION.to_string(),
            id: project_id,
            metadata: ProjectMetadata {
                name: input.name.trim().to_string(),
                author: input.author.unwrap_or_default().trim().to_string(),
                description: input.description.unwrap_or_default().trim().to_string(),
                created_at: now.clone(),
                updated_at: now,
                tags: Vec::new(),
            },
            settings: CanvasSettings {
                width: input.width,
                height: input.height,
                fps: input.fps,
                background_color: input.background_color,
                background_transparent: input.background_transparent,
                color_space: "sRGB".to_string(),
                total_frames: input.total_frames,
            },
            active_scene_id: scene_id,
            scenes: vec![default_scene],
            timeline: TimelineState {
                current_frame: 1,
                zoom_px_per_frame: 20,
                active_layer_id: Some(layer_id),
            },
            assets: AssetManifest::default(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_valid_default_project_structure() {
        let doc = ProjectDocument::new(CreateProjectInput {
            name: "  Walk Cycle  ".to_string(),
            author: Some("Animator".to_string()),
            description: None,
            width: 1920,
            height: 1080,
            fps: 24.0,
            total_frames: 48,
            background_color: "#FFFFFF".to_string(),
            background_transparent: false,
        });

        assert_eq!(doc.format, PROJECT_FORMAT_ID);
        assert_eq!(doc.schema_version, CURRENT_SCHEMA_VERSION);
        assert_eq!(doc.metadata.name, "Walk Cycle");
        assert_eq!(doc.scenes.len(), 1);
        assert_eq!(doc.scenes[0].layers.len(), 1);
        assert_eq!(doc.active_scene_id, doc.scenes[0].id);
    }
}
