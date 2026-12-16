export interface ViewportState {
  zoom: number;
  panX: number;
  panY: number;
  rotationDeg?: number;
  flippedX?: boolean;
}

export interface StageRect {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 16;

export const ZOOM_PRESETS: readonly number[] = [0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8];

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return 1;
  }
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(zoom.toFixed(4))));
}

export function normalizeRotationDeg(deg: number): number {
  if (!Number.isFinite(deg)) {
    return 0;
  }
  let wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
  if (Math.abs(wrapped) < 0.001) {
    wrapped = 0;
  }
  if (Math.abs(wrapped + 180) < 0.001) {
    wrapped = 180;
  }
  return Number(wrapped.toFixed(2));
}

export function computeFitViewport(
  containerWidth: number,
  containerHeight: number,
  docWidth: number,
  docHeight: number,
  padding = 36,
  rulerOffset = 0,
): ViewportState {
  const usableW = Math.max(40, containerWidth - rulerOffset - padding * 2);
  const usableH = Math.max(40, containerHeight - rulerOffset - padding * 2);
  const fitZoom = Math.min(usableW / Math.max(1, docWidth), usableH / Math.max(1, docHeight));
  return {
    zoom: clampZoom(Math.min(fitZoom, 2)),
    panX: 0,
    panY: 0,
    rotationDeg: 0,
    flippedX: false,
  };
}

export function computeActualSizeViewport(): ViewportState {
  return { zoom: 1, panX: 0, panY: 0, rotationDeg: 0, flippedX: false };
}

export function centerViewport(current: ViewportState): ViewportState {
  return { ...current, panX: 0, panY: 0 };
}

export function rotateViewport(current: ViewportState, deltaDeg: number): ViewportState {
  const currentDeg = current.rotationDeg ?? 0;
  return {
    ...current,
    rotationDeg: normalizeRotationDeg(currentDeg + deltaDeg),
  };
}

export function setViewportRotation(current: ViewportState, rotationDeg: number): ViewportState {
  return {
    ...current,
    rotationDeg: normalizeRotationDeg(rotationDeg),
  };
}

export function toggleFlipViewportX(current: ViewportState): ViewportState {
  return {
    ...current,
    flippedX: !current.flippedX,
  };
}

export function resetViewportOrientation(current: ViewportState): ViewportState {
  return {
    ...current,
    rotationDeg: 0,
    flippedX: false,
  };
}

export function stepZoom(currentZoom: number, direction: 'in' | 'out'): number {
  const factor = direction === 'in' ? 1.25 : 1 / 1.25;
  return clampZoom(currentZoom * factor);
}

export function getStageRect(
  viewport: ViewportState,
  containerWidth: number,
  containerHeight: number,
  docWidth: number,
  docHeight: number,
  rulerOffset = 0,
): StageRect {
  const width = docWidth * viewport.zoom;
  const height = docHeight * viewport.zoom;
  const availW = containerWidth - rulerOffset;
  const availH = containerHeight - rulerOffset;
  const centerX = rulerOffset + availW / 2 + viewport.panX;
  const centerY = rulerOffset + availH / 2 + viewport.panY;
  return {
    x: centerX - width / 2,
    y: centerY - height / 2,
    width,
    height,
    centerX,
    centerY,
  };
}

export function screenToCanvas(
  screenX: number,
  screenY: number,
  viewport: ViewportState,
  containerWidth: number,
  containerHeight: number,
  docWidth: number,
  docHeight: number,
  rulerOffset = 0,
): { x: number; y: number } {
  const stage = getStageRect(
    viewport,
    containerWidth,
    containerHeight,
    docWidth,
    docHeight,
    rulerOffset,
  );
  const dx = screenX - stage.centerX;
  const dy = screenY - stage.centerY;
  const rx = viewport.flippedX ? -dx : dx;
  const ry = dy;

  const rad = ((viewport.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const lx = rx * cos + ry * sin;
  const ly = -rx * sin + ry * cos;

  return {
    x: docWidth / 2 + lx / viewport.zoom,
    y: docHeight / 2 + ly / viewport.zoom,
  };
}

export function canvasToScreen(
  docX: number,
  docY: number,
  viewport: ViewportState,
  containerWidth: number,
  containerHeight: number,
  docWidth: number,
  docHeight: number,
  rulerOffset = 0,
): { x: number; y: number } {
  const stage = getStageRect(
    viewport,
    containerWidth,
    containerHeight,
    docWidth,
    docHeight,
    rulerOffset,
  );
  const lx = (docX - docWidth / 2) * viewport.zoom;
  const ly = (docY - docHeight / 2) * viewport.zoom;

  const rad = ((viewport.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rx = lx * cos - ly * sin;
  const ry = lx * sin + ly * cos;

  return {
    x: stage.centerX + (viewport.flippedX ? -rx : rx),
    y: stage.centerY + ry,
  };
}

/**
 * Zoom smoothly while keeping the document point directly under the user's cursor stationary,
 * including when the canvas is rotated or horizontally mirrored.
 */
export function zoomAroundScreenPoint(
  viewport: ViewportState,
  nextZoomRaw: number,
  screenX: number,
  screenY: number,
  containerWidth: number,
  containerHeight: number,
  docWidth: number,
  docHeight: number,
  rulerOffset = 0,
): ViewportState {
  const nextZoom = clampZoom(nextZoomRaw);
  const docBefore = screenToCanvas(
    screenX,
    screenY,
    viewport,
    containerWidth,
    containerHeight,
    docWidth,
    docHeight,
    rulerOffset,
  );
  const nextViewportZeroPan: ViewportState = {
    ...viewport,
    zoom: nextZoom,
    panX: 0,
    panY: 0,
  };
  const screenAfterZeroPan = canvasToScreen(
    docBefore.x,
    docBefore.y,
    nextViewportZeroPan,
    containerWidth,
    containerHeight,
    docWidth,
    docHeight,
    rulerOffset,
  );
  return {
    ...viewport,
    zoom: nextZoom,
    panX: screenX - screenAfterZeroPan.x,
    panY: screenY - screenAfterZeroPan.y,
  };
}

export function getRulerStep(zoom: number): number {
  const targetScreenPx = 64;
  const rawDocPx = targetScreenPx / Math.max(0.05, zoom);
  const candidates = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  for (const step of candidates) {
    if (step >= rawDocPx) {
      return step;
    }
  }
  return 1000;
}
