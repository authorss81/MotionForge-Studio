import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { CanvasStage } from './components/CanvasStage';
import { LeftWorkspacePanel } from './components/LeftWorkspacePanel';
import { MainToolbar } from './components/MainToolbar';
import { MenuBar } from './components/MenuBar';
import { ProjectManagerView } from './components/ProjectManagerView';
import { RightInspectorPanel } from './components/RightInspectorPanel';
import { StatusBar } from './components/StatusBar';
import { TimelineFrameworkPanel } from './components/TimelineFrameworkPanel';
import { ToolRail } from './components/ToolRail';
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
  listRecentProjects,
  listRecoveries,
  loadPreferences,
  openProjectByPath,
  openProjectFromText,
  openProjectWithDialog,
  recordRecentProject,
  removeRecentProject,
  renameRecentProject,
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
  type RecentProjectEntry,
  type RecoveryEntry,
} from './types/project';
import { renderProjectThumbnail } from './utils/compositor';
import {
  DEFAULT_TOOL_SETTINGS,
  clampBrushSize,
  type StudioToolId,
  type ToolSettings,
} from './utils/drawingEngine';
import {
  clearCelImage,
  createBlankCelAtFrame,
  deleteCelAtFrame,
  duplicateCelAtFrame,
  setCelDuration,
  updateCelImage,
} from './utils/frameOps';
import {
  addRasterLayer,
  deleteLayer,
  duplicateLayer,
  getActiveLayer,
  getActiveScene,
  renameLayer,
  reorderLayer,
  setLayerOpacity,
  toggleLayerLock,
  toggleLayerVisibility,
} from './utils/layerOps';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './utils/projectHistory';
import { MAX_PROJECT_FILE_BYTES } from './utils/projectValidation';
import { isEditableElement, matchShortcut } from './utils/shortcuts';
import { applyThemeToDocument, resolveTheme } from './utils/theme';
import {
  centerViewport,
  computeActualSizeViewport,
  stepZoom,
  type ViewportState,
} from './utils/viewport';

