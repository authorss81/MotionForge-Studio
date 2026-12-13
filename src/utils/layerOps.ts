import type { LayerDocument, ProjectDocument, SceneDocument } from '../types/project';
import { MAX_LAYERS_PER_SCENE, MAX_NAME_LEN, generateId } from './projectValidation';

export function getActiveScene(doc: ProjectDocument): SceneDocument {
  const found = doc.scenes.find((scene) => scene.id === doc.activeSceneId);
  if (found) {
    return found;
  }
  const fallback = doc.scenes[0];
  if (!fallback) {
    throw new Error('Project document has no scenes.');
  }
  return fallback;
}

export function getActiveLayer(doc: ProjectDocument): LayerDocument | null {
  const scene = getActiveScene(doc);
  if (doc.timeline.activeLayerId) {
    const found = scene.layers.find((layer) => layer.id === doc.timeline.activeLayerId);
    if (found) {
      return found;
    }
  }
  return scene.layers[scene.layers.length - 1] ?? null;
}

export function canEditLayer(layer: LayerDocument | null): { editable: boolean; reason?: string } {
  if (!layer) {
    return { editable: false, reason: 'No active layer is selected.' };
  }
  if (layer.locked) {
    return { editable: false, reason: `Layer "${layer.name}" is locked. Unlock it to draw.` };
  }
  if (!layer.visible) {
    return { editable: false, reason: `Layer "${layer.name}" is hidden. Show it to draw.` };
  }
  if (layer.kind !== 'raster') {
    return {
      editable: false,
      reason: `Layer "${layer.name}" is a ${layer.kind} layer and cannot accept raster strokes.`,
    };
  }
  return { editable: true };
}

function updateActiveScene(
  doc: ProjectDocument,
  updater: (scene: SceneDocument) => SceneDocument,
  nextActiveLayerId?: string | null,
): ProjectDocument {
  const activeScene = getActiveScene(doc);
  const updatedScene = updater(activeScene);
  const nextScenes = doc.scenes.map((scene) =>
    scene.id === activeScene.id ? updatedScene : scene,
  );
  const resolvedLayerId =
    nextActiveLayerId !== undefined ? nextActiveLayerId : doc.timeline.activeLayerId;

  return {
    ...doc,
    scenes: nextScenes,
    timeline: {
      ...doc.timeline,
      activeLayerId: resolvedLayerId,
    },
  };
}

export function addRasterLayer(doc: ProjectDocument, customName?: string): ProjectDocument {
  const scene = getActiveScene(doc);
  if (scene.layers.length >= MAX_LAYERS_PER_SCENE) {
    return doc;
  }

  const nextNum = scene.layers.length + 1;
  const name = (customName ?? `Layer ${nextNum}`).trim().slice(0, MAX_NAME_LEN) || `Layer ${nextNum}`;
  const newLayerId = generateId('layer');
  const startFrame = Math.max(1, Math.min(doc.settings.totalFrames, doc.timeline.currentFrame));

  const newLayer: LayerDocument = {
    id: newLayerId,
    name,
    kind: 'raster',
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    parentId: null,
    cels: [
      {
        id: generateId('cel'),
        frameIndex: startFrame,
        durationFrames: 1,
        assetId: null,
        imageDataUrl: null,
      },
    ],
    keyframeTracks: [],
  };

  const activeIdx = scene.layers.findIndex((l) => l.id === doc.timeline.activeLayerId);
  const insertIndex = activeIdx >= 0 ? activeIdx + 1 : scene.layers.length;

  return updateActiveScene(
    doc,
    (current) => {
      const nextLayers = [...current.layers];
      nextLayers.splice(insertIndex, 0, newLayer);
      return { ...current, layers: nextLayers };
    },
    newLayerId,
  );
}

