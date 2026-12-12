import { useEffect, useState } from 'react';
import type { AppPreferences } from '../../types/preferences';
import type { CreateProjectInput } from '../../types/project';
import {
  MAX_CANVAS_DIM,
  MAX_FPS,
  MAX_TOTAL_FRAMES,
  MIN_CANVAS_DIM,
  MIN_FPS,
  MIN_TOTAL_FRAMES,
  PROJECT_PRESETS,
  validateCreateProjectInput,
} from '../../utils/projectValidation';
import { Dialog } from '../ui/Dialog';

interface NewProjectDialogProps {
  open: boolean;
  defaults: AppPreferences;
  onClose: () => void;
  onCreate: (input: CreateProjectInput) => void;
}

export function NewProjectDialog({
  open,
  defaults,
  onClose,
  onCreate,
}: NewProjectDialogProps) {
  const [name, setName] = useState('Untitled Animation');
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [width, setWidth] = useState(String(defaults.defaultCanvasWidth));
  const [height, setHeight] = useState(String(defaults.defaultCanvasHeight));
  const [fps, setFps] = useState(String(defaults.defaultFps));
  const [totalFrames, setTotalFrames] = useState('48');
  const [backgroundColor, setBackgroundColor] = useState('#FFFFFF');
  const [backgroundTransparent, setBackgroundTransparent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setName('Untitled Animation');
      setAuthor('');
      setDescription('');
      setWidth(String(defaults.defaultCanvasWidth));
      setHeight(String(defaults.defaultCanvasHeight));
      setFps(String(defaults.defaultFps));
      setTotalFrames('48');
      setBackgroundColor('#FFFFFF');
      setBackgroundTransparent(false);
      setErrors([]);
    }
  }, [open, defaults]);

  const applyPreset = (presetId: string) => {
    const preset = PROJECT_PRESETS.find((item) => item.id === presetId);
    if (!preset) {
      return;
    }
    setWidth(String(preset.width));
    setHeight(String(preset.height));
    setFps(String(preset.fps));
    setTotalFrames(String(preset.totalFrames));
    setErrors([]);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const input: CreateProjectInput = {
      name,
      author,
      description,
      width: Number(width),
      height: Number(height),
      fps: Number(fps),
      totalFrames: Number(totalFrames),
      backgroundColor: backgroundColor.toUpperCase(),
      backgroundTransparent,
    };

    const result = validateCreateProjectInput(input);
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    setErrors([]);
    onCreate(input);
  };

  const inputClass =
    'w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)]';

  return (
    <Dialog
      open={open}
      title="New Animation Project"
      subtitle="Configure document canvas dimensions, frame rate, and native .mfproj metadata."
      onClose={onClose}
      widthClass="max-w-lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-panel)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="new-project-form"
            className="rounded bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            Create Project
          </button>
        </>
      }
    >
      <form id="new-project-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
            Standard Presets
          </span>
          <div className="flex flex-wrap gap-1.5">
            {PROJECT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 py-1 text-[11px] text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">Project Name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Walk Cycle Study"
            className={inputClass}
            autoFocus
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Width ({MIN_CANVAS_DIM}–{MAX_CANVAS_DIM} px)
            </span>
            <input
              type="number"
              value={width}
              onChange={(event) => setWidth(event.target.value)}
              className={`${inputClass} font-studio-mono`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Height ({MIN_CANVAS_DIM}–{MAX_CANVAS_DIM} px)
            </span>
            <input
              type="number"
              value={height}
              onChange={(event) => setHeight(event.target.value)}
              className={`${inputClass} font-studio-mono`}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Frame Rate ({MIN_FPS}–{MAX_FPS} FPS)
            </span>
            <input
              type="number"
              step="1"
              value={fps}
              onChange={(event) => setFps(event.target.value)}
              className={`${inputClass} font-studio-mono`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Initial Frames ({MIN_TOTAL_FRAMES}–{MAX_TOTAL_FRAMES})
            </span>
            <input
              type="number"
              step="1"
              value={totalFrames}
              onChange={(event) => setTotalFrames(event.target.value)}
              className={`${inputClass} font-studio-mono`}
            />
          </label>
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={backgroundTransparent}
              onChange={(event) => setBackgroundTransparent(event.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <span>Transparent canvas background</span>
          </label>

          {!backgroundTransparent && (
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="New project background color picker"
                value={backgroundColor}
                onChange={(event) => setBackgroundColor(event.target.value.toUpperCase())}
                className="h-7 w-9 cursor-pointer rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5"
              />
              <input
                type="text"
                aria-label="New project background hex color"
                value={backgroundColor}
                onChange={(event) => setBackgroundColor(event.target.value.toUpperCase())}
                className={`${inputClass} max-w-[120px] font-studio-mono`}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Author (Optional)
            </span>
            <input
              type="text"
              value={author}
              onChange={(event) => setAuthor(event.target.value)}
              placeholder="Animator name"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Notes (Optional)
            </span>
            <input
              type="text"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Brief project note"
              className={inputClass}
            />
          </label>
        </div>

        {errors.length > 0 && (
          <div
            role="alert"
            className="rounded border border-[var(--status-err)] bg-[var(--bg-chrome)] p-3 text-xs text-[var(--status-err)]"
          >
            <ul className="list-disc pl-4 space-y-1">
              {errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </Dialog>
  );
}
