export const PROJECT_FORMAT_ID = 'motionforge-project' as const;
export const CURRENT_SCHEMA_VERSION = 1 as const;
export const APP_VERSION = '0.1.0' as const;
export const PROJECT_FILE_EXTENSION = 'mfproj' as const;

export type LayerKind = 'raster' | 'vector' | 'group' | 'audio';
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';
export type CelMarker = 'none' | 'key' | 'breakdown' | 'inbetween';

export interface ProjectMetadata {
  name: string;
  author: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
}

export interface CanvasSettings {
  width: number;
  height: number;
  fps: number;
  backgroundColor: string;
  backgroundTransparent: boolean;
  colorSpace: string;
  totalFrames: number;
}

export type VectorSubLayer = 'line-art' | 'color-art';
export type VectorShapeKind = 'path' | 'rect' | 'ellipse' | 'line' | 'polygon';

export interface VectorPoint {
  x: number;
  y: number;
}

export interface VectorNode {
  x: number;
  y: number;
  inHandle?: VectorPoint | null;
  outHandle?: VectorPoint | null;
}

export interface VectorShape {
  id: string;
  kind: VectorShapeKind;
  subLayer: VectorSubLayer;
  groupId?: string | null;
  nodes: VectorNode[];
  closed: boolean;
  strokeColor: string | null;
  strokeWidth: number;
  fillColor: string | null;
  opacity: number;
}

export interface CelDocument {
  id: string;
  frameIndex: number;
  durationFrames: number;
  assetId: string | null;
  imageDataUrl?: string | null;
  marker?: CelMarker;
  vectorShapes?: VectorShape[];
}

export interface KeyframeDocument {
  id: string;
  frameIndex: number;
  value: number;
  easing: string;
}

export interface KeyframeTrack {
  property: string;
  keyframes: KeyframeDocument[];
}

export interface LayerDocument {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: BlendMode;
  alphaLock?: boolean;
  isReference?: boolean;
  colorTag?: string | null;
  parentId: string | null;
  cels: CelDocument[];
  keyframeTracks: KeyframeTrack[];
}

export interface CameraSettings {
  x: number;
  y: number;
  zoom: number;
  rotationDegrees: number;
}

export interface SceneDocument {
  id: string;
  name: string;
  durationFrames: number;
  layers: LayerDocument[];
  camera: CameraSettings;
}

export interface AssetReference {
  id: string;
  name: string;
  kind: string;
  relativePath: string;
  mimeType: string;
  byteSize: number;
  sha256: string | null;
}

export interface AssetManifest {
  rasterAssets: AssetReference[];
  vectorAssets: AssetReference[];
  audioAssets: AssetReference[];
}

export interface TimelineState {
  currentFrame: number;
  zoomPxPerFrame: number;
  activeLayerId: string | null;
}

export interface ProjectDocument {
  format: typeof PROJECT_FORMAT_ID;
  schemaVersion: number;
  appVersion: string;
  id: string;
  metadata: ProjectMetadata;
  settings: CanvasSettings;
  activeSceneId: string;
  scenes: SceneDocument[];
  timeline: TimelineState;
  assets: AssetManifest;
}

export interface CreateProjectInput {
  name: string;
  author?: string;
  description?: string;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  backgroundColor: string;
  backgroundTransparent: boolean;
}

export interface OpenProjectResponse {
  document: ProjectDocument;
  path: string | null;
  byteSize: number;
}

export interface SaveProjectResponse {
  document: ProjectDocument;
  path: string;
  byteSize: number;
  savedAt: string;
}

export interface RecoveryEntry {
  projectId: string;
  projectName: string;
  sourcePath: string | null;
  savedAt: string;
  byteSize: number;
}

export interface RecentProjectEntry {
  id: string;
  name: string;
  path: string;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  layerCount: number;
  updatedAt: string;
  lastOpenedAt: string;
  exists: boolean;
  byteSize: number;
  thumbnailDataUrl?: string | null;
}

export interface RecordRecentProjectInput {
  id: string;
  name: string;
  path: string;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  layerCount: number;
  updatedAt: string;
  byteSize: number;
  thumbnailDataUrl?: string | null;
}

export interface AppInfo {
  name: string;
  version: string;
  schemaVersion: number;
  platform: string;
  runtime: 'tauri' | 'browser';
}

export interface StudioError {
  code: string;
  message: string;
}
