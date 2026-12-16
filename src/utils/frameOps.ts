import type { CelDocument, LayerDocument, ProjectDocument } from '../types/project';
import { getActiveScene } from './layerOps';
import {
  MAX_CEL_IMAGE_DATA_BYTES,
  MAX_TOTAL_FRAMES,
  MIN_TOTAL_FRAMES,
  generateId,
  isValidPngDataUrl,
} from './projectValidation';

export function getCelAtFrame(layer: LayerDocument, frame: number): CelDocument | null {
  for (const cel of layer.cels) {
    if (frame >= cel.frameIndex && frame < cel.frameIndex + cel.durationFrames) {
      return cel;
    }
  }
  return null;
}

export function getCelStartingAtFrame(layer: LayerDocument, frame: number): CelDocument | null {
  return layer.cels.find((cel) => cel.frameIndex === frame) ?? null;
}

export function countArtworkCels(doc: ProjectDocument): number {
  const scene = getActiveScene(doc);
  let count = 0;
  for (const layer of scene.layers) {
    for (const cel of layer.cels) {
      if (cel.imageDataUrl || (cel.vectorShapes && cel.vectorShapes.length > 0)) {
        count += 1;
      }
    }
  }
  return count;
}

function normalizeLayerCels(cels: CelDocument[], maxFrame: number): CelDocument[] {
  const sorted = [...cels]
    .filter((cel) => cel.frameIndex >= 1 && cel.frameIndex <= maxFrame)
    .sort((a, b) => a.frameIndex - b.frameIndex);

  const normalized: CelDocument[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const cel = sorted[i];
    if (!cel) {
      continue;
    }
    const nextCel = sorted[i + 1];
    const maxEnd = nextCel ? nextCel.frameIndex - 1 : maxFrame;
    const maxDuration = Math.max(1, maxEnd - cel.frameIndex + 1);
    normalized.push({
      ...cel,
      durationFrames: Math.max(1, Math.min(cel.durationFrames, maxDuration)),
    });
  }
  return normalized;
}

function updateLayerCels(
  doc: ProjectDocument,
  layerId: string,
  updater: (cels: CelDocument[], totalFrames: number) => CelDocument[],
  nextCurrentFrame?: number,
): ProjectDocument {
  const activeScene = getActiveScene(doc);
  const totalFrames = doc.settings.totalFrames;

  const nextScenes = doc.scenes.map((scene) => {
    if (scene.id !== activeScene.id) {
      return scene;
    }
    return {
      ...scene,
      layers: scene.layers.map((layer) => {
        if (layer.id !== layerId) {
          return layer;
        }
        const rawNext = updater(layer.cels, totalFrames);
        return {
          ...layer,
          cels: normalizeLayerCels(rawNext, totalFrames),
        };
      }),
    };
  });

  return {
    ...doc,
    scenes: nextScenes,
    timeline: {
      ...doc.timeline,
      currentFrame:
        nextCurrentFrame !== undefined
          ? Math.max(1, Math.min(totalFrames, nextCurrentFrame))
          : doc.timeline.currentFrame,
    },
  };
}

export function createBlankCelAtFrame(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
): ProjectDocument {
  const clampedFrame = Math.max(1, Math.min(doc.settings.totalFrames, Math.floor(frame)));
  return updateLayerCels(
    doc,
    layerId,
    (cels) => {
      const next: CelDocument[] = [];
      for (const cel of cels) {
        const end = cel.frameIndex + cel.durationFrames - 1;
        if (cel.frameIndex === clampedFrame) {
          // Replace starting cel with a fresh blank cel while preserving trailing hold if any
          if (cel.durationFrames > 1) {
            next.push({
              ...cel,
              frameIndex: clampedFrame + 1,
              durationFrames: cel.durationFrames - 1,
            });
          }
          continue;
        }
        if (clampedFrame > cel.frameIndex && clampedFrame <= end) {
          // Split the held cel cleanly before clampedFrame
          next.push({
            ...cel,
            durationFrames: clampedFrame - cel.frameIndex,
          });
          continue;
        }
        next.push(cel);
      }
      next.push({
        id: generateId('cel'),
        frameIndex: clampedFrame,
        durationFrames: 1,
        assetId: null,
        imageDataUrl: null,
      });
      return next;
    },
    clampedFrame,
  );
}

