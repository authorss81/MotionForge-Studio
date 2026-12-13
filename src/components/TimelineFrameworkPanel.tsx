import { useEffect, useRef, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Eraser,
  EyeOff,
  FilePlus,
  Layers,
  Layers2,
  Lock,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectDocument } from '../types/project';
import { getCelAtFrame, type FrameRange } from '../utils/frameOps';
import { getActiveLayer, getActiveScene } from '../utils/layerOps';
import {
  MAX_ONION_FRAMES,
  MIN_ONION_FRAMES,
  type OnionSkinSettings,
} from '../utils/onionSkin';
import type { PlaybackState } from '../utils/playback';
import { formatTimecode } from '../utils/projectValidation';

interface TimelineFrameworkPanelProps {
  height: number;
  project: ProjectDocument | null;
  playback: PlaybackState;
  onionSkin: OnionSkinSettings;
  selectedRange: FrameRange | null;
  onSelectFrame: (frame: number) => void;
  onSelectFrameRange: (range: FrameRange | null) => void;
  onSelectLayer: (layerId: string) => void;
  onChangeZoom: (pxPerFrame: number) => void;
  onTogglePlay: () => void;
  onStopPlayback: () => void;
  onToggleLoop: () => void;
  onChangeOnionSkin: (partial: Partial<OnionSkinSettings>) => void;
  onCreateBlankCel: () => void;
  onDuplicateCel: () => void;
  onDeleteCel: () => void;
  onChangeCelHold: (delta: number) => void;
  onClearCelArtwork: () => void;
  onClearRangeArtwork: () => void;
  onDeleteRangeCels: () => void;
}

interface CelContextMenuState {
  x: number;
  y: number;
  layerId: string;
  frame: number;
}

