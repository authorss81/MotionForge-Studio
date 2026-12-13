import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minus, Move, Plus, RotateCcw } from 'lucide-react';
import type { ProjectDocument } from '../types/project';
import { loadImageElement } from '../utils/compositor';
import {
  blendModeToCanvasComposite,
  drawDabOnContext,
  drawStrokeSegmentOnContext,
  normalizePointerPressure,
  smoothStrokePoint,
  type StrokePoint,
  type ToolSettings,
} from '../utils/drawingEngine';
import { getCelAtFrame } from '../utils/frameOps';
import { canEditLayer, getActiveLayer, getActiveScene } from '../utils/layerOps';
import { isValidPngDataUrl } from '../utils/projectValidation';
import {
  ZOOM_PRESETS,
  centerViewport,
  computeActualSizeViewport,
  computeFitViewport,
  getRulerStep,
  getStageRect,
  screenToCanvas,
  stepZoom,
  zoomAroundScreenPoint,
  type ViewportState,
} from '../utils/viewport';

export type StageBackdropMode = 'document' | 'light-paper' | 'dark-matte';

interface CanvasStageProps {
  project: ProjectDocument;
  showGrid: boolean;
  showRulers: boolean;
  toolSettings: ToolSettings;
  viewport: ViewportState;
  fitTrigger?: number;
  onChangeViewport: (next: ViewportState | ((prev: ViewportState) => ViewportState)) => void;
  onCommitCelStroke: (layerId: string, frame: number, pngDataUrl: string) => void;
  onBlockedDraw: (reason: string) => void;
}

