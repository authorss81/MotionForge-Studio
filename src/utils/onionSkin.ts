export interface OnionSkinSettings {
  enabled: boolean;
  prevFrames: number;
  nextFrames: number;
  baseOpacity: number;
  prevColor: string;
  nextColor: string;
  onlyActiveLayer: boolean;
  loopWrap: boolean;
}

export interface OnionSkinEntry {
  frame: number;
  direction: 'prev' | 'next';
  distance: number;
  opacity: number;
  tintColor: string;
}

export interface OnionLoopBounds {
  start: number;
  end: number;
}

export const MIN_ONION_FRAMES = 0;
export const MAX_ONION_FRAMES = 5;

export const DEFAULT_ONION_SKIN_SETTINGS: OnionSkinSettings = {
  enabled: false,
  prevFrames: 2,
  nextFrames: 1,
  baseOpacity: 0.36,
  prevColor: '#3B78FF',
  nextColor: '#2EAD6B',
  onlyActiveLayer: false,
  loopWrap: true,
};

export function clampOnionSkinSettings(
  partial: Partial<OnionSkinSettings>,
  base: OnionSkinSettings = DEFAULT_ONION_SKIN_SETTINGS,
): OnionSkinSettings {
  const merged = { ...base, ...partial };
  return {
    enabled: Boolean(merged.enabled),
    prevFrames: Math.max(
      MIN_ONION_FRAMES,
      Math.min(MAX_ONION_FRAMES, Math.round(Number.isFinite(merged.prevFrames) ? merged.prevFrames : 1)),
    ),
    nextFrames: Math.max(
      MIN_ONION_FRAMES,
      Math.min(MAX_ONION_FRAMES, Math.round(Number.isFinite(merged.nextFrames) ? merged.nextFrames : 1)),
    ),
    baseOpacity: Number(
      Math.max(0.08, Math.min(0.85, Number.isFinite(merged.baseOpacity) ? merged.baseOpacity : 0.36)).toFixed(2),
    ),
    prevColor:
      typeof merged.prevColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(merged.prevColor)
        ? merged.prevColor
        : DEFAULT_ONION_SKIN_SETTINGS.prevColor,
    nextColor:
      typeof merged.nextColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(merged.nextColor)
        ? merged.nextColor
        : DEFAULT_ONION_SKIN_SETTINGS.nextColor,
    onlyActiveLayer: Boolean(merged.onlyActiveLayer),
    loopWrap: merged.loopWrap !== undefined ? Boolean(merged.loopWrap) : true,
  };
}

/**
 * Compute deterministic onion-skin frame entries ordered farthest-first so closer
 * neighbouring frames composite cleanly on top of distant ghosts.
 * Supports Loop-Around Cycle wrapping (e.g., Frame 1 ghosts the last frame of a walk cycle).
 */
export function computeOnionSkinEntries(
  currentFrame: number,
  totalFrames: number,
  settings: OnionSkinSettings,
  loopBounds?: OnionLoopBounds | null,
): OnionSkinEntry[] {
  if (!settings.enabled || totalFrames <= 1) {
    return [];
  }

  const startBound = loopBounds ? Math.max(1, Math.min(totalFrames, loopBounds.start)) : 1;
  const endBound = loopBounds
    ? Math.max(startBound, Math.min(totalFrames, loopBounds.end))
    : totalFrames;
  const span = endBound - startBound + 1;

  const entries: OnionSkinEntry[] = [];
  const seenFrames = new Set<number>([currentFrame]);

  // Previous frames (farthest to nearest)
  for (let dist = settings.prevFrames; dist >= 1; dist -= 1) {
    let target = currentFrame - dist;
    if (target < startBound) {
      if (!settings.loopWrap || span <= 1) {
        continue;
      }
      const offset = ((target - startBound) % span + span) % span;
      target = startBound + offset;
    }
    if (target >= 1 && target <= totalFrames && !seenFrames.has(target)) {
      seenFrames.add(target);
      const falloff = 1 / (1 + (dist - 1) * 0.72);
      entries.push({
        frame: target,
        direction: 'prev',
        distance: dist,
        opacity: Number((settings.baseOpacity * falloff).toFixed(3)),
        tintColor: settings.prevColor,
      });
    }
  }

  // Next frames (farthest to nearest)
  for (let dist = settings.nextFrames; dist >= 1; dist -= 1) {
    let target = currentFrame + dist;
    if (target > endBound) {
      if (!settings.loopWrap || span <= 1) {
        continue;
      }
      const offset = ((target - startBound) % span + span) % span;
      target = startBound + offset;
    }
    if (target >= 1 && target <= totalFrames && !seenFrames.has(target)) {
      seenFrames.add(target);
      const falloff = 1 / (1 + (dist - 1) * 0.72);
      entries.push({
        frame: target,
        direction: 'next',
        distance: dist,
        opacity: Number((settings.baseOpacity * falloff).toFixed(3)),
        tintColor: settings.nextColor,
      });
    }
  }

  return entries;
}

/**
 * Returns a lookup map of frame -> 'prev' | 'next' for rendering timeline ruler onion brackets.
 */
export function getOnionSkinFrameIndicators(
  currentFrame: number,
  totalFrames: number,
  settings: OnionSkinSettings,
  loopBounds?: OnionLoopBounds | null,
): Map<number, 'prev' | 'next'> {
  const map = new Map<number, 'prev' | 'next'>();
  const entries = computeOnionSkinEntries(currentFrame, totalFrames, settings, loopBounds);
  for (const entry of entries) {
    map.set(entry.frame, entry.direction);
  }
  return map;
}

/**
 * Render a tinted silhouette of a cel image into a reusable offscreen scratch canvas
 * using standard Canvas 2D source-in compositing so onion-skin ghosts are crisp and legible.
 */
export function renderTintedCelToOffscreen(
  img: CanvasImageSource,
  width: number,
  height: number,
  tintColor: string,
  scratchCanvas: HTMLCanvasElement,
): HTMLCanvasElement | null {
  if (scratchCanvas.width !== width || scratchCanvas.height !== height) {
    scratchCanvas.width = width;
    scratchCanvas.height = height;
  }
  const ctx = scratchCanvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(img, 0, 0, width, height);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = tintColor;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  return scratchCanvas;
}
