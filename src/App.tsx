import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { CanvasStage } from './components/CanvasStage';
import { LeftWorkspacePanel } from './components/LeftWorkspacePanel';
import { MainToolbar } from './components/MainToolbar';
import { MenuBar } from './components/MenuBar';
import { RightInspectorPanel } from './components/RightInspectorPanel';
import { StatusBar } from './components/StatusBar';
import { TimelineFrameworkPanel } from './components/TimelineFrameworkPanel';
import { AboutDialog } from './components/modals/AboutDialog';
import { ErrorDialog } from './components/modals/ErrorDialog';
import { NewProjectDialog } from './components/modals/NewProjectDialog';
import { PreferencesDialog } from './components/modals/PreferencesDialog';
import { ShortcutsDialog } from './components/modals/ShortcutsDialog';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { ResizeHandle } from './components/ui/ResizeHandle';
import {
  createProject,
  discardRecovery,
  getAppInfo,
  isTauriRuntime,
  listRecoveries,
  loadPreferences,
  openProjectFromText,
  openProjectWithDialog,
  restoreRecovery,
  savePreferences,
  saveProject,
  writeAutosave,
} from './services/storageBridge';
import {
  DEFAULT_LAYOUT_PREFERENCES,
  DEFAULT_PREFERENCES,
  type AppPreferences,
  type ThemePreference,
} from './types/preferences';
import {
  APP_VERSION,
  CURRENT_SCHEMA_VERSION,
  type AppInfo,
  type CreateProjectInput,
  type ProjectDocument,
  type RecoveryEntry,
} from './types/project';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './utils/projectHistory';
import { isEditableElement, matchShortcut } from './utils/shortcuts';
import { applyThemeToDocument, resolveTheme } from './utils/theme';

type PendingGuardAction = 'new' | 'open' | 'close' | { type: 'restore'; projectId: string };

