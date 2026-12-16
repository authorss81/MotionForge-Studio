use crate::error::AppError;
use crate::project::schema::{
    AssetReference, ProjectDocument, CURRENT_SCHEMA_VERSION, PROJECT_FORMAT_ID,
};
use std::collections::HashSet;

pub const MIN_CANVAS_DIM: u32 = 16;
pub const MAX_CANVAS_DIM: u32 = 8192;
pub const MIN_FPS: f64 = 1.0;
pub const MAX_FPS: f64 = 240.0;
pub const MIN_TOTAL_FRAMES: u32 = 1;
pub const MAX_TOTAL_FRAMES: u32 = 100_000;
pub const MAX_SCENES: usize = 500;
pub const MAX_LAYERS_PER_SCENE: usize = 500;
pub const MAX_NAME_LEN: usize = 160;
pub const MAX_DESCRIPTION_LEN: usize = 2000;
pub const MAX_CEL_IMAGE_DATA_BYTES: usize = 12 * 1024 * 1024;
pub const MAX_THUMBNAIL_DATA_BYTES: usize = 512 * 1024;
pub const MAX_KEYFRAMES_PER_TRACK: usize = 5000;
pub const MAX_VECTOR_SHAPES_PER_CEL: usize = 2000;
pub const MAX_VECTOR_NODES_PER_SHAPE: usize = 2000;

pub fn is_valid_easing(easing: &str) -> bool {
    let trimmed = easing.trim();
    if trimmed.is_empty() || trimmed.len() > 64 {
        return false;
    }
    if matches!(
        trimmed,
        "linear" | "hold" | "ease-in" | "ease-out" | "ease-in-out"
    ) {
        return true;
    }
    let Some(inner) = trimmed
        .strip_prefix("cubic-bezier(")
        .and_then(|s| s.strip_suffix(')'))
    else {
        return false;
    };
    let parts: Vec<&str> = inner.split(',').map(str::trim).collect();
    if parts.len() != 4 {
        return false;
    }
    let Ok(x1) = parts[0].parse::<f64>() else {
        return false;
    };
    let Ok(y1) = parts[1].parse::<f64>() else {
        return false;
    };
    let Ok(x2) = parts[2].parse::<f64>() else {
        return false;
    };
    let Ok(y2) = parts[3].parse::<f64>() else {
        return false;
    };
    x1.is_finite()
        && y1.is_finite()
        && x2.is_finite()
        && y2.is_finite()
        && (0.0..=1.0).contains(&x1)
        && (0.0..=1.0).contains(&x2)
        && (-2.0..=3.0).contains(&y1)
        && (-2.0..=3.0).contains(&y2)
}

pub fn is_valid_hex_color(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 7 || bytes[0] != b'#' {
        return false;
    }
    bytes[1..].iter().all(u8::is_ascii_hexdigit)
}

pub fn is_valid_png_data_url(value: &str, max_bytes: usize) -> bool {
    const PREFIX: &str = "data:image/png;base64,";
    if value.len() > max_bytes {
        return false;
    }
    let Some(payload) = value.strip_prefix(PREFIX) else {
        return false;
    };
    if payload.is_empty() {
        return false;
    }
    payload
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'+' || b == b'/' || b == b'=')
}

pub fn is_safe_id(id: &str) -> bool {
    if id.is_empty() || id.len() > 128 {
        return false;
    }
    let is_valid_char = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_';
    id.chars().all(is_valid_char)
}

pub fn validate_relative_asset_path(path: &str) -> Result<(), AppError> {
    if path.is_empty() || path.len() > 512 {
        return Err(AppError::invalid_path(
            "Asset relative path must be between 1 and 512 characters.",
        ));
    }
    if path.contains('\0') || path.chars().any(char::is_control) {
        return Err(AppError::invalid_path(
            "Asset path contains invalid control characters.",
        ));
    }
    if path.starts_with('/') || path.starts_with('\\') {
        return Err(AppError::invalid_path(
            "Asset path must be relative to the project directory.",
        ));
    }
    // Reject Windows drive prefixes such as C:\ or C:/
    let bytes = path.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return Err(AppError::invalid_path(
            "Asset path must not include a drive prefix.",
        ));
    }
    for segment in path.split(['/', '\\']) {
        if segment == ".." || segment.is_empty() {
            return Err(AppError::invalid_path(
                "Asset path must not contain traversal segments or empty path components.",
            ));
        }
    }
    Ok(())
}