export function CanvasStage({
  project,
  showGrid,
  showRulers,
  toolSettings,
  viewport,
  fitTrigger = 0,
  onChangeViewport,
  onCommitCelStroke,
  onBlockedDraw,
}: CanvasStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [backdropMode, setBackdropMode] = useState<StageBackdropMode>('document');
  const [cursorDocPos, setCursorDocPos] = useState<{ x: number; y: number } | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [imageCacheVersion, setImageCacheVersion] = useState(0);

  // Offscreen caches & live stroke state (never triggers React re-renders at 60Hz!)
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const loadingUrlsRef = useRef<Set<string>>(new Set());
  const fittedProjectIdRef = useRef<string | null>(null);

  const activeStrokeRef = useRef<{
    pointerId: number;
    layerId: string;
    frame: number;
    tool: ToolSettings;
    workingCanvas: HTMLCanvasElement;
    strokeCanvas: HTMLCanvasElement;
    lastPoint: StrokePoint;
    cancelled: boolean;
  } | null>(null);

  const panStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);

  const drawRequestRef = useRef<number | null>(null);

  const rulerSize = showRulers ? 22 : 0;
  const activeScene = getActiveScene(project);
  const activeLayer = getActiveLayer(project);

  // Load any cel PNG data URLs not yet decoded into imageCacheRef
  useEffect(() => {
    let active = true;
    const neededUrls = new Set<string>();
    for (const layer of activeScene.layers) {
      const cel = getCelAtFrame(layer, project.timeline.currentFrame);
      if (cel?.imageDataUrl && isValidPngDataUrl(cel.imageDataUrl)) {
        neededUrls.add(cel.imageDataUrl);
      }
    }

    for (const url of neededUrls) {
      if (imageCacheRef.current.has(url) || loadingUrlsRef.current.has(url)) {
        continue;
      }
      loadingUrlsRef.current.add(url);
      void loadImageElement(url)
        .then((img) => {
          loadingUrlsRef.current.delete(url);
          if (!active) {
            return;
          }
          // Bound cache size cleanly so memory never grows unbounded
          if (imageCacheRef.current.size > 120) {
            const firstKey = imageCacheRef.current.keys().next().value;
            if (typeof firstKey === 'string') {
              imageCacheRef.current.delete(firstKey);
            }
          }
          imageCacheRef.current.set(url, img);
          setImageCacheVersion((v) => v + 1);
        })
        .catch(() => {
          loadingUrlsRef.current.delete(url);
        });
    }

    return () => {
      active = false;
    };
  }, [activeScene, project.timeline.currentFrame]);

  // Auto-fit viewport cleanly whenever a different project is opened
  useEffect(() => {
    if (fittedProjectIdRef.current === project.id) {
      return;
    }
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    fittedProjectIdRef.current = project.id;
    onChangeViewport(
      computeFitViewport(
        rect.width,
        rect.height,
        project.settings.width,
        project.settings.height,
        36,
        rulerSize,
      ),
    );
  }, [project.id, project.settings.width, project.settings.height, rulerSize, onChangeViewport]);

  const drawStageNow = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) {
      return;
    }

    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = Math.floor(rect.width);
    const cssHeight = Math.floor(rect.height);
    const targetW = Math.max(1, Math.floor(cssWidth * dpr));
    const targetH = Math.max(1, Math.floor(cssHeight * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const styles = getComputedStyle(document.documentElement);
    const rulerColor = styles.getPropertyValue('--bg-chrome').trim() || '#222222';
    const borderColor = styles.getPropertyValue('--border-strong').trim() || '#4a4a4a';
    const mutedText = styles.getPropertyValue('--text-muted').trim() || '#808080';

    const docW = project.settings.width;
    const docH = project.settings.height;
    const stage = getStageRect(viewport, cssWidth, cssHeight, docW, docH, rulerSize);

    // Clip workspace drawing area outside rulers
    ctx.save();
    ctx.beginPath();
    ctx.rect(rulerSize, rulerSize, Math.max(0, cssWidth - rulerSize), Math.max(0, cssHeight - rulerSize));
    ctx.clip();

    // Subtle elevation shadow behind document artboard
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle =
      backdropMode === 'light-paper'
        ? '#F6F5F1'
        : backdropMode === 'dark-matte'
          ? '#1E1E1E'
          : project.settings.backgroundTransparent
            ? '#ffffff'
            : project.settings.backgroundColor;
    ctx.fillRect(stage.x, stage.y, stage.width, stage.height);
    ctx.restore();

    // Artboard background fill or crisp integer-aligned transparency checkerboard
    ctx.save();
    ctx.beginPath();
    ctx.rect(stage.x, stage.y, stage.width, stage.height);
    ctx.clip();

    if (backdropMode === 'document' && project.settings.backgroundTransparent) {
      const tile = 10;
      const cols = Math.ceil(stage.width / tile);
      const rows = Math.ceil(stage.height / tile);
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#e8e8e8' : '#cccccc';
          ctx.fillRect(stage.x + col * tile, stage.y + row * tile, tile, tile);
        }
      }
    } else {
      ctx.fillStyle =
        backdropMode === 'light-paper'
          ? '#F6F5F1'
          : backdropMode === 'dark-matte'
            ? '#1E1E1E'
            : project.settings.backgroundColor;
      ctx.fillRect(stage.x, stage.y, stage.width, stage.height);
    }

    // Multi-layer Canvas 2D compositing in exact Z-order (bottom -> top)
    ctx.imageSmoothingEnabled = viewport.zoom < 4;
    const liveStroke = activeStrokeRef.current;

    for (const layer of activeScene.layers) {
      if (!layer.visible || layer.opacity <= 0) {
        continue;
      }

      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = blendModeToCanvasComposite(layer.blendMode);

      if (
        liveStroke &&
        !liveStroke.cancelled &&
        liveStroke.layerId === layer.id &&
        liveStroke.frame === project.timeline.currentFrame
      ) {
        // Draw pre-stroke cel pixels (or live erased canvas)
        ctx.drawImage(liveStroke.workingCanvas, stage.x, stage.y, stage.width, stage.height);
        // Composite live brush/pencil stroke with uniform opacity on top
        if (liveStroke.tool.tool !== 'eraser') {
          ctx.globalAlpha = layer.opacity * liveStroke.tool.opacity;
          ctx.drawImage(liveStroke.strokeCanvas, stage.x, stage.y, stage.width, stage.height);
        }
      } else {
        const cel = getCelAtFrame(layer, project.timeline.currentFrame);
        if (cel?.imageDataUrl) {
          const cachedImg = imageCacheRef.current.get(cel.imageDataUrl);
          if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
            ctx.drawImage(cachedImg, stage.x, stage.y, stage.width, stage.height);
          }
        }
      }
      ctx.restore();
    }

    // Pixel grid overlay when zoomed >= 600%
    if (viewport.zoom >= 6) {
      ctx.save();
      ctx.strokeStyle = 'rgba(128, 128, 128, 0.24)';
      ctx.lineWidth = 1;
      const startCol = Math.max(0, Math.floor((rulerSize - stage.x) / viewport.zoom));
      const endCol = Math.min(docW, Math.ceil((cssWidth - stage.x) / viewport.zoom));
      const startRow = Math.max(0, Math.floor((rulerSize - stage.y) / viewport.zoom));
      const endRow = Math.min(docH, Math.ceil((cssHeight - stage.y) / viewport.zoom));
      for (let x = startCol; x <= endCol; x += 1) {
        const sx = Math.round(stage.x + x * viewport.zoom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(sx, stage.y);
        ctx.lineTo(sx, stage.y + stage.height);
        ctx.stroke();
      }
      for (let y = startRow; y <= endRow; y += 1) {
        const sy = Math.round(stage.y + y * viewport.zoom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(stage.x, sy);
        ctx.lineTo(stage.x + stage.width, sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Optional proportional composition guide grid (rule of thirds + center registration)
    if (showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(128, 128, 128, 0.22)';
      ctx.lineWidth = 1;

      for (let i = 1; i <= 2; i += 1) {
        const gx = Math.round(stage.x + (stage.width * i) / 3) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, stage.y);
        ctx.lineTo(gx, stage.y + stage.height);
        ctx.stroke();

        const gy = Math.round(stage.y + (stage.height * i) / 3) + 0.5;
        ctx.beginPath();
        ctx.moveTo(stage.x, gy);
        ctx.lineTo(stage.x + stage.width, gy);
        ctx.stroke();
      }

      const cx = Math.round(stage.x + stage.width / 2) + 0.5;
      const cy = Math.round(stage.y + stage.height / 2) + 0.5;
      ctx.strokeStyle = 'rgba(59, 120, 255, 0.38)';
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy);
      ctx.lineTo(cx + 10, cy);
      ctx.moveTo(cx, cy - 10);
      ctx.lineTo(cx, cy + 10);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // End artboard clip

    // Crisp 1px artboard boundary
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(stage.x) - 0.5,
      Math.round(stage.y) - 0.5,
      Math.round(stage.width) + 1,
      Math.round(stage.height) + 1,
    );

    ctx.restore(); // End workspace clip

    // Dynamic zoom-aware document rulers
    if (showRulers) {
      ctx.fillStyle = rulerColor;
      ctx.fillRect(0, 0, cssWidth, rulerSize);
      ctx.fillRect(0, 0, rulerSize, cssHeight);

      ctx.strokeStyle = borderColor;
      ctx.beginPath();
      ctx.moveTo(0, rulerSize - 0.5);
      ctx.lineTo(cssWidth, rulerSize - 0.5);
      ctx.moveTo(rulerSize - 0.5, 0);
      ctx.lineTo(rulerSize - 0.5, cssHeight);
      ctx.stroke();

      ctx.fillStyle = mutedText;
      ctx.font = '10px "Cascadia Mono", Consolas, monospace';

      const stepDocPx = getRulerStep(viewport.zoom);
      const minDocX = Math.floor((rulerSize - stage.x) / viewport.zoom / stepDocPx) * stepDocPx;
      const maxDocX = Math.ceil((cssWidth - stage.x) / viewport.zoom / stepDocPx) * stepDocPx;
      for (let px = minDocX; px <= maxDocX; px += stepDocPx) {
        const rx = Math.round(stage.x + px * viewport.zoom) + 0.5;
        if (rx >= rulerSize && rx <= cssWidth) {
          ctx.beginPath();
          ctx.moveTo(rx, rulerSize - 6);
          ctx.lineTo(rx, rulerSize);
          ctx.stroke();
          ctx.fillText(String(px), rx + 3, 12);
        }
      }

      const minDocY = Math.floor((rulerSize - stage.y) / viewport.zoom / stepDocPx) * stepDocPx;
      const maxDocY = Math.ceil((cssHeight - stage.y) / viewport.zoom / stepDocPx) * stepDocPx;
      for (let py = minDocY; py <= maxDocY; py += stepDocPx) {
        const ry = Math.round(stage.y + py * viewport.zoom) + 0.5;
        if (ry >= rulerSize && ry <= cssHeight) {
          ctx.beginPath();
          ctx.moveTo(rulerSize - 6, ry);
          ctx.lineTo(rulerSize, ry);
          ctx.stroke();
          ctx.save();
          ctx.translate(11, ry + 3);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(String(py), 0, 0);
          ctx.restore();
        }
      }

      // Ruler corner junction box
      ctx.fillStyle = rulerColor;
      ctx.fillRect(0, 0, rulerSize - 1, rulerSize - 1);
    }

    ctx.restore();
  }, [project, activeScene, showGrid, showRulers, rulerSize, viewport, backdropMode, imageCacheVersion]);

  const scheduleDraw = useCallback(() => {
    if (drawRequestRef.current !== null) {
      return;
    }
    drawRequestRef.current = window.requestAnimationFrame(() => {
      drawRequestRef.current = null;
      drawStageNow();
    });
  }, [drawStageNow]);

  // Listen for Spacebar (temporary Hand pan) and Escape (cancel live stroke)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !event.repeat) {
        const tag = (event.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          setSpacePressed(true);
        }
      }
      if (event.key === 'Escape' && activeStrokeRef.current) {
        activeStrokeRef.current.cancelled = true;
        activeStrokeRef.current = null;
        scheduleDraw();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [scheduleDraw]);

  // Respond to external Fit-to-View requests (Ctrl+0 or View menu)
  useEffect(() => {
    if (fitTrigger <= 0) {
      return;
    }
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    onChangeViewport(
      computeFitViewport(
        rect.width,
        rect.height,
        project.settings.width,
        project.settings.height,
        36,
        rulerSize,
      ),
    );
  }, [fitTrigger, project.settings.width, project.settings.height, rulerSize, onChangeViewport]);

  useEffect(() => {
    drawStageNow();

    const container = containerRef.current;
    if (!container) {
      return;
    }
    const observer = new ResizeObserver(() => {
      scheduleDraw();
    });
    observer.observe(container);

    const mutationObserver = new MutationObserver(() => {
      scheduleDraw();
    });
    mutationObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });

    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
      if (drawRequestRef.current !== null) {
        window.cancelAnimationFrame(drawRequestRef.current);
        drawRequestRef.current = null;
      }
    };
  }, [drawStageNow, scheduleDraw]);

  const getLocalCoords = (event: React.PointerEvent | React.WheelEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    return {
      screenX: event.clientX - rect.left,
      screenY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
  };

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const coords = getLocalCoords(event);
    if (!coords) {
      return;
    }
    const factor = event.deltaY < 0 ? 1.14 : 1 / 1.14;
    onChangeViewport((prev) =>
      zoomAroundScreenPoint(
        prev,
        prev.zoom * factor,
        coords.screenX,
        coords.screenY,
        coords.width,
        coords.height,
        project.settings.width,
        project.settings.height,
        rulerSize,
      ),
    );
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const coords = getLocalCoords(event);
    if (!coords) {
      return;
    }

    // Middle mouse button, Spacebar + drag, or Hand tool initiates pan
    const wantsPan =
      event.button === 1 ||
      (event.button === 0 && (toolSettings.tool === 'hand' || spacePressed));

    if (wantsPan) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      panStateRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originPanX: viewport.panX,
        originPanY: viewport.panY,
      };
      return;
    }

    if (event.button !== 0) {
      return;
    }

    // Check layer lock / visibility before starting a raster stroke
    const editCheck = canEditLayer(activeLayer);
    if (!editCheck.editable || !activeLayer) {
      onBlockedDraw(editCheck.reason ?? 'Active layer cannot be edited.');
      return;
    }

    const docPoint = screenToCanvas(
      coords.screenX,
      coords.screenY,
      viewport,
      coords.width,
      coords.height,
      project.settings.width,
      project.settings.height,
      rulerSize,
    );

    const docW = project.settings.width;
    const docH = project.settings.height;

    const workingCanvas = document.createElement('canvas');
    workingCanvas.width = docW;
    workingCanvas.height = docH;
    const workingCtx = workingCanvas.getContext('2d');
    if (!workingCtx) {
      return;
    }

    const existingCel = getCelAtFrame(activeLayer, project.timeline.currentFrame);
    if (existingCel?.imageDataUrl) {
      const cached = imageCacheRef.current.get(existingCel.imageDataUrl);
      if (cached && cached.complete && cached.naturalWidth > 0) {
        workingCtx.drawImage(cached, 0, 0, docW, docH);
      }
    }

    const strokeCanvas = document.createElement('canvas');
    strokeCanvas.width = docW;
    strokeCanvas.height = docH;
    const strokeCtx = strokeCanvas.getContext('2d');
    if (!strokeCtx) {
      return;
    }

    const pressure = normalizePointerPressure(
      event.pressure,
      event.pointerType,
      toolSettings.pressureSensitivity,
    );
    const startPoint: StrokePoint = { x: docPoint.x, y: docPoint.y, pressure };

    const targetCtx = toolSettings.tool === 'eraser' ? workingCtx : strokeCtx;
    drawDabOnContext(targetCtx, startPoint, toolSettings);

    event.currentTarget.setPointerCapture(event.pointerId);
    activeStrokeRef.current = {
      pointerId: event.pointerId,
      layerId: activeLayer.id,
      frame: project.timeline.currentFrame,
      tool: { ...toolSettings },
      workingCanvas,
      strokeCanvas,
      lastPoint: startPoint,
      cancelled: false,
    };
    scheduleDraw();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const coords = getLocalCoords(event);
    if (!coords) {
      return;
    }

    const docPoint = screenToCanvas(
      coords.screenX,
      coords.screenY,
      viewport,
      coords.width,
      coords.height,
      project.settings.width,
      project.settings.height,
      rulerSize,
    );
    setCursorDocPos({
      x: Math.round(docPoint.x),
      y: Math.round(docPoint.y),
    });

    const pan = panStateRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      const dx = event.clientX - pan.startX;
      const dy = event.clientY - pan.startY;
      onChangeViewport((prev) => ({
        ...prev,
        panX: pan.originPanX + dx,
        panY: pan.originPanY + dy,
      }));
      return;
    }

    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== event.pointerId || stroke.cancelled) {
      return;
    }

    const pressure = normalizePointerPressure(
      event.pressure,
      event.pointerType,
      stroke.tool.pressureSensitivity,
    );
    const rawPoint: StrokePoint = { x: docPoint.x, y: docPoint.y, pressure };
    const smoothed = smoothStrokePoint(stroke.lastPoint, rawPoint, stroke.tool.smoothing);

    const targetCtx =
      stroke.tool.tool === 'eraser'
        ? stroke.workingCanvas.getContext('2d')
        : stroke.strokeCanvas.getContext('2d');
    if (targetCtx) {
      drawStrokeSegmentOnContext(targetCtx, stroke.lastPoint, smoothed, stroke.tool);
    }
    stroke.lastPoint = smoothed;
    scheduleDraw();
  };

  const finishPointerInteraction = (event: React.PointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (panStateRef.current?.pointerId === event.pointerId) {
      panStateRef.current = null;
      return;
    }

    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== event.pointerId) {
      return;
    }
    activeStrokeRef.current = null;

    if (cancelled || stroke.cancelled) {
      scheduleDraw();
      return;
    }

    // Merge scratch stroke canvas into working cel canvas cleanly
    if (stroke.tool.tool !== 'eraser') {
      const workingCtx = stroke.workingCanvas.getContext('2d');
      if (workingCtx) {
        workingCtx.save();
        workingCtx.globalAlpha = stroke.tool.opacity;
        workingCtx.drawImage(stroke.strokeCanvas, 0, 0);
        workingCtx.restore();
      }
    }

    const pngDataUrl = stroke.workingCanvas.toDataURL('image/png');
    // Pre-warm image cache synchronously via decoded Image to prevent flicker
    const prewarmImg = new Image();
    prewarmImg.onload = () => {
      imageCacheRef.current.set(pngDataUrl, prewarmImg);
      setImageCacheVersion((v) => v + 1);
    };
    prewarmImg.src = pngDataUrl;

    onCommitCelStroke(stroke.layerId, stroke.frame, pngDataUrl);
  };

  const handleFitView = () => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const rect = container.getBoundingClientRect();
    onChangeViewport(
      computeFitViewport(
        rect.width,
        rect.height,
        project.settings.width,
        project.settings.height,
        36,
        rulerSize,
      ),
    );
  };

  const handleActualSize = () => {
    onChangeViewport(computeActualSizeViewport());
  };

  const handleCenterCanvas = () => {
    onChangeViewport((prev) => centerViewport(prev));
  };

  const zoomPercent = Math.round(viewport.zoom * 100);
  const cursorClass =
    toolSettings.tool === 'hand' || spacePressed ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair';

  return (
    <main
      aria-label="Canvas Workspace"
      className="relative flex flex-1 flex-col overflow-hidden bg-[var(--bg-app)]"
    >
      <div
        ref={containerRef}
        className="relative flex-1 overflow-hidden"
        data-testid="canvas-stage-container"
        data-doc-width={project.settings.width}
        data-doc-height={project.settings.height}
        data-zoom-percent={zoomPercent}
      >
        <canvas
          ref={canvasRef}
          aria-label={`Animation canvas stage for ${project.metadata.name}, ${project.settings.width} by ${project.settings.height} pixels`}
          data-testid="studio-stage-canvas"
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishPointerInteraction(e, false)}
          onPointerCancel={(e) => finishPointerInteraction(e, true)}
          onPointerLeave={() => setCursorDocPos(null)}
          className={`block h-full w-full touch-none ${cursorClass}`}
        />
      </div>

      {/* Stage Viewport & Coordinate Controls Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11px] text-[var(--text-secondary)] select-none">
        <div className="flex items-center gap-3 font-studio-mono min-w-0">
          <span className="truncate">
            {project.settings.width} × {project.settings.height} px
          </span>
          <span aria-hidden="true" className="text-[var(--border-strong)]">
            ·
          </span>
          <span data-testid="stage-cursor-coords" className="w-28 whitespace-nowrap">
            {cursorDocPos ? `X: ${cursorDocPos.x}, Y: ${cursorDocPos.y}` : 'X: —, Y: —'}
          </span>
          <span aria-hidden="true" className="text-[var(--border-strong)]">
            ·
          </span>
          <span className="truncate">
            Layer: {activeLayer?.name ?? 'None'} · Frame {project.timeline.currentFrame}/
            {project.settings.totalFrames}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <label className="flex items-center gap-1 text-[11px]">
            <span className="sr-only">Canvas backdrop mode</span>
            <select
              aria-label="Canvas backdrop mode"
              value={backdropMode}
              onChange={(event) => setBackdropMode(event.target.value as StageBackdropMode)}
              className="h-5 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[11px] text-[var(--text-primary)]"
            >
              <option value="document">Document BG</option>
              <option value="light-paper">Light Paper</option>
              <option value="dark-matte">Dark Matte</option>
            </select>
          </label>

          <div className="mx-1 h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

          <button
            type="button"
            aria-label="Zoom out"
            title="Zoom Out (Ctrl+-)"
            onClick={() =>
              onChangeViewport((prev) => ({ ...prev, zoom: stepZoom(prev.zoom, 'out') }))
            }
            className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Minus className="h-3 w-3" aria-hidden="true" />
          </button>

          <select
            aria-label="Viewport zoom percentage"
            value={ZOOM_PRESETS.some((z) => Math.round(z * 100) === zoomPercent) ? String(zoomPercent) : 'custom'}
            onChange={(event) => {
              const val = event.target.value;
              if (val === 'fit') {
                handleFitView();
              } else if (val !== 'custom') {
                const nextZoom = Number(val) / 100;
                onChangeViewport((prev) => ({ ...prev, zoom: nextZoom }));
              }
            }}
            className="h-5 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 font-studio-mono text-[11px] text-[var(--text-primary)]"
          >
            {!ZOOM_PRESETS.some((z) => Math.round(z * 100) === zoomPercent) && (
              <option value="custom">{zoomPercent}%</option>
            )}
            {ZOOM_PRESETS.map((z) => {
              const pct = Math.round(z * 100);
              return (
                <option key={pct} value={String(pct)}>
                  {pct}%
                </option>
              );
            })}
            <option value="fit">Fit to View</option>
          </select>

          <button
            type="button"
            aria-label="Zoom in"
            title="Zoom In (Ctrl+=)"
            onClick={() =>
              onChangeViewport((prev) => ({ ...prev, zoom: stepZoom(prev.zoom, 'in') }))
            }
            className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleFitView}
            title="Fit Canvas to View (Ctrl+0)"
            className="inline-flex h-5 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            <span>Fit</span>
          </button>

          <button
            type="button"
            onClick={handleActualSize}
            title="100% Actual Size (Shift+1)"
            className="h-5 rounded px-1.5 font-studio-mono text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            100%
          </button>

          <button
            type="button"
            onClick={handleCenterCanvas}
            aria-label="Center canvas in viewport"
            title="Center Canvas"
            className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {viewport.panX !== 0 || viewport.panY !== 0 ? (
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Move className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </main>
  );
}
