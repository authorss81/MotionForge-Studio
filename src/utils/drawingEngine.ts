import type { BlendMode } from '../types/project';
import { hexToRgbaString } from './colorSystem';
import { generateId } from './projectValidation';

export type StudioToolId =
  | 'brush'
  | 'pencil'
  | 'eraser'
  | 'fill'
  | 'shape'
  | 'vector-pen'
  | 'vector-node'
  | 'vector-intersect-eraser'
  | 'hand'
  | 'select-rect'
  | 'select-lasso'
  | 'eyedropper';

export type DrawableToolId = 'brush' | 'pencil' | 'eraser';
export type PressureCurveMode = 'soft' | 'linear' | 'firm';
export type StabilizerMode = 'weighted' | 'pulled-string';

export interface ToolSettings {
  tool: StudioToolId;
  size: number;
  opacity: number;
  color: string;
  secondaryColor: string;
  smoothing: number;
  stabilizerMode: StabilizerMode;
  stringLength: number;
  taperAmount: number;
  hardness: number;
  spacing: number;
  pressureSensitivity: boolean;
  pressureCurve: PressureCurveMode;
  sizeDynamics: number;
  opacityDynamics: number;
  activePresetId: string;
}

export interface BrushPreset {
  id: string;
  name: string;
  tool: DrawableToolId;
  builtIn: boolean;
  size: number;
  opacity: number;
  smoothing: number;
  stabilizerMode: StabilizerMode;
  stringLength: number;
  taperAmount: number;
  hardness: number;
  spacing: number;
  pressureSensitivity: boolean;
  pressureCurve: PressureCurveMode;
  sizeDynamics: number;
  opacityDynamics: number;
  defaultColor?: string;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

export const MIN_BRUSH_SIZE = 1;
export const MAX_BRUSH_SIZE = 200;
export const MIN_BRUSH_SPACING = 0.05;
export const MAX_BRUSH_SPACING = 1.0;
export const MIN_STRING_LENGTH = 6;
export const MAX_STRING_LENGTH = 60;
export const BRUSH_PRESETS_STORAGE_KEY = 'motionforge_custom_brush_presets_v1';
export const MAX_CUSTOM_BRUSH_PRESETS = 24;
export const MAX_PRESET_NAME_LEN = 36;

export const BUILT_IN_BRUSH_PRESETS: readonly BrushPreset[] = [
  {
    id: 'preset-studio-inker',
    name: 'Studio Inker',
    tool: 'brush',
    builtIn: true,
    size: 10,
    opacity: 1,
    smoothing: 0.42,
    stabilizerMode: 'weighted',
    stringLength: 14,
    taperAmount: 0.35,
    hardness: 0.94,
    spacing: 0.1,
    pressureSensitivity: true,
    pressureCurve: 'linear',
    sizeDynamics: 0.65,
    opacityDynamics: 0.05,
  },
  {
    id: 'preset-tapered-gpen',
    name: 'Tapered G-Pen',
    tool: 'brush',
    builtIn: true,
    size: 8,
    opacity: 1,
    smoothing: 0.36,
    stabilizerMode: 'pulled-string',
    stringLength: 16,
    taperAmount: 0.78,
    hardness: 0.98,
    spacing: 0.08,
    pressureSensitivity: true,
    pressureCurve: 'firm',
    sizeDynamics: 0.85,
    opacityDynamics: 0,
  },
  {
    id: 'preset-rough-blue',
    name: 'Rough Blue Pencil',
    tool: 'pencil',
    builtIn: true,
    size: 5,
    opacity: 0.72,
    smoothing: 0.3,
    stabilizerMode: 'weighted',
    stringLength: 10,
    taperAmount: 0.45,
    hardness: 0.72,
    spacing: 0.11,
    pressureSensitivity: true,
    pressureCurve: 'soft',
    sizeDynamics: 0.5,
    opacityDynamics: 0.4,
    defaultColor: '#2E77F5',
  },
  {
    id: 'preset-graphite-sketch',
    name: 'Graphite Sketch',
    tool: 'pencil',
    builtIn: true,
    size: 4,
    opacity: 0.85,
    smoothing: 0.28,
    stabilizerMode: 'weighted',
    stringLength: 10,
    taperAmount: 0.4,
    hardness: 0.88,
    spacing: 0.12,
    pressureSensitivity: true,
    pressureCurve: 'firm',
    sizeDynamics: 0.45,
    opacityDynamics: 0.4,
  },
  {
    id: 'preset-soft-airbrush',
    name: 'Soft Airbrush',
    tool: 'brush',
    builtIn: true,
    size: 42,
    opacity: 0.42,
    smoothing: 0.35,
    stabilizerMode: 'weighted',
    stringLength: 14,
    taperAmount: 0.1,
    hardness: 0.1,
    spacing: 0.12,
    pressureSensitivity: true,
    pressureCurve: 'soft',
    sizeDynamics: 0.25,
    opacityDynamics: 0.65,
  },
  {
    id: 'preset-felt-marker',
    name: 'Felt Marker',
    tool: 'brush',
    builtIn: true,
    size: 18,
    opacity: 0.86,
    smoothing: 0.48,
    stabilizerMode: 'weighted',
    stringLength: 16,
    taperAmount: 0.15,
    hardness: 0.88,
    spacing: 0.1,
    pressureSensitivity: true,
    pressureCurve: 'linear',
    sizeDynamics: 0.2,
    opacityDynamics: 0.12,
  },
  {
    id: 'preset-calligraphy',
    name: 'Calligraphy Ink',
    tool: 'brush',
    builtIn: true,
    size: 15,
    opacity: 1,
    smoothing: 0.56,
    stabilizerMode: 'pulled-string',
    stringLength: 20,
    taperAmount: 0.72,
    hardness: 0.98,
    spacing: 0.08,
    pressureSensitivity: true,
    pressureCurve: 'firm',
    sizeDynamics: 0.88,
    opacityDynamics: 0,
  },
  {
    id: 'preset-soft-eraser',
    name: 'Soft Eraser',
    tool: 'eraser',
    builtIn: true,
    size: 28,
    opacity: 0.92,
    smoothing: 0.3,
    stabilizerMode: 'weighted',
    stringLength: 12,
    taperAmount: 0,
    hardness: 0.28,
    spacing: 0.14,
    pressureSensitivity: true,
    pressureCurve: 'soft',
    sizeDynamics: 0.25,
    opacityDynamics: 0.35,
  },
];

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  tool: 'brush',
  size: 10,
  opacity: 1,
  color: '#1A1A1A',
  secondaryColor: '#FFFFFF',
  smoothing: 0.42,
  stabilizerMode: 'weighted',
  stringLength: 16,
  taperAmount: 0.35,
  hardness: 0.94,
  spacing: 0.1,
  pressureSensitivity: true,
  pressureCurve: 'linear',
  sizeDynamics: 0.65,
  opacityDynamics: 0.05,
  activePresetId: 'preset-studio-inker',
};

