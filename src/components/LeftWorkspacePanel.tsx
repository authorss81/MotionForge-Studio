import { useState } from 'react';
import { Clapperboard, FolderArchive, History, Layers, RotateCcw, Trash2 } from 'lucide-react';
import type { ProjectDocument, RecoveryEntry } from '../types/project';

interface LeftWorkspacePanelProps {
  width: number;
  project: ProjectDocument | null;
  recoveries: RecoveryEntry[];
  onSelectLayer: (layerId: string) => void;
  onTriggerAutosaveNow: () => void;
  onRestoreRecovery: (projectId: string) => void;
  onDiscardRecovery: (projectId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LeftWorkspacePanel({
  width,
  project,
  recoveries,
  onSelectLayer,
  onTriggerAutosaveNow,
  onRestoreRecovery,
  onDiscardRecovery,
}: LeftWorkspacePanelProps) {
  const [activeTab, setActiveTab] = useState<'structure' | 'recovery'>('structure');

  const activeScene = project
    ? project.scenes.find((scene) => scene.id === project.activeSceneId) ?? project.scenes[0]
    : null;

  const assetTotal = project
    ? project.assets.rasterAssets.length +
      project.assets.vectorAssets.length +
      project.assets.audioAssets.length
    : 0;

  return (
    <aside
      aria-label="Workspace Panel"
      style={{ width: `${width}px` }}
      className="flex h-full shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-panel)] select-none"
    >
      <div
        role="tablist"
        aria-label="Left panel views"
        className="flex h-9 shrink-0 items-center border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'structure'}
          onClick={() => setActiveTab('structure')}
          className={`flex-1 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'structure'
              ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Document
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'recovery'}
          onClick={() => setActiveTab('recovery')}
          className={`flex-1 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'recovery'
              ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Recovery {recoveries.length > 0 ? `(${recoveries.length})` : ''}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === 'structure' ? (
          project && activeScene ? (
            <div className="space-y-5">
              <section aria-labelledby="scenes-heading">
                <div className="mb-2 flex items-center justify-between">
                  <h3
                    id="scenes-heading"
                    className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <Clapperboard className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                    <span>Scenes</span>
                  </h3>
                  <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                    {project.scenes.length}
                  </span>
                </div>
                <ul className="space-y-1">
                  {project.scenes.map((scene) => {
                    const isActive = scene.id === activeScene.id;
                    return (
                      <li
                        key={scene.id}
                        className={`flex items-center justify-between rounded px-2.5 py-1.5 text-xs ${
                          isActive
                            ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="truncate">{scene.name}</span>
                        <span className="font-studio-mono text-[11px] text-[var(--text-secondary)]">
                          {scene.durationFrames}f
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <div className="border-t border-[var(--border-subtle)]" />

              <section aria-labelledby="layers-heading">
                <div className="mb-2 flex items-center justify-between">
                  <h3
                    id="layers-heading"
                    className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <Layers className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                    <span>Layers</span>
                  </h3>
                  <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                    {activeScene.layers.length}
                  </span>
                </div>
                <ul className="space-y-1">
                  {activeScene.layers.map((layer) => {
                    const isSelected = project.timeline.activeLayerId === layer.id;
                    return (
                      <li key={layer.id}>
                        <button
                          type="button"
                          onClick={() => onSelectLayer(layer.id)}
                          className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs transition-colors ${
                            isSelected
                              ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)] font-medium'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="truncate">{layer.name}</span>
                          <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                            {layer.kind} · {Math.round(layer.opacity * 100)}%
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <div className="border-t border-[var(--border-subtle)]" />

              <section aria-labelledby="assets-heading">
                <div className="mb-1.5 flex items-center justify-between">
                  <h3
                    id="assets-heading"
                    className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <FolderArchive className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                    <span>Asset Manifest</span>
                  </h3>
                  <span className="font-studio-mono text-[11px] text-[var(--text-muted)]">
                    {assetTotal}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Raster: {project.assets.rasterAssets.length} · Vector:{' '}
                  {project.assets.vectorAssets.length} · Audio: {project.assets.audioAssets.length}
                </p>
              </section>
            </div>
          ) : (
            <div className="py-6 text-xs text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">No active document</p>
              <p className="mt-1.5 leading-relaxed">
                Create a new project or open an existing <span className="font-studio-mono">.mfproj</span>{' '}
                file to inspect its scenes, layers, and asset manifest.
              </p>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <History className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Recovery Snapshots</span>
              </h3>
              {project && (
                <button
                  type="button"
                  onClick={onTriggerAutosaveNow}
                  className="rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] whitespace-nowrap"
                >
                  Save Snapshot
                </button>
              )}
            </div>

            {recoveries.length === 0 ? (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                No uncommitted autosave snapshots are currently stored. Snapshots are created
                automatically while you edit a project and cleared after you save.
              </p>
            ) : (
              <ul className="space-y-2">
                {recoveries.map((entry) => (
                  <li
                    key={entry.projectId}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2.5"
                  >
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {entry.projectName}
                    </p>
                    <p className="mt-0.5 font-studio-mono text-[11px] text-[var(--text-secondary)]">
                      {formatTimestamp(entry.savedAt)} · {formatBytes(entry.byteSize)}
                    </p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRestoreRecovery(entry.projectId)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDiscardRecovery(entry.projectId)}
                        aria-label={`Discard recovery for ${entry.projectName}`}
                        className="inline-flex items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--bg-panel)] p-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--status-err)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 py-2 text-[11px] text-[var(--text-muted)]">
        Offline local workspace · .mfproj v1
      </div>
    </aside>
  );
}
