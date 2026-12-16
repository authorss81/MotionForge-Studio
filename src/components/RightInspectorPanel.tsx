import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BoxSelect,
  Check,
  CheckCircle2,
  Diamond,
  Download,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Group,
  Hand,
  Lasso,
  MousePointer,
  Move,
  PaintBucket,
  Paintbrush,
  PenTool,
  Pencil,
  Pipette,
  Plus,
  Scissors,
  Shapes,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ProjectDocument } from '../types/project';
import type { ColorStudioState } from '../utils/colorSystem';
import {
  MAX_BRUSH_SIZE,
  MAX_PRESET_NAME_LEN,
  MAX_STRING_LENGTH,
  MIN_BRUSH_SIZE,
  MIN_STRING_LENGTH,
  clampBrushSize,
  clampHardness,
  clampSpacing,
  clampStringLength,
  clampTaperAmount,
  renderBrushPreviewCurve,
  renderPresetMiniStroke,
  type BrushPreset,
  type PressureCurveMode,
  type StudioToolId,
  type ToolSettings,
} from '../utils/drawingEngine';
import {
  MAX_FILL_EXPAND,
  MAX_FILL_TOLERANCE,
  MAX_GAP_CLOSE,
  MAX_POLYGON_SIDES,
  MAX_SHAPE_STROKE,
  MIN_FILL_EXPAND,
  MIN_FILL_TOLERANCE,
  MIN_GAP_CLOSE,
  MIN_POLYGON_SIDES,
  MIN_SHAPE_STROKE,
  clampFillExpand,
  clampFillTolerance,
  clampGapClose,
  clampPolygonSides,
  clampShapeStrokeWidth,
  type FillSettings,
  type FillSourceMode,
  type ShapeKind,
  type ShapeSettings,
  type ShapeStyleMode,
} from '../utils/fillAndShapeEngine';
import { getCelAtFrame } from '../utils/frameOps';
import {
  ANIMATABLE_PROPERTIES,
  PROPERTY_METADATA,
  evaluateLayerTransformAtFrame,
  getKeyframeAtFrame,
  type AnimatableProperty,
} from '../utils/keyframeEngine';
import { getActiveLayer } from '../utils/layerOps';
import {
  isValidHexColor,
  MAX_CANVAS_DIM,
  MAX_FPS,
  MAX_TOTAL_FRAMES,
  MIN_CANVAS_DIM,
  MIN_FPS,
  MIN_TOTAL_FRAMES,
  validateProjectDocument,
} from '../utils/projectValidation';
import type { SelectionState, TransformState } from '../utils/selectionOps';
import {
  MAX_VECTOR_STROKE,
  MIN_VECTOR_STROKE,
  clampVectorStrokeWidth,
  type VectorToolSettings,
} from '../utils/vectorEngine';
import { ColorStudioTab } from './ColorStudioTab';
import { EasingCurveEditor } from './ui/EasingCurveEditor';
import { StudioSlider } from './ui/StudioSlider';

interface RightInspectorPanelProps {
  width: number;
  project: ProjectDocument | null;
  toolSettings: ToolSettings;
  fillSettings: FillSettings;
  shapeSettings: ShapeSettings;
  vectorSettings: VectorToolSettings;
  selectedVectorShapeId: string | null;
  brushPresets: readonly BrushPreset[];
  colorStudio: ColorStudioState;
  selection: SelectionState | null;
  transform: TransformState | null;
  onChangeToolSettings: (updater: (prev: ToolSettings) => ToolSettings) => void;
  onChangeFillSettings: (updater: (prev: FillSettings) => FillSettings) => void;
  onChangeShapeSettings: (updater: (prev: ShapeSettings) => ShapeSettings) => void;
  onChangeVectorSettings: (updater: (prev: VectorToolSettings) => VectorToolSettings) => void;
  onReorderVectorShape: (direction: 'forward' | 'backward') => void;
  onToggleVectorShapeGroup: () => void;
  onDeleteVectorShape: () => void;
  onImportSvgClick: () => void;
  onExportSvgClick: () => void;
  onSetPropertyKeyframe: (property: AnimatableProperty, value: number) => void;
  onTogglePropertyKeyframe: (property: AnimatableProperty, currentValue: number) => void;
  onDeleteAllKeyframesAtCurrent: () => void;
  onSetFrameEasing: (easing: string) => void;
  onApplyBrushPreset: (preset: BrushPreset) => void;
  onSaveCustomBrushPreset: (name: string) => void;
  onDeleteCustomBrushPreset: (presetId: string) => void;
  onChangeColor: (hex: string) => void;
  onSwapColors: () => void;
  onResetColors: () => void;
  onSelectPalette: (paletteId: string) => void;
  onCreatePalette: (name: string) => void;
  onRenamePalette: (paletteId: string, name: string) => void;
  onDeletePalette: (paletteId: string) => void;
  onAddColorToPalette: (paletteId: string, hex: string) => void;
  onRemoveColorFromPalette: (paletteId: string, index: number) => void;
  onSelectAll: () => void;
  onDeselect: () => void;
  onStartTransform: () => void;
  onCommitTransform: () => void;
  onCancelTransform: () => void;
  onFlipTransform: (axis: 'x' | 'y') => void;
  onDeleteSelectionPixels: () => void;
  onClearActiveCel: () => void;
  onUpdateProject: (updater: (current: ProjectDocument) => ProjectDocument) => void;
}

