import {
  APP_VERSION,
  CURRENT_SCHEMA_VERSION,
  PROJECT_FORMAT_ID,
  type AssetReference,
  type CreateProjectInput,
  type ProjectDocument,
} from '../types/project';

export const MIN_CANVAS_DIM = 16;
export const MAX_CANVAS_DIM = 8192;
export const MIN_FPS = 1;
export const MAX_FPS = 240;
export const MIN_TOTAL_FRAMES = 1;
export const MAX_TOTAL_FRAMES = 100_000;
export const MAX_SCENES = 500;
export const MAX_LAYERS_PER_SCENE = 500;
export const MAX_NAME_LEN = 160;
export const MAX_DESCRIPTION_LEN = 2000;
export const MAX_PROJECT_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_CEL_IMAGE_DATA_BYTES = 12 * 1024 * 1024;
export const MAX_THUMBNAIL_DATA_BYTES = 512 * 1024;
export const MAX_KEYFRAMES_PER_TRACK = 5000;
export const MAX_VECTOR_SHAPES_PER_CEL = 2000;
export const MAX_VECTOR_NODES_PER_SHAPE = 2000;

export interface ProjectPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
}

export const PROJECT_PRESETS: readonly ProjectPreset[] = [
  { id: 'fhd-24', label: 'Full HD 1080p · 24 fps', width: 1920, height: 1080, fps: 24, totalFrames: 48 },
  { id: 'hd-24', label: 'HD 720p · 24 fps', width: 1280, height: 720, fps: 24, totalFrames: 48 },
  { id: 'uhd-24', label: '4K UHD · 24 fps', width: 3840, height: 2160, fps: 24, totalFrames: 48 },
  { id: 'square-24', label: 'Square 1080 × 1080 · 24 fps', width: 1080, height: 1080, fps: 24, totalFrames: 48 },
  { id: 'sd-12', label: 'Classic Cutout 640 × 480 · 12 fps', width: 640, height: 480, fps: 12, totalFrames: 24 },
];

export interface ValidationResult {
  valid: boolean;
  code?: string;
  errors: string[];
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const BASE64_DATA_RE = /^[A-Za-z0-9+/=]+$/;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value);
}

export function isSafeId(id: string): boolean {
  return SAFE_ID_RE.test(id);
}

export function isValidPngDataUrl(value: unknown, maxBytes = MAX_CEL_IMAGE_DATA_BYTES): value is string {
  if (typeof value !== 'string' || value.length > maxBytes) {
    return false;
  }
  if (!value.startsWith(PNG_DATA_URL_PREFIX)) {
    return false;
  }
  const payload = value.slice(PNG_DATA_URL_PREFIX.length);
  return payload.length > 0 && BASE64_DATA_RE.test(payload);
}

export function validateRelativeAssetPath(path: string): string | null {
  if (!path || path.length > 512) {
    return 'Asset relative path must be between 1 and 512 characters.';
  }
  for (let i = 0; i < path.length; i += 1) {
    const code = path.charCodeAt(i);
    if (code < 32 || code === 127) {
      return 'Asset path contains invalid control characters.';
    }
  }
  if (path.startsWith('/') || path.startsWith('\\')) {
    return 'Asset path must be relative to the project directory.';
  }
  if (/^[A-Za-z]:/.test(path)) {
    return 'Asset path must not include a drive prefix.';
  }
  const segments = path.split(/[\\/]/);
  for (const segment of segments) {
    if (segment === '..' || segment.length === 0) {
      return 'Asset path must not contain traversal segments or empty components.';
    }
  }
  return null;
}

