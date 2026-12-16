import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { ThemePreference, WorkspaceLayoutPreferences } from '../types/preferences';
import { THEME_OPTIONS } from '../utils/theme';

interface MenuItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  dividerAfter?: boolean;
  onSelect: () => void;
}

interface MenuGroup {
  id: string;
  label: string;
  items: MenuItem[];
}

interface MenuBarProps {
  hasProject: boolean;
  projectSummary?: string | null;
  isDirty?: boolean;
  canDeleteLayer: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  isTransforming: boolean;
  isPlaying: boolean;
  loopPlayback: boolean;
  onionSkinEnabled: boolean;
  canvasFlippedX: boolean;
  showSafeZones: boolean;
  soloLayerActive: boolean;
  layout: WorkspaceLayoutPreferences;
  theme: ThemePreference;
  onOpenProjectLibrary: () => void;
  onNewProject: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onSaveProjectAs: () => void;
  onCloseProject: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSelectAll: () => void;
  onDeselect: () => void;
  onStartTransform: () => void;
  onDeleteSelectionPixels: () => void;
  onAddLayer: () => void;
  onDuplicateLayer: () => void;
  onDeleteLayer: () => void;
  onToggleSoloLayer: () => void;
  onTogglePlay: () => void;
  onStopPlayback: () => void;
  onToggleLoop: () => void;
  onToggleOnionSkin: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  onActualSize: () => void;
  onCenterCanvas: () => void;
  onToggleFlipCanvasH: () => void;
  onRotateCanvasCw: () => void;
  onResetCanvasOrientation: () => void;
  onToggleSafeZones: () => void;
  onOpenPreferences: () => void;
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  onToggleTimelinePanel: () => void;
  onToggleStageGrid: () => void;
  onToggleStageRulers: () => void;
  onResetLayout: () => void;
  onSelectTheme: (theme: ThemePreference) => void;
  onTriggerAutosaveNow: () => void;
  onOpenShortcuts: () => void;
  onOpenAbout: () => void;
}