export const STUDIO_INK_SWATCHES: readonly string[] = [
  '#1A1A1A',
  '#FFFFFF',
  '#3B78FF',
  '#D94141',
  '#E5A93B',
  '#2E9E5B',
  '#7A52C7',
  '#D46A2E',
];

export function clampBrushSize(size: number): number {
  if (!Number.isFinite(size)) {
    return DEFAULT_TOOL_SETTINGS.size;
  }
  return Math.round(Math.min(MAX_BRUSH_SIZE, Math.max(MIN_BRUSH_SIZE, size)));
}

export function clampBrushOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) {
    return 1;
  }
  return Number(Math.min(1, Math.max(0.05, opacity)).toFixed(2));
}

export function clampSmoothing(smoothing: number): number {
  if (!Number.isFinite(smoothing)) {
    return 0.42;
  }
  return Number(Math.min(0.85, Math.max(0, smoothing)).toFixed(2));
}

export function clampStringLength(length: number): number {
  if (!Number.isFinite(length)) {
    return DEFAULT_TOOL_SETTINGS.stringLength;
  }
  return Math.round(Math.min(MAX_STRING_LENGTH, Math.max(MIN_STRING_LENGTH, length)));
}

export function clampTaperAmount(taper: number): number {
  if (!Number.isFinite(taper)) {
    return DEFAULT_TOOL_SETTINGS.taperAmount;
  }
  return Number(Math.min(1, Math.max(0, taper)).toFixed(2));
}

