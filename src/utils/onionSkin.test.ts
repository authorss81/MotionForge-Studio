import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ONION_SKIN_SETTINGS,
  MAX_ONION_FRAMES,
  clampOnionSkinSettings,
  computeOnionSkinEntries,
  getOnionSkinFrameIndicators,
} from './onionSkin';

test('returns empty entries when onion skinning is disabled or single-frame', () => {
  assert.deepEqual(computeOnionSkinEntries(5, 24, DEFAULT_ONION_SKIN_SETTINGS), []);
  assert.deepEqual(
    computeOnionSkinEntries(1, 1, { ...DEFAULT_ONION_SKIN_SETTINGS, enabled: true }),
    [],
  );
});

test('computes deterministic previous and next onion skin entries with opacity falloff', () => {
  const settings = clampOnionSkinSettings({
    enabled: true,
    prevFrames: 2,
    nextFrames: 2,
    baseOpacity: 0.4,
    prevColor: '#3B78FF',
    nextColor: '#2E9E5B',
    loopWrap: false,
  });

  const entries = computeOnionSkinEntries(5, 24, settings);
  assert.equal(entries.length, 4);

  // Farther frames come before closer frames so nearer frames render on top
  assert.equal(entries[0]?.frame, 3);
  assert.equal(entries[0]?.direction, 'prev');
  assert.equal(entries[1]?.frame, 4);
  assert.equal(entries[1]?.direction, 'prev');
  assert.ok((entries[1]?.opacity ?? 0) > (entries[0]?.opacity ?? 0));

  assert.equal(entries[2]?.frame, 7);
  assert.equal(entries[2]?.direction, 'next');
  assert.equal(entries[3]?.frame, 6);
  assert.equal(entries[3]?.direction, 'next');
  assert.ok((entries[3]?.opacity ?? 0) > (entries[2]?.opacity ?? 0));
});

test('clamps onion skin up to 5 frames, rejects invalid hex colors, and honors loopWrap toggle', () => {
  const settings = clampOnionSkinSettings({
    enabled: true,
    prevFrames: 99,
    nextFrames: -4,
    baseOpacity: 9.5,
    prevColor: 'javascript:alert(1)',
    nextColor: '#2E9E5B',
    loopWrap: false,
  });

  assert.equal(settings.prevFrames, MAX_ONION_FRAMES);
  assert.equal(settings.prevFrames, 5);
  assert.equal(settings.nextFrames, 0);
  assert.equal(settings.baseOpacity, 0.85);
  assert.equal(settings.prevColor, DEFAULT_ONION_SKIN_SETTINGS.prevColor);

  // Without loopWrap, frame 1 has no previous ghosts
  const noWrapStart = computeOnionSkinEntries(1, 12, { ...settings, prevFrames: 2, nextFrames: 1, loopWrap: false });
  assert.equal(noWrapStart.length, 1);
  assert.equal(noWrapStart[0]?.frame, 2);

  // With loopWrap enabled, frame 1 wraps backward to frame 12 & 11 for seamless walk cycles!
  const wrappedStart = computeOnionSkinEntries(1, 12, { ...settings, prevFrames: 2, nextFrames: 1, loopWrap: true });
  assert.equal(wrappedStart.length, 3);
  assert.equal(wrappedStart[0]?.frame, 11);
  assert.equal(wrappedStart[1]?.frame, 12);
  assert.equal(wrappedStart[2]?.frame, 2);

  // Loop-range wrap stays inside custom selection bounds (e.g., frames 4..8)
  const rangedWrap = computeOnionSkinEntries(
    4,
    24,
    { ...settings, prevFrames: 1, nextFrames: 1, loopWrap: true },
    { start: 4, end: 8 },
  );
  assert.deepEqual(
    rangedWrap.map((e) => e.frame),
    [8, 5],
  );

  // Timeline ruler indicators map matches computed onion skin frames
  const indicators = getOnionSkinFrameIndicators(4, 24, { ...settings, prevFrames: 1, nextFrames: 1, loopWrap: true }, { start: 4, end: 8 });
  assert.equal(indicators.get(8), 'prev');
  assert.equal(indicators.get(5), 'next');
});
