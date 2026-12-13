import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createProjectDocument,
  formatTimecode,
  parseAndValidateProjectJson,
  sanitizeFileName,
  validateCreateProjectInput,
  validateProjectDocument,
  validateRelativeAssetPath,
} from './projectValidation';

test('creates a valid v1 project document with default scene and layer', () => {
  const doc = createProjectDocument({
    name: '  Walk Cycle Study  ',
    author: 'Lead Animator',
    description: '24fps rough pass',
    width: 1920,
    height: 1080,
    fps: 24,
    totalFrames: 48,
    backgroundColor: '#ffffff',
    backgroundTransparent: false,
  });

  assert.equal(doc.format, 'motionforge-project');
  assert.equal(doc.schemaVersion, 1);
  assert.equal(doc.metadata.name, 'Walk Cycle Study');
  assert.equal(doc.settings.backgroundColor, '#FFFFFF');
  assert.equal(doc.scenes.length, 1);
  assert.equal(doc.scenes[0]?.layers.length, 1);
  assert.equal(validateProjectDocument(doc).valid, true);
});

test('rejects invalid create project inputs cleanly', () => {
  const res = validateCreateProjectInput({
    name: '   ',
    width: 8,
    height: 99999,
    fps: 0,
    totalFrames: 0,
    backgroundColor: 'red',
    backgroundTransparent: false,
  });

  assert.equal(res.valid, false);
  assert.ok(res.errors.length >= 5);
});

test('rejects malformed JSON and unsupported schema versions safely', () => {
  const badJson = parseAndValidateProjectJson('{ not valid json');
  assert.equal(badJson.document, undefined);
  assert.equal(badJson.error?.code, 'MALFORMED_DOCUMENT');

  const doc = createProjectDocument({
    name: 'Future Doc',
    width: 1280,
    height: 720,
    fps: 24,
    totalFrames: 24,
    backgroundColor: '#FFFFFF',
    backgroundTransparent: false,
  });
  const futurePayload = JSON.stringify({ ...doc, schemaVersion: 99 });
  const unsupported = parseAndValidateProjectJson(futurePayload);
  assert.equal(unsupported.document, undefined);
  assert.equal(unsupported.error?.code, 'UNSUPPORTED_SCHEMA_VERSION');
});

test('blocks path traversal and absolute paths in asset references', () => {
  assert.equal(validateRelativeAssetPath('assets/raster/frame_001.png'), null);
  assert.notEqual(validateRelativeAssetPath('../secrets.txt'), null);
  assert.notEqual(validateRelativeAssetPath('assets/../../evil.png'), null);
  assert.notEqual(validateRelativeAssetPath('/etc/passwd'), null);
  assert.notEqual(validateRelativeAssetPath('C:\\Windows\\system.ini'), null);
  assert.notEqual(validateRelativeAssetPath('assets/bad\u0000name.png'), null);
});

test('rejects documents containing asset path traversal in manifest', () => {
  const doc = createProjectDocument({
    name: 'Traversal Test',
    width: 640,
    height: 480,
    fps: 12,
    totalFrames: 24,
    backgroundColor: '#FFFFFF',
    backgroundTransparent: true,
  });
  doc.assets.rasterAssets.push({
    id: 'asset_1',
    name: 'Frame 1',
    kind: 'raster',
    relativePath: '../../outside.png',
    mimeType: 'image/png',
    byteSize: 128,
    sha256: null,
  });

  const check = validateProjectDocument(doc);
  assert.equal(check.valid, false);
  assert.ok(check.errors.some((e) => e.includes('traversal')));
});

test('formats frame timecodes and sanitizes file names accurately', () => {
  assert.equal(formatTimecode(1, 24), '00:00:00');
  assert.equal(formatTimecode(25, 24), '00:01:00');
  assert.equal(formatTimecode(49, 24), '00:02:00');
  assert.equal(sanitizeFileName('My Scene / Shot #1!'), 'My_Scene_Shot_1');
  assert.equal(sanitizeFileName('   '), 'untitled_project');
});

test('rejects unsafe non-PNG data URLs embedded in cels', () => {
  const doc = createProjectDocument({
    name: 'Cel Security Check',
    width: 640,
    height: 480,
    fps: 12,
    totalFrames: 12,
    backgroundColor: '#FFFFFF',
    backgroundTransparent: false,
  });
  doc.scenes[0]!.layers[0]!.cels[0]!.imageDataUrl =
    'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+';

  const check = validateProjectDocument(doc);
  assert.equal(check.valid, false);
  assert.ok(check.errors.some((e) => e.includes('embedded image data')));
});