export function validateCreateProjectInput(input: CreateProjectInput): ValidationResult {
  const errors: string[] = [];
  const trimmedName = input.name.trim();
  if (trimmedName.length === 0 || trimmedName.length > MAX_NAME_LEN) {
    errors.push(`Project name must be between 1 and ${MAX_NAME_LEN} characters.`);
  }
  if ((input.description ?? '').length > MAX_DESCRIPTION_LEN) {
    errors.push(`Description cannot exceed ${MAX_DESCRIPTION_LEN} characters.`);
  }
  if (
    !Number.isInteger(input.width) ||
    input.width < MIN_CANVAS_DIM ||
    input.width > MAX_CANVAS_DIM
  ) {
    errors.push(`Canvas width must be an integer between ${MIN_CANVAS_DIM} and ${MAX_CANVAS_DIM} px.`);
  }
  if (
    !Number.isInteger(input.height) ||
    input.height < MIN_CANVAS_DIM ||
    input.height > MAX_CANVAS_DIM
  ) {
    errors.push(`Canvas height must be an integer between ${MIN_CANVAS_DIM} and ${MAX_CANVAS_DIM} px.`);
  }
  if (!Number.isFinite(input.fps) || input.fps < MIN_FPS || input.fps > MAX_FPS) {
    errors.push(`Frame rate must be between ${MIN_FPS} and ${MAX_FPS} FPS.`);
  }
  if (
    !Number.isInteger(input.totalFrames) ||
    input.totalFrames < MIN_TOTAL_FRAMES ||
    input.totalFrames > MAX_TOTAL_FRAMES
  ) {
    errors.push(`Total frames must be an integer between ${MIN_TOTAL_FRAMES} and ${MAX_TOTAL_FRAMES}.`);
  }
  if (!isValidHexColor(input.backgroundColor)) {
    errors.push('Background color must be a valid #RRGGBB hex value.');
  }

  return errors.length === 0
    ? { valid: true, errors: [] }
    : { valid: false, code: 'VALIDATION_ERROR', errors };
}

function validateAssetGroup(
  assets: unknown,
  label: string,
  seenIds: Set<string>,
  errors: string[],
): void {
  if (!Array.isArray(assets)) {
    errors.push(`Asset manifest group "${label}" must be an array.`);
    return;
  }
  for (const raw of assets) {
    const asset = raw as Partial<AssetReference>;
    if (!asset || typeof asset !== 'object') {
      errors.push(`Asset entry in "${label}" is malformed.`);
      continue;
    }
    if (typeof asset.id !== 'string' || !isSafeId(asset.id)) {
      errors.push(`Asset in "${label}" has an invalid identifier.`);
    } else if (seenIds.has(asset.id)) {
      errors.push(`Duplicate asset identifier "${asset.id}" detected.`);
    } else {
      seenIds.add(asset.id);
    }
    if (typeof asset.relativePath !== 'string') {
      errors.push(`Asset "${asset.id ?? 'unknown'}" is missing a relativePath.`);
    } else {
      const pathErr = validateRelativeAssetPath(asset.relativePath);
      if (pathErr) {
        errors.push(`Asset "${asset.id ?? 'unknown'}": ${pathErr}`);
      }
    }
  }
}

