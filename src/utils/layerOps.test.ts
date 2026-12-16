import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addRasterLayer,
  canEditLayer,
  deleteLayer,
  duplicateLayer,
  getActiveLayer,
  getActiveScene,
  renameLayer,
  reorderLayer,
  setLayerBlendMode,
  setLayerColorTag,
  setLayerOpacity,
  toggleLayerAlphaLock,
  toggleLayerLock,
  toggleLayerVisibility,
} from './layerOps';
import { createProjectDocument, validateProjectDocument } from './projectValidation';

function makeSampleDoc() {
  return createProjectDocument({
    name: 'Layer Test',
    width: 1280,
    height: 720,
    fps: 24,
    totalFrames: 24,
    backgroundColor: '#FFFFFF',
    backgroundTransparent: false,
  });
}

test('adds, renames, reorders, duplicates, and deletes layers while keeping document valid', () => {
  let doc = makeSampleDoc();
  const initialLayerId = getActiveLayer(doc)?.id;
  assert.ok(initialLayerId);

  const blockedDelete = deleteLayer(doc, initialLayerId);
  assert.equal(getActiveScene(blockedDelete).layers.length, 1);

  doc = addRasterLayer(doc, 'Ink Lineart');
  assert.equal(getActiveScene(doc).layers.length, 2);
  const inkLayer = getActiveLayer(doc);
  assert.equal(inkLayer?.name, 'Ink Lineart');

  doc = reorderLayer(doc, inkLayer!.id, 'down');
  assert.equal(getActiveScene(doc).layers[0]?.id, inkLayer!.id);
  assert.equal(getActiveScene(doc).layers[1]?.id, initialLayerId);

  doc = renameLayer(doc, inkLayer!.id, 'Clean Ink');
  doc = setLayerOpacity(doc, inkLayer!.id, 0.75);
  const updatedInk = getActiveScene(doc).layers[0];
  assert.equal(updatedInk?.name, 'Clean Ink');
  assert.equal(updatedInk?.opacity, 0.75);

  doc = duplicateLayer(doc, inkLayer!.id);
  assert.equal(getActiveScene(doc).layers.length, 3);
  assert.equal(validateProjectDocument(doc).valid, true);

  const activeCopyId = doc.timeline.activeLayerId!;
  doc = deleteLayer(doc, activeCopyId);
  assert.equal(getActiveScene(doc).layers.length, 2);
  assert.notEqual(doc.timeline.activeLayerId, activeCopyId);
  assert.equal(validateProjectDocument(doc).valid, true);
});

test('supports Blend Modes, Alpha Lock, and Color Tags cleanly with hex validation', () => {
  let doc = makeSampleDoc();
  const layerId = getActiveLayer(doc)!.id;

  doc = setLayerBlendMode(doc, layerId, 'multiply');
  assert.equal(getActiveLayer(doc)?.blendMode, 'multiply');

  doc = toggleLayerAlphaLock(doc, layerId);
  assert.equal(getActiveLayer(doc)?.alphaLock, true);
  doc = toggleLayerAlphaLock(doc, layerId);
  assert.equal(getActiveLayer(doc)?.alphaLock, false);

  doc = setLayerColorTag(doc, layerId, '#4A82F5');
  assert.equal(getActiveLayer(doc)?.colorTag, '#4A82F5');
  // Malicious or invalid tag string is ignored / cleared safely
  doc = setLayerColorTag(doc, layerId, 'javascript:alert(1)');
  assert.equal(getActiveLayer(doc)?.colorTag, null);
  assert.equal(validateProjectDocument(doc).valid, true);
});

test('enforces visibility and lock rules against drawing edits', () => {
  let doc = makeSampleDoc();
  const layerId = getActiveLayer(doc)!.id;

  assert.equal(canEditLayer(getActiveLayer(doc)).editable, true);

  doc = toggleLayerLock(doc, layerId);
  const lockedRes = canEditLayer(getActiveLayer(doc));
  assert.equal(lockedRes.editable, false);
  assert.ok(lockedRes.reason?.includes('locked'));

  doc = toggleLayerLock(doc, layerId);
  doc = toggleLayerVisibility(doc, layerId);
  const hiddenRes = canEditLayer(getActiveLayer(doc));
  assert.equal(hiddenRes.editable, false);
  assert.ok(hiddenRes.reason?.includes('hidden'));
});
