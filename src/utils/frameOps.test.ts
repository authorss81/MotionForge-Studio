import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearCelImage,
  clearCelsInRange,
  createBlankCelAtFrame,
  deleteCelAtFrame,
  deleteCelsInRange,
  duplicateCelAtFrame,
  getCelAtFrame,
  jumpToFrame,
  normalizeFrameRange,
  setCelDuration,
  stepFrame,
  updateCelImage,
} from './frameOps';
import { getActiveLayer, getActiveScene } from './layerOps';
import { createProjectDocument, validateProjectDocument } from './projectValidation';

const SAMPLE_PNG_A = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const SAMPLE_PNG_B = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeDoc() {
  return createProjectDocument({
    name: 'Frame Test',
    width: 640,
    height: 480,
    fps: 12,
    totalFrames: 12,
    backgroundColor: '#FFFFFF',
    backgroundTransparent: false,
  });
}

test('maintains independent artwork across frames without clobbering adjacent frames', () => {
  let doc = makeDoc();
  const layerId = getActiveLayer(doc)!.id;

  // Draw on Frame 1
  doc = updateCelImage(doc, layerId, 1, SAMPLE_PNG_A);
  // Draw on Frame 2 (auto-creates cel at frame 2)
  doc = updateCelImage(doc, layerId, 2, SAMPLE_PNG_B);

  const layer = getActiveScene(doc).layers[0]!;
  assert.equal(getCelAtFrame(layer, 1)?.imageDataUrl, SAMPLE_PNG_A);
  assert.equal(getCelAtFrame(layer, 2)?.imageDataUrl, SAMPLE_PNG_B);
  assert.equal(getCelAtFrame(layer, 3), null);
  assert.equal(validateProjectDocument(doc).valid, true);
});

test('supports cel hold/exposure, splitting with blank cel, duplication, clearing, and deletion', () => {
  let doc = makeDoc();
  const layerId = getActiveLayer(doc)!.id;

  doc = updateCelImage(doc, layerId, 1, SAMPLE_PNG_A);
  // Extend Frame 1 cel to 3 frames (frames 1..3)
  doc = setCelDuration(doc, layerId, 1, { delta: 2 });
  let layer = getActiveScene(doc).layers[0]!;
  assert.equal(getCelAtFrame(layer, 1)?.durationFrames, 3);
  assert.equal(getCelAtFrame(layer, 3)?.imageDataUrl, SAMPLE_PNG_A);

  // Inserting blank cel at frame 2 splits frame 1 cleanly to duration 1
  doc = createBlankCelAtFrame(doc, layerId, 2);
  layer = getActiveScene(doc).layers[0]!;
  assert.equal(getCelAtFrame(layer, 1)?.durationFrames, 1);
  assert.equal(getCelAtFrame(layer, 2)?.imageDataUrl, null);

  // Duplicate Frame 1 cel creates independent copy at frame 2 (shifting blank cel right)
  doc = duplicateCelAtFrame(doc, layerId, 1);
  layer = getActiveScene(doc).layers[0]!;
  assert.equal(getCelAtFrame(layer, 1)?.imageDataUrl, SAMPLE_PNG_A);
  assert.equal(getCelAtFrame(layer, 2)?.imageDataUrl, SAMPLE_PNG_A);
  assert.notEqual(getCelAtFrame(layer, 1)?.id, getCelAtFrame(layer, 2)?.id);

  // Clearing frame 2 never affects frame 1
  doc = clearCelImage(doc, layerId, 2);
  layer = getActiveScene(doc).layers[0]!;
  assert.equal(getCelAtFrame(layer, 1)?.imageDataUrl, SAMPLE_PNG_A);
  assert.equal(getCelAtFrame(layer, 2)?.imageDataUrl, null);

  // Deleting cel at frame 2 removes it cleanly
  doc = deleteCelAtFrame(doc, layerId, 2);
  layer = getActiveScene(doc).layers[0]!;
  assert.equal(getCelAtFrame(layer, 2), null);
  assert.equal(validateProjectDocument(doc).valid, true);
});

test('rejects non-PNG data URLs and clamps frame stepping within bounds', () => {
  const doc = makeDoc();
  const layerId = getActiveLayer(doc)!.id;

  assert.throws(() =>
    updateCelImage(doc, layerId, 1, 'data:image/svg+xml;base64,PHN2Zz4='),
  );
  assert.throws(() => updateCelImage(doc, layerId, 1, 'javascript:alert(1)'));

  const steppedBack = stepFrame(doc, -5);
  assert.equal(steppedBack.timeline.currentFrame, 1);

  const steppedForward = stepFrame(doc, 999);
  assert.equal(steppedForward.timeline.currentFrame, 12);
});

test('supports Phase 9 frame range selection, jumping, range clear, and range delete', () => {
  let doc = makeDoc();
  const layerId = getActiveLayer(doc)!.id;

  assert.deepEqual(normalizeFrameRange(8, 3, 12), { start: 3, end: 8 });
  assert.equal(jumpToFrame(doc, 9).timeline.currentFrame, 9);
  assert.equal(jumpToFrame(doc, 999).timeline.currentFrame, 12);

  doc = updateCelImage(doc, layerId, 1, SAMPLE_PNG_A);
  doc = updateCelImage(doc, layerId, 3, SAMPLE_PNG_B);
  doc = updateCelImage(doc, layerId, 5, SAMPLE_PNG_A);

  // Clear frames 2..4 only clears cel at frame 3
  doc = clearCelsInRange(doc, layerId, 2, 4);
  let layer = getActiveScene(doc).layers[0]!;
  assert.equal(getCelAtFrame(layer, 1)?.imageDataUrl, SAMPLE_PNG_A);
  assert.equal(getCelAtFrame(layer, 3)?.imageDataUrl, null);
  assert.equal(getCelAtFrame(layer, 5)?.imageDataUrl, SAMPLE_PNG_A);

  // Delete frames 3..5 removes cels at 3 and 5 while keeping frame 1
  doc = deleteCelsInRange(doc, layerId, 3, 5);
  layer = getActiveScene(doc).layers[0]!;
  assert.equal(getCelAtFrame(layer, 1)?.imageDataUrl, SAMPLE_PNG_A);
  assert.equal(getCelAtFrame(layer, 3), null);
  assert.equal(getCelAtFrame(layer, 5), null);
});
