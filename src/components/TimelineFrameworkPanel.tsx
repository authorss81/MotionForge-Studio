import { Layers } from 'lucide-react';
import type { ProjectDocument } from '../types/project';
import { formatTimecode } from '../utils/projectValidation';

interface TimelineFrameworkPanelProps {
  height: number;
  project: ProjectDocument | null;
  onSelectFrame: (frame: number) => void;
  onSelectLayer: (layerId: string) => void;
  onChangeZoom: (pxPerFrame: number) => void;
}

export function TimelineFrameworkPanel({
  height,
  project,
  onSelectFrame,
  onSelectLayer,
  onChangeZoom,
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
          Create or open a project to view its timeline tracks and frame ruler.
        </div>
      </section>
    );
  }

  const activeScene =
    project.scenes.find((scene) => scene.id === project.activeSceneId) ?? project.scenes[0];
  const totalFrames = Math.max(1, project.settings.totalFrames);
  // Render up to 240 visible frame cells in the Phase 2/3 framework view (virtualized in Phase 9)
  const displayedFrames = Math.min(totalFrames, 240);
  const cellWidth = Math.max(14, Math.min(44, project.timeline.zoomPxPerFrame));
  const currentFrame = Math.min(totalFrames, Math.max(1, project.timeline.currentFrame));
  const timecode = formatTimecode(currentFrame, project.settings.fps);

  const frameNumbers = Array.from({ length: displayedFrames }, (_, idx) => idx + 1);

  return (
    <section
      aria-label="Timeline Panel"
      style={{ height: `${height}px` }}
      className="flex shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] select-none"
    >
      <div className="flex h-8 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3">
        <div className="flex items-center gap-3">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">
            Timeline · {activeScene?.name ?? 'Scene 1'}
          </h2>
          <span className="font-studio-mono text-[11px] text-[var(--playhead)]">
            Frame {currentFrame} / {totalFrames}
          </span>
          <span className="font-studio-mono text-[11px] text-[var(--text-secondary)]">
            {timecode} · {project.settings.fps} fps
          </span>
        </div>

        <label className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
          <span>Cell width</span>
          <input
            type="range"
            aria-label="Timeline zoom"
            min={14}
            max={44}
            step={2}
            value={cellWidth}
            onChange={(event) => onChangeZoom(Number(event.target.value))}
            className="w-24 accent-[var(--accent)]"
          />
          <span className="w-8 text-right font-studio-mono">{cellWidth}px</span>
        </label>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Track header column */}
        <div className="flex w-48 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-panel)]">
          <div className="flex h-7 shrink-0 items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11px] font-medium text-[var(--text-secondary)]">
            <Layers className="h-3 w-3" aria-hidden="true" />
            <span>Layers</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            {(activeScene?.layers ?? []).map((layer) => {
              const selected = project.timeline.activeLayerId === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  className={`flex h-8 w-full items-center justify-between border-b border-[var(--border-subtle)] px-3 text-left text-xs transition-colors ${
                    selected
                      ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="truncate">{layer.name}</span>
                  <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
                    {layer.kind}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable frame ruler and track grid */}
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
                const showLabel = frame === 1 || frame % 5 === 0 || cellWidth >= 30;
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

            {/* Layer track rows */}
            {(activeScene?.layers ?? []).map((layer) => (
              <div
                key={layer.id}
                className="relative flex h-8 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]"
              >
                {frameNumbers.map((frame) => {
                  const hasCel = layer.cels.some(
                    (cel) =>
                      frame >= cel.frameIndex && frame < cel.frameIndex + cel.durationFrames,
                  );
                  const isCurrent = frame === currentFrame;
                  return (
                    <button
                      key={frame}
                      type="button"
                      onClick={() => {
                        onSelectLayer(layer.id);
                        onSelectFrame(frame);
                      }}
                      aria-label={`${layer.name}, frame ${frame}`}
                      style={{ width: `${cellWidth}px` }}
                      className={`h-full shrink-0 border-r border-[var(--border-subtle)] transition-colors ${
                        isCurrent
                          ? 'bg-[var(--accent-subtle)]'
                          : hasCel
                            ? 'bg-[var(--bg-elevated)]'
                            : 'hover:bg-[var(--bg-chrome)]'
                      }`}
                    >
                      {hasCel ? (
                        <span
                          aria-hidden="true"
                          className="mx-auto block h-1.5 w-1.5 rounded-full bg-[var(--text-secondary)]"
                        />
                      ) : null}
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
