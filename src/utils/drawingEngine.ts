import type { BlendMode } from '../types/project';

export type StudioToolId = 'brush' | 'pencil' | 'eraser' | 'hand';

export interface ToolSettings {
  tool: StudioToolId;
  size: number;
  opacity: number;
  color: string;
  smoothing: number;
  pressureSensitivity: boolean;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  tool: 'brush',
  size: 10,
  opacity: 1,
  color: '#1A1A1A',
  smoothing: 0.35,
  pressureSensitivity: true,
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

export const MIN_BRUSH_SIZE = 1;
export const MAX_BRUSH_SIZE = 200;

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
    return 0.35;
  }
  return Number(Math.min(0.85, Math.max(0, smoothing)).toFixed(2));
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

export function interpolateStrokeSegment(
  from: StrokePoint,
  to: StrokePoint,
  spacingPx: number,
): StrokePoint[] {
  const step = Math.max(0.75, spacingPx);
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

export function drawDabOnContext(
  ctx: CanvasRenderingContext2D,
  point: StrokePoint,
  settings: ToolSettings,
): void {
  const effectiveSize = Math.max(1, settings.size * (0.25 + 0.75 * point.pressure));
  const radius = effectiveSize / 2;

  ctx.save();
  if (settings.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(0, 0, 0, ${settings.opacity})`;
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.5, radius), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (settings.tool === 'pencil') {
    // Crisp high-definition pencil mark
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = settings.color;
    const snappedX = Math.round(point.x - radius);
    const snappedY = Math.round(point.y - radius);
    const diameter = Math.max(1, Math.round(effectiveSize));
    if (diameter <= 2) {
      ctx.fillRect(snappedX, snappedY, diameter, diameter);
    } else {
      ctx.beginPath();
      ctx.arc(Math.round(point.x), Math.round(point.y), radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Smooth anti-aliased studio brush with subtle soft edge
  ctx.globalCompositeOperation = 'source-over';
  if (radius <= 2.5) {
    ctx.fillStyle = settings.color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.6, radius), 0, Math.PI * 2);
    ctx.fill();
  } else {
    const gradient = ctx.createRadialGradient(
      point.x,
      point.y,
      radius * 0.55,
      point.x,
      point.y,
      radius,
    );
    gradient.addColorStop(0, settings.color);
    gradient.addColorStop(0.82, settings.color);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawStrokeSegmentOnContext(
  ctx: CanvasRenderingContext2D,
  from: StrokePoint,
  to: StrokePoint,
  settings: ToolSettings,
): void {
  const spacing = Math.max(1, settings.size * (settings.tool === 'pencil' ? 0.2 : 0.22));
  const points = interpolateStrokeSegment(from, to, spacing);
  for (const pt of points) {
    drawDabOnContext(ctx, pt, settings);
  }
}
