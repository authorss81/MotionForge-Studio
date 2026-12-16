import type {
  KeyframeDocument,
  KeyframeTrack,
  LayerDocument,
  ProjectDocument,
} from '../types/project';
import { getActiveScene } from './layerOps';
import { MAX_TOTAL_FRAMES, MIN_TOTAL_FRAMES, generateId } from './projectValidation';

export type AnimatableProperty =
  | 'positionX'
  | 'positionY'
  | 'scaleX'
  | 'scaleY'
  | 'rotation'
  | 'opacity';

export const ANIMATABLE_PROPERTIES: readonly AnimatableProperty[] = [
  'positionX',
  'positionY',
  'scaleX',
  'scaleY',
  'rotation',
  'opacity',
] as const;

export interface PropertyMeta {
  id: AnimatableProperty;
  label: string;
  shortLabel: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export const PROPERTY_METADATA: Record<AnimatableProperty, PropertyMeta> = {
  positionX: {
    id: 'positionX',
    label: 'Position X',
    shortLabel: 'Pos X',
    unit: 'px',
    min: -4000,
    max: 4000,
    step: 1,
    defaultValue: 0,
  },
  positionY: {
    id: 'positionY',
    label: 'Position Y',
    shortLabel: 'Pos Y',
    unit: 'px',
    min: -4000,
    max: 4000,
    step: 1,
    defaultValue: 0,
  },
  scaleX: {
    id: 'scaleX',
    label: 'Scale X',
    shortLabel: 'Scale X',
    unit: '%',
    min: 5,
    max: 500,
    step: 1,
    defaultValue: 100,
  },
  scaleY: {
    id: 'scaleY',
    label: 'Scale Y',
    shortLabel: 'Scale Y',
    unit: '%',
    min: 5,
    max: 500,
    step: 1,
    defaultValue: 100,
  },
  rotation: {
    id: 'rotation',
    label: 'Rotation',
    shortLabel: 'Rot',
    unit: '°',
    min: -1440,
    max: 1440,
    step: 1,
    defaultValue: 0,
  },
  opacity: {
    id: 'opacity',
    label: 'Layer Opacity',
    shortLabel: 'Opacity',
    unit: '%',
    min: 0,
    max: 100,
    step: 1,
    defaultValue: 100,
  },
};

export interface EasingPreset {
  id: string;
  label: string;
  value: string;
  points: [number, number, number, number] | null;
}

export const EASING_PRESETS: readonly EasingPreset[] = [
  { id: 'linear', label: 'Linear', value: 'linear', points: [0, 0, 1, 1] },
  { id: 'hold', label: 'Hold', value: 'hold', points: null },
  { id: 'ease-in', label: 'Ease In', value: 'ease-in', points: [0.42, 0, 1, 1] },
  { id: 'ease-out', label: 'Ease Out', value: 'ease-out', points: [0, 0, 0.58, 1] },
  { id: 'ease-in-out', label: 'In-Out', value: 'ease-in-out', points: [0.42, 0, 0.58, 1] },
  {
    id: 'snappy',
    label: 'Snappy',
    value: 'cubic-bezier(0.22,1,0.36,1)',
    points: [0.22, 1, 0.36, 1],
  },
  {
    id: 'overshoot',
    label: 'Bounce',
    value: 'cubic-bezier(0.34,1.45,0.64,1)',
    points: [0.34, 1.45, 0.64, 1],
  },
];

export interface EvaluatedLayerTransform {
  positionX: number;
  positionY: number;
  scaleX: number; // stored in percentage units (100 = 1.0x)
  scaleY: number;
  rotation: number; // degrees
  opacity: number; // percentage units (0..100)
  hasKeyframes: boolean;
}

const CUBIC_BEZIER_RE =
  /^cubic-bezier\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)$/;

const NAMED_EASINGS = new Set(['linear', 'hold', 'ease-in', 'ease-out', 'ease-in-out']);

export function isAnimatableProperty(value: string): value is AnimatableProperty {
  return (ANIMATABLE_PROPERTIES as readonly string[]).includes(value);
}

export function clampPropertyValue(property: AnimatableProperty, value: number): number {
  const meta = PROPERTY_METADATA[property];
  if (!Number.isFinite(value)) {
    return meta.defaultValue;
  }
  const clamped = Math.min(meta.max, Math.max(meta.min, value));
  return Number(clamped.toFixed(3));
}

