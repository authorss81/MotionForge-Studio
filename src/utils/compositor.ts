import type { ProjectDocument } from '../types/project';
import { blendModeToCanvasComposite } from './drawingEngine';
import { getCelAtFrame } from './frameOps';
import { getActiveScene } from './layerOps';
import { MAX_THUMBNAIL_DATA_BYTES, isValidPngDataUrl } from './projectValidation';

export function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (!isValidPngDataUrl(dataUrl)) {
      reject(new Error('Refused to load non-PNG image data URL.'));
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode cel PNG image.'));
    img.src = dataUrl;
  });
}

export async function renderProjectThumbnail(
  doc: ProjectDocument,
  frame = 1,
  maxWidth = 256,
  maxHeight = 144,
): Promise<string | null> {
  if (typeof document === 'undefined') {
    return null;
  }

  const docW = Math.max(1, doc.settings.width);
  const docH = Math.max(1, doc.settings.height);
  const scale = Math.min(maxWidth / docW, maxHeight / docH, 1);
  const thumbW = Math.max(16, Math.round(docW * scale));
  const thumbH = Math.max(16, Math.round(docH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = thumbW;
  canvas.height = thumbH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  if (doc.settings.backgroundTransparent) {
    const tile = 8;
    for (let y = 0; y < thumbH; y += tile) {
      for (let x = 0; x < thumbW; x += tile) {
        const isLight = (Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0;
        ctx.fillStyle = isLight ? '#e8e8e8' : '#cccccc';
        ctx.fillRect(x, y, tile, tile);
      }
    }
  } else {
    ctx.fillStyle = doc.settings.backgroundColor;
    ctx.fillRect(0, 0, thumbW, thumbH);
  }

  const scene = getActiveScene(doc);
  for (const layer of scene.layers) {
    if (!layer.visible || layer.opacity <= 0) {
      continue;
    }
    const cel = getCelAtFrame(layer, frame);
    if (!cel?.imageDataUrl || !isValidPngDataUrl(cel.imageDataUrl)) {
      continue;
    }
    try {
      const img = await loadImageElement(cel.imageDataUrl);
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = blendModeToCanvasComposite(layer.blendMode);
      ctx.drawImage(img, 0, 0, thumbW, thumbH);
      ctx.restore();
    } catch {
      // Skip unreadable cel image safely
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  return isValidPngDataUrl(dataUrl, MAX_THUMBNAIL_DATA_BYTES) ? dataUrl : null;
}
