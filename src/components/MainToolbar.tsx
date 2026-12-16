import {
  FilePlus2,
  FlipHorizontal2,
  FolderOpen,
  Frame,
  Grid2x2,
  LayoutGrid,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Redo2,
  Ruler,
  Save,
  SaveAll,
  Settings,
  Undo2,
} from 'lucide-react';
import type { ThemePreference, WorkspaceLayoutPreferences } from '../types/preferences';
import { THEME_OPTIONS } from '../utils/theme';

interface MainToolbarProps {
  hasProject: boolean;
  showingProjectManager: boolean;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canvasFlippedX: boolean;
  showSafeZones: boolean;
  layout: WorkspaceLayoutPreferences;
  theme: ThemePreference;
  onToggleProjectManager: () => void;
  onNewProject: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onSaveProjectAs: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleFlipCanvasH: () => void;
  onToggleSafeZones: () => void;
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  onToggleTimelinePanel: () => void;
  onToggleStageGrid: () => void;
  onToggleStageRulers: () => void;
  onSelectTheme: (theme: ThemePreference) => void;
  onOpenPreferences: () => void;
}

export function MainToolbar({
  hasProject,
  showingProjectManager,
  isDirty,
  canUndo,
  canRedo,
  canvasFlippedX,
  showSafeZones,
  layout,
  theme,
  onToggleProjectManager,
  onNewProject,
  onOpenProject,
  onSaveProject,
  onSaveProjectAs,
  onUndo,
  onRedo,
  onToggleFlipCanvasH,
  onToggleSafeZones,
  onToggleLeftPanel,
  onToggleRightPanel,
  onToggleTimelinePanel,
  onToggleStageGrid,
  onToggleStageRulers,
  onSelectTheme,
  onOpenPreferences,
}: MainToolbarProps) {
  const iconBtn =
    'inline-flex h-6.5 items-center gap-1.5 rounded px-2 text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-35 disabled:cursor-not-allowed';

  return (
    <div
      role="toolbar"
      aria-label="Main Studio Toolbar"
      className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 select-none overflow-x-auto"
    >
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={onToggleProjectManager}
          aria-pressed={showingProjectManager}
          title="Project Library"
          className={`${iconBtn} ${
            showingProjectManager
              ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
              : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Library</span>
        </button>

        <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

        <button
          type="button"
          onClick={onNewProject}
          title="New Project (Ctrl+N)"
          className={`${iconBtn} text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]`}
        >
          <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New</span>
        </button>

        <button
          type="button"
          onClick={onOpenProject}
          title="Open .mfproj Project (Ctrl+O)"
          className={`${iconBtn} text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]`}
        >
          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Open</span>
        </button>

        <button
          type="button"
          onClick={onSaveProject}
          disabled={!hasProject}
          title="Save Project (Ctrl+S)"
          className={`${iconBtn} ${
            isDirty
              ? 'bg-[var(--accent-subtle)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)]'
              : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Save</span>
        </button>

        <button
          type="button"
          onClick={onSaveProjectAs}
          disabled={!hasProject}
          title="Save Project As (Ctrl+Shift+S)"
          className={`${iconBtn} text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]`}
        >
          <SaveAll className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Save As</span>
        </button>

        <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo document edit"
          title="Undo (Ctrl+Z)"
          className={`${iconBtn} text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]`}
        >
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo document edit"
          title="Redo (Ctrl+Shift+Z)"
          className={`${iconBtn} text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]`}
        >
          <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

        <button
          type="button"
          disabled={!hasProject}
          onClick={onToggleFlipCanvasH}
          aria-pressed={canvasFlippedX}
          aria-label="Mirror canvas horizontally"
          title="Mirror View Horizontal (Shift+H)"
          data-testid="toolbar-mirror-canvas-btn"
          className={`${iconBtn} ${
            canvasFlippedX
              ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Mirror</span>
        </button>

        <button
          type="button"
          disabled={!hasProject}
          onClick={onToggleSafeZones}
          aria-pressed={showSafeZones}
          aria-label="Toggle animation safe zones"
          title="Animation Broadcast Safe Zones (Shift+G)"
          data-testid="toolbar-safe-zones-btn"
          className={`${iconBtn} ${
            showSafeZones
              ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Frame className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Safe</span>
        </button>

        <button
          type="button"
          onClick={onToggleStageGrid}
          aria-pressed={layout.showStageGrid}
          aria-label="Toggle stage guide grid"
          title="Toggle Rule-of-Thirds Guide Grid"
          className={`${iconBtn} ${
            layout.showStageGrid
              ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Grid2x2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Grid</span>
        </button>

        <button
          type="button"
          onClick={onToggleStageRulers}
          aria-pressed={layout.showStageRulers}
          aria-label="Toggle stage rulers"
          title="Toggle Stage Rulers"
          className={`${iconBtn} ${
            layout.showStageRulers
              ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Rulers</span>
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-0.5">
          <button
            type="button"
            onClick={onToggleLeftPanel}
            aria-pressed={layout.leftPanelVisible}
            aria-label="Toggle left workspace panel"
            title="Toggle Layers Panel (Ctrl+1)"
            className={`flex h-5.5 w-6.5 items-center justify-center rounded transition-colors ${
              layout.leftPanelVisible
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleTimelinePanel}
            aria-pressed={layout.timelinePanelVisible}
            aria-label="Toggle timeline panel"
            title="Toggle Timeline Panel (Ctrl+3)"
            className={`flex h-5.5 w-6.5 items-center justify-center rounded transition-colors ${
              layout.timelinePanelVisible
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <PanelBottom className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleRightPanel}
            aria-pressed={layout.rightPanelVisible}
            aria-label="Toggle inspector panel"
            title="Toggle Inspector Panel (Ctrl+2)"
            className={`flex h-5.5 w-6.5 items-center justify-center rounded transition-colors ${
              layout.rightPanelVisible
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <label className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
          <span className="sr-only">Workspace theme</span>
          <select
            aria-label="Workspace theme"
            value={theme}
            onChange={(event) => onSelectTheme(event.target.value as ThemePreference)}
            className="studio-select h-6.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] pl-2 text-[11.5px] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            {THEME_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={onOpenPreferences}
          aria-label="Open Preferences"
          title="Preferences (Ctrl+,)"
          className={`${iconBtn} text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]`}
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