export function duplicateCelAtFrame(
  doc: ProjectDocument,
  layerId: string,
  sourceFrame: number,
): ProjectDocument {
  const scene = getActiveScene(doc);
  const layer = scene.layers.find((item) => item.id === layerId);
  if (!layer) {
    return doc;
  }

  const clampedSource = Math.max(1, Math.min(doc.settings.totalFrames, Math.floor(sourceFrame)));
  const sourceCel = getCelAtFrame(layer, clampedSource);
  const targetFrame = sourceCel
    ? sourceCel.frameIndex + sourceCel.durationFrames
    : clampedSource + 1;

  if (targetFrame > MAX_TOTAL_FRAMES) {
    return doc;
  }

  const expandedDoc: ProjectDocument =
    targetFrame > doc.settings.totalFrames
      ? {
          ...doc,
          settings: { ...doc.settings, totalFrames: targetFrame },
          scenes: doc.scenes.map((s) =>
            s.id === scene.id ? { ...s, durationFrames: targetFrame } : s,
          ),
        }
      : doc;

  return updateLayerCels(
    expandedDoc,
    layerId,
    (cels) => {
      // Shift cels at or after targetFrame right by 1 frame so duplication never overwrites existing art
      const shifted = cels.map((cel) =>
        cel.frameIndex >= targetFrame ? { ...cel, frameIndex: cel.frameIndex + 1 } : cel,
      );
      shifted.push({
        id: generateId('cel'),
        frameIndex: targetFrame,
        durationFrames: 1,
        assetId: sourceCel?.assetId ?? null,
        imageDataUrl: sourceCel?.imageDataUrl ?? null,
        ...(sourceCel?.vectorShapes
          ? {
              vectorShapes: sourceCel.vectorShapes.map((s) => ({
                ...s,
                id: generateId('vshape'),
                nodes: s.nodes.map((n) => ({
                  ...n,
                  inHandle: n.inHandle ? { ...n.inHandle } : null,
                  outHandle: n.outHandle ? { ...n.outHandle } : null,
                })),
              })),
            }
          : {}),
      });
      return shifted;
    },
    targetFrame,
  );
}

export function deleteCelAtFrame(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
): ProjectDocument {
  const clamped = Math.max(1, Math.min(doc.settings.totalFrames, Math.floor(frame)));
  return updateLayerCels(doc, layerId, (cels) =>
    cels.filter((cel) => !(clamped >= cel.frameIndex && clamped < cel.frameIndex + cel.durationFrames)),
  );
}

export function setCelDuration(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
  deltaOrNext: { delta?: number; nextDuration?: number },
): ProjectDocument {
  const scene = getActiveScene(doc);
  const layer = scene.layers.find((item) => item.id === layerId);
  if (!layer) {
    return doc;
  }
  const cel = getCelAtFrame(layer, frame);
  if (!cel) {
    return doc;
  }

  const targetDuration =
    deltaOrNext.nextDuration !== undefined
      ? Math.max(1, Math.floor(deltaOrNext.nextDuration))
      : Math.max(1, cel.durationFrames + (deltaOrNext.delta ?? 0));

  const diff = targetDuration - cel.durationFrames;
  if (diff === 0) {
    return doc;
  }

  // If extending past totalFrames, expand timeline cleanly
  const newEnd = cel.frameIndex + targetDuration - 1;
  const nextTotalFrames = Math.min(
    MAX_TOTAL_FRAMES,
    Math.max(doc.settings.totalFrames, newEnd),
  );
  const baseDoc: ProjectDocument =
    nextTotalFrames !== doc.settings.totalFrames
      ? {
          ...doc,
          settings: { ...doc.settings, totalFrames: nextTotalFrames },
          scenes: doc.scenes.map((s) =>
            s.id === scene.id ? { ...s, durationFrames: nextTotalFrames } : s,
          ),
        }
      : doc;

  return updateLayerCels(baseDoc, layerId, (cels) =>
    cels.map((item) => {
      if (item.id === cel.id) {
        return { ...item, durationFrames: targetDuration };
      }
      // Shift subsequent cels right when extending so nothing is overwritten
      if (diff > 0 && item.frameIndex > cel.frameIndex) {
        return { ...item, frameIndex: item.frameIndex + diff };
      }
      return item;
    }),
  );
}