export function validateProjectDocument(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      code: 'MALFORMED_DOCUMENT',
      errors: ['Project file must contain a valid JSON object.'],
    };
  }

  const doc = raw as Partial<ProjectDocument>;
  const errors: string[] = [];

  if (doc.format !== PROJECT_FORMAT_ID) {
    return {
      valid: false,
      code: 'MALFORMED_DOCUMENT',
      errors: [`Unrecognized project format identifier. Expected "${PROJECT_FORMAT_ID}".`],
    };
  }

  if (doc.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    return {
      valid: false,
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      errors: [
        `Unsupported project schema version (${String(doc.schemaVersion)}). MotionForge Studio supports schema v${CURRENT_SCHEMA_VERSION}.`,
      ],
    };
  }

  if (typeof doc.id !== 'string' || !isSafeId(doc.id)) {
    errors.push('Project ID is empty or malformed.');
  }

  if (!doc.metadata || typeof doc.metadata !== 'object') {
    errors.push('Project metadata block is missing.');
  } else {
    const name = typeof doc.metadata.name === 'string' ? doc.metadata.name.trim() : '';
    if (name.length === 0 || name.length > MAX_NAME_LEN) {
      errors.push(`Project name must be between 1 and ${MAX_NAME_LEN} characters.`);
    }
    if (
      typeof doc.metadata.description !== 'string' ||
      doc.metadata.description.length > MAX_DESCRIPTION_LEN
    ) {
      errors.push(`Project description must be a string up to ${MAX_DESCRIPTION_LEN} characters.`);
    }
  }

  if (!doc.settings || typeof doc.settings !== 'object') {
    errors.push('Canvas settings block is missing.');
  } else {
    const { width, height, fps, totalFrames, backgroundColor } = doc.settings;
    if (!Number.isInteger(width) || width < MIN_CANVAS_DIM || width > MAX_CANVAS_DIM) {
      errors.push(`Canvas width must be between ${MIN_CANVAS_DIM} and ${MAX_CANVAS_DIM} px.`);
    }
    if (!Number.isInteger(height) || height < MIN_CANVAS_DIM || height > MAX_CANVAS_DIM) {
      errors.push(`Canvas height must be between ${MIN_CANVAS_DIM} and ${MAX_CANVAS_DIM} px.`);
    }
    if (!Number.isFinite(fps) || fps < MIN_FPS || fps > MAX_FPS) {
      errors.push(`Frame rate must be between ${MIN_FPS} and ${MAX_FPS} FPS.`);
    }
    if (
      !Number.isInteger(totalFrames) ||
      totalFrames < MIN_TOTAL_FRAMES ||
      totalFrames > MAX_TOTAL_FRAMES
    ) {
      errors.push(`Total frames must be between ${MIN_TOTAL_FRAMES} and ${MAX_TOTAL_FRAMES}.`);
    }
    if (typeof backgroundColor !== 'string' || !isValidHexColor(backgroundColor)) {
      errors.push('Background color must be a valid #RRGGBB hex string.');
    }
  }

  if (!Array.isArray(doc.scenes) || doc.scenes.length === 0 || doc.scenes.length > MAX_SCENES) {
    errors.push(`Project must contain between 1 and ${MAX_SCENES} scenes.`);
  } else {
    const sceneIds = new Set<string>();
    let activeFound = false;

    for (const scene of doc.scenes) {
      if (!scene || typeof scene !== 'object' || typeof scene.id !== 'string' || !isSafeId(scene.id)) {
        errors.push('Scene entry has an invalid or missing ID.');
        continue;
      }
      if (sceneIds.has(scene.id)) {
        errors.push(`Duplicate scene ID "${scene.id}".`);
      }
      sceneIds.add(scene.id);
      if (scene.id === doc.activeSceneId) {
        activeFound = true;
      }
      if (!Array.isArray(scene.layers) || scene.layers.length > MAX_LAYERS_PER_SCENE) {
        errors.push(`Scene "${scene.name ?? scene.id}" has an invalid layer list.`);
        continue;
      }
      const layerIds = new Set<string>();
      for (const layer of scene.layers) {
        if (!layer || typeof layer !== 'object' || typeof layer.id !== 'string' || !isSafeId(layer.id)) {
          errors.push(`Scene "${scene.name}" contains a layer with an invalid ID.`);
          continue;
        }
        if (layerIds.has(layer.id)) {
          errors.push(`Duplicate layer ID "${layer.id}" in scene "${scene.name}".`);
        }
        layerIds.add(layer.id);
        if (!Number.isFinite(layer.opacity) || layer.opacity < 0 || layer.opacity > 1) {
          errors.push(`Layer "${layer.name}" opacity must be between 0 and 1.`);
        }
        if (
          layer.colorTag !== undefined &&
          layer.colorTag !== null &&
          (typeof layer.colorTag !== 'string' || !isValidHexColor(layer.colorTag))
        ) {
          errors.push(`Layer "${layer.name}" color tag must be a valid #RRGGBB hex string.`);
        }
        if (!Array.isArray(layer.cels)) {
          errors.push(`Layer "${layer.name}" has an invalid cel list.`);
        } else {
          const celIds = new Set<string>();
          for (const cel of layer.cels) {
            if (!cel || typeof cel !== 'object' || typeof cel.id !== 'string' || !isSafeId(cel.id)) {
              errors.push(`Layer "${layer.name}" contains a cel with an invalid ID.`);
              continue;
            }
            if (celIds.has(cel.id)) {
              errors.push(`Duplicate cel ID "${cel.id}" in layer "${layer.name}".`);
            }
            celIds.add(cel.id);
            if (
              !Number.isInteger(cel.frameIndex) ||
              cel.frameIndex < MIN_TOTAL_FRAMES ||
              cel.frameIndex > MAX_TOTAL_FRAMES
            ) {
              errors.push(`Cel "${cel.id}" has an out-of-bounds frame index.`);
            }
            if (
              !Number.isInteger(cel.durationFrames) ||
              cel.durationFrames < MIN_TOTAL_FRAMES ||
              cel.durationFrames > MAX_TOTAL_FRAMES
            ) {
              errors.push(`Cel "${cel.id}" must have a duration of at least 1 frame.`);
            }
            if (
              cel.imageDataUrl !== undefined &&
              cel.imageDataUrl !== null &&
              !isValidPngDataUrl(cel.imageDataUrl, MAX_CEL_IMAGE_DATA_BYTES)
            ) {
              errors.push(`Cel "${cel.id}" contains invalid or unsupported embedded image data.`);
            }
            if (
              cel.marker !== undefined &&
              cel.marker !== 'none' &&
              cel.marker !== 'key' &&
              cel.marker !== 'breakdown' &&
              cel.marker !== 'inbetween'
            ) {
              errors.push(`Cel "${cel.id}" has an unrecognized animation marker.`);
            }
            if (cel.vectorShapes !== undefined) {
              if (!Array.isArray(cel.vectorShapes) || cel.vectorShapes.length > MAX_VECTOR_SHAPES_PER_CEL) {
                errors.push(`Cel "${cel.id}" contains an invalid or oversized vector shape list.`);
              } else {
                const shapeIds = new Set<string>();
                for (const shape of cel.vectorShapes) {
                  if (!shape || typeof shape !== 'object' || typeof shape.id !== 'string' || !isSafeId(shape.id)) {
                    errors.push(`Cel "${cel.id}" contains a vector shape with an invalid ID.`);
                    continue;
                  }
                  if (shapeIds.has(shape.id)) {
                    errors.push(`Duplicate vector shape ID "${shape.id}" in cel "${cel.id}".`);
                  }
                  shapeIds.add(shape.id);
                  if (!Array.isArray(shape.nodes) || shape.nodes.length > MAX_VECTOR_NODES_PER_SHAPE) {
                    errors.push(`Vector shape "${shape.id}" has invalid node count.`);
                  } else {
                    for (const node of shape.nodes) {
                      if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) {
                        errors.push(`Vector shape "${shape.id}" contains non-finite node coordinates.`);
                        break;
                      }
                      if (node.inHandle && (!Number.isFinite(node.inHandle.x) || !Number.isFinite(node.inHandle.y))) {
                        errors.push(`Vector shape "${shape.id}" contains invalid handle coordinates.`);
                        break;
                      }
                      if (node.outHandle && (!Number.isFinite(node.outHandle.x) || !Number.isFinite(node.outHandle.y))) {
                        errors.push(`Vector shape "${shape.id}" contains invalid handle coordinates.`);
                        break;
                      }
                    }
                  }
                  if (
                    shape.kind !== 'path' &&
                    shape.kind !== 'rect' &&
                    shape.kind !== 'ellipse' &&
                    shape.kind !== 'polygon' &&
                    shape.kind !== 'line'
                  ) {
                    errors.push(`Vector shape "${shape.id}" has an unsupported kind.`);
                  }
                  if (shape.subLayer !== 'line-art' && shape.subLayer !== 'color-art') {
                    errors.push(`Vector shape "${shape.id}" has an invalid vector sub-layer.`);
                  }
                  if (shape.strokeColor !== null && (typeof shape.strokeColor !== 'string' || !isValidHexColor(shape.strokeColor))) {
                    errors.push(`Vector shape "${shape.id}" has an invalid stroke color.`);
                  }
                  if (shape.fillColor !== null && (typeof shape.fillColor !== 'string' || !isValidHexColor(shape.fillColor))) {
                    errors.push(`Vector shape "${shape.id}" has an invalid fill color.`);
                  }
                  if (!Number.isFinite(shape.strokeWidth) || shape.strokeWidth < 0 || shape.strokeWidth > 500) {
                    errors.push(`Vector shape "${shape.id}" stroke width is out of range.`);
                  }
                  if (!Number.isFinite(shape.opacity) || shape.opacity < 0 || shape.opacity > 1) {
                    errors.push(`Vector shape "${shape.id}" opacity must be between 0 and 1.`);
                  }
                }
              }
            }
          }
        }
        if (Array.isArray(layer.keyframeTracks)) {
          const validProps = new Set(['positionX', 'positionY', 'scaleX', 'scaleY', 'rotation', 'opacity']);
          for (const track of layer.keyframeTracks) {
            if (!track || typeof track.property !== 'string' || !validProps.has(track.property)) {
              errors.push(`Layer "${layer.name}" contains an unsupported keyframe property.`);
              continue;
            }
            if (!Array.isArray(track.keyframes) || track.keyframes.length > MAX_KEYFRAMES_PER_TRACK) {
              errors.push(`Track "${track.property}" in layer "${layer.name}" has invalid keyframes.`);
              continue;
            }
            for (const kf of track.keyframes) {
              if (!kf || typeof kf.id !== 'string' || !isSafeId(kf.id)) {
                errors.push(`Track "${track.property}" contains a keyframe with an invalid ID.`);
              }
              if (!Number.isInteger(kf.frameIndex) || kf.frameIndex < MIN_TOTAL_FRAMES || kf.frameIndex > MAX_TOTAL_FRAMES) {
                errors.push(`Keyframe "${kf?.id ?? 'unknown'}" has an out-of-bounds frame index.`);
              }
              if (!Number.isFinite(kf.value) || kf.value < -10000 || kf.value > 10000) {
                errors.push(`Keyframe "${kf?.id ?? 'unknown'}" value is out of range.`);
              }
              const rawEasing = typeof kf.easing === 'string' ? kf.easing.trim() : '';
              const cbMatch = /^cubic-bezier\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)$/.exec(
                rawEasing,
              );
              const isPreset = ['linear', 'hold', 'ease-in', 'ease-out', 'ease-in-out'].includes(rawEasing);
              const isValidCb =
                cbMatch !== null &&
                (() => {
                  const x1 = Number(cbMatch[1]);
                  const y1 = Number(cbMatch[2]);
                  const x2 = Number(cbMatch[3]);
                  const y2 = Number(cbMatch[4]);
                  return (
                    Number.isFinite(x1) &&
                    Number.isFinite(y1) &&
                    Number.isFinite(x2) &&
                    Number.isFinite(y2) &&
                    x1 >= 0 &&
                    x1 <= 1 &&
                    x2 >= 0 &&
                    x2 <= 1 &&
                    y1 >= -2 &&
                    y1 <= 3 &&
                    y2 >= -2 &&
                    y2 <= 3
                  );
                })();
              if (!isPreset && !isValidCb) {
                errors.push(`Keyframe "${kf?.id ?? 'unknown'}" contains an invalid easing curve.`);
              }
            }
          }
        }
      }
    }

    if (!activeFound) {
      errors.push('Active scene ID does not match any scene in the project.');
    }
  }

  if (!doc.assets || typeof doc.assets !== 'object') {
    errors.push('Asset manifest block is missing.');
  } else {
    const seenAssetIds = new Set<string>();
    validateAssetGroup(doc.assets.rasterAssets, 'rasterAssets', seenAssetIds, errors);
    validateAssetGroup(doc.assets.vectorAssets, 'vectorAssets', seenAssetIds, errors);
    validateAssetGroup(doc.assets.audioAssets, 'audioAssets', seenAssetIds, errors);
  }

  return errors.length === 0
    ? { valid: true, errors: [] }
    : { valid: false, code: 'VALIDATION_ERROR', errors };
}