export function deleteLayer(doc: ProjectDocument, layerId: string): ProjectDocument {
  const scene = getActiveScene(doc);
  if (scene.layers.length <= 1) {
    return doc;
  }
  const index = scene.layers.findIndex((layer) => layer.id === layerId);
  if (index === -1) {
    return doc;
  }

  const nextLayers = scene.layers.filter((layer) => layer.id !== layerId);
  let nextActiveId = doc.timeline.activeLayerId;
  if (nextActiveId === layerId) {
    const fallback = nextLayers[Math.min(index, nextLayers.length - 1)] ?? nextLayers[0] ?? null;
    nextActiveId = fallback ? fallback.id : null;
  }

  return updateActiveScene(
    doc,
    (current) => ({ ...current, layers: nextLayers }),
    nextActiveId,
  );
}

export function renameLayer(
  doc: ProjectDocument,
  layerId: string,
  nextName: string,
): ProjectDocument {
  const trimmed = nextName.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_NAME_LEN) {
    return doc;
  }
  return updateActiveScene(doc, (scene) => ({
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === layerId ? { ...layer, name: trimmed } : layer,
    ),
  }));
}

export function reorderLayer(
  doc: ProjectDocument,
  layerId: string,
  direction: 'up' | 'down',
): ProjectDocument {
  const scene = getActiveScene(doc);
  const idx = scene.layers.findIndex((layer) => layer.id === layerId);
  if (idx === -1) {
    return doc;
  }
  // In Z-order, higher index renders on top ("up" moves toward the end of the array)
  const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= scene.layers.length) {
    return doc;
  }

  const nextLayers = [...scene.layers];
  const [moved] = nextLayers.splice(idx, 1);
  if (!moved) {
    return doc;
  }
  nextLayers.splice(targetIdx, 0, moved);

  return updateActiveScene(doc, (current) => ({ ...current, layers: nextLayers }));
}

export function toggleLayerVisibility(doc: ProjectDocument, layerId: string): ProjectDocument {
  return updateActiveScene(doc, (scene) => ({
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === layerId ? { ...layer, visible: !layer.visible } : layer,
    ),
  }));
}

export function toggleLayerLock(doc: ProjectDocument, layerId: string): ProjectDocument {
  return updateActiveScene(doc, (scene) => ({
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === layerId ? { ...layer, locked: !layer.locked } : layer,
    ),
  }));
}

export function setLayerOpacity(
  doc: ProjectDocument,
  layerId: string,
  opacity: number,
): ProjectDocument {
  if (!Number.isFinite(opacity)) {
    return doc;
  }
  const clamped = Number(Math.min(1, Math.max(0, opacity)).toFixed(2));
  return updateActiveScene(doc, (scene) => ({
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === layerId ? { ...layer, opacity: clamped } : layer,
    ),
  }));
}

export function duplicateLayer(doc: ProjectDocument, layerId: string): ProjectDocument {
  const scene = getActiveScene(doc);
  if (scene.layers.length >= MAX_LAYERS_PER_SCENE) {
    return doc;
  }
  const idx = scene.layers.findIndex((layer) => layer.id === layerId);
  if (idx === -1) {
    return doc;
  }
  const source = scene.layers[idx];
  if (!source) {
    return doc;
  }

  const copyId = generateId('layer');
  const copyName = `${source.name} Copy`.slice(0, MAX_NAME_LEN);
  const cloned: LayerDocument = {
    ...source,
    id: copyId,
    name: copyName,
    locked: false,
    cels: source.cels.map((cel) => ({
      ...cel,
      id: generateId('cel'),
    })),
    keyframeTracks: source.keyframeTracks.map((track) => ({
      ...track,
      keyframes: track.keyframes.map((kf) => ({ ...kf, id: generateId('kf') })),
    })),
  };

  const nextLayers = [...scene.layers];
  nextLayers.splice(idx + 1, 0, cloned);

  return updateActiveScene(
    doc,
    (current) => ({ ...current, layers: nextLayers }),
    copyId,
  );
}
