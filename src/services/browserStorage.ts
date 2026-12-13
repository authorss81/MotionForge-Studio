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
  RecentProjectEntry,
  RecordRecentProjectInput,
  RecoveryEntry,
  SaveProjectResponse,
} from '../types/project';
import {
  MAX_NAME_LEN,
  MAX_THUMBNAIL_DATA_BYTES,
  createProjectDocument,
  isSafeId,
  isValidPngDataUrl,
  parseAndValidateProjectJson,
  sanitizeFileName,
  validateProjectDocument,
} from '../utils/projectValidation';

const PREFS_STORAGE_KEY = 'motionforge.preferences.v1';
const SAVED_PROJECTS_KEY = 'motionforge.saved_projects.v1';
const RECOVERY_STORE_KEY = 'motionforge.recoveries.v1';
const RECENT_PROJECTS_KEY = 'motionforge.recent_projects.v1';
const MAX_RECENT_ENTRIES = 30;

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

function createSafeDictionary<T>(raw: unknown): Record<string, T> {
  const dict = Object.create(null) as Record<string, T>;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return dict;
  }
  for (const [key, value] of Object.entries(raw as Record<string, T>)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    dict[key] = value;
  }
  return dict;
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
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

    const fileName =
      targetPath && targetPath.trim().length > 0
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
    if (!hasOwn(map, path)) {
      throw new Error(`Project file could not be found in local workspace storage: ${path}`);
    }
    const record = map[path];
    if (!record) {
      throw new Error(`Project file could not be found in local workspace storage: ${path}`);
    }
    return this.openProjectFromRawText(record.serialized, record.path);
  }

  deleteSavedProjectByPath(path: string): void {
    const map = this.readSavedMap();
    if (hasOwn(map, path)) {
      delete map[path];
      this.store.setItem(SAVED_PROJECTS_KEY, JSON.stringify(map));
    }
  }

  listSavedProjectPaths(): string[] {
    return Object.keys(this.readSavedMap()).sort();
  }

  listRecentProjects(): RecentProjectEntry[] {
    const savedMap = this.readSavedMap();
    const entries = this.readRecentList().map((entry) => {
      const exists = hasOwn(savedMap, entry.path);
      const record = exists ? savedMap[entry.path] : undefined;
      const byteSize = record
        ? new TextEncoder().encode(record.serialized).byteLength
        : entry.byteSize;
      const thumbnailDataUrl = isValidPngDataUrl(entry.thumbnailDataUrl, MAX_THUMBNAIL_DATA_BYTES)
        ? entry.thumbnailDataUrl
        : null;
      return {
        ...entry,
        exists,
        byteSize,
        thumbnailDataUrl,
      };
    });
    return entries.sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
  }

  recordRecentProject(input: RecordRecentProjectInput): RecentProjectEntry[] {
    if (!isSafeId(input.id)) {
      throw new Error('Recent project ID is empty or malformed.');
    }
    const trimmedName = input.name.trim();
    if (trimmedName.length === 0 || trimmedName.length > MAX_NAME_LEN) {
      throw new Error(`Project name must be between 1 and ${MAX_NAME_LEN} characters.`);
    }
    const trimmedPath = input.path.trim();
    if (!trimmedPath.toLowerCase().endsWith('.mfproj')) {
      throw new Error('Recent project path must end with .mfproj.');
    }

    const sanitizedThumb = isValidPngDataUrl(input.thumbnailDataUrl, MAX_THUMBNAIL_DATA_BYTES)
      ? input.thumbnailDataUrl
      : null;

    const savedMap = this.readSavedMap();
    const exists = hasOwn(savedMap, trimmedPath);

    const nextList = this.readRecentList().filter(
      (item) => item.path.toLowerCase() !== trimmedPath.toLowerCase(),
    );

    nextList.unshift({
      id: input.id,
      name: trimmedName,
      path: trimmedPath,
      width: input.width,
      height: input.height,
      fps: input.fps,
      totalFrames: input.totalFrames,
      layerCount: input.layerCount,
      updatedAt: input.updatedAt,
      lastOpenedAt: new Date().toISOString(),
      exists,
      byteSize: input.byteSize,
      thumbnailDataUrl: sanitizedThumb,
    });

    const capped = nextList.slice(0, MAX_RECENT_ENTRIES);
    this.store.setItem(RECENT_PROJECTS_KEY, JSON.stringify(capped));
    return this.listRecentProjects();
  }

  removeRecentProject(path: string): RecentProjectEntry[] {
    const trimmed = path.trim().toLowerCase();
    const filtered = this.readRecentList().filter((item) => item.path.toLowerCase() !== trimmed);
    this.store.setItem(RECENT_PROJECTS_KEY, JSON.stringify(filtered));
    return this.listRecentProjects();
  }

  renameRecentProject(path: string, newName: string): RecentProjectEntry[] {
    const trimmedName = newName.trim();
    if (trimmedName.length === 0 || trimmedName.length > MAX_NAME_LEN) {
      throw new Error(`Project name must be between 1 and ${MAX_NAME_LEN} characters.`);
    }
    const opened = this.openSavedProjectByPath(path);
    const updated: ProjectDocument = {
      ...opened.document,
      metadata: {
        ...opened.document.metadata,
        name: trimmedName,
      },
    };
    const saved = this.saveProject(updated, path);
    const entries = this.readRecentList().map((entry) =>
      entry.path.toLowerCase() === path.toLowerCase()
        ? {
            ...entry,
            name: trimmedName,
            updatedAt: saved.savedAt,
            byteSize: saved.byteSize,
            exists: true,
          }
        : entry,
    );
    this.store.setItem(RECENT_PROJECTS_KEY, JSON.stringify(entries));
    return this.listRecentProjects();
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
    if (!isSafeId(projectId)) {
      throw new Error('Recovery project identifier is malformed.');
    }
    const map = this.readRecoveryMap();
    if (!hasOwn(map, projectId)) {
      throw new Error(`Recovery snapshot not found for project "${projectId}".`);
    }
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
    if (!isSafeId(projectId)) {
      return;
    }
    const map = this.readRecoveryMap();
    if (hasOwn(map, projectId)) {
      delete map[projectId];
      this.store.setItem(RECOVERY_STORE_KEY, JSON.stringify(map));
    }
  }

  private readSavedMap(): Record<string, SavedProjectRecord> {
    const raw = this.store.getItem(SAVED_PROJECTS_KEY);
    if (!raw) {
      return createSafeDictionary<SavedProjectRecord>(null);
    }
    try {
      return createSafeDictionary<SavedProjectRecord>(JSON.parse(raw));
    } catch {
      return createSafeDictionary<SavedProjectRecord>(null);
    }
  }

  private readRecoveryMap(): Record<string, StoredRecoveryEnvelope> {
    const raw = this.store.getItem(RECOVERY_STORE_KEY);
    if (!raw) {
      return createSafeDictionary<StoredRecoveryEnvelope>(null);
    }
    try {
      return createSafeDictionary<StoredRecoveryEnvelope>(JSON.parse(raw));
    } catch {
      return createSafeDictionary<StoredRecoveryEnvelope>(null);
    }
  }

  private readRecentList(): RecentProjectEntry[] {
    const raw = this.store.getItem(RECENT_PROJECTS_KEY);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed.filter(
        (item): item is RecentProjectEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as RecentProjectEntry).id === 'string' &&
          typeof (item as RecentProjectEntry).path === 'string' &&
          typeof (item as RecentProjectEntry).name === 'string',
      );
    } catch {
      return [];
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
