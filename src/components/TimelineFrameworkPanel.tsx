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
  Lock,
  Minus,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ProjectDocument } from '../types/project';
import { getCelAtFrame } from '../utils/frameOps';
import { getActiveLayer, getActiveScene } from '../utils/layerOps';
import { formatTimecode } from '../utils/projectValidation';

interface TimelineFrameworkPanelProps {
  height: number;
  project: ProjectDocument | null;
  onSelectFrame: (frame: number) => void;
  onSelectLayer: (layerId: string) => void;
  onChangeZoom: (pxPerFrame: number) => void;
  onCreateBlankCel: () => void;
  onDuplicateCel: () => void;
  onDeleteCel: () => void;
  onChangeCelHold: (delta: number) => void;
  onClearCelArtwork: () => void;
}

export function TimelineFrameworkPanel({
  height,
  project,
  onSelectFrame,
  onSelectLayer,
  onChangeZoom,
  onCreateBlankCel,
  onDuplicateCel,
  onDeleteCel,
  onChangeCelHold,
  onClearCelArtwork,
}: TimelineFrameworkPanelProps) {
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
          Create or open a project to manage frame-by-frame cels and layer timing.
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

  const actionBtn =
    'inline-flex h-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0';

  return (
    <section
      aria-label="Timeline Panel"
      style={{ height: `${height}px` }}
      className="flex shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] select-none"
    >
      {/* Timeline header & Phase 8 Cel Controls */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {/* Frame navigation transport */}
          <div className="flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-0.5">
            <button
              type="button"
              onClick={() => onSelectFrame(1)}
              disabled={currentFrame <= 1}
              aria-label="First frame"
              title="First Frame"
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
              title="Last Frame"
              className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <ChevronLast className="h-3.5 w-3.5" aria-hidden="true" />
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
        </div>

        {/* Phase 8 Frame-by-frame cel buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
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
              title="Reduce Cel Hold (-1 frame)"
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
            disabled={!activeCel?.imageDataUrl || activeLayerLocked}
            onClick={onClearCelArtwork}
            title="Clear Artwork on Current Cel"
            className={actionBtn}
          >
            <Eraser className="h-3 w-3" aria-hidden="true" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            disabled={!activeCel || activeLayerLocked}
            onClick={onDeleteCel}
            aria-label="Delete cel at current frame"
            title="Delete Cel at Current Frame"
            className={`${actionBtn} hover:text-[var(--status-err)]`}
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
          </button>

          <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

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
              className="w-16 accent-[var(--accent)]"
            />
            <span className="w-7 text-right font-studio-mono">{cellWidth}px</span>
          </label>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Track header column */}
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
          <div className="flex-1 overflow-y-auto">
            {displayLayers.map((layer) => {
              const selected = activeLayer?.id === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  className={`flex h-8 w-full items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 text-left text-xs transition-colors ${
                    selected
                      ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)] font-medium'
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

        {/* Scrollable frame ruler and cel grid */}
        <div className="flex-1 overflow-x-auto overflow-y-auto bg-[var(--bg-app)]">
          <div style={{ width: `${displayedFrames * cellWidth}px`, minWidth: '100%' }}>
            {/* Frame ruler */}
            <div
              role="group"
              aria-label="Frame ruler"
              className="sticky top-0 z-10 flex h-7 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)]"
            >
              {frameNumbers.map((frame) => {
                const isCurrent = frame === currentFrame;
                const showLabel = frame === 1 || frame % 5 === 0 || cellWidth >= 28;
                return (
                  <button
                    key={frame}
                    type="button"
                    onClick={() => onSelectFrame(frame)}
                    aria-label={`Select frame ${frame}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    style={{ width: `${cellWidth}px` }}
                    className={`relative flex h-full shrink-0 items-center justify-center border-r border-[var(--border-subtle)] font-studio-mono text-[10px] transition-colors ${
                      isCurrent
                        ? 'bg-[var(--playhead)] text-[#141414] font-semibold'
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

                  return (
                    <button
                      key={frame}
                      type="button"
                      onClick={() => {
                        onSelectLayer(layer.id);
                        onSelectFrame(frame);
                      }}
                      aria-label={`${layer.name}, frame ${frame}${cel ? (hasArtwork ? ', painted cel' : ', blank cel') : ', empty'}`}
                      style={{ width: `${cellWidth}px` }}
                      className={`relative flex h-full shrink-0 items-center justify-center border-r border-[var(--border-subtle)] transition-colors ${
                        isCurrent
                          ? 'bg-[var(--accent-subtle)]'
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
    </section>
  );
}
