import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeTransformedSelection,
  createFullCanvasSelection,
  createInitialTransform,
  createLassoSelection,
  createRectSelection,
  getTransformHandlePositions,
  hitTestTransformHandle,
  pointInSelection,
} from './selectionOps';

test('creates and clamps rectangular selections and rejects tiny accidental drags', () => {
  const tiny = createRectSelection({ x: 10, y: 10 }, { x: 11, y: 11 }, 640, 480);
  assert.equal(tiny, null);

  const rect = createRectSelection({ x: 200, y: 150 }, { x: -20, y: 50 }, 640, 480);
  assert.ok(rect);
  assert.deepEqual(rect.bounds, { x: 0, y: 50, width: 200, height: 100 });
  assert.equal(pointInSelection({ x: 50, y: 100 }, rect), true);
  assert.equal(pointInSelection({ x: 250, y: 100 }, rect), false);
});

test('creates freehand lasso selections with accurate polygon point-in-selection testing', () => {
  const triangle = createLassoSelection(
    [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 150, y: 200 },
    ],
    640,
    480,
  );
  assert.ok(triangle);
  assert.equal(triangle.kind, 'lasso');
  assert.equal(pointInSelection({ x: 150, y: 130 }, triangle), true);
  assert.equal(pointInSelection({ x: 105, y: 190 }, triangle), false);
});

test('computes transform handles, hit testing, rotation, and transformed selection bounds', () => {
  const sel = createRectSelection({ x: 100, y: 100 }, { x: 200, y: 200 }, 640, 480)!;
  const transform = createInitialTransform(sel);

  const handles = getTransformHandlePositions(transform, 1);
  assert.deepEqual(handles.nw, { x: 100, y: 100 });
  assert.deepEqual(handles.se, { x: 200, y: 200 });
  assert.equal(hitTestTransformHandle({ x: 150, y: 150 }, transform, 1), 'move');
  assert.equal(hitTestTransformHandle(handles.se, transform, 1), 'se');
  assert.equal(hitTestTransformHandle(handles.rotate, transform, 1), 'rotate');
  assert.equal(hitTestTransformHandle({ x: 10, y: 10 }, transform, 1), null);

  // Move + scale + rotate updates bounding selection cleanly
  const moved = { ...transform, offsetX: 50, offsetY: 20, scaleX: 1.5, scaleY: 1, rotationDeg: 45 };
  const nextSel = computeTransformedSelection(moved);
  assert.equal(nextSel.kind, 'lasso');
  assert.ok(nextSel.bounds.width > 100);

  const full = createFullCanvasSelection(1920, 1080);
  assert.deepEqual(full.bounds, { x: 0, y: 0, width: 1920, height: 1080 });
});