export function clampHardness(hardness: number): number {
  if (!Number.isFinite(hardness)) {
    return DEFAULT_TOOL_SETTINGS.hardness;
  }
  return Number(Math.min(1, Math.max(0, hardness)).toFixed(2));
}

export function clampSpacing(spacing: number): number {
  if (!Number.isFinite(spacing)) {
    return DEFAULT_TOOL_SETTINGS.spacing;
  }
  return Number(Math.min(MAX_BRUSH_SPACING, Math.max(MIN_BRUSH_SPACING, spacing)).toFixed(2));
}

export function clampDynamics(value: number, fallback = 0.5): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Number(Math.min(1, Math.max(0, value)).toFixed(2));
}

export function applyPressureCurve(pressure: number, curve: PressureCurveMode): number {
  const p = Math.min(1, Math.max(0.05, Number.isFinite(pressure) ? pressure : 1));
  switch (curve) {
    case 'soft':
      return Number(Math.pow(p, 0.65).toFixed(4));
    case 'firm':
      return Number(Math.pow(p, 1.55).toFixed(4));
    case 'linear':
    default:
      return p;
  }
}

export function normalizePointerPressure(
  rawPressure: number,
  pointerType: string,
  pressureSensitivity: boolean,
): number {
  if (!pressureSensitivity || pointerType === 'mouse') {
    return 1;
  }
  if (!Number.isFinite(rawPressure) || rawPressure <= 0) {
    return 0.5;
  }
  return Math.min(1, Math.max(0.15, rawPressure));
}

export function smoothStrokePoint(
  prev: StrokePoint,
  target: StrokePoint,
  smoothing: number,
): StrokePoint {
  const s = clampSmoothing(smoothing);
  const alpha = 1 - s;
  return {
    x: prev.x + (target.x - prev.x) * alpha,
    y: prev.y + (target.y - prev.y) * alpha,
    pressure: prev.pressure + (target.pressure - prev.pressure) * alpha,
  };
}

/**
 * Toon Boom / Lazy-Mouse Pulled-String Stabilizer:
 * The brush tip trails behind the pointer on a virtual taut string of length `stringLength`.
 * If the pointer stays within the deadzone radius, the brush holds steady; once stretched past
 * `stringLength`, the brush glides smoothly onto the circle behind the pointer.
 */
export function stepPulledStringPoint(
  anchor: StrokePoint,
  target: StrokePoint,
  stringLength: number,
): { point: StrokePoint; moved: boolean } {
  const len = clampStringLength(stringLength);
  const dx = target.x - anchor.x;
  const dy = target.y - anchor.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= len || dist <= 0.001) {
    return { point: anchor, moved: false };
  }

  const ratio = (dist - len) / dist;
  return {
    moved: true,
    point: {
      x: anchor.x + dx * ratio,
      y: anchor.y + dy * ratio,
      pressure: anchor.pressure + (target.pressure - anchor.pressure) * Math.min(1, ratio * 1.4),
    },
  };
}

/**
 * Velocity-responsive organic ink taper for smooth animation clean-up strokes
 * (gives mouse, trackpad, and stylus strokes natural entry/exit taper and flick thinning).
 */
