import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Check,
  FlipHorizontal2,
  FlipVertical2,
  Maximize2,
  Minus,
  Move,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import type { ProjectDocument } from '../types/project';
import { rgbToHex } from '../utils/colorSystem';
import { loadImageElement } from '../utils/compositor';
import {
  blendModeToCanvasComposite,
  drawDabOnContext,
  drawSmoothQuadraticSegmentOnContext,
  drawStrokeSegmentOnContext,
  midpointStrokePoint,
  normalizePointerPressure,
  smoothStrokePoint,
  type StrokePoint,
  type ToolSettings,
} from '../utils/drawingEngine';
import { getCelAtFrame } from '../utils/frameOps';
import { canEditLayer, getActiveLayer, getActiveScene } from '../utils/layerOps';
import {
  computeOnionSkinEntries,
  renderTintedCelToOffscreen,
  type OnionSkinSettings,
} from '../utils/onionSkin';
import { isValidPngDataUrl } from '../utils/projectValidation';
import {
  clearSelectionPixelsOnCanvas,
  computeTransformedSelection,
  createInitialTransform,
  createLassoSelection,
  createRectSelection,
  drawTransformedBufferOnContext,
  extractSelectionToCanvas,
  getTransformCenter,
  getTransformHandlePositions,
  hitTestTransformHandle,
  type Point2D,
  type SelectionState,
  type TransformHandle,
  type TransformState,
} from '../utils/selectionOps';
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

export interface CanvasStageHandle {
  startTransform: () => boolean;
  commitTransform: () => boolean;
  cancelTransform: () => void;
  flipTransform: (axis: 'x' | 'y') => void;
  deleteSelectionPixels: () => boolean;
}

interface CanvasStageProps {
  project: ProjectDocument;
  showGrid: boolean;
  showRulers: boolean;
  toolSettings: ToolSettings;
  onionSkin: OnionSkinSettings;
  isPlaying: boolean;
  selection: SelectionState | null;
  transform: TransformState | null;
  viewport: ViewportState;
  fitTrigger?: number;
  onChangeViewport: (next: ViewportState | ((prev: ViewportState) => ViewportState)) => void;
  onChangeSelection: (next: SelectionState | null) => void;
  onChangeTransform: (next: TransformState | null) => void;
  onPickColor: (hex: string) => void;
  onCommitCelStroke: (layerId: string, frame: number, pngDataUrl: string) => void;
  onBlockedDraw: (reason: string) => void;
}

