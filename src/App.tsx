import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { CanvasStage, type CanvasStageHandle } from './components/CanvasStage';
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
  type BlendMode,
  type CelMarker,
  type CreateProjectInput,
  type ProjectDocument,
  type RecentProjectEntry,
  type RecoveryEntry,
  type VectorShape,
} from './types/project';
import {
  addColorToPalette,
  createCustomPalette,
  deleteCustomPalette,
  loadColorStudioState,
  normalizeHexColor,
  pushRecentColor,
  removeColorFromPalette,
  renameCustomPalette,
  saveColorStudioState,
  type ColorStudioState,
} from './utils/colorSystem';
import { renderProjectThumbnail } from './utils/compositor';
import {
  BUILT_IN_BRUSH_PRESETS,
  DEFAULT_TOOL_SETTINGS,
  applyBrushPresetToSettings,
  clampBrushSize,
  createBrushPresetFromSettings,
  loadCustomBrushPresets,
  saveCustomBrushPresets,
  type BrushPreset,
  type StudioToolId,
  type ToolSettings,
} from './utils/drawingEngine';
import {
  DEFAULT_FILL_SETTINGS,
  DEFAULT_SHAPE_SETTINGS,
  type FillSettings,
  type ShapeSettings,
} from './utils/fillAndShapeEngine';
import {
  clearCelImage,
  clearCelsInRange,
  createBlankCelAtFrame,
  deleteCelAtFrame,
  deleteCelsInRange,
  duplicateCelAtFrame,
  exposeLayerOnTwos,
  findNextDrawnFrame,
  findPrevDrawnFrame,
  getCelAtFrame,
  setCelDuration,
  setCelMarker,
  updateCelImage,
  type FrameRange,
} from './utils/frameOps';
import {
  deleteAllLayerKeyframesAtFrame,
  deleteLayerKeyframe,
  getKeyframeAtFrame,
  setAllKeyframesEasingAtFrame,
  setLayerKeyframe,
  type AnimatableProperty,
} from './utils/keyframeEngine';
import {
  addRasterLayer,
  addVectorLayer,
  deleteLayer,
  duplicateLayer,
  getActiveLayer,
  getActiveScene,
  renameLayer,
  reorderLayer,
  setLayerBlendMode,
  setLayerColorTag,
  setLayerOpacity,
  toggleLayerAlphaLock,
  toggleLayerLock,
  toggleLayerReference,
  toggleLayerVisibility,
} from './utils/layerOps';
import {
  DEFAULT_VECTOR_SETTINGS,
  MAX_SVG_IMPORT_BYTES,
  deleteVectorShapeFromCel,
  exportCelToSvg,
  importSanitizedSvg,
  reorderVectorShapeInCel,
  setVectorShapesGroup,
  updateCelVectorShapes,
  type VectorToolSettings,
} from './utils/vectorEngine';
import {
  DEFAULT_ONION_SKIN_SETTINGS,
  clampOnionSkinSettings,
  type OnionSkinSettings,
} from './utils/onionSkin';
import {
  DEFAULT_PLAYBACK_STATE,
  advancePlaybackClock,
  getEffectivePlaybackBounds,
  type PlaybackState,
} from './utils/playback';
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
import {
  createFullCanvasSelection,
  type SelectionState,
  type TransformState,
} from './utils/selectionOps';
import { isEditableElement, matchShortcut } from './utils/shortcuts';
import { applyThemeToDocument, resolveTheme } from './utils/theme';
import {
  centerViewport,
  computeActualSizeViewport,
  resetViewportOrientation,
  rotateViewport,
  stepZoom,
  toggleFlipViewportX,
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

  // Phase 5–13 workspace state
  const [viewport, setViewport] = useState<ViewportState>(() => computeActualSizeViewport());
  const [fitTrigger, setFitTrigger] = useState(0);
  const [toolSettings, setToolSettings] = useState<ToolSettings>(DEFAULT_TOOL_SETTINGS);
  const [customBrushPresets, setCustomBrushPresets] = useState<BrushPreset[]>(() =>
    loadCustomBrushPresets(),
  );
  const [colorStudio, setColorStudio] = useState<ColorStudioState>(() => loadColorStudioState());
  const [onionSkin, setOnionSkin] = useState<OnionSkinSettings>(DEFAULT_ONION_SKIN_SETTINGS);
  const [playback, setPlayback] = useState<PlaybackState>(DEFAULT_PLAYBACK_STATE);
  const [selectedRange, setSelectedRange] = useState<FrameRange | null>(null);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [transform, setTransform] = useState<TransformState | null>(null);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [soloLayerId, setSoloLayerId] = useState<string | null>(null);

  // Phases 14–18 workspace state
  const [fillSettings, setFillSettings] = useState<FillSettings>(DEFAULT_FILL_SETTINGS);
  const [shapeSettings, setShapeSettings] = useState<ShapeSettings>(DEFAULT_SHAPE_SETTINGS);
  const [vectorSettings, setVectorSettings] = useState<VectorToolSettings>(DEFAULT_VECTOR_SETTINGS);
  const [selectedVectorShapeId, setSelectedVectorShapeId] = useState<string | null>(null);

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [errorModal, setErrorModal] = useState<{ title: string; message: string } | null>(null);
  const [pendingGuard, setPendingGuard] = useState<PendingGuardAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const svgInputRef = useRef<HTMLInputElement>(null);
  const canvasStageRef = useRef<CanvasStageHandle>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const project = history ? history.present : null;
  const projectRef = useRef<ProjectDocument | null>(null);
  const projectPathRef = useRef<string | null>(null);
  const toolColorRef = useRef<string>(toolSettings.color);

  useEffect(() => {
    projectRef.current = project;
    projectPathRef.current = projectPath;
  }, [project, projectPath]);

  useEffect(() => {
    toolColorRef.current = toolSettings.color;
  }, [toolSettings.color]);

  // Reset transient selection/range/playback/solo whenever switching projects
  useEffect(() => {
    setSelection(null);
    setTransform(null);
    setSelectedRange(null);
    setSoloLayerId(null);
    setSelectedVectorShapeId(null);
    setPlayback((prev) => ({ ...prev, playing: false, rangeStart: null, rangeEnd: null }));
  }, [project?.id]);

  // Keep playback range synchronized with timeline frame range selection
  useEffect(() => {
    setPlayback((prev) => ({
      ...prev,
      rangeStart: selectedRange?.start ?? null,
      rangeEnd: selectedRange?.end ?? null,
    }));
  }, [selectedRange]);

  const resolvedTheme = resolveTheme(preferences.theme, systemPrefersDark);
  const showingLibrary = !project || showProjectManager;
  const activeScene = project ? getActiveScene(project) : null;
  const activeLayer = project ? getActiveLayer(project) : null;
  const canDeleteActiveLayer = Boolean(activeScene && activeScene.layers.length > 1 && activeLayer);
  const allBrushPresets: BrushPreset[] = [...BUILT_IN_BRUSH_PRESETS, ...customBrushPresets];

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

  // Phase 7 & 17: Raster & Vector Layer operations (all undoable)
  const handleAddLayer = useCallback(() => {
    updateProject((current) => addRasterLayer(current));
  }, [updateProject]);

  const handleAddVectorLayer = useCallback(() => {
    updateProject((current) => addVectorLayer(current));
    setToolSettings((prev) => ({ ...prev, tool: 'vector-pen' }));
    showNotice('Added Vector layer and switched to Vector Pen (V).');
  }, [updateProject, showNotice]);

  const handleToggleLayerReference = useCallback(
    (layerId: string) => {
      updateProject((current) => toggleLayerReference(current, layerId));
    },
    [updateProject],
  );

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
      let deletedId: string | undefined;
      updateProject((current) => {
        const scene = getActiveScene(current);
        if (scene.layers.length <= 1) {
          return current;
        }
        const targetId = layerId ?? getActiveLayer(current)?.id;
        deletedId = targetId;
        return targetId ? deleteLayer(current, targetId) : current;
      });
      if (deletedId) {
        setSoloLayerId((prev) => (prev === deletedId ? null : prev));
      }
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

  const handleToggleLayerAlphaLock = useCallback(
    (layerId: string) => {
      updateProject((current) => toggleLayerAlphaLock(current, layerId));
    },
    [updateProject],
  );

  const handleToggleSoloLayer = useCallback(
    (layerId?: string) => {
      const targetId = layerId ?? activeLayer?.id ?? null;
      if (!targetId) {
        return;
      }
      setSoloLayerId((prev) => {
        const next = prev === targetId ? null : targetId;
        const targetLayer = activeScene?.layers.find((l) => l.id === targetId);
        if (next && targetLayer) {
          showNotice(`Soloing layer "${targetLayer.name}". Press S to exit.`);
        } else {
          showNotice('Exited layer solo mode.');
        }
        return next;
      });
    },
    [activeLayer?.id, activeScene, showNotice],
  );

  const handleSetLayerOpacity = useCallback(
    (layerId: string, opacity: number) => {
      updateProject((current) => setLayerOpacity(current, layerId, opacity));
    },
    [updateProject],
  );

  const handleSetLayerBlendMode = useCallback(
    (layerId: string, blendMode: BlendMode) => {
      updateProject((current) => setLayerBlendMode(current, layerId, blendMode));
    },
    [updateProject],
  );

  const handleSetLayerColorTag = useCallback(
    (layerId: string, colorTag: string | null) => {
      updateProject((current) => setLayerColorTag(current, layerId, colorTag));
    },
    [updateProject],
  );

  // Phase 6, 8 & 12: Stroke commit & auto-record recent ink colour
  const handleCommitCelStroke = useCallback(
    (layerId: string, frame: number, pngDataUrl: string) => {
      updateProject((current) => updateCelImage(current, layerId, frame, pngDataUrl));
      setColorStudio((prev) => {
        const nextRecent = pushRecentColor(prev.recentColors, toolColorRef.current);
        if (nextRecent[0] === prev.recentColors[0]) {
          return prev;
        }
        const nextState = { ...prev, recentColors: nextRecent };
        saveColorStudioState(nextState);
        return nextState;
      });
    },
    [updateProject],
  );

  // Phases 15–16: Layer Property Keyframes & Easing handlers
  const handleSetPropertyKeyframe = useCallback(
    (property: AnimatableProperty, value: number) => {
      if (!activeLayer || activeLayer.locked) return;
      updateProject((current) =>
        setLayerKeyframe(current, activeLayer.id, property, current.timeline.currentFrame, value),
      );
    },
    [activeLayer, updateProject],
  );

  const handleTogglePropertyKeyframe = useCallback(
    (property: AnimatableProperty, currentValue: number) => {
      if (!activeLayer || activeLayer.locked || !project) return;
      const frame = project.timeline.currentFrame;
      const exists = getKeyframeAtFrame(activeLayer, property, frame) !== null;
      updateProject((current) =>
        exists
          ? deleteLayerKeyframe(current, activeLayer.id, property, frame)
          : setLayerKeyframe(current, activeLayer.id, property, frame, currentValue),
      );
    },
    [activeLayer, project, updateProject],
  );

  const handleToggleAllTransformKeyframesAtCurrent = useCallback(() => {
    if (!activeLayer || activeLayer.locked || !project) return;
    const frame = project.timeline.currentFrame;
    const hasPosX = getKeyframeAtFrame(activeLayer, 'positionX', frame) !== null;
    updateProject((current) =>
      hasPosX
        ? deleteAllLayerKeyframesAtFrame(current, activeLayer.id, frame)
        : setLayerKeyframe(
            setLayerKeyframe(current, activeLayer.id, 'positionX', frame, 0),
            activeLayer.id,
            'positionY',
            frame,
            0,
          ),
    );
  }, [activeLayer, project, updateProject]);

  const handleDeleteAllKeyframesAtCurrent = useCallback(() => {
    if (!activeLayer || activeLayer.locked || !project) return;
    const frame = project.timeline.currentFrame;
    updateProject((current) => deleteAllLayerKeyframesAtFrame(current, activeLayer.id, frame));
    showNotice(`Cleared transform keyframes on frame ${frame}.`);
  }, [activeLayer, project, updateProject, showNotice]);

  const handleSetFrameEasing = useCallback(
    (easing: string) => {
      if (!activeLayer || activeLayer.locked || !project) return;
      const frame = project.timeline.currentFrame;
      updateProject((current) => setAllKeyframesEasingAtFrame(current, activeLayer.id, frame, easing));
    },
    [activeLayer, project, updateProject],
  );

  // Phases 17–18: Vector Shapes, Reorder, Grouping & Strictly Sanitized SVG Import / Export
  const handleCommitVectorShapes = useCallback(
    (layerId: string, frame: number, shapes: VectorShape[]) => {
      updateProject((current) => updateCelVectorShapes(current, layerId, frame, () => shapes));
      setColorStudio((prev) => {
        const nextRecent = pushRecentColor(prev.recentColors, toolColorRef.current);
        if (nextRecent[0] === prev.recentColors[0]) return prev;
        const nextState = { ...prev, recentColors: nextRecent };
        saveColorStudioState(nextState);
        return nextState;
      });
    },
    [updateProject],
  );

  const handleReorderVectorShape = useCallback(
    (direction: 'forward' | 'backward') => {
      if (!activeLayer || !selectedVectorShapeId || !project) return;
      updateProject((current) =>
        reorderVectorShapeInCel(
          current,
          activeLayer.id,
          current.timeline.currentFrame,
          selectedVectorShapeId,
          direction,
        ),
      );
    },
    [activeLayer, selectedVectorShapeId, project, updateProject],
  );

  const handleToggleVectorShapeGroup = useCallback(() => {
    if (!activeLayer || !selectedVectorShapeId || !project) return;
    const cel = getCelAtFrame(activeLayer, project.timeline.currentFrame);
    const shapes = cel?.vectorShapes ?? [];
    const target = shapes.find((s) => s.id === selectedVectorShapeId);
    if (!target) return;
    const nextGroup = target.groupId ? null : `grp_${target.id}`;
    const targetIds = target.groupId
      ? shapes.filter((s) => s.groupId === target.groupId).map((s) => s.id)
      : shapes.slice(-2).map((s) => s.id);
    updateProject((current) =>
      setVectorShapesGroup(
        current,
        activeLayer.id,
        current.timeline.currentFrame,
        targetIds,
        nextGroup,
      ),
    );
    showNotice(nextGroup ? 'Grouped vector shapes.' : 'Ungrouped vector shapes.');
  }, [activeLayer, selectedVectorShapeId, project, updateProject, showNotice]);

  const handleDeleteVectorShape = useCallback(() => {
    if (!activeLayer || !selectedVectorShapeId || !project) return;
    updateProject((current) =>
      deleteVectorShapeFromCel(
        current,
        activeLayer.id,
        current.timeline.currentFrame,
        selectedVectorShapeId,
      ),
    );
    setSelectedVectorShapeId(null);
  }, [activeLayer, selectedVectorShapeId, project, updateProject]);

  const handleSvgFileSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || !project) return;
      if (!file.name.toLowerCase().endsWith('.svg')) {
        setErrorModal({
          title: 'Unsupported File Type',
          message: 'Please select a standard .svg vector file.',
        });
        return;
      }
      if (file.size > MAX_SVG_IMPORT_BYTES) {
        setErrorModal({
          title: 'SVG Too Large',
          message: 'Selected SVG file exceeds the 2 MB import safety limit.',
        });
        return;
      }
      const text = await file.text();
      const parsed = importSanitizedSvg(text, vectorSettings.subLayer);
      if (!parsed.ok) {
        setErrorModal({
          title: 'Unsafe or Malformed SVG',
          message: parsed.error ?? 'The selected SVG file could not be imported safely.',
        });
        return;
      }
      if (parsed.shapes.length === 0) {
        setErrorModal({
          title: 'Empty SVG',
          message: 'No vector path or geometric shapes were found inside this SVG file.',
        });
        return;
      }

      updateProject((current) => {
        let doc = current;
        let targetLayer = getActiveLayer(doc);
        if (!targetLayer || targetLayer.kind !== 'vector') {
          doc = addVectorLayer(doc, file.name.replace(/\.svg$/i, '').slice(0, 32) || 'SVG Vector');
          targetLayer = getActiveLayer(doc);
        }
        if (!targetLayer) return doc;
        return updateCelVectorShapes(
          doc,
          targetLayer.id,
          doc.timeline.currentFrame,
          (existing) => [...existing, ...parsed.shapes],
        );
      });
      setToolSettings((prev) => ({ ...prev, tool: 'vector-node' }));
      showNotice(`Imported ${parsed.shapes.length} sanitized vector shape(s).`);
    },
    [project, vectorSettings.subLayer, updateProject, showNotice],
  );

  const handleExportActiveSvg = useCallback(() => {
    if (!project || !activeLayer) return;
    const cel = getCelAtFrame(activeLayer, project.timeline.currentFrame);
    const shapes = cel?.vectorShapes ?? [];
    if (shapes.length === 0) {
      showNotice('No vector shapes on the active cel to export.');
      return;
    }
    const svgText = exportCelToSvg(shapes, project.settings.width, project.settings.height);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.metadata.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}_f${project.timeline.currentFrame}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showNotice(`Exported ${shapes.length} vector shape(s) as SVG.`);
  }, [project, activeLayer, showNotice]);

  // Phase 9: Frame range clear & delete
  const handleClearRangeArtwork = useCallback(() => {
    if (!project || !activeLayer || !selectedRange) return;
    if (activeLayer.locked) {
      showNotice(`Layer "${activeLayer.name}" is locked.`);
      return;
    }
    updateProject((current) =>
      clearCelsInRange(current, activeLayer.id, selectedRange.start, selectedRange.end),
    );
    showNotice(`Cleared artwork across frames F${selectedRange.start}–F${selectedRange.end}.`);
  }, [project, activeLayer, selectedRange, updateProject, showNotice]);

  const handleDeleteRangeCels = useCallback(() => {
    if (!project || !activeLayer || !selectedRange) return;
    if (activeLayer.locked) {
      showNotice(`Layer "${activeLayer.name}" is locked.`);
      return;
    }
    updateProject((current) =>
      deleteCelsInRange(current, activeLayer.id, selectedRange.start, selectedRange.end),
    );
    showNotice(`Deleted cels in frames F${selectedRange.start}–F${selectedRange.end}.`);
  }, [project, activeLayer, selectedRange, updateProject, showNotice]);

  // Phase 10: Fixed-FPS Playback Clock & Onion Skinning controls
  const handleTogglePlay = useCallback(() => {
    if (!projectRef.current) return;
    setPlayback((prev) => {
      if (!prev.playing) {
        const doc = projectRef.current;
        if (doc) {
          const bounds = getEffectivePlaybackBounds(
            doc.settings.totalFrames,
            prev.rangeStart,
            prev.rangeEnd,
          );
          if (
            doc.timeline.currentFrame < bounds.start ||
            doc.timeline.currentFrame >= bounds.end
          ) {
            handleSelectFrame(bounds.start);
          }
        }
      }
      return { ...prev, playing: !prev.playing };
    });
  }, [handleSelectFrame]);

  const handleStopPlayback = useCallback(() => {
    setPlayback((prev) => ({ ...prev, playing: false }));
    const doc = projectRef.current;
    if (doc) {
      const bounds = getEffectivePlaybackBounds(
        doc.settings.totalFrames,
        playback.rangeStart,
        playback.rangeEnd,
      );
      handleSelectFrame(bounds.start);
    }
  }, [handleSelectFrame, playback.rangeStart, playback.rangeEnd]);

  const handleToggleLoop = useCallback(() => {
    setPlayback((prev) => ({ ...prev, loop: !prev.loop }));
  }, []);

  const handleChangeOnionSkin = useCallback((partial: Partial<OnionSkinSettings>) => {
    setOnionSkin((prev) => clampOnionSkinSettings(partial, prev));
  }, []);

  // Deterministic requestAnimationFrame playback loop (only runs while playing!)
  useEffect(() => {
    if (!playback.playing || showingLibrary || !project) {
      return;
    }
    let rafId = 0;
    let lastTimestamp = performance.now();
    let accumulatorMs = 0;

    const tick = (now: number) => {
      const deltaMs = Math.max(0, now - lastTimestamp);
      lastTimestamp = now;
      const currentDoc = projectRef.current;
      if (!currentDoc) {
        setPlayback((prev) => ({ ...prev, playing: false }));
        return;
      }

      const result = advancePlaybackClock(
        currentDoc.timeline.currentFrame,
        accumulatorMs,
        deltaMs,
        currentDoc.settings.fps,
        currentDoc.settings.totalFrames,
        playback.loop,
        playback.rangeStart,
        playback.rangeEnd,
      );
      accumulatorMs = result.nextAccumulatorMs;

      if (result.nextFrame !== currentDoc.timeline.currentFrame) {
        handleSelectFrame(result.nextFrame);
      }
      if (result.shouldStop) {
        setPlayback((prev) => ({ ...prev, playing: false }));
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    playback.playing,
    playback.loop,
    playback.rangeStart,
    playback.rangeEnd,
    showingLibrary,
    project?.id,
    handleSelectFrame,
  ]);

  // Phase 11: Selection & Transform handlers
  const handleSelectAll = useCallback(() => {
    if (!project) return;
    canvasStageRef.current?.cancelTransform();
    setSelection(createFullCanvasSelection(project.settings.width, project.settings.height));
    showNotice('Selected entire canvas.');
  }, [project, showNotice]);

  const handleDeselect = useCallback(() => {
    canvasStageRef.current?.cancelTransform();
    setSelection(null);
  }, []);

  const handleStartTransform = useCallback(() => {
    if (!selection) {
      showNotice('Create a selection first before transforming.');
      return;
    }
    setPlayback((prev) => (prev.playing ? { ...prev, playing: false } : prev));
    const started = canvasStageRef.current?.startTransform();
    if (started) {
      showNotice('Transform mode active. Drag handles, Flip, Enter to apply, Esc to cancel.');
    }
  }, [selection, showNotice]);

  const handleCommitTransform = useCallback(() => {
    if (canvasStageRef.current?.commitTransform()) {
      showNotice('Applied selection transform.');
    }
  }, [showNotice]);

  const handleCancelTransform = useCallback(() => {
    canvasStageRef.current?.cancelTransform();
    showNotice('Cancelled transform.');
  }, [showNotice]);

  const handleFlipTransform = useCallback((axis: 'x' | 'y') => {
    canvasStageRef.current?.flipTransform(axis);
  }, []);

  const handleDeleteSelectionPixels = useCallback(() => {
    if (canvasStageRef.current?.deleteSelectionPixels()) {
      showNotice('Cleared selected pixels.');
    }
  }, [showNotice]);

  // Phase 12: Colour Studio, Swap/Reset, Eyedropper & Custom Palettes
  const updateColorStudio = useCallback((updater: (prev: ColorStudioState) => ColorStudioState) => {
    setColorStudio((prev) => {
      const next = updater(prev);
      saveColorStudioState(next);
      return next;
    });
  }, []);

  const handleChangeColor = useCallback((hex: string) => {
    const normalized = normalizeHexColor(hex);
    if (!normalized) return;
    setToolSettings((prev) => ({ ...prev, color: normalized }));
  }, []);

  const handlePickColor = useCallback(
    (hex: string) => {
      const normalized = normalizeHexColor(hex);
      if (!normalized) return;
      setToolSettings((prev) => ({ ...prev, color: normalized }));
      updateColorStudio((prev) => ({
        ...prev,
        recentColors: pushRecentColor(prev.recentColors, normalized),
      }));
      showNotice(`Sampled colour ${normalized}.`);
    },
    [updateColorStudio, showNotice],
  );

  const handleSwapColors = useCallback(() => {
    setToolSettings((prev) => ({
      ...prev,
      color: prev.secondaryColor,
      secondaryColor: prev.color,
    }));
  }, []);

  const handleResetColors = useCallback(() => {
    setToolSettings((prev) => ({
      ...prev,
      color: '#1A1A1A',
      secondaryColor: '#FFFFFF',
    }));
  }, []);

  const handleSelectPalette = useCallback(
    (paletteId: string) => {
      updateColorStudio((prev) => ({ ...prev, activePaletteId: paletteId }));
    },
    [updateColorStudio],
  );

  const handleCreatePalette = useCallback(
    (name: string) => {
      updateColorStudio((prev) => createCustomPalette(prev, name, [toolColorRef.current]));
      showNotice(`Created palette "${name}".`);
    },
    [updateColorStudio, showNotice],
  );

  const handleRenamePalette = useCallback(
    (paletteId: string, name: string) => {
      updateColorStudio((prev) => renameCustomPalette(prev, paletteId, name));
      showNotice(`Renamed palette to "${name}".`);
    },
    [updateColorStudio, showNotice],
  );

  const handleDeletePalette = useCallback(
    (paletteId: string) => {
      updateColorStudio((prev) => deleteCustomPalette(prev, paletteId));
      showNotice('Deleted custom palette.');
    },
    [updateColorStudio, showNotice],
  );

  const handleAddColorToPalette = useCallback(
    (paletteId: string, hex: string) => {
      updateColorStudio((prev) => addColorToPalette(prev, paletteId, hex));
      showNotice(`Added ${hex.toUpperCase()} to palette.`);
    },
    [updateColorStudio, showNotice],
  );

  const handleRemoveColorFromPalette = useCallback(
    (paletteId: string, index: number) => {
      updateColorStudio((prev) => removeColorFromPalette(prev, paletteId, index));
    },
    [updateColorStudio],
  );

  // Phase 13: Brush Presets
  const handleApplyBrushPreset = useCallback(
    (preset: BrushPreset) => {
      setToolSettings((prev) => applyBrushPresetToSettings(prev, preset));
      showNotice(`Brush preset: ${preset.name}`);
    },
    [showNotice],
  );

  const handleSaveCustomBrushPreset = useCallback(
    (name: string) => {
      const preset = createBrushPresetFromSettings(name, toolSettings);
      setCustomBrushPresets((prev) => {
        const next = [...prev, preset];
        saveCustomBrushPresets(next);
        return next;
      });
      setToolSettings((prev) => ({ ...prev, activePresetId: preset.id }));
      showNotice(`Saved custom brush "${preset.name}".`);
    },
    [toolSettings, showNotice],
  );

  const handleDeleteCustomBrushPreset = useCallback(
    (presetId: string) => {
      setCustomBrushPresets((prev) => {
        const next = prev.filter((p) => p.id !== presetId);
        saveCustomBrushPresets(next);
        return next;
      });
      showNotice('Deleted custom brush preset.');
    },
    [showNotice],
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

  const handleSetCelDurationExact = useCallback(
    (layerId: string, celFrame: number, nextDuration: number) => {
      if (!project) {
        return;
      }
      const targetLayer = activeScene?.layers.find((l) => l.id === layerId);
      if (targetLayer?.locked) {
        showNotice(`Layer "${targetLayer.name}" is locked.`);
        return;
      }
      updateProject((current) =>
        setCelDuration(current, layerId, celFrame, { nextDuration }),
      );
    },
    [project, activeScene, updateProject, showNotice],
  );

  const handleSetCelMarker = useCallback(
    (marker: CelMarker) => {
      if (!project || !activeLayer) {
        return;
      }
      if (activeLayer.locked) {
        showNotice(`Layer "${activeLayer.name}" is locked.`);
        return;
      }
      updateProject((current) =>
        setCelMarker(current, activeLayer.id, current.timeline.currentFrame, marker),
      );
      const label =
        marker === 'none'
          ? 'Cleared cel marker'
          : `Tagged frame ${project.timeline.currentFrame} as ${marker.toUpperCase()}`;
      showNotice(label);
    },
    [project, activeLayer, updateProject, showNotice],
  );

  const handleExposeLayerOnTwos = useCallback(() => {
    if (!project || !activeLayer) {
      return;
    }
    if (activeLayer.locked) {
      showNotice(`Layer "${activeLayer.name}" is locked.`);
      return;
    }
    updateProject((current) => exposeLayerOnTwos(current, activeLayer.id));
    showNotice(`Exposed "${activeLayer.name}" on 2s.`);
  }, [project, activeLayer, updateProject, showNotice]);

  const handleJumpPrevDrawnCel = useCallback(() => {
    if (!project || !activeLayer) {
      return;
    }
    const prevFrame = findPrevDrawnFrame(activeLayer, project.timeline.currentFrame);
    if (prevFrame !== null) {
      handleSelectFrame(prevFrame);
    } else {
      showNotice('No previous drawn cel on active layer.');
    }
  }, [project, activeLayer, handleSelectFrame, showNotice]);

  const handleJumpNextDrawnCel = useCallback(() => {
    if (!project || !activeLayer) {
      return;
    }
    const nextFrame = findNextDrawnFrame(activeLayer, project.timeline.currentFrame);
    if (nextFrame !== null) {
      handleSelectFrame(nextFrame);
    } else {
      showNotice('No next drawn cel on active layer.');
    }
  }, [project, activeLayer, handleSelectFrame, showNotice]);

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

  // Phase 5+ Viewport & Canvas Orientation commands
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

  const handleToggleFlipCanvasH = useCallback(() => {
    setViewport((prev) => {
      const next = toggleFlipViewportX(prev);
      showNotice(next.flippedX ? 'Canvas view mirrored horizontally.' : 'Canvas horizontal mirror off.');
      return next;
    });
  }, [showNotice]);

  const handleRotateCanvas = useCallback((deltaDeg: number) => {
    setViewport((prev) => rotateViewport(prev, deltaDeg));
  }, []);

  const handleResetCanvasOrientation = useCallback(() => {
    setViewport((prev) => resetViewportOrientation(prev));
    showNotice('Reset canvas rotation and mirror view.');
  }, [showNotice]);

  const handleToggleSafeZones = useCallback(() => {
    setShowSafeZones((prev) => {
      const next = !prev;
      showNotice(next ? 'Broadcast Action/Title Safe zones on.' : 'Broadcast Safe zones off.');
      return next;
    });
  }, [showNotice]);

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
        matched.startsWith('timeline.') ||
        matched === 'workspace.soloLayer' ||
        matched === 'edit.selectAll' ||
        matched === 'edit.deselect' ||
        matched === 'edit.transform' ||
        matched === 'edit.deleteSelection';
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
        case 'edit.selectAll':
          handleSelectAll();
          break;
        case 'edit.deselect':
          handleDeselect();
          break;
        case 'edit.transform':
          handleStartTransform();
          break;
        case 'edit.deleteSelection':
          if (selectedVectorShapeId && toolSettings.tool === 'vector-node') {
            handleDeleteVectorShape();
          } else {
            handleDeleteSelectionPixels();
          }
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
        case 'tool.fill':
          handleSelectTool('fill');
          break;
        case 'tool.shape':
          handleSelectTool('shape');
          break;
        case 'tool.vectorPen':
          handleSelectTool('vector-pen');
          break;
        case 'tool.vectorNode':
          handleSelectTool('vector-node');
          break;
        case 'tool.vectorIntersectEraser':
          handleSelectTool('vector-intersect-eraser');
          break;
        case 'tool.selectRect':
          handleSelectTool('select-rect');
          break;
        case 'tool.selectLasso':
          handleSelectTool('select-lasso');
          break;
        case 'tool.eyedropper':
          handleSelectTool('eyedropper');
          break;
        case 'tool.hand':
          handleSelectTool('hand');
          break;
        case 'tool.swapColors':
          handleSwapColors();
          break;
        case 'tool.resetColors':
          handleResetColors();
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
        case 'view.flipH':
          handleToggleFlipCanvasH();
          break;
        case 'view.rotateCw':
          handleRotateCanvas(15);
          break;
        case 'view.rotateCcw':
          handleRotateCanvas(-15);
          break;
        case 'view.resetOrientation':
          handleResetCanvasOrientation();
          break;
        case 'view.safeZones':
          handleToggleSafeZones();
          break;
        case 'timeline.playPause':
          handleTogglePlay();
          break;
        case 'timeline.onionSkin':
          handleChangeOnionSkin({ enabled: !onionSkin.enabled });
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
        case 'timeline.prevDrawn':
          handleJumpPrevDrawnCel();
          break;
        case 'timeline.nextDrawn':
          handleJumpNextDrawnCel();
          break;
        case 'timeline.firstFrame':
          handleSelectFrame(1);
          break;
        case 'timeline.lastFrame':
          if (project) {
            handleSelectFrame(project.settings.totalFrames);
          }
          break;
        case 'timeline.blankCel':
          handleCreateBlankCel();
          break;
        case 'timeline.holdPlus':
          handleChangeCelHold(1);
          break;
        case 'timeline.holdMinus':
          handleChangeCelHold(-1);
          break;
        case 'timeline.markKey':
          handleSetCelMarker('key');
          break;
        case 'timeline.markBreakdown':
          handleSetCelMarker('breakdown');
          break;
        case 'timeline.markInbetween':
          handleSetCelMarker('inbetween');
          break;
        case 'workspace.soloLayer':
          handleToggleSoloLayer();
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
    onionSkin.enabled,
    runGuardedAction,
    handleSave,
    handleUndo,
    handleRedo,
    handleSelectAll,
    handleDeselect,
    handleStartTransform,
    handleDeleteSelectionPixels,
    handleSelectTool,
    selectedVectorShapeId,
    toolSettings.tool,
    handleDeleteVectorShape,
    handleSwapColors,
    handleResetColors,
    handleZoomIn,
    handleZoomOut,
    handleFitView,
    handleActualSize,
    handleToggleFlipCanvasH,
    handleRotateCanvas,
    handleResetCanvasOrientation,
    handleToggleSafeZones,
    handleTogglePlay,
    handleChangeOnionSkin,
    handleSelectFrame,
    handleJumpPrevDrawnCel,
    handleJumpNextDrawnCel,
    handleCreateBlankCel,
    handleChangeCelHold,
    handleSetCelMarker,
    handleToggleSoloLayer,
    updateLayout,
  ]);

  const latestRecovery = recoveries[0] ?? null;
  const showRecoveryBanner =
    !recoveryBannerDismissed &&
    !showingLibrary &&
    latestRecovery !== null &&
    (!project || project.id !== latestRecovery.projectId);
  const projectSummary = project
    ? `${project.metadata.name} · ${project.settings.width}×${project.settings.height} · ${project.settings.fps}fps`
    : null;
  const onionLoopBounds = selectedRange
    ? { start: selectedRange.start, end: selectedRange.end }
    : null;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Hidden browser file pickers (.mfproj & .svg) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".mfproj,application/json"
        onChange={handleBrowserFileSelected}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />
      <input
        ref={svgInputRef}
        type="file"
        data-testid="svg-import-input"
        accept=".svg,image/svg+xml"
        onChange={handleSvgFileSelected}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      <MenuBar
        hasProject={project !== null}
        projectSummary={projectSummary}
        isDirty={isDirty}
        canDeleteLayer={canDeleteActiveLayer}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        hasSelection={selection !== null}
        isTransforming={transform !== null}
        isPlaying={playback.playing}
        loopPlayback={playback.loop}
        onionSkinEnabled={onionSkin.enabled}
        canvasFlippedX={Boolean(viewport.flippedX)}
        showSafeZones={showSafeZones}
        soloLayerActive={soloLayerId !== null}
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
        onSelectAll={handleSelectAll}
        onDeselect={handleDeselect}
        onStartTransform={handleStartTransform}
        onDeleteSelectionPixels={handleDeleteSelectionPixels}
        onAddLayer={handleAddLayer}
        onDuplicateLayer={() => handleDuplicateLayer()}
        onDeleteLayer={() => handleDeleteLayer()}
        onToggleSoloLayer={() => handleToggleSoloLayer()}
        onTogglePlay={handleTogglePlay}
        onStopPlayback={handleStopPlayback}
        onToggleLoop={handleToggleLoop}
        onToggleOnionSkin={() => handleChangeOnionSkin({ enabled: !onionSkin.enabled })}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitView={handleFitView}
        onActualSize={handleActualSize}
        onCenterCanvas={handleCenterCanvas}
        onToggleFlipCanvasH={handleToggleFlipCanvasH}
        onRotateCanvasCw={() => handleRotateCanvas(15)}
        onResetCanvasOrientation={handleResetCanvasOrientation}
        onToggleSafeZones={handleToggleSafeZones}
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
        canvasFlippedX={Boolean(viewport.flippedX)}
        showSafeZones={showSafeZones}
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
        onToggleFlipCanvasH={handleToggleFlipCanvasH}
        onToggleSafeZones={handleToggleSafeZones}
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
                  soloLayerId={soloLayerId}
                  onSelectLayer={handleSelectLayer}
                  onAddLayer={handleAddLayer}
                  onAddVectorLayer={handleAddVectorLayer}
                  onDuplicateLayer={handleDuplicateLayer}
                  onDeleteLayer={handleDeleteLayer}
                  onRenameLayer={handleRenameLayer}
                  onReorderLayer={handleReorderLayer}
                  onToggleLayerVisibility={handleToggleLayerVisibility}
                  onToggleLayerLock={handleToggleLayerLock}
                  onToggleLayerAlphaLock={handleToggleLayerAlphaLock}
                  onToggleLayerReference={handleToggleLayerReference}
                  onToggleSoloLayer={handleToggleSoloLayer}
                  onSetLayerOpacity={handleSetLayerOpacity}
                  onSetLayerBlendMode={handleSetLayerBlendMode}
                  onSetLayerColorTag={handleSetLayerColorTag}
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
              onionSkinEnabled={onionSkin.enabled}
              disabled={!project}
              onSelectTool={handleSelectTool}
              onSwapColors={handleSwapColors}
              onResetColors={handleResetColors}
              onToggleOnionSkin={() => handleChangeOnionSkin({ enabled: !onionSkin.enabled })}
              onClearActiveCel={handleClearCelArtwork}
            />

            {project && (
              <CanvasStage
                ref={canvasStageRef}
                project={project}
                showGrid={preferences.layout.showStageGrid}
                showRulers={preferences.layout.showStageRulers}
                showSafeZones={showSafeZones}
                soloLayerId={soloLayerId}
                onionLoopBounds={onionLoopBounds}
                toolSettings={toolSettings}
                fillSettings={fillSettings}
                shapeSettings={shapeSettings}
                vectorSettings={vectorSettings}
                selectedVectorShapeId={selectedVectorShapeId}
                onionSkin={onionSkin}
                isPlaying={playback.playing}
                selection={selection}
                transform={transform}
                viewport={viewport}
                fitTrigger={fitTrigger}
                onChangeViewport={setViewport}
                onChangeSelection={setSelection}
                onChangeTransform={setTransform}
                onSelectVectorShape={setSelectedVectorShapeId}
                onPickColor={handlePickColor}
                onCommitCelStroke={handleCommitCelStroke}
                onCommitVectorShapes={handleCommitVectorShapes}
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
                  fillSettings={fillSettings}
                  shapeSettings={shapeSettings}
                  vectorSettings={vectorSettings}
                  selectedVectorShapeId={selectedVectorShapeId}
                  brushPresets={allBrushPresets}
                  colorStudio={colorStudio}
                  selection={selection}
                  transform={transform}
                  onChangeToolSettings={setToolSettings}
                  onChangeFillSettings={setFillSettings}
                  onChangeShapeSettings={setShapeSettings}
                  onChangeVectorSettings={setVectorSettings}
                  onReorderVectorShape={handleReorderVectorShape}
                  onToggleVectorShapeGroup={handleToggleVectorShapeGroup}
                  onDeleteVectorShape={handleDeleteVectorShape}
                  onImportSvgClick={() => svgInputRef.current?.click()}
                  onExportSvgClick={handleExportActiveSvg}
                  onSetPropertyKeyframe={handleSetPropertyKeyframe}
                  onTogglePropertyKeyframe={handleTogglePropertyKeyframe}
                  onDeleteAllKeyframesAtCurrent={handleDeleteAllKeyframesAtCurrent}
                  onSetFrameEasing={handleSetFrameEasing}
                  onApplyBrushPreset={handleApplyBrushPreset}
                  onSaveCustomBrushPreset={handleSaveCustomBrushPreset}
                  onDeleteCustomBrushPreset={handleDeleteCustomBrushPreset}
                  onChangeColor={handleChangeColor}
                  onSwapColors={handleSwapColors}
                  onResetColors={handleResetColors}
                  onSelectPalette={handleSelectPalette}
                  onCreatePalette={handleCreatePalette}
                  onRenamePalette={handleRenamePalette}
                  onDeletePalette={handleDeletePalette}
                  onAddColorToPalette={handleAddColorToPalette}
                  onRemoveColorFromPalette={handleRemoveColorFromPalette}
                  onSelectAll={handleSelectAll}
                  onDeselect={handleDeselect}
                  onStartTransform={handleStartTransform}
                  onCommitTransform={handleCommitTransform}
                  onCancelTransform={handleCancelTransform}
                  onFlipTransform={handleFlipTransform}
                  onDeleteSelectionPixels={handleDeleteSelectionPixels}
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
                playback={playback}
                onionSkin={onionSkin}
                selectedRange={selectedRange}
                onSelectFrame={handleSelectFrame}
                onSelectFrameRange={setSelectedRange}
                onSelectLayer={handleSelectLayer}
                onChangeZoom={handleChangeTimelineZoom}
                onTogglePlay={handleTogglePlay}
                onStopPlayback={handleStopPlayback}
                onToggleLoop={handleToggleLoop}
                onJumpPrevDrawnCel={handleJumpPrevDrawnCel}
                onJumpNextDrawnCel={handleJumpNextDrawnCel}
                onChangeOnionSkin={handleChangeOnionSkin}
                onCreateBlankCel={handleCreateBlankCel}
                onDuplicateCel={handleDuplicateCel}
                onDeleteCel={handleDeleteCel}
                onChangeCelHold={handleChangeCelHold}
                onSetCelDurationExact={handleSetCelDurationExact}
                onSetCelMarker={handleSetCelMarker}
                onExposeLayerOnTwos={handleExposeLayerOnTwos}
                onClearCelArtwork={handleClearCelArtwork}
                onClearRangeArtwork={handleClearRangeArtwork}
                onDeleteRangeCels={handleDeleteRangeCels}
                onToggleKeyframeAtCurrent={handleToggleAllTransformKeyframesAtCurrent}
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
