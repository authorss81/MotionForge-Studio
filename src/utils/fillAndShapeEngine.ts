import { hexToRgb } from './colorSystem';
import type { Point2D } from './selectionOps';

export type FillSourceMode = 'active' | 'reference' | 'all-visible';

export interface FillSettings {
  tolerance: number;
  gapClose: number;
  expandPx: number;
  source: FillSourceMode;
  dragFill: boolean;
}

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'polygon';
export type ShapeStyleMode = 'stroke' | 'fill' | 'both';

export interface ShapeSettings {
  kind: ShapeKind;
  style: ShapeStyleMode;
  strokeWidth: number;
  polygonSides: number;
  fillColor: string;
}

export const MIN_FILL_TOLERANCE = 0;
export const MAX_FILL_TOLERANCE = 128;
export const MIN_GAP_CLOSE = 0;
export const MAX_GAP_CLOSE = 24;
export const MIN_FILL_EXPAND = -3;
export const MAX_FILL_EXPAND = 4;
export const MAX_FLOOD_FILL_PIXELS = 8192 * 8192;

export const MIN_SHAPE_STROKE = 1;
export const MAX_SHAPE_STROKE = 120;
export const MIN_POLYGON_SIDES = 3;
export const MAX_POLYGON_SIDES = 12;

export const DEFAULT_FILL_SETTINGS: FillSettings = {
  tolerance: 28,
  gapClose: 4,
  expandPx: 1,
  source: 'reference',
  dragFill: true,
};

export const DEFAULT_SHAPE_SETTINGS: ShapeSettings = {
  kind: 'rect',
  style: 'both',
  strokeWidth: 4,
  polygonSides: 6,
  fillColor: '#4A82F5',
};

export function clampFillTolerance(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_FILL_SETTINGS.tolerance;
  return Math.round(Math.min(MAX_FILL_TOLERANCE, Math.max(MIN_FILL_TOLERANCE, value)));
}

export function clampGapClose(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_FILL_SETTINGS.gapClose;
  return Math.round(Math.min(MAX_GAP_CLOSE, Math.max(MIN_GAP_CLOSE, value)));
}

export function clampFillExpand(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_FILL_SETTINGS.expandPx;
  return Math.round(Math.min(MAX_FILL_EXPAND, Math.max(MIN_FILL_EXPAND, value)));
}

export function clampShapeStrokeWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SHAPE_SETTINGS.strokeWidth;
  return Math.round(Math.min(MAX_SHAPE_STROKE, Math.max(MIN_SHAPE_STROKE, value)));
}

export function clampPolygonSides(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SHAPE_SETTINGS.polygonSides;
  return Math.round(Math.min(MAX_POLYGON_SIDES, Math.max(MIN_POLYGON_SIDES, value)));
}

function colorMatchesSeed(
  buf: Uint8ClampedArray,
  idx4: number,
  sr: number,
  sg: number,
  sb: number,
  sa: number,
  tolerance: number,
): boolean {
  const dr = Math.abs((buf[idx4] ?? 0) - sr);
  const dg = Math.abs((buf[idx4 + 1] ?? 0) - sg);
  const db = Math.abs((buf[idx4 + 2] ?? 0) - sb);
  const da = Math.abs((buf[idx4 + 3] ?? 0) - sa);
  return dr <= tolerance && dg <= tolerance && db <= tolerance && da <= tolerance;
}

/**
 * Separable O(W*H) binary mask dilation using Chebyshev box radius r.
 * Uses sliding window counts so runtime is strictly independent of radius.
 */
function dilateBinaryMask(
  src: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  if (radius <= 0) {
    return src;
  }
  const tmp = new Uint8Array(width * height);
  const dst = new Uint8Array(width * height);

  // Horizontal pass
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    let count = 0;
    const initEnd = Math.min(width - 1, radius);
    for (let x = 0; x <= initEnd; x += 1) {
      count += src[rowOff + x]!;
    }
    for (let x = 0; x < width; x += 1) {
      tmp[rowOff + x] = count > 0 ? 1 : 0;
      const outX = x - radius;
      if (outX >= 0) {
        count -= src[rowOff + outX]!;
      }
      const inX = x + radius + 1;
      if (inX < width) {
        count += src[rowOff + inX]!;
      }
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x += 1) {
    let count = 0;
    const initEnd = Math.min(height - 1, radius);
    for (let y = 0; y <= initEnd; y += 1) {
      count += tmp[y * width + x]!;
    }
    for (let y = 0; y < height; y += 1) {
      dst[y * width + x] = count > 0 ? 1 : 0;
      const outY = y - radius;
      if (outY >= 0) {
        count -= tmp[outY * width + x]!;
      }
      const inY = y + radius + 1;
      if (inY < height) {
        count += tmp[inY * width + x]!;
      }
    }
  }

  return dst;
}