const TOOL_LABELS: Record<StudioToolId, { label: string; shortcut: string; icon: typeof Paintbrush }> = {
  brush: { label: 'Brush Engine', shortcut: 'B', icon: Paintbrush },
  pencil: { label: 'Sketch Pencil', shortcut: 'P', icon: Pencil },
  eraser: { label: 'Eraser', shortcut: 'E', icon: Eraser },
  fill: { label: 'Smart Flood Fill', shortcut: 'G', icon: PaintBucket },
  shape: { label: 'Geometric Shape', shortcut: 'U', icon: Shapes },
  'vector-pen': { label: 'Vector Pen', shortcut: 'V', icon: PenTool },
  'vector-node': { label: 'Node & Curve Edit', shortcut: 'A', icon: MousePointer },
  'vector-intersect-eraser': { label: 'Vector Intersect Eraser', shortcut: 'K', icon: Scissors },
  'select-rect': { label: 'Rect Marquee', shortcut: 'M', icon: BoxSelect },
  'select-lasso': { label: 'Freehand Lasso', shortcut: 'L', icon: Lasso },
  eyedropper: { label: 'Eyedropper', shortcut: 'I', icon: Pipette },
  hand: { label: 'Hand (Pan)', shortcut: 'H', icon: Hand },
};

const PRESSURE_CURVES: readonly { id: PressureCurveMode; label: string }[] = [
  { id: 'soft', label: 'Soft' },
  { id: 'linear', label: 'Linear' },
  { id: 'firm', label: 'Firm' },
];

