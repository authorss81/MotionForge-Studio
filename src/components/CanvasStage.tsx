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
  RotateCw,
  X,
} from 'lucide-react';
import type { ProjectDocument, VectorShape } from '../types/project';
import { rgbToHex } from '../utils/colorSystem';
import { loadImageElement } from '../utils/compositor';
import {
  blendModeToCanvasComposite,
  computeVelocityTaperPressure,
  drawDabOnContext,
  drawSmoothQuadraticSegmentOnContext,
  drawStrokeSegmentOnContext,
  midpointStrokePoint,
  normalizePointerPressure,
  smoothStrokePoint,
  stepPulledStringPoint,
  type StrokePoint,
  type ToolSettings,
} from '../utils/drawingEngine';
import {
  buildRegularPolygonVertices,
  constrainShapeEndPoint,
  drawGeometricShapeOnContext,
  floodFillRgbaBuffer,
  type FillSettings,
  type ShapeSettings,
} from '../utils/fillAndShapeEngine';
import { getCelAtFrame } from '../utils/frameOps';
import {
  evaluateLayerTransformAtFrame,
  isIdentityTransform,
  type EvaluatedLayerTransform,
} from '../utils/keyframeEngine';
import { canEditLayer, getActiveLayer, getActiveScene } from '../utils/layerOps';
import {
  computeOnionSkinEntries,
  renderTintedCelToOffscreen,
  type OnionSkinSettings,
} from '../utils/onionSkin';
import { generateId, isValidPngDataUrl } from '../utils/projectValidation';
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
  buildSmoothVectorNodes,
  buildVectorEllipseNodes,
  buildVectorRectNodes,
  eraseVectorSegmentToIntersection,
  hitTestVectorNode,
  hitTestVectorShape,
  moveVectorNodePart,
  renderVectorShapesOnContext,
  translateVectorShape,
  type VectorToolSettings,
} from '../utils/vectorEngine';
import {
  ZOOM_PRESETS,
  canvasToScreen,
  centerViewport,
  computeActualSizeViewport,
  computeFitViewport,
  getRulerStep,
  getStageRect,
  resetViewportOrientation,
  rotateViewport,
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

function mapDocPointByLayerTransform(
  pt: Point2D,
  kf: EvaluatedLayerTransform,
  docW: number,
  docH: number,
  inverse = false,
): Point2D {
  if (isIdentityTransform(kf)) return pt;
  const cx = docW * 0.5;
  const cy = docH * 0.5;
  const rad = (kf.rotation * Math.PI) / 180;
  const sx = Math.max(0.05, kf.scaleX / 100);
  const sy = Math.max(0.05, kf.scaleY / 100);

  if (!inverse) {
    const dx = (pt.x - cx) * sx;
    const dy = (pt.y - cy) * sy;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return {
      x: cx + kf.positionX + dx * c - dy * s,
      y: cy + kf.positionY + dx * s + dy * c,
    };
  }

  const tx = pt.x - cx - kf.positionX;
  const ty = pt.y - cy - kf.positionY;
  const c = Math.cos(-rad);
  const s = Math.sin(-rad);
  const rx = tx * c - ty * s;
  const ry = tx * s + ty * c;
  return {
    x: cx + rx / sx,
    y: cy + ry / sy,
  };
}

interface CanvasStageProps {
  project: ProjectDocument;
  showGrid: boolean;
  showRulers: boolean;
  showSafeZones: boolean;
  soloLayerId: string | null;
  onionLoopBounds: { start: number; end: number } | null;
  toolSettings: ToolSettings;
  fillSettings: FillSettings;
  shapeSettings: ShapeSettings;
  vectorSettings: VectorToolSettings;
  selectedVectorShapeId: string | null;
  onionSkin: OnionSkinSettings;
  isPlaying: boolean;
  selection: SelectionState | null;
  transform: TransformState | null;
  viewport: ViewportState;
  fitTrigger?: number;
  onChangeViewport: (next: ViewportState | ((prev: ViewportState) => ViewportState)) => void;
  onChangeSelection: (next: SelectionState | null) => void;
  onChangeTransform: (next: TransformState | null) => void;
  onSelectVectorShape: (shapeId: string | null) => void;
  onPickColor: (hex: string) => void;
  onCommitCelStroke: (layerId: string, frame: number, pngDataUrl: string) => void;
  onCommitVectorShapes: (layerId: string, frame: number, shapes: VectorShape[]) => void;
  onBlockedDraw: (reason: string) => void;
}

export const CanvasStage = forwardRef<CanvasStageHandle, CanvasStageProps>(function CanvasStage(
  {
    project,
    showGrid,
    showRulers,
    showSafeZones,
    soloLayerId,
    onionLoopBounds,
    toolSettings,
    fillSettings,
    shapeSettings,
    vectorSettings,
    selectedVectorShapeId,
    onionSkin,
    isPlaying,
    selection,
    transform,
    viewport,
    fitTrigger = 0,
    onChangeViewport,
    onChangeSelection,
    onChangeTransform,
    onSelectVectorShape,
    onPickColor,
    onCommitCelStroke,
    onCommitVectorShapes,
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
  const celCanvasCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const loadingUrlsRef = useRef<Set<string>>(new Set());
  const onionScratchRef = useRef<HTMLCanvasElement | null>(null);
  const vectorOnionScratchRef = useRef<HTMLCanvasElement | null>(null);
  const alphaLockScratchRef = useRef<HTMLCanvasElement | null>(null);
  const fittedProjectIdRef = useRef<string | null>(null);
  const antsPhaseRef = useRef(0);

  // Live screen cursor & pulled-string tether refs (60fps canvas overlay without React re-renders)
  const cursorScreenRef = useRef<{ x: number; y: number } | null>(null);
  const liveStringTargetRef = useRef<Point2D | null>(null);

  // Smooth quadratic Bézier + Pulled-String + Velocity Taper + Alpha-Lock stroke accumulator
  const activeStrokeRef = useRef<{
    pointerId: number;
    layerId: string;
    frame: number;
    alphaLock: boolean;
    tool: ToolSettings;
    workingCanvas: HTMLCanvasElement;
    strokeCanvas: HTMLCanvasElement;
    lastPoint: StrokePoint;
    lastMid: StrokePoint | null;
    pointCount: number;
    cancelled: boolean;
  } | null>(null);

  // Phase 14: Live drag-to-fill & geometric shape drag state
  const activeFillDragRef = useRef<{
    pointerId: number;
    layerId: string;
    frame: number;
    workingCanvas: HTMLCanvasElement;
    refRgba: Uint8ClampedArray | null;
    dirty: boolean;
  } | null>(null);

  const draftShapeRef = useRef<{
    pointerId: number;
    layerId: string;
    frame: number;
    start: Point2D;
    current: Point2D;
    shiftKey: boolean;
  } | null>(null);

  // Phases 17–18: Live vector pen / node edit / intersect eraser state
  const liveVectorPenRef = useRef<{
    pointerId: number;
    layerId: string;
    frame: number;
    points: Point2D[];
  } | null>(null);

  const liveVectorEditRef = useRef<{
    pointerId: number;
    layerId: string;
    frame: number;
    mode: 'node' | 'shape' | 'erase';
    shapeId: string | null;
    nodeIndex: number;
    part: 'anchor' | 'inHandle' | 'outHandle';
    lastDoc: Point2D;
    shapes: VectorShape[];
    dirty: boolean;
  } | null>(null);

  // Live marquee / lasso drag state
  const draftSelectionRef = useRef<{
    pointerId: number;
    kind: 'rect' | 'lasso';
    start: Point2D;
    current: Point2D;
    points: Point2D[];
  } | null>(null);

  // Active floating transform buffers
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
        onionLoopBounds,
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
  }, [
    activeScene,
    project.timeline.currentFrame,
    project.settings.totalFrames,
    onionSkin,
    onionLoopBounds,
    isPlaying,
  ]);

  // Helper: build a fresh working canvas containing the active cel pixels (synchronous, 0ms latency)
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
      const syncCanvas = celCanvasCacheRef.current.get(existingCel.imageDataUrl);
      if (syncCanvas) {
        wCtx.drawImage(syncCanvas, 0, 0, docW, docH);
      } else {
        const cached = imageCacheRef.current.get(existingCel.imageDataUrl);
        if (cached && cached.complete && cached.naturalWidth > 0) {
          wCtx.drawImage(cached, 0, 0, docW, docH);
        }
      }
    }
    return working;
  }, [activeLayer, project.settings.width, project.settings.height, project.timeline.currentFrame]);

  const prewarmAndCommit = useCallback(
    (layerId: string, frame: number, canvas: HTMLCanvasElement) => {
      const pngDataUrl = canvas.toDataURL('image/png');
      // Store synchronous offscreen canvas clone immediately so rapid consecutive strokes NEVER lose artwork
      const snapshot = document.createElement('canvas');
      snapshot.width = canvas.width;
      snapshot.height = canvas.height;
      const snapCtx = snapshot.getContext('2d');
      if (snapCtx) {
        snapCtx.drawImage(canvas, 0, 0);
        if (celCanvasCacheRef.current.size > 48) {
          const oldestKey = celCanvasCacheRef.current.keys().next().value;
          if (typeof oldestKey === 'string') {
            celCanvasCacheRef.current.delete(oldestKey);
          }
        }
        celCanvasCacheRef.current.set(pngDataUrl, snapshot);
      }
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
    const accentColor = styles.getPropertyValue('--accent').trim() || '#4A82F5';

    const docW = project.settings.width;
    const docH = project.settings.height;
    const stage = getStageRect(viewport, cssWidth, cssHeight, docW, docH, rulerSize);
    const rotRad = ((viewport.rotationDeg ?? 0) * Math.PI) / 180;
    const isFlippedX = Boolean(viewport.flippedX);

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

    // Rigid 2D Artboard Transform (handles pan, zoom, canvas rotation, and horizontal mirror flip)
    ctx.save();
    ctx.translate(stage.centerX, stage.centerY);
    if (isFlippedX) {
      ctx.scale(-1, 1);
    }
    if (rotRad !== 0) {
      ctx.rotate(rotRad);
    }
    ctx.translate(-stage.width / 2, -stage.height / 2);

    // Subtle elevation shadow behind document artboard
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle =
      backdropMode === 'light-paper'
        ? '#F6F5F1'
        : backdropMode === 'dark-matte'
          ? '#1C1D20'
          : project.settings.backgroundTransparent
            ? '#ffffff'
            : project.settings.backgroundColor;
    ctx.fillRect(0, 0, stage.width, stage.height);
    ctx.restore();

    // Clip artboard content strictly to document bounds (0..stage.width, 0..stage.height)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, stage.width, stage.height);
    ctx.clip();

    if (backdropMode === 'document' && project.settings.backgroundTransparent) {
      const tile = 10;
      const cols = Math.ceil(stage.width / tile);
      const rows = Math.ceil(stage.height / tile);
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#e6e6e6' : '#cccccc';
          ctx.fillRect(col * tile, row * tile, tile, tile);
        }
      }
    } else {
      ctx.fillStyle =
        backdropMode === 'light-paper'
          ? '#F6F5F1'
          : backdropMode === 'dark-matte'
            ? '#1C1D20'
            : project.settings.backgroundColor;
      ctx.fillRect(0, 0, stage.width, stage.height);
    }

    ctx.imageSmoothingEnabled = viewport.zoom < 4;

    // Onion Skinning tinted neighbouring frames (hidden during active playback, supports cycle wrap & solo layer)
    if (onionSkin.enabled && !isPlaying) {
      const entries = computeOnionSkinEntries(
        project.timeline.currentFrame,
        project.settings.totalFrames,
        onionSkin,
        onionLoopBounds,
      );
      if (entries.length > 0) {
        if (!onionScratchRef.current) {
          onionScratchRef.current = document.createElement('canvas');
        }
        const scratch = onionScratchRef.current;

        for (const entry of entries) {
          for (const layer of activeScene.layers) {
            if (soloLayerId && layer.id !== soloLayerId) continue;
            if (!layer.visible || layer.opacity <= 0) continue;
            if (onionSkin.onlyActiveLayer && layer.id !== activeLayer?.id) continue;

            const currentCel = getCelAtFrame(layer, project.timeline.currentFrame);
            const ghostCel = getCelAtFrame(layer, entry.frame);
            if (!ghostCel || (currentCel && ghostCel.id === currentCel.id)) {
              continue;
            }

            let ghostSource: CanvasImageSource | null = null;
            if (layer.kind === 'vector') {
              if (!ghostCel.vectorShapes || ghostCel.vectorShapes.length === 0) {
                continue;
              }
              if (!vectorOnionScratchRef.current) {
                vectorOnionScratchRef.current = document.createElement('canvas');
              }
              const vecCanvas = vectorOnionScratchRef.current;
              if (vecCanvas.width !== docW || vecCanvas.height !== docH) {
                vecCanvas.width = docW;
                vecCanvas.height = docH;
              }
              const vecCtx = vecCanvas.getContext('2d');
              if (!vecCtx) {
                continue;
              }
              vecCtx.clearRect(0, 0, docW, docH);
              renderVectorShapesOnContext(vecCtx, ghostCel.vectorShapes, 1);
              ghostSource = vecCanvas;
            } else {
              if (!ghostCel.imageDataUrl) {
                continue;
              }
              const syncSource = celCanvasCacheRef.current.get(ghostCel.imageDataUrl);
              const cachedImg = imageCacheRef.current.get(ghostCel.imageDataUrl);
              ghostSource =
                syncSource ??
                (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0 ? cachedImg : null);
            }

            if (!ghostSource) {
              continue;
            }
            const tinted = renderTintedCelToOffscreen(
              ghostSource,
              docW,
              docH,
              entry.tintColor,
              scratch,
            );
            if (tinted) {
              const ghostTransform = evaluateLayerTransformAtFrame(layer, entry.frame);
              const ghostAlpha = entry.opacity * layer.opacity * (ghostTransform.opacity / 100);
              if (ghostAlpha <= 0) {
                continue;
              }
              ctx.save();
              ctx.globalAlpha = ghostAlpha;
              if (!isIdentityTransform(ghostTransform)) {
                ctx.translate(
                  stage.width / 2 + ghostTransform.positionX * viewport.zoom,
                  stage.height / 2 + ghostTransform.positionY * viewport.zoom,
                );
                if (ghostTransform.rotation !== 0) {
                  ctx.rotate((ghostTransform.rotation * Math.PI) / 180);
                }
                if (ghostTransform.scaleX !== 100 || ghostTransform.scaleY !== 100) {
                  ctx.scale(ghostTransform.scaleX / 100, ghostTransform.scaleY / 100);
                }
                ctx.translate(-stage.width / 2, -stage.height / 2);
              }
              ctx.drawImage(tinted, 0, 0, stage.width, stage.height);
              ctx.restore();
            }
          }
        }
      }
    }

    // Multi-layer Canvas 2D compositing in exact Z-order (bottom -> top) with Keyframe Transforms
    const liveStroke = activeStrokeRef.current;
    const activeFillDrag = activeFillDragRef.current;
    const draftShape = draftShapeRef.current;
    const liveVectorPen = liveVectorPenRef.current;
    const liveVectorEdit = liveVectorEditRef.current;
    const transformSession = transformSessionRef.current;

    for (const layer of activeScene.layers) {
      if (soloLayerId && layer.id !== soloLayerId) {
        continue;
      }
      if (!layer.visible || layer.opacity <= 0) {
        continue;
      }

      const kfTransform = evaluateLayerTransformAtFrame(layer, project.timeline.currentFrame);
      const effectiveAlpha = layer.opacity * (kfTransform.opacity / 100);
      if (effectiveAlpha <= 0) {
        continue;
      }

      ctx.save();
      ctx.globalAlpha = effectiveAlpha;
      ctx.globalCompositeOperation = blendModeToCanvasComposite(layer.blendMode);

      if (!isIdentityTransform(kfTransform)) {
        ctx.translate(
          stage.width / 2 + kfTransform.positionX * viewport.zoom,
          stage.height / 2 + kfTransform.positionY * viewport.zoom,
        );
        if (kfTransform.rotation !== 0) {
          ctx.rotate((kfTransform.rotation * Math.PI) / 180);
        }
        if (kfTransform.scaleX !== 100 || kfTransform.scaleY !== 100) {
          ctx.scale(kfTransform.scaleX / 100, kfTransform.scaleY / 100);
        }
        ctx.translate(-stage.width / 2, -stage.height / 2);
      }

      if (layer.kind === 'vector') {
        const cel = getCelAtFrame(layer, project.timeline.currentFrame);
        const shapes =
          liveVectorEdit &&
          liveVectorEdit.layerId === layer.id &&
          liveVectorEdit.frame === project.timeline.currentFrame
            ? liveVectorEdit.shapes
            : cel?.vectorShapes ?? [];
        renderVectorShapesOnContext(ctx, shapes, viewport.zoom);

        if (
          liveVectorPen &&
          liveVectorPen.layerId === layer.id &&
          liveVectorPen.frame === project.timeline.currentFrame &&
          liveVectorPen.points.length >= 2
        ) {
          ctx.save();
          ctx.strokeStyle = toolSettings.color;
          ctx.lineWidth = Math.max(0.5, vectorSettings.strokeWidth * viewport.zoom);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.globalAlpha *= toolSettings.opacity;
          ctx.beginPath();
          ctx.moveTo(liveVectorPen.points[0]!.x * viewport.zoom, liveVectorPen.points[0]!.y * viewport.zoom);
          for (let i = 1; i < liveVectorPen.points.length; i += 1) {
            ctx.lineTo(
              liveVectorPen.points[i]!.x * viewport.zoom,
              liveVectorPen.points[i]!.y * viewport.zoom,
            );
          }
          ctx.stroke();
          ctx.restore();
        }

        if (
          draftShape &&
          draftShape.layerId === layer.id &&
          draftShape.frame === project.timeline.currentFrame
        ) {
          ctx.save();
          ctx.scale(viewport.zoom, viewport.zoom);
          drawGeometricShapeOnContext(
            ctx,
            draftShape.start,
            draftShape.current,
            shapeSettings,
            toolSettings.color,
            toolSettings.opacity,
            draftShape.shiftKey,
          );
          ctx.restore();
        }
      } else if (
        transformSession &&
        transformSession.layerId === layer.id &&
        transformSession.frame === project.timeline.currentFrame
      ) {
        ctx.drawImage(transformSession.baseCanvas, 0, 0, stage.width, stage.height);
        ctx.save();
        ctx.scale(viewport.zoom, viewport.zoom);
        drawTransformedBufferOnContext(
          ctx,
          transformSession.floatingBuffer,
          transformSession.state,
        );
        ctx.restore();
      } else if (
        activeFillDrag &&
        activeFillDrag.layerId === layer.id &&
        activeFillDrag.frame === project.timeline.currentFrame
      ) {
        ctx.drawImage(activeFillDrag.workingCanvas, 0, 0, stage.width, stage.height);
      } else if (
        liveStroke &&
        !liveStroke.cancelled &&
        liveStroke.layerId === layer.id &&
        liveStroke.frame === project.timeline.currentFrame
      ) {
        if (liveStroke.alphaLock && liveStroke.tool.tool !== 'eraser') {
          // Live Alpha-Lock preview: composite stroke strictly onto existing opaque pixels
          if (!alphaLockScratchRef.current) {
            alphaLockScratchRef.current = document.createElement('canvas');
          }
          const comp = alphaLockScratchRef.current;
          if (comp.width !== docW || comp.height !== docH) {
            comp.width = docW;
            comp.height = docH;
          }
          const compCtx = comp.getContext('2d');
          if (compCtx) {
            compCtx.clearRect(0, 0, docW, docH);
            compCtx.globalCompositeOperation = 'source-over';
            compCtx.globalAlpha = 1;
            compCtx.drawImage(liveStroke.workingCanvas, 0, 0);
            compCtx.globalCompositeOperation = 'source-atop';
            compCtx.globalAlpha = liveStroke.tool.opacity;
            compCtx.drawImage(liveStroke.strokeCanvas, 0, 0);
            compCtx.globalCompositeOperation = 'source-over';
            compCtx.globalAlpha = 1;
            ctx.drawImage(comp, 0, 0, stage.width, stage.height);
          }
        } else {
          ctx.drawImage(liveStroke.workingCanvas, 0, 0, stage.width, stage.height);
          if (liveStroke.tool.tool !== 'eraser') {
            ctx.globalAlpha = effectiveAlpha * liveStroke.tool.opacity;
            ctx.drawImage(liveStroke.strokeCanvas, 0, 0, stage.width, stage.height);
          }
        }
      } else {
        const cel = getCelAtFrame(layer, project.timeline.currentFrame);
        if (cel?.imageDataUrl) {
          const syncSource = celCanvasCacheRef.current.get(cel.imageDataUrl);
          if (syncSource) {
            ctx.drawImage(syncSource, 0, 0, stage.width, stage.height);
          } else {
            const cachedImg = imageCacheRef.current.get(cel.imageDataUrl);
            if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
              ctx.drawImage(cachedImg, 0, 0, stage.width, stage.height);
            }
          }
        }
        if (
          draftShape &&
          draftShape.layerId === layer.id &&
          draftShape.frame === project.timeline.currentFrame
        ) {
          ctx.save();
          ctx.scale(viewport.zoom, viewport.zoom);
          drawGeometricShapeOnContext(
            ctx,
            draftShape.start,
            draftShape.current,
            shapeSettings,
            toolSettings.color,
            toolSettings.opacity,
            draftShape.shiftKey,
          );
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // Pixel grid overlay when zoomed >= 600%
    if (viewport.zoom >= 6) {
      ctx.save();
      ctx.strokeStyle = 'rgba(128, 128, 128, 0.22)';
      ctx.lineWidth = 1;
      for (let x = 1; x < docW; x += 1) {
        const sx = Math.round(x * viewport.zoom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, stage.height);
        ctx.stroke();
      }
      for (let y = 1; y < docH; y += 1) {
        const sy = Math.round(y * viewport.zoom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(stage.width, sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Optional proportional rule-of-thirds composition guide grid
    if (showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(128, 128, 128, 0.24)';
      ctx.lineWidth = 1;

      for (let i = 1; i <= 2; i += 1) {
        const gx = Math.round((stage.width * i) / 3) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, stage.height);
        ctx.stroke();

        const gy = Math.round((stage.height * i) / 3) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(stage.width, gy);
        ctx.stroke();
      }

      const cx = Math.round(stage.width / 2) + 0.5;
      const cy = Math.round(stage.height / 2) + 0.5;
      ctx.strokeStyle = 'rgba(74, 130, 245, 0.42)';
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy);
      ctx.lineTo(cx + 10, cy);
      ctx.moveTo(cx, cy - 10);
      ctx.lineTo(cx, cy + 10);
      ctx.stroke();
      ctx.restore();
    }

    // Animation Broadcast Action-Safe (90%) & Title-Safe (80%) Guides
    if (showSafeZones) {
      ctx.save();
      const actionInsetX = stage.width * 0.05;
      const actionInsetY = stage.height * 0.05;
      const titleInsetX = stage.width * 0.1;
      const titleInsetY = stage.height * 0.1;

      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(74, 130, 245, 0.55)';
      ctx.strokeRect(
        actionInsetX,
        actionInsetY,
        stage.width - actionInsetX * 2,
        stage.height - actionInsetY * 2,
      );

      ctx.strokeStyle = 'rgba(214, 158, 46, 0.62)';
      ctx.strokeRect(
        titleInsetX,
        titleInsetY,
        stage.width - titleInsetX * 2,
        stage.height - titleInsetY * 2,
      );

      // Center camera registration cross
      ctx.setLineDash([]);
      const cx = stage.width / 2;
      const cy = stage.height / 2;
      ctx.strokeStyle = 'rgba(74, 130, 245, 0.48)';
      ctx.beginPath();
      ctx.moveTo(cx - 14, cy);
      ctx.lineTo(cx + 14, cy);
      ctx.moveTo(cx, cy - 14);
      ctx.lineTo(cx, cy + 14);
      ctx.stroke();

      if (stage.width >= 260) {
        ctx.font = '600 9px "Cascadia Mono", Consolas, monospace';
        const drawReadableLabel = (text: string, x: number, y: number, color: string) => {
          ctx.save();
          ctx.fillStyle = color;
          if (isFlippedX) {
            ctx.translate(stage.width - x, y);
            ctx.scale(-1, 1);
            ctx.fillText(text, 0, 0);
          } else {
            ctx.fillText(text, x, y);
          }
          ctx.restore();
        };
        drawReadableLabel(
          'ACTION SAFE 90%',
          actionInsetX + 6,
          actionInsetY + 12,
          'rgba(74, 130, 245, 0.72)',
        );
        drawReadableLabel(
          'TITLE SAFE 80%',
          titleInsetX + 6,
          titleInsetY + 12,
          'rgba(214, 158, 46, 0.8)',
        );
      }
      ctx.restore();
    }

    ctx.restore(); // End artboard clip

    // Crisp 1px artboard boundary
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(-0.5, -0.5, stage.width + 1, stage.height + 1);

    ctx.restore(); // End rigid 2D artboard transform

    // Screen-space projection helper (exact under zoom, pan, rotation, and horizontal flip)
    const toScreen = (pt: Point2D) =>
      canvasToScreen(pt.x, pt.y, viewport, cssWidth, cssHeight, docW, docH, rulerSize);

    // Draft selection preview OR active marching-ants selection overlay
    const draftSel = draftSelectionRef.current;
    if (draftSel) {
      ctx.save();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = accentColor;
      ctx.setLineDash([5, 4]);
      if (draftSel.kind === 'rect') {
        const c1 = toScreen(draftSel.start);
        const c2 = toScreen({ x: draftSel.current.x, y: draftSel.start.y });
        const c3 = toScreen(draftSel.current);
        const c4 = toScreen({ x: draftSel.start.x, y: draftSel.current.y });
        ctx.beginPath();
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c3.x, c3.y);
        ctx.lineTo(c4.x, c4.y);
        ctx.closePath();
        ctx.stroke();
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
        const { x, y, width, height } = selection.bounds;
        const c1 = toScreen({ x, y });
        const c2 = toScreen({ x: x + width, y });
        const c3 = toScreen({ x: x + width, y: y + height });
        const c4 = toScreen({ x, y: y + height });
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c3.x, c3.y);
        ctx.lineTo(c4.x, c4.y);
        ctx.closePath();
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

    // Interactive Transform bounding box & handles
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

      ctx.beginPath();
      ctx.moveTo(n.x, n.y);
      ctx.lineTo(rot.x, rot.y);
      ctx.stroke();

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

      ctx.beginPath();
      ctx.arc(rot.x, rot.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // Phase 18: Vector Node & Bezier Handle Overlay when Vector Node Edit tool is active
    if (toolSettings.tool === 'vector-node' && activeLayer?.kind === 'vector') {
      const cel = getCelAtFrame(activeLayer, project.timeline.currentFrame);
      const activeShapes =
        liveVectorEdit &&
        liveVectorEdit.layerId === activeLayer.id &&
        liveVectorEdit.frame === project.timeline.currentFrame
          ? liveVectorEdit.shapes
          : cel?.vectorShapes ?? [];
      const activeKf = evaluateLayerTransformAtFrame(activeLayer, project.timeline.currentFrame);
      const toNodeScreen = (pt: Point2D) =>
        toScreen(mapDocPointByLayerTransform(pt, activeKf, docW, docH, false));

      ctx.save();
      for (const shape of activeShapes) {
        const isSelected = shape.id === selectedVectorShapeId;
        if (isSelected) {
          for (const node of shape.nodes) {
            const aScr = toNodeScreen(node);
            if (node.inHandle) {
              const hScr = toNodeScreen(node.inHandle);
              ctx.strokeStyle = accentColor;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(aScr.x, aScr.y);
              ctx.lineTo(hScr.x, hScr.y);
              ctx.stroke();
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(hScr.x, hScr.y, 3.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
            if (node.outHandle) {
              const hScr = toNodeScreen(node.outHandle);
              ctx.strokeStyle = accentColor;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(aScr.x, aScr.y);
              ctx.lineTo(hScr.x, hScr.y);
              ctx.stroke();
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(hScr.x, hScr.y, 3.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = 1.5;
            ctx.fillRect(aScr.x - 3.5, aScr.y - 3.5, 7, 7);
            ctx.strokeRect(aScr.x - 3.5, aScr.y - 3.5, 7, 7);
          }
        } else {
          for (const node of shape.nodes) {
            const aScr = toNodeScreen(node);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
            ctx.strokeStyle = 'rgba(74, 130, 245, 0.65)';
            ctx.lineWidth = 1;
            ctx.fillRect(aScr.x - 2, aScr.y - 2, 4, 4);
            ctx.strokeRect(aScr.x - 2, aScr.y - 2, 4, 4);
          }
        }
      }
      ctx.restore();
    }

    // Live Pulled-String Stabilizer Tether (when actively dragging with pulled-string stabilizer)
    if (
      liveStroke &&
      !liveStroke.cancelled &&
      liveStroke.tool.stabilizerMode === 'pulled-string' &&
      liveStringTargetRef.current
    ) {
      const anchorScreen = toScreen(liveStroke.lastPoint);
      const pointerScreen = toScreen(liveStringTargetRef.current);
      const dist = Math.hypot(pointerScreen.x - anchorScreen.x, pointerScreen.y - anchorScreen.y);
      if (dist > 1.5) {
        ctx.save();
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(anchorScreen.x, anchorScreen.y);
        ctx.lineTo(pointerScreen.x, pointerScreen.y);
        ctx.stroke();

        // Anchor tip dot
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.arc(anchorScreen.x, anchorScreen.y, 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Pointer ring dot
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(pointerScreen.x, pointerScreen.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Live Scaled Dual-Contrast Brush Cursor Ring (shows exact brush diameter & hardness)
    const cursorScreen = cursorScreenRef.current;
    const isDrawingTool =
      toolSettings.tool === 'brush' ||
      toolSettings.tool === 'pencil' ||
      toolSettings.tool === 'eraser';
    if (cursorScreen && isDrawingTool && !panStateRef.current && !transformSessionRef.current) {
      const radius = Math.max(2, (toolSettings.size * viewport.zoom) / 2);
      ctx.save();
      // Outer dark halo for contrast on light paper
      ctx.beginPath();
      ctx.arc(cursorScreen.x, cursorScreen.y, radius + 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Inner bright ring for contrast on dark matte
      ctx.beginPath();
      ctx.arc(cursorScreen.x, cursorScreen.y, Math.max(1, radius - 0.5), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Softness indicator ring for airbrush / soft brushes
      if (toolSettings.hardness < 0.82 && radius >= 8) {
        ctx.beginPath();
        ctx.setLineDash([2, 3]);
        ctx.arc(
          cursorScreen.x,
          cursorScreen.y,
          Math.max(1.5, radius * toolSettings.hardness),
          0,
          Math.PI * 2,
        );
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Precision center dot
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cursorScreen.x - 1, cursorScreen.y - 1, 2, 2);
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
    showSafeZones,
    soloLayerId,
    onionLoopBounds,
    rulerSize,
    viewport,
    backdropMode,
    onionSkin,
    isPlaying,
    selection,
    transform,
    toolSettings.tool,
    toolSettings.size,
    toolSettings.hardness,
    toolSettings.color,
    toolSettings.opacity,
    shapeSettings,
    vectorSettings,
    selectedVectorShapeId,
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

  // Expose transform & selection pixel operations cleanly to parent App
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
          liveStringTargetRef.current = null;
          scheduleDraw();
        } else if (draftShapeRef.current) {
          draftShapeRef.current = null;
          scheduleDraw();
        } else if (liveVectorPenRef.current) {
          liveVectorPenRef.current = null;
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

    // Pixel-accurate canvas Eyedropper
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

    // Interactive Transform Handle Dragging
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
        commitTransformImpl();
      }
      return;
    }

    // Rectangular & Lasso Selection tools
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

    // Map canvas doc coordinates into active layer's local space if layer has transform keyframes
    const activeKf = activeLayer
      ? evaluateLayerTransformAtFrame(activeLayer, project.timeline.currentFrame)
      : null;
    const localDocPoint = activeKf
      ? mapDocPointByLayerTransform(
          docPoint,
          activeKf,
          project.settings.width,
          project.settings.height,
          true,
        )
      : docPoint;

    // Check layer lock / visibility / raster vs vector compatibility before editing
    const editCheck = canEditLayer(activeLayer, toolSettings.tool);
    if (!editCheck.editable || !activeLayer) {
      onBlockedDraw(editCheck.reason ?? 'Active layer cannot be edited.');
      return;
    }

    const docW = project.settings.width;
    const docH = project.settings.height;

    // Phase 14: Smart Gap-Closing Flood Fill (with Reference Layer & Drag-to-Fill support)
    if (toolSettings.tool === 'fill') {
      const workingCanvas = buildActiveCelCanvas();
      if (!workingCanvas) return;
      const wCtx = workingCanvas.getContext('2d');
      if (!wCtx) return;

      let refRgba: Uint8ClampedArray | null = null;
      if (fillSettings.source !== 'active') {
        const refCanvas = document.createElement('canvas');
        refCanvas.width = docW;
        refCanvas.height = docH;
        const rCtx = refCanvas.getContext('2d');
        if (rCtx) {
          const explicitRefs = activeScene.layers.filter(
            (l) => l.visible && l.isReference && l.id !== activeLayer.id,
          );
          const sourceLayers =
            fillSettings.source === 'reference' && explicitRefs.length > 0
              ? explicitRefs
              : activeScene.layers.filter((l) => l.visible && l.id !== activeLayer.id);

          for (const srcLayer of sourceLayers) {
            const cel = getCelAtFrame(srcLayer, project.timeline.currentFrame);
            const srcKf = evaluateLayerTransformAtFrame(srcLayer, project.timeline.currentFrame);
            rCtx.save();
            if (!isIdentityTransform(srcKf)) {
              rCtx.translate(docW / 2 + srcKf.positionX, docH / 2 + srcKf.positionY);
              if (srcKf.rotation !== 0) rCtx.rotate((srcKf.rotation * Math.PI) / 180);
              if (srcKf.scaleX !== 100 || srcKf.scaleY !== 100) {
                rCtx.scale(srcKf.scaleX / 100, srcKf.scaleY / 100);
              }
              rCtx.translate(-docW / 2, -docH / 2);
            }
            if (srcLayer.kind === 'vector' && cel?.vectorShapes) {
              renderVectorShapesOnContext(rCtx, cel.vectorShapes, 1);
            } else if (cel?.imageDataUrl) {
              const syncSrc = celCanvasCacheRef.current.get(cel.imageDataUrl);
              const imgSrc = imageCacheRef.current.get(cel.imageDataUrl);
              if (syncSrc) {
                rCtx.drawImage(syncSrc, 0, 0, docW, docH);
              } else if (imgSrc && imgSrc.complete && imgSrc.naturalWidth > 0) {
                rCtx.drawImage(imgSrc, 0, 0, docW, docH);
              }
            }
            rCtx.restore();
          }
          // Also include active layer lines so fill respects existing paint on current cel
          rCtx.drawImage(workingCanvas, 0, 0);
          refRgba = rCtx.getImageData(0, 0, docW, docH).data;
        }
      }

      const imgData = wCtx.getImageData(0, 0, docW, docH);
      const fillResult = floodFillRgbaBuffer(imgData.data, {
        width: docW,
        height: docH,
        seedX: localDocPoint.x,
        seedY: localDocPoint.y,
        fillHex: toolSettings.color,
        fillOpacity: toolSettings.opacity,
        tolerance: fillSettings.tolerance,
        gapClose: fillSettings.gapClose,
        expandPx: fillSettings.expandPx,
        alphaLock: Boolean(activeLayer.alphaLock),
        referenceRgba: refRgba,
      });
      if (fillResult.changed) {
        wCtx.putImageData(imgData, 0, 0);
      }

      if (fillSettings.dragFill) {
        event.currentTarget.setPointerCapture(event.pointerId);
        activeFillDragRef.current = {
          pointerId: event.pointerId,
          layerId: activeLayer.id,
          frame: project.timeline.currentFrame,
          workingCanvas,
          refRgba,
          dirty: fillResult.changed,
        };
        scheduleDraw();
      } else if (fillResult.changed) {
        prewarmAndCommit(activeLayer.id, project.timeline.currentFrame, workingCanvas);
      }
      return;
    }

    // Phase 14: Geometric Shape Drag (supports both Raster and Vector layers!)
    if (toolSettings.tool === 'shape') {
      event.currentTarget.setPointerCapture(event.pointerId);
      draftShapeRef.current = {
        pointerId: event.pointerId,
        layerId: activeLayer.id,
        frame: project.timeline.currentFrame,
        start: localDocPoint,
        current: localDocPoint,
        shiftKey: event.shiftKey,
      };
      scheduleDraw();
      return;
    }

    // Phases 17–18: Vector Pen, Direct Node Edit, and Intersect Eraser
    if (toolSettings.tool === 'vector-pen') {
      event.currentTarget.setPointerCapture(event.pointerId);
      liveVectorPenRef.current = {
        pointerId: event.pointerId,
        layerId: activeLayer.id,
        frame: project.timeline.currentFrame,
        points: [localDocPoint],
      };
      scheduleDraw();
      return;
    }

    if (toolSettings.tool === 'vector-node') {
      const cel = getCelAtFrame(activeLayer, project.timeline.currentFrame);
      const shapes = cel?.vectorShapes ? [...cel.vectorShapes] : [];
      const tol = 10 / Math.max(0.25, viewport.zoom);
      const nodeHit = hitTestVectorNode(shapes, selectedVectorShapeId, localDocPoint, tol);
      if (nodeHit) {
        onSelectVectorShape(nodeHit.shapeId);
        event.currentTarget.setPointerCapture(event.pointerId);
        liveVectorEditRef.current = {
          pointerId: event.pointerId,
          layerId: activeLayer.id,
          frame: project.timeline.currentFrame,
          mode: 'node',
          shapeId: nodeHit.shapeId,
          nodeIndex: nodeHit.nodeIndex,
          part: nodeHit.part,
          lastDoc: localDocPoint,
          shapes,
          dirty: false,
        };
        scheduleDraw();
        return;
      }

      const shapeHit = hitTestVectorShape(shapes, localDocPoint, tol);
      if (shapeHit) {
        onSelectVectorShape(shapeHit.id);
        event.currentTarget.setPointerCapture(event.pointerId);
        liveVectorEditRef.current = {
          pointerId: event.pointerId,
          layerId: activeLayer.id,
          frame: project.timeline.currentFrame,
          mode: 'shape',
          shapeId: shapeHit.id,
          nodeIndex: -1,
          part: 'anchor',
          lastDoc: localDocPoint,
          shapes,
          dirty: false,
        };
        scheduleDraw();
      } else {
        onSelectVectorShape(null);
      }
      return;
    }

    if (toolSettings.tool === 'vector-intersect-eraser') {
      const cel = getCelAtFrame(activeLayer, project.timeline.currentFrame);
      const shapes = cel?.vectorShapes ? [...cel.vectorShapes] : [];
      const tol = Math.max(6, 10 / Math.max(0.25, viewport.zoom));
      const trimmed = eraseVectorSegmentToIntersection(shapes, localDocPoint, tol);
      event.currentTarget.setPointerCapture(event.pointerId);
      liveVectorEditRef.current = {
        pointerId: event.pointerId,
        layerId: activeLayer.id,
        frame: project.timeline.currentFrame,
        mode: 'erase',
        shapeId: null,
        nodeIndex: -1,
        part: 'anchor',
        lastDoc: localDocPoint,
        shapes: trimmed.shapes,
        dirty: trimmed.changed,
      };
      scheduleDraw();
      return;
    }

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

    const basePressure = normalizePointerPressure(
      event.pressure,
      event.pointerType,
      toolSettings.pressureSensitivity,
    );
    const taperedPressure = computeVelocityTaperPressure(
      basePressure,
      0,
      1,
      toolSettings.taperAmount,
    );
    const startPoint: StrokePoint = {
      x: localDocPoint.x,
      y: localDocPoint.y,
      pressure: taperedPressure,
    };

    const targetCtx = toolSettings.tool === 'eraser' ? workingCtx : strokeCtx;
    drawDabOnContext(targetCtx, startPoint, toolSettings);

    event.currentTarget.setPointerCapture(event.pointerId);
    liveStringTargetRef.current =
      toolSettings.stabilizerMode === 'pulled-string'
        ? { x: localDocPoint.x, y: localDocPoint.y }
        : null;

    activeStrokeRef.current = {
      pointerId: event.pointerId,
      layerId: activeLayer.id,
      frame: project.timeline.currentFrame,
      alphaLock: Boolean(activeLayer.alphaLock),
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

    cursorScreenRef.current = { x: coords.screenX, y: coords.screenY };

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

    // Interactive Transform Handle Drag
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

    // Draft Selection Marquee / Lasso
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

    // Transform layer coordinates for drawing & vector tools
    const activeKf = activeLayer
      ? evaluateLayerTransformAtFrame(activeLayer, project.timeline.currentFrame)
      : null;
    const localDocPoint = activeKf
      ? mapDocPointByLayerTransform(
          docPoint,
          activeKf,
          project.settings.width,
          project.settings.height,
          true,
        )
      : docPoint;

    // Phase 14: Drag-to-fill interaction
    const fillDrag = activeFillDragRef.current;
    if (fillDrag && fillDrag.pointerId === event.pointerId) {
      const wCtx = fillDrag.workingCanvas.getContext('2d');
      if (wCtx) {
        const imgData = wCtx.getImageData(
          0,
          0,
          project.settings.width,
          project.settings.height,
        );
        const res = floodFillRgbaBuffer(imgData.data, {
          width: project.settings.width,
          height: project.settings.height,
          seedX: localDocPoint.x,
          seedY: localDocPoint.y,
          fillHex: toolSettings.color,
          fillOpacity: toolSettings.opacity,
          tolerance: fillSettings.tolerance,
          gapClose: fillSettings.gapClose,
          expandPx: fillSettings.expandPx,
          alphaLock: Boolean(activeLayer?.alphaLock),
          referenceRgba: fillDrag.refRgba,
        });
        if (res.changed) {
          wCtx.putImageData(imgData, 0, 0);
          fillDrag.dirty = true;
          scheduleDraw();
        }
      }
      return;
    }

    // Phase 14: Geometric shape draft
    const draftShape = draftShapeRef.current;
    if (draftShape && draftShape.pointerId === event.pointerId) {
      draftShape.current = localDocPoint;
      draftShape.shiftKey = event.shiftKey;
      scheduleDraw();
      return;
    }

    // Phase 17: Live Vector Pen capture
    const vectorPen = liveVectorPenRef.current;
    if (vectorPen && vectorPen.pointerId === event.pointerId) {
      const last = vectorPen.points[vectorPen.points.length - 1];
      if (!last || Math.hypot(localDocPoint.x - last.x, localDocPoint.y - last.y) >= 2.5) {
        vectorPen.points.push(localDocPoint);
        scheduleDraw();
      }
      return;
    }

    // Phase 18: Vector Node/Shape drag or Intersect Eraser sweep
    const vectorEdit = liveVectorEditRef.current;
    if (vectorEdit && vectorEdit.pointerId === event.pointerId) {
      if (vectorEdit.mode === 'node' && vectorEdit.shapeId) {
        vectorEdit.shapes = vectorEdit.shapes.map((s) =>
          s.id === vectorEdit.shapeId
            ? moveVectorNodePart(s, vectorEdit.nodeIndex, vectorEdit.part, localDocPoint)
            : s,
        );
        vectorEdit.dirty = true;
        scheduleDraw();
      } else if (vectorEdit.mode === 'shape' && vectorEdit.shapeId) {
        const dx = localDocPoint.x - vectorEdit.lastDoc.x;
        const dy = localDocPoint.y - vectorEdit.lastDoc.y;
        const target = vectorEdit.shapes.find((s) => s.id === vectorEdit.shapeId);
        const groupId = target?.groupId ?? null;
        vectorEdit.shapes = vectorEdit.shapes.map((s) =>
          s.id === vectorEdit.shapeId || (groupId && s.groupId === groupId)
            ? translateVectorShape(s, dx, dy)
            : s,
        );
        vectorEdit.lastDoc = localDocPoint;
        vectorEdit.dirty = true;
        scheduleDraw();
      } else if (vectorEdit.mode === 'erase') {
        const tol = Math.max(6, 10 / Math.max(0.25, viewport.zoom));
        const res = eraseVectorSegmentToIntersection(vectorEdit.shapes, localDocPoint, tol);
        if (res.changed) {
          vectorEdit.shapes = res.shapes;
          vectorEdit.dirty = true;
          scheduleDraw();
        }
      }
      return;
    }

    // Smooth Quadratic Bézier Spline Stroke Rendering (with Pulled-String Stabilizer & Ink Taper)
    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== event.pointerId || stroke.cancelled) {
      // Still redraw smoothly so live scaled brush cursor ring tracks pointer at 60fps
      if (
        toolSettings.tool === 'brush' ||
        toolSettings.tool === 'pencil' ||
        toolSettings.tool === 'eraser'
      ) {
        scheduleDraw();
      }
      return;
    }

    const basePressure = normalizePointerPressure(
      event.pressure,
      event.pointerType,
      stroke.tool.pressureSensitivity,
    );
    const distFromLast = Math.hypot(
      localDocPoint.x - stroke.lastPoint.x,
      localDocPoint.y - stroke.lastPoint.y,
    );
    const nextPressure = computeVelocityTaperPressure(
      basePressure,
      distFromLast,
      stroke.pointCount + 1,
      stroke.tool.taperAmount,
    );
    const rawPoint: StrokePoint = {
      x: localDocPoint.x,
      y: localDocPoint.y,
      pressure: nextPressure,
    };

    let nextPoint: StrokePoint;
    if (stroke.tool.stabilizerMode === 'pulled-string') {
      liveStringTargetRef.current = { x: localDocPoint.x, y: localDocPoint.y };
      const pulled = stepPulledStringPoint(stroke.lastPoint, rawPoint, stroke.tool.stringLength);
      if (!pulled.moved) {
        scheduleDraw();
        return;
      }
      nextPoint = smoothStrokePoint(stroke.lastPoint, pulled.point, stroke.tool.smoothing * 0.5);
    } else {
      nextPoint = smoothStrokePoint(stroke.lastPoint, rawPoint, stroke.tool.smoothing);
    }

    const targetCtx =
      stroke.tool.tool === 'eraser'
        ? stroke.workingCanvas.getContext('2d')
        : stroke.strokeCanvas.getContext('2d');

    if (targetCtx) {
      const nextMid = midpointStrokePoint(stroke.lastPoint, nextPoint);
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

    stroke.lastPoint = nextPoint;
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

    const fillDrag = activeFillDragRef.current;
    if (fillDrag && fillDrag.pointerId === event.pointerId) {
      activeFillDragRef.current = null;
      if (!cancelled && fillDrag.dirty) {
        prewarmAndCommit(fillDrag.layerId, fillDrag.frame, fillDrag.workingCanvas);
      } else {
        scheduleDraw();
      }
      return;
    }

    const draftShape = draftShapeRef.current;
    if (draftShape && draftShape.pointerId === event.pointerId) {
      draftShapeRef.current = null;
      if (!cancelled && Math.hypot(draftShape.current.x - draftShape.start.x, draftShape.current.y - draftShape.start.y) >= 2) {
        const layerObj = activeScene.layers.find((l) => l.id === draftShape.layerId);
        if (layerObj?.kind === 'vector') {
          const end = constrainShapeEndPoint(
            draftShape.start,
            draftShape.current,
            shapeSettings.kind,
            draftShape.shiftKey,
          );
          const cel = getCelAtFrame(layerObj, draftShape.frame);
          const existing = cel?.vectorShapes ? [...cel.vectorShapes] : [];
          let nodes =
            shapeSettings.kind === 'rect'
              ? buildVectorRectNodes(draftShape.start, end)
              : shapeSettings.kind === 'ellipse'
                ? buildVectorEllipseNodes(draftShape.start, end)
                : shapeSettings.kind === 'line'
                  ? [
                      { x: Number(draftShape.start.x.toFixed(2)), y: Number(draftShape.start.y.toFixed(2)) },
                      { x: Number(end.x.toFixed(2)), y: Number(end.y.toFixed(2)) },
                    ]
                  : buildRegularPolygonVertices(
                      draftShape.start,
                      end,
                      shapeSettings.polygonSides,
                    ).map((p) => ({ x: Number(p.x.toFixed(2)), y: Number(p.y.toFixed(2)) }));

          if (nodes.length >= 2) {
            const newId = generateId('vshape');
            const newShape: VectorShape = {
              id: newId,
              kind: shapeSettings.kind,
              subLayer: vectorSettings.subLayer,
              nodes,
              closed: shapeSettings.kind !== 'line',
              strokeColor:
                shapeSettings.kind !== 'line' && shapeSettings.style === 'fill'
                  ? null
                  : toolSettings.color,
              strokeWidth: shapeSettings.strokeWidth,
              fillColor:
                shapeSettings.kind === 'line' || shapeSettings.style === 'stroke'
                  ? null
                  : shapeSettings.style === 'fill'
                    ? toolSettings.color
                    : shapeSettings.fillColor,
              opacity: toolSettings.opacity,
            };
            onCommitVectorShapes(draftShape.layerId, draftShape.frame, [...existing, newShape]);
            onSelectVectorShape(newId);
          }
        } else {
          const working = buildActiveCelCanvas();
          const wCtx = working?.getContext('2d');
          if (working && wCtx) {
            const drew = drawGeometricShapeOnContext(
              wCtx,
              draftShape.start,
              draftShape.current,
              shapeSettings,
              toolSettings.color,
              toolSettings.opacity,
              draftShape.shiftKey,
            );
            if (drew) {
              prewarmAndCommit(draftShape.layerId, draftShape.frame, working);
            }
          }
        }
      }
      scheduleDraw();
      return;
    }

    const vectorPen = liveVectorPenRef.current;
    if (vectorPen && vectorPen.pointerId === event.pointerId) {
      liveVectorPenRef.current = null;
      if (!cancelled && vectorPen.points.length >= 2) {
        const layerObj = activeScene.layers.find((l) => l.id === vectorPen.layerId);
        const cel = layerObj ? getCelAtFrame(layerObj, vectorPen.frame) : null;
        const existing = cel?.vectorShapes ? [...cel.vectorShapes] : [];
        const nodes = buildSmoothVectorNodes(vectorPen.points, 6);
        const newId = generateId('vshape');
        const newShape: VectorShape = {
          id: newId,
          kind: 'path',
          subLayer: vectorSettings.subLayer,
          nodes,
          closed: false,
          strokeColor: toolSettings.color,
          strokeWidth: vectorSettings.strokeWidth,
          fillColor: null,
          opacity: toolSettings.opacity,
        };
        onCommitVectorShapes(vectorPen.layerId, vectorPen.frame, [...existing, newShape]);
        onSelectVectorShape(newId);
      }
      scheduleDraw();
      return;
    }

    const vectorEdit = liveVectorEditRef.current;
    if (vectorEdit && vectorEdit.pointerId === event.pointerId) {
      liveVectorEditRef.current = null;
      if (!cancelled && vectorEdit.dirty) {
        onCommitVectorShapes(vectorEdit.layerId, vectorEdit.frame, vectorEdit.shapes);
      }
      scheduleDraw();
      return;
    }

    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== event.pointerId) {
      return;
    }
    activeStrokeRef.current = null;
    liveStringTargetRef.current = null;

    if (cancelled || stroke.cancelled) {
      scheduleDraw();
      return;
    }

    // Flush the trailing half-segment with organic exit taper so strokes finish cleanly
    if (stroke.lastMid) {
      const targetCtx =
        stroke.tool.tool === 'eraser'
          ? stroke.workingCanvas.getContext('2d')
          : stroke.strokeCanvas.getContext('2d');
      if (targetCtx) {
        const exitPressure =
          stroke.tool.taperAmount > 0.05
            ? Math.max(0.14, stroke.lastPoint.pressure * (1 - stroke.tool.taperAmount * 0.65))
            : stroke.lastPoint.pressure;
        drawStrokeSegmentOnContext(
          targetCtx,
          stroke.lastMid,
          { ...stroke.lastPoint, pressure: exitPressure },
          stroke.tool,
        );
      }
    }

    // Merge scratch stroke canvas into working cel canvas (honoring Alpha Lock!)
    if (stroke.tool.tool !== 'eraser') {
      const workingCtx = stroke.workingCanvas.getContext('2d');
      if (workingCtx) {
        workingCtx.save();
        if (stroke.alphaLock) {
          workingCtx.globalCompositeOperation = 'source-atop';
        }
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
  const rotationDeg = Math.round(viewport.rotationDeg ?? 0);
  const isDrawingTool =
    toolSettings.tool === 'brush' ||
    toolSettings.tool === 'pencil' ||
    toolSettings.tool === 'eraser';
  const cursorClass =
    toolSettings.tool === 'hand'
      ? 'cursor-grab active:cursor-grabbing'
      : toolSettings.tool === 'eyedropper'
        ? 'cursor-copy'
        : isDrawingTool && !transform
          ? 'cursor-none'
          : 'cursor-crosshair';

  const soloLayerObj = soloLayerId
    ? activeScene.layers.find((l) => l.id === soloLayerId) ?? null
    : null;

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
        data-rotation-deg={rotationDeg}
        data-flipped-x={viewport.flippedX ? 'true' : 'false'}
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
          onPointerLeave={() => {
            cursorScreenRef.current = null;
            setCursorDocPos(null);
            scheduleDraw();
          }}
          className={`block h-full w-full touch-none ${cursorClass}`}
        />

        {/* Quiet stage viewport state indicators (only shown when non-default orientation or solo is active) */}
        {(viewport.flippedX || rotationDeg !== 0 || soloLayerObj) && (
          <div className="pointer-events-auto absolute top-7 right-3 z-10 flex items-center gap-1.5">
            {soloLayerObj && (
              <span
                data-testid="stage-solo-indicator"
                className="inline-flex items-center gap-1 rounded border border-[var(--status-warn)] bg-[var(--bg-panel)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-warn)] shadow"
              >
                SOLO: {soloLayerObj.name}
              </span>
            )}
            {(viewport.flippedX || rotationDeg !== 0) && (
              <button
                type="button"
                data-testid="stage-orientation-badge"
                onClick={() => onChangeViewport((prev) => resetViewportOrientation(prev))}
                title="Reset canvas rotation and horizontal mirror (Alt+R)"
                className="inline-flex items-center gap-1 rounded border border-[var(--accent)] bg-[var(--bg-panel)] px-2 py-0.5 font-studio-mono text-[10px] text-[var(--text-primary)] shadow hover:bg-[var(--bg-elevated)]"
              >
                {viewport.flippedX && <span>MIRRORED</span>}
                {viewport.flippedX && rotationDeg !== 0 && <span>·</span>}
                {rotationDeg !== 0 && <span>{rotationDeg}°</span>}
                <X className="h-2.5 w-2.5 text-[var(--text-muted)]" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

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

      {/* Stage Viewport, Orientation & Coordinate Controls Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11px] text-[var(--text-secondary)] select-none">
        <div className="flex min-w-0 items-center gap-2.5 font-studio-mono">
          <span className="truncate">
            {project.settings.width}×{project.settings.height}
          </span>
          <span aria-hidden="true" className="text-[var(--border-strong)]">
            ·
          </span>
          <span data-testid="stage-cursor-coords" className="w-24 whitespace-nowrap">
            {cursorDocPos ? `X:${cursorDocPos.x} Y:${cursorDocPos.y}` : 'X:— Y:—'}
          </span>
          <span aria-hidden="true" className="hidden text-[var(--border-strong)] xl:inline">
            ·
          </span>
          <span className="hidden truncate xl:inline">
            {activeLayer?.name ?? 'None'} · F{project.timeline.currentFrame}/
            {project.settings.totalFrames}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <label className="flex items-center gap-1 text-[11px]">
            <span className="sr-only">Canvas backdrop mode</span>
            <select
              aria-label="Canvas backdrop mode"
              value={backdropMode}
              onChange={(event) => setBackdropMode(event.target.value as StageBackdropMode)}
              className="studio-select h-5 px-1.5 text-[11px]"
            >
              <option value="document">Doc BG</option>
              <option value="light-paper">Light Paper</option>
              <option value="dark-matte">Dark Matte</option>
            </select>
          </label>

          <div className="mx-1 h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

          {/* Canvas Table Rotation Controls */}
          <button
            type="button"
            aria-label="Rotate canvas counter-clockwise 15 degrees"
            title="Rotate Canvas -15° (Shift+R)"
            onClick={() => onChangeViewport((prev) => rotateViewport(prev, -15))}
            className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="stage-rotation-readout"
            title="Reset Canvas Rotation & Mirror (Alt+R)"
            onClick={() => onChangeViewport((prev) => resetViewportOrientation(prev))}
            className={`h-5 min-w-[2.4rem] rounded px-1 font-studio-mono text-[10px] transition-colors ${
              rotationDeg !== 0
                ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            {rotationDeg}°
          </button>
          <button
            type="button"
            aria-label="Rotate canvas clockwise 15 degrees"
            title="Rotate Canvas +15° (R)"
            onClick={() => onChangeViewport((prev) => rotateViewport(prev, 15))}
            className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <RotateCw className="h-3 w-3" aria-hidden="true" />
          </button>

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
            className="studio-select h-5 px-1.5 font-studio-mono text-[11px]"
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