export function MenuBar(props: MenuBarProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenuId) {
      return;
    }
    const handleOutside = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuId(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openMenuId]);

  const menus: MenuGroup[] = [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          id: 'library',
          label: 'Project Library…',
          onSelect: props.onOpenProjectLibrary,
          dividerAfter: true,
        },
        { id: 'new', label: 'New Project…', shortcut: 'Ctrl+N', onSelect: props.onNewProject },
        {
          id: 'open',
          label: 'Open Project…',
          shortcut: 'Ctrl+O',
          onSelect: props.onOpenProject,
          dividerAfter: true,
        },
        {
          id: 'save',
          label: 'Save Project',
          shortcut: 'Ctrl+S',
          disabled: !props.hasProject,
          onSelect: props.onSaveProject,
        },
        {
          id: 'saveAs',
          label: 'Save Project As…',
          shortcut: 'Ctrl+Shift+S',
          disabled: !props.hasProject,
          onSelect: props.onSaveProjectAs,
          dividerAfter: true,
        },
        {
          id: 'autosaveNow',
          label: 'Write Recovery Snapshot Now',
          disabled: !props.hasProject,
          onSelect: props.onTriggerAutosaveNow,
          dividerAfter: true,
        },
        {
          id: 'close',
          label: 'Close Project',
          disabled: !props.hasProject,
          onSelect: props.onCloseProject,
        },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        {
          id: 'undo',
          label: 'Undo Document Edit',
          shortcut: 'Ctrl+Z',
          disabled: !props.canUndo,
          onSelect: props.onUndo,
        },
        {
          id: 'redo',
          label: 'Redo Document Edit',
          shortcut: 'Ctrl+Shift+Z',
          disabled: !props.canRedo,
          onSelect: props.onRedo,
          dividerAfter: true,
        },
        {
          id: 'selectAll',
          label: 'Select All Canvas',
          shortcut: 'Ctrl+A',
          disabled: !props.hasProject,
          onSelect: props.onSelectAll,
        },
        {
          id: 'deselect',
          label: 'Deselect',
          shortcut: 'Ctrl+D',
          disabled: !props.hasProject || !props.hasSelection,
          onSelect: props.onDeselect,
        },
        {
          id: 'transform',
          label: 'Transform Selection',
          shortcut: 'Ctrl+T',
          disabled: !props.hasProject || !props.hasSelection || props.isTransforming,
          onSelect: props.onStartTransform,
        },
        {
          id: 'deleteSel',
          label: 'Delete Selected Pixels',
          shortcut: 'Del',
          disabled: !props.hasProject || !props.hasSelection,
          onSelect: props.onDeleteSelectionPixels,
          dividerAfter: true,
        },
        {
          id: 'prefs',
          label: 'Preferences…',
          shortcut: 'Ctrl+,',
          onSelect: props.onOpenPreferences,
        },
      ],
    },
    {
      id: 'layer',
      label: 'Layer',
      items: [
        {
          id: 'addLayer',
          label: 'New Raster Layer',
          disabled: !props.hasProject,
          onSelect: props.onAddLayer,
        },
        {
          id: 'dupLayer',
          label: 'Duplicate Active Layer',
          disabled: !props.hasProject,
          onSelect: props.onDuplicateLayer,
        },
        {
          id: 'soloLayer',
          label: 'Solo Active Layer',
          shortcut: 'S',
          disabled: !props.hasProject,
          checked: props.soloLayerActive,
          onSelect: props.onToggleSoloLayer,
          dividerAfter: true,
        },
        {
          id: 'delLayer',
          label: 'Delete Active Layer',
          disabled: !props.hasProject || !props.canDeleteLayer,
          onSelect: props.onDeleteLayer,
        },
      ],
    },
    {
      id: 'playback',
      label: 'Playback',
      items: [
        {
          id: 'playPause',
          label: props.isPlaying ? 'Pause Playback' : 'Play Animation',
          shortcut: 'Space',
          disabled: !props.hasProject,
          onSelect: props.onTogglePlay,
        },
        {
          id: 'stopPlay',
          label: 'Stop and Return to Start',
          disabled: !props.hasProject,
          onSelect: props.onStopPlayback,
          dividerAfter: true,
        },
        {
          id: 'loopPlay',
          label: 'Loop Playback',
          disabled: !props.hasProject,
          checked: props.loopPlayback,
          onSelect: props.onToggleLoop,
        },
        {
          id: 'onionSkin',
          label: 'Onion Skinning',
          shortcut: 'O',
          disabled: !props.hasProject,
          checked: props.onionSkinEnabled,
          onSelect: props.onToggleOnionSkin,
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          id: 'zoomIn',
          label: 'Zoom In',
          shortcut: 'Ctrl+=',
          disabled: !props.hasProject,
          onSelect: props.onZoomIn,
        },
        {
          id: 'zoomOut',
          label: 'Zoom Out',
          shortcut: 'Ctrl+-',
          disabled: !props.hasProject,
          onSelect: props.onZoomOut,
        },
        {
          id: 'fitView',
          label: 'Fit Canvas to View',
          shortcut: 'Ctrl+0',
          disabled: !props.hasProject,
          onSelect: props.onFitView,
        },
        {
          id: 'actualSize',
          label: 'Actual Size (100%)',
          shortcut: 'Shift+1',
          disabled: !props.hasProject,
          onSelect: props.onActualSize,
        },
        {
          id: 'centerCanvas',
          label: 'Center Canvas',
          disabled: !props.hasProject,
          onSelect: props.onCenterCanvas,
          dividerAfter: true,
        },
        {
          id: 'flipH',
          label: 'Mirror Canvas Horizontal',
          shortcut: 'Shift+H',
          disabled: !props.hasProject,
          checked: props.canvasFlippedX,
          onSelect: props.onToggleFlipCanvasH,
        },
        {
          id: 'rotateCw',
          label: 'Rotate Canvas +15°',
          shortcut: 'R',
          disabled: !props.hasProject,
          onSelect: props.onRotateCanvasCw,
        },
        {
          id: 'resetOrient',
          label: 'Reset Rotation & Flip',
          shortcut: 'Alt+R',
          disabled: !props.hasProject,
          onSelect: props.onResetCanvasOrientation,
          dividerAfter: true,
        },
        {
          id: 'left',
          label: 'Layers & Recovery Panel',
          shortcut: 'Ctrl+1',
          checked: props.layout.leftPanelVisible,
          onSelect: props.onToggleLeftPanel,
        },
        {
          id: 'right',
          label: 'Inspector Panel',
          shortcut: 'Ctrl+2',
          checked: props.layout.rightPanelVisible,
          onSelect: props.onToggleRightPanel,
        },
        {
          id: 'timeline',
          label: 'Timeline Panel',
          shortcut: 'Ctrl+3',
          checked: props.layout.timelinePanelVisible,
          onSelect: props.onToggleTimelinePanel,
          dividerAfter: true,
        },
        {
          id: 'safeZones',
          label: 'Animation Safe Zones',
          shortcut: 'Shift+G',
          checked: props.showSafeZones,
          onSelect: props.onToggleSafeZones,
        },
        {
          id: 'grid',
          label: 'Stage Guide Grid',
          checked: props.layout.showStageGrid,
          onSelect: props.onToggleStageGrid,
        },
        {
          id: 'rulers',
          label: 'Stage Rulers',
          checked: props.layout.showStageRulers,
          onSelect: props.onToggleStageRulers,
          dividerAfter: true,
        },
        ...THEME_OPTIONS.map((opt, idx) => ({
          id: `theme-${opt.id}`,
          label: `Theme: ${opt.label}`,
          checked: props.theme === opt.id,
          dividerAfter: idx === THEME_OPTIONS.length - 1,
          onSelect: () => props.onSelectTheme(opt.id),
        })),
        {
          id: 'resetLayout',
          label: 'Reset Workspace Layout',
          onSelect: props.onResetLayout,
        },
      ],
    },
    {
      id: 'help',
      label: 'Help',
      items: [
        {
          id: 'shortcuts',
          label: 'Keyboard Shortcuts',
          shortcut: 'F1',
          onSelect: props.onOpenShortcuts,
          dividerAfter: true,
        },
        {
          id: 'about',
          label: 'About MotionForge Studio',
          onSelect: props.onOpenAbout,
        },
      ],
    },
  ];

  return (
    <header
      ref={barRef}
      className="flex h-8 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 select-none"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex shrink-0 items-center gap-2">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="2"
              y="2"
              width="20"
              height="20"
              rx="4"
              fill="var(--bg-elevated)"
              stroke="var(--border-strong)"
              strokeWidth="1.5"
            />
            <rect
              x="5.5"
              y="5.5"
              width="13"
              height="9.5"
              rx="1.5"
              stroke="var(--accent)"
              strokeWidth="2"
            />
            <path d="M12 17L14.5 19.5L12 22L9.5 19.5L12 17Z" fill="var(--playhead)" />
          </svg>
          <span className="shrink-0 whitespace-nowrap text-[12px] font-semibold tracking-tight text-[var(--text-primary)]">
            MotionForge Studio
          </span>
        </div>

        <nav aria-label="Application Menu" className="flex items-center gap-0.5">
          {menus.map((menu) => {
            const isOpen = openMenuId === menu.id;
            return (
              <div key={menu.id} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={isOpen}
                  onClick={() => setOpenMenuId(isOpen ? null : menu.id)}
                  onMouseEnter={() => {
                    if (openMenuId !== null) {
                      setOpenMenuId(menu.id);
                    }
                  }}
                  className={`shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                    isOpen
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {menu.label}
                </button>

                {isOpen && (
                  <div
                    role="menu"
                    aria-label={`${menu.label} menu`}
                    className="absolute top-full left-0 z-40 mt-1 min-w-[248px] rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] py-1 shadow-2xl"
                  >
                    {menu.items.map((item) => (
                      <div key={item.id}>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={item.disabled}
                          onClick={() => {
                            setOpenMenuId(null);
                            item.onSelect();
                          }}
                          className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[var(--text-primary)]"
                        >
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <span className="inline-flex h-3.5 w-3.5 items-center justify-center">
                              {item.checked ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                            </span>
                            <span>{item.label}</span>
                          </span>
                          {item.shortcut && (
                            <span className="font-studio-mono text-[10.5px] opacity-70 whitespace-nowrap">
                              {item.shortcut}
                            </span>
                          )}
                        </button>
                        {item.dividerAfter && (
                          <div className="my-1 border-t border-[var(--border-subtle)]" />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Quiet studio document identity bar (zero duplicate New Project button) */}
      <div className="flex min-w-0 items-center gap-2">
        {props.projectSummary ? (
          <span className="flex items-center gap-1.5 truncate font-studio-mono text-[11px] text-[var(--text-secondary)]">
            {props.isDirty && (
              <span
                aria-label="Unsaved changes"
                className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--playhead)]"
              />
            )}
            <span className="truncate">{props.projectSummary}</span>
          </span>
        ) : (
          <span className="font-studio-mono text-[10.5px] text-[var(--text-muted)]">
            2D Animation Suite
          </span>
        )}
      </div>
    </header>
  );
}
