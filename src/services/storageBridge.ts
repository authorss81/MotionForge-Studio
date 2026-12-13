import { invoke } from '@tauri-apps/api/core';
import { open as openNativeDialog, save as saveNativeDialog } from '@tauri-apps/plugin-dialog';
import type { AppPreferences } from '../types/preferences';
import {
  APP_VERSION,
  CURRENT_SCHEMA_VERSION,
  PROJECT_FILE_EXTENSION,
  type AppInfo,
  type CreateProjectInput,
  type OpenProjectResponse,
  type ProjectDocument,
  type RecentProjectEntry,
  type RecordRecentProjectInput,
  type RecoveryEntry,
  type SaveProjectResponse,
} from '../types/project';
import { sanitizeFileName } from '../utils/projectValidation';
import { BrowserLocalStorageService, triggerProjectFileDownload } from './browserStorage';

const browserService = new BrowserLocalStorageService();

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in (window as unknown as Record<string, unknown>)
  );
}

function normalizeError(err: unknown): Error {
  if (err instanceof Error) {
    return err;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) {
      return new Error(msg);
    }
  }
  return new Error(typeof err === 'string' ? err : 'An unexpected operation error occurred.');
}

export async function getAppInfo(): Promise<AppInfo> {
  if (isTauriRuntime()) {
    try {
      return await invoke<AppInfo>('get_app_info');
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return {
    name: 'MotionForge Studio',
    version: APP_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    platform: typeof navigator !== 'undefined' ? navigator.platform || 'web' : 'web',
    runtime: 'browser',
  };
}

export async function loadPreferences(): Promise<AppPreferences> {
  if (isTauriRuntime()) {
    try {
      return await invoke<AppPreferences>('load_preferences');
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.loadPreferences();
}

export async function savePreferences(preferences: AppPreferences): Promise<AppPreferences> {
  if (isTauriRuntime()) {
    try {
      return await invoke<AppPreferences>('save_preferences', { preferences });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.savePreferences(preferences);
}

export async function createProject(input: CreateProjectInput): Promise<ProjectDocument> {
  if (isTauriRuntime()) {
    try {
      return await invoke<ProjectDocument>('create_project', { input });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.createProject(input);
}

export async function openProjectWithDialog(): Promise<OpenProjectResponse | null> {
  if (isTauriRuntime()) {
    try {
      const selected = await openNativeDialog({
        title: 'Open MotionForge Project',
        multiple: false,
        filters: [
          {
            name: 'MotionForge Studio Project',
            extensions: [PROJECT_FILE_EXTENSION],
          },
        ],
      });
      if (!selected || typeof selected !== 'string') {
        return null;
      }
      return await invoke<OpenProjectResponse>('open_project', { path: selected });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return null;
}

export async function openProjectByPath(path: string): Promise<OpenProjectResponse> {
  if (isTauriRuntime()) {
    try {
      return await invoke<OpenProjectResponse>('open_project', { path });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.openSavedProjectByPath(path);
}

export async function openProjectFromText(
  rawText: string,
  fileName: string | null,
): Promise<OpenProjectResponse> {
  return browserService.openProjectFromRawText(rawText, fileName);
}

export async function saveProject(
  document: ProjectDocument,
  currentPath: string | null,
  forceSaveAs: boolean,
  downloadCopyInBrowser = false,
): Promise<SaveProjectResponse | null> {
  if (isTauriRuntime()) {
    try {
      let targetPath = forceSaveAs ? null : currentPath;
      if (!targetPath) {
        const defaultName = `${sanitizeFileName(document.metadata.name)}.${PROJECT_FILE_EXTENSION}`;
        const picked = await saveNativeDialog({
          title: forceSaveAs ? 'Save Project As' : 'Save MotionForge Project',
          defaultPath: defaultName,
          filters: [
            {
              name: 'MotionForge Studio Project',
              extensions: [PROJECT_FILE_EXTENSION],
            },
          ],
        });
        if (!picked) {
          return null;
        }
        targetPath = picked.toLowerCase().endsWith(`.${PROJECT_FILE_EXTENSION}`)
          ? picked
          : `${picked}.${PROJECT_FILE_EXTENSION}`;
      }
      return await invoke<SaveProjectResponse>('save_project', {
        path: targetPath,
        document,
      });
    } catch (err) {
      throw normalizeError(err);
    }
  }

  const saved = browserService.saveProject(
    document,
    forceSaveAs
      ? `${sanitizeFileName(document.metadata.name)}.${PROJECT_FILE_EXTENSION}`
      : currentPath,
  );
  if (downloadCopyInBrowser || forceSaveAs) {
    triggerProjectFileDownload(saved.document, saved.path);
  }
  return saved;
}

export async function listRecentProjects(): Promise<RecentProjectEntry[]> {
  if (isTauriRuntime()) {
    try {
      return await invoke<RecentProjectEntry[]>('list_recent');
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.listRecentProjects();
}

export async function recordRecentProject(
  input: RecordRecentProjectInput,
): Promise<RecentProjectEntry[]> {
  if (isTauriRuntime()) {
    try {
      return await invoke<RecentProjectEntry[]>('record_recent', { input });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.recordRecentProject(input);
}

export async function removeRecentProject(path: string): Promise<RecentProjectEntry[]> {
  if (isTauriRuntime()) {
    try {
      return await invoke<RecentProjectEntry[]>('remove_recent', { path });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.removeRecentProject(path);
}

export async function renameRecentProject(
  path: string,
  newName: string,
): Promise<RecentProjectEntry[]> {
  if (isTauriRuntime()) {
    try {
      return await invoke<RecentProjectEntry[]>('rename_recent', { path, newName });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.renameRecentProject(path, newName);
}

export async function writeAutosave(
  document: ProjectDocument,
  sourcePath: string | null,
): Promise<RecoveryEntry> {
  if (isTauriRuntime()) {
    try {
      return await invoke<RecoveryEntry>('write_autosave', {
        document,
        sourcePath,
      });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.writeAutosave(document, sourcePath);
}

export async function listRecoveries(): Promise<RecoveryEntry[]> {
  if (isTauriRuntime()) {
    try {
      return await invoke<RecoveryEntry[]>('list_recoveries');
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.listRecoveries();
}

export async function restoreRecovery(projectId: string): Promise<OpenProjectResponse> {
  if (isTauriRuntime()) {
    try {
      return await invoke<OpenProjectResponse>('restore_recovery', { projectId });
    } catch (err) {
      throw normalizeError(err);
    }
  }
  return browserService.restoreRecovery(projectId);
}

export async function discardRecovery(projectId: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await invoke<void>('discard_recovery', { projectId });
      return;
    } catch (err) {
      throw normalizeError(err);
    }
  }
  browserService.discardRecovery(projectId);
}