export function computeVelocityTaperPressure(
  basePressure: number,
  distancePx: number,
  pointCount: number,
  taperAmount: number,
): number {
  const taper = clampTaperAmount(taperAmount);
  if (taper <= 0.01) {
    return basePressure;
  }
  // Smooth entry ramp over the first 4 samples so lines start crisply instead of blobby circles
  const entryRamp = Math.min(1, 0.35 + (pointCount / 5) * 0.65);
  // Subtle velocity thinning on fast flicks
  const speedAttenuation = 1 - Math.min(0.45, Math.max(0, (distancePx - 14) / 80)) * taper;
  const modulated = basePressure * (1 - taper * (1 - entryRamp)) * speedAttenuation;
  return Math.max(0.14, Math.min(1, Number(modulated.toFixed(4))));
}

export function midpointStrokePoint(a: StrokePoint, b: StrokePoint): StrokePoint {
  return {
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
    pressure: (a.pressure + b.pressure) * 0.5,
  };
}

export function interpolateStrokeSegment(
  from: StrokePoint,
  to: StrokePoint,
  spacingPx: number,
): StrokePoint[] {
  const step = Math.max(0.65, spacingPx);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);

  if (distance <= 0.001) {
    return [to];
  }

  const count = Math.max(1, Math.ceil(distance / step));
  const points: StrokePoint[] = [];
  for (let i = 1; i <= count; i += 1) {
    const t = i / count;
    points.push({
      x: from.x + dx * t,
      y: from.y + dy * t,
      pressure: from.pressure + (to.pressure - from.pressure) * t,
    });
  }
  return points;
}

/**
 * Evaluates and samples points smoothly along a C1-continuous quadratic Bézier curve
 * B(t) = (1-t)^2 * start + 2(1-t)t * control + t^2 * end.
 */
export function sampleQuadraticBezierCurve(
  start: StrokePoint,
  control: StrokePoint,
  end: StrokePoint,
  spacingPx: number,
): StrokePoint[] {
  const step = Math.max(0.65, spacingPx);
  const chord = Math.hypot(end.x - start.x, end.y - start.y);
  const polyLength =
    Math.hypot(control.x - start.x, control.y - start.y) +
    Math.hypot(end.x - control.x, end.y - control.y);
  const estimatedLength = (chord + polyLength) * 0.5;

  if (estimatedLength <= 0.001) {
    return [end];
  }

  const count = Math.max(2, Math.ceil(estimatedLength / step));
  const points: StrokePoint[] = [];
  for (let i = 1; i <= count; i += 1) {
    const t = i / count;
    const inv = 1 - t;
    const w0 = inv * inv;
    const w1 = 2 * inv * t;
    const w2 = t * t;
    points.push({
      x: w0 * start.x + w1 * control.x + w2 * end.x,
      y: w0 * start.y + w1 * control.y + w2 * end.y,
      pressure: w0 * start.pressure + w1 * control.pressure + w2 * end.pressure,
    });
  }
  return points;
}

export function blendModeToCanvasComposite(mode: BlendMode): GlobalCompositeOperation {
  switch (mode) {
    case 'multiply':
      return 'multiply';
    case 'screen':
      return 'screen';
    case 'overlay':
      return 'overlay';
    case 'darken':
      return 'darken';
    case 'lighten':
      return 'lighten';
    case 'normal':
    default:
      return 'source-over';
  }
}

export function computeEffectiveDabMetrics(
  point: StrokePoint,
  settings: ToolSettings,
): { radius: number; dabAlpha: number } {
  const shapedPressure = settings.pressureSensitivity
    ? applyPressureCurve(point.pressure, settings.pressureCurve)
    : point.pressure;
  const sizeFactor = 1 - settings.sizeDynamics + settings.sizeDynamics * shapedPressure;
  const effectiveSize = Math.max(1, settings.size * sizeFactor);

  const opacityFactor = 1 - settings.opacityDynamics + settings.opacityDynamics * shapedPressure;
  const softCompensation =
    settings.tool === 'brush' && settings.hardness < 0.7
      ? Math.max(0.18, 0.28 + settings.hardness * 0.72)
      : 1;
  const dabAlpha = Math.max(0.02, Math.min(1, opacityFactor * softCompensation));

  return {
    radius: effectiveSize / 2,
    dabAlpha,
  };
}