/**
 * Separable O(W*H) binary mask erosion using Chebyshev box radius r.
 */
function erodeBinaryMask(
  src: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  if (radius <= 0) {
    return src;
  }
  const inverted = new Uint8Array(width * height);
  for (let i = 0; i < src.length; i += 1) {
    inverted[i] = src[i] === 1 ? 0 : 1;
  }
  const dilatedInv = dilateBinaryMask(inverted, width, height, radius);
  const dst = new Uint8Array(width * height);
  for (let i = 0; i < dst.length; i += 1) {
    dst[i] = dilatedInv[i] === 1 ? 0 : 1;
  }
  return dst;
}

/**
 * Non-recursive iterative scanline flood fill on a binary fillable mask (1 = fillable, 0 = barrier).
 * Zero recursion guarantees stack safety even on 8K canvases.
 */
function scanlineFloodFillMask(
  fillable: Uint8Array,
  width: number,
  height: number,
  seedX: number,
  seedY: number,
): { filled: Uint8Array; pixelCount: number } {
  const filled = new Uint8Array(width * height);
  const startIdx = seedY * width + seedX;
  if (fillable[startIdx] !== 1) {
    return { filled, pixelCount: 0 };
  }

  // Dynamic typed stack storing encoded (y * width + x) spans; capped safely
  let stackCap = Math.max(1024, Math.min(width * height, 65536));
  let stack = new Int32Array(stackCap);
  let sp = 0;

  const push = (x: number, y: number) => {
    if (sp + 2 > stackCap) {
      const nextCap = Math.min(width * height * 2 + 1024, stackCap * 2);
      const next = new Int32Array(nextCap);
      next.set(stack);
      stack = next;
      stackCap = nextCap;
    }
    stack[sp++] = x;
    stack[sp++] = y;
  };

  push(seedX, seedY);
  let pixelCount = 0;

  while (sp > 0) {
    const y = stack[--sp]!;
    const x = stack[--sp]!;
    const rowOff = y * width;

    if (filled[rowOff + x] === 1 || fillable[rowOff + x] !== 1) {
      continue;
    }

    let left = x;
    while (left > 0 && fillable[rowOff + left - 1] === 1 && filled[rowOff + left - 1] === 0) {
      left -= 1;
    }
    let right = x;
    while (
      right + 1 < width &&
      fillable[rowOff + right + 1] === 1 &&
      filled[rowOff + right + 1] === 0
    ) {
      right += 1;
    }

    let spanAbove = false;
    let spanBelow = false;

    for (let cx = left; cx <= right; cx += 1) {
      filled[rowOff + cx] = 1;
      pixelCount += 1;

      if (y > 0) {
        const upIdx = rowOff - width + cx;
        const canUp = fillable[upIdx] === 1 && filled[upIdx] === 0;
        if (!spanAbove && canUp) {
          push(cx, y - 1);
          spanAbove = true;
        } else if (spanAbove && !canUp) {
          spanAbove = false;
        }
      }

      if (y + 1 < height) {
        const downIdx = rowOff + width + cx;
        const canDown = fillable[downIdx] === 1 && filled[downIdx] === 0;
        if (!spanBelow && canDown) {
          push(cx, y + 1);
          spanBelow = true;
        } else if (spanBelow && !canDown) {
          spanBelow = false;
        }
      }
    }
  }

  return { filled, pixelCount };
}

export interface FloodFillOptions {
  width: number;
  height: number;
  seedX: number;
  seedY: number;
  fillHex: string;
  fillOpacity: number;
  tolerance: number;
  gapClose: number;
  expandPx: number;
  alphaLock?: boolean;
  /** Optional reference RGBA buffer (e.g. from Reference layers or all visible layers). */
  referenceRgba?: Uint8ClampedArray | null;
}

export interface FloodFillResult {
  changed: boolean;
  filledPixels: number;
}

/**
 * Industry-grade Smart Gap-Closing Contiguous Flood Fill:
 * - Iterative scanline algorithm (zero recursion / zero stack-overflow risk)
 * - Reference Layer boundary sampling (color below line art cleanly)
 * - Morphological Gap Closing (bridges hand-drawn lineart gaps up to 24px without leaking)
 * - Expand / Contract (-3..+4px) to eliminate anti-aliasing white halos around ink lines
 * - Alpha Lock compliance
 */