export function TimelineFrameworkPanel({
  height,
  project,
  playback,
  onionSkin,
  selectedRange,
  onSelectFrame,
  onSelectFrameRange,
  onSelectLayer,
  onChangeZoom,
  onTogglePlay,
  onStopPlayback,
  onToggleLoop,
  onChangeOnionSkin,
  onCreateBlankCel,
  onDuplicateCel,
  onDeleteCel,
  onChangeCelHold,
  onClearCelArtwork,
  onClearRangeArtwork,
  onDeleteRangeCels,
}: TimelineFrameworkPanelProps) {
  const [onionPopoverOpen, setOnionPopoverOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<CelContextMenuState | null>(null);

  const trackScrollRef = useRef<HTMLDivElement>(null);
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);
  const onionAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!contextMenu && !onionPopoverOpen) return;
    const closeAll = (event: MouseEvent) => {
      if (contextMenu) {
        setContextMenu(null);
      }
      if (
        onionPopoverOpen &&
        onionAnchorRef.current &&
        !onionAnchorRef.current.contains(event.target as Node)
      ) {
        setOnionPopoverOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setContextMenu(null);
        setOnionPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', closeAll);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', closeAll);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu, onionPopoverOpen]);

  if (!project) {
    return (
      <section
        aria-label="Timeline Panel"
        style={{ height: `${height}px` }}
        className="flex shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-panel)]"
      >
        <div className="flex h-8 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Timeline</h2>
          <span className="text-[11px] text-[var(--text-muted)]">No active document</span>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 text-xs text-[var(--text-secondary)]">
          Create or open a project to manage frame-by-frame cels, playback, and onion skinning.
        </div>
      </section>
    );
  }

  const activeScene = getActiveScene(project);
  const activeLayer = getActiveLayer(project);
  const totalFrames = Math.max(1, project.settings.totalFrames);
  const displayedFrames = Math.min(totalFrames, 240);
  const cellWidth = Math.max(16, Math.min(44, project.timeline.zoomPxPerFrame));
  const currentFrame = Math.min(totalFrames, Math.max(1, project.timeline.currentFrame));
  const timecode = formatTimecode(currentFrame, project.settings.fps);

  const activeCel = activeLayer ? getCelAtFrame(activeLayer, currentFrame) : null;
  const activeLayerLocked = Boolean(activeLayer?.locked);

  // Match LeftWorkspacePanel order: highest Z-order at top
  const displayLayers = [...activeScene.layers].reverse();
  const frameNumbers = Array.from({ length: displayedFrames }, (_, idx) => idx + 1);

  const frameFromPointerX = (clientX: number): number => {
    const ruler = rulerRef.current;
    if (!ruler) return currentFrame;
    const rect = ruler.getBoundingClientRect();
    const relX = Math.max(0, clientX - rect.left);
    const frame = Math.floor(relX / cellWidth) + 1;
    return Math.max(1, Math.min(displayedFrames, frame));
  };

  const handleFrameClick = (frame: number, shiftKey: boolean) => {
    if (shiftKey) {
      const start = Math.min(currentFrame, frame);
      const end = Math.max(currentFrame, frame);
      onSelectFrameRange(end > start ? { start, end } : null);
    } else if (selectedRange) {
      onSelectFrameRange(null);
    }
    onSelectFrame(frame);
  };

  const actionBtn =
    'inline-flex h-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0';

  return (
    <section
      aria-label="Timeline Panel"
      style={{ height: `${height}px` }}
      className="relative flex shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] select-none"
    >
      {/* Timeline header: Phase 10 Playback + Onion Skinning + Phase 8/9 Cel Controls */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {/* Playback & Frame Transport */}
          <div className="flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-0.5">
            <button
              type="button"
              onClick={() => onSelectFrame(1)}
              disabled={currentFrame <= 1 && !playback.playing}
              aria-label="First frame"
              title="First Frame (Home)"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <ChevronFirst className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onSelectFrame(currentFrame - 1)}
              disabled={currentFrame <= 1}
              aria-label="Previous frame"
              title="Previous Frame (,)"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="timeline-play-btn"
              onClick={onTogglePlay}
              aria-label={playback.playing ? 'Pause playback (Space)' : 'Play animation (Space)'}
              aria-pressed={playback.playing}
              title={playback.playing ? 'Pause (Space)' : 'Play (Space)'}
              className={`flex h-5 w-6 items-center justify-center rounded transition-colors ${
                playback.playing
                  ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              {playback.playing ? (
                <Pause className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Play className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              data-testid="timeline-stop-btn"
              onClick={onStopPlayback}
              aria-label="Stop playback and return to start"
              title="Stop Playback"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <Square className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onSelectFrame(currentFrame + 1)}
              disabled={currentFrame >= totalFrames}
              aria-label="Next frame"
              title="Next Frame (.)"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onSelectFrame(totalFrames)}
              disabled={currentFrame >= totalFrames}
              aria-label="Last frame"
              title="Last Frame (End)"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <ChevronLast className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onToggleLoop}
              aria-label="Toggle loop playback"
              aria-pressed={playback.loop}
              title={playback.loop ? 'Loop Playback: On' : 'Loop Playback: Off'}
              className={`flex h-5 w-5 items-center justify-center rounded transition-colors ${
                playback.loop
                  ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <Repeat className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <span
            data-testid="timeline-frame-readout"
            className="font-studio-mono text-[11px] font-semibold text-[var(--playhead)] whitespace-nowrap"
          >
            F{currentFrame} / {totalFrames}
          </span>
          <span className="font-studio-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
            {timecode} · {project.settings.fps} fps
          </span>

          {/* Selected Range indicator */}
          {selectedRange && (
            <div
              data-testid="timeline-range-indicator"
              className="inline-flex h-5 items-center gap-1 rounded border border-[var(--accent)] bg-[var(--accent-subtle)] px-1.5 font-studio-mono text-[10px] text-[var(--text-primary)] whitespace-nowrap"
            >
              <span>
                Range F{selectedRange.start}–F{selectedRange.end}
              </span>
              <button
                type="button"
                aria-label="Clear frame range selection"
                onClick={() => onSelectFrameRange(null)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Phase 10 Onion Skinning + Phase 8/9 Cel Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Onion Skin toggle + config popover */}
          <div ref={onionAnchorRef} className="relative flex items-center">
            <button
              type="button"
              data-testid="timeline-onion-toggle"
              aria-pressed={onionSkin.enabled}
              onClick={() => onChangeOnionSkin({ enabled: !onionSkin.enabled })}
              title="Toggle Onion Skinning (O)"
              className={`inline-flex h-6 items-center gap-1 rounded-l border px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                onionSkin.enabled
                  ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Layers2 className="h-3 w-3" aria-hidden="true" />
              <span>Onion</span>
            </button>
            <button
              type="button"
              data-testid="timeline-onion-settings-btn"
              aria-label="Onion skin settings"
              aria-expanded={onionPopoverOpen}
              onClick={() => setOnionPopoverOpen((prev) => !prev)}
              title="Configure Onion Skinning"
              className="flex h-6 w-5 items-center justify-center rounded-r border border-l-0 border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <div className="h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

          <button
            type="button"
            disabled={!activeLayer || activeLayerLocked}
            onClick={onCreateBlankCel}
            title="Insert Blank Cel at Current Frame (F7)"
            className={actionBtn}
          >
            <FilePlus className="h-3 w-3" aria-hidden="true" />
            <span>Blank Cel</span>
          </button>

          <button
            type="button"
            disabled={!activeLayer || activeLayerLocked}
            onClick={onDuplicateCel}
            title="Duplicate Active Cel to Next Frame"
            className={actionBtn}
          >
            <CopyPlus className="h-3 w-3" aria-hidden="true" />
            <span>Duplicate</span>
          </button>

          <div className="flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-0.5">
            <button
              type="button"
              disabled={!activeCel || activeCel.durationFrames <= 1 || activeLayerLocked}
              onClick={() => onChangeCelHold(-1)}
              aria-label="Reduce cel hold by 1 frame"
              title="Reduce Cel Hold (-1 frame, Shift+F5)"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <Minus className="h-3 w-3" aria-hidden="true" />
            </button>
            <span
              data-testid="active-cel-hold-readout"
              className="px-1.5 font-studio-mono text-[11px] text-[var(--text-primary)] whitespace-nowrap"
            >
              Hold {activeCel ? `${activeCel.durationFrames}f` : '0f'}
            </span>
            <button
              type="button"
              disabled={!activeCel || activeLayerLocked}
              onClick={() => onChangeCelHold(1)}
              aria-label="Extend cel hold by 1 frame"
              title="Extend Cel Hold (+1 frame, F5)"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            disabled={(!activeCel?.imageDataUrl && !selectedRange) || activeLayerLocked}
            onClick={selectedRange ? onClearRangeArtwork : onClearCelArtwork}
            title={selectedRange ? 'Clear Artwork in Selected Range' : 'Clear Artwork on Current Cel'}
            className={actionBtn}
          >
            <Eraser className="h-3 w-3" aria-hidden="true" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            disabled={(!activeCel && !selectedRange) || activeLayerLocked}
            onClick={selectedRange ? onDeleteRangeCels : onDeleteCel}
            aria-label={selectedRange ? 'Delete cels in selected range' : 'Delete cel at current frame'}
            title={selectedRange ? 'Delete Cels in Selected Range' : 'Delete Cel at Current Frame'}
            className={`${actionBtn} hover:text-[var(--status-err)]`}
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
          </button>

          <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] shrink-0">
            <span className="sr-only">Timeline cell width</span>
            <input
              type="range"
              aria-label="Timeline zoom"
              min={16}
              max={44}
              step={2}
              value={cellWidth}
              onChange={(event) => onChangeZoom(Number(event.target.value))}
              className="w-14 accent-[var(--accent)]"
            />
            <span className="w-7 text-right font-studio-mono">{cellWidth}px</span>
          </label>
        </div>
      </div>

      {/* Onion Skin Popover (positioned cleanly above timeline bar) */}
      {onionPopoverOpen && (
        <div
          role="dialog"
          aria-label="Onion skin settings"
          onMouseDown={(event) => event.stopPropagation()}
          className="absolute right-40 bottom-[calc(100%-34px)] z-30 w-60 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] p-3 text-xs shadow-xl space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-primary)]">Onion Skinning</span>
            <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={onionSkin.enabled}
                onChange={(event) => onChangeOnionSkin({ enabled: event.target.checked })}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              <span>Enabled</span>
            </label>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: onionSkin.prevColor }}
                  className="inline-block h-2.5 w-2.5 rounded-xs"
                />
                Previous frames
              </span>
              <span className="font-studio-mono text-[var(--text-primary)]">
                {onionSkin.prevFrames}
              </span>
            </div>
            <input
              type="range"
              aria-label="Previous onion skin frames"
              min={MIN_ONION_FRAMES}
              max={MAX_ONION_FRAMES}
              step={1}
              value={onionSkin.prevFrames}
              onChange={(event) => onChangeOnionSkin({ prevFrames: Number(event.target.value) })}
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: onionSkin.nextColor }}
                  className="inline-block h-2.5 w-2.5 rounded-xs"
                />
                Next frames
              </span>
              <span className="font-studio-mono text-[var(--text-primary)]">
                {onionSkin.nextFrames}
              </span>
            </div>
            <input
              type="range"
              aria-label="Next onion skin frames"
              min={MIN_ONION_FRAMES}
              max={MAX_ONION_FRAMES}
              step={1}
              value={onionSkin.nextFrames}
              onChange={(event) => onChangeOnionSkin({ nextFrames: Number(event.target.value) })}
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)]">Ghost Opacity</span>
              <span className="font-studio-mono text-[var(--text-primary)]">
                {Math.round(onionSkin.baseOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Onion skin opacity"
              min={10}
              max={80}
              step={5}
              value={Math.round(onionSkin.baseOpacity * 100)}
              onChange={(event) =>
                onChangeOnionSkin({ baseOpacity: Number(event.target.value) / 100 })
              }
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <label className="flex items-center gap-2 text-[11px] text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={onionSkin.onlyActiveLayer}
              onChange={(event) => onChangeOnionSkin({ onlyActiveLayer: event.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <span>Active layer only</span>
          </label>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {/* Track header column (synced vertically with cel grid) */}
        <div className="flex w-48 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-panel)]">
          <div className="flex h-7 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11px] font-medium text-[var(--text-secondary)]">
            <span className="flex items-center gap-1.5">
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>Tracks</span>
            </span>
            <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
              {displayLayers.length}
            </span>
          </div>
          <div
            ref={trackScrollRef}
            onScroll={(event) => {
              if (gridScrollRef.current) {
                gridScrollRef.current.scrollTop = event.currentTarget.scrollTop;
              }
            }}
            className="flex-1 overflow-y-auto"
          >
            {displayLayers.map((layer) => {
              const selected = activeLayer?.id === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  className={`flex h-8 w-full items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 text-left text-xs transition-colors ${
                    selected
                      ? 'bg-[var(--accent-subtle)] font-medium text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className={`truncate ${!layer.visible ? 'opacity-55 line-through' : ''}`}>
                    {layer.name}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[var(--text-muted)]">
                    {!layer.visible && <EyeOff className="h-3 w-3" aria-hidden="true" />}
                    {layer.locked && (
                      <Lock className="h-3 w-3 text-[var(--status-warn)]" aria-hidden="true" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable frame ruler (drag-to-scrub!) and cel grid */}
        <div
          ref={gridScrollRef}
          onScroll={(event) => {
            if (trackScrollRef.current) {
              trackScrollRef.current.scrollTop = event.currentTarget.scrollTop;
            }
          }}
          className="flex-1 overflow-x-auto overflow-y-auto bg-[var(--bg-app)]"
        >
          <div style={{ width: `${displayedFrames * cellWidth}px`, minWidth: '100%' }}>
            {/* Interactive drag-to-scrub Frame Ruler */}
            <div
              ref={rulerRef}
              role="group"
              aria-label="Frame ruler"
              data-testid="timeline-frame-ruler"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                scrubbingRef.current = true;
                const targetFrame = frameFromPointerX(event.clientX);
                handleFrameClick(targetFrame, event.shiftKey);
              }}
              onPointerMove={(event) => {
                if (!scrubbingRef.current) return;
                const targetFrame = frameFromPointerX(event.clientX);
                onSelectFrame(targetFrame);
              }}
              onPointerUp={(event) => {
                scrubbingRef.current = false;
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
              }}
              className="sticky top-0 z-10 flex h-7 cursor-ew-resize border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)]"
            >
              {frameNumbers.map((frame) => {
                const isCurrent = frame === currentFrame;
                const inRange =
                  selectedRange !== null &&
                  frame >= selectedRange.start &&
                  frame <= selectedRange.end;
                const showLabel = frame === 1 || frame % 5 === 0 || cellWidth >= 28;
                return (
                  <button
                    key={frame}
                    type="button"
                    onClick={(event) => handleFrameClick(frame, event.shiftKey)}
                    aria-label={`Select frame ${frame}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    style={{ width: `${cellWidth}px` }}
                    className={`relative flex h-full shrink-0 items-center justify-center border-r border-[var(--border-subtle)] font-studio-mono text-[10px] transition-colors ${
                      isCurrent
                        ? 'bg-[var(--playhead)] font-semibold text-[#141414]'
                        : inRange
                          ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {showLabel ? frame : ''}
                  </button>
                );
              })}
            </div>

            {/* Layer cel track rows */}
            {displayLayers.map((layer) => (
              <div
                key={layer.id}
                className="relative flex h-8 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]"
              >
                {frameNumbers.map((frame) => {
                  const cel = getCelAtFrame(layer, frame);
                  const isStart = cel !== null && cel.frameIndex === frame;
                  const isHold = cel !== null && cel.frameIndex < frame;
                  const hasArtwork = Boolean(cel?.imageDataUrl);
                  const isCurrent = frame === currentFrame;
                  const inRange =
                    selectedRange !== null &&
                    frame >= selectedRange.start &&
                    frame <= selectedRange.end;

                  return (
                    <button
                      key={frame}
                      type="button"
                      onClick={(event) => {
                        onSelectLayer(layer.id);
                        handleFrameClick(frame, event.shiftKey);
                      }}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        onSelectLayer(layer.id);
                        onSelectFrame(frame);
                        setContextMenu({
                          x: event.clientX,
                          y: event.clientY,
                          layerId: layer.id,
                          frame,
                        });
                      }}
                      aria-label={`${layer.name}, frame ${frame}${cel ? (hasArtwork ? ', painted cel' : ', blank cel') : ', empty'}`}
                      style={{ width: `${cellWidth}px` }}
                      className={`relative flex h-full shrink-0 items-center justify-center border-r border-[var(--border-subtle)] transition-colors ${
                        isCurrent
                          ? 'bg-[var(--accent-subtle)]'
                          : inRange
                            ? 'bg-[var(--accent-subtle)]/60'
                            : cel
                              ? 'bg-[var(--bg-elevated)]'
                              : 'hover:bg-[var(--bg-chrome)]'
                      }`}
                    >
                      {isStart && hasArtwork && (
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]"
                        />
                      )}
                      {isStart && !hasArtwork && (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full border border-[var(--text-secondary)]"
                        />
                      )}
                      {isHold && (
                        <span
                          aria-hidden="true"
                          className="h-0.5 w-full bg-[var(--text-muted)] opacity-60"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Phase 9 Right-Click Cel Context Menu */}
      {contextMenu && (
        <div
          role="menu"
          aria-label="Cel context menu"
          data-testid="timeline-cel-context-menu"
          onMouseDown={(event) => event.stopPropagation()}
          style={{
            left: `${Math.min(window.innerWidth - 212, Math.max(8, contextMenu.x + 4))}px`,
            top: `${Math.max(
              8,
              contextMenu.y > window.innerHeight - 260
                ? contextMenu.y - (selectedRange ? 268 : 212)
                : contextMenu.y + 4,
            )}px`,
          }}
          className="fixed z-50 w-52 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] py-1 text-xs shadow-xl"
        >
          <div className="border-b border-[var(--border-subtle)] px-3 py-1 font-studio-mono text-[10px] text-[var(--text-muted)]">
            Frame {contextMenu.frame}
          </div>
          <button
            type="button"
            role="menuitem"
            disabled={activeLayerLocked}
            onClick={() => {
              setContextMenu(null);
              onCreateBlankCel();
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-40"
          >
            <span>Insert Blank Cel</span>
            <span className="font-studio-mono text-[10px] opacity-70">F7</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={activeLayerLocked}
            onClick={() => {
              setContextMenu(null);
              onDuplicateCel();
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-40"
          >
            <span>Duplicate Cel</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={activeLayerLocked || !activeCel}
            onClick={() => {
              setContextMenu(null);
              onChangeCelHold(1);
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-40"
          >
            <span>Extend Hold (+1)</span>
            <span className="font-studio-mono text-[10px] opacity-70">F5</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={activeLayerLocked || !activeCel || activeCel.durationFrames <= 1}
            onClick={() => {
              setContextMenu(null);
              onChangeCelHold(-1);
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-40"
          >
            <span>Reduce Hold (-1)</span>
            <span className="font-studio-mono text-[10px] opacity-70">Shift+F5</span>
          </button>
          <div className="my-1 border-t border-[var(--border-subtle)]" />
          <button
            type="button"
            role="menuitem"
            disabled={activeLayerLocked || !activeCel?.imageDataUrl}
            onClick={() => {
              setContextMenu(null);
              onClearCelArtwork();
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-40"
          >
            <span>Clear Artwork</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={activeLayerLocked || !activeCel}
            onClick={() => {
              setContextMenu(null);
              onDeleteCel();
            }}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[var(--status-err)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-40"
          >
            <span>Delete Cel</span>
          </button>
          {selectedRange && (
            <>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                role="menuitem"
                disabled={activeLayerLocked}
                onClick={() => {
                  setContextMenu(null);
                  onClearRangeArtwork();
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-40"
              >
                <span>
                  Clear Range (F{selectedRange.start}–F{selectedRange.end})
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={activeLayerLocked}
                onClick={() => {
                  setContextMenu(null);
                  onDeleteRangeCels();
                }}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[var(--status-err)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-40"
              >
                <span>
                  Delete Range (F{selectedRange.start}–F{selectedRange.end})
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
