import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PREFERENCES } from '../types/preferences';
import { BrowserLocalStorageService, type KeyValueStorage } from './browserStorage';

function createMemoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('creates, saves, and reopens a project document cleanly', () => {
  const service = new BrowserLocalStorageService(createMemoryStorage());
  const doc = service.createProject({
    name: 'Jump Cycle',
    author: 'QA Studio',
    description: 'Roundtrip verification',
    width: 1920,
    height: 1080,
    fps: 24,
    totalFrames: 36,
    backgroundColor: '#FFFFFF',
    backgroundTransparent: false,
  });

  const saved = service.saveProject(doc, null);
  assert.equal(saved.path, 'Jump_Cycle.mfproj');
  assert.ok(saved.byteSize > 0);

  const reopened = service.openSavedProjectByPath(saved.path);
  assert.equal(reopened.document.id, doc.id);
  assert.equal(reopened.document.metadata.name, 'Jump Cycle');
  assert.equal(reopened.document.settings.totalFrames, 36);
});

test('writes, lists, restores, and discards autosave recovery snapshots', () => {
  const service = new BrowserLocalStorageService(createMemoryStorage());
  const doc = service.createProject({
    name: 'Unsaved Scene',
    width: 1280,
    height: 720,
    fps: 24,
    totalFrames: 48,
    backgroundColor: '#F5F5F5',
    backgroundTransparent: false,
  });

  const entry = service.writeAutosave(doc, 'unsaved_scene.mfproj');
  assert.equal(entry.projectId, doc.id);
  assert.equal(service.listRecoveries().length, 1);

  const restored = service.restoreRecovery(doc.id);
  assert.equal(restored.document.metadata.name, 'Unsaved Scene');
  assert.equal(restored.path, 'unsaved_scene.mfproj');

  service.discardRecovery(doc.id);
  assert.equal(service.listRecoveries().length, 0);
});

test('persists and clamps preferences and survives malformed JSON', () => {
  const store = createMemoryStorage();
  const service = new BrowserLocalStorageService(store);

  const saved = service.savePreferences({
    ...DEFAULT_PREFERENCES,
    theme: 'neutral-gray',
    autosaveIntervalSeconds: 2, // below min 15
    layout: {
      ...DEFAULT_PREFERENCES.layout,
      leftPanelWidth: 900, // above max 420
    },
  });

  assert.equal(saved.theme, 'neutral-gray');
  assert.equal(saved.autosaveIntervalSeconds, 15);
  assert.equal(saved.layout.leftPanelWidth, 420);

  const reloaded = service.loadPreferences();
  assert.deepEqual(reloaded, saved);

  store.setItem('motionforge.preferences.v1', '{ broken json');
  const recoveredDefaults = service.loadPreferences();
  assert.equal(recoveredDefaults.theme, 'system');
});

test('rejects invalid .mfproj file text without corrupting existing storage', () => {
  const service = new BrowserLocalStorageService(createMemoryStorage());
  assert.throws(() => service.openProjectFromRawText('not json', 'broken.mfproj'));
  assert.throws(() =>
    service.openProjectFromRawText(JSON.stringify({ format: 'wrong' }), 'wrong.mfproj'),
  );
});