export function parseCubicBezier(easing: string): [number, number, number, number] | null {
  if (typeof easing !== 'string') return null;
  const trimmed = easing.trim();
  if (trimmed === 'linear') return [0, 0, 1, 1];
  if (trimmed === 'ease-in') return [0.42, 0, 1, 1];
  if (trimmed === 'ease-out') return [0, 0, 0.58, 1];
  if (trimmed === 'ease-in-out') return [0.42, 0, 0.58, 1];

  const match = CUBIC_BEZIER_RE.exec(trimmed);
  if (!match) return null;
  const x1 = Number(match[1]);
  const y1 = Number(match[2]);
  const x2 = Number(match[3]);
  const y2 = Number(match[4]);
  if (
    !Number.isFinite(x1) ||
    !Number.isFinite(y1) ||
    !Number.isFinite(x2) ||
    !Number.isFinite(y2)
  ) {
    return null;
  }
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1 || y1 < -2 || y1 > 3 || y2 < -2 || y2 > 3) {
    return null;
  }
  return [x1, y1, x2, y2];
}

export function isValidEasingString(easing: string): boolean {
  if (typeof easing !== 'string' || easing.length === 0 || easing.length > 64) {
    return false;
  }
  const trimmed = easing.trim();
  if (NAMED_EASINGS.has(trimmed)) {
    return true;
  }
  return parseCubicBezier(trimmed) !== null;
}

export function formatCubicBezier(x1: number, y1: number, x2: number, y2: number): string {
  const cx1 = Number(Math.min(1, Math.max(0, x1)).toFixed(2));
  const cy1 = Number(Math.min(3, Math.max(-2, y1)).toFixed(2));
  const cx2 = Number(Math.min(1, Math.max(0, x2)).toFixed(2));
  const cy2 = Number(Math.min(3, Math.max(-2, y2)).toFixed(2));
  return `cubic-bezier(${cx1},${cy1},${cx2},${cy2})`;
}