export function updateCelImage(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
  imageDataUrl: string | null,
): ProjectDocument {
  if (imageDataUrl !== null && !isValidPngDataUrl(imageDataUrl, MAX_CEL_IMAGE_DATA_BYTES)) {
    throw new Error('Refused to store invalid or non-PNG cel image data.');
  }

  const clampedFrame = Math.max(1, Math.min(doc.settings.totalFrames, Math.floor(frame)));
  return updateLayerCels(doc, layerId, (cels) => {
    const existing = cels.find(
      (cel) => clampedFrame >= cel.frameIndex && clampedFrame < cel.frameIndex + cel.durationFrames,
    );
    if (existing) {
      return cels.map((cel) => (cel.id === existing.id ? { ...cel, imageDataUrl } : cel));
    }
    return [
      ...cels,
      {
        id: generateId('cel'),
        frameIndex: clampedFrame,
        durationFrames: 1,
        assetId: null,
        imageDataUrl,
      },
    ];
  });
}

export function clearCelImage(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
): ProjectDocument {
  const clampedFrame = Math.max(1, Math.min(doc.settings.totalFrames, Math.floor(frame)));
  return updateLayerCels(doc, layerId, (cels) =>
    cels.map((cel) =>
      clampedFrame >= cel.frameIndex && clampedFrame < cel.frameIndex + cel.durationFrames
        ? { ...cel, imageDataUrl: null, ...(cel.vectorShapes ? { vectorShapes: [] } : {}) }
        : cel,
    ),
  );
}

export function stepFrame(doc: ProjectDocument, delta: number): ProjectDocument {
  const nextFrame = Math.max(
    MIN_TOTAL_FRAMES,
    Math.min(doc.settings.totalFrames, doc.timeline.currentFrame + delta),
  );
  return {
    ...doc,
    timeline: {
      ...doc.timeline,
      currentFrame: nextFrame,
    },
  };
}

export interface FrameRange {
  start: number;
  end: number;
}

export function normalizeFrameRange(
  anchor: number,
  focus: number,
  totalFrames: number,
): FrameRange {
  const maxFrame = Math.max(MIN_TOTAL_FRAMES, Math.floor(totalFrames));
  const a = Math.max(MIN_TOTAL_FRAMES, Math.min(maxFrame, Math.floor(anchor)));
  const b = Math.max(MIN_TOTAL_FRAMES, Math.min(maxFrame, Math.floor(focus)));
  return {
    start: Math.min(a, b),
    end: Math.max(a, b),
  };
}

export function jumpToFrame(doc: ProjectDocument, frame: number): ProjectDocument {
  const clamped = Math.max(
    MIN_TOTAL_FRAMES,
    Math.min(doc.settings.totalFrames, Math.floor(Number.isFinite(frame) ? frame : 1)),
  );
  if (clamped === doc.timeline.currentFrame) {
    return doc;
  }
  return {
    ...doc,
    timeline: {
      ...doc.timeline,
      currentFrame: clamped,
    },
  };
}

