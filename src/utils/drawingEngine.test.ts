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
  createBrushPresetFromSettings,
  interpolateStrokeSegment,
  loadCustomBrushPresets,
  normalizePointerPressure,
  sampleQuadraticBezierCurve,
  saveCustomBrushPresets,
  smoothStrokePoint,
} from './drawingEngine';

test('clamps brush size, opacity, smoothing, hardness, and spacing safely', () => {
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
});

test('normalizes mouse vs stylus pressure and shapes pressure curves cleanly', () => {
  // Mouse always produces full pressure (1.0) even if browser reports 0.5
  assert.equal(normalizePointerPressure(0.5, 'mouse', true), 1);
  // Pen respects pressure within [0.15, 1]
  assert.equal(normalizePointerPressure(0.65, 'pen', true), 0.65);
  assert.equal(normalizePointerPressure(0.02, 'pen', true), 0.15);
  assert.equal(normalizePointerPressure(0.65, 'pen', false), 1);

  // Soft curve boosts mid pressure, firm curve requires stronger pressure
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

test('sampleQuadraticBezierCurve produces smooth curved arcs pulled toward control point', () => {
  const start = { x: 0, y: 0, pressure: 0.2 };
  const control = { x: 50, y: 100, pressure: 1.0 };
  const end = { x: 100, y: 0, pressure: 0.2 };

  const pts = sampleQuadraticBezierCurve(start, control, end, 4);
  assert.ok(pts.length >= 20);
  const mid = pts[Math.floor(pts.length / 2)]!;
  // At t=0.5, quadratic Bezier y = 0.25*0 + 0.5*100 + 0.25*0 = 50 (smooth arc, not flat line y=0)
  assert.ok(mid.y > 42 && mid.y <= 52, `Expected smooth apex near 50, got ${mid.y}`);
  assert.ok(mid.pressure > 0.5);
  assert.equal(pts[pts.length - 1]?.x, 100);
  assert.equal(pts[pts.length - 1]?.y, 0);
});

test('applies built-in brush presets and persists validated custom presets', () => {
  const airbrush = BUILT_IN_BRUSH_PRESETS.find((p) => p.id === 'preset-soft-airbrush')!;
  const applied = applyBrushPresetToSettings(DEFAULT_TOOL_SETTINGS, airbrush);
  assert.equal(applied.hardness, airbrush.hardness);
  assert.equal(applied.size, airbrush.size);
  assert.equal(applied.activePresetId, airbrush.id);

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
  assert.equal(reloaded[0]?.size, 3);
});
