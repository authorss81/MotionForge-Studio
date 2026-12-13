import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ONION_SKIN_SETTINGS,
  clampOnionSkinSettings,
  computeOnionSkinEntries,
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

test('clamps onion skin bounds at frame 1 and totalFrames and rejects invalid hex colors', () => {
  const settings = clampOnionSkinSettings({
    enabled: true,
    prevFrames: 99,
    nextFrames: -4,
    baseOpacity: 9.5,
    prevColor: 'javascript:alert(1)',
    nextColor: '#2E9E5B',
  });

  assert.equal(settings.prevFrames, 3);
  assert.equal(settings.nextFrames, 0);
  assert.equal(settings.baseOpacity, 0.8);
  assert.equal(settings.prevColor, DEFAULT_ONION_SKIN_SETTINGS.prevColor);

  const atStart = computeOnionSkinEntries(1, 12, { ...settings, prevFrames: 2, nextFrames: 1 });
  assert.equal(atStart.length, 1);
  assert.equal(atStart[0]?.frame, 2);

  const atEnd = computeOnionSkinEntries(12, 12, { ...settings, prevFrames: 2, nextFrames: 2 });
  assert.equal(atEnd.length, 2);
  assert.equal(atEnd[0]?.frame, 10);
  assert.equal(atEnd[1]?.frame, 11);
});
