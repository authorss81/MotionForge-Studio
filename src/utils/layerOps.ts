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

export function canEditLayer(
  layer: LayerDocument | null,
  tool?: string,
): { editable: boolean; reason?: string } {
  if (!layer) {
    return { editable: false, reason: 'No active layer is selected.' };
  }
  if (layer.locked) {
    return { editable: false, reason: `Layer "${layer.name}" is locked. Unlock it to edit.` };
  }
  if (!layer.visible) {
    return { editable: false, reason: `Layer "${layer.name}" is hidden. Show it to edit.` };
  }
  const isVectorTool =
    tool === 'vector-pen' || tool === 'vector-node' || tool === 'vector-intersect-eraser';
  const allowsVectorLayer = isVectorTool || tool === 'shape';
  if (isVectorTool && layer.kind !== 'vector') {
    return {
      editable: false,
      reason: `Layer "${layer.name}" is a ${layer.kind} layer. Select or add a Vector layer first.`,
    };
  }
  if (!allowsVectorLayer && layer.kind !== 'raster') {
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
  return addTypedLayer(doc, 'raster', customName);
}

export function addVectorLayer(doc: ProjectDocument, customName?: string): ProjectDocument {
  return addTypedLayer(doc, 'vector', customName);
}

function addTypedLayer(
  doc: ProjectDocument,
  kind: 'raster' | 'vector',
  customName?: string,
): ProjectDocument {
  const scene = getActiveScene(doc);
  if (scene.layers.length >= MAX_LAYERS_PER_SCENE) {
    return doc;
  }

  const nextNum = scene.layers.length + 1;
  const fallbackName = kind === 'vector' ? `Vector ${nextNum}` : `Layer ${nextNum}`;
  const name = (customName ?? fallbackName).trim().slice(0, MAX_NAME_LEN) || fallbackName;
  const newLayerId = generateId('layer');
  const startFrame = Math.max(1, Math.min(doc.settings.totalFrames, doc.timeline.currentFrame));

  const newLayer: LayerDocument = {
    id: newLayerId,
    name,
    kind,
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
        ...(kind === 'vector' ? { vectorShapes: [] } : {}),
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
      ...(cel.vectorShapes
        ? {
            vectorShapes: cel.vectorShapes.map((shape) => ({
              ...shape,
              id: generateId('vshape'),
              nodes: shape.nodes.map((n) => ({
                ...n,
                inHandle: n.inHandle ? { ...n.inHandle } : null,
                outHandle: n.outHandle ? { ...n.outHandle } : null,
              })),
            })),
          }
        : {}),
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

export const LAYER_COLOR_TAGS: readonly { id: string; label: string; color: string | null }[] = [
  { id: 'none', label: 'None', color: null },
  { id: 'cobalt', label: 'Blue (Rough)', color: '#4A88FF' },
  { id: 'coral', label: 'Red (Key)', color: '#E05A5A' },
  { id: 'emerald', label: 'Green (BG)', color: '#3EB874' },
  { id: 'amber', label: 'Amber (FX)', color: '#E8A234' },
  { id: 'cyan', label: 'Cyan (Clean)', color: '#2FAFD8' },
  { id: 'slate', label: 'Violet (Ref)', color: '#8E74E6' },
];

export function setLayerBlendMode(
  doc: ProjectDocument,
  layerId: string,
  blendMode: LayerDocument['blendMode'],
): ProjectDocument {
  return updateActiveScene(doc, (scene) => ({
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === layerId ? { ...layer, blendMode } : layer,
    ),
  }));
}

export function toggleLayerAlphaLock(doc: ProjectDocument, layerId: string): ProjectDocument {
  return updateActiveScene(doc, (scene) => ({
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === layerId ? { ...layer, alphaLock: !layer.alphaLock } : layer,
    ),
  }));
}

export function toggleLayerReference(doc: ProjectDocument, layerId: string): ProjectDocument {
  return updateActiveScene(doc, (scene) => ({
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === layerId ? { ...layer, isReference: !layer.isReference } : layer,
    ),
  }));
}

export function setLayerColorTag(
  doc: ProjectDocument,
  layerId: string,
  colorTag: string | null,
): ProjectDocument {
  const safeTag =
    typeof colorTag === 'string' && /^#[0-9A-Fa-f]{6}$/.test(colorTag.trim())
      ? colorTag.trim().toUpperCase()
      : null;
  return updateActiveScene(doc, (scene) => ({
    ...scene,
    layers: scene.layers.map((layer) =>
      layer.id === layerId ? { ...layer, colorTag: safeTag } : layer,
    ),
  }));
}