export const CanvasStage = forwardRef<CanvasStageHandle, CanvasStageProps>(function CanvasStage(
  {
    project,
    showGrid,
    showRulers,
    toolSettings,
    onionSkin,
    isPlaying,
    selection,
    transform,
    viewport,
    fitTrigger = 0,
    onChangeViewport,
    onChangeSelection,
    onChangeTransform,
    onPickColor,
    onCommitCelStroke,
    onBlockedDraw,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [backdropMode, setBackdropMode] = useState<StageBackdropMode>('document');
  const [cursorDocPos, setCursorDocPos] = useState<{ x: number; y: number } | null>(null);
  const [imageCacheVersion, setImageCacheVersion] = useState(0);

  // Offscreen caches & live stroke state (never triggers React re-renders at 60Hz)
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const loadingUrlsRef = useRef<Set<string>>(new Set());
  const onionScratchRef = useRef<HTMLCanvasElement | null>(null);
  const fittedProjectIdRef = useRef<string | null>(null);
  const antsPhaseRef = useRef(0);

  // Phase 13 smooth quadratic Bézier stroke accumulator
  const activeStrokeRef = useRef<{
    pointerId: number;
    layerId: string;
    frame: number;
    tool: ToolSettings;
    workingCanvas: HTMLCanvasElement;
    strokeCanvas: HTMLCanvasElement;
    lastPoint: StrokePoint;
    lastMid: StrokePoint | null;
    pointCount: number;
    cancelled: boolean;
  } | null>(null);

  // Phase 11 live marquee / lasso drag state
  const draftSelectionRef = useRef<{
    pointerId: number;
    kind: 'rect' | 'lasso';
    start: Point2D;
    current: Point2D;
    points: Point2D[];
  } | null>(null);

  // Phase 11 active floating transform buffers
  const transformSessionRef = useRef<{
    layerId: string;
    frame: number;
    baseCanvas: HTMLCanvasElement;
    floatingBuffer: HTMLCanvasElement;
    state: TransformState;
  } | null>(null);

  const transformDragRef = useRef<{
    pointerId: number;
    handle: TransformHandle;
    startDoc: Point2D;
    originTransform: TransformState;
    startAngleRad: number;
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

  // Load cel PNGs for current frame AND any active onion-skin neighbouring frames
  useEffect(() => {
    let active = true;
    const neededUrls = new Set<string>();
    const framesToLoad = new Set<number>([project.timeline.currentFrame]);

    if (onionSkin.enabled && !isPlaying) {
      const entries = computeOnionSkinEntries(
        project.timeline.currentFrame,
        project.settings.totalFrames,
        onionSkin,
      );
      for (const entry of entries) {
        framesToLoad.add(entry.frame);
      }
    }

    for (const layer of activeScene.layers) {
      for (const frame of framesToLoad) {
        const cel = getCelAtFrame(layer, frame);
        if (cel?.imageDataUrl && isValidPngDataUrl(cel.imageDataUrl)) {
          neededUrls.add(cel.imageDataUrl);
        }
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
          if (imageCacheRef.current.size > 160) {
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
  }, [activeScene, project.timeline.currentFrame, project.settings.totalFrames, onionSkin, isPlaying]);

  // Helper: build a fresh working canvas containing the active cel pixels
  const buildActiveCelCanvas = useCallback((): HTMLCanvasElement | null => {
    if (!activeLayer) return null;
    const docW = project.settings.width;
    const docH = project.settings.height;
    const working = document.createElement('canvas');
    working.width = docW;
    working.height = docH;
    const wCtx = working.getContext('2d');
    if (!wCtx) return null;

    const existingCel = getCelAtFrame(activeLayer, project.timeline.currentFrame);
    if (existingCel?.imageDataUrl) {
      const cached = imageCacheRef.current.get(existingCel.imageDataUrl);
      if (cached && cached.complete && cached.naturalWidth > 0) {
        wCtx.drawImage(cached, 0, 0, docW, docH);
      }
    }
    return working;
  }, [activeLayer, project.settings.width, project.settings.height, project.timeline.currentFrame]);

  const prewarmAndCommit = useCallback(
    (layerId: string, frame: number, canvas: HTMLCanvasElement) => {
      const pngDataUrl = canvas.toDataURL('image/png');
      const prewarmImg = new Image();
      prewarmImg.onload = () => {
        imageCacheRef.current.set(pngDataUrl, prewarmImg);
        setImageCacheVersion((v) => v + 1);
      };
      prewarmImg.src = pngDataUrl;
      onCommitCelStroke(layerId, frame, pngDataUrl);
    },
    [onCommitCelStroke],
  );

  // Cancel transform automatically if active layer or frame changes underneath
  useEffect(() => {
    const session = transformSessionRef.current;
    if (
      session &&
      (session.layerId !== activeLayer?.id || session.frame !== project.timeline.currentFrame)
    ) {
      transformSessionRef.current = null;
      transformDragRef.current = null;
      onChangeTransform(null);
    }
  }, [activeLayer?.id, project.timeline.currentFrame, onChangeTransform]);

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
    const accentColor = styles.getPropertyValue('--accent').trim() || '#3B78FF';

    const docW = project.settings.width;
    const docH = project.settings.height;
    const stage = getStageRect(viewport, cssWidth, cssHeight, docW, docH, rulerSize);

    // Clip workspace drawing area outside rulers
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      rulerSize,
      rulerSize,
      Math.max(0, cssWidth - rulerSize),
      Math.max(0, cssHeight - rulerSize),
    );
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

    ctx.imageSmoothingEnabled = viewport.zoom < 4;

    // Phase 10: Onion Skinning tinted neighbouring frames (hidden during active playback)
    if (onionSkin.enabled && !isPlaying) {
      const entries = computeOnionSkinEntries(
        project.timeline.currentFrame,
        project.settings.totalFrames,
        onionSkin,
      );
      if (entries.length > 0) {
        if (!onionScratchRef.current) {
          onionScratchRef.current = document.createElement('canvas');
        }
        const scratch = onionScratchRef.current;

        for (const entry of entries) {
          for (const layer of activeScene.layers) {
            if (!layer.visible || layer.opacity <= 0) continue;
            if (onionSkin.onlyActiveLayer && layer.id !== activeLayer?.id) continue;

            const currentCel = getCelAtFrame(layer, project.timeline.currentFrame);
            const ghostCel = getCelAtFrame(layer, entry.frame);
            // Skip if it is the exact same held cel as the current frame
            if (!ghostCel?.imageDataUrl || (currentCel && ghostCel.id === currentCel.id)) {
              continue;
            }
            const cachedImg = imageCacheRef.current.get(ghostCel.imageDataUrl);
            if (!cachedImg || !cachedImg.complete || cachedImg.naturalWidth <= 0) {
              continue;
            }
            const tinted = renderTintedCelToOffscreen(
              cachedImg,
              docW,
              docH,
              entry.tintColor,
              scratch,
            );
            if (tinted) {
              ctx.save();
              ctx.globalAlpha = entry.opacity * layer.opacity;
              ctx.drawImage(tinted, stage.x, stage.y, stage.width, stage.height);
              ctx.restore();
            }
          }
        }
      }
    }

    // Multi-layer Canvas 2D compositing in exact Z-order (bottom -> top)
    const liveStroke = activeStrokeRef.current;
    const transformSession = transformSessionRef.current;

    for (const layer of activeScene.layers) {
      if (!layer.visible || layer.opacity <= 0) {
        continue;
      }

      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = blendModeToCanvasComposite(layer.blendMode);

      if (
        transformSession &&
        transformSession.layerId === layer.id &&
        transformSession.frame === project.timeline.currentFrame
      ) {
        // Draw base cel pixels outside selection, then floating transformed buffer in doc space
        ctx.drawImage(transformSession.baseCanvas, stage.x, stage.y, stage.width, stage.height);
        ctx.save();
        ctx.translate(stage.x, stage.y);
        ctx.scale(viewport.zoom, viewport.zoom);
        drawTransformedBufferOnContext(
          ctx,
          transformSession.floatingBuffer,
          transformSession.state,
        );
        ctx.restore();
      } else if (
        liveStroke &&
        !liveStroke.cancelled &&
        liveStroke.layerId === layer.id &&
        liveStroke.frame === project.timeline.currentFrame
      ) {
        ctx.drawImage(liveStroke.workingCanvas, stage.x, stage.y, stage.width, stage.height);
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

    // Optional proportional composition guide grid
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

    // Phase 11: Draft selection preview OR active marching-ants selection overlay
    const toScreen = (pt: Point2D) => ({
      x: stage.x + pt.x * viewport.zoom,
      y: stage.y + pt.y * viewport.zoom,
    });

    const draftSel = draftSelectionRef.current;
    if (draftSel) {
      ctx.save();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = accentColor;
      ctx.setLineDash([5, 4]);
      if (draftSel.kind === 'rect') {
        const a = toScreen(draftSel.start);
        const b = toScreen(draftSel.current);
        ctx.strokeRect(
          Math.min(a.x, b.x),
          Math.min(a.y, b.y),
          Math.abs(b.x - a.x),
          Math.abs(b.y - a.y),
        );
      } else if (draftSel.points.length >= 2) {
        ctx.beginPath();
        const first = toScreen(draftSel.points[0]!);
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < draftSel.points.length; i += 1) {
          const p = toScreen(draftSel.points[i]!);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (selection && !transformSessionRef.current) {
      ctx.save();
      ctx.beginPath();
      if (selection.kind === 'rect') {
        const tl = toScreen({ x: selection.bounds.x, y: selection.bounds.y });
        ctx.rect(
          tl.x,
          tl.y,
          selection.bounds.width * viewport.zoom,
          selection.bounds.height * viewport.zoom,
        );
      } else if (selection.polygon.length >= 3) {
        const first = toScreen(selection.polygon[0]!);
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < selection.polygon.length; i += 1) {
          const p = toScreen(selection.polygon[i]!);
          ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
      }
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = '#FFFFFF';
      ctx.setLineDash([]);
      ctx.stroke();
      ctx.strokeStyle = '#111111';
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -antsPhaseRef.current;
      ctx.stroke();
      ctx.restore();
    }

    // Phase 11: Interactive Transform bounding box & handles
    if (transformSessionRef.current) {
      const tState = transformSessionRef.current.state;
      const handles = getTransformHandlePositions(tState, viewport.zoom);
      const nw = toScreen(handles.nw);
      const ne = toScreen(handles.ne);
      const se = toScreen(handles.se);
      const sw = toScreen(handles.sw);
      const n = toScreen(handles.n);
      const rot = toScreen(handles.rotate);

      ctx.save();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(nw.x, nw.y);
      ctx.lineTo(ne.x, ne.y);
      ctx.lineTo(se.x, se.y);
      ctx.lineTo(sw.x, sw.y);
      ctx.closePath();
      ctx.stroke();

      // Rotation stem
      ctx.beginPath();
      ctx.moveTo(n.x, n.y);
      ctx.lineTo(rot.x, rot.y);
      ctx.stroke();

      // 8 square resize handles
      const boxHandles: Point2D[] = [
        nw,
        n,
        ne,
        toScreen(handles.e),
        se,
        toScreen(handles.s),
        sw,
        toScreen(handles.w),
      ];
      for (const hPt of boxHandles) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.5;
        ctx.fillRect(hPt.x - 4, hPt.y - 4, 8, 8);
        ctx.strokeRect(hPt.x - 4, hPt.y - 4, 8, 8);
      }

      // Circular rotation handle
      ctx.beginPath();
      ctx.arc(rot.x, rot.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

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

      ctx.fillStyle = rulerColor;
      ctx.fillRect(0, 0, rulerSize - 1, rulerSize - 1);
    }

    ctx.restore();
  }, [
    project,
    activeScene,
    activeLayer,
    showGrid,
    showRulers,
    rulerSize,
    viewport,
    backdropMode,
    onionSkin,
    isPlaying,
    selection,
    transform,
    imageCacheVersion,
  ]);

  const scheduleDraw = useCallback(() => {
    if (drawRequestRef.current !== null) {
      return;
    }
    drawRequestRef.current = window.requestAnimationFrame(() => {
      drawRequestRef.current = null;
      drawStageNow();
    });
  }, [drawStageNow]);

  // Animate marching ants gently ONLY while a static selection exists (zero idle CPU waste)
  useEffect(() => {
    if (!selection || transform) {
      return;
    }
    const timer = window.setInterval(() => {
      antsPhaseRef.current = (antsPhaseRef.current + 1) % 10;
      scheduleDraw();
    }, 110);
    return () => window.clearInterval(timer);
  }, [selection, transform, scheduleDraw]);

  // Expose Phase 11 transform & selection pixel operations cleanly to parent App
  const startTransformImpl = useCallback((): boolean => {
    if (!selection || !activeLayer) return false;
    const editCheck = canEditLayer(activeLayer);
    if (!editCheck.editable) {
      onBlockedDraw(editCheck.reason ?? 'Active layer cannot be transformed.');
      return false;
    }
    if (transformSessionRef.current) {
      return true;
    }
    const working = buildActiveCelCanvas();
    if (!working) return false;

    const floatingBuffer = extractSelectionToCanvas(working, selection);
    const initialState = createInitialTransform(selection);
    transformSessionRef.current = {
      layerId: activeLayer.id,
      frame: project.timeline.currentFrame,
      baseCanvas: working,
      floatingBuffer,
      state: initialState,
    };
    onChangeTransform(initialState);
    scheduleDraw();
    return true;
  }, [
    selection,
    activeLayer,
    project.timeline.currentFrame,
    buildActiveCelCanvas,
    onBlockedDraw,
    onChangeTransform,
    scheduleDraw,
  ]);

  const commitTransformImpl = useCallback((): boolean => {
    const session = transformSessionRef.current;
    if (!session) return false;
    const baseCtx = session.baseCanvas.getContext('2d');
    if (baseCtx) {
      drawTransformedBufferOnContext(baseCtx, session.floatingBuffer, session.state);
    }
    const finalSelection = computeTransformedSelection(session.state);
    transformSessionRef.current = null;
    transformDragRef.current = null;
    onChangeTransform(null);
    onChangeSelection(finalSelection);
    prewarmAndCommit(session.layerId, session.frame, session.baseCanvas);
    scheduleDraw();
    return true;
  }, [onChangeTransform, onChangeSelection, prewarmAndCommit, scheduleDraw]);

  const cancelTransformImpl = useCallback(() => {
    if (!transformSessionRef.current) return;
    transformSessionRef.current = null;
    transformDragRef.current = null;
    onChangeTransform(null);
    scheduleDraw();
  }, [onChangeTransform, scheduleDraw]);

  const flipTransformImpl = useCallback(
    (axis: 'x' | 'y') => {
      const session = transformSessionRef.current;
      if (!session) return;
      const next: TransformState = {
        ...session.state,
        flipX: axis === 'x' ? !session.state.flipX : session.state.flipX,
        flipY: axis === 'y' ? !session.state.flipY : session.state.flipY,
      };
      session.state = next;
      onChangeTransform(next);
      scheduleDraw();
    },
    [onChangeTransform, scheduleDraw],
  );

  const deleteSelectionPixelsImpl = useCallback((): boolean => {
    if (!selection || !activeLayer) return false;
    const editCheck = canEditLayer(activeLayer);
    if (!editCheck.editable) {
      onBlockedDraw(editCheck.reason ?? 'Active layer cannot be edited.');
      return false;
    }
    if (transformSessionRef.current) {
      // Deleting while transforming drops the floating pixels and commits the cleared base
      const session = transformSessionRef.current;
      transformSessionRef.current = null;
      transformDragRef.current = null;
      onChangeTransform(null);
      prewarmAndCommit(session.layerId, session.frame, session.baseCanvas);
      scheduleDraw();
      return true;
    }
    const working = buildActiveCelCanvas();
    if (!working) return false;
    clearSelectionPixelsOnCanvas(working, selection);
    prewarmAndCommit(activeLayer.id, project.timeline.currentFrame, working);
    scheduleDraw();
    return true;
  }, [
    selection,
    activeLayer,
    project.timeline.currentFrame,
    buildActiveCelCanvas,
    onBlockedDraw,
    onChangeTransform,
    prewarmAndCommit,
    scheduleDraw,
  ]);

  useImperativeHandle(
    ref,
    () => ({
      startTransform: startTransformImpl,
      commitTransform: commitTransformImpl,
      cancelTransform: cancelTransformImpl,
      flipTransform: flipTransformImpl,
      deleteSelectionPixels: deleteSelectionPixelsImpl,
    }),
    [
      startTransformImpl,
      commitTransformImpl,
      cancelTransformImpl,
      flipTransformImpl,
      deleteSelectionPixelsImpl,
    ],
  );

  // Escape cancels active stroke or active transform; Enter commits active transform
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (activeStrokeRef.current) {
          activeStrokeRef.current.cancelled = true;
          activeStrokeRef.current = null;
          scheduleDraw();
        } else if (transformSessionRef.current) {
          event.preventDefault();
          cancelTransformImpl();
        }
      } else if (event.key === 'Enter' && transformSessionRef.current) {
        const tag = (event.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          event.preventDefault();
          commitTransformImpl();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scheduleDraw, cancelTransformImpl, commitTransformImpl]);

  // Respond to external Fit-to-View requests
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

    // Middle mouse button, Hand tool, or Alt+drag initiates smooth viewport pan
    const wantsPan =
      event.button === 1 ||
      (event.button === 0 && (toolSettings.tool === 'hand' || event.altKey));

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

    // Phase 12: Pixel-accurate canvas Eyedropper
    if (toolSettings.tool === 'eyedropper') {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const dpr = window.devicePixelRatio || 1;
        const px = Math.max(0, Math.min(canvas.width - 1, Math.round(coords.screenX * dpr)));
        const py = Math.max(0, Math.min(canvas.height - 1, Math.round(coords.screenY * dpr)));
        const data = ctx.getImageData(px, py, 1, 1).data;
        const hex = rgbToHex({ r: data[0] ?? 0, g: data[1] ?? 0, b: data[2] ?? 0 });
        onPickColor(hex);
      }
      return;
    }

    // Phase 11: Interactive Transform Handle Dragging
    const tSession = transformSessionRef.current;
    if (tSession) {
      const hit = hitTestTransformHandle(docPoint, tSession.state, viewport.zoom);
      if (hit) {
        event.currentTarget.setPointerCapture(event.pointerId);
        const center = getTransformCenter(tSession.state);
        transformDragRef.current = {
          pointerId: event.pointerId,
          handle: hit,
          startDoc: docPoint,
          originTransform: { ...tSession.state },
          startAngleRad: Math.atan2(docPoint.y - center.y, docPoint.x - center.x),
        };
      } else {
        // Clicking outside transform box commits cleanly
        commitTransformImpl();
      }
      return;
    }

    // Phase 11: Rectangular & Lasso Selection tools
    if (toolSettings.tool === 'select-rect' || toolSettings.tool === 'select-lasso') {
      event.currentTarget.setPointerCapture(event.pointerId);
      draftSelectionRef.current = {
        pointerId: event.pointerId,
        kind: toolSettings.tool === 'select-rect' ? 'rect' : 'lasso',
        start: docPoint,
        current: docPoint,
        points: [docPoint],
      };
      scheduleDraw();
      return;
    }

    // Check layer lock / visibility before starting a raster stroke
    const editCheck = canEditLayer(activeLayer);
    if (!editCheck.editable || !activeLayer) {
      onBlockedDraw(editCheck.reason ?? 'Active layer cannot be edited.');
      return;
    }

    const docW = project.settings.width;
    const docH = project.settings.height;
    const workingCanvas = buildActiveCelCanvas();
    if (!workingCanvas) {
      return;
    }
    const workingCtx = workingCanvas.getContext('2d');
    if (!workingCtx) {
      return;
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
      lastMid: null,
      pointCount: 1,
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

    // Phase 11: Interactive Transform Handle Drag
    const tDrag = transformDragRef.current;
    const tSession = transformSessionRef.current;
    if (tDrag && tSession && tDrag.pointerId === event.pointerId) {
      const origin = tDrag.originTransform;
      if (tDrag.handle === 'move') {
        const next: TransformState = {
          ...origin,
          offsetX: origin.offsetX + (docPoint.x - tDrag.startDoc.x),
          offsetY: origin.offsetY + (docPoint.y - tDrag.startDoc.y),
        };
        tSession.state = next;
        onChangeTransform(next);
        scheduleDraw();
        return;
      }

      if (tDrag.handle === 'rotate') {
        const center = getTransformCenter(origin);
        const angleRad = Math.atan2(docPoint.y - center.y, docPoint.x - center.x);
        const deltaDeg = ((angleRad - tDrag.startAngleRad) * 180) / Math.PI;
        let nextDeg = origin.rotationDeg + deltaDeg;
        if (event.shiftKey) {
          nextDeg = Math.round(nextDeg / 15) * 15;
        }
        const next: TransformState = { ...origin, rotationDeg: nextDeg };
        tSession.state = next;
        onChangeTransform(next);
        scheduleDraw();
        return;
      }

      // Scale handles (nw, n, ne, e, se, s, sw, w)
      const center = getTransformCenter(origin);
      const rad = (-origin.rotationDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const dx = docPoint.x - center.x;
      const dy = docPoint.y - center.y;
      const localX = dx * cos - dy * sin;
      const localY = dx * sin + dy * cos;

      const halfW = Math.max(4, origin.width / 2);
      const halfH = Math.max(4, origin.height / 2);
      let nextScaleX = origin.scaleX;
      let nextScaleY = origin.scaleY;

      if (tDrag.handle.includes('e') || tDrag.handle.includes('w')) {
        nextScaleX = Math.max(0.1, Math.min(8, Math.abs(localX) / halfW));
      }
      if (tDrag.handle.includes('n') || tDrag.handle.includes('s')) {
        nextScaleY = Math.max(0.1, Math.min(8, Math.abs(localY) / halfH));
      }
      if (event.shiftKey && tDrag.handle.length === 2) {
        const uniform = Math.max(nextScaleX, nextScaleY);
        nextScaleX = uniform;
        nextScaleY = uniform;
      }

      const next: TransformState = { ...origin, scaleX: nextScaleX, scaleY: nextScaleY };
      tSession.state = next;
      onChangeTransform(next);
      scheduleDraw();
      return;
    }

    // Phase 11: Draft Selection Marquee / Lasso
    const draftSel = draftSelectionRef.current;
    if (draftSel && draftSel.pointerId === event.pointerId) {
      draftSel.current = docPoint;
      if (draftSel.kind === 'lasso') {
        const prev = draftSel.points[draftSel.points.length - 1];
        if (!prev || Math.hypot(docPoint.x - prev.x, docPoint.y - prev.y) >= 3) {
          draftSel.points.push(docPoint);
        }
      }
      scheduleDraw();
      return;
    }

    // Phase 13: Smooth Quadratic Bézier Spline Stroke Rendering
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
      const nextMid = midpointStrokePoint(stroke.lastPoint, smoothed);
      if (stroke.lastMid === null) {
        drawStrokeSegmentOnContext(targetCtx, stroke.lastPoint, nextMid, stroke.tool);
      } else {
        drawSmoothQuadraticSegmentOnContext(
          targetCtx,
          stroke.lastMid,
          stroke.lastPoint,
          nextMid,
          stroke.tool,
        );
      }
      stroke.lastMid = nextMid;
    }

    stroke.lastPoint = smoothed;
    stroke.pointCount += 1;
    scheduleDraw();
  };

  const finishPointerInteraction = (
    event: React.PointerEvent<HTMLCanvasElement>,
    cancelled: boolean,
  ) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (panStateRef.current?.pointerId === event.pointerId) {
      panStateRef.current = null;
      return;
    }

    if (transformDragRef.current?.pointerId === event.pointerId) {
      transformDragRef.current = null;
      return;
    }

    const draftSel = draftSelectionRef.current;
    if (draftSel && draftSel.pointerId === event.pointerId) {
      draftSelectionRef.current = null;
      if (!cancelled) {
        const created =
          draftSel.kind === 'rect'
            ? createRectSelection(
                draftSel.start,
                draftSel.current,
                project.settings.width,
                project.settings.height,
              )
            : createLassoSelection(
                draftSel.points,
                project.settings.width,
                project.settings.height,
              );
        onChangeSelection(created);
      }
      scheduleDraw();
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

    // Flush the trailing half-segment from lastMid to lastPoint so stroke ends cleanly at pointer
    if (stroke.lastMid) {
      const targetCtx =
        stroke.tool.tool === 'eraser'
          ? stroke.workingCanvas.getContext('2d')
          : stroke.strokeCanvas.getContext('2d');
      if (targetCtx) {
        drawStrokeSegmentOnContext(targetCtx, stroke.lastMid, stroke.lastPoint, stroke.tool);
      }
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

    prewarmAndCommit(stroke.layerId, stroke.frame, stroke.workingCanvas);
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
    toolSettings.tool === 'hand'
      ? 'cursor-grab active:cursor-grabbing'
      : toolSettings.tool === 'eyedropper'
        ? 'cursor-copy'
        : 'cursor-crosshair';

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

        {/* Compact floating Transform bar only visible during active transform mode */}
        {transform && (
          <div
            role="toolbar"
            aria-label="Transform actions"
            data-testid="stage-transform-toolbar"
            className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs shadow-lg"
          >
            <span className="font-studio-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
              {Math.round(transform.scaleX * 100)}% · {Math.round(transform.rotationDeg)}°
            </span>
            <div className="mx-1 h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => flipTransformImpl('x')}
              title="Flip Horizontal"
              className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
              <span>Flip H</span>
            </button>
            <button
              type="button"
              onClick={() => flipTransformImpl('y')}
              title="Flip Vertical"
              className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <FlipVertical2 className="h-3 w-3" aria-hidden="true" />
              <span>Flip V</span>
            </button>
            <button
              type="button"
              onClick={() => commitTransformImpl()}
              title="Apply Transform (Enter)"
              className="inline-flex h-6 items-center gap-1 rounded bg-[var(--accent)] px-2.5 text-[11px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              <span>Apply</span>
            </button>
            <button
              type="button"
              onClick={() => cancelTransformImpl()}
              title="Cancel Transform (Escape)"
              className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          </div>
        )}
      </div>

      {/* Stage Viewport & Coordinate Controls Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11px] text-[var(--text-secondary)] select-none">
        <div className="flex min-w-0 items-center gap-3 font-studio-mono">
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

        <div className="flex shrink-0 items-center gap-1.5">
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
            value={
              ZOOM_PRESETS.some((z) => Math.round(z * 100) === zoomPercent)
                ? String(zoomPercent)
                : 'custom'
            }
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
});
