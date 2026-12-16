import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deleteLayerKeyframe,
  duplicateLayerKeyframe,
  evaluateCubicBezier,
  evaluateEasing,
  evaluateLayerTransformAtFrame,
  formatCubicBezier,
  getLayerKeyframedFrames,
  isValidEasingString,
  moveLayerKeyframe,
  setKeyframeEasing,
  setLayerKeyframe,
} from './keyframeEngine';
import { getActiveLayer } from './layerOps';
import { createProjectDocument } from './projectValidation';

function makeDoc() {
  return createProjectDocument({
    name: 'Keyframe Test',
    width: 640,
    height: 360,
    fps: 24,
    totalFrames: 24,
    backgroundColor: '#FFFFFF',
    backgroundTransparent: false,
  });
}

test('linear, hold, ease-in, ease-out, ease-in-out, and custom cubic-bezier solvers are exact', () => {
  assert.equal(evaluateEasing(0, 'linear'), 0);
  assert.equal(evaluateEasing(0.5, 'linear'), 0.5);
  assert.equal(evaluateEasing(1, 'linear'), 1);

  // Hold (step) keeps initial value until t === 1
  assert.equal(evaluateEasing(0, 'hold'), 0);
  assert.equal(evaluateEasing(0.99, 'hold'), 0);
  assert.equal(evaluateEasing(1, 'hold'), 1);

  // Ease-in is slower in first half (< 0.5 at t=0.5)
  assert.ok(evaluateEasing(0.5, 'ease-in') < 0.4);
  // Ease-out is faster in first half (> 0.5 at t=0.5)
  assert.ok(evaluateEasing(0.5, 'ease-out') > 0.6);
  // Symmetric ease-in-out passes exactly through 0.5 at t=0.5
  assert.ok(Math.abs(evaluateEasing(0.5, 'ease-in-out') - 0.5) < 1e-4);

  // Custom snappy cubic-bezier
  const snappy = evaluateCubicBezier(0.5, 0.22, 1, 0.36, 1);
  assert.ok(snappy > 0.85 && snappy < 1);
});

test('easing validator rejects malicious, malformed, or out-of-range strings', () => {
  assert.equal(isValidEasingString('linear'), true);
  assert.equal(isValidEasingString('hold'), true);
  assert.equal(isValidEasingString('cubic-bezier(0.25, 0.1, 0.25, 1)'), true);
  assert.equal(isValidEasingString(formatCubicBezier(0.2, 1.4, 0.8, 1)), true);

  assert.equal(isValidEasingString(''), false);
  assert.equal(isValidEasingString('javascript:alert(1)'), false);
  assert.equal(isValidEasingString('cubic-bezier(2, 0, 1, 1)'), false); // x1 > 1 invalid
  assert.equal(isValidEasingString('cubic-bezier(-0.5, 0, 1, 1)'), false); // x1 < 0 invalid
  assert.equal(isValidEasingString('cubic-bezier(0.2, 99, 0.8, 1)'), false); // y1 out of safe range
});

test('keyframe CRUD (add, evaluate, move, duplicate, easing update, delete) works cleanly', () => {
  let doc = makeDoc();
  const layerId = getActiveLayer(doc)!.id;

  doc = setLayerKeyframe(doc, layerId, 'positionX', 1, 0, 'linear');
  doc = setLayerKeyframe(doc, layerId, 'positionX', 11, 200, 'linear');
  doc = setLayerKeyframe(doc, layerId, 'rotation', 1, 0, 'hold');
  doc = setLayerKeyframe(doc, layerId, 'rotation', 11, 90, 'linear');

  const layer = getActiveLayer(doc)!;
  assert.deepEqual(getLayerKeyframedFrames(layer), [1, 11]);

  // Midpoint frame 6: positionX linearly at 100, rotation held at 0
  const mid = evaluateLayerTransformAtFrame(layer, 6);
  assert.equal(mid.hasKeyframes, true);
  assert.equal(Math.round(mid.positionX), 100);
  assert.equal(mid.rotation, 0);

  // Frame 11 reaches target values
  const end = evaluateLayerTransformAtFrame(layer, 11);
  assert.equal(end.positionX, 200);
  assert.equal(end.rotation, 90);

  // Change rotation easing at F1 to ease-in-out and re-evaluate F6
  doc = setKeyframeEasing(doc, layerId, 'rotation', 1, 'ease-in-out');
  const midEased = evaluateLayerTransformAtFrame(getActiveLayer(doc)!, 6);
  assert.ok(Math.abs(midEased.rotation - 45) < 0.2);

  // Move and duplicate keyframes
  doc = duplicateLayerKeyframe(doc, layerId, 'positionX', 11, 20);
  assert.deepEqual(getLayerKeyframedFrames(getActiveLayer(doc)!), [1, 11, 20]);

  doc = moveLayerKeyframe(doc, layerId, 'positionX', 20, 15);
  assert.deepEqual(getLayerKeyframedFrames(getActiveLayer(doc)!), [1, 11, 15]);

  doc = deleteLayerKeyframe(doc, layerId, 'positionX', 15);
  assert.deepEqual(getLayerKeyframedFrames(getActiveLayer(doc)!), [1, 11]);
});