fn validate_asset_list(
    assets: &[AssetReference],
    seen: &mut HashSet<String>,
) -> Result<(), AppError> {
    for asset in assets {
        if !is_safe_id(&asset.id) {
            return Err(AppError::validation(format!(
                "Invalid asset identifier: {}",
                asset.id
            )));
        }
        if !seen.insert(asset.id.clone()) {
            return Err(AppError::validation(format!(
                "Duplicate asset identifier detected: {}",
                asset.id
            )));
        }
        validate_relative_asset_path(&asset.relative_path)?;
    }
    Ok(())
}

pub fn validate_project(doc: &ProjectDocument) -> Result<(), AppError> {
    if doc.format != PROJECT_FORMAT_ID {
        return Err(AppError::malformed(format!(
            "Unrecognized project format identifier '{}'. Expected '{}'.",
            doc.format, PROJECT_FORMAT_ID
        )));
    }

    if doc.schema_version != CURRENT_SCHEMA_VERSION {
        return Err(AppError::UnsupportedVersion(doc.schema_version));
    }

    if !is_safe_id(&doc.id) {
        return Err(AppError::validation("Project ID is empty or malformed."));
    }

    let trimmed_name = doc.metadata.name.trim();
    if trimmed_name.is_empty() || trimmed_name.len() > MAX_NAME_LEN {
        return Err(AppError::validation(format!(
            "Project name must be between 1 and {MAX_NAME_LEN} characters."
        )));
    }

    if doc.metadata.description.len() > MAX_DESCRIPTION_LEN {
        return Err(AppError::validation(format!(
            "Project description cannot exceed {MAX_DESCRIPTION_LEN} characters."
        )));
    }

    if !(MIN_CANVAS_DIM..=MAX_CANVAS_DIM).contains(&doc.settings.width)
        || !(MIN_CANVAS_DIM..=MAX_CANVAS_DIM).contains(&doc.settings.height)
    {
        return Err(AppError::validation(format!(
            "Canvas dimensions must be between {MIN_CANVAS_DIM} and {MAX_CANVAS_DIM} pixels."
        )));
    }

    if !doc.settings.fps.is_finite() || !(MIN_FPS..=MAX_FPS).contains(&doc.settings.fps) {
        return Err(AppError::validation(format!(
            "Frame rate must be between {MIN_FPS} and {MAX_FPS} FPS."
        )));
    }

    if !(MIN_TOTAL_FRAMES..=MAX_TOTAL_FRAMES).contains(&doc.settings.total_frames) {
        return Err(AppError::validation(format!(
            "Total frame count must be between {MIN_TOTAL_FRAMES} and {MAX_TOTAL_FRAMES}."
        )));
    }

    if !is_valid_hex_color(&doc.settings.background_color) {
        return Err(AppError::validation(
            "Background color must be a valid #RRGGBB hexadecimal string.",
        ));
    }

    if doc.scenes.is_empty() || doc.scenes.len() > MAX_SCENES {
        return Err(AppError::validation(format!(
            "Project must contain between 1 and {MAX_SCENES} scenes."
        )));
    }

    let mut scene_ids = HashSet::new();
    let mut active_scene_found = false;

    for scene in &doc.scenes {
        if !is_safe_id(&scene.id) {
            return Err(AppError::validation("Scene ID is empty or malformed."));
        }
        if !scene_ids.insert(scene.id.clone()) {
            return Err(AppError::validation(format!(
                "Duplicate scene ID '{}'.",
                scene.id
            )));
        }
        if scene.id == doc.active_scene_id {
            active_scene_found = true;
        }
        if scene.layers.len() > MAX_LAYERS_PER_SCENE {
            return Err(AppError::validation(format!(
                "Scene '{}' exceeds maximum layer limit ({MAX_LAYERS_PER_SCENE}).",
                scene.name
            )));
        }

        let mut layer_ids = HashSet::new();
        for layer in &scene.layers {
            if !is_safe_id(&layer.id) {
                return Err(AppError::validation("Layer ID is empty or malformed."));
            }
            if !layer_ids.insert(layer.id.clone()) {
                return Err(AppError::validation(format!(
                    "Duplicate layer ID '{}' in scene '{}'.",
                    layer.id, scene.name
                )));
            }
            if !layer.opacity.is_finite() || !(0.0..=1.0).contains(&layer.opacity) {
                return Err(AppError::validation(format!(
                    "Layer '{}' opacity must be between 0.0 and 1.0.",
                    layer.name
                )));
            }
            let invalid_tag = layer
                .color_tag
                .as_deref()
                .is_some_and(|tag| !is_valid_hex_color(tag));
            if invalid_tag {
                return Err(AppError::validation(format!(
                    "Layer '{}' color tag must be a valid #RRGGBB hexadecimal string.",
                    layer.name
                )));
            }
            let mut cel_ids = HashSet::new();
            for cel in &layer.cels {
                if !is_safe_id(&cel.id) {
                    return Err(AppError::validation("Cel ID is empty or malformed."));
                }
                if !cel_ids.insert(cel.id.clone()) {
                    return Err(AppError::validation(format!(
                        "Duplicate cel ID '{}' in layer '{}'.",
                        cel.id, layer.name
                    )));
                }
                if !(MIN_TOTAL_FRAMES..=MAX_TOTAL_FRAMES).contains(&cel.frame_index) {
                    return Err(AppError::validation(format!(
                        "Cel '{}' frame index is out of valid bounds.",
                        cel.id
                    )));
                }
                if !(MIN_TOTAL_FRAMES..=MAX_TOTAL_FRAMES).contains(&cel.duration_frames) {
                    return Err(AppError::validation(format!(
                        "Cel '{}' duration must be at least 1 frame.",
                        cel.id
                    )));
                }
                let invalid_image = cel
                    .image_data_url
                    .as_deref()
                    .is_some_and(|url| !is_valid_png_data_url(url, MAX_CEL_IMAGE_DATA_BYTES));
                if invalid_image {
                    return Err(AppError::validation(format!(
                        "Cel '{}' contains invalid or unsupported embedded image data.",
                        cel.id
                    )));
                }
                if let Some(shapes) = &cel.vector_shapes {
                    if shapes.len() > MAX_VECTOR_SHAPES_PER_CEL {
                        return Err(AppError::validation(format!(
                            "Cel '{}' exceeds maximum vector shape limit.",
                            cel.id
                        )));
                    }
                    let mut shape_ids = HashSet::new();
                    for shape in shapes {
                        if !is_safe_id(&shape.id) || !shape_ids.insert(shape.id.clone()) {
                            return Err(AppError::validation(format!(
                                "Vector shape '{}' in cel '{}' has an invalid or duplicate ID.",
                                shape.id, cel.id
                            )));
                        }
                        if shape.nodes.len() > MAX_VECTOR_NODES_PER_SHAPE {
                            return Err(AppError::validation(format!(
                                "Vector shape '{}' exceeds maximum node count.",
                                shape.id
                            )));
                        }
                        for node in &shape.nodes {
                            let handles_valid = node
                                .in_handle
                                .as_ref()
                                .is_none_or(|p| p.x.is_finite() && p.y.is_finite())
                                && node
                                    .out_handle
                                    .as_ref()
                                    .is_none_or(|p| p.x.is_finite() && p.y.is_finite());
                            if !node.x.is_finite() || !node.y.is_finite() || !handles_valid {
                                return Err(AppError::validation(format!(
                                    "Vector shape '{}' contains non-finite coordinates.",
                                    shape.id
                                )));
                            }
                        }
                        let invalid_stroke = shape
                            .stroke_color
                            .as_deref()
                            .is_some_and(|c| !is_valid_hex_color(c));
                        let invalid_fill = shape
                            .fill_color
                            .as_deref()
                            .is_some_and(|c| !is_valid_hex_color(c));
                        if invalid_stroke || invalid_fill {
                            return Err(AppError::validation(format!(
                                "Vector shape '{}' contains an invalid hex color.",
                                shape.id
                            )));
                        }
                        if !shape.stroke_width.is_finite()
                            || !(0.0..=500.0).contains(&shape.stroke_width)
                            || !shape.opacity.is_finite()
                            || !(0.0..=1.0).contains(&shape.opacity)
                        {
                            return Err(AppError::validation(format!(
                                "Vector shape '{}' stroke or opacity is out of bounds.",
                                shape.id
                            )));
                        }
                    }
                }
            }
            for track in &layer.keyframe_tracks {
                if !matches!(
                    track.property.as_str(),
                    "positionX" | "positionY" | "scaleX" | "scaleY" | "rotation" | "opacity"
                ) {
                    return Err(AppError::validation(format!(
                        "Unsupported keyframe track property '{}' in layer '{}'.",
                        track.property, layer.name
                    )));
                }
                if track.keyframes.len() > MAX_KEYFRAMES_PER_TRACK {
                    return Err(AppError::validation(format!(
                        "Keyframe track '{}' exceeds limit.",
                        track.property
                    )));
                }
                for kf in &track.keyframes {
                    if !is_safe_id(&kf.id) {
                        return Err(AppError::validation("Keyframe ID is empty or malformed."));
                    }
                    if !(MIN_TOTAL_FRAMES..=MAX_TOTAL_FRAMES).contains(&kf.frame_index) {
                        return Err(AppError::validation(format!(
                            "Keyframe '{}' frame index is out of bounds.",
                            kf.id
                        )));
                    }
                    if !kf.value.is_finite() || !(-10000.0..=10000.0).contains(&kf.value) {
                        return Err(AppError::validation(format!(
                            "Keyframe '{}' value is out of bounds.",
                            kf.id
                        )));
                    }
                    if !is_valid_easing(&kf.easing) {
                        return Err(AppError::validation(format!(
                            "Keyframe '{}' has an invalid easing curve.",
                            kf.id
                        )));
                    }
                }
            }
        }
    }

    if !active_scene_found {
        return Err(AppError::validation(
            "Active scene reference does not match any scene in the project.",
        ));
    }

    let mut asset_ids = HashSet::new();
    validate_asset_list(&doc.assets.raster_assets, &mut asset_ids)?;
    validate_asset_list(&doc.assets.vector_assets, &mut asset_ids)?;
    validate_asset_list(&doc.assets.audio_assets, &mut asset_ids)?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::schema::CreateProjectInput;

    fn sample_doc() -> ProjectDocument {
        ProjectDocument::new(CreateProjectInput {
            name: "Studio Test".to_string(),
            author: Some("QA".to_string()),
            description: Some("Test document".to_string()),
            width: 1280,
            height: 720,
            fps: 24.0,
            total_frames: 24,
            background_color: "#FFFFFF".to_string(),
            background_transparent: false,
        })
    }

    #[test]
    fn accepts_valid_project() {
        let doc = sample_doc();
        assert!(validate_project(&doc).is_ok());
    }

    #[test]
    fn rejects_unsupported_schema_version() {
        let mut doc = sample_doc();
        doc.schema_version = 99;
        let err = validate_project(&doc).expect_err("should fail");
        assert_eq!(err.code(), "UNSUPPORTED_SCHEMA_VERSION");
    }

    #[test]
    fn rejects_out_of_bounds_dimensions_and_fps() {
        let mut doc = sample_doc();
        doc.settings.width = 4;
        assert!(validate_project(&doc).is_err());

        let mut doc2 = sample_doc();
        doc2.settings.fps = 0.0;
        assert!(validate_project(&doc2).is_err());
    }

    #[test]
    fn rejects_path_traversal_in_asset_references() {
        assert!(validate_relative_asset_path("assets/frame_001.png").is_ok());
        assert!(validate_relative_asset_path("../secret.txt").is_err());
        assert!(validate_relative_asset_path("assets/../../secret.txt").is_err());
        assert!(validate_relative_asset_path("/etc/passwd").is_err());
        assert!(validate_relative_asset_path("C:\\Windows\\win.ini").is_err());
        assert!(validate_relative_asset_path("assets/bad\0name.png").is_err());
    }

    #[test]
    fn validates_embedded_png_data_urls_strictly() {
        assert!(is_valid_png_data_url(
            "data:image/png;base64,iVBORw0KGgo=",
            1024
        ));
        assert!(!is_valid_png_data_url(
            "data:image/svg+xml;base64,PHN2Zz4=",
            1024
        ));
        assert!(!is_valid_png_data_url("javascript:alert(1)", 1024));
        assert!(!is_valid_png_data_url("data:image/png;base64,", 1024));

        let mut doc = sample_doc();
        doc.scenes[0].layers[0].cels[0].image_data_url =
            Some("data:image/svg+xml;base64,PHN2Zz4=".to_string());
        assert!(validate_project(&doc).is_err());
    }

    #[test]
    fn validates_keyframe_easing_and_vector_shapes() {
        assert!(is_valid_easing("ease-in-out"));
        assert!(is_valid_easing("cubic-bezier(0.25, 0.1, 0.25, 1.0)"));
        assert!(!is_valid_easing("cubic-bezier(1.5, 0.1, 0.25, 1.0)"));
        assert!(!is_valid_easing("javascript:alert(1)"));

        let mut doc = sample_doc();
        doc.scenes[0].layers[0].cels[0].vector_shapes = Some(vec![
            crate::project::schema::VectorShape {
                id: "vshape_1".to_string(),
                kind: crate::project::schema::VectorShapeKind::Path,
                sub_layer: crate::project::schema::VectorSubLayer::LineArt,
                nodes: vec![
                    crate::project::schema::VectorNode {
                        x: 10.0,
                        y: 10.0,
                        in_handle: None,
                        out_handle: None,
                    },
                    crate::project::schema::VectorNode {
                        x: 120.0,
                        y: 80.0,
                        in_handle: None,
                        out_handle: None,
                    },
                ],
                closed: false,
                stroke_color: Some("#1A1A1A".to_string()),
                stroke_width: 4.0,
                fill_color: None,
                opacity: 1.0,
                group_id: None,
            },
        ]);
        assert!(validate_project(&doc).is_ok());

        doc.scenes[0].layers[0].cels[0].vector_shapes.as_mut().unwrap()[0].stroke_color =
            Some("javascript:alert(1)".to_string());
        assert!(validate_project(&doc).is_err());
    }
}