export function floodFillRgbaBuffer(
  targetRgba: Uint8ClampedArray,
  options: FloodFillOptions,
): FloodFillResult {
  const { width, height } = options;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > MAX_FLOOD_FILL_PIXELS
  ) {
    return { changed: false, filledPixels: 0 };
  }
  const expectedBytes = width * height * 4;
  if (targetRgba.length !== expectedBytes) {
    return { changed: false, filledPixels: 0 };
  }

  const sx = Math.floor(options.seedX);
  const sy = Math.floor(options.seedY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) {
    return { changed: false, filledPixels: 0 };
  }

  const rgb = hexToRgb(options.fillHex);
  if (!rgb) {
    return { changed: false, filledPixels: 0 };
  }

  const fillAlpha = Math.round(Math.min(1, Math.max(0.05, options.fillOpacity)) * 255);
  const tolerance = clampFillTolerance(options.tolerance);
  const gapClose = clampGapClose(options.gapClose);
  const expandPx = clampFillExpand(options.expandPx);

  const sampleBuf =
    options.referenceRgba && options.referenceRgba.length === expectedBytes
      ? options.referenceRgba
      : targetRgba;

  const seedIdx4 = (sy * width + sx) * 4;
  const sr = sampleBuf[seedIdx4] ?? 0;
  const sg = sampleBuf[seedIdx4 + 1] ?? 0;
  const sb = sampleBuf[seedIdx4 + 2] ?? 0;
  const sa = sampleBuf[seedIdx4 + 3] ?? 0;

  // Early exit if painting directly onto active layer and target pixel is already identical
  if (
    sampleBuf === targetRgba &&
    Math.abs(sr - rgb.r) <= 1 &&
    Math.abs(sg - rgb.g) <= 1 &&
    Math.abs(sb - rgb.b) <= 1 &&
    Math.abs(sa - fillAlpha) <= 1
  ) {
    return { changed: false, filledPixels: 0 };
  }

  const totalPixels = width * height;
  const rawFillable = new Uint8Array(totalPixels);
  const barrierMask = new Uint8Array(totalPixels);

  for (let i = 0; i < totalPixels; i += 1) {
    const matches = colorMatchesSeed(sampleBuf, i * 4, sr, sg, sb, sa, tolerance);
    rawFillable[i] = matches ? 1 : 0;
    barrierMask[i] = matches ? 0 : 1;
  }

  let fillMask: Uint8Array;
  let filledCount = 0;

  if (gapClose > 0) {
    // Dilate barriers by ceil(gapClose / 2) so openings <= gapClose pixels seal tightly
    const closeRadius = Math.max(1, Math.ceil(gapClose / 2));
    const sealedBarrier = dilateBinaryMask(barrierMask, width, height, closeRadius);

    // If the seed point itself fell inside the dilated margin, fall back cleanly to rawFillable
    if (sealedBarrier[sy * width + sx] === 1) {
      const fallback = scanlineFloodFillMask(rawFillable, width, height, sx, sy);
      fillMask = fallback.filled;
      filledCount = fallback.pixelCount;
    } else {
      const closedFillable = new Uint8Array(totalPixels);
      for (let i = 0; i < totalPixels; i += 1) {
        closedFillable[i] = sealedBarrier[i] === 0 ? 1 : 0;
      }
      const core = scanlineFloodFillMask(closedFillable, width, height, sx, sy);
      // Recover the thin margin up to the real ink boundary without leaking through the sealed gap
      const recovered = dilateBinaryMask(core.filled, width, height, closeRadius);
      fillMask = new Uint8Array(totalPixels);
      for (let i = 0; i < totalPixels; i += 1) {
        if (recovered[i] === 1 && rawFillable[i] === 1) {
          fillMask[i] = 1;
          filledCount += 1;
        }
      }
    }
  } else {
    const res = scanlineFloodFillMask(rawFillable, width, height, sx, sy);
    fillMask = res.filled;
    filledCount = res.pixelCount;
  }

  if (filledCount === 0) {
    return { changed: false, filledPixels: 0 };
  }

  // Optional anti-halo Expand (+1..+4px) or Contract (-1..-3px)
  if (expandPx > 0) {
    fillMask = dilateBinaryMask(fillMask, width, height, expandPx);
  } else if (expandPx < 0) {
    fillMask = erodeBinaryMask(fillMask, width, height, Math.abs(expandPx));
  }

  let painted = 0;
  const srcA = fillAlpha / 255;

  for (let i = 0; i < totalPixels; i += 1) {
    if (fillMask[i] !== 1) continue;
    const idx4 = i * 4;
    const dstAlphaByte = targetRgba[idx4 + 3] ?? 0;
    if (options.alphaLock && dstAlphaByte === 0) {
      continue;
    }

    if (fillAlpha >= 255 && !options.alphaLock) {
      targetRgba[idx4] = rgb.r;
      targetRgba[idx4 + 1] = rgb.g;
      targetRgba[idx4 + 2] = rgb.b;
      targetRgba[idx4 + 3] = 255;
    } else {
      const dstA = dstAlphaByte / 255;
      const outA = options.alphaLock ? dstA : srcA + dstA * (1 - srcA);
      if (outA > 0) {
        const dstR = targetRgba[idx4] ?? 0;
        const dstG = targetRgba[idx4 + 1] ?? 0;
        const dstB = targetRgba[idx4 + 2] ?? 0;
        if (options.alphaLock) {
          targetRgba[idx4] = Math.round(rgb.r * srcA + dstR * (1 - srcA));
          targetRgba[idx4 + 1] = Math.round(rgb.g * srcA + dstG * (1 - srcA));
          targetRgba[idx4 + 2] = Math.round(rgb.b * srcA + dstB * (1 - srcA));
          targetRgba[idx4 + 3] = dstAlphaByte;
        } else {
          targetRgba[idx4] = Math.round((rgb.r * srcA + dstR * dstA * (1 - srcA)) / outA);
          targetRgba[idx4 + 1] = Math.round((rgb.g * srcA + dstG * dstA * (1 - srcA)) / outA);
          targetRgba[idx4 + 2] = Math.round((rgb.b * srcA + dstB * dstA * (1 - srcA)) / outA);
          targetRgba[idx4 + 3] = Math.round(outA * 255);
        }
      }
    }
    painted += 1;
  }

  return { changed: painted > 0, filledPixels: painted };
}