export function drawDabOnContext(
  ctx: CanvasRenderingContext2D,
  point: StrokePoint,
  settings: ToolSettings,
): void {
  const { radius, dabAlpha } = computeEffectiveDabMetrics(point, settings);
  const hardness = clampHardness(settings.hardness);

  ctx.save();
  if (settings.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    const alpha = Math.max(0.02, Math.min(1, settings.opacity * dabAlpha));
    if (radius <= 2 || hardness >= 0.96) {
      ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, Math.max(0.5, radius), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const innerR = radius * Math.max(0, Math.min(0.95, hardness * 0.92));
      const gradient = ctx.createRadialGradient(point.x, point.y, innerR, point.x, point.y, radius);
      gradient.addColorStop(0, `rgba(0, 0, 0, ${alpha})`);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (settings.tool === 'pencil') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = hexToRgbaString(settings.color, dabAlpha);
    const diameter = Math.max(1, Math.round(radius * 2));
    if (diameter <= 2) {
      ctx.fillRect(Math.round(point.x - radius), Math.round(point.y - radius), diameter, diameter);
    } else {
      ctx.beginPath();
      ctx.arc(point.x, point.y, Math.max(0.6, radius), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  ctx.globalCompositeOperation = 'source-over';
  if (radius <= 1.75 || hardness >= 0.99) {
    ctx.fillStyle = hexToRgbaString(settings.color, dabAlpha);
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.6, radius), 0, Math.PI * 2);
    ctx.fill();
  } else {
    const innerR = radius * Math.max(0, Math.min(0.94, hardness * 0.92));
    const gradient = ctx.createRadialGradient(point.x, point.y, innerR, point.x, point.y, radius);
    gradient.addColorStop(0, hexToRgbaString(settings.color, dabAlpha));
    gradient.addColorStop(
      Math.max(0.15, Math.min(0.92, hardness * 0.85)),
      hexToRgbaString(settings.color, dabAlpha * (0.45 + 0.55 * hardness)),
    );
    gradient.addColorStop(1, hexToRgbaString(settings.color, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function getDabSpacingPx(settings: ToolSettings): number {
  const spacingRatio = clampSpacing(settings.spacing);
  return Math.max(0.75, settings.size * spacingRatio);
}

export function drawStrokeSegmentOnContext(
  ctx: CanvasRenderingContext2D,
  from: StrokePoint,
  to: StrokePoint,
  settings: ToolSettings,
): void {
  const points = interpolateStrokeSegment(from, to, getDabSpacingPx(settings));
  for (const pt of points) {
    drawDabOnContext(ctx, pt, settings);
  }
}

export function drawSmoothQuadraticSegmentOnContext(
  ctx: CanvasRenderingContext2D,
  start: StrokePoint,
  control: StrokePoint,
  end: StrokePoint,
  settings: ToolSettings,
): void {
  const points = sampleQuadraticBezierCurve(start, control, end, getDabSpacingPx(settings));
  for (const pt of points) {
    drawDabOnContext(ctx, pt, settings);
  }
}

/**
 * Renders a smooth tapered S-curve preview of the active brush settings into a preview canvas.
 */
export function renderBrushPreviewCurve(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: ToolSettings,
): void {
  ctx.clearRect(0, 0, width, height);
  if (width <= 0 || height <= 0) return;

  const previewSettings: ToolSettings = {
    ...settings,
    tool: settings.tool === 'eraser' ? 'brush' : settings.tool === 'pencil' ? 'pencil' : 'brush',
    color: settings.tool === 'eraser' ? '#8E96A4' : settings.color,
    size: Math.min(settings.size, Math.max(5, Math.round(height * 0.42))),
  };

  const marginX = Math.max(12, previewSettings.size * 0.65);
  const spanX = Math.max(10, width - marginX * 2);
  const centerY = height / 2;
  const ampY = Math.max(3, height * 0.24);
  const taperStrength = Math.max(0.25, clampTaperAmount(settings.taperAmount));

  const sampleCount = 20;
  const controlPts: StrokePoint[] = [];
  for (let i = 0; i <= sampleCount; i += 1) {
    const t = i / sampleCount;
    const x = marginX + spanX * t;
    const y = centerY - Math.sin(t * Math.PI * 2) * ampY;
    const arch = Math.sin(t * Math.PI);
    const minP = 1 - taperStrength * 0.88;
    const pressure = Math.max(0.08, minP + (1 - minP) * arch);
    controlPts.push({ x, y, pressure });
  }

  ctx.save();
  ctx.globalAlpha = previewSettings.opacity;
  const first = controlPts[0];
  const second = controlPts[1];
  if (first && second) {
    drawDabOnContext(ctx, first, previewSettings);
    const firstMid = midpointStrokePoint(first, second);
    drawStrokeSegmentOnContext(ctx, first, firstMid, previewSettings);
    let prevMid = firstMid;
    for (let i = 1; i < controlPts.length - 1; i += 1) {
      const curr = controlPts[i]!;
      const next = controlPts[i + 1]!;
      const nextMid = midpointStrokePoint(curr, next);
      drawSmoothQuadraticSegmentOnContext(ctx, prevMid, curr, nextMid, previewSettings);
      prevMid = nextMid;
    }
    const last = controlPts[controlPts.length - 1]!;
    drawStrokeSegmentOnContext(ctx, prevMid, last, previewSettings);
  }
  ctx.restore();
}

/**
 * Renders a crisp miniature stroke thumbnail for visual Brush Preset Cards in the Inspector.
 */
export function renderPresetMiniStroke(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  preset: BrushPreset,
  inkColor = '#ECEEF2',
): void {
  const settings: ToolSettings = {
    ...DEFAULT_TOOL_SETTINGS,
    tool: preset.tool,
    size: Math.min(12, Math.max(3, Math.round(preset.size * 0.55))),
    opacity: preset.opacity,
    color: preset.defaultColor ?? (preset.tool === 'eraser' ? '#969EA9' : inkColor),
    smoothing: preset.smoothing,
    stabilizerMode: preset.stabilizerMode,
    stringLength: preset.stringLength,
    taperAmount: preset.taperAmount,
    hardness: preset.hardness,
    spacing: preset.spacing,
    pressureSensitivity: preset.pressureSensitivity,
    pressureCurve: preset.pressureCurve,
    sizeDynamics: preset.sizeDynamics,
    opacityDynamics: preset.opacityDynamics,
    activePresetId: preset.id,
  };
  renderBrushPreviewCurve(ctx, width, height, settings);
}

export function applyBrushPresetToSettings(
  current: ToolSettings,
  preset: BrushPreset,
): ToolSettings {
  return {
    ...current,
    tool: preset.tool,
    color: preset.defaultColor ?? current.color,
    size: clampBrushSize(preset.size),
    opacity: clampBrushOpacity(preset.opacity),
    smoothing: clampSmoothing(preset.smoothing),
    stabilizerMode: preset.stabilizerMode ?? 'weighted',
    stringLength: clampStringLength(preset.stringLength ?? 16),
    taperAmount: clampTaperAmount(preset.taperAmount ?? 0.35),
    hardness: clampHardness(preset.hardness),
    spacing: clampSpacing(preset.spacing),
    pressureSensitivity: preset.pressureSensitivity,
    pressureCurve: preset.pressureCurve,
    sizeDynamics: clampDynamics(preset.sizeDynamics, 0.5),
    opacityDynamics: clampDynamics(preset.opacityDynamics, 0.1),
    activePresetId: preset.id,
  };
}

export function createBrushPresetFromSettings(
  name: string,
  settings: ToolSettings,
): BrushPreset {
  const cleanName = name.trim().replace(/\s+/g, ' ').slice(0, MAX_PRESET_NAME_LEN) || 'Custom Brush';
  const tool: DrawableToolId =
    settings.tool === 'pencil' || settings.tool === 'eraser' ? settings.tool : 'brush';
  return {
    id: generateId('preset'),
    name: cleanName,
    tool,
    builtIn: false,
    size: clampBrushSize(settings.size),
    opacity: clampBrushOpacity(settings.opacity),
    smoothing: clampSmoothing(settings.smoothing),
    stabilizerMode: settings.stabilizerMode,
    stringLength: clampStringLength(settings.stringLength),
    taperAmount: clampTaperAmount(settings.taperAmount),
    hardness: clampHardness(settings.hardness),
    spacing: clampSpacing(settings.spacing),
    pressureSensitivity: settings.pressureSensitivity,
    pressureCurve: settings.pressureCurve,
    sizeDynamics: clampDynamics(settings.sizeDynamics, 0.5),
    opacityDynamics: clampDynamics(settings.opacityDynamics, 0.1),
  };
}

function isValidPressureCurve(value: unknown): value is PressureCurveMode {
  return value === 'soft' || value === 'linear' || value === 'firm';
}

function isValidStabilizerMode(value: unknown): value is StabilizerMode {
  return value === 'weighted' || value === 'pulled-string';
}

function isDrawableTool(value: unknown): value is DrawableToolId {
  return value === 'brush' || value === 'pencil' || value === 'eraser';
}

export function loadCustomBrushPresets(
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>,
): BrushPreset[] {
  const storage =
    customStorage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!storage) return [];

  try {
    const raw = storage.getItem(BRUSH_PRESETS_STORAGE_KEY);
    if (!raw || raw.length > 100_000) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const presets: BrushPreset[] = [];
    for (const item of parsed) {
      if (presets.length >= MAX_CUSTOM_BRUSH_PRESETS) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.id !== 'string' || !/^[a-zA-Z0-9_-]{3,64}$/.test(rec.id)) continue;
      if (typeof rec.name !== 'string') continue;
      const cleanName = rec.name.trim().replace(/\s+/g, ' ').slice(0, MAX_PRESET_NAME_LEN);
      if (!cleanName) continue;
      if (!isDrawableTool(rec.tool)) continue;

      presets.push({
        id: rec.id,
        name: cleanName,
        tool: rec.tool,
        builtIn: false,
        size: clampBrushSize(typeof rec.size === 'number' ? rec.size : 10),
        opacity: clampBrushOpacity(typeof rec.opacity === 'number' ? rec.opacity : 1),
        smoothing: clampSmoothing(typeof rec.smoothing === 'number' ? rec.smoothing : 0.4),
        stabilizerMode: isValidStabilizerMode(rec.stabilizerMode) ? rec.stabilizerMode : 'weighted',
        stringLength: clampStringLength(typeof rec.stringLength === 'number' ? rec.stringLength : 16),
        taperAmount: clampTaperAmount(typeof rec.taperAmount === 'number' ? rec.taperAmount : 0.35),
        hardness: clampHardness(typeof rec.hardness === 'number' ? rec.hardness : 0.9),
        spacing: clampSpacing(typeof rec.spacing === 'number' ? rec.spacing : 0.12),
        pressureSensitivity:
          typeof rec.pressureSensitivity === 'boolean' ? rec.pressureSensitivity : true,
        pressureCurve: isValidPressureCurve(rec.pressureCurve) ? rec.pressureCurve : 'linear',
        sizeDynamics: clampDynamics(typeof rec.sizeDynamics === 'number' ? rec.sizeDynamics : 0.5),
        opacityDynamics: clampDynamics(
          typeof rec.opacityDynamics === 'number' ? rec.opacityDynamics : 0.1,
        ),
      });
    }
    return presets;
  } catch {
    return [];
  }
}

export function saveCustomBrushPresets(
  presets: readonly BrushPreset[],
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>,
): void {
  const storage =
    customStorage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!storage) return;
  try {
    const customOnly = presets
      .filter((p) => !p.builtIn)
      .slice(0, MAX_CUSTOM_BRUSH_PRESETS);
    storage.setItem(BRUSH_PRESETS_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
