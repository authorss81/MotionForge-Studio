export interface PlaybackState {
  playing: boolean;
  loop: boolean;
  rangeStart: number | null;
  rangeEnd: number | null;
}

export interface PlaybackBounds {
  start: number;
  end: number;
}

export interface PlaybackTickResult {
  nextFrame: number;
  nextAccumulatorMs: number;
  shouldStop: boolean;
  wrapped: boolean;
}

export const DEFAULT_PLAYBACK_STATE: PlaybackState = {
  playing: false,
  loop: true,
  rangeStart: null,
  rangeEnd: null,
};

/**
 * Cap elapsed frame delta so backgrounding a window or tab never causes
 * runaway multi-second frame skipping when focus returns.
 */
export const MAX_PLAYBACK_DELTA_MS = 250;

export function getEffectivePlaybackBounds(
  totalFrames: number,
  rangeStart?: number | null,
  rangeEnd?: number | null,
): PlaybackBounds {
  const safeTotal = Math.max(1, Math.floor(Number.isFinite(totalFrames) ? totalFrames : 1));
  if (
    rangeStart !== null &&
    rangeStart !== undefined &&
    rangeEnd !== null &&
    rangeEnd !== undefined &&
    Number.isFinite(rangeStart) &&
    Number.isFinite(rangeEnd)
  ) {
    const a = Math.max(1, Math.min(safeTotal, Math.floor(rangeStart)));
    const b = Math.max(1, Math.min(safeTotal, Math.floor(rangeEnd)));
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    if (end > start) {
      return { start, end };
    }
  }
  return { start: 1, end: safeTotal };
}

/**
 * Deterministic fixed-FPS playback clock accumulator.
 * Advances frames strictly at the project FPS without drifting or dropping sub-frame remainders.
 */
export function advancePlaybackClock(
  currentFrame: number,
  accumulatorMs: number,
  deltaMs: number,
  fps: number,
  totalFrames: number,
  loop: boolean,
  rangeStart?: number | null,
  rangeEnd?: number | null,
): PlaybackTickResult {
  const bounds = getEffectivePlaybackBounds(totalFrames, rangeStart, rangeEnd);
  const safeFps = Math.max(1, Math.min(240, Number.isFinite(fps) ? fps : 24));
  const frameDurationMs = 1000 / safeFps;
  const clampedDelta = Math.max(
    0,
    Math.min(MAX_PLAYBACK_DELTA_MS, Number.isFinite(deltaMs) ? deltaMs : 0),
  );
  const safeAccum = Math.max(0, Number.isFinite(accumulatorMs) ? accumulatorMs : 0);

  let nextFrame = Math.max(bounds.start, Math.min(bounds.end, Math.floor(currentFrame)));
  let remaining = safeAccum + clampedDelta;
  let wrapped = false;

  if (bounds.start === bounds.end) {
    return {
      nextFrame: bounds.start,
      nextAccumulatorMs: 0,
      shouldStop: !loop,
      wrapped: false,
    };
  }

  const steps = Math.floor(remaining / frameDurationMs);
  if (steps <= 0) {
    return {
      nextFrame,
      nextAccumulatorMs: remaining,
      shouldStop: false,
      wrapped: false,
    };
  }

  remaining -= steps * frameDurationMs;
  const span = bounds.end - bounds.start + 1;
  const offset = nextFrame - bounds.start + steps;

  if (offset < span) {
    nextFrame = bounds.start + offset;
    return {
      nextFrame,
      nextAccumulatorMs: remaining,
      shouldStop: false,
      wrapped: false,
    };
  }

  if (!loop) {
    return {
      nextFrame: bounds.end,
      nextAccumulatorMs: 0,
      shouldStop: true,
      wrapped: false,
    };
  }

  wrapped = true;
  nextFrame = bounds.start + (offset % span);
  return {
    nextFrame,
    nextAccumulatorMs: remaining,
    shouldStop: false,
    wrapped,
  };
}
