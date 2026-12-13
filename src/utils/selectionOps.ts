export interface Point2D {
  x: number;
  y: number;
}

export interface SelectionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SelectionKind = 'rect' | 'lasso';

export interface SelectionState {
  kind: SelectionKind;
  bounds: SelectionRect;
  polygon: Point2D[];
}

export type TransformHandle =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'rotate'
  | 'move';

export interface TransformState {
  originX: number;
  originY: number;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  flipX: boolean;
  flipY: boolean;
}

const MIN_SELECTION_EXTENT = 2;

export function clampPointToCanvas(
  pt: Point2D,
  canvasWidth: number,
  canvasHeight: number,
): Point2D {
  return {
    x: Math.max(0, Math.min(canvasWidth, pt.x)),
    y: Math.max(0, Math.min(canvasHeight, pt.y)),
  };
}

export function normalizeRect(
  start: Point2D,
  end: Point2D,
  canvasWidth: number,
  canvasHeight: number,
): SelectionRect {
  const a = clampPointToCanvas(start, canvasWidth, canvasHeight);
  const b = clampPointToCanvas(end, canvasWidth, canvasHeight);
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const right = Math.max(a.x, b.x);
  const bottom = Math.max(a.y, b.y);
  return {
    x: Math.floor(x),
    y: Math.floor(y),
    width: Math.max(0, Math.ceil(right) - Math.floor(x)),
    height: Math.max(0, Math.ceil(bottom) - Math.floor(y)),
  };
}

