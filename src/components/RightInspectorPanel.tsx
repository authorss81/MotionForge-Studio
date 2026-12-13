import { useEffect, useRef, useState } from 'react';
import {
  BoxSelect,
  Check,
  CheckCircle2,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Hand,
  Lasso,
  Move,
  Paintbrush,
  Pencil,
  Pipette,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectDocument } from '../types/project';
import type { ColorStudioState } from '../utils/colorSystem';
import {
  MAX_BRUSH_SIZE,
  MAX_PRESET_NAME_LEN,
  MIN_BRUSH_SIZE,
  clampBrushSize,
  clampHardness,
  clampSpacing,
  renderBrushPreviewCurve,
  type BrushPreset,
  type PressureCurveMode,
  type StudioToolId,
  type ToolSettings,
} from '../utils/drawingEngine';
import { getCelAtFrame } from '../utils/frameOps';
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
import { ColorStudioTab } from './ColorStudioTab';

interface RightInspectorPanelProps {
  width: number;
  project: ProjectDocument | null;
  toolSettings: ToolSettings;
  brushPresets: readonly BrushPreset[];
  colorStudio: ColorStudioState;
  selection: SelectionState | null;
  transform: TransformState | null;
  onChangeToolSettings: (updater: (prev: ToolSettings) => ToolSettings) => void;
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

const TOOL_META: readonly { id: StudioToolId; label: string; icon: typeof Paintbrush }[] = [
  { id: 'brush', label: 'Brush', icon: Paintbrush },
  { id: 'pencil', label: 'Pencil', icon: Pencil },
  { id: 'eraser', label: 'Eraser', icon: Eraser },
  { id: 'select-rect', label: 'Rect', icon: BoxSelect },
  { id: 'select-lasso', label: 'Lasso', icon: Lasso },
  { id: 'eyedropper', label: 'Pick', icon: Pipette },
  { id: 'hand', label: 'Hand', icon: Hand },
];

const PRESSURE_CURVES: readonly { id: PressureCurveMode; label: string }[] = [
  { id: 'soft', label: 'Soft' },
  { id: 'linear', label: 'Linear' },
  { id: 'firm', label: 'Firm' },
];

export function RightInspectorPanel({
  width,
  project,
  toolSettings,
  brushPresets,
  colorStudio,
  selection,
  transform,
  onChangeToolSettings,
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
  const [activeTab, setActiveTab] = useState<'tool' | 'color' | 'document'>('tool');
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
        <div className="flex h-9 shrink-0 items-center border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Inspector</h2>
        </div>
        <div className="p-4 text-xs text-[var(--text-secondary)]">
          Open or create a project to adjust brushes, colour palettes, selection transforms, and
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

  const isDrawableTool =
    toolSettings.tool === 'brush' ||
    toolSettings.tool === 'pencil' ||
    toolSettings.tool === 'eraser';
  const isSelectionContext =
    toolSettings.tool === 'select-rect' ||
    toolSettings.tool === 'select-lasso' ||
    selection !== null ||
    transform !== null;

  const inputClass =
    'w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] transition-colors focus:border-[var(--accent)]';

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
        className="flex h-9 shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2"
      >
        {(
          [
            { id: 'tool', label: 'Tool' },
            { id: 'color', label: 'Color' },
            { id: 'document', label: 'Document' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
        {activeTab === 'tool' && (
          <>
            {/* Active Tool Grid (Balanced 4 + 3 layout) */}
            <section aria-labelledby="tool-select-heading" className="space-y-1.5">
              <h3 id="tool-select-heading" className="text-xs font-semibold text-[var(--text-primary)]">
                Active Tool
              </h3>
              <div className="space-y-1">
                <div className="grid grid-cols-4 gap-1">
                  {TOOL_META.filter((item) =>
                    item.id === 'brush' ||
                    item.id === 'pencil' ||
                    item.id === 'eraser' ||
                    item.id === 'hand',
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = toolSettings.tool === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeToolSettings((prev) => ({ ...prev, tool: item.id }))}
                        className={`inline-flex items-center justify-center gap-1 rounded border px-1 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {TOOL_META.filter((item) =>
                    item.id === 'select-rect' ||
                    item.id === 'select-lasso' ||
                    item.id === 'eyedropper',
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = toolSettings.tool === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeToolSettings((prev) => ({ ...prev, tool: item.id }))}
                        className={`inline-flex items-center justify-center gap-1 rounded border px-1.5 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Selection & Transform Controls (Phase 11) */}
            {isSelectionContext && (
              <>
                <div className="border-t border-[var(--border-subtle)]" />
                <section aria-labelledby="selection-actions-heading" className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3
                      id="selection-actions-heading"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Selection & Transform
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
                          className="inline-flex items-center justify-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 py-1 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                        >
                          <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
                          <span>Flip H</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onFlipTransform('y')}
                          className="inline-flex items-center justify-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 py-1 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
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
                          className="inline-flex items-center justify-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-chrome)] px-2 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 py-1.5 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        disabled={!selection || activeLayer?.locked}
                        onClick={onDeleteSelectionPixels}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 py-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--status-err)] disabled:opacity-35"
                      >
                        Delete Pixels
                      </button>
                      <button
                        type="button"
                        disabled={!selection}
                        onClick={onDeselect}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 py-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
                      >
                        Deselect
                      </button>
                    </div>
                  )}
                </section>
              </>
            )}

            {/* Phase 13 Advanced Brush Engine & Presets */}
            {isDrawableTool && (
              <>
                <div className="border-t border-[var(--border-subtle)]" />

                {/* Live Smooth Curve Stroke Preview */}
                <section aria-labelledby="brush-preview-heading" className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3
                      id="brush-preview-heading"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Stroke Curve Preview
                    </h3>
                    <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
                      {toolSettings.size}px · {Math.round(toolSettings.hardness * 100)}% hard
                    </span>
                  </div>
                  <div className="overflow-hidden rounded border border-[var(--border-subtle)] bg-[#F7F7F5]">
                    <canvas
                      ref={previewCanvasRef}
                      width={240}
                      height={54}
                      data-testid="brush-preview-canvas"
                      aria-label="Live smooth curve preview of active brush settings"
                      className="block h-[54px] w-full"
                    />
                  </div>
                </section>

                {/* Brush Presets */}
                <section aria-labelledby="brush-presets-heading" className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3
                      id="brush-presets-heading"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Brush Presets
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

                  <div className="grid grid-cols-2 gap-1" role="group" aria-label="Brush presets">
                    {brushPresets.map((preset) => {
                      const active = toolSettings.activePresetId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className={`group flex items-center justify-between rounded border px-2 py-1 text-[11px] transition-colors ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--text-primary)] font-medium'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onApplyBrushPreset(preset)}
                            className="min-w-0 flex-1 truncate text-left"
                            title={`${preset.name} (${preset.size}px, ${Math.round(preset.hardness * 100)}% hardness)`}
                          >
                            {preset.name}
                          </button>
                          {!preset.builtIn && (
                            <button
                              type="button"
                              aria-label={`Delete preset ${preset.name}`}
                              onClick={() => onDeleteCustomBrushPreset(preset.id)}
                              className="ml-1 text-[var(--text-muted)] hover:text-[var(--status-err)]"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                <div className="border-t border-[var(--border-subtle)]" />

                {/* Parametric Brush Controls */}
                <section aria-labelledby="stroke-params-heading" className="space-y-2.5">
                  <h3 id="stroke-params-heading" className="text-xs font-semibold text-[var(--text-primary)]">
                    Brush Dynamics
                  </h3>

                  {/* Brush Size */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Size</span>
                      <span className="font-studio-mono text-[var(--text-primary)]">
                        {toolSettings.size} px
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        aria-label="Brush size slider"
                        min={MIN_BRUSH_SIZE}
                        max={MAX_BRUSH_SIZE}
                        step={1}
                        value={toolSettings.size}
                        onChange={(event) =>
                          onChangeToolSettings((prev) => ({
                            ...prev,
                            size: clampBrushSize(Number(event.target.value)),
                          }))
                        }
                        className="flex-1 accent-[var(--accent)]"
                      />
                      <input
                        type="number"
                        aria-label="Brush size pixels"
                        min={MIN_BRUSH_SIZE}
                        max={MAX_BRUSH_SIZE}
                        value={toolSettings.size}
                        onChange={(event) => {
                          const val = parseInt(event.target.value, 10);
                          if (Number.isFinite(val)) {
                            onChangeToolSettings((prev) => ({
                              ...prev,
                              size: clampBrushSize(val),
                            }));
                          }
                        }}
                        className="w-14 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 py-1 text-right font-studio-mono text-xs text-[var(--text-primary)]"
                      />
                    </div>
                  </div>

                  {/* Stroke Opacity */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Opacity</span>
                      <span className="font-studio-mono text-[var(--text-primary)]">
                        {Math.round(toolSettings.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Stroke opacity"
                      min={5}
                      max={100}
                      step={5}
                      value={Math.round(toolSettings.opacity * 100)}
                      onChange={(event) =>
                        onChangeToolSettings((prev) => ({
                          ...prev,
                          opacity: Number(event.target.value) / 100,
                        }))
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  {/* Hardness / Feathering */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Hardness</span>
                      <span className="font-studio-mono text-[var(--text-primary)]">
                        {Math.round(toolSettings.hardness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Brush hardness"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(toolSettings.hardness * 100)}
                      onChange={(event) =>
                        onChangeToolSettings((prev) => ({
                          ...prev,
                          hardness: clampHardness(Number(event.target.value) / 100),
                        }))
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  {/* Dab Spacing */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Spacing</span>
                      <span className="font-studio-mono text-[var(--text-primary)]">
                        {Math.round(toolSettings.spacing * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Brush dab spacing"
                      min={5}
                      max={100}
                      step={5}
                      value={Math.round(toolSettings.spacing * 100)}
                      onChange={(event) =>
                        onChangeToolSettings((prev) => ({
                          ...prev,
                          spacing: clampSpacing(Number(event.target.value) / 100),
                        }))
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  {/* Stabilizer Smoothing */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Curve Stabilizer</span>
                      <span className="font-studio-mono text-[var(--text-primary)]">
                        {Math.round(toolSettings.smoothing * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Stroke stabilizer smoothing"
                      min={0}
                      max={85}
                      step={5}
                      value={Math.round(toolSettings.smoothing * 100)}
                      onChange={(event) =>
                        onChangeToolSettings((prev) => ({
                          ...prev,
                          smoothing: Number(event.target.value) / 100,
                        }))
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  {/* Pressure Curve & Dynamics */}
                  <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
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
                      <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                        <span>Pressure Curve</span>
                        <div className="flex items-center gap-0.5">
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
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                toolSettings.pressureCurve === curve.id
                                  ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                              }`}
                            >
                              {curve.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-[var(--text-secondary)]">Size Dynamics</span>
                          <span className="font-studio-mono text-[var(--text-primary)]">
                            {Math.round(toolSettings.sizeDynamics * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Pressure size dynamics"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round(toolSettings.sizeDynamics * 100)}
                          onChange={(event) =>
                            onChangeToolSettings((prev) => ({
                              ...prev,
                              sizeDynamics: Number(event.target.value) / 100,
                            }))
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-[var(--text-secondary)]">Opacity Dynamics</span>
                          <span className="font-studio-mono text-[var(--text-primary)]">
                            {Math.round(toolSettings.opacityDynamics * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Pressure opacity dynamics"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round(toolSettings.opacityDynamics * 100)}
                          onChange={(event) =>
                            onChangeToolSettings((prev) => ({
                              ...prev,
                              opacityDynamics: Number(event.target.value) / 100,
                            }))
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>
                    </div>
                  )}
                </section>
              </>
            )}

            {toolSettings.tool === 'hand' && (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Drag anywhere on the canvas to pan the viewport. You can also middle-mouse drag or
                hold <span className="font-studio-mono">Alt+Drag</span> while using any tool.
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
              <h3 id="active-cel-heading" className="text-xs font-semibold text-[var(--text-primary)]">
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
                  <dt className="text-[var(--text-secondary)]">Cel Timing</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {activeCel
                      ? `Start F${activeCel.frameIndex} · Hold ${activeCel.durationFrames}f`
                      : 'Empty frame'}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                disabled={!activeCel?.imageDataUrl || activeLayer?.locked}
                onClick={onClearActiveCel}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-chrome)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--status-err)] disabled:opacity-35"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Cel Artwork</span>
              </button>
            </section>
          </>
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
            <section aria-labelledby="meta-section-title" className="space-y-3">
              <h3 id="meta-section-title" className="text-xs font-semibold text-[var(--text-primary)]">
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

            <section aria-labelledby="canvas-section-title" className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 id="canvas-section-title" className="text-xs font-semibold text-[var(--text-primary)]">
                  Canvas Settings
                </h3>
                <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                  {aspectRatio}:1
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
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
                        }
                      }}
                      className="h-7 w-9 cursor-pointer rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5"
                    />
                    <input
                      type="text"
                      aria-label="Canvas background hex color"
                      value={bgHexDraft}
                      maxLength={7}
                      onChange={(event) => {
                        const color = event.target.value.toUpperCase();
                        setBgHexDraft(color);
                        if (isValidHexColor(color)) {
                          onUpdateProject((current) => ({
                            ...current,
                            settings: { ...current.settings, backgroundColor: color },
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

            <section aria-labelledby="timing-section-title" className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 id="timing-section-title" className="text-xs font-semibold text-[var(--text-primary)]">
                  Timeline Timing
                </h3>
                <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                  {durationSeconds}s
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-secondary)]">Frame Rate (FPS)</span>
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

            <section aria-labelledby="integrity-section-title" className="space-y-2">
              <h3
                id="integrity-section-title"
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Document Schema</span>
              </h3>

              <dl className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">Format</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    .mfproj (v{project.schemaVersion})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">Validation</dt>
                  <dd
                    className={`inline-flex items-center gap-1 font-medium ${
                      validation.valid ? 'text-[var(--status-ok)]' : 'text-[var(--status-err)]'
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    <span>{validation.valid ? 'Valid document' : 'Needs attention'}</span>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">Document ID</dt>
                  <dd
                    className="max-w-[155px] truncate font-studio-mono text-[var(--text-muted)]"
                    title={project.id}
                  >
                    {project.id}
                  </dd>
                </div>
              </dl>

              {!validation.valid && (
                <ul className="mt-1.5 space-y-1 text-[11px] text-[var(--status-err)]">
                  {validation.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
