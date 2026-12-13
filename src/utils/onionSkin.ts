import { isValidHexColor } from './projectValidation';

export interface OnionSkinSettings {
  enabled: boolean;
  prevFrames: number;
  nextFrames: number;
  baseOpacity: number;
  prevColor: string;
  nextColor: string;
  onlyActiveLayer: boolean;
}

export interface OnionSkinFrameEntry {
  frame: number;
  offset: number;
  direction: 'prev' | 'next';
  opacity: number;
  tintColor: string;
}

export const MIN_ONION_FRAMES = 0;
export const MAX_ONION_FRAMES = 3;
export const MIN_ONION_OPACITY = 0.1;
export const MAX_ONION_OPACITY = 0.8;

export const DEFAULT_ONION_SKIN_SETTINGS: OnionSkinSettings = {
  enabled: false,
  prevFrames: 2,
  nextFrames: 1,
  baseOpacity: 0.35,
  prevColor: '#3B78FF',
  nextColor: '#2E9E5B',
  onlyActiveLayer: false,
};

export function clampOnionFrameCount(count: number, fallback: number): number {
  if (!Number.isFinite(count)) {
    return fallback;
  }
  return Math.max(MIN_ONION_FRAMES, Math.min(MAX_ONION_FRAMES, Math.round(count)));
}

export function clampOnionOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) {
    return DEFAULT_ONION_SKIN_SETTINGS.baseOpacity;
  }
  return Number(Math.max(MIN_ONION_OPACITY, Math.min(MAX_ONION_OPACITY, opacity)).toFixed(2));
}

export function clampOnionSkinSettings(
  partial: Partial<OnionSkinSettings>,
  base: OnionSkinSettings = DEFAULT_ONION_SKIN_SETTINGS,
): OnionSkinSettings {
  return {
    enabled: typeof partial.enabled === 'boolean' ? partial.enabled : base.enabled,
    prevFrames:
      partial.prevFrames !== undefined
        ? clampOnionFrameCount(partial.prevFrames, base.prevFrames)
        : base.prevFrames,
    nextFrames:
      partial.nextFrames !== undefined
        ? clampOnionFrameCount(partial.nextFrames, base.nextFrames)
        : base.nextFrames,
    baseOpacity:
      partial.baseOpacity !== undefined ? clampOnionOpacity(partial.baseOpacity) : base.baseOpacity,
    prevColor:
      typeof partial.prevColor === 'string' && isValidHexColor(partial.prevColor)
        ? partial.prevColor
        : base.prevColor,
    nextColor:
      typeof partial.nextColor === 'string' && isValidHexColor(partial.nextColor)
        ? partial.nextColor
        : base.nextColor,
    onlyActiveLayer:
      typeof partial.onlyActiveLayer === 'boolean' ? partial.onlyActiveLayer : base.onlyActiveLayer,
  };
}

/**
 * Computes deterministic onion skin entries ordered from farthest to nearest
 * so closer neighbouring frames render cleanly on top.
 */
export function computeOnionSkinEntries(
  currentFrame: number,
  totalFrames: number,
  settings: OnionSkinSettings,
): OnionSkinFrameEntry[] {
  if (!settings.enabled || totalFrames <= 1) {
    return [];
  }

  const clampedCurrent = Math.max(1, Math.min(totalFrames, Math.floor(currentFrame)));
  const prevCount = clampOnionFrameCount(settings.prevFrames, 2);
  const nextCount = clampOnionFrameCount(settings.nextFrames, 1);
  const baseOpacity = clampOnionOpacity(settings.baseOpacity);

  const entries: OnionSkinFrameEntry[] = [];

  for (let d = prevCount; d >= 1; d -= 1) {
    const frame = clampedCurrent - d;
    if (frame < 1) {
      continue;
    }
    const falloff = 1 - (d - 1) / (prevCount + 0.5);
    const opacity = Number(Math.max(0.06, Math.min(0.85, baseOpacity * falloff)).toFixed(3));
    entries.push({
      frame,
      offset: -d,
      direction: 'prev',
      opacity,
      tintColor: settings.prevColor,
    });
  }

  for (let d = nextCount; d >= 1; d -= 1) {
    const frame = clampedCurrent + d;
    if (frame > totalFrames) {
      continue;
    }
    const falloff = 1 - (d - 1) / (nextCount + 0.5);
    const opacity = Number(Math.max(0.06, Math.min(0.85, baseOpacity * falloff)).toFixed(3));
    entries.push({
      frame,
      offset: d,
      direction: 'next',
      opacity,
      tintColor: settings.nextColor,
    });
  }

  return entries;
}

/**
 * Renders a cel artwork image tinted with the given hex colour into a scratch canvas
 * while preserving the original cel alpha silhouette.
 */
export function renderTintedCelToOffscreen(
  img: CanvasImageSource,
  width: number,
  height: number,
  tintColor: string,
  scratchCanvas: HTMLCanvasElement,
): HTMLCanvasElement | null {
  if (width <= 0 || height <= 0) {
    return null;
  }
  if (scratchCanvas.width !== width || scratchCanvas.height !== height) {
    scratchCanvas.width = width;
    scratchCanvas.height = height;
  }
  const ctx = scratchCanvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.clearRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(img, 0, 0, width, height);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = tintColor;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
  return scratchCanvas;
}