export default function App() {
  const [appInfo, setAppInfo] = useState<AppInfo>({
    name: 'MotionForge Studio',
    version: APP_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    platform: 'web',
    runtime: isTauriRuntime() ? 'tauri' : 'browser',
  });

  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true,
  );

  const [history, setHistory] = useState<HistoryState<ProjectDocument> | null>(null);
  const [projectPath, setProjectPath] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [lastAutosaveAt, setLastAutosaveAt] = useState<string | null>(null);
  const [recoveries, setRecoveries] = useState<RecoveryEntry[]>([]);
  const [recoveryBannerDismissed, setRecoveryBannerDismissed] = useState(false);

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [errorModal, setErrorModal] = useState<{ title: string; message: string } | null>(null);
  const [pendingGuard, setPendingGuard] = useState<PendingGuardAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const project = history ? history.present : null;
  const resolvedTheme = resolveTheme(preferences.theme, systemPrefersDark);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3200);
  }, []);

  // Apply resolved theme cleanly whenever preference or system preference changes
  useEffect(() => {
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  // Listen to OS prefers-color-scheme changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  // Load app info, preferences, and uncommitted recovery snapshots at startup
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [info, prefs, foundRecoveries] = await Promise.all([
          getAppInfo(),
          loadPreferences(),
          listRecoveries(),
        ]);
        if (!active) {
          return;
        }
        setAppInfo(info);
        setPreferences(prefs);
        setRecoveries(foundRecoveries);
      } catch (err) {
        if (!active) {
          return;
        }
        setErrorModal({
          title: 'Startup Initialization Warning',
          message: err instanceof Error ? err.message : 'Unable to load workspace configuration.',
        });
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Keep window title synchronized with active document state
  useEffect(() => {
    if (!project) {
      document.title = 'MotionForge Studio';
    } else {
      document.title = `${project.metadata.name}${isDirty ? ' *' : ''} — MotionForge Studio`;
    }
  }, [project, isDirty]);

  const persistPreferences = useCallback((next: AppPreferences) => {
    setPreferences(next);
    void savePreferences(next).catch((err) => {
      console.error('Failed to persist preferences:', err);
    });
  }, []);

  const refreshRecoveries = useCallback(async () => {
    try {
      const list = await listRecoveries();
      setRecoveries(list);
    } catch (err) {
      console.error('Unable to list recoveries:', err);
    }
  }, []);

  const updateProject = useCallback((updater: (current: ProjectDocument) => ProjectDocument) => {
    setHistory((prev) => {
      if (!prev) {
        return prev;
      }
      const next = updater(prev.present);
      return pushHistory(prev, next);
    });
    setIsDirty(true);
  }, []);

  const handleSelectFrame = useCallback((frame: number) => {
    setHistory((prev) => {
      if (!prev) {
        return prev;
      }
      const clamped = Math.max(1, Math.min(prev.present.settings.totalFrames, frame));
      return {
        ...prev,
        present: {
          ...prev.present,
          timeline: {
            ...prev.present.timeline,
            currentFrame: clamped,
          },
        },
      };
    });
  }, []);

  const handleSelectLayer = useCallback((layerId: string) => {
    setHistory((prev) => {
      if (!prev) {
        return prev;
      }
      return {
        ...prev,
        present: {
          ...prev.present,
          timeline: {
            ...prev.present.timeline,
            activeLayerId: layerId,
          },
        },
      };
    });
  }, []);

  const handleChangeTimelineZoom = useCallback((pxPerFrame: number) => {
    setHistory((prev) => {
      if (!prev) {
        return prev;
      }
      return {
        ...prev,
        present: {
          ...prev.present,
          timeline: {
            ...prev.present.timeline,
            zoomPxPerFrame: Math.max(14, Math.min(44, pxPerFrame)),
          },
        },
      };
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (!prev || prev.past.length === 0) {
        return prev;
      }
      setIsDirty(true);
      return undoHistory(prev);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      if (!prev || prev.future.length === 0) {
        return prev;
      }
      setIsDirty(true);
      return redoHistory(prev);
    });
  }, []);

  const executeOpenFlow = useCallback(async () => {
    if (isTauriRuntime()) {
      try {
        const result = await openProjectWithDialog();
        if (!result) {
          return;
        }
        setHistory(createHistory(result.document));
        setProjectPath(result.path);
        setIsDirty(false);
        setLastAutosaveAt(null);
        showNotice(`Opened "${result.document.metadata.name}".`);
      } catch (err) {
        setErrorModal({
          title: 'Unable to Open Project',
          message:
            err instanceof Error
              ? err.message
              : 'The selected file is not a valid MotionForge Studio project.',
        });
      }
    } else {
      fileInputRef.current?.click();
    }
  }, [showNotice]);

  const handleBrowserFileSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) {
        return;
      }
      try {
        const text = await file.text();
        const opened = await openProjectFromText(text, file.name);
        setHistory(createHistory(opened.document));
        setProjectPath(opened.path);
        setIsDirty(false);
        setLastAutosaveAt(null);
        showNotice(`Opened "${opened.document.metadata.name}".`);
      } catch (err) {
        setErrorModal({
          title: 'Invalid Project File',
          message:
            err instanceof Error
              ? err.message
              : 'The selected file could not be validated as a .mfproj document.',
        });
      }
    },
    [showNotice],
  );

  const handleSave = useCallback(
    async (forceSaveAs = false): Promise<boolean> => {
      if (!project) {
        return false;
      }
      try {
        const saved = await saveProject(project, projectPath, forceSaveAs, forceSaveAs);
        if (!saved) {
          return false;
        }
        setHistory((prev) => (prev ? { ...prev, present: saved.document } : createHistory(saved.document)));
        setProjectPath(saved.path);
        setIsDirty(false);
        await discardRecovery(saved.document.id);
        await refreshRecoveries();
        showNotice(
          forceSaveAs
            ? `Saved project copy as "${saved.path}".`
            : `Saved "${saved.document.metadata.name}".`,
        );
        return true;
      } catch (err) {
        setErrorModal({
          title: 'Save Failed',
          message: err instanceof Error ? err.message : 'Unable to save the project file.',
        });
        return false;
      }
    },
    [project, projectPath, refreshRecoveries, showNotice],
  );

  const handleTriggerAutosaveNow = useCallback(async () => {
    if (!project) {
      return;
    }
    try {
      const entry = await writeAutosave(project, projectPath);
      setLastAutosaveAt(entry.savedAt);
      await refreshRecoveries();
      showNotice(`Recovery snapshot saved for "${entry.projectName}".`);
    } catch (err) {
      setErrorModal({
        title: 'Autosave Snapshot Failed',
        message: err instanceof Error ? err.message : 'Unable to write recovery snapshot.',
      });
    }
  }, [project, projectPath, refreshRecoveries, showNotice]);

  // Automatic periodic autosave for dirty documents
  useEffect(() => {
    if (!preferences.autosaveEnabled || !project || !isDirty) {
      return;
    }
    const intervalMs = Math.max(15, preferences.autosaveIntervalSeconds) * 1000;
    const timer = window.setInterval(() => {
      void writeAutosave(project, projectPath)
        .then((entry) => {
          setLastAutosaveAt(entry.savedAt);
          return refreshRecoveries();
        })
        .catch((err) => {
          console.error('Periodic autosave error:', err);
        });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [preferences.autosaveEnabled, preferences.autosaveIntervalSeconds, project, projectPath, isDirty, refreshRecoveries]);

  const executeRestoreRecovery = useCallback(
    async (projectId: string) => {
      try {
        const restored = await restoreRecovery(projectId);
        setHistory(createHistory(restored.document));
        setProjectPath(restored.path);
        setIsDirty(true);
        setRecoveryBannerDismissed(true);
        showNotice(`Restored "${restored.document.metadata.name}" from autosave snapshot.`);
      } catch (err) {
        setErrorModal({
          title: 'Recovery Restore Failed',
          message: err instanceof Error ? err.message : 'Unable to restore the recovery snapshot.',
        });
      }
    },
    [showNotice],
  );

  const handleDiscardRecovery = useCallback(
    async (projectId: string) => {
      try {
        await discardRecovery(projectId);
        await refreshRecoveries();
        showNotice('Discarded recovery snapshot.');
      } catch (err) {
        setErrorModal({
          title: 'Unable to Discard Snapshot',
          message: err instanceof Error ? err.message : 'Could not delete recovery snapshot.',
        });
      }
    },
    [refreshRecoveries, showNotice],
  );

  const runGuardedAction = useCallback(
    (action: PendingGuardAction) => {
      if (project && isDirty) {
        setPendingGuard(action);
        return;
      }
      if (action === 'new') {
        setNewProjectOpen(true);
      } else if (action === 'open') {
        void executeOpenFlow();
      } else if (action === 'close') {
        setHistory(null);
        setProjectPath(null);
        setIsDirty(false);
        setLastAutosaveAt(null);
      } else {
        void executeRestoreRecovery(action.projectId);
      }
    },
    [project, isDirty, executeOpenFlow, executeRestoreRecovery],
  );

  const completePendingGuard = useCallback(
    (action: PendingGuardAction) => {
      setPendingGuard(null);
      if (action === 'new') {
        setNewProjectOpen(true);
      } else if (action === 'open') {
        void executeOpenFlow();
      } else if (action === 'close') {
        setHistory(null);
        setProjectPath(null);
        setIsDirty(false);
        setLastAutosaveAt(null);
      } else {
        void executeRestoreRecovery(action.projectId);
      }
    },
    [executeOpenFlow, executeRestoreRecovery],
  );

  const handleCreateProject = useCallback(
    async (input: CreateProjectInput) => {
      try {
        const doc = await createProject(input);
        setHistory(createHistory(doc));
        setProjectPath(null);
        setIsDirty(true);
        setLastAutosaveAt(null);
        setNewProjectOpen(false);
        showNotice(`Created project "${doc.metadata.name}".`);
      } catch (err) {
        setErrorModal({
          title: 'Project Creation Failed',
          message: err instanceof Error ? err.message : 'Unable to create project.',
        });
      }
    },
    [showNotice],
  );

  const updateLayout = useCallback(
    (updater: (layout: AppPreferences['layout']) => AppPreferences['layout']) => {
      persistPreferences({
        ...preferences,
        layout: updater(preferences.layout),
      });
    },
    [preferences, persistPreferences],
  );

  const handleResetLayout = useCallback(() => {
    persistPreferences({
      ...preferences,
      layout: { ...DEFAULT_LAYOUT_PREFERENCES },
    });
    showNotice('Workspace layout restored to defaults.');
  }, [preferences, persistPreferences, showNotice]);

  const handleSelectTheme = useCallback(
    (theme: ThemePreference) => {
      persistPreferences({ ...preferences, theme });
    },
    [preferences, persistPreferences],
  );

  // Global keyboard shortcut dispatcher
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const matched = matchShortcut(event);
      if (!matched) {
        return;
      }
      // Allow Undo/Redo/Save inside text fields only for Save/New/Open/Prefs; avoid hijacking input text Undo
      if (
        isEditableElement(event.target) &&
        (matched === 'edit.undo' || matched === 'edit.redo' || matched === 'edit.redoY')
      ) {
        return;
      }

      event.preventDefault();
      switch (matched) {
        case 'file.new':
          runGuardedAction('new');
          break;
        case 'file.open':
          runGuardedAction('open');
          break;
        case 'file.save':
          void handleSave(false);
          break;
        case 'file.saveAs':
          void handleSave(true);
          break;
        case 'edit.undo':
          handleUndo();
          break;
        case 'edit.redo':
        case 'edit.redoY':
          handleRedo();
          break;
        case 'workspace.prefs':
          setPreferencesOpen(true);
          break;
        case 'workspace.left':
          updateLayout((l) => ({ ...l, leftPanelVisible: !l.leftPanelVisible }));
          break;
        case 'workspace.right':
          updateLayout((l) => ({ ...l, rightPanelVisible: !l.rightPanelVisible }));
          break;
        case 'workspace.timeline':
          updateLayout((l) => ({ ...l, timelinePanelVisible: !l.timelinePanelVisible }));
          break;
        case 'help.shortcuts':
          setShortcutsOpen(true);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [runGuardedAction, handleSave, handleUndo, handleRedo, updateLayout]);

  const latestRecovery = recoveries[0] ?? null;
  const showRecoveryBanner =
    !recoveryBannerDismissed &&
    latestRecovery !== null &&
    (!project || project.id !== latestRecovery.projectId);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Hidden browser file picker for opening .mfproj documents in web preview */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".mfproj,application/json"
        onChange={handleBrowserFileSelected}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      <MenuBar
        hasProject={project !== null}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        layout={preferences.layout}
        theme={preferences.theme}
        onNewProject={() => runGuardedAction('new')}
        onOpenProject={() => runGuardedAction('open')}
        onSaveProject={() => void handleSave(false)}
        onSaveProjectAs={() => void handleSave(true)}
        onCloseProject={() => runGuardedAction('close')}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenPreferences={() => setPreferencesOpen(true)}
        onToggleLeftPanel={() =>
          updateLayout((l) => ({ ...l, leftPanelVisible: !l.leftPanelVisible }))
        }
        onToggleRightPanel={() =>
          updateLayout((l) => ({ ...l, rightPanelVisible: !l.rightPanelVisible }))
        }
        onToggleTimelinePanel={() =>
          updateLayout((l) => ({ ...l, timelinePanelVisible: !l.timelinePanelVisible }))
        }
        onToggleStageGrid={() =>
          updateLayout((l) => ({ ...l, showStageGrid: !l.showStageGrid }))
        }
        onToggleStageRulers={() =>
          updateLayout((l) => ({ ...l, showStageRulers: !l.showStageRulers }))
        }
        onResetLayout={handleResetLayout}
        onSelectTheme={handleSelectTheme}
        onTriggerAutosaveNow={() => void handleTriggerAutosaveNow()}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
      />

      <MainToolbar
        hasProject={project !== null}
        isDirty={isDirty}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        layout={preferences.layout}
        theme={preferences.theme}
        onNewProject={() => runGuardedAction('new')}
        onOpenProject={() => runGuardedAction('open')}
        onSaveProject={() => void handleSave(false)}
        onSaveProjectAs={() => void handleSave(true)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onToggleLeftPanel={() =>
          updateLayout((l) => ({ ...l, leftPanelVisible: !l.leftPanelVisible }))
        }
        onToggleRightPanel={() =>
          updateLayout((l) => ({ ...l, rightPanelVisible: !l.rightPanelVisible }))
        }
        onToggleTimelinePanel={() =>
          updateLayout((l) => ({ ...l, timelinePanelVisible: !l.timelinePanelVisible }))
        }
        onToggleStageGrid={() =>
          updateLayout((l) => ({ ...l, showStageGrid: !l.showStageGrid }))
        }
        onToggleStageRulers={() =>
          updateLayout((l) => ({ ...l, showStageRulers: !l.showStageRulers }))
        }
        onSelectTheme={handleSelectTheme}
        onOpenPreferences={() => setPreferencesOpen(true)}
      />

      {showRecoveryBanner && latestRecovery && (
        <div
          role="region"
          aria-label="Crash recovery notification"
          className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]" aria-hidden="true" />
            <span className="truncate text-[var(--text-primary)]">
              Uncommitted autosave found for <strong>{latestRecovery.projectName}</strong> (
              {new Date(latestRecovery.savedAt).toLocaleString()}).
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => runGuardedAction({ type: 'restore', projectId: latestRecovery.projectId })}
              className="rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
            >
              Restore Project
            </button>
            <button
              type="button"
              onClick={() => void handleDiscardRecovery(latestRecovery.projectId)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-chrome)] whitespace-nowrap"
            >
              Discard
            </button>
            <button
              type="button"
              aria-label="Dismiss recovery banner"
              onClick={() => setRecoveryBannerDismissed(true)}
              className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Primary desktop workspace body */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {preferences.layout.leftPanelVisible && (
            <>
              <LeftWorkspacePanel
                width={preferences.layout.leftPanelWidth}
                project={project}
                recoveries={recoveries}
                onSelectLayer={handleSelectLayer}
                onTriggerAutosaveNow={() => void handleTriggerAutosaveNow()}
                onRestoreRecovery={(projectId) =>
                  runGuardedAction({ type: 'restore', projectId })
                }
                onDiscardRecovery={(projectId) => void handleDiscardRecovery(projectId)}
              />
              <ResizeHandle
                orientation="vertical"
                label="Resize left workspace panel"
                onDelta={(delta) =>
                  updateLayout((l) => ({
                    ...l,
                    leftPanelWidth: Math.max(180, Math.min(420, l.leftPanelWidth + delta)),
                  }))
                }
              />
            </>
          )}

          <CanvasStage
            project={project}
            showGrid={preferences.layout.showStageGrid}
            showRulers={preferences.layout.showStageRulers}
            recoveries={recoveries}
            onNewProject={() => runGuardedAction('new')}
            onOpenProject={() => runGuardedAction('open')}
            onRestoreRecovery={(projectId) => runGuardedAction({ type: 'restore', projectId })}
          />

          {preferences.layout.rightPanelVisible && (
            <>
              <ResizeHandle
                orientation="vertical"
                label="Resize document inspector panel"
                onDelta={(delta) =>
                  updateLayout((l) => ({
                    ...l,
                    rightPanelWidth: Math.max(220, Math.min(460, l.rightPanelWidth - delta)),
                  }))
                }
              />
              <RightInspectorPanel
                width={preferences.layout.rightPanelWidth}
                project={project}
                onUpdateProject={updateProject}
              />
            </>
          )}
        </div>

        {preferences.layout.timelinePanelVisible && (
          <>
            <ResizeHandle
              orientation="horizontal"
              label="Resize timeline panel"
              onDelta={(delta) =>
                updateLayout((l) => ({
                  ...l,
                  timelinePanelHeight: Math.max(140, Math.min(420, l.timelinePanelHeight - delta)),
                }))
              }
            />
            <TimelineFrameworkPanel
              height={preferences.layout.timelinePanelHeight}
              project={project}
              onSelectFrame={handleSelectFrame}
              onSelectLayer={handleSelectLayer}
              onChangeZoom={handleChangeTimelineZoom}
            />
          </>
        )}
      </div>

      <StatusBar
        project={project}
        projectPath={projectPath}
        isDirty={isDirty}
        autosaveEnabled={preferences.autosaveEnabled}
        lastAutosaveAt={lastAutosaveAt}
        themePreference={preferences.theme}
        resolvedTheme={resolvedTheme}
        runtime={appInfo.runtime}
      />

      {/* Quiet transient status toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-10 right-4 z-40 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] shadow-lg"
        >
          {notice}
        </div>
      )}

      <NewProjectDialog
        open={newProjectOpen}
        defaults={preferences}
        onClose={() => setNewProjectOpen(false)}
        onCreate={(input) => void handleCreateProject(input)}
      />

      <PreferencesDialog
        open={preferencesOpen}
        preferences={preferences}
        onClose={() => setPreferencesOpen(false)}
        onChangePreferences={persistPreferences}
        onResetLayout={handleResetLayout}
      />

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <AboutDialog open={aboutOpen} appInfo={appInfo} onClose={() => setAboutOpen(false)} />

      <ErrorDialog
        open={errorModal !== null}
        title={errorModal?.title ?? 'Error'}
        message={errorModal?.message ?? ''}
        onClose={() => setErrorModal(null)}
      />

      <ConfirmDialog
        open={pendingGuard !== null}
        title="Unsaved Changes"
        message={
          project
            ? `"${project.metadata.name}" has unsaved changes. Save before continuing?`
            : 'Current document has unsaved changes. Save before continuing?'
        }
        confirmLabel="Save & Continue"
        secondaryLabel="Discard Changes"
        onConfirm={() => {
          const action = pendingGuard;
          if (!action) {
            return;
          }
          void handleSave(false).then((savedOk) => {
            if (savedOk) {
              completePendingGuard(action);
            }
          });
        }}
        onSecondary={() => {
          if (pendingGuard) {
            completePendingGuard(pendingGuard);
          }
        }}
        onCancel={() => setPendingGuard(null)}
      />
    </div>
  );
}
