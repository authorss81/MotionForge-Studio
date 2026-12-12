import { CheckCircle2, ShieldCheck } from 'lucide-react';
import type { ProjectDocument } from '../types/project';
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

interface RightInspectorPanelProps {
  width: number;
  project: ProjectDocument | null;
  onUpdateProject: (updater: (current: ProjectDocument) => ProjectDocument) => void;
}

export function RightInspectorPanel({
  width,
  project,
  onUpdateProject,
}: RightInspectorPanelProps) {
  if (!project) {
    return (
      <aside
        aria-label="Document Inspector"
        style={{ width: `${width}px` }}
        className="flex h-full shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-panel)]"
      >
        <div className="flex h-9 shrink-0 items-center border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3">
          <h2 className="text-xs font-semibold text-[var(--text-primary)]">Document Inspector</h2>
        </div>
        <div className="p-4 text-xs text-[var(--text-secondary)]">
          Open or create a project to edit document metadata, canvas resolution, frame rate, and
          background settings.
        </div>
      </aside>
    );
  }

  const validation = validateProjectDocument(project);
  const durationSeconds = (project.settings.totalFrames / Math.max(1, project.settings.fps)).toFixed(2);
  const aspectRatio = (project.settings.width / Math.max(1, project.settings.height)).toFixed(2);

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
      aria-label="Document Inspector"
      style={{ width: `${width}px` }}
      className="flex h-full shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-panel)]"
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3">
        <h2 className="text-xs font-semibold text-[var(--text-primary)]">Document Inspector</h2>
        <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
          v{project.schemaVersion}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        <section aria-labelledby="meta-section-title" className="space-y-3">
          <h3 id="meta-section-title" className="text-xs font-semibold text-[var(--text-primary)]">
            Project Metadata
          </h3>

          <label className="block space-y-1">
            <span className="text-[11px] text-[var(--text-secondary)]">Project Name</span>
            <input
              type="text"
              value={project.metadata.name}
              maxLength={160}
              onChange={(event) => {
                const value = event.target.value;
                onUpdateProject((current) => ({
                  ...current,
                  metadata: { ...current.metadata, name: value },
                }));
              }}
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
                  value={project.settings.backgroundColor}
                  maxLength={7}
                  onChange={(event) => {
                    const color = event.target.value.toUpperCase();
                    if (isValidHexColor(color)) {
                      onUpdateProject((current) => ({
                        ...current,
                        settings: { ...current.settings, backgroundColor: color },
                      }));
                    }
                  }}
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
              <dd className="font-studio-mono text-[var(--text-primary)]">.mfproj (v{project.schemaVersion})</dd>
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
              <dd className="truncate max-w-[165px] font-studio-mono text-[var(--text-muted)]" title={project.id}>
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
      </div>
    </aside>
  );
}