function sampleBezierAxis(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function sampleBezierDerivative(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

/**
 * Deterministic high-precision cubic-bezier solver using Newton-Raphson with
 * guaranteed bisection fallback for steep/flat control points.
 */
export function evaluateCubicBezier(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  if (x1 === y1 && x2 === y2) return t;

  let u = t;
  for (let i = 0; i < 6; i += 1) {
    const xErr = sampleBezierAxis(u, x1, x2) - t;
    if (Math.abs(xErr) < 1e-6) {
      return sampleBezierAxis(u, y1, y2);
    }
    const dx = sampleBezierDerivative(u, x1, x2);
    if (Math.abs(dx) < 1e-6) {
      break;
    }
    u -= xErr / dx;
    if (u < 0 || u > 1) {
      break;
    }
  }

  // Monotonic binary search fallback guarantees exact convergence in [0, 1]
  let lo = 0;
  let hi = 1;
  u = t;
  for (let i = 0; i < 20; i += 1) {
    const x = sampleBezierAxis(u, x1, x2);
    if (Math.abs(x - t) < 1e-6) {
      break;
    }
    if (x < t) {
      lo = u;
    } else {
      hi = u;
    }
    u = (lo + hi) * 0.5;
  }

  return sampleBezierAxis(u, y1, y2);
}

/**
 * Evaluates normalized progress t in [0, 1] through any supported easing curve.
 */
export function evaluateEasing(t: number, easing: string): number {
  if (!Number.isFinite(t)) return 0;
  const clamped = Math.min(1, Math.max(0, t));
  const mode = typeof easing === 'string' ? easing.trim() : 'linear';

  if (mode === 'hold') {
    return clamped >= 1 ? 1 : 0;
  }
  if (mode === 'linear') {
    return clamped;
  }
  const pts = parseCubicBezier(mode);
  if (!pts) {
    return clamped;
  }
  return evaluateCubicBezier(clamped, pts[0], pts[1], pts[2], pts[3]);
}

export function getTrackForProperty(
  layer: LayerDocument | null,
  property: AnimatableProperty,
): KeyframeTrack | null {
  if (!layer) return null;
  return layer.keyframeTracks.find((t) => t.property === property) ?? null;
}

export function getKeyframeAtFrame(
  layer: LayerDocument | null,
  property: AnimatableProperty,
  frame: number,
): KeyframeDocument | null {
  const track = getTrackForProperty(layer, property);
  if (!track) return null;
  return track.keyframes.find((k) => k.frameIndex === frame) ?? null;
}

export function getLayerKeyframedFrames(layer: LayerDocument | null): number[] {
  if (!layer || layer.keyframeTracks.length === 0) return [];
  const frames = new Set<number>();
  for (const track of layer.keyframeTracks) {
    for (const kf of track.keyframes) {
      frames.add(kf.frameIndex);
    }
  }
  return Array.from(frames).sort((a, b) => a - b);
}

export function evaluateTrackAtFrame(
  track: KeyframeTrack | null | undefined,
  frame: number,
  defaultValue: number,
): number {
  if (!track || track.keyframes.length === 0) {
    return defaultValue;
  }
  const sorted = [...track.keyframes].sort((a, b) => a.frameIndex - b.frameIndex);
  const first = sorted[0]!;
  if (frame <= first.frameIndex) {
    return first.value;
  }
  const last = sorted[sorted.length - 1]!;
  if (frame >= last.frameIndex) {
    return last.value;
  }

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (frame === a.frameIndex) return a.value;
    if (frame === b.frameIndex) return b.value;
    if (frame > a.frameIndex && frame < b.frameIndex) {
      const span = b.frameIndex - a.frameIndex;
      if (span <= 0) return a.value;
      const rawT = (frame - a.frameIndex) / span;
      const easedT = evaluateEasing(rawT, a.easing);
      return a.value + (b.value - a.value) * easedT;
    }
  }
  return defaultValue;
}

export function evaluateLayerTransformAtFrame(
  layer: LayerDocument,
  frame: number,
): EvaluatedLayerTransform {
  const hasKeyframes = layer.keyframeTracks.some((t) => t.keyframes.length > 0);
  if (!hasKeyframes) {
    return {
      positionX: 0,
      positionY: 0,
      scaleX: 100,
      scaleY: 100,
      rotation: 0,
      opacity: 100,
      hasKeyframes: false,
    };
  }

  const evalProp = (prop: AnimatableProperty): number => {
    const track = layer.keyframeTracks.find((t) => t.property === prop);
    return clampPropertyValue(prop, evaluateTrackAtFrame(track, frame, PROPERTY_METADATA[prop].defaultValue));
  };

  return {
    positionX: evalProp('positionX'),
    positionY: evalProp('positionY'),
    scaleX: evalProp('scaleX'),
    scaleY: evalProp('scaleY'),
    rotation: evalProp('rotation'),
    opacity: evalProp('opacity'),
    hasKeyframes: true,
  };
}

function updateLayerKeyframeTracks(
  doc: ProjectDocument,
  layerId: string,
  updater: (tracks: KeyframeTrack[]) => KeyframeTrack[],
): ProjectDocument {
  const activeScene = getActiveScene(doc);
  return {
    ...doc,
    scenes: doc.scenes.map((scene) => {
      if (scene.id !== activeScene.id) return scene;
      return {
        ...scene,
        layers: scene.layers.map((layer) => {
          if (layer.id !== layerId) return layer;
          return {
            ...layer,
            keyframeTracks: updater(layer.keyframeTracks),
          };
        }),
      };
    }),
  };
}

export function setLayerKeyframe(
  doc: ProjectDocument,
  layerId: string,
  property: AnimatableProperty,
  frameIndex: number,
  value: number,
  easing?: string,
): ProjectDocument {
  const clampedFrame = Math.max(
    MIN_TOTAL_FRAMES,
    Math.min(Math.min(MAX_TOTAL_FRAMES, doc.settings.totalFrames), Math.floor(frameIndex)),
  );
  const safeValue = clampPropertyValue(property, value);
  const safeEasing = easing && isValidEasingString(easing) ? easing.trim() : undefined;

  return updateLayerKeyframeTracks(doc, layerId, (tracks) => {
    const existingTrack = tracks.find((t) => t.property === property);
    if (!existingTrack) {
      const nextKf: KeyframeDocument = {
        id: generateId('kf'),
        frameIndex: clampedFrame,
        value: safeValue,
        easing: safeEasing ?? 'ease-in-out',
      };
      return [...tracks, { property, keyframes: [nextKf] }];
    }

    const exists = existingTrack.keyframes.find((k) => k.frameIndex === clampedFrame);
    const nextKeyframes = exists
      ? existingTrack.keyframes.map((k) =>
          k.frameIndex === clampedFrame
            ? { ...k, value: safeValue, easing: safeEasing ?? k.easing }
            : k,
        )
      : [
          ...existingTrack.keyframes,
          {
            id: generateId('kf'),
            frameIndex: clampedFrame,
            value: safeValue,
            easing: safeEasing ?? 'ease-in-out',
          },
        ].sort((a, b) => a.frameIndex - b.frameIndex);

    return tracks.map((t) =>
      t.property === property ? { ...t, keyframes: nextKeyframes } : t,
    );
  });
}

export function deleteLayerKeyframe(
  doc: ProjectDocument,
  layerId: string,
  property: AnimatableProperty,
  frameIndex: number,
): ProjectDocument {
  return updateLayerKeyframeTracks(doc, layerId, (tracks) =>
    tracks
      .map((t) =>
        t.property === property
          ? { ...t, keyframes: t.keyframes.filter((k) => k.frameIndex !== frameIndex) }
          : t,
      )
      .filter((t) => t.keyframes.length > 0),
  );
}

export function deleteAllLayerKeyframesAtFrame(
  doc: ProjectDocument,
  layerId: string,
  frameIndex: number,
): ProjectDocument {
  return updateLayerKeyframeTracks(doc, layerId, (tracks) =>
    tracks
      .map((t) => ({
        ...t,
        keyframes: t.keyframes.filter((k) => k.frameIndex !== frameIndex),
      }))
      .filter((t) => t.keyframes.length > 0),
  );
}

export function moveLayerKeyframe(
  doc: ProjectDocument,
  layerId: string,
  property: AnimatableProperty,
  fromFrame: number,
  toFrame: number,
): ProjectDocument {
  const clampedTo = Math.max(
    MIN_TOTAL_FRAMES,
    Math.min(Math.min(MAX_TOTAL_FRAMES, doc.settings.totalFrames), Math.floor(toFrame)),
  );
  if (fromFrame === clampedTo) return doc;

  return updateLayerKeyframeTracks(doc, layerId, (tracks) =>
    tracks.map((t) => {
      if (t.property !== property) return t;
      const source = t.keyframes.find((k) => k.frameIndex === fromFrame);
      if (!source) return t;
      const filtered = t.keyframes.filter(
        (k) => k.frameIndex !== fromFrame && k.frameIndex !== clampedTo,
      );
      return {
        ...t,
        keyframes: [...filtered, { ...source, frameIndex: clampedTo }].sort(
          (a, b) => a.frameIndex - b.frameIndex,
        ),
      };
    }),
  );
}

export function duplicateLayerKeyframe(
  doc: ProjectDocument,
  layerId: string,
  property: AnimatableProperty,
  fromFrame: number,
  toFrame: number,
): ProjectDocument {
  const clampedTo = Math.max(
    MIN_TOTAL_FRAMES,
    Math.min(Math.min(MAX_TOTAL_FRAMES, doc.settings.totalFrames), Math.floor(toFrame)),
  );
  if (fromFrame === clampedTo) return doc;

  return updateLayerKeyframeTracks(doc, layerId, (tracks) =>
    tracks.map((t) => {
      if (t.property !== property) return t;
      const source = t.keyframes.find((k) => k.frameIndex === fromFrame);
      if (!source) return t;
      const filtered = t.keyframes.filter((k) => k.frameIndex !== clampedTo);
      return {
        ...t,
        keyframes: [
          ...filtered,
          { ...source, id: generateId('kf'), frameIndex: clampedTo },
        ].sort((a, b) => a.frameIndex - b.frameIndex),
      };
    }),
  );
}

export function setKeyframeEasing(
  doc: ProjectDocument,
  layerId: string,
  property: AnimatableProperty,
  frameIndex: number,
  easing: string,
): ProjectDocument {
  if (!isValidEasingString(easing)) {
    return doc;
  }
  const clean = easing.trim();
  return updateLayerKeyframeTracks(doc, layerId, (tracks) =>
    tracks.map((t) => {
      if (t.property !== property) return t;
      return {
        ...t,
        keyframes: t.keyframes.map((k) =>
          k.frameIndex === frameIndex ? { ...k, easing: clean } : k,
        ),
      };
    }),
  );
}

export function setAllKeyframesEasingAtFrame(
  doc: ProjectDocument,
  layerId: string,
  frameIndex: number,
  easing: string,
): ProjectDocument {
  if (!isValidEasingString(easing)) {
    return doc;
  }
  const clean = easing.trim();
  return updateLayerKeyframeTracks(doc, layerId, (tracks) =>
    tracks.map((t) => ({
      ...t,
      keyframes: t.keyframes.map((k) =>
        k.frameIndex === frameIndex ? { ...k, easing: clean } : k,
      ),
    })),
  );
}

export function isIdentityTransform(transform: EvaluatedLayerTransform): boolean {
  return (
    Math.abs(transform.positionX) < 0.01 &&
    Math.abs(transform.positionY) < 0.01 &&
    Math.abs(transform.scaleX - 100) < 0.01 &&
    Math.abs(transform.scaleY - 100) < 0.01 &&
    Math.abs(transform.rotation) < 0.01 &&
    Math.abs(transform.opacity - 100) < 0.01
  );
}
