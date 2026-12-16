import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUILT_IN_BRUSH_PRESETS,
  DEFAULT_TOOL_SETTINGS,
  applyBrushPresetToSettings,
  applyPressureCurve,
  clampBrushOpacity,
  clampBrushSize,
  clampHardness,
  clampSmoothing,
  clampSpacing,
  clampStringLength,
  clampTaperAmount,
  computeVelocityTaperPressure,
  createBrushPresetFromSettings,
  interpolateStrokeSegment,
  loadCustomBrushPresets,
  normalizePointerPressure,
  sampleQuadraticBezierCurve,
  saveCustomBrushPresets,
  smoothStrokePoint,
  stepPulledStringPoint,
} from './drawingEngine';

test('clamps brush size, opacity, smoothing, hardness, spacing, string length, and taper safely', () => {
  assert.equal(clampBrushSize(0), 1);
  assert.equal(clampBrushSize(999), 200);
  assert.equal(clampBrushSize(Number.NaN), 10);

  assert.equal(clampBrushOpacity(0), 0.05);
  assert.equal(clampBrushOpacity(2), 1);
  assert.equal(clampSmoothing(0.5), 0.5);
  assert.equal(clampHardness(-1), 0);
  assert.equal(clampHardness(2), 1);
  assert.equal(clampSpacing(0.001), 0.05);
  assert.equal(clampSpacing(5), 1);
  assert.equal(clampStringLength(1), 6);
  assert.equal(clampStringLength(500), 60);
  assert.equal(clampTaperAmount(-2), 0);
  assert.equal(clampTaperAmount(5), 1);
});

test('normalizes mouse vs stylus pressure and shapes pressure curves cleanly', () => {
  assert.equal(normalizePointerPressure(0.5, 'mouse', true), 1);
  assert.equal(normalizePointerPressure(0.65, 'pen', true), 0.65);
  assert.equal(normalizePointerPressure(0.02, 'pen', true), 0.15);
  assert.equal(normalizePointerPressure(0.65, 'pen', false), 1);

  const midSoft = applyPressureCurve(0.5, 'soft');
  const midLinear = applyPressureCurve(0.5, 'linear');
  const midFirm = applyPressureCurve(0.5, 'firm');
  assert.ok(midSoft > midLinear);
  assert.ok(midLinear > midFirm);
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

test('stepPulledStringPoint holds steady inside deadzone and glides cleanly once string goes taut', () => {
  const anchor = { x: 100, y: 100, pressure: 0.8 };
  const inside = stepPulledStringPoint(anchor, { x: 110, y: 105, pressure: 1 }, 20);
  assert.equal(inside.moved, false);
  assert.deepEqual(inside.point, anchor);

  const outside = stepPulledStringPoint(anchor, { x: 150, y: 100, pressure: 1 }, 20);
  assert.equal(outside.moved, true);
  // Distance is 50, stringLength is 20 -> brush glides to x = 130 (exactly 20px behind cursor)
  assert.ok(Math.abs(outside.point.x - 130) < 1e-6);
  assert.ok(Math.abs(outside.point.y - 100) < 1e-6);
});

test('computeVelocityTaperPressure produces tapered stroke entry and subtle speed thinning', () => {
  assert.equal(computeVelocityTaperPressure(1, 30, 1, 0), 1);
  const startP = computeVelocityTaperPressure(1, 2, 1, 0.75);
  const midSlowP = computeVelocityTaperPressure(1, 5, 8, 0.75);
  const fastFlickP = computeVelocityTaperPressure(1, 55, 8, 0.75);
  assert.ok(startP < midSlowP, 'Entry point should taper thinner than stroke body');
  assert.ok(fastFlickP < midSlowP, 'Fast flicks should taper thinner than slow strokes');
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

  const single = interpolateStrokeSegment(
    { x: 50, y: 50, pressure: 1 },
    { x: 50, y: 50, pressure: 1 },
    2,
  );
  assert.equal(single.length, 1);
  assert.equal(single[0]?.x, 50);
});

test('sampleQuadraticBezierCurve produces smooth curved arcs pulled toward control point', () => {
  const start = { x: 0, y: 0, pressure: 0.2 };
  const control = { x: 50, y: 100, pressure: 1.0 };
  const end = { x: 100, y: 0, pressure: 0.2 };

  const pts = sampleQuadraticBezierCurve(start, control, end, 4);
  assert.ok(pts.length >= 20);
  const mid = pts[Math.floor(pts.length / 2)]!;
  assert.ok(mid.y > 42 && mid.y <= 52, `Expected smooth apex near 50, got ${mid.y}`);
  assert.ok(mid.pressure > 0.5);
  assert.equal(pts[pts.length - 1]?.x, 100);
  assert.equal(pts[pts.length - 1]?.y, 0);
});

test('includes 8 studio brush presets (including Tapered G-Pen & Rough Blue Pencil) and persists custom presets', () => {
  assert.equal(BUILT_IN_BRUSH_PRESETS.length, 8);
  const gpen = BUILT_IN_BRUSH_PRESETS.find((p) => p.id === 'preset-tapered-gpen');
  assert.ok(gpen);
  assert.equal(gpen.stabilizerMode, 'pulled-string');

  const applied = applyBrushPresetToSettings(DEFAULT_TOOL_SETTINGS, gpen);
  assert.equal(applied.stabilizerMode, 'pulled-string');
  assert.equal(applied.stringLength, gpen.stringLength);
  assert.equal(applied.taperAmount, gpen.taperAmount);
  assert.equal(applied.activePresetId, gpen.id);

  const custom = createBrushPresetFromSettings('Fine Line Inker', {
    ...applied,
    size: 3,
    hardness: 0.96,
  });
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
  saveCustomBrushPresets([custom], storage);
  const reloaded = loadCustomBrushPresets(storage);
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0]?.name, 'Fine Line Inker');
  assert.equal(reloaded[0]?.stabilizerMode, 'pulled-string');
  assert.equal(reloaded[0]?.size, 3);
});
