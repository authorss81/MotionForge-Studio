import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clapperboard,
  Copy,
  Eye,
  EyeOff,
  History,
  Layers,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type { ProjectDocument, RecoveryEntry } from '../types/project';
import { getCelAtFrame } from '../utils/frameOps';
import { getActiveLayer, getActiveScene } from '../utils/layerOps';

interface LeftWorkspacePanelProps {
  width: number;
  project: ProjectDocument | null;
  recoveries: RecoveryEntry[];
  onSelectLayer: (layerId: string) => void;
  onAddLayer: () => void;
  onDuplicateLayer: (layerId: string) => void;
  onDeleteLayer: (layerId: string) => void;
  onRenameLayer: (layerId: string, nextName: string) => void;
  onReorderLayer: (layerId: string, direction: 'up' | 'down') => void;
  onToggleLayerVisibility: (layerId: string) => void;
  onToggleLayerLock: (layerId: string) => void;
  onSetLayerOpacity: (layerId: string, opacity: number) => void;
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
  onAddLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onRenameLayer,
  onReorderLayer,
  onToggleLayerVisibility,
  onToggleLayerLock,
  onSetLayerOpacity,
  onTriggerAutosaveNow,
  onRestoreRecovery,
  onDiscardRecovery,
}: LeftWorkspacePanelProps) {
  const [activeTab, setActiveTab] = useState<'layers' | 'recovery'>('layers');
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const activeScene = project ? getActiveScene(project) : null;
  const activeLayer = project ? getActiveLayer(project) : null;

  // Display highest Z-order layer at top of list (industry-standard layer stack order)
  const displayLayers = activeScene ? [...activeScene.layers].reverse() : [];
  const activeLayerZIndex =
    activeScene && activeLayer
      ? activeScene.layers.findIndex((item) => item.id === activeLayer.id)
      : -1;
  const canMoveUp =
    activeScene !== null && activeLayerZIndex >= 0 && activeLayerZIndex < activeScene.layers.length - 1;
  const canMoveDown = activeLayerZIndex > 0;
  const canDeleteLayer = activeScene !== null && activeScene.layers.length > 1 && activeLayer !== null;

  const beginRename = (layerId: string, currentName: string) => {
    setRenamingLayerId(layerId);
    setRenameDraft(currentName);
  };

  const commitRename = (layerId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed.length > 0) {
      onRenameLayer(layerId, trimmed);
    }
    setRenamingLayerId(null);
  };

  return (
    <aside
      aria-label="Workspace Panel"
      style={{ width: `${width}px` }}
      className="flex h-full shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-panel)] select-none"
    >
      <div
        role="tablist"
        aria-label="Left panel views"
        className="flex h-9 shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'layers'}
          onClick={() => setActiveTab('layers')}
          className={`flex-1 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'layers'
              ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Layers {activeScene ? `(${activeScene.layers.length})` : ''}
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

      {activeTab === 'layers' ? (
        project && activeScene ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* Layer action toolbar */}
            <div className="flex shrink-0 items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-1.5">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={onAddLayer}
                  aria-label="Add raster layer"
                  title="Add Raster Layer"
                  className="inline-flex h-6 items-center gap-1 rounded bg-[var(--accent)] px-2 text-[11px] font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>Layer</span>
                </button>
                <button
                  type="button"
                  disabled={!activeLayer}
                  onClick={() => activeLayer && onDuplicateLayer(activeLayer.id)}
                  aria-label="Duplicate active layer"
                  title="Duplicate Active Layer"
                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={!canMoveUp || !activeLayer}
                  onClick={() => activeLayer && onReorderLayer(activeLayer.id, 'up')}
                  aria-label="Move layer up"
                  title="Move Layer Up (Higher Z-Order)"
                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown || !activeLayer}
                  onClick={() => activeLayer && onReorderLayer(activeLayer.id, 'down')}
                  aria-label="Move layer down"
                  title="Move Layer Down (Lower Z-Order)"
                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={!canDeleteLayer || !activeLayer}
                  onClick={() => activeLayer && onDeleteLayer(activeLayer.id)}
                  aria-label="Delete active layer"
                  title={canDeleteLayer ? 'Delete Active Layer' : 'At least one layer is required'}
                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--status-err)] disabled:opacity-35"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Active Layer Opacity Control */}
            {activeLayer && (
              <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 py-2 space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="truncate font-medium text-[var(--text-secondary)]">
                    Opacity · {activeLayer.name}
                  </span>
                  <span className="font-studio-mono text-[var(--text-primary)]">
                    {Math.round(activeLayer.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Active layer opacity"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(activeLayer.opacity * 100)}
                  onChange={(event) =>
                    onSetLayerOpacity(activeLayer.id, Number(event.target.value) / 100)
                  }
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            )}

            {/* Layer Stack List (Top = Highest Z-order) */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                <span className="flex items-center gap-1">
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  <span>Top to Bottom</span>
                </span>
                <span className="font-studio-mono">Frame {project.timeline.currentFrame}</span>
              </div>

              <ul aria-label="Layer stack" className="space-y-1">
                {displayLayers.map((layer) => {
                  const isSelected = activeLayer?.id === layer.id;
                  const celAtCurrent = getCelAtFrame(layer, project.timeline.currentFrame);
                  const isRenaming = renamingLayerId === layer.id;

                  return (
                    <li
                      key={layer.id}
                      data-testid={`layer-row-${layer.name}`}
                      className={`rounded border transition-colors ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-chrome)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 px-1.5 py-1.5">
                        {/* Visibility toggle */}
                        <button
                          type="button"
                          onClick={() => onToggleLayerVisibility(layer.id)}
                          aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                          aria-pressed={layer.visible}
                          title={layer.visible ? 'Hide Layer' : 'Show Layer'}
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded transition-colors ${
                            layer.visible
                              ? 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                              : 'text-[var(--text-muted)] opacity-60 hover:bg-[var(--bg-elevated)]'
                          }`}
                        >
                          {layer.visible ? (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>

                        {/* Live miniature cel thumbnail */}
                        <button
                          type="button"
                          onClick={() => onSelectLayer(layer.id)}
                          aria-label={`Select layer ${layer.name}`}
                          className="relative flex h-6 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-[var(--border-strong)] bg-[#e4e4e4]"
                        >
                          {celAtCurrent?.imageDataUrl ? (
                            <img
                              src={celAtCurrent.imageDataUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <span className="text-[9px] font-studio-mono text-[#777777]">—</span>
                          )}
                        </button>

                        {/* Layer name or inline rename form */}
                        {isRenaming ? (
                          <form
                            onSubmit={(event) => {
                              event.preventDefault();
                              commitRename(layer.id);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1"
                          >
                            <input
                              type="text"
                              aria-label="Layer name"
                              value={renameDraft}
                              maxLength={120}
                              autoFocus
                              onChange={(event) => setRenameDraft(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Escape') {
                                  setRenamingLayerId(null);
                                }
                              }}
                              className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--bg-input)] px-1.5 py-0.5 text-xs text-[var(--text-primary)]"
                            />
                            <button
                              type="submit"
                              aria-label="Save layer name"
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--accent)] text-[var(--accent-text)]"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel layer rename"
                              onClick={() => setRenamingLayerId(null)}
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectLayer(layer.id)}
                            onDoubleClick={() => beginRename(layer.id, layer.name)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p
                              className={`truncate text-xs ${
                                isSelected
                                  ? 'font-semibold text-[var(--text-primary)]'
                                  : 'font-medium text-[var(--text-primary)]'
                              } ${!layer.visible ? 'opacity-55 line-through' : ''}`}
                            >
                              {layer.name}
                            </p>
                            <p className="font-studio-mono text-[10px] text-[var(--text-muted)]">
                              {Math.round(layer.opacity * 100)}% · {layer.cels.length}{' '}
                              {layer.cels.length === 1 ? 'cel' : 'cels'}
                            </p>
                          </button>
                        )}

                        {!isRenaming && (
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => beginRename(layer.id, layer.name)}
                              aria-label={`Rename ${layer.name}`}
                              title="Rename Layer"
                              className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleLayerLock(layer.id)}
                              aria-label={
                                layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`
                              }
                              aria-pressed={layer.locked}
                              title={layer.locked ? 'Unlock Layer' : 'Lock Layer'}
                              className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
                                layer.locked
                                  ? 'text-[var(--status-warn)] hover:bg-[var(--bg-elevated)]'
                                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {layer.locked ? (
                                <Lock className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Unlock className="h-3 w-3" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Active Scene summary footer */}
            <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate">
                  <Clapperboard className="h-3 w-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  <span className="truncate">{activeScene.name}</span>
                </span>
                <span className="font-studio-mono text-[var(--text-muted)] shrink-0">
                  {activeScene.durationFrames}f · .mfproj v1
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 p-4 text-xs text-[var(--text-secondary)]">
            <p className="font-medium text-[var(--text-primary)]">No active document</p>
            <p className="mt-1.5 leading-relaxed">
              Open or create a project from the Project Library to manage raster layers, visibility,
              opacity, and drawing order.
            </p>
          </div>
        )
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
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
    </aside>
  );
}
