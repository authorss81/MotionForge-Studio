import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  FilePlus2,
  Film,
  FolderOpen,
  Info,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { CreateProjectInput, RecentProjectEntry, RecoveryEntry } from '../types/project';
import { PROJECT_PRESETS, type ProjectPreset } from '../utils/projectValidation';

interface ProjectManagerViewProps {
  hasActiveProject: boolean;
  recentProjects: RecentProjectEntry[];
  recoveries: RecoveryEntry[];
  onReturnToDocument: () => void;
  onOpenNewProjectDialog: () => void;
  onQuickCreatePreset: (input: CreateProjectInput) => void;
  onOpenProjectDialog: () => void;
  onOpenRecentProject: (entry: RecentProjectEntry) => void;
  onRenameRecentProject: (path: string, newName: string) => Promise<boolean>;
  onRemoveRecentProject: (path: string) => void;
  onRestoreRecovery: (projectId: string) => void;
  onDiscardRecovery: (projectId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso;
  }
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getAspectBadge(width: number, height: number): string {
  const ratio = width / Math.max(1, height);
  if (Math.abs(ratio - 16 / 9) < 0.05) return '16:9';
  if (Math.abs(ratio - 9 / 16) < 0.05) return '9:16';
  if (Math.abs(ratio - 4 / 3) < 0.05) return '4:3';
  if (Math.abs(ratio - 1) < 0.05) return '1:1';
  if (ratio > 2.2) return '2.39:1';
  return `${ratio.toFixed(2)}:1`;
}

function PresetAspectPreview({ width, height }: { width: number; height: number }) {
  const maxW = 76;
  const maxH = 44;
  const scale = Math.min(maxW / Math.max(1, width), maxH / Math.max(1, height));
  const boxW = Math.max(18, Math.round(width * scale));
  const boxH = Math.max(18, Math.round(height * scale));
  const badge = getAspectBadge(width, height);

  return (
    <div className="relative flex h-16 w-full items-center justify-center rounded-xs border border-[var(--border-subtle)] bg-[var(--bg-app)]">
      <div
        style={{ width: `${boxW}px`, height: `${boxH}px` }}
        className="relative flex items-center justify-center rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-xs transition-colors group-hover:border-[var(--accent)]"
      >
        {/* Inner action-safe broadcast hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[10%] border border-dashed border-[var(--text-muted)] opacity-35"
        />
        <span className="font-studio-mono text-[9px] font-semibold text-[var(--text-secondary)]">
          {badge}
        </span>
      </div>
    </div>
  );
}

export function ProjectManagerView({
  hasActiveProject,
  recentProjects,
  recoveries,
  onReturnToDocument,
  onOpenNewProjectDialog,
  onQuickCreatePreset,
  onOpenProjectDialog,
  onOpenRecentProject,
  onRenameRecentProject,
  onRemoveRecentProject,
  onRestoreRecovery,
  onDiscardRecovery,
}: ProjectManagerViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return recentProjects;
    }
    return recentProjects.filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) || entry.path.toLowerCase().includes(q),
    );
  }, [recentProjects, searchQuery]);

  const inspectedProject = useMemo(
    () =>
      recentProjects.find((item) => item.path === selectedPath) ??
      filteredProjects[0] ??
      null,
    [recentProjects, filteredProjects, selectedPath],
  );

  const handleCreateFromPreset = (preset: ProjectPreset) => {
    onQuickCreatePreset({
      name: `Untitled ${preset.width}x${preset.height}`,
      author: '',
      description: '',
      width: preset.width,
      height: preset.height,
      fps: preset.fps,
      totalFrames: preset.totalFrames,
      backgroundColor: '#FFFFFF',
      backgroundTransparent: false,
    });
  };

  const startRename = (entry: RecentProjectEntry) => {
    setSelectedPath(entry.path);
    setRenamingPath(entry.path);
    setRenameDraft(entry.name);
    setRenameError(null);
  };

  const submitRename = async (path: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenameError('Project name cannot be empty.');
      return;
    }
    const ok = await onRenameRecentProject(path, trimmed);
    if (ok) {
      setRenamingPath(null);
      setRenameError(null);
    }
  };

  return (
    <main
      aria-label="Project Manager"
      className="flex flex-1 flex-col overflow-hidden bg-[var(--bg-app)]"
    >
      {/* Top launcher bar */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-6 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          {hasActiveProject && (
            <button
              type="button"
              onClick={onReturnToDocument}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Canvas</span>
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
              Project Library
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Start from a calibrated animation stage preset or open a local{' '}
              <span className="font-studio-mono">.mfproj</span> scene.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenProjectDialog}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] whitespace-nowrap"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open .mfproj</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewProjectDialog}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Custom Project</span>
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Main scrollable column: Visual Aspect Presets + Recent Projects + Recovery */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Quick Start Stage Presets */}
          <section aria-labelledby="presets-section-heading" className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2
                id="presets-section-heading"
                className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                New Animation Stage
              </h2>
              <span className="text-[11px] text-[var(--text-muted)]">
                Single-click creates a local document
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {PROJECT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleCreateFromPreset(preset)}
                  className="group flex flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2.5 text-left transition-all hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)]"
                >
                  <PresetAspectPreview width={preset.width} height={preset.height} />
                  <span className="mt-2.5 text-xs font-semibold text-[var(--text-primary)]">
                    {preset.label.split('·')[0]?.trim()}
                  </span>
                  <span className="mt-0.5 font-studio-mono text-[11px] text-[var(--text-secondary)]">
                    {preset.width} × {preset.height}
                  </span>
                  <span className="mt-0.5 font-studio-mono text-[10.5px] text-[var(--text-muted)]">
                    {preset.fps} fps · {preset.totalFrames}f
                  </span>
                </button>
              ))}
            </div>
          </section>

          <div className="border-t border-[var(--border-subtle)]" />

          {/* Recent Projects */}
          <section aria-labelledby="recent-projects-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2
                  id="recent-projects-heading"
                  className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Recent Projects
                </h2>
                <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                  {filteredProjects.length} of {recentProjects.length}
                </span>
              </div>

              <label className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Filter recent projects"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Filter by name or path…"
                  className="w-60 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1 pl-8 pr-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)]"
                />
              </label>
            </div>

            {recentProjects.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)] px-6 py-12 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-muted)]">
                  <Film className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  No local animation projects saved yet
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                  Pick a stage format above to start drawing immediately, or open an existing{' '}
                  <span className="font-studio-mono">.mfproj</span> file. Saved scenes appear here
                  with live rendered frame previews.
                </p>
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-6 text-center text-xs text-[var(--text-secondary)]">
                No recent projects match &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {filteredProjects.map((entry) => {
                  const isSelected = inspectedProject?.path === entry.path;
                  return (
                    <article
                      key={entry.path}
                      className={`flex flex-col overflow-hidden rounded-md border transition-colors ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {/* Thumbnail stage preview */}
                      <button
                        type="button"
                        onClick={() => setSelectedPath(entry.path)}
                        onDoubleClick={() => {
                          if (entry.exists) {
                            onOpenRecentProject(entry);
                          }
                        }}
                        aria-label={`Select project ${entry.name}`}
                        className="relative flex h-32 w-full items-center justify-center overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-3 text-left"
                      >
                        {entry.thumbnailDataUrl ? (
                          <img
                            src={entry.thumbnailDataUrl}
                            alt={`Rendered preview of ${entry.name}`}
                            referrerPolicy="no-referrer"
                            className="max-h-full max-w-full rounded-xs border border-[var(--border-strong)] object-contain shadow-xs"
                          />
                        ) : (
                          <div className="flex h-20 w-32 flex-col items-center justify-center rounded-xs border border-[var(--border-strong)] bg-[var(--bg-panel)] font-studio-mono text-[11px] text-[var(--text-muted)]">
                            <span>
                              {entry.width} × {entry.height}
                            </span>
                            <span className="text-[10px]">{entry.fps} fps</span>
                          </div>
                        )}
                      </button>

                      <div className="flex flex-1 flex-col justify-between p-3 space-y-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="truncate text-xs font-semibold text-[var(--text-primary)]">
                              {entry.name}
                            </h3>
                            {!entry.exists && (
                              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--status-warn)]">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                <span>Missing file</span>
                              </span>
                            )}
                          </div>
                          <p
                            className="mt-0.5 truncate font-studio-mono text-[11px] text-[var(--text-muted)]"
                            title={entry.path}
                          >
                            {entry.path}
                          </p>
                          <p className="mt-1 font-studio-mono text-[11px] text-[var(--text-secondary)]">
                            {entry.width}×{entry.height} · {entry.fps} fps · {entry.layerCount}{' '}
                            {entry.layerCount === 1 ? 'layer' : 'layers'} · {formatBytes(entry.byteSize)}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onOpenRecentProject(entry)}
                            className="flex-1 rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => startRename(entry)}
                            disabled={!entry.exists}
                            aria-label={`Rename ${entry.name}`}
                            title="Rename project"
                            className="rounded border border-[var(--border-strong)] bg-[var(--bg-panel)] p-1.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-35"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveRecentProject(entry.path)}
                            aria-label={`Remove ${entry.name} from recents`}
                            title="Remove from recent list"
                            className="rounded border border-[var(--border-strong)] bg-[var(--bg-panel)] p-1.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--status-err)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Uncommitted Crash Recovery Snapshots */}
          {recoveries.length > 0 && (
            <>
              <div className="border-t border-[var(--border-subtle)]" />
              <section aria-labelledby="manager-recovery-heading" className="space-y-2.5">
                <h2
                  id="manager-recovery-heading"
                  className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Uncommitted Recovery Snapshots ({recoveries.length})
                </h2>
                <div className="space-y-2">
                  {recoveries.map((snap) => (
                    <div
                      key={snap.projectId}
                      className="flex items-center justify-between gap-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {snap.projectName}
                        </p>
                        <p className="font-studio-mono text-[11px] text-[var(--text-secondary)]">
                          Saved {formatDate(snap.savedAt)} · {formatBytes(snap.byteSize)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onRestoreRecovery(snap.projectId)}
                          className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDiscardRecovery(snap.projectId)}
                          aria-label={`Discard recovery snapshot for ${snap.projectName}`}
                          className="rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--status-err)] whitespace-nowrap"
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>

        {/* Right Project Info Inspector */}
        <aside
          aria-label="Project Info Inspector"
          className="hidden w-72 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 lg:flex"
        >
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <Info className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <span>Project Details</span>
          </h2>

          {inspectedProject ? (
            <div className="mt-4 space-y-4">
              {renamingPath === inspectedProject.path ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitRename(inspectedProject.path);
                  }}
                  className="space-y-2"
                >
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[var(--text-secondary)]">Rename Project</span>
                    <input
                      type="text"
                      value={renameDraft}
                      maxLength={160}
                      autoFocus
                      onChange={(event) => setRenameDraft(event.target.value)}
                      className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-input)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent)]"
                    />
                  </label>
                  {renameError && (
                    <p className="text-[11px] text-[var(--status-err)]">{renameError}</p>
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="submit"
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>Save Name</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingPath(null);
                        setRenameError(null);
                      }}
                      aria-label="Cancel rename"
                      className="rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              ) : (
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)] break-words">
                    {inspectedProject.name}
                  </p>
                  <p className="mt-1 font-studio-mono text-[11px] text-[var(--text-muted)] break-all">
                    {inspectedProject.path}
                  </p>
                </div>
              )}

              <dl className="space-y-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">File Status</dt>
                  <dd
                    className={
                      inspectedProject.exists
                        ? 'font-medium text-[var(--status-ok)]'
                        : 'font-medium text-[var(--status-warn)]'
                    }
                  >
                    {inspectedProject.exists ? 'Available' : 'Missing on disk'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Resolution</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {inspectedProject.width} × {inspectedProject.height} px
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Frame Rate</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {inspectedProject.fps} fps
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Timeline Length</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {inspectedProject.totalFrames} frames
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Layers</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {inspectedProject.layerCount}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">File Size</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {formatBytes(inspectedProject.byteSize)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-secondary)]">Modified</dt>
                  <dd className="font-studio-mono text-[var(--text-primary)]">
                    {formatDate(inspectedProject.updatedAt)}
                  </dd>
                </div>
              </dl>

              {!inspectedProject.exists && (
                <div className="rounded border border-[var(--status-warn)] bg-[var(--bg-chrome)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  This project file could not be found at its recorded location. It may have been
                  moved or deleted outside MotionForge Studio.
                </div>
              )}

              <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => onOpenRecentProject(inspectedProject)}
                  className="w-full rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
                >
                  Open Project
                </button>
                <button
                  type="button"
                  disabled={!inspectedProject.exists}
                  onClick={() => startRename(inspectedProject)}
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
                >
                  Rename Project
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveRecentProject(inspectedProject.path)}
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--status-err)]"
                >
                  Remove from Recents
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Select a recent project to inspect its resolution, frame rate, file size, and disk
                status.
              </p>
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-3 space-y-1.5 text-[11px]">
                <p className="font-semibold text-[var(--text-primary)]">Studio Essentials</p>
                <p className="text-[var(--text-secondary)]">
                  • Native <span className="font-studio-mono">.mfproj</span> offline storage
                </p>
                <p className="text-[var(--text-secondary)]">
                  • Non-destructive canvas rotation &amp; mirror view
                </p>
                <p className="text-[var(--text-secondary)]">
                  • Pulled-string stabilizer &amp; tapered ink engine
                </p>
                <p className="text-[var(--text-secondary)]">
                  • Key / Breakdown / In-Between dope sheet
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