/**
 * Computes Shift-constrained end point for geometric shapes (square, circle, 15° line snap).
 */
export function constrainShapeEndPoint(
  start: Point2D,
  end: Point2D,
  kind: ShapeKind,
  constrain: boolean,
): Point2D {
  if (!constrain) {
    return end;
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (kind === 'line') {
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) return end;
    const angle = Math.atan2(dy, dx);
    const snapped = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12); // 15° snap
    return {
      x: start.x + Math.cos(snapped) * dist,
      y: start.y + Math.sin(snapped) * dist,
    };
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: start.x + (dx >= 0 ? side : -side),
    y: start.y + (dy >= 0 ? side : -side),
  };
}

/**
 * Generates regular polygon vertices inscribed cleanly inside the start->end bounding box.
 */
export function buildRegularPolygonVertices(
  start: Point2D,
  end: Point2D,
  sides: number,
): Point2D[] {
  const n = clampPolygonSides(sides);
  const cx = (start.x + end.x) * 0.5;
  const cy = (start.y + end.y) * 0.5;
  const rx = Math.abs(end.x - start.x) * 0.5;
  const ry = Math.abs(end.y - start.y) * 0.5;
  if (rx < 0.5 && ry < 0.5) {
    return [];
  }
  const pts: Point2D[] = [];
  for (let i = 0; i < n; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / n;
    pts.push({
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    });
  }
  return pts;
}

/**
 * Renders a crisp raster Geometric Shape onto a CanvasRenderingContext2D.
 */
export function drawGeometricShapeOnContext(
  ctx: CanvasRenderingContext2D,
  start: Point2D,
  rawEnd: Point2D,
  settings: ShapeSettings,
  strokeColor: string,
  opacity: number,
  constrain: boolean,
): boolean {
  const end = constrainShapeEndPoint(start, rawEnd, settings.kind, constrain);
  const w = end.x - start.x;
  const h = end.y - start.y;
  if (Math.hypot(w, h) < 1) {
    return false;
  }

  const doFill = settings.kind !== 'line' && (settings.style === 'fill' || settings.style === 'both');
  const doStroke = settings.kind === 'line' || settings.style === 'stroke' || settings.style === 'both';

  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.05, opacity));
  ctx.lineWidth = clampShapeStrokeWidth(settings.strokeWidth);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = settings.style === 'fill' ? strokeColor : settings.fillColor;

  ctx.beginPath();
  if (settings.kind === 'rect') {
    const rx = Math.min(start.x, end.x);
    const ry = Math.min(start.y, end.y);
    ctx.rect(rx, ry, Math.abs(w), Math.abs(h));
  } else if (settings.kind === 'ellipse') {
    const cx = (start.x + end.x) * 0.5;
    const cy = (start.y + end.y) * 0.5;
    ctx.ellipse(cx, cy, Math.max(0.5, Math.abs(w) * 0.5), Math.max(0.5, Math.abs(h) * 0.5), 0, 0, Math.PI * 2);
  } else if (settings.kind === 'line') {
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
  } else {
    const pts = buildRegularPolygonVertices(start, end, settings.polygonSides);
    if (pts.length >= 3) {
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i]!.x, pts[i]!.y);
      }
      ctx.closePath();
    }
  }

  if (doFill) {
    ctx.fill();
  }
  if (doStroke) {
    ctx.stroke();
  }
  ctx.restore();
  return true;
}
