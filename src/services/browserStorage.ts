import {
  DEFAULT_LAYOUT_PREFERENCES,
  DEFAULT_PREFERENCES,
  type AppPreferences,
  type ThemePreference,
} from '../types/preferences';
import type {
  CreateProjectInput,
  OpenProjectResponse,
  ProjectDocument,
  RecoveryEntry,
  SaveProjectResponse,
} from '../types/project';
import {
  createProjectDocument,
  parseAndValidateProjectJson,
  sanitizeFileName,
  validateProjectDocument,
} from '../utils/projectValidation';

const PREFS_STORAGE_KEY = 'motionforge.preferences.v1';
const SAVED_PROJECTS_KEY = 'motionforge.saved_projects.v1';
const RECOVERY_STORE_KEY = 'motionforge.recoveries.v1';

interface StoredRecoveryEnvelope {
  entry: RecoveryEntry;
  document: ProjectDocument;
}

interface SavedProjectRecord {
  path: string;
  serialized: string;
  savedAt: string;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): KeyValueStorage {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  const memory = new Map<string, string>();
  return {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => {
      memory.set(k, v);
    },
    removeItem: (k) => {
      memory.delete(k);
    },
  };
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'dark' || value === 'light' || value === 'neutral-gray';
}

export function sanitizePreferences(raw: Partial<AppPreferences> | null | undefined): AppPreferences {
  const layout = raw?.layout ?? DEFAULT_LAYOUT_PREFERENCES;
  const win = raw?.window ?? DEFAULT_PREFERENCES.window;

  return {
    theme: isValidThemePreference(raw?.theme) ? raw.theme : DEFAULT_PREFERENCES.theme,
    autosaveEnabled:
      typeof raw?.autosaveEnabled === 'boolean'
        ? raw.autosaveEnabled
        : DEFAULT_PREFERENCES.autosaveEnabled,
    autosaveIntervalSeconds: Math.round(
      clampNumber(raw?.autosaveIntervalSeconds, DEFAULT_PREFERENCES.autosaveIntervalSeconds, 15, 3600),
    ),
    defaultCanvasWidth: Math.round(
      clampNumber(raw?.defaultCanvasWidth, DEFAULT_PREFERENCES.defaultCanvasWidth, 16, 8192),
    ),
    defaultCanvasHeight: Math.round(
      clampNumber(raw?.defaultCanvasHeight, DEFAULT_PREFERENCES.defaultCanvasHeight, 16, 8192),
    ),
    defaultFps: clampNumber(raw?.defaultFps, DEFAULT_PREFERENCES.defaultFps, 1, 240),
    layout: {
      leftPanelVisible:
        typeof layout.leftPanelVisible === 'boolean'
          ? layout.leftPanelVisible
          : DEFAULT_LAYOUT_PREFERENCES.leftPanelVisible,
      rightPanelVisible:
        typeof layout.rightPanelVisible === 'boolean'
          ? layout.rightPanelVisible
          : DEFAULT_LAYOUT_PREFERENCES.rightPanelVisible,
      timelinePanelVisible:
        typeof layout.timelinePanelVisible === 'boolean'
          ? layout.timelinePanelVisible
          : DEFAULT_LAYOUT_PREFERENCES.timelinePanelVisible,
      leftPanelWidth: Math.round(
        clampNumber(layout.leftPanelWidth, DEFAULT_LAYOUT_PREFERENCES.leftPanelWidth, 180, 420),
      ),
      rightPanelWidth: Math.round(
        clampNumber(layout.rightPanelWidth, DEFAULT_LAYOUT_PREFERENCES.rightPanelWidth, 220, 460),
      ),
      timelinePanelHeight: Math.round(
        clampNumber(layout.timelinePanelHeight, DEFAULT_LAYOUT_PREFERENCES.timelinePanelHeight, 140, 420),
      ),
      showStageGrid:
        typeof layout.showStageGrid === 'boolean'
          ? layout.showStageGrid
          : DEFAULT_LAYOUT_PREFERENCES.showStageGrid,
      showStageRulers:
        typeof layout.showStageRulers === 'boolean'
          ? layout.showStageRulers
          : DEFAULT_LAYOUT_PREFERENCES.showStageRulers,
    },
    window: {
      width: Math.round(clampNumber(win.width, DEFAULT_PREFERENCES.window.width, 960, 7680)),
      height: Math.round(clampNumber(win.height, DEFAULT_PREFERENCES.window.height, 640, 4320)),
      maximized:
        typeof win.maximized === 'boolean' ? win.maximized : DEFAULT_PREFERENCES.window.maximized,
    },
  };
}

export class BrowserLocalStorageService {
  private readonly store: KeyValueStorage;

  constructor(store?: KeyValueStorage) {
    this.store = store ?? getDefaultStorage();
  }

