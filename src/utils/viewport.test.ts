import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  canvasToScreen,
  centerViewport,
  clampZoom,
  computeActualSizeViewport,
  computeFitViewport,
  getRulerStep,
  normalizeRotationDeg,
  resetViewportOrientation,
  rotateViewport,
  screenToCanvas,
  stepZoom,
  toggleFlipViewportX,
  zoomAroundScreenPoint,
} from './viewport';

test('clamps viewport zoom within supported bounds and handles non-finite input', () => {
  assert.equal(clampZoom(0.001), MIN_ZOOM);
  assert.equal(clampZoom(99), MAX_ZOOM);
  assert.equal(clampZoom(Number.NaN), 1);
  assert.equal(clampZoom(2.5), 2.5);
});

test('computes fit-to-view and actual size viewports accurately', () => {
  const fit = computeFitViewport(1000, 600, 1920, 1080, 40, 22);
  // availW = 898, availH = 498 -> scale = min(898/1920, 498/1080) = 0.46111...
  assert.ok(fit.zoom > 0.45 && fit.zoom < 0.47);
  assert.equal(fit.panX, 0);
  assert.equal(fit.panY, 0);
  assert.equal(fit.rotationDeg, 0);
  assert.equal(fit.flippedX, false);

  const actual = computeActualSizeViewport();
  assert.deepEqual(actual, { zoom: 1, panX: 0, panY: 0, rotationDeg: 0, flippedX: false });
  assert.deepEqual(centerViewport({ zoom: 2, panX: 140, panY: -80 }), {
    zoom: 2,
    panX: 0,
    panY: 0,
  });
});

test('supports canvas rotation normalization, horizontal mirror flip, and orientation reset', () => {
  assert.equal(normalizeRotationDeg(375), 15);
  assert.equal(normalizeRotationDeg(-195), 165);
  assert.equal(normalizeRotationDeg(Number.NaN), 0);

  let vp = computeActualSizeViewport();
  vp = rotateViewport(vp, 30);
  assert.equal(vp.rotationDeg, 30);
  vp = toggleFlipViewportX(vp);
  assert.equal(vp.flippedX, true);
  vp = resetViewportOrientation(vp);
  assert.equal(vp.rotationDeg, 0);
  assert.equal(vp.flippedX, false);
});

test('screenToCanvas and canvasToScreen are exact inverses across zoom, pan, rotation, mirror flip, and rulers', () => {
  const viewports = [
    { zoom: 2.35, panX: -145, panY: 92, rotationDeg: 0, flippedX: false },
    { zoom: 1.4, panX: 48, panY: -65, rotationDeg: 35, flippedX: false },
    { zoom: 1.85, panX: -30, panY: 22, rotationDeg: -45, flippedX: true },
    { zoom: 0.65, panX: 110, panY: 85, rotationDeg: 180, flippedX: true },
  ];
  const vpW = 1120;
  const vpH = 740;
  const docW = 1920;
  const docH = 1080;
  const ruler = 22;

  const samples = [
    { x: 0, y: 0 },
    { x: 960, y: 540 },
    { x: 1920, y: 1080 },
    { x: 317.4, y: 812.9 },
  ];

  for (const vp of viewports) {
    for (const pt of samples) {
      const screen = canvasToScreen(pt.x, pt.y, vp, vpW, vpH, docW, docH, ruler);
      const back = screenToCanvas(screen.x, screen.y, vp, vpW, vpH, docW, docH, ruler);
      assert.ok(Math.abs(back.x - pt.x) < 1e-8);
      assert.ok(Math.abs(back.y - pt.y) < 1e-8);
    }
  }
});

test('zoomAroundScreenPoint keeps anchor document coordinate stationary even when rotated and mirrored', () => {
  const initial = { zoom: 0.75, panX: 35, panY: -20, rotationDeg: 30, flippedX: true };
  const vpW = 1024;
  const vpH = 680;
  const docW = 1280;
  const docH = 720;
  const ruler = 22;
  const cursorX = 640;
  const cursorY = 310;

  const before = screenToCanvas(cursorX, cursorY, initial, vpW, vpH, docW, docH, ruler);
  const zoomed = zoomAroundScreenPoint(initial, 3.0, cursorX, cursorY, vpW, vpH, docW, docH, ruler);
  const after = screenToCanvas(cursorX, cursorY, zoomed, vpW, vpH, docW, docH, ruler);

  assert.equal(zoomed.zoom, 3.0);
  assert.equal(zoomed.rotationDeg, 30);
  assert.equal(zoomed.flippedX, true);
  assert.ok(Math.abs(after.x - before.x) < 1e-8);
  assert.ok(Math.abs(after.y - before.y) < 1e-8);
});

test('stepZoom and getRulerStep return deterministic ergonomic values', () => {
  assert.ok(stepZoom(1, 'in') > 1);
  assert.ok(stepZoom(1, 'out') < 1);
  assert.ok(getRulerStep(8) < getRulerStep(0.5));
});
