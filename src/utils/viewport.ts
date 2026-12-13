export const MIN_VIEWPORT_ZOOM = 0.1;
export const MAX_VIEWPORT_ZOOM = 16;
export const ZOOM_PRESETS = [0.25, 0.5, 1, 2, 4, 8] as const;

export interface ViewportState {
  zoom: number;
  panX: number;
  panY: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface StageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return 1;
  }
  return Math.min(MAX_VIEWPORT_ZOOM, Math.max(MIN_VIEWPORT_ZOOM, zoom));
}

export function computeFitViewport(
  viewportWidth: number,
  viewportHeight: number,
  docWidth: number,
  docHeight: number,
  padding = 36,
  rulerSize = 0,
): ViewportState {
  const safeDocW = Math.max(1, docWidth);
  const safeDocH = Math.max(1, docHeight);
  const availW = Math.max(32, viewportWidth - rulerSize - padding * 2);
  const availH = Math.max(32, viewportHeight - rulerSize - padding * 2);
  const rawZoom = Math.min(availW / safeDocW, availH / safeDocH);
  return {
    zoom: clampZoom(rawZoom),
    panX: 0,
    panY: 0,
  };
}

export function computeActualSizeViewport(): ViewportState {
  return {
    zoom: 1,
    panX: 0,
    panY: 0,
  };
}

export function centerViewport(viewport: ViewportState): ViewportState {
  return {
    zoom: clampZoom(viewport.zoom),
    panX: 0,
    panY: 0,
  };
}

export function getStageRect(
  viewport: ViewportState,
  viewportWidth: number,
  viewportHeight: number,
  docWidth: number,
  docHeight: number,
  rulerSize = 0,
): StageRect {
  const zoom = clampZoom(viewport.zoom);
  const width = docWidth * zoom;
  const height = docHeight * zoom;
  const centerX = rulerSize + (viewportWidth - rulerSize) / 2 + viewport.panX;
  const centerY = rulerSize + (viewportHeight - rulerSize) / 2 + viewport.panY;
  return {
    x: centerX - width / 2,
    y: centerY - height / 2,
    width,
    height,
  };
}

export function screenToCanvas(
  screenX: number,
  screenY: number,
  viewport: ViewportState,
  viewportWidth: number,
  viewportHeight: number,
  docWidth: number,
  docHeight: number,
  rulerSize = 0,
): Point2D {
  const zoom = clampZoom(viewport.zoom);
  const stage = getStageRect(
    viewport,
    viewportWidth,
    viewportHeight,
    docWidth,
    docHeight,
    rulerSize,
  );
  return {
    x: (screenX - stage.x) / zoom,
    y: (screenY - stage.y) / zoom,
  };
}

export function canvasToScreen(
  canvasX: number,
  canvasY: number,
  viewport: ViewportState,
  viewportWidth: number,
  viewportHeight: number,
  docWidth: number,
  docHeight: number,
  rulerSize = 0,
): Point2D {
  const zoom = clampZoom(viewport.zoom);
  const stage = getStageRect(
    viewport,
    viewportWidth,
    viewportHeight,
    docWidth,
    docHeight,
    rulerSize,
  );
  return {
    x: stage.x + canvasX * zoom,
    y: stage.y + canvasY * zoom,
  };
}

export function zoomAroundScreenPoint(
  viewport: ViewportState,
  nextZoomRaw: number,
  anchorScreenX: number,
  anchorScreenY: number,
  viewportWidth: number,
  viewportHeight: number,
  docWidth: number,
  docHeight: number,
  rulerSize = 0,
): ViewportState {
  const nextZoom = clampZoom(nextZoomRaw);
  const canvasPoint = screenToCanvas(
    anchorScreenX,
    anchorScreenY,
    viewport,
    viewportWidth,
    viewportHeight,
    docWidth,
    docHeight,
    rulerSize,
  );

  const baseCenterX = rulerSize + (viewportWidth - rulerSize) / 2;
  const baseCenterY = rulerSize + (viewportHeight - rulerSize) / 2;
  const desiredStageX = anchorScreenX - canvasPoint.x * nextZoom;
  const desiredStageY = anchorScreenY - canvasPoint.y * nextZoom;

  return {
    zoom: nextZoom,
    panX: desiredStageX + (docWidth * nextZoom) / 2 - baseCenterX,
    panY: desiredStageY + (docHeight * nextZoom) / 2 - baseCenterY,
  };
}

export function stepZoom(currentZoom: number, direction: 'in' | 'out'): number {
  const factor = direction === 'in' ? 1.25 : 1 / 1.25;
  return clampZoom(Number((currentZoom * factor).toFixed(4)));
}

export function getRulerStep(zoom: number): number {
  const targetScreenPx = 80;
  const rawDocStep = targetScreenPx / Math.max(0.05, zoom);
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
  for (const step of steps) {
    if (step >= rawDocStep) {
      return step;
    }
  }
  return 2000;
}
