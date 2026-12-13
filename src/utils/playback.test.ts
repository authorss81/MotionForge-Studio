import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_PLAYBACK_DELTA_MS,
  advancePlaybackClock,
  getEffectivePlaybackBounds,
} from './playback';

test('advances playback accurately at 24 FPS while preserving sub-frame accumulator', () => {
  // 24 FPS => 41.6667ms per frame
  const step1 = advancePlaybackClock(1, 0, 20, 24, 24, true);
  assert.equal(step1.nextFrame, 1);
  assert.equal(step1.nextAccumulatorMs, 20);
  assert.equal(step1.shouldStop, false);

  const step2 = advancePlaybackClock(step1.nextFrame, step1.nextAccumulatorMs, 25, 24, 24, true);
  assert.equal(step2.nextFrame, 2);
  assert.ok(step2.nextAccumulatorMs > 3 && step2.nextAccumulatorMs < 4);
  assert.equal(step2.shouldStop, false);
});

test('wraps cleanly when looping and stops at end frame when loop is disabled', () => {
  // 10 FPS => 100ms per frame
  const looped = advancePlaybackClock(12, 0, 100, 10, 12, true);
  assert.equal(looped.nextFrame, 1);
  assert.equal(looped.wrapped, true);
  assert.equal(looped.shouldStop, false);

  const stopped = advancePlaybackClock(11, 0, 200, 10, 12, false);
  assert.equal(stopped.nextFrame, 12);
  assert.equal(stopped.shouldStop, true);
  assert.equal(stopped.nextAccumulatorMs, 0);
});

test('respects selected frame range bounds and clamps huge tab-switch deltas', () => {
  const bounds = getEffectivePlaybackBounds(48, 10, 5);
  assert.deepEqual(bounds, { start: 5, end: 10 });

  // Single-frame selection falls back to full project range
  const single = getEffectivePlaybackBounds(48, 6, 6);
  assert.deepEqual(single, { start: 1, end: 48 });

  // Loops within [5..10]
  const rangeLoop = advancePlaybackClock(10, 0, 100, 10, 48, true, 5, 10);
  assert.equal(rangeLoop.nextFrame, 5);
  assert.equal(rangeLoop.wrapped, true);

  // Huge delta (e.g., 5000ms after sleeping tab) is clamped to MAX_PLAYBACK_DELTA_MS (250ms)
  const clamped = advancePlaybackClock(1, 0, 5000, 10, 48, true);
  const expectedSteps = Math.floor(MAX_PLAYBACK_DELTA_MS / 100);
  assert.equal(clamped.nextFrame, 1 + expectedSteps);
});
