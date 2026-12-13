import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampBrushOpacity,
  clampBrushSize,
  clampSmoothing,
  interpolateStrokeSegment,
  normalizePointerPressure,
  smoothStrokePoint,
} from './drawingEngine';

test('clamps brush size, opacity, and smoothing safely', () => {
  assert.equal(clampBrushSize(0), 1);
  assert.equal(clampBrushSize(999), 200);
  assert.equal(clampBrushSize(Number.NaN), 10);

  assert.equal(clampBrushOpacity(0), 0.05);
  assert.equal(clampBrushOpacity(2), 1);
  assert.equal(clampBrushSmoothingCheck(0.5), 0.5);
});

function clampBrushSmoothingCheck(v: number): number {
  return clampSmoothing(v);
}

test('normalizes mouse vs stylus pressure cleanly', () => {
  // Mouse always produces full pressure (1.0) even if browser reports 0.5
  assert.equal(normalizePointerPressure(0.5, 'mouse', true), 1);
  // Pen respects pressure within [0.15, 1]
  assert.equal(normalizePointerPressure(0.65, 'pen', true), 0.65);
  assert.equal(normalizePointerPressure(0.02, 'pen', true), 0.15);
  assert.equal(normalizePointerPressure(0.65, 'pen', false), 1);
});

test('smoothStrokePoint interpolates deterministically without overshooting', () => {
  const prev = { x: 10, y: 20, pressure: 0.5 };
  const target = { x: 30, y: 40, pressure: 1.0 };

  const noSmooth = smoothStrokePoint(prev, target, 0);
  assert.deepEqual(noSmooth, target);

  const halfSmooth = smoothStrokePoint(prev, target, 0.5);
  assert.equal(halfSmooth.x, 20);
  assert.equal(halfSmooth.y, 30);
  assert.equal(halfSmooth.pressure, 0.75);
});

test('interpolateStrokeSegment fills fast pointer jumps with densely spaced dabs', () => {
  const pts = interpolateStrokeSegment(
    { x: 0, y: 0, pressure: 0.4 },
    { x: 100, y: 0, pressure: 1.0 },
    4,
  );
  assert.equal(pts.length, 25);
  assert.equal(pts[pts.length - 1]?.x, 100);
  assert.equal(pts[pts.length - 1]?.pressure, 1.0);

  // Zero-distance segment returns single point cleanly without NaN
  const single = interpolateStrokeSegment(
    { x: 50, y: 50, pressure: 1 },
    { x: 50, y: 50, pressure: 1 },
    2,
  );
  assert.equal(single.length, 1);
  assert.equal(single[0]?.x, 50);
});