type PendingGuardAction =
  | 'new'
  | 'open'
  | 'close'
  | { type: 'restore'; projectId: string }
  | { type: 'openRecent'; entry: RecentProjectEntry }
  | { type: 'preset'; input: CreateProjectInput };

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
  const [recentProjects, setRecentProjects] = useState<RecentProjectEntry[]>([]);
  const [showProjectManager, setShowProjectManager] = useState(true);
  const [recoveryBannerDismissed, setRecoveryBannerDismissed] = useState(false);

  // Phase 5 & 6 workspace state
  const [viewport, setViewport] = useState<ViewportState>(() => computeActualSizeViewport());
  const [fitTrigger, setFitTrigger] = useState(0);
  const [toolSettings, setToolSettings] = useState<ToolSettings>(DEFAULT_TOOL_SETTINGS);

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
  const projectRef = useRef<ProjectDocument | null>(null);
  const projectPathRef = useRef<string | null>(null);

  useEffect(() => {
    projectRef.current = project;
    projectPathRef.current = projectPath;
  }, [project, projectPath]);

  const resolvedTheme = resolveTheme(preferences.theme, systemPrefersDark);
  const showingLibrary = !project || showProjectManager;
  const activeScene = project ? getActiveScene(project) : null;
  const activeLayer = project ? getActiveLayer(project) : null;
  const canDeleteActiveLayer = Boolean(activeScene && activeScene.layers.length > 1 && activeLayer);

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

  // Load app info, preferences, recent projects, and recovery snapshots at startup
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [info, prefs, foundRecoveries, foundRecents] = await Promise.all([
          getAppInfo(),
          loadPreferences(),
          listRecoveries(),
          listRecentProjects(),
        ]);
        if (!active) {
          return;
        }
        setAppInfo(info);
        setPreferences(prefs);
        setRecoveries(foundRecoveries);
        setRecentProjects(foundRecents);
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

  const refreshRecents = useCallback(async () => {
    try {
      const list = await listRecentProjects();
      setRecentProjects(list);
    } catch (err) {
      console.error('Unable to list recent projects:', err);
    }
  }, []);

  const syncRecentEntryForDocument = useCallback(
    async (doc: ProjectDocument, path: string, byteSize: number) => {
      try {
        const thumbnailDataUrl = await renderProjectThumbnail(doc);
        const scene = getActiveScene(doc);
        const updated = await recordRecentProject({
          id: doc.id,
          name: doc.metadata.name,
          path,
          width: doc.settings.width,
          height: doc.settings.height,
          fps: doc.settings.fps,
          totalFrames: doc.settings.totalFrames,
          layerCount: scene.layers.length,
          byteSize,
          updatedAt: doc.metadata.updatedAt,
          thumbnailDataUrl,
        });
        setRecentProjects(updated);
      } catch (err) {
        console.error('Unable to update recent project index:', err);
      }
    },
    [],
  );

  const updateProject = useCallback((updater: (current: ProjectDocument) => ProjectDocument) => {
    setHistory((prev) => {
      if (!prev) {
        return prev;
      }
      const next = updater(prev.present);
      if (next === prev.present) {
        return prev;
      }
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
            zoomPxPerFrame: Math.max(16, Math.min(44, pxPerFrame)),
          },
        },
      };
    });
  }, []);

  // Phase 7: Raster Layer operations (all undoable)
  const handleAddLayer = useCallback(() => {
    updateProject((current) => addRasterLayer(current));
  }, [updateProject]);

  const handleDuplicateLayer = useCallback(
    (layerId?: string) => {
      updateProject((current) => {
        const targetId = layerId ?? getActiveLayer(current)?.id;
        return targetId ? duplicateLayer(current, targetId) : current;
      });
    },
    [updateProject],
  );

  const handleDeleteLayer = useCallback(
    (layerId?: string) => {
      updateProject((current) => {
        const scene = getActiveScene(current);
        if (scene.layers.length <= 1) {
          return current;
        }
        const targetId = layerId ?? getActiveLayer(current)?.id;
        return targetId ? deleteLayer(current, targetId) : current;
      });
    },
    [updateProject],
  );

  const handleRenameLayer = useCallback(
    (layerId: string, nextName: string) => {
      updateProject((current) => renameLayer(current, layerId, nextName));
    },
    [updateProject],
  );

  const handleReorderLayer = useCallback(
    (layerId: string, direction: 'up' | 'down') => {
      updateProject((current) => reorderLayer(current, layerId, direction));
    },
    [updateProject],
  );

  const handleToggleLayerVisibility = useCallback(
    (layerId: string) => {
      updateProject((current) => toggleLayerVisibility(current, layerId));
    },
    [updateProject],
  );

  const handleToggleLayerLock = useCallback(
    (layerId: string) => {
      updateProject((current) => toggleLayerLock(current, layerId));
    },
    [updateProject],
  );

  const handleSetLayerOpacity = useCallback(
    (layerId: string, opacity: number) => {
      updateProject((current) => setLayerOpacity(current, layerId, opacity));
    },
    [updateProject],
  );

  // Phase 6 & 8: Stroke & Cel operations (all undoable)
  const handleCommitCelStroke = useCallback(
    (layerId: string, frame: number, pngDataUrl: string) => {
      updateProject((current) => updateCelImage(current, layerId, frame, pngDataUrl));
    },
    [updateProject],
  );

  const handleCreateBlankCel = useCallback(() => {
    if (!project || !activeLayer) {
      return;
    }
    if (activeLayer.locked) {
      showNotice(`Layer "${activeLayer.name}" is locked.`);
      return;
    }
    updateProject((current) =>
      createBlankCelAtFrame(current, activeLayer.id, current.timeline.currentFrame),
    );
    showNotice(`Created blank cel at frame ${project.timeline.currentFrame}.`);
  }, [project, activeLayer, updateProject, showNotice]);

  const handleDuplicateCel = useCallback(() => {
    if (!project || !activeLayer) {
      return;
    }
    if (activeLayer.locked) {
      showNotice(`Layer "${activeLayer.name}" is locked.`);
      return;
    }
    updateProject((current) =>
      duplicateCelAtFrame(current, activeLayer.id, current.timeline.currentFrame),
    );
    showNotice('Duplicated cel to next frame.');
  }, [project, activeLayer, updateProject, showNotice]);

  const handleDeleteCel = useCallback(() => {
    if (!project || !activeLayer) {
      return;
    }
    if (activeLayer.locked) {
      showNotice(`Layer "${activeLayer.name}" is locked.`);
      return;
    }
    updateProject((current) =>
      deleteCelAtFrame(current, activeLayer.id, current.timeline.currentFrame),
    );
    showNotice(`Removed cel at frame ${project.timeline.currentFrame}.`);
  }, [project, activeLayer, updateProject, showNotice]);

  const handleChangeCelHold = useCallback(
    (delta: number) => {
      if (!project || !activeLayer) {
        return;
      }
      if (activeLayer.locked) {
        showNotice(`Layer "${activeLayer.name}" is locked.`);
        return;
      }
      updateProject((current) =>
        setCelDuration(current, activeLayer.id, current.timeline.currentFrame, { delta }),
      );
    },
    [project, activeLayer, updateProject, showNotice],
  );

  const handleClearCelArtwork = useCallback(() => {
    if (!project || !activeLayer) {
      return;
    }
    if (activeLayer.locked) {
      showNotice(`Layer "${activeLayer.name}" is locked.`);
      return;
    }
    updateProject((current) =>
      clearCelImage(current, activeLayer.id, current.timeline.currentFrame),
    );
    showNotice(`Cleared artwork on "${activeLayer.name}", frame ${project.timeline.currentFrame}.`);
  }, [project, activeLayer, updateProject, showNotice]);

  // Phase 5 Viewport commands
  const handleZoomIn = useCallback(() => {
    setViewport((prev) => ({ ...prev, zoom: stepZoom(prev.zoom, 'in') }));
  }, []);

  const handleZoomOut = useCallback(() => {
    setViewport((prev) => ({ ...prev, zoom: stepZoom(prev.zoom, 'out') }));
  }, []);

  const handleFitView = useCallback(() => {
    setFitTrigger((n) => n + 1);
  }, []);

  const handleActualSize = useCallback(() => {
    setViewport(computeActualSizeViewport());
  }, []);

  const handleCenterCanvas = useCallback(() => {
    setViewport((prev) => centerViewport(prev));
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
        setShowProjectManager(false);
        if (result.path) {
          await syncRecentEntryForDocument(result.document, result.path, result.byteSize);
        }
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
  }, [showNotice, syncRecentEntryForDocument]);

  const executeOpenRecentProject = useCallback(
    async (entry: RecentProjectEntry) => {
      if (!entry.exists) {
        setErrorModal({
          title: 'Project File Missing',
          message: `The project file at "${entry.path}" could not be found. It may have been moved or deleted outside MotionForge Studio.`,
        });
        await refreshRecents();
        return;
      }
      try {
        const opened = await openProjectByPath(entry.path);
        setHistory(createHistory(opened.document));
        setProjectPath(opened.path);
        setIsDirty(false);
        setLastAutosaveAt(null);
        setShowProjectManager(false);
        if (opened.path) {
          await syncRecentEntryForDocument(opened.document, opened.path, opened.byteSize);
        }
        showNotice(`Opened "${opened.document.metadata.name}".`);
      } catch (err) {
        setErrorModal({
          title: 'Unable to Open Recent Project',
          message:
            err instanceof Error
              ? err.message
              : 'The recent project file could not be opened or validated.',
        });
        await refreshRecents();
      }
    },
    [refreshRecents, showNotice, syncRecentEntryForDocument],
  );

  // Hardened browser file picker: validates extension and byte size BEFORE reading file into RAM
  const handleBrowserFileSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) {
        return;
      }
      if (!file.name.toLowerCase().endsWith('.mfproj')) {
        setErrorModal({
          title: 'Unsupported File Type',
          message: 'Please select a MotionForge Studio project file with the .mfproj extension.',
        });
        return;
      }
      if (file.size > MAX_PROJECT_FILE_BYTES) {
        setErrorModal({
          title: 'Project File Too Large',
          message: `Selected file exceeds the ${Math.round(MAX_PROJECT_FILE_BYTES / (1024 * 1024))} MB safety limit.`,
        });
        return;
      }
      try {
        const text = await file.text();
        const opened = await openProjectFromText(text, file.name);
        setHistory(createHistory(opened.document));
        setProjectPath(opened.path);
        setIsDirty(false);
        setLastAutosaveAt(null);
        setShowProjectManager(false);
        if (opened.path) {
          await syncRecentEntryForDocument(opened.document, opened.path, file.size);
        }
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
    [showNotice, syncRecentEntryForDocument],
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
        setHistory((prev) =>
          prev ? { ...prev, present: saved.document } : createHistory(saved.document),
        );
        setProjectPath(saved.path);
        setIsDirty(false);
        await discardRecovery(saved.document.id);
        await refreshRecoveries();
        await syncRecentEntryForDocument(saved.document, saved.path, saved.byteSize);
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
    [project, projectPath, refreshRecoveries, showNotice, syncRecentEntryForDocument],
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

  // Automatic periodic autosave for dirty documents using refs so continuous drawing never resets the timer
  useEffect(() => {
    if (!preferences.autosaveEnabled || !isDirty) {
      return;
    }
    const intervalMs = Math.max(15, preferences.autosaveIntervalSeconds) * 1000;
    const timer = window.setInterval(() => {
      const currentDoc = projectRef.current;
      if (!currentDoc) {
        return;
      }
      void writeAutosave(currentDoc, projectPathRef.current)
        .then((entry) => {
          setLastAutosaveAt(entry.savedAt);
          return refreshRecoveries();
        })
        .catch((err) => {
          console.error('Periodic autosave error:', err);
        });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [preferences.autosaveEnabled, preferences.autosaveIntervalSeconds, isDirty, refreshRecoveries]);

  const executeRestoreRecovery = useCallback(
    async (projectId: string) => {
      try {
        const restored = await restoreRecovery(projectId);
        setHistory(createHistory(restored.document));
        setProjectPath(restored.path);
        setIsDirty(true);
        setShowProjectManager(false);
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

  const handleRenameRecentProject = useCallback(
    async (path: string, newName: string): Promise<boolean> => {
      try {
        const updatedList = await renameRecentProject(path, newName);
        setRecentProjects(updatedList);
        // Keep active open document title synchronized if it matches the renamed path
        if (projectPathRef.current === path) {
          setHistory((prev) =>
            prev
              ? {
                  ...prev,
                  present: {
                    ...prev.present,
                    metadata: { ...prev.present.metadata, name: newName.trim() },
                  },
                }
              : prev,
          );
        }
        showNotice(`Renamed project to "${newName.trim()}".`);
        return true;
      } catch (err) {
        setErrorModal({
          title: 'Rename Failed',
          message: err instanceof Error ? err.message : 'Unable to rename the project.',
        });
        return false;
      }
    },
    [showNotice],
  );

  const handleRemoveRecentProject = useCallback(
    async (path: string) => {
      try {
        const updatedList = await removeRecentProject(path);
        setRecentProjects(updatedList);
        showNotice('Removed project from recent list.');
      } catch (err) {
        setErrorModal({
          title: 'Unable to Remove Entry',
          message: err instanceof Error ? err.message : 'Could not update recent projects list.',
        });
      }
    },
    [showNotice],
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
        setShowProjectManager(false);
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
        setShowProjectManager(true);
      } else if (action.type === 'restore') {
        void executeRestoreRecovery(action.projectId);
      } else if (action.type === 'openRecent') {
        void executeOpenRecentProject(action.entry);
      } else {
        void handleCreateProject(action.input);
      }
    },
    [
      project,
      isDirty,
      executeOpenFlow,
      executeRestoreRecovery,
      executeOpenRecentProject,
      handleCreateProject,
    ],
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
        setShowProjectManager(true);
      } else if (action.type === 'restore') {
        void executeRestoreRecovery(action.projectId);
      } else if (action.type === 'openRecent') {
        void executeOpenRecentProject(action.entry);
      } else {
        void handleCreateProject(action.input);
      }
    },
    [executeOpenFlow, executeRestoreRecovery, executeOpenRecentProject, handleCreateProject],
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

  const handleSelectTool = useCallback((tool: StudioToolId) => {
    setToolSettings((prev) => ({ ...prev, tool }));
  }, []);

  // Global keyboard shortcut dispatcher
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const matched = matchShortcut(event);
      if (!matched) {
        return;
      }

      const editingText = isEditableElement(event.target);
      const anyModalOpen =
        newProjectOpen ||
        preferencesOpen ||
        shortcutsOpen ||
        aboutOpen ||
        errorModal !== null ||
        pendingGuard !== null;

      // Never hijack single-key shortcuts or text undo/redo while user is typing in an input
      const isModifierSafe =
        matched === 'file.new' ||
        matched === 'file.open' ||
        matched === 'file.save' ||
        matched === 'file.saveAs' ||
        matched === 'workspace.prefs' ||
        matched === 'workspace.left' ||
        matched === 'workspace.right' ||
        matched === 'workspace.timeline' ||
        matched === 'help.shortcuts';

      if (editingText && !isModifierSafe) {
        return;
      }
      if (anyModalOpen && matched !== 'help.shortcuts') {
        return;
      }

      const isCanvasShortcut =
        matched.startsWith('tool.') ||
        matched.startsWith('view.') ||
        matched.startsWith('timeline.');
      if (isCanvasShortcut && (!project || showProjectManager)) {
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
        case 'tool.brush':
          handleSelectTool('brush');
          break;
        case 'tool.pencil':
          handleSelectTool('pencil');
          break;
        case 'tool.eraser':
          handleSelectTool('eraser');
          break;
        case 'tool.hand':
          handleSelectTool('hand');
          break;
        case 'tool.sizeDown':
          setToolSettings((prev) => ({ ...prev, size: clampBrushSize(prev.size - 2) }));
          break;
        case 'tool.sizeUp':
          setToolSettings((prev) => ({ ...prev, size: clampBrushSize(prev.size + 2) }));
          break;
        case 'view.zoomIn':
        case 'view.zoomInPlus':
          handleZoomIn();
          break;
        case 'view.zoomOut':
          handleZoomOut();
          break;
        case 'view.fit':
          handleFitView();
          break;
        case 'view.actual':
          handleActualSize();
          break;
        case 'timeline.prevFrame':
          if (project) {
            handleSelectFrame(project.timeline.currentFrame - 1);
          }
          break;
        case 'timeline.nextFrame':
          if (project) {
            handleSelectFrame(project.timeline.currentFrame + 1);
          }
          break;
        case 'timeline.blankCel':
          handleCreateBlankCel();
          break;
        case 'timeline.holdPlus':
          handleChangeCelHold(1);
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
  }, [
    project,
    showProjectManager,
    newProjectOpen,
    preferencesOpen,
    shortcutsOpen,
    aboutOpen,
    errorModal,
    pendingGuard,
    runGuardedAction,
    handleSave,
    handleUndo,
    handleRedo,
    handleSelectTool,
    handleZoomIn,
    handleZoomOut,
    handleFitView,
    handleActualSize,
    handleSelectFrame,
    handleCreateBlankCel,
    handleChangeCelHold,
    updateLayout,
  ]);

  const latestRecovery = recoveries[0] ?? null;
  const showRecoveryBanner =
    !recoveryBannerDismissed &&
    !showingLibrary &&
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
        canDeleteLayer={canDeleteActiveLayer}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        layout={preferences.layout}
        theme={preferences.theme}
        onOpenProjectLibrary={() => setShowProjectManager(true)}
        onNewProject={() => runGuardedAction('new')}
        onOpenProject={() => runGuardedAction('open')}
        onSaveProject={() => void handleSave(false)}
        onSaveProjectAs={() => void handleSave(true)}
        onCloseProject={() => runGuardedAction('close')}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onAddLayer={handleAddLayer}
        onDuplicateLayer={() => handleDuplicateLayer()}
        onDeleteLayer={() => handleDeleteLayer()}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitView={handleFitView}
        onActualSize={handleActualSize}
        onCenterCanvas={handleCenterCanvas}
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
        showingProjectManager={showingLibrary}
        isDirty={isDirty}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        layout={preferences.layout}
        theme={preferences.theme}
        onToggleProjectManager={() => {
          if (project) {
            setShowProjectManager((prev) => !prev);
          } else {
            setShowProjectManager(true);
          }
        }}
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
      {showingLibrary ? (
        <ProjectManagerView
          hasActiveProject={project !== null}
          recentProjects={recentProjects}
          recoveries={recoveries}
          onReturnToDocument={() => setShowProjectManager(false)}
          onOpenNewProjectDialog={() => runGuardedAction('new')}
          onQuickCreatePreset={(input) => runGuardedAction({ type: 'preset', input })}
          onOpenProjectDialog={() => runGuardedAction('open')}
          onOpenRecentProject={(entry) => runGuardedAction({ type: 'openRecent', entry })}
          onRenameRecentProject={handleRenameRecentProject}
          onRemoveRecentProject={(path) => void handleRemoveRecentProject(path)}
          onRestoreRecovery={(projectId) => runGuardedAction({ type: 'restore', projectId })}
          onDiscardRecovery={(projectId) => void handleDiscardRecovery(projectId)}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {preferences.layout.leftPanelVisible && (
              <>
                <LeftWorkspacePanel
                  width={preferences.layout.leftPanelWidth}
                  project={project}
                  recoveries={recoveries}
                  onSelectLayer={handleSelectLayer}
                  onAddLayer={handleAddLayer}
                  onDuplicateLayer={handleDuplicateLayer}
                  onDeleteLayer={handleDeleteLayer}
                  onRenameLayer={handleRenameLayer}
                  onReorderLayer={handleReorderLayer}
                  onToggleLayerVisibility={handleToggleLayerVisibility}
                  onToggleLayerLock={handleToggleLayerLock}
                  onSetLayerOpacity={handleSetLayerOpacity}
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
                      leftPanelWidth: Math.max(200, Math.min(420, l.leftPanelWidth + delta)),
                    }))
                  }
                />
              </>
            )}

            <ToolRail
              toolSettings={toolSettings}
              disabled={!project}
              onSelectTool={handleSelectTool}
              onClearActiveCel={handleClearCelArtwork}
            />

            {project && (
              <CanvasStage
                project={project}
                showGrid={preferences.layout.showStageGrid}
                showRulers={preferences.layout.showStageRulers}
                toolSettings={toolSettings}
                viewport={viewport}
                fitTrigger={fitTrigger}
                onChangeViewport={setViewport}
                onCommitCelStroke={handleCommitCelStroke}
                onBlockedDraw={showNotice}
              />
            )}

            {preferences.layout.rightPanelVisible && (
              <>
                <ResizeHandle
                  orientation="vertical"
                  label="Resize inspector panel"
                  onDelta={(delta) =>
                    updateLayout((l) => ({
                      ...l,
                      rightPanelWidth: Math.max(230, Math.min(460, l.rightPanelWidth - delta)),
                    }))
                  }
                />
                <RightInspectorPanel
                  width={preferences.layout.rightPanelWidth}
                  project={project}
                  toolSettings={toolSettings}
                  onChangeToolSettings={setToolSettings}
                  onClearActiveCel={handleClearCelArtwork}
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
                    timelinePanelHeight: Math.max(150, Math.min(420, l.timelinePanelHeight - delta)),
                  }))
                }
              />
              <TimelineFrameworkPanel
                height={preferences.layout.timelinePanelHeight}
                project={project}
                onSelectFrame={handleSelectFrame}
                onSelectLayer={handleSelectLayer}
                onChangeZoom={handleChangeTimelineZoom}
                onCreateBlankCel={handleCreateBlankCel}
                onDuplicateCel={handleDuplicateCel}
                onDeleteCel={handleDeleteCel}
                onChangeCelHold={handleChangeCelHold}
                onClearCelArtwork={handleClearCelArtwork}
              />
            </>
          )}
        </div>
      )}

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
          data-testid="studio-status-toast"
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
