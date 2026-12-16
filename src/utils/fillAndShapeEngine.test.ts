import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRegularPolygonVertices,
  clampFillExpand,
  clampFillTolerance,
  clampGapClose,
  constrainShapeEndPoint,
  floodFillRgbaBuffer,
} from './fillAndShapeEngine';

function createBlankBuffer(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4);
}

function setPixel(
  buf: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number,
): void {
  const i = (y * width + x) * 4;
  buf[i] = r;
  buf[i + 1] = g;
  buf[i + 2] = b;
  buf[i + 3] = a;
}

function getPixel(buf: Uint8ClampedArray, width: number, x: number, y: number): [number, number, number, number] {
  const i = (y * width + x) * 4;
  return [buf[i] ?? 0, buf[i + 1] ?? 0, buf[i + 2] ?? 0, buf[i + 3] ?? 0];
}

function drawBoxOutline(
  buf: Uint8ClampedArray,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  gapOnRightEdge = 0,
): void {
  const midY = Math.floor((y0 + y1) / 2);
  const gapHalf = Math.floor(gapOnRightEdge / 2);
  for (let x = x0; x <= x1; x += 1) {
    setPixel(buf, width, x, y0, 20, 20, 20, 255);
    setPixel(buf, width, x, y1, 20, 20, 20, 255);
  }
  for (let y = y0; y <= y1; y += 1) {
    setPixel(buf, width, x0, y, 20, 20, 20, 255);
    const inGap = gapOnRightEdge > 0 && y >= midY - gapHalf && y < midY - gapHalf + gapOnRightEdge;
    if (!inGap) {
      setPixel(buf, width, x1, y, 20, 20, 20, 255);
    }
  }
}

test('contiguous flood fill fills enclosed zone cleanly without leaking outside', () => {
  const w = 32;
  const h = 32;
  const buf = createBlankBuffer(w, h);
  drawBoxOutline(buf, w, 6, 6, 22, 22, 0);

  const res = floodFillRgbaBuffer(buf, {
    width: w,
    height: h,
    seedX: 14,
    seedY: 14,
    fillHex: '#FF4020',
    fillOpacity: 1,
    tolerance: 20,
    gapClose: 0,
    expandPx: 0,
  });

  assert.equal(res.changed, true);
  assert.equal(res.filledPixels, 15 * 15);
  assert.deepEqual(getPixel(buf, w, 14, 14), [255, 64, 32, 255]);
  // Outside pixel remains completely untouched
  assert.deepEqual(getPixel(buf, w, 2, 2), [0, 0, 0, 0]);
  // Outline remains intact
  assert.deepEqual(getPixel(buf, w, 6, 6), [20, 20, 20, 255]);
});

test('smart Gap Closing seals small hand-drawn lineart gaps and prevents leaks', () => {
  const w = 48;
  const h = 48;
  // First verify WITHOUT gap closing it leaks outside the 4px opening
  const leakyBuf = createBlankBuffer(w, h);
  drawBoxOutline(leakyBuf, w, 10, 10, 34, 34, 4);
  floodFillRgbaBuffer(leakyBuf, {
    width: w,
    height: h,
    seedX: 22,
    seedY: 22,
    fillHex: '#3366FF',
    fillOpacity: 1,
    tolerance: 20,
    gapClose: 0,
    expandPx: 0,
  });
  assert.deepEqual(getPixel(leakyBuf, w, 2, 2), [51, 102, 255, 255]);

  // Now WITH gapClose = 6px, the 4px opening is sealed cleanly!
  const sealedBuf = createBlankBuffer(w, h);
  drawBoxOutline(sealedBuf, w, 10, 10, 34, 34, 4);
  const res = floodFillRgbaBuffer(sealedBuf, {
    width: w,
    height: h,
    seedX: 22,
    seedY: 22,
    fillHex: '#3366FF',
    fillOpacity: 1,
    tolerance: 20,
    gapClose: 6,
    expandPx: 0,
  });

  assert.equal(res.changed, true);
  assert.deepEqual(getPixel(sealedBuf, w, 22, 22), [51, 102, 255, 255]);
  // Exterior stayed completely un-leaked!
  assert.deepEqual(getPixel(sealedBuf, w, 2, 2), [0, 0, 0, 0]);
});

test('Reference Layer fill paints active Color layer using separate Line Art reference buffer', () => {
  const w = 32;
  const h = 32;
  const lineArtRef = createBlankBuffer(w, h);
  drawBoxOutline(lineArtRef, w, 6, 6, 20, 20, 0);

  const colorLayer = createBlankBuffer(w, h);
  const res = floodFillRgbaBuffer(colorLayer, {
    width: w,
    height: h,
    seedX: 12,
    seedY: 12,
    fillHex: '#E5A93B',
    fillOpacity: 1,
    tolerance: 24,
    gapClose: 0,
    expandPx: 1, // +1px expand eliminates anti-aliasing white halo under lineart!
    referenceRgba: lineArtRef,
  });

  assert.equal(res.changed, true);
  // Interior of color layer is painted
  assert.deepEqual(getPixel(colorLayer, w, 12, 12), [229, 169, 59, 255]);
  // +1px expand tucks neatly under the lineart pixel on the color layer
  assert.deepEqual(getPixel(colorLayer, w, 6, 12), [229, 169, 59, 255]);
  // Outside the expanded border remains transparent
  assert.deepEqual(getPixel(colorLayer, w, 2, 2), [0, 0, 0, 0]);
  // Reference line art buffer was never mutated
  assert.deepEqual(getPixel(lineArtRef, w, 12, 12), [0, 0, 0, 0]);
});

test('flood fill honors Alpha Lock and rejects out-of-bounds or malformed inputs safely', () => {
  const w = 16;
  const h = 16;
  const buf = createBlankBuffer(w, h);
  // Out-of-bounds seed safely no-ops
  const oob = floodFillRgbaBuffer(buf, {
    width: w,
    height: h,
    seedX: -5,
    seedY: 100,
    fillHex: '#FF0000',
    fillOpacity: 1,
    tolerance: 10,
    gapClose: 0,
    expandPx: 0,
  });
  assert.equal(oob.changed, false);

  // Alpha lock on completely transparent buffer paints 0 pixels
  const lockedRes = floodFillRgbaBuffer(buf, {
    width: w,
    height: h,
    seedX: 4,
    seedY: 4,
    fillHex: '#FF0000',
    fillOpacity: 1,
    tolerance: 10,
    gapClose: 0,
    expandPx: 0,
    alphaLock: true,
  });
  assert.equal(lockedRes.changed, false);

  // Clamping guards NaN/Infinity
  assert.equal(clampFillTolerance(Number.NaN), 28);
  assert.equal(clampGapClose(999), 24);
  assert.equal(clampFillExpand(-99), -3);
});

test('geometric shape Shift-constrain and polygon vertex generation are exact', () => {
  const squareEnd = constrainShapeEndPoint({ x: 10, y: 20 }, { x: 60, y: 40 }, 'rect', true);
  assert.deepEqual(squareEnd, { x: 60, y: 70 });

  const horizLine = constrainShapeEndPoint({ x: 0, y: 0 }, { x: 100, y: 4 }, 'line', true);
  assert.equal(Math.round(horizLine.y), 0);

  const hex = buildRegularPolygonVertices({ x: 0, y: 0 }, { x: 100, y: 100 }, 6);
  assert.equal(hex.length, 6);
  // Top vertex should sit at (50, 0)
  assert.equal(Math.round(hex[0]!.x), 50);
  assert.equal(Math.round(hex[0]!.y), 0);
});