function VisualBrushPresetCard({
  preset,
  active,
  onApply,
  onDelete,
}: {
  preset: BrushPreset;
  active: boolean;
  onApply: () => void;
  onDelete: () => void;
}) {
  const thumbRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderPresetMiniStroke(ctx, canvas.width, canvas.height, preset, '#1E222A');
  }, [preset]);

  return (
    <div
      className={`group relative flex flex-col overflow-hidden rounded border transition-colors ${
        active
          ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-chrome)] hover:border-[var(--border-strong)]'
      }`}
    >
      <button
        type="button"
        onClick={onApply}
        className="flex w-full flex-col text-left"
        title={`${preset.name} (${preset.size}px, ${Math.round(preset.hardness * 100)}% hard, ${preset.stabilizerMode === 'pulled-string' ? 'Pulled String' : 'Weighted'})`}
      >
        <div className="w-full border-b border-[var(--border-subtle)] bg-[#F3F4F6] px-1 py-0.5">
          <canvas
            ref={thumbRef}
            width={116}
            height={24}
            aria-hidden="true"
            className="block h-6 w-full"
          />
        </div>
        <div className="flex w-full items-center justify-between gap-1 px-1.5 py-1">
          <span className="truncate text-[10.5px] font-medium text-[var(--text-primary)]">
            {preset.name}
          </span>
          <span className="shrink-0 font-studio-mono text-[9.5px] text-[var(--text-muted)]">
            {preset.size}px
          </span>
        </div>
      </button>
      {!preset.builtIn && (
        <button
          type="button"
          aria-label={`Delete preset ${preset.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded bg-[var(--bg-panel)]/90 text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:text-[var(--status-err)]"
        >
          <X className="h-2.5 w-2.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function RightInspectorPanel({
  width,
  project,
  toolSettings,
  fillSettings,
  shapeSettings,
  vectorSettings,
  selectedVectorShapeId,
  brushPresets,
  colorStudio,
  selection,
  transform,
  onChangeToolSettings,
  onChangeFillSettings,
  onChangeShapeSettings,
  onChangeVectorSettings,
  onReorderVectorShape,
  onToggleVectorShapeGroup,
  onDeleteVectorShape,
  onImportSvgClick,
  onExportSvgClick,
  onSetPropertyKeyframe,
  onTogglePropertyKeyframe,
  onDeleteAllKeyframesAtCurrent,
  onSetFrameEasing,
  onApplyBrushPreset,
  onSaveCustomBrushPreset,
  onDeleteCustomBrushPreset,
  onChangeColor,
  onSwapColors,
  onResetColors,
  onSelectPalette,
  onCreatePalette,
  onRenamePalette,
  onDeletePalette,
  onAddColorToPalette,
  onRemoveColorFromPalette,
  onSelectAll,
  onDeselect,
  onStartTransform,
  onCommitTransform,
  onCancelTransform,
  onFlipTransform,
  onDeleteSelectionPixels,
  onClearActiveCel,
  onUpdateProject,
}: RightInspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<'tool' | 'motion' | 'color' | 'document'>('tool');
  const [bgHexDraft, setBgHexDraft] = useState(project?.settings.backgroundColor ?? '#FFFFFF');
  const [nameDraft, setNameDraft] = useState(project?.metadata.name ?? '');
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetNameDraft, setPresetNameDraft] = useState('');

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (project) {
      setBgHexDraft(project.settings.backgroundColor);
      setNameDraft(project.metadata.name);
    }
  }, [project?.id, project?.settings.backgroundColor, project?.metadata.name]);

  // Live smooth curve brush stroke preview inside Tool tab
  useEffect(() => {
    if (activeTab !== 'tool') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderBrushPreviewCurve(ctx, canvas.width, canvas.height, toolSettings);
  }, [activeTab, toolSettings]);

  if (!project) {
    return (
      <aside
        aria-label="Inspector Panel"
        style={{ width: `${width}px` }}
        className="flex h-full shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-panel)]"
      >
        <div className="flex h-8 shrink-0 items-center border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Inspector</h2>
        </div>
        <div className="p-4 text-xs text-[var(--text-secondary)]">
          Open or create a project to adjust brushes, colour palettes, keyframes, vectors, and
          document settings.
        </div>
      </aside>
    );
  }

  const activeLayer = getActiveLayer(project);
  const activeCel = activeLayer ? getCelAtFrame(activeLayer, project.timeline.currentFrame) : null;
  const validation = validateProjectDocument(project);
  const durationSeconds = (project.settings.totalFrames / Math.max(1, project.settings.fps)).toFixed(2);
  const aspectRatio = (project.settings.width / Math.max(1, project.settings.height)).toFixed(2);
  const activeToolInfo = TOOL_LABELS[toolSettings.tool];
  const ActiveToolIcon = activeToolInfo.icon;

  const isDrawableTool =
    toolSettings.tool === 'brush' ||
    toolSettings.tool === 'pencil' ||
    toolSettings.tool === 'eraser';
  const isVectorTool =
    toolSettings.tool === 'vector-pen' ||
    toolSettings.tool === 'vector-node' ||
    toolSettings.tool === 'vector-intersect-eraser';
  const isSelectionContext =
    toolSettings.tool === 'select-rect' ||
    toolSettings.tool === 'select-lasso' ||
    selection !== null ||
    transform !== null;

  const vectorShapes = activeCel?.vectorShapes ?? [];
  const selectedVectorShape =
    selectedVectorShapeId !== null
      ? vectorShapes.find((s) => s.id === selectedVectorShapeId) ?? null
      : null;

  const currentFrame = project.timeline.currentFrame;
  const evaluatedTransform = activeLayer
    ? evaluateLayerTransformAtFrame(activeLayer, currentFrame)
    : null;
  const activeFrameKeyframes = activeLayer
    ? ANIMATABLE_PROPERTIES.map((prop) => getKeyframeAtFrame(activeLayer, prop, currentFrame)).filter(
        (k): k is NonNullable<typeof k> => k !== null,
      )
    : [];
  const currentFrameEasing = activeFrameKeyframes[0]?.easing ?? 'ease-in-out';

  const inputClass =
    'w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)] transition-colors focus:border-[var(--accent)]';

  const commitNumberSetting = (
    field: 'width' | 'height' | 'fps' | 'totalFrames',
    rawValue: string,
    min: number,
    max: number,
    integer: boolean,
  ) => {
    const parsed = integer ? parseInt(rawValue, 10) : parseFloat(rawValue);
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
      return;
    }
    onUpdateProject((current) => {
      const nextSettings = {
        ...current.settings,
        [field]: parsed,
      };
      const nextScenes =
        field === 'totalFrames'
          ? current.scenes.map((scene) =>
              scene.id === current.activeSceneId
                ? { ...scene, durationFrames: parsed }
                : scene,
            )
          : current.scenes;
      const nextFrame =
        field === 'totalFrames'
          ? Math.min(current.timeline.currentFrame, parsed)
          : current.timeline.currentFrame;

      return {
        ...current,
        settings: nextSettings,
        scenes: nextScenes,
        timeline: {
          ...current.timeline,
          currentFrame: nextFrame,
        },
      };
    });
  };

  return (
    <aside
      aria-label="Inspector Panel"
      style={{ width: `${width}px` }}
      className="flex h-full shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-panel)]"
    >
      <div
        role="tablist"
        aria-label="Inspector views"
        className="flex h-8 shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2"
      >
        {(
          [
            { id: 'tool', label: 'Tool' },
            { id: 'motion', label: 'Motion' },
            { id: 'color', label: 'Color' },
            { id: 'document', label: 'Doc' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-testid={`inspector-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {activeTab === 'tool' && (
          <>
            {/* Compact Active Tool Header (eliminates redundant 7-button grid already in ToolRail) */}
            <div className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <ActiveToolIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {activeToolInfo.label}
                </span>
              </div>
              <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-studio-mono text-[10px] text-[var(--text-muted)]">
                {activeToolInfo.shortcut}
              </span>
            </div>

            {/* Selection & Transform Controls (Phase 11) */}
            {isSelectionContext && (
              <section
                aria-labelledby="selection-actions-heading"
                className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2.5"
              >
                <div className="flex items-center justify-between">
                  <h3
                    id="selection-actions-heading"
                    className="text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Selection &amp; Transform
                  </h3>
                  {selection && (
                    <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
                      {selection.bounds.width}×{selection.bounds.height}
                    </span>
                  )}
                </div>

                {transform ? (
                  <div className="space-y-2">
                    <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] font-studio-mono">
                      <div className="flex justify-between">
                        <dt className="text-[var(--text-secondary)]">ΔX</dt>
                        <dd>{Math.round(transform.offsetX)}px</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[var(--text-secondary)]">ΔY</dt>
                        <dd>{Math.round(transform.offsetY)}px</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[var(--text-secondary)]">Scale</dt>
                        <dd>{Math.round(transform.scaleX * 100)}%</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[var(--text-secondary)]">Rot</dt>
                        <dd>{Math.round(transform.rotationDeg)}°</dd>
                      </div>
                    </dl>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onFlipTransform('x')}
                        className="inline-flex items-center justify-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
                        <span>Flip H</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onFlipTransform('y')}
                        className="inline-flex items-center justify-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        <FlipVertical2 className="h-3 w-3" aria-hidden="true" />
                        <span>Flip V</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        data-testid="commit-transform-btn"
                        onClick={onCommitTransform}
                        className="inline-flex items-center justify-center gap-1 rounded bg-[var(--accent)] px-2 py-1.5 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Apply</span>
                      </button>
                      <button
                        type="button"
                        onClick={onCancelTransform}
                        className="inline-flex items-center justify-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={!selection || activeLayer?.locked}
                      data-testid="start-transform-btn"
                      onClick={onStartTransform}
                      className="inline-flex items-center justify-center gap-1 rounded bg-[var(--accent)] px-2 py-1.5 text-[11px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-35"
                    >
                      <Move className="h-3 w-3" aria-hidden="true" />
                      <span>Transform</span>
                    </button>
                    <button
                      type="button"
                      onClick={onSelectAll}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1.5 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      disabled={!selection || activeLayer?.locked}
                      onClick={onDeleteSelectionPixels}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--status-err)] disabled:opacity-35"
                    >
                      Delete Pixels
                    </button>
                    <button
                      type="button"
                      disabled={!selection}
                      onClick={onDeselect}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
                    >
                      Deselect
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* Phase 13+ Pro Brush Engine & Visual Preset Cards */}
            {isDrawableTool && (
              <>
                {/* Live Smooth Curve Stroke Preview */}
                <section aria-labelledby="brush-preview-heading" className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3
                      id="brush-preview-heading"
                      className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                    >
                      Stroke Preview
                    </h3>
                    <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
                      {toolSettings.size}px · {Math.round(toolSettings.hardness * 100)}% hard
                    </span>
                  </div>
                  <div className="overflow-hidden rounded border border-[var(--border-subtle)] bg-[#F7F7F5]">
                    <canvas
                      ref={previewCanvasRef}
                      width={240}
                      height={50}
                      data-testid="brush-preview-canvas"
                      aria-label="Live smooth curve preview of active brush settings"
                      className="block h-[50px] w-full"
                    />
                  </div>
                </section>

                {/* Visual Brush Presets with Miniature Stroke Previews */}
                <section aria-labelledby="brush-presets-heading" className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3
                      id="brush-presets-heading"
                      className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                    >
                      Brush Library
                    </h3>
                    <button
                      type="button"
                      data-testid="save-brush-preset-btn"
                      onClick={() => {
                        setSavingPreset((prev) => !prev);
                        setPresetNameDraft('');
                      }}
                      className="inline-flex h-5 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-1.5 text-[10px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Save</span>
                    </button>
                  </div>

                  {savingPreset && (
                    <form
                      className="flex items-center gap-1"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (presetNameDraft.trim()) {
                          onSaveCustomBrushPreset(presetNameDraft.trim());
                          setPresetNameDraft('');
                          setSavingPreset(false);
                        }
                      }}
                    >
                      <input
                        type="text"
                        aria-label="Custom brush preset name"
                        data-testid="brush-preset-name-input"
                        maxLength={MAX_PRESET_NAME_LEN}
                        placeholder="Preset name…"
                        value={presetNameDraft}
                        onChange={(event) => setPresetNameDraft(event.target.value)}
                        autoFocus
                        className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        data-testid="confirm-brush-preset-btn"
                        aria-label="Save custom brush preset"
                        className="flex h-7 w-7 items-center justify-center rounded bg-[var(--accent)] text-[var(--accent-text)]"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </form>
                  )}

                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Brush presets">
                    {brushPresets.map((preset) => (
                      <VisualBrushPresetCard
                        key={preset.id}
                        preset={preset}
                        active={toolSettings.activePresetId === preset.id}
                        onApply={() => onApplyBrushPreset(preset)}
                        onDelete={() => onDeleteCustomBrushPreset(preset.id)}
                      />
                    ))}
                  </div>
                </section>

                <div className="border-t border-[var(--border-subtle)]" />

                {/* Precision StudioSlider Brush Parameters */}
                <section aria-labelledby="stroke-params-heading" className="space-y-2">
                  <h3
                    id="stroke-params-heading"
                    className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Brush Dynamics
                  </h3>

                  <StudioSlider
                    label="Size"
                    ariaLabel="Brush size"
                    testId="brush-size-slider"
                    value={toolSettings.size}
                    min={MIN_BRUSH_SIZE}
                    max={MAX_BRUSH_SIZE}
                    step={1}
                    unit="px"
                    defaultValue={10}
                    onChange={(val) =>
                      onChangeToolSettings((prev) => ({
                        ...prev,
                        size: clampBrushSize(val),
                      }))
                    }
                  />

                  <StudioSlider
                    label="Opacity"
                    ariaLabel="Stroke opacity"
                    testId="brush-opacity-slider"
                    value={Math.round(toolSettings.opacity * 100)}
                    min={5}
                    max={100}
                    step={1}
                    unit="%"
                    defaultValue={100}
                    onChange={(val) =>
                      onChangeToolSettings((prev) => ({
                        ...prev,
                        opacity: val / 100,
                      }))
                    }
                  />

                  <StudioSlider
                    label="Hardness"
                    ariaLabel="Brush hardness"
                    testId="brush-hardness-slider"
                    value={Math.round(toolSettings.hardness * 100)}
                    min={0}
                    max={100}
                    step={1}
                    unit="%"
                    defaultValue={94}
                    onChange={(val) =>
                      onChangeToolSettings((prev) => ({
                        ...prev,
                        hardness: clampHardness(val / 100),
                      }))
                    }
                  />

                  <StudioSlider
                    label="Spacing"
                    ariaLabel="Brush dab spacing"
                    value={Math.round(toolSettings.spacing * 100)}
                    min={5}
                    max={100}
                    step={1}
                    unit="%"
                    defaultValue={10}
                    onChange={(val) =>
                      onChangeToolSettings((prev) => ({
                        ...prev,
                        spacing: clampSpacing(val / 100),
                      }))
                    }
                  />

                  <StudioSlider
                    label="Ink Taper"
                    ariaLabel="Organic velocity ink taper"
                    testId="brush-taper-slider"
                    value={Math.round(toolSettings.taperAmount * 100)}
                    min={0}
                    max={100}
                    step={5}
                    unit="%"
                    defaultValue={35}
                    onChange={(val) =>
                      onChangeToolSettings((prev) => ({
                        ...prev,
                        taperAmount: clampTaperAmount(val / 100),
                      }))
                    }
                  />

                  {/* Stabilizer Mode: Weighted vs Pulled-String (Lazy Mouse) */}
                  <div className="space-y-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-medium text-[var(--text-secondary)]">
                        Stabilizer
                      </span>
                      <div className="flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5">
                        <button
                          type="button"
                          data-testid="stabilizer-weighted-btn"
                          onClick={() =>
                            onChangeToolSettings((prev) => ({
                              ...prev,
                              stabilizerMode: 'weighted',
                            }))
                          }
                          className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                            toolSettings.stabilizerMode === 'weighted'
                              ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          Weighted
                        </button>
                        <button
                          type="button"
                          data-testid="stabilizer-pulled-string-btn"
                          onClick={() =>
                            onChangeToolSettings((prev) => ({
                              ...prev,
                              stabilizerMode: 'pulled-string',
                            }))
                          }
                          className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                            toolSettings.stabilizerMode === 'pulled-string'
                              ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          Pulled String
                        </button>
                      </div>
                    </div>

                    {toolSettings.stabilizerMode === 'pulled-string' ? (
                      <StudioSlider
                        label="String"
                        ariaLabel="Pulled string stabilizer length"
                        testId="brush-string-length-slider"
                        value={toolSettings.stringLength}
                        min={MIN_STRING_LENGTH}
                        max={MAX_STRING_LENGTH}
                        step={1}
                        unit="px"
                        defaultValue={16}
                        compact
                        onChange={(val) =>
                          onChangeToolSettings((prev) => ({
                            ...prev,
                            stringLength: clampStringLength(val),
                          }))
                        }
                      />
                    ) : (
                      <StudioSlider
                        label="Smoothing"
                        ariaLabel="Stroke stabilizer smoothing"
                        value={Math.round(toolSettings.smoothing * 100)}
                        min={0}
                        max={85}
                        step={5}
                        unit="%"
                        defaultValue={42}
                        compact
                        onChange={(val) =>
                          onChangeToolSettings((prev) => ({
                            ...prev,
                            smoothing: val / 100,
                          }))
                        }
                      />
                    )}
                  </div>

                  {/* Stylus Pressure Dynamics */}
                  <label className="flex items-center gap-2 pt-0.5 text-[11.5px] text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={toolSettings.pressureSensitivity}
                      onChange={(event) =>
                        onChangeToolSettings((prev) => ({
                          ...prev,
                          pressureSensitivity: event.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[var(--accent)]"
                    />
                    <span>Stylus pressure dynamics</span>
                  </label>

                  {toolSettings.pressureSensitivity && (
                    <div className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2">
                      <div className="flex items-center justify-between text-[10.5px] text-[var(--text-secondary)]">
                        <span>Curve</span>
                        <div className="flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5">
                          {PRESSURE_CURVES.map((curve) => (
                            <button
                              key={curve.id}
                              type="button"
                              onClick={() =>
                                onChangeToolSettings((prev) => ({
                                  ...prev,
                                  pressureCurve: curve.id,
                                }))
                              }
                              className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium ${
                                toolSettings.pressureCurve === curve.id
                                  ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {curve.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <StudioSlider
                        label="Size Dyn"
                        ariaLabel="Pressure size dynamics"
                        value={Math.round(toolSettings.sizeDynamics * 100)}
                        min={0}
                        max={100}
                        step={5}
                        unit="%"
                        defaultValue={65}
                        compact
                        onChange={(val) =>
                          onChangeToolSettings((prev) => ({
                            ...prev,
                            sizeDynamics: val / 100,
                          }))
                        }
                      />

                      <StudioSlider
                        label="Opacity Dyn"
                        ariaLabel="Pressure opacity dynamics"
                        value={Math.round(toolSettings.opacityDynamics * 100)}
                        min={0}
                        max={100}
                        step={5}
                        unit="%"
                        defaultValue={10}
                        compact
                        onChange={(val) =>
                          onChangeToolSettings((prev) => ({
                            ...prev,
                            opacityDynamics: val / 100,
                          }))
                        }
                      />
                    </div>
                  )}
                </section>
              </>
            )}

            {/* Phase 14: Smart Gap-Closing Flood Fill Inspector */}
            {toolSettings.tool === 'fill' && (
              <section
                aria-labelledby="smart-fill-heading"
                data-testid="fill-inspector-section"
                className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2.5"
              >
                <div className="flex items-center justify-between">
                  <h3
                    id="smart-fill-heading"
                    className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Smart Flood Fill
                  </h3>
                  <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
                    Gap {fillSettings.gapClose}px
                  </span>
                </div>

                <div className="space-y-1">
                  <span className="text-[10.5px] font-medium text-[var(--text-secondary)]">
                    Boundary Source
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'active', label: 'Active' },
                        { id: 'reference', label: 'Reference' },
                        { id: 'all-visible', label: 'All Layers' },
                      ] as { id: FillSourceMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`fill-source-${opt.id}`}
                        onClick={() =>
                          onChangeFillSettings((prev) => ({ ...prev, source: opt.id }))
                        }
                        className={`rounded border px-1 py-1 text-[10px] font-medium transition-colors ${
                          fillSettings.source === opt.id
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <StudioSlider
                  label="Gap Close"
                  ariaLabel="Flood fill gap closing radius"
                  testId="fill-gap-close-slider"
                  value={fillSettings.gapClose}
                  min={MIN_GAP_CLOSE}
                  max={MAX_GAP_CLOSE}
                  step={1}
                  unit="px"
                  defaultValue={4}
                  onChange={(val) =>
                    onChangeFillSettings((prev) => ({ ...prev, gapClose: clampGapClose(val) }))
                  }
                />

                <StudioSlider
                  label="Tolerance"
                  ariaLabel="Color matching tolerance"
                  testId="fill-tolerance-slider"
                  value={fillSettings.tolerance}
                  min={MIN_FILL_TOLERANCE}
                  max={MAX_FILL_TOLERANCE}
                  step={1}
                  unit=""
                  defaultValue={28}
                  onChange={(val) =>
                    onChangeFillSettings((prev) => ({ ...prev, tolerance: clampFillTolerance(val) }))
                  }
                />

                <StudioSlider
                  label="Expand"
                  ariaLabel="Anti-halo expand or contract pixels"
                  testId="fill-expand-slider"
                  value={fillSettings.expandPx}
                  min={MIN_FILL_EXPAND}
                  max={MAX_FILL_EXPAND}
                  step={1}
                  unit="px"
                  defaultValue={1}
                  onChange={(val) =>
                    onChangeFillSettings((prev) => ({ ...prev, expandPx: clampFillExpand(val) }))
                  }
                />

                <label className="flex items-center gap-2 pt-0.5 text-[11px] text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={fillSettings.dragFill}
                    onChange={(event) =>
                      onChangeFillSettings((prev) => ({
                        ...prev,
                        dragFill: event.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>Drag across multiple regions to fill</span>
                </label>
              </section>
            )}

            {/* Phase 14: Geometric Shape Tool Inspector */}
            {toolSettings.tool === 'shape' && (
              <section
                aria-labelledby="shape-inspector-heading"
                data-testid="shape-inspector-section"
                className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2.5"
              >
                <div className="flex items-center justify-between">
                  <h3
                    id="shape-inspector-heading"
                    className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Geometric Shape
                  </h3>
                  <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
                    Shift: Constrain
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1" role="group" aria-label="Shape primitive">
                  {(
                    [
                      { id: 'rect', label: 'Rect' },
                      { id: 'ellipse', label: 'Ellipse' },
                      { id: 'line', label: 'Line' },
                      { id: 'polygon', label: 'Poly' },
                    ] as { id: ShapeKind; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`shape-kind-${item.id}`}
                      onClick={() =>
                        onChangeShapeSettings((prev) => ({ ...prev, kind: item.id }))
                      }
                      className={`rounded border px-1 py-1 text-[10.5px] font-medium transition-colors ${
                        shapeSettings.kind === item.id
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {shapeSettings.kind !== 'line' && (
                  <div className="grid grid-cols-3 gap-1" role="group" aria-label="Shape render style">
                    {(
                      [
                        { id: 'stroke', label: 'Stroke' },
                        { id: 'fill', label: 'Fill' },
                        { id: 'both', label: 'Both' },
                      ] as { id: ShapeStyleMode; label: string }[]
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        data-testid={`shape-style-${mode.id}`}
                        onClick={() =>
                          onChangeShapeSettings((prev) => ({ ...prev, style: mode.id }))
                        }
                        className={`rounded border px-1 py-1 text-[10px] font-medium transition-colors ${
                          shapeSettings.style === mode.id
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                )}

                <StudioSlider
                  label="Stroke"
                  ariaLabel="Shape stroke width"
                  value={shapeSettings.strokeWidth}
                  min={MIN_SHAPE_STROKE}
                  max={MAX_SHAPE_STROKE}
                  step={1}
                  unit="px"
                  defaultValue={4}
                  onChange={(val) =>
                    onChangeShapeSettings((prev) => ({
                      ...prev,
                      strokeWidth: clampShapeStrokeWidth(val),
                    }))
                  }
                />

                {shapeSettings.kind === 'polygon' && (
                  <StudioSlider
                    label="Sides"
                    ariaLabel="Polygon side count"
                    value={shapeSettings.polygonSides}
                    min={MIN_POLYGON_SIDES}
                    max={MAX_POLYGON_SIDES}
                    step={1}
                    unit=""
                    defaultValue={6}
                    onChange={(val) =>
                      onChangeShapeSettings((prev) => ({
                        ...prev,
                        polygonSides: clampPolygonSides(val),
                      }))
                    }
                  />
                )}

                {shapeSettings.kind !== 'line' && shapeSettings.style === 'both' && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-[var(--text-secondary)]">Interior Fill</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        aria-label="Shape interior fill color"
                        value={shapeSettings.fillColor}
                        onChange={(event) => {
                          const hex = event.target.value.toUpperCase();
                          if (isValidHexColor(hex)) {
                            onChangeShapeSettings((prev) => ({ ...prev, fillColor: hex }));
                          }
                        }}
                        className="h-6 w-8 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
                      />
                      <span className="font-studio-mono text-[10.5px] text-[var(--text-primary)]">
                        {shapeSettings.fillColor}
                      </span>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Phases 17–18: Vector Engine, Node Editing, Sub-Layers & SVG I/O */}
            {isVectorTool && (
              <section
                aria-labelledby="vector-inspector-heading"
                data-testid="vector-inspector-section"
                className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2.5"
              >
                <div className="flex items-center justify-between">
                  <h3
                    id="vector-inspector-heading"
                    className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Vector Engine
                  </h3>
                  <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
                    {vectorShapes.length} shapes
                  </span>
                </div>

                {activeLayer?.kind !== 'vector' && (
                  <div className="rounded border border-[var(--status-warn)] bg-[var(--bg-panel)] px-2 py-1.5 text-[10.5px] text-[var(--status-warn)]">
                    Active layer is raster. Select or click <strong>+ Vector</strong> in Layers to
                    draw scalable Bezier paths.
                  </div>
                )}

                <div className="space-y-1">
                  <span className="text-[10.5px] font-medium text-[var(--text-secondary)]">
                    Sub-Layer
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      data-testid="vector-sublayer-line-art"
                      onClick={() =>
                        onChangeVectorSettings((prev) => ({ ...prev, subLayer: 'line-art' }))
                      }
                      className={`rounded border px-2 py-1 text-[10.5px] font-medium transition-colors ${
                        vectorSettings.subLayer === 'line-art'
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Line Art
                    </button>
                    <button
                      type="button"
                      data-testid="vector-sublayer-color-art"
                      onClick={() =>
                        onChangeVectorSettings((prev) => ({ ...prev, subLayer: 'color-art' }))
                      }
                      className={`rounded border px-2 py-1 text-[10.5px] font-medium transition-colors ${
                        vectorSettings.subLayer === 'color-art'
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Color Art
                    </button>
                  </div>
                </div>

                <StudioSlider
                  label="Stroke"
                  ariaLabel="Vector stroke width"
                  value={vectorSettings.strokeWidth}
                  min={MIN_VECTOR_STROKE}
                  max={MAX_VECTOR_STROKE}
                  step={0.5}
                  unit="px"
                  defaultValue={4}
                  onChange={(val) =>
                    onChangeVectorSettings((prev) => ({
                      ...prev,
                      strokeWidth: clampVectorStrokeWidth(val),
                    }))
                  }
                />

                {selectedVectorShape && (
                  <div className="space-y-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Selected: {selectedVectorShape.kind} ({selectedVectorShape.nodes.length} nodes)
                      </span>
                      {selectedVectorShape.groupId && (
                        <span className="rounded bg-[var(--accent-subtle)] px-1 py-0.2 font-studio-mono text-[9px] text-[var(--accent)]">
                          GRP
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        title="Bring Shape Forward"
                        onClick={() => onReorderVectorShape('forward')}
                        className="inline-flex h-6 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Send Shape Backward"
                        onClick={() => onReorderVectorShape('backward')}
                        className="inline-flex h-6 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Toggle Shape Group"
                        onClick={onToggleVectorShapeGroup}
                        className="inline-flex h-6 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        <Group className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Delete Selected Shape"
                        onClick={onDeleteVectorShape}
                        className="inline-flex h-6 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:text-[var(--status-err)]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                {toolSettings.tool === 'vector-intersect-eraser' && (
                  <p className="text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
                    Click or drag across any overhanging stroke tail to slice cleanly back to the
                    nearest intersection.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    data-testid="import-svg-btn"
                    onClick={onImportSvgClick}
                    className="inline-flex items-center justify-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                  >
                    <Upload className="h-3 w-3" aria-hidden="true" />
                    <span>Import SVG</span>
                  </button>
                  <button
                    type="button"
                    data-testid="export-svg-btn"
                    disabled={vectorShapes.length === 0}
                    onClick={onExportSvgClick}
                    className="inline-flex items-center justify-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-35"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    <span>Export SVG</span>
                  </button>
                </div>
              </section>
            )}

            {toolSettings.tool === 'hand' && (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Drag anywhere on the canvas to pan the viewport. You can also middle-mouse drag or
                hold <span className="font-studio-mono">Alt+Drag</span> while using any tool. Press{' '}
                <span className="font-studio-mono">R</span> to rotate or{' '}
                <span className="font-studio-mono">Shift+H</span> to mirror view.
              </p>
            )}

            {toolSettings.tool === 'eyedropper' && (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Click any pixel on the canvas stage to sample its composited colour directly into
                the foreground ink slot and recent colour history.
              </p>
            )}

            <div className="border-t border-[var(--border-subtle)]" />

            {/* Current Cel Status */}
            <section aria-labelledby="active-cel-heading" className="space-y-2">
              <h3
                id="active-cel-heading"
                className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Active Cel
              </h3>
              <dl className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Layer</dt>
                  <dd className="max-w-[150px] truncate font-medium text-[var(--text-primary)]">
                    {activeLayer?.name ?? 'None'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Frame</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {project.timeline.currentFrame} / {project.settings.totalFrames}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Exposure</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {activeCel
                      ? `F${activeCel.frameIndex} · ${activeCel.durationFrames}f${activeCel.marker ? ` (${activeCel.marker})` : ''}`
                      : 'Empty frame'}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                disabled={
                  (!activeCel?.imageDataUrl && !(activeCel?.vectorShapes && activeCel.vectorShapes.length > 0)) ||
                  activeLayer?.locked
                }
                onClick={onClearActiveCel}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-chrome)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--status-err)] disabled:opacity-35"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Cel Artwork</span>
              </button>
            </section>
          </>
        )}

        {activeTab === 'motion' && (
          <section
            aria-labelledby="motion-keyframes-heading"
            data-testid="motion-inspector-section"
            className="space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <h3
                id="motion-keyframes-heading"
                className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Layer Keyframes · F{currentFrame}
              </h3>
              <button
                type="button"
                disabled={!activeLayer || activeFrameKeyframes.length === 0 || activeLayer.locked}
                data-testid="clear-frame-keyframes-btn"
                onClick={onDeleteAllKeyframesAtCurrent}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--status-err)] disabled:opacity-35"
              >
                Clear F{currentFrame}
              </button>
            </div>

            {activeLayer && evaluatedTransform ? (
              <div className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2">
                {ANIMATABLE_PROPERTIES.map((prop) => {
                  const meta = PROPERTY_METADATA[prop];
                  const val = Math.round(evaluatedTransform[prop]);
                  const hasKf = getKeyframeAtFrame(activeLayer, prop, currentFrame) !== null;
                  return (
                    <div key={prop} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={activeLayer.locked}
                        data-testid={`kf-toggle-${prop}`}
                        aria-label={`Toggle keyframe for ${meta.label} at frame ${currentFrame}`}
                        title={hasKf ? `Remove ${meta.label} keyframe` : `Add ${meta.label} keyframe`}
                        onClick={() => onTogglePropertyKeyframe(prop, val)}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                          hasKf
                            ? 'border-[var(--playhead)] bg-[var(--playhead)]/20 text-[var(--playhead)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Diamond className="h-2.5 w-2.5" fill={hasKf ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <StudioSlider
                          label={meta.shortLabel}
                          ariaLabel={meta.label}
                          testId={`motion-slider-${prop}`}
                          value={val}
                          min={meta.min}
                          max={meta.max}
                          step={meta.step}
                          unit={meta.unit}
                          defaultValue={meta.defaultValue}
                          compact
                          onChange={(nextVal) => onSetPropertyKeyframe(prop, nextVal)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">Select a layer to animate transforms.</p>
            )}

            <EasingCurveEditor
              easing={currentFrameEasing}
              disabled={!activeLayer || activeFrameKeyframes.length === 0 || activeLayer.locked}
              onChange={onSetFrameEasing}
            />
            {activeFrameKeyframes.length === 0 && (
              <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                Adjust any slider or click a diamond (<span className="font-studio-mono">◆</span>)
                above to keyframe F{currentFrame} and customize easing.
              </p>
            )}
          </section>
        )}

        {activeTab === 'color' && (
          <ColorStudioTab
            color={toolSettings.color}
            secondaryColor={toolSettings.secondaryColor}
            colorStudio={colorStudio}
            onChangeColor={onChangeColor}
            onSwapColors={onSwapColors}
            onResetColors={onResetColors}
            onSelectPalette={onSelectPalette}
            onCreatePalette={onCreatePalette}
            onRenamePalette={onRenamePalette}
            onDeletePalette={onDeletePalette}
            onAddColorToPalette={onAddColorToPalette}
            onRemoveColorFromPalette={onRemoveColorFromPalette}
          />
        )}

        {activeTab === 'document' && (
          <>
            <section aria-labelledby="meta-section-title" className="space-y-2.5">
              <h3
                id="meta-section-title"
                className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Project Metadata
              </h3>

              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)]">Project Name</span>
                <input
                  type="text"
                  value={nameDraft}
                  maxLength={160}
                  onChange={(event) => {
                    const value = event.target.value;
                    setNameDraft(value);
                    if (value.trim().length > 0) {
                      onUpdateProject((current) => ({
                        ...current,
                        metadata: { ...current.metadata, name: value.trim() },
                      }));
                    }
                  }}
                  onBlur={() => setNameDraft(project.metadata.name)}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)]">Author</span>
                <input
                  type="text"
                  value={project.metadata.author}
                  placeholder="Optional animator or studio name"
                  onChange={(event) => {
                    const value = event.target.value;
                    onUpdateProject((current) => ({
                      ...current,
                      metadata: { ...current.metadata, author: value },
                    }));
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)]">Notes</span>
                <textarea
                  rows={2}
                  value={project.metadata.description}
                  maxLength={2000}
                  placeholder="Scene notes or production brief"
                  onChange={(event) => {
                    const value = event.target.value;
                    onUpdateProject((current) => ({
                      ...current,
                      metadata: { ...current.metadata, description: value },
                    }));
                  }}
                  className={`${inputClass} resize-none`}
                />
              </label>
            </section>

            <div className="border-t border-[var(--border-subtle)]" />

            <section aria-labelledby="canvas-section-title" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3
                  id="canvas-section-title"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Canvas Settings
                </h3>
                <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                  {aspectRatio}:1
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">Width (px)</span>
                  <input
                    type="number"
                    min={MIN_CANVAS_DIM}
                    max={MAX_CANVAS_DIM}
                    value={project.settings.width}
                    onChange={(event) =>
                      commitNumberSetting('width', event.target.value, MIN_CANVAS_DIM, MAX_CANVAS_DIM, true)
                    }
                    className={`${inputClass} font-studio-mono`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">Height (px)</span>
                  <input
                    type="number"
                    min={MIN_CANVAS_DIM}
                    max={MAX_CANVAS_DIM}
                    value={project.settings.height}
                    onChange={(event) =>
                      commitNumberSetting('height', event.target.value, MIN_CANVAS_DIM, MAX_CANVAS_DIM, true)
                    }
                    className={`${inputClass} font-studio-mono`}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={project.settings.backgroundTransparent}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      onUpdateProject((current) => ({
                        ...current,
                        settings: {
                          ...current.settings,
                          backgroundTransparent: checked,
                        },
                      }));
                    }}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>Transparent canvas background</span>
                </label>

                {!project.settings.backgroundTransparent && (
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Canvas background color swatch"
                      value={project.settings.backgroundColor}
                      onChange={(event) => {
                        const color = event.target.value.toUpperCase();
                        if (isValidHexColor(color)) {
                          onUpdateProject((current) => ({
                            ...current,
                            settings: { ...current.settings, backgroundColor: color },
                          }));
                          setBgHexDraft(color);
                        }
                      }}
                      className="h-7 w-9 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0.5"
                    />
                    <input
                      type="text"
                      aria-label="Canvas background hex color"
                      value={bgHexDraft}
                      maxLength={7}
                      onChange={(event) => {
                        const next = event.target.value.toUpperCase();
                        setBgHexDraft(next);
                        if (isValidHexColor(next)) {
                          onUpdateProject((current) => ({
                            ...current,
                            settings: { ...current.settings, backgroundColor: next },
                          }));
                        }
                      }}
                      onBlur={() => setBgHexDraft(project.settings.backgroundColor)}
                      className={`${inputClass} font-studio-mono`}
                    />
                  </div>
                )}
              </div>
            </section>

            <div className="border-t border-[var(--border-subtle)]" />

            <section aria-labelledby="timing-section-title" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3
                  id="timing-section-title"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Timeline Settings
                </h3>
                <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                  {durationSeconds}s
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">FPS</span>
                  <input
                    type="number"
                    min={MIN_FPS}
                    max={MAX_FPS}
                    step={1}
                    value={project.settings.fps}
                    onChange={(event) =>
                      commitNumberSetting('fps', event.target.value, MIN_FPS, MAX_FPS, false)
                    }
                    className={`${inputClass} font-studio-mono`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">Total Frames</span>
                  <input
                    type="number"
                    min={MIN_TOTAL_FRAMES}
                    max={MAX_TOTAL_FRAMES}
                    step={1}
                    value={project.settings.totalFrames}
                    onChange={(event) =>
                      commitNumberSetting(
                        'totalFrames',
                        event.target.value,
                        MIN_TOTAL_FRAMES,
                        MAX_TOTAL_FRAMES,
                        true,
                      )
                    }
                    className={`${inputClass} font-studio-mono`}
                  />
                </label>
              </div>
            </section>

            <div className="border-t border-[var(--border-subtle)]" />

            <section aria-labelledby="integrity-section-title" className="space-y-1.5">
              <h3
                id="integrity-section-title"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
                <span>Document Integrity</span>
              </h3>
              <div className="flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 py-2 text-[11px]">
                <CheckCircle2
                  className={`h-3.5 w-3.5 shrink-0 ${
                    validation.valid ? 'text-[var(--status-ok)]' : 'text-[var(--status-err)]'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[var(--text-secondary)]">
                  {validation.valid
                    ? `Valid .mfproj v${project.schemaVersion} schema`
                    : validation.errors[0]}
                </span>
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