  loadPreferences(): AppPreferences {
    const raw = this.store.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return sanitizePreferences(DEFAULT_PREFERENCES);
    }
    try {
      const parsed = JSON.parse(raw) as Partial<AppPreferences>;
      return sanitizePreferences(parsed);
    } catch {
      return sanitizePreferences(DEFAULT_PREFERENCES);
    }
  }

  savePreferences(preferences: AppPreferences): AppPreferences {
    const sanitized = sanitizePreferences(preferences);
    this.store.setItem(PREFS_STORAGE_KEY, JSON.stringify(sanitized));
    return sanitized;
  }

  createProject(input: CreateProjectInput): ProjectDocument {
    return createProjectDocument(input);
  }

  saveProject(
    document: ProjectDocument,
    targetPath?: string | null,
  ): SaveProjectResponse {
    const savedAt = new Date().toISOString();
    const updatedDoc: ProjectDocument = {
      ...document,
      metadata: {
        ...document.metadata,
        updatedAt: savedAt,
      },
    };
    const validation = validateProjectDocument(updatedDoc);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const fileName = targetPath && targetPath.trim().length > 0
      ? targetPath.trim()
      : `${sanitizeFileName(updatedDoc.metadata.name)}.mfproj`;
    const normalizedPath = fileName.toLowerCase().endsWith('.mfproj')
      ? fileName
      : `${fileName}.mfproj`;

    const serialized = JSON.stringify(updatedDoc, null, 2);
    const byteSize = new TextEncoder().encode(serialized).byteLength;

    const map = this.readSavedMap();
    map[normalizedPath] = {
      path: normalizedPath,
      serialized,
      savedAt,
    };
    this.store.setItem(SAVED_PROJECTS_KEY, JSON.stringify(map));

    return {
      document: updatedDoc,
      path: normalizedPath,
      byteSize,
      savedAt,
    };
  }

  openProjectFromRawText(rawText: string, fileName: string | null): OpenProjectResponse {
    const parsed = parseAndValidateProjectJson(rawText);
    if (parsed.error || !parsed.document) {
      throw new Error(parsed.error?.message ?? 'Invalid project file.');
    }
    const byteSize = new TextEncoder().encode(rawText).byteLength;
    return {
      document: parsed.document,
      path: fileName,
      byteSize,
    };
  }

  openSavedProjectByPath(path: string): OpenProjectResponse {
    const map = this.readSavedMap();
    const record = map[path];
    if (!record) {
      throw new Error(`Project file not found in local workspace storage: ${path}`);
    }
    return this.openProjectFromRawText(record.serialized, record.path);
  }

  listSavedProjectPaths(): string[] {
    return Object.keys(this.readSavedMap()).sort();
  }

  writeAutosave(document: ProjectDocument, sourcePath: string | null): RecoveryEntry {
    const validation = validateProjectDocument(document);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const savedAt = new Date().toISOString();
    const serializedDoc = JSON.stringify(document);
    const byteSize = new TextEncoder().encode(serializedDoc).byteLength;

    const entry: RecoveryEntry = {
      projectId: document.id,
      projectName: document.metadata.name,
      sourcePath,
      savedAt,
      byteSize,
    };

    const map = this.readRecoveryMap();
    map[document.id] = { entry, document };
    this.store.setItem(RECOVERY_STORE_KEY, JSON.stringify(map));
    return entry;
  }

  listRecoveries(): RecoveryEntry[] {
    const map = this.readRecoveryMap();
    return Object.values(map)
      .filter((item) => validateProjectDocument(item.document).valid)
      .map((item) => item.entry)
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  restoreRecovery(projectId: string): OpenProjectResponse {
    const map = this.readRecoveryMap();
    const item = map[projectId];
    if (!item) {
      throw new Error(`Recovery snapshot not found for project "${projectId}".`);
    }
    const validation = validateProjectDocument(item.document);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }
    return {
      document: item.document,
      path: item.entry.sourcePath,
      byteSize: item.entry.byteSize,
    };
  }

  discardRecovery(projectId: string): void {
    const map = this.readRecoveryMap();
    delete map[projectId];
    this.store.setItem(RECOVERY_STORE_KEY, JSON.stringify(map));
  }

  private readSavedMap(): Record<string, SavedProjectRecord> {
    const raw = this.store.getItem(SAVED_PROJECTS_KEY);
    if (!raw) {
      return {};
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, SavedProjectRecord>)
        : {};
    } catch {
      return {};
    }
  }

  private readRecoveryMap(): Record<string, StoredRecoveryEnvelope> {
    const raw = this.store.getItem(RECOVERY_STORE_KEY);
    if (!raw) {
      return {};
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, StoredRecoveryEnvelope>)
        : {};
    } catch {
      return {};
    }
  }
}

export function triggerProjectFileDownload(document: ProjectDocument, fileName: string): void {
  if (typeof window === 'undefined' || typeof window.document === 'undefined') {
    return;
  }
  const safeName = fileName.toLowerCase().endsWith('.mfproj')
    ? fileName
    : `${sanitizeFileName(fileName)}.mfproj`;
  const payload = JSON.stringify(document, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.style.display = 'none';
  window.document.body.appendChild(anchor);
  anchor.click();
  window.document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