export function computePolygonBounds(
  points: Point2D[],
  canvasWidth: number,
  canvasHeight: number,
): SelectionRect {
  if (points.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = canvasWidth;
  let minY = canvasHeight;
  let maxX = 0;
  let maxY = 0;

  for (const raw of points) {
    const pt = clampPointToCanvas(raw, canvasWidth, canvasHeight);
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  const x = Math.floor(minX);
  const y = Math.floor(minY);
  return {
    x,
    y,
    width: Math.max(0, Math.ceil(maxX) - x),
    height: Math.max(0, Math.ceil(maxY) - y),
  };
}

export function createRectSelection(
  start: Point2D,
  end: Point2D,
  canvasWidth: number,
  canvasHeight: number,
): SelectionState | null {
  const bounds = normalizeRect(start, end, canvasWidth, canvasHeight);
  if (bounds.width < MIN_SELECTION_EXTENT || bounds.height < MIN_SELECTION_EXTENT) {
    return null;
  }
  return {
    kind: 'rect',
    bounds,
    polygon: [
      { x: bounds.x, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
      { x: bounds.x, y: bounds.y + bounds.height },
    ],
  };
}

export function createLassoSelection(
  rawPoints: Point2D[],
  canvasWidth: number,
  canvasHeight: number,
): SelectionState | null {
  if (rawPoints.length < 3) {
    return null;
  }
  const clamped = rawPoints.map((pt) => clampPointToCanvas(pt, canvasWidth, canvasHeight));
  const bounds = computePolygonBounds(clamped, canvasWidth, canvasHeight);
  if (bounds.width < MIN_SELECTION_EXTENT || bounds.height < MIN_SELECTION_EXTENT) {
    return null;
  }
  return {
    kind: 'lasso',
    bounds,
    polygon: clamped,
  };
}

export function createFullCanvasSelection(
  canvasWidth: number,
  canvasHeight: number,
): SelectionState {
  const width = Math.max(1, Math.floor(canvasWidth));
  const height = Math.max(1, Math.floor(canvasHeight));
  return {
    kind: 'rect',
    bounds: { x: 0, y: 0, width, height },
    polygon: [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ],
  };
}

export function pointInPolygon(pt: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) {
    return false;
  }
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (!pi || !pj) continue;
    const intersects =
      pi.y > pt.y !== pj.y > pt.y &&
      pt.x < ((pj.x - pi.x) * (pt.y - pi.y)) / (pj.y - pi.y || 1e-9) + pi.x;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointInSelection(pt: Point2D, selection: SelectionState): boolean {
  const { bounds } = selection;
  if (
    pt.x < bounds.x ||
    pt.x > bounds.x + bounds.width ||
    pt.y < bounds.y ||
    pt.y > bounds.y + bounds.height
  ) {
    return false;
  }
  if (selection.kind === 'rect') {
    return true;
  }
  return pointInPolygon(pt, selection.polygon);
}

export function createInitialTransform(selection: SelectionState): TransformState {
  return {
    originX: selection.bounds.x,
    originY: selection.bounds.y,
    width: Math.max(1, selection.bounds.width),
    height: Math.max(1, selection.bounds.height),
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
    rotationDeg: 0,
    flipX: false,
    flipY: false,
  };
}

export function getTransformCenter(t: TransformState): Point2D {
  return {
    x: t.originX + t.offsetX + t.width / 2,
    y: t.originY + t.offsetY + t.height / 2,
  };
}

export function localToTransformCanvas(localX: number, localY: number, t: TransformState): Point2D {
  const center = getTransformCenter(t);
  const sx = localX * t.scaleX;
  const sy = localY * t.scaleY;
  const rad = (t.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: center.x + sx * cos - sy * sin,
    y: center.y + sx * sin + sy * cos,
  };
}

export function canvasToTransformLocal(pt: Point2D, t: TransformState): Point2D {
  const center = getTransformCenter(t);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  const rad = (-t.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return {
    x: rx / (Math.abs(t.scaleX) < 0.01 ? 0.01 : t.scaleX),
    y: ry / (Math.abs(t.scaleY) < 0.01 ? 0.01 : t.scaleY),
  };
}

export function getTransformHandlePositions(
  t: TransformState,
  zoom: number,
): Record<Exclude<TransformHandle, 'move'>, Point2D> {
  const hw = t.width / 2;
  const hh = t.height / 2;
  const safeZoom = Math.max(0.1, zoom);
  const rotateStemLocal = 24 / safeZoom / Math.max(0.1, Math.abs(t.scaleY));

  return {
    nw: localToTransformCanvas(-hw, -hh, t),
    n: localToTransformCanvas(0, -hh, t),
    ne: localToTransformCanvas(hw, -hh, t),
    e: localToTransformCanvas(hw, 0, t),
    se: localToTransformCanvas(hw, hh, t),
    s: localToTransformCanvas(0, hh, t),
    sw: localToTransformCanvas(-hw, hh, t),
    w: localToTransformCanvas(-hw, 0, t),
    rotate: localToTransformCanvas(0, -hh - rotateStemLocal, t),
  };
}

export function hitTestTransformHandle(
  pt: Point2D,
  t: TransformState,
  zoom: number,
  hitRadiusScreenPx = 10,
): TransformHandle | null {
  const safeZoom = Math.max(0.1, zoom);
  const hitRadiusCanvas = hitRadiusScreenPx / safeZoom;
  const handles = getTransformHandlePositions(t, safeZoom);

  const orderedHandles: Exclude<TransformHandle, 'move'>[] = [
    'rotate',
    'nw',
    'ne',
    'se',
    'sw',
    'n',
    'e',
    's',
    'w',
  ];

  for (const key of orderedHandles) {
    const pos = handles[key];
    if (Math.hypot(pt.x - pos.x, pt.y - pos.y) <= hitRadiusCanvas) {
      return key;
    }
  }

  const local = canvasToTransformLocal(pt, t);
  if (Math.abs(local.x) <= t.width / 2 && Math.abs(local.y) <= t.height / 2) {
    return 'move';
  }
  return null;
}

export function computeTransformedSelection(t: TransformState): SelectionState {
  const hw = t.width / 2;
  const hh = t.height / 2;
  const corners = [
    localToTransformCanvas(-hw, -hh, t),
    localToTransformCanvas(hw, -hh, t),
    localToTransformCanvas(hw, hh, t),
    localToTransformCanvas(-hw, hh, t),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
  }
  const x = Math.floor(minX);
  const y = Math.floor(minY);
  const width = Math.max(1, Math.ceil(maxX) - x);
  const height = Math.max(1, Math.ceil(maxY) - y);
  const isAxisAligned = Math.abs(t.rotationDeg % 90) < 0.05;
  return {
    kind: isAxisAligned ? 'rect' : 'lasso',
    bounds: { x, y, width, height },
    polygon: corners,
  };
}

export function applySelectionClipPath(
  ctx: CanvasRenderingContext2D,
  selection: SelectionState,
  offsetX = 0,
  offsetY = 0,
): void {
  ctx.beginPath();
  if (selection.kind === 'rect') {
    ctx.rect(
      selection.bounds.x + offsetX,
      selection.bounds.y + offsetY,
      selection.bounds.width,
      selection.bounds.height,
    );
    return;
  }
  const first = selection.polygon[0];
  if (!first) return;
  ctx.moveTo(first.x + offsetX, first.y + offsetY);
  for (let i = 1; i < selection.polygon.length; i += 1) {
    const pt = selection.polygon[i];
    if (pt) {
      ctx.lineTo(pt.x + offsetX, pt.y + offsetY);
    }
  }
  ctx.closePath();
}

export function clearSelectionPixelsOnCanvas(
  canvas: HTMLCanvasElement,
  selection: SelectionState,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  applySelectionClipPath(ctx, selection);
  ctx.clip();
  ctx.clearRect(
    selection.bounds.x - 1,
    selection.bounds.y - 1,
    selection.bounds.width + 2,
    selection.bounds.height + 2,
  );
  ctx.restore();
}

export function extractSelectionToCanvas(
  sourceCanvas: HTMLCanvasElement,
  selection: SelectionState,
): HTMLCanvasElement {
  const width = Math.max(1, Math.ceil(selection.bounds.width));
  const height = Math.max(1, Math.ceil(selection.bounds.height));
  const buffer = document.createElement('canvas');
  buffer.width = width;
  buffer.height = height;
  const bCtx = buffer.getContext('2d');
  if (bCtx) {
    bCtx.save();
    applySelectionClipPath(bCtx, selection, -selection.bounds.x, -selection.bounds.y);
    bCtx.clip();
    bCtx.drawImage(sourceCanvas, -selection.bounds.x, -selection.bounds.y);
    bCtx.restore();
  }
  clearSelectionPixelsOnCanvas(sourceCanvas, selection);
  return buffer;
}

export function drawTransformedBufferOnContext(
  ctx: CanvasRenderingContext2D,
  buffer: HTMLCanvasElement,
  transform: TransformState,
): void {
  const center = getTransformCenter(transform);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(center.x, center.y);
  ctx.rotate((transform.rotationDeg * Math.PI) / 180);
  ctx.scale(
    transform.scaleX * (transform.flipX ? -1 : 1),
    transform.scaleY * (transform.flipY ? -1 : 1),
  );
  ctx.drawImage(
    buffer,
    -transform.width / 2,
    -transform.height / 2,
    transform.width,
    transform.height,
  );
  ctx.restore();
}