export function clearCelsInRange(
  doc: ProjectDocument,
  layerId: string,
  startFrame: number,
  endFrame: number,
): ProjectDocument {
  const range = normalizeFrameRange(startFrame, endFrame, doc.settings.totalFrames);
  return updateLayerCels(doc, layerId, (cels) =>
    cels.map((cel) => {
      const celEnd = cel.frameIndex + cel.durationFrames - 1;
      const overlaps = cel.frameIndex <= range.end && celEnd >= range.start;
      return overlaps
        ? { ...cel, imageDataUrl: null, ...(cel.vectorShapes ? { vectorShapes: [] } : {}) }
        : cel;
    }),
  );
}

export function deleteCelsInRange(
  doc: ProjectDocument,
  layerId: string,
  startFrame: number,
  endFrame: number,
): ProjectDocument {
  const range = normalizeFrameRange(startFrame, endFrame, doc.settings.totalFrames);
  return updateLayerCels(doc, layerId, (cels) =>
    cels.filter((cel) => {
      const celEnd = cel.frameIndex + cel.durationFrames - 1;
      return celEnd < range.start || cel.frameIndex > range.end;
    }),
  );
}

export function setCelMarker(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
  marker: 'none' | 'key' | 'breakdown' | 'inbetween',
): ProjectDocument {
  const clampedFrame = Math.max(1, Math.min(doc.settings.totalFrames, Math.floor(frame)));
  return updateLayerCels(doc, layerId, (cels) => {
    const existing = cels.find(
      (cel) => clampedFrame >= cel.frameIndex && clampedFrame < cel.frameIndex + cel.durationFrames,
    );
    if (!existing) {
      return cels;
    }
    return cels.map((cel) =>
      cel.id === existing.id
        ? { ...cel, marker: marker === 'none' ? undefined : marker }
        : cel,
    );
  });
}

export function findPrevDrawnFrame(layer: LayerDocument | null, currentFrame: number): number | null {
  if (!layer || layer.cels.length === 0) return null;
  const starts = layer.cels
    .map((c) => c.frameIndex)
    .filter((f) => f < currentFrame)
    .sort((a, b) => b - a);
  return starts[0] ?? null;
}

export function findNextDrawnFrame(layer: LayerDocument | null, currentFrame: number): number | null {
  if (!layer || layer.cels.length === 0) return null;
  const starts = layer.cels
    .map((c) => c.frameIndex)
    .filter((f) => f > currentFrame)
    .sort((a, b) => a - b);
  return starts[0] ?? null;
}

/**
 * Classic 2D animation timing helper ("Expose on 2s"): sets every cel in the layer
 * to a 2-frame hold packed sequentially starting from frame 1 (expanding timeline if needed).
 */
export function exposeLayerOnTwos(doc: ProjectDocument, layerId: string): ProjectDocument {
  const scene = getActiveScene(doc);
  const layer = scene.layers.find((item) => item.id === layerId);
  if (!layer || layer.cels.length === 0) {
    return doc;
  }

  const sorted = [...layer.cels].sort((a, b) => a.frameIndex - b.frameIndex);
  const requiredFrames = Math.min(MAX_TOTAL_FRAMES, sorted.length * 2);
  const nextTotalFrames = Math.max(doc.settings.totalFrames, requiredFrames);

  const baseDoc: ProjectDocument =
    nextTotalFrames !== doc.settings.totalFrames
      ? {
          ...doc,
          settings: { ...doc.settings, totalFrames: nextTotalFrames },
          scenes: doc.scenes.map((s) =>
            s.id === scene.id ? { ...s, durationFrames: nextTotalFrames } : s,
          ),
        }
      : doc;

  return updateLayerCels(baseDoc, layerId, (cels) => {
    const ordered = [...cels].sort((a, b) => a.frameIndex - b.frameIndex);
    let cursor = 1;
    return ordered.map((cel) => {
      const next: CelDocument = {
        ...cel,
        frameIndex: cursor,
        durationFrames: 2,
      };
      cursor += 2;
      return next;
    });
  });
}