export function createProjectDocument(input: CreateProjectInput): ProjectDocument {
  const check = validateCreateProjectInput(input);
  if (!check.valid) {
    throw new Error(check.errors.join(' '));
  }

  const now = new Date().toISOString();
  const projectId = generateId('proj');
  const sceneId = generateId('scene');
  const layerId = generateId('layer');
  const celId = generateId('cel');

  return {
    format: PROJECT_FORMAT_ID,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    id: projectId,
    metadata: {
      name: input.name.trim(),
      author: (input.author ?? '').trim(),
      description: (input.description ?? '').trim(),
      createdAt: now,
      updatedAt: now,
      tags: [],
    },
    settings: {
      width: input.width,
      height: input.height,
      fps: input.fps,
      backgroundColor: input.backgroundColor.toUpperCase(),
      backgroundTransparent: input.backgroundTransparent,
      colorSpace: 'sRGB',
      totalFrames: input.totalFrames,
    },
    activeSceneId: sceneId,
    scenes: [
      {
        id: sceneId,
        name: 'Scene 1',
        durationFrames: input.totalFrames,
        layers: [
          {
            id: layerId,
            name: 'Layer 1',
            kind: 'raster',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'normal',
            parentId: null,
            cels: [
              {
                id: celId,
                frameIndex: 1,
                durationFrames: 1,
                assetId: null,
              },
            ],
            keyframeTracks: [],
          },
        ],
        camera: {
          x: 0,
          y: 0,
          zoom: 1,
          rotationDegrees: 0,
        },
      },
    ],
    timeline: {
      currentFrame: 1,
      zoomPxPerFrame: 22,
      activeLayerId: layerId,
    },
    assets: {
      rasterAssets: [],
      vectorAssets: [],
      audioAssets: [],
    },
  };
}

export function parseAndValidateProjectJson(rawText: string): {
  document?: ProjectDocument;
  error?: { code: string; message: string };
} {
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize > MAX_PROJECT_FILE_BYTES) {
    return {
      error: {
        code: 'FILE_TOO_LARGE',
        message: `Project file exceeds maximum supported size (${MAX_PROJECT_FILE_BYTES} bytes).`,
      },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Syntax error';
    return {
      error: {
        code: 'MALFORMED_DOCUMENT',
        message: `Invalid project JSON: ${detail}`,
      },
    };
  }

  const validation = validateProjectDocument(parsed);
  if (!validation.valid) {
    return {
      error: {
        code: validation.code ?? 'VALIDATION_ERROR',
        message: validation.errors.join(' '),
      },
    };
  }

  return { document: parsed as ProjectDocument };
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned : 'untitled_project';
}

export function formatTimecode(frame: number, fps: number): string {
  const safeFps = Math.max(1, Math.round(fps));
  const zeroBased = Math.max(0, Math.floor(frame) - 1);
  const totalSeconds = Math.floor(zeroBased / safeFps);
  const remFrames = zeroBased % safeFps;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}:${String(remFrames).padStart(2, '0')}`;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}
