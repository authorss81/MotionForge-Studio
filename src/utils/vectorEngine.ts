import type {
  CelDocument,
  LayerDocument,
  ProjectDocument,
  VectorNode,
  VectorPoint,
  VectorShape,
  VectorShapeKind,
  VectorSubLayer,
} from '../types/project';
import { MAX_VECTOR_SHAPES_PER_CEL, MAX_VECTOR_NODES_PER_SHAPE } from './projectValidation';
import { getActiveScene } from './layerOps';
import { generateId } from './projectValidation';

export interface VectorToolSettings {
  subLayer: VectorSubLayer;
  strokeWidth: number;
  fillEnabled: boolean;
  fillColor: string;
}

export const DEFAULT_VECTOR_SETTINGS: VectorToolSettings = {
  subLayer: 'line-art',
  strokeWidth: 4,
  fillEnabled: false,
  fillColor: '#4A82F5',
};

export const MIN_VECTOR_STROKE = 0.5;
export const MAX_VECTOR_STROKE = 120;
export const MAX_SVG_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB strict cap

export function clampVectorStrokeWidth(w: number): number {
  if (!Number.isFinite(w)) return DEFAULT_VECTOR_SETTINGS.strokeWidth;
  return Number(Math.min(MAX_VECTOR_STROKE, Math.max(MIN_VECTOR_STROKE, w)).toFixed(2));
}

function normalizeColorOrNull(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (trimmed === 'none' || trimmed === 'transparent') return null;
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1]!;
    const g = trimmed[2]!;
    const b = trimmed[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgbMatch = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(trimmed);
  if (rgbMatch) {
    const toHex = (n: number) =>
      Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(Number(rgbMatch[1]))}${toHex(Number(rgbMatch[2]))}${toHex(Number(rgbMatch[3]))}`;
  }
  return null;
}

export function getCelVectorShapes(cel: CelDocument | null | undefined): VectorShape[] {
  return cel?.vectorShapes ?? [];
}

/**
 * Updates vector shapes on a specific layer + frame cel (creating the cel if needed).
 */
export function updateCelVectorShapes(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
  updater: (shapes: VectorShape[]) => VectorShape[],
): ProjectDocument {
  const activeScene = getActiveScene(doc);
  const clampedFrame = Math.max(1, Math.min(doc.settings.totalFrames, Math.floor(frame)));

  return {
    ...doc,
    scenes: doc.scenes.map((scene) => {
      if (scene.id !== activeScene.id) return scene;
      return {
        ...scene,
        layers: scene.layers.map((layer) => {
          if (layer.id !== layerId) return layer;
          const existing = layer.cels.find(
            (cel) =>
              clampedFrame >= cel.frameIndex && clampedFrame < cel.frameIndex + cel.durationFrames,
          );
          if (existing) {
            const nextShapes = updater(existing.vectorShapes ?? []).slice(0, MAX_VECTOR_SHAPES_PER_CEL);
            return {
              ...layer,
              cels: layer.cels.map((cel) =>
                cel.id === existing.id ? { ...cel, vectorShapes: nextShapes } : cel,
              ),
            };
          }
          const nextShapes = updater([]).slice(0, MAX_VECTOR_SHAPES_PER_CEL);
          return {
            ...layer,
            cels: [
              ...layer.cels,
              {
                id: generateId('cel'),
                frameIndex: clampedFrame,
                durationFrames: 1,
                assetId: null,
                imageDataUrl: null,
                vectorShapes: nextShapes,
              },
            ].sort((a, b) => a.frameIndex - b.frameIndex),
          };
        }),
      };
    }),
  };
}

export function addVectorShapeToCel(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
  shape: Omit<VectorShape, 'id'> & { id?: string },
): { document: ProjectDocument; shapeId: string } {
  const shapeId = shape.id ?? generateId('vshape');
  const full: VectorShape = {
    ...shape,
    id: shapeId,
    nodes: shape.nodes.slice(0, MAX_VECTOR_NODES_PER_SHAPE),
    strokeWidth: clampVectorStrokeWidth(shape.strokeWidth),
    opacity: Math.min(1, Math.max(0.05, Number.isFinite(shape.opacity) ? shape.opacity : 1)),
  };
  const nextDoc = updateCelVectorShapes(doc, layerId, frame, (shapes) => [...shapes, full]);
  return { document: nextDoc, shapeId };
}

export function deleteVectorShapeFromCel(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
  shapeId: string,
): ProjectDocument {
  return updateCelVectorShapes(doc, layerId, frame, (shapes) =>
    shapes.filter((s) => s.id !== shapeId),
  );
}

export function reorderVectorShapeInCel(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
  shapeId: string,
  direction: 'forward' | 'backward',
): ProjectDocument {
  return updateCelVectorShapes(doc, layerId, frame, (shapes) => {
    const idx = shapes.findIndex((s) => s.id === shapeId);
    if (idx === -1) return shapes;
    const targetIdx = direction === 'forward' ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= shapes.length) return shapes;
    const next = [...shapes];
    const [moved] = next.splice(idx, 1);
    if (!moved) return shapes;
    next.splice(targetIdx, 0, moved);
    return next;
  });
}

export function setVectorShapesGroup(
  doc: ProjectDocument,
  layerId: string,
  frame: number,
  shapeIds: string[],
  groupId: string | null,
): ProjectDocument {
  const idSet = new Set(shapeIds);
  return updateCelVectorShapes(doc, layerId, frame, (shapes) =>
    shapes.map((s) => (idSet.has(s.id) ? { ...s, groupId } : s)),
  );
}

/**
 * Fits smooth Catmull-Rom-derived cubic Bézier handles through simplified freehand points
 * so Vector Pen strokes stay ultra-clean and node-editable with minimal control points.
 */
export function buildSmoothVectorNodes(rawPoints: VectorPoint[], minDist = 6): VectorNode[] {
  if (rawPoints.length === 0) return [];
  const simplified: VectorPoint[] = [rawPoints[0]!];
  for (let i = 1; i < rawPoints.length; i += 1) {
    const prev = simplified[simplified.length - 1]!;
    const curr = rawPoints[i]!;
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= minDist || i === rawPoints.length - 1) {
      simplified.push({ x: Number(curr.x.toFixed(2)), y: Number(curr.y.toFixed(2)) });
    }
  }
  if (simplified.length === 1) {
    const p = simplified[0]!;
    return [{ x: p.x, y: p.y }, { x: p.x + 0.5, y: p.y + 0.5 }];
  }

  const tension = 0.22;
  return simplified.map((pt, idx) => {
    const prev = simplified[idx - 1];
    const next = simplified[idx + 1];
    if (!prev || !next) {
      return { x: pt.x, y: pt.y, inHandle: null, outHandle: null };
    }
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    return {
      x: pt.x,
      y: pt.y,
      inHandle: {
        x: Number((pt.x - dx * tension).toFixed(2)),
        y: Number((pt.y - dy * tension).toFixed(2)),
      },
      outHandle: {
        x: Number((pt.x + dx * tension).toFixed(2)),
        y: Number((pt.y + dy * tension).toFixed(2)),
      },
    };
  });
}

/**
 * Converts a vector rectangle into 4 clean editable anchor nodes.
 */
export function buildVectorRectNodes(start: VectorPoint, end: VectorPoint): VectorNode[] {
  const x0 = Number(Math.min(start.x, end.x).toFixed(2));
  const y0 = Number(Math.min(start.y, end.y).toFixed(2));
  const x1 = Number(Math.max(start.x, end.x).toFixed(2));
  const y1 = Number(Math.max(start.y, end.y).toFixed(2));
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/**
 * Converts an axis-aligned ellipse into 4 exact cubic-bezier kappa nodes (κ = 0.5522847498).
 */
export function buildVectorEllipseNodes(start: VectorPoint, end: VectorPoint): VectorNode[] {
  const cx = (start.x + end.x) * 0.5;
  const cy = (start.y + end.y) * 0.5;
  const rx = Math.abs(end.x - start.x) * 0.5;
  const ry = Math.abs(end.y - start.y) * 0.5;
  const kx = rx * 0.55228475;
  const ky = ry * 0.55228475;
  const r = (v: number) => Number(v.toFixed(2));
  return [
    {
      x: r(cx),
      y: r(cy - ry),
      inHandle: { x: r(cx - kx), y: r(cy - ry) },
      outHandle: { x: r(cx + kx), y: r(cy - ry) },
    },
    {
      x: r(cx + rx),
      y: r(cy),
      inHandle: { x: r(cx + rx), y: r(cy - ky) },
      outHandle: { x: r(cx + rx), y: r(cy + ky) },
    },
    {
      x: r(cx),
      y: r(cy + ry),
      inHandle: { x: r(cx + kx), y: r(cy + ry) },
      outHandle: { x: r(cx - kx), y: r(cy + ry) },
    },
    {
      x: r(cx - rx),
      y: r(cy),
      inHandle: { x: r(cx - rx), y: r(cy + ky) },
      outHandle: { x: r(cx - rx), y: r(cy - ky) },
    },
  ];
}

function sampleCubicSegment(
  p0: VectorNode,
  p1: VectorNode,
  steps = 10,
): VectorPoint[] {
  const c1 = p0.outHandle ?? { x: p0.x, y: p0.y };
  const c2 = p1.inHandle ?? { x: p1.x, y: p1.y };
  const pts: VectorPoint[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const b0 = inv * inv * inv;
    const b1 = 3 * inv * inv * t;
    const b2 = 3 * inv * t * t;
    const b3 = t * t * t;
    pts.push({
      x: b0 * p0.x + b1 * c1.x + b2 * c2.x + b3 * p1.x,
      y: b0 * p0.y + b1 * c1.y + b2 * c2.y + b3 * p1.y,
    });
  }
  return pts;
}

/**
 * Flattens a VectorShape into geometric polyline segments for fast hit-testing and
 * Clip Studio–style Intersect Eraser calculations.
 */
export function flattenShapeToPolyline(shape: VectorShape, stepsPerSeg = 10): VectorPoint[] {
  if (shape.nodes.length === 0) return [];
  const pts: VectorPoint[] = [{ x: shape.nodes[0]!.x, y: shape.nodes[0]!.y }];
  const segCount = shape.closed ? shape.nodes.length : shape.nodes.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const a = shape.nodes[i]!;
    const b = shape.nodes[(i + 1) % shape.nodes.length]!;
    if (!a.outHandle && !b.inHandle) {
      pts.push({ x: b.x, y: b.y });
    } else {
      const sampled = sampleCubicSegment(a, b, stepsPerSeg);
      for (let j = 1; j < sampled.length; j += 1) {
        pts.push(sampled[j]!);
      }
    }
  }
  return pts;
}

function pointToSegmentDist(
  p: VectorPoint,
  a: VectorPoint,
  b: VectorPoint,
): { dist: number; t: number; closest: VectorPoint } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) {
    return { dist: Math.hypot(p.x - a.x, p.y - a.y), t: 0, closest: a };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  return {
    dist: Math.hypot(p.x - cx, p.y - cy),
    t,
    closest: { x: cx, y: cy },
  };
}

function segmentIntersection(
  a1: VectorPoint,
  a2: VectorPoint,
  b1: VectorPoint,
  b2: VectorPoint,
): { tA: number; point: VectorPoint } | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-7) return null;
  const rx = b1.x - a1.x;
  const ry = b1.y - a1.y;
  const tA = (rx * dby - ry * dbx) / denom;
  const tB = (rx * day - ry * dax) / denom;
  if (tA >= 0 && tA <= 1 && tB >= 0 && tB <= 1) {
    return {
      tA,
      point: { x: a1.x + tA * dax, y: a1.y + tA * day },
    };
  }
  return null;
}

export function hitTestVectorShape(
  shapes: readonly VectorShape[],
  point: VectorPoint,
  tolerancePx: number,
): VectorShape | null {
  // Check top-to-bottom (last shape drawn renders on top)
  for (let i = shapes.length - 1; i >= 0; i -= 1) {
    const shape = shapes[i]!;
    const poly = flattenShapeToPolyline(shape, 8);
    const tol = tolerancePx + shape.strokeWidth * 0.5;
    for (let j = 0; j < poly.length - 1; j += 1) {
      if (pointToSegmentDist(point, poly[j]!, poly[j + 1]!).dist <= tol) {
        return shape;
      }
    }
  }
  return null;
}

export interface NodeHitResult {
  shapeId: string;
  nodeIndex: number;
  part: 'anchor' | 'inHandle' | 'outHandle';
}

export function hitTestVectorNode(
  shapes: readonly VectorShape[],
  selectedShapeId: string | null,
  point: VectorPoint,
  tolerancePx: number,
): NodeHitResult | null {
  const ordered = selectedShapeId
    ? shapes.filter((s) => s.id === selectedShapeId)
    : [...shapes].reverse();

  for (const shape of ordered) {
    for (let i = 0; i < shape.nodes.length; i += 1) {
      const n = shape.nodes[i]!;
      if (selectedShapeId === shape.id) {
        if (n.inHandle && Math.hypot(point.x - n.inHandle.x, point.y - n.inHandle.y) <= tolerancePx) {
          return { shapeId: shape.id, nodeIndex: i, part: 'inHandle' };
        }
        if (n.outHandle && Math.hypot(point.x - n.outHandle.x, point.y - n.outHandle.y) <= tolerancePx) {
          return { shapeId: shape.id, nodeIndex: i, part: 'outHandle' };
        }
      }
      if (Math.hypot(point.x - n.x, point.y - n.y) <= tolerancePx) {
        return { shapeId: shape.id, nodeIndex: i, part: 'anchor' };
      }
    }
  }
  return null;
}

export function moveVectorNodePart(
  shape: VectorShape,
  nodeIndex: number,
  part: 'anchor' | 'inHandle' | 'outHandle',
  nextPos: VectorPoint,
): VectorShape {
  return {
    ...shape,
    nodes: shape.nodes.map((node, idx) => {
      if (idx !== nodeIndex) return node;
      const x = Number(nextPos.x.toFixed(2));
      const y = Number(nextPos.y.toFixed(2));
      if (part === 'inHandle') {
        return { ...node, inHandle: { x, y } };
      }
      if (part === 'outHandle') {
        return { ...node, outHandle: { x, y } };
      }
      const dx = x - node.x;
      const dy = y - node.y;
      return {
        x,
        y,
        inHandle: node.inHandle
          ? { x: Number((node.inHandle.x + dx).toFixed(2)), y: Number((node.inHandle.y + dy).toFixed(2)) }
          : null,
        outHandle: node.outHandle
          ? { x: Number((node.outHandle.x + dx).toFixed(2)), y: Number((node.outHandle.y + dy).toFixed(2)) }
          : null,
      };
    }),
  };
}

export function translateVectorShape(shape: VectorShape, dx: number, dy: number): VectorShape {
  const r = (v: number) => Number(v.toFixed(2));
  return {
    ...shape,
    nodes: shape.nodes.map((node) => ({
      x: r(node.x + dx),
      y: r(node.y + dy),
      inHandle: node.inHandle ? { x: r(node.inHandle.x + dx), y: r(node.inHandle.y + dy) } : null,
      outHandle: node.outHandle
        ? { x: r(node.outHandle.x + dx), y: r(node.outHandle.y + dy) }
        : null,
    })),
  };
}

/**
 * Clip Studio Paint–style Vector Intersect Eraser:
 * Finds the stroke at `clickPoint`, computes all geometric intersections between that
 * stroke and all other strokes on the same sub-layer, and trims ONLY the clicked
 * sub-span between the nearest surrounding intersections (or removes the overhanging tail)!
 * If the stroke has no intersections, deletes that stroke cleanly.
 */
export function eraseVectorSegmentToIntersection(
  shapes: readonly VectorShape[],
  clickPoint: VectorPoint,
  hitTolerancePx: number,
): { shapes: VectorShape[]; changed: boolean } {
  const target = hitTestVectorShape(shapes, clickPoint, hitTolerancePx);
  if (!target) {
    return { shapes: [...shapes], changed: false };
  }

  const targetPoly = flattenShapeToPolyline(target, 12);
  if (targetPoly.length < 2) {
    return { shapes: shapes.filter((s) => s.id !== target.id), changed: true };
  }

  // Compute cumulative arc length parameters s in [0..totalLen]
  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 0; i < targetPoly.length - 1; i += 1) {
    const d = Math.hypot(
      targetPoly[i + 1]!.x - targetPoly[i]!.x,
      targetPoly[i + 1]!.y - targetPoly[i]!.y,
    );
    totalLen += d;
    cumLen.push(totalLen);
  }
  if (totalLen < 0.5) {
    return { shapes: shapes.filter((s) => s.id !== target.id), changed: true };
  }

  // Locate click projection arc-length `clickS`
  let bestDist = Infinity;
  let clickS = 0;
  for (let i = 0; i < targetPoly.length - 1; i += 1) {
    const a = targetPoly[i]!;
    const b = targetPoly[i + 1]!;
    const proj = pointToSegmentDist(clickPoint, a, b);
    if (proj.dist < bestDist) {
      bestDist = proj.dist;
      const segLen = cumLen[i + 1]! - cumLen[i]!;
      clickS = cumLen[i]! + proj.t * segLen;
    }
  }

  // Collect all geometric intersections with every other vector stroke on the cel
  const cuts: { s: number; point: VectorPoint }[] = [];
  for (const other of shapes) {
    if (other.id === target.id) continue;
    const otherPoly = flattenShapeToPolyline(other, 10);
    for (let i = 0; i < targetPoly.length - 1; i += 1) {
      const a1 = targetPoly[i]!;
      const a2 = targetPoly[i + 1]!;
      const segLen = cumLen[i + 1]! - cumLen[i]!;
      for (let j = 0; j < otherPoly.length - 1; j += 1) {
        const hit = segmentIntersection(a1, a2, otherPoly[j]!, otherPoly[j + 1]!);
        if (hit) {
          const s = cumLen[i]! + hit.tA * segLen;
          if (s > 1.0 && s < totalLen - 1.0) {
            cuts.push({ s, point: hit.point });
          }
        }
      }
    }
  }

  if (cuts.length === 0) {
    // No intersecting strokes: remove the un-anchored stroke
    return { shapes: shapes.filter((s) => s.id !== target.id), changed: true };
  }

  cuts.sort((a, b) => a.s - b.s);
  const prevCut = [...cuts].reverse().find((c) => c.s <= clickS) ?? null;
  const nextCut = cuts.find((c) => c.s > clickS) ?? null;

  const extractSlice = (sStart: number, sEnd: number, startPt?: VectorPoint, endPt?: VectorPoint): VectorPoint[] => {
    const pts: VectorPoint[] = [];
    if (startPt) pts.push(startPt);
    for (let i = 0; i < targetPoly.length; i += 1) {
      const s = cumLen[i]!;
      if (s > sStart + 0.5 && s < sEnd - 0.5) {
        pts.push(targetPoly[i]!);
      }
    }
    if (endPt) pts.push(endPt);
    return pts;
  };

  const replacements: VectorShape[] = [];

  if (!target.closed) {
    if (prevCut && prevCut.s > 2) {
      const leftPts = extractSlice(0, prevCut.s, targetPoly[0], prevCut.point);
      if (leftPts.length >= 2) {
        replacements.push({
          ...target,
          id: generateId('vshape'),
          kind: 'path',
          closed: false,
          fillColor: null,
          nodes: buildSmoothVectorNodes(leftPts, 4),
        });
      }
    }
    if (nextCut && totalLen - nextCut.s > 2) {
      const rightPts = extractSlice(nextCut.s, totalLen, nextCut.point, targetPoly[targetPoly.length - 1]);
      if (rightPts.length >= 2) {
        replacements.push({
          ...target,
          id: generateId('vshape'),
          kind: 'path',
          closed: false,
          fillColor: null,
          nodes: buildSmoothVectorNodes(rightPts, 4),
        });
      }
    }
  } else {
    // Closed loop cut open cleanly between prevCut and nextCut
    if (prevCut && nextCut && prevCut.s !== nextCut.s) {
      const remainingPts = [
        ...extractSlice(nextCut.s, totalLen, nextCut.point, targetPoly[targetPoly.length - 1]),
        ...extractSlice(0, prevCut.s, targetPoly[0], prevCut.point),
      ];
      if (remainingPts.length >= 2) {
        replacements.push({
          ...target,
          id: generateId('vshape'),
          kind: 'path',
          closed: false,
          fillColor: null,
          nodes: buildSmoothVectorNodes(remainingPts, 4),
        });
      }
    } else if (cuts.length >= 1) {
      // Only one intersection along closed shape? Remove overhanging arc back to single intersection
      return { shapes: shapes.filter((s) => s.id !== target.id), changed: true };
    }
  }

  const nextList: VectorShape[] = [];
  for (const s of shapes) {
    if (s.id === target.id) {
      nextList.push(...replacements);
    } else {
      nextList.push(s);
    }
  }
  return { shapes: nextList, changed: true };
}

/**
 * Renders VectorShape[] cleanly onto Canvas2D at any resolution (draws Color Art beneath Line Art!).
 */
export function renderVectorShapesOnContext(
  ctx: CanvasRenderingContext2D,
  shapes: readonly VectorShape[],
  scale = 1,
): void {
  if (shapes.length === 0) return;

  const drawPass = (sub: VectorSubLayer) => {
    for (const shape of shapes) {
      if (shape.subLayer !== sub || shape.nodes.length === 0) continue;

      ctx.save();
      ctx.globalAlpha *= Math.min(1, Math.max(0.05, shape.opacity));
      ctx.beginPath();

      const first = shape.nodes[0]!;
      ctx.moveTo(first.x * scale, first.y * scale);
      const segCount = shape.closed ? shape.nodes.length : shape.nodes.length - 1;
      for (let i = 0; i < segCount; i += 1) {
        const a = shape.nodes[i]!;
        const b = shape.nodes[(i + 1) % shape.nodes.length]!;
        if (a.outHandle || b.inHandle) {
          const c1 = a.outHandle ?? { x: a.x, y: a.y };
          const c2 = b.inHandle ?? { x: b.x, y: b.y };
          ctx.bezierCurveTo(
            c1.x * scale,
            c1.y * scale,
            c2.x * scale,
            c2.y * scale,
            b.x * scale,
            b.y * scale,
          );
        } else {
          ctx.lineTo(b.x * scale, b.y * scale);
        }
      }
      if (shape.closed) {
        ctx.closePath();
      }

      if (shape.fillColor && shape.closed) {
        ctx.fillStyle = shape.fillColor;
        ctx.fill();
      }
      if (shape.strokeColor && shape.strokeWidth > 0) {
        ctx.strokeStyle = shape.strokeColor;
        ctx.lineWidth = Math.max(0.5, shape.strokeWidth * scale);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  drawPass('color-art');
  drawPass('line-art');
}

// ---------- Strictly Sanitized SVG Import & Standards-Compliant SVG Export ----------

const DANGEROUS_SVG_PATTERNS: readonly RegExp[] = [
  /<!DOCTYPE/i,
  /<!ENTITY/i,
  /<script\b/i,
  /<foreignObject\b/i,
  /<iframe\b/i,
  /<object\b/i,
  /<embed\b/i,
  /<use\b/i,
  /javascript:/i,
  /\bon[a-z]+\s*=/i,
];

function extractAttr(attrsText: string, name: string): string | null {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = re.exec(attrsText);
  return match ? (match[1] ?? match[2] ?? null) : null;
}

function parseNumAttr(attrsText: string, name: string, fallback = 0): number {
  const raw = extractAttr(attrsText, name);
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseSvgPathData(d: string): { nodes: VectorNode[]; closed: boolean } {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:[eE][+-]?\d+)?/g) ?? [];
  const nodes: VectorNode[] = [];
  let closed = false;
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  const isCmd = (t: string | undefined) => Boolean(t && /^[a-zA-Z]$/.test(t));
  const nextNum = (): number => {
    const val = Number.parseFloat(tokens[i] ?? '0');
    i += 1;
    return Number.isFinite(val) ? val : 0;
  };

  while (i < tokens.length && nodes.length < MAX_VECTOR_NODES_PER_SHAPE) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i]!;
      i += 1;
      if (cmd === 'Z' || cmd === 'z') {
        closed = true;
        cx = sx;
        cy = sy;
        continue;
      }
    }
    if (!cmd) break;

    if (cmd === 'M' || cmd === 'm') {
      const rel = cmd === 'm';
      const nx = (rel ? cx : 0) + nextNum();
      const ny = (rel ? cy : 0) + nextNum();
      cx = nx;
      cy = ny;
      sx = nx;
      sy = ny;
      nodes.push({ x: Number(cx.toFixed(2)), y: Number(cy.toFixed(2)) });
      cmd = rel ? 'l' : 'L';
    } else if (cmd === 'L' || cmd === 'l') {
      const rel = cmd === 'l';
      cx = (rel ? cx : 0) + nextNum();
      cy = (rel ? cy : 0) + nextNum();
      nodes.push({ x: Number(cx.toFixed(2)), y: Number(cy.toFixed(2)) });
    } else if (cmd === 'H' || cmd === 'h') {
      const rel = cmd === 'h';
      cx = (rel ? cx : 0) + nextNum();
      nodes.push({ x: Number(cx.toFixed(2)), y: Number(cy.toFixed(2)) });
    } else if (cmd === 'V' || cmd === 'v') {
      const rel = cmd === 'v';
      cy = (rel ? cy : 0) + nextNum();
      nodes.push({ x: Number(cx.toFixed(2)), y: Number(cy.toFixed(2)) });
    } else if (cmd === 'C' || cmd === 'c') {
      const rel = cmd === 'c';
      const x1 = (rel ? cx : 0) + nextNum();
      const y1 = (rel ? cy : 0) + nextNum();
      const x2 = (rel ? cx : 0) + nextNum();
      const y2 = (rel ? cy : 0) + nextNum();
      const x = (rel ? cx : 0) + nextNum();
      const y = (rel ? cy : 0) + nextNum();
      if (nodes.length > 0) {
        nodes[nodes.length - 1]!.outHandle = { x: Number(x1.toFixed(2)), y: Number(y1.toFixed(2)) };
      }
      cx = x;
      cy = y;
      nodes.push({
        x: Number(cx.toFixed(2)),
        y: Number(cy.toFixed(2)),
        inHandle: { x: Number(x2.toFixed(2)), y: Number(y2.toFixed(2)) },
      });
    } else if (cmd === 'Q' || cmd === 'q') {
      const rel = cmd === 'q';
      const qx = (rel ? cx : 0) + nextNum();
      const qy = (rel ? cy : 0) + nextNum();
      const x = (rel ? cx : 0) + nextNum();
      const y = (rel ? cy : 0) + nextNum();
      const prev = nodes[nodes.length - 1];
      if (prev) {
        prev.outHandle = {
          x: Number((prev.x + (2 / 3) * (qx - prev.x)).toFixed(2)),
          y: Number((prev.y + (2 / 3) * (qy - prev.y)).toFixed(2)),
        };
      }
      cx = x;
      cy = y;
      nodes.push({
        x: Number(cx.toFixed(2)),
        y: Number(cy.toFixed(2)),
        inHandle: {
          x: Number((cx + (2 / 3) * (qx - cx)).toFixed(2)),
          y: Number((cy + (2 / 3) * (qy - cy)).toFixed(2)),
        },
      });
    } else {
      // Advance safely on unsupported commands to avoid infinite loops
      i += 1;
    }
  }
  return { nodes, closed };
}

export interface SvgImportResult {
  ok: boolean;
  shapes: VectorShape[];
  error?: string;
}

/**
 * Pure, security-hardened SVG importer:
 * - Caps file size at 2 MB
 * - Rejects XML entity/doctype bombs, <script>, <foreignObject>, <use>, <iframe>, javascript:, on*= handlers
 * - Extracts strictly numeric geometric primitives (<path>, <rect>, <circle>, <ellipse>, <line>, <polyline>, <polygon>)
 */
export function importSanitizedSvg(
  rawSvgText: string,
  subLayer: VectorSubLayer = 'line-art',
): SvgImportResult {
  if (typeof rawSvgText !== 'string' || rawSvgText.trim().length === 0) {
    return { ok: false, shapes: [], error: 'SVG input is empty.' };
  }
  const bytes = new TextEncoder().encode(rawSvgText).byteLength;
  if (bytes > MAX_SVG_IMPORT_BYTES) {
    return { ok: false, shapes: [], error: 'SVG exceeds the 2 MB safety limit.' };
  }

  for (const pat of DANGEROUS_SVG_PATTERNS) {
    if (pat.test(rawSvgText)) {
      return {
        ok: false,
        shapes: [],
        error: 'SVG rejected: contains disallowed active scripting, external references, or DTD directives.',
      };
    }
  }

  if (!/<svg\b/i.test(rawSvgText)) {
    return { ok: false, shapes: [], error: 'Missing root <svg> element.' };
  }

  const shapes: VectorShape[] = [];
  const tagRe = /<(path|rect|circle|ellipse|line|polyline|polygon)\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(rawSvgText)) !== null && shapes.length < MAX_VECTOR_SHAPES_PER_CEL) {
    const tag = match[1]!.toLowerCase();
    const attrs = match[2] ?? '';

    const rawStroke = extractAttr(attrs, 'stroke');
    const rawFill = extractAttr(attrs, 'fill');
    const strokeColor = normalizeColorOrNull(rawStroke) ?? (rawStroke === 'none' ? null : '#1A1A1A');
    const fillColor = normalizeColorOrNull(rawFill);
    const strokeWidth = clampVectorStrokeWidth(parseNumAttr(attrs, 'stroke-width', 3));
    const opacity = Math.min(1, Math.max(0.05, parseNumAttr(attrs, 'opacity', 1)));

    let kind: VectorShapeKind = 'path';
    let nodes: VectorNode[] = [];
    let closed = false;

    if (tag === 'rect') {
      kind = 'rect';
      const x = parseNumAttr(attrs, 'x', 0);
      const y = parseNumAttr(attrs, 'y', 0);
      const w = parseNumAttr(attrs, 'width', 0);
      const h = parseNumAttr(attrs, 'height', 0);
      if (w > 0 && h > 0) {
        nodes = buildVectorRectNodes({ x, y }, { x: x + w, y: y + h });
        closed = true;
      }
    } else if (tag === 'circle') {
      kind = 'ellipse';
      const cx = parseNumAttr(attrs, 'cx', 0);
      const cy = parseNumAttr(attrs, 'cy', 0);
      const r = parseNumAttr(attrs, 'r', 0);
      if (r > 0) {
        nodes = buildVectorEllipseNodes({ x: cx - r, y: cy - r }, { x: cx + r, y: cy + r });
        closed = true;
      }
    } else if (tag === 'ellipse') {
      kind = 'ellipse';
      const cx = parseNumAttr(attrs, 'cx', 0);
      const cy = parseNumAttr(attrs, 'cy', 0);
      const rx = parseNumAttr(attrs, 'rx', 0);
      const ry = parseNumAttr(attrs, 'ry', 0);
      if (rx > 0 && ry > 0) {
        nodes = buildVectorEllipseNodes({ x: cx - rx, y: cy - ry }, { x: cx + rx, y: cy + ry });
        closed = true;
      }
    } else if (tag === 'line') {
      kind = 'line';
      const x1 = parseNumAttr(attrs, 'x1', 0);
      const y1 = parseNumAttr(attrs, 'y1', 0);
      const x2 = parseNumAttr(attrs, 'x2', 0);
      const y2 = parseNumAttr(attrs, 'y2', 0);
      nodes = [
        { x: Number(x1.toFixed(2)), y: Number(y1.toFixed(2)) },
        { x: Number(x2.toFixed(2)), y: Number(y2.toFixed(2)) },
      ];
    } else if (tag === 'polyline' || tag === 'polygon') {
      kind = tag === 'polygon' ? 'polygon' : 'path';
      closed = tag === 'polygon';
      const ptsRaw = extractAttr(attrs, 'points') ?? '';
      const nums = (ptsRaw.match(/-?\d*\.?\d+/g) ?? []).map(Number).filter(Number.isFinite);
      for (let idx = 0; idx + 1 < nums.length && nodes.length < MAX_VECTOR_NODES_PER_SHAPE; idx += 2) {
        nodes.push({ x: Number(nums[idx]!.toFixed(2)), y: Number(nums[idx + 1]!.toFixed(2)) });
      }
    } else if (tag === 'path') {
      const d = extractAttr(attrs, 'd') ?? '';
      const parsed = parseSvgPathData(d);
      nodes = parsed.nodes;
      closed = parsed.closed;
    }

    if (nodes.length >= 2) {
      shapes.push({
        id: generateId('vshape'),
        kind,
        subLayer,
        nodes,
        closed,
        strokeColor: fillColor || strokeColor ? strokeColor : '#1A1A1A',
        strokeWidth,
        fillColor,
        opacity,
      });
    }
  }

  return { ok: true, shapes };
}

/**
 * Exports a vector cel to clean, escaped, standards-compliant SVG 1.1 markup.
 */
export function exportCelToSvg(
  shapes: readonly VectorShape[],
  width: number,
  height: number,
): string {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));

  const serializeShapes = (list: readonly VectorShape[]) =>
    list
      .filter((s) => s.nodes.length >= 2)
      .map((s) => {
        const first = s.nodes[0]!;
        const parts: string[] = [`M ${first.x} ${first.y}`];
        const segCount = s.closed ? s.nodes.length : s.nodes.length - 1;
        for (let i = 0; i < segCount; i += 1) {
          const a = s.nodes[i]!;
          const b = s.nodes[(i + 1) % s.nodes.length]!;
          if (a.outHandle || b.inHandle) {
            const c1 = a.outHandle ?? { x: a.x, y: a.y };
            const c2 = b.inHandle ?? { x: b.x, y: b.y };
            parts.push(`C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`);
          } else {
            parts.push(`L ${b.x} ${b.y}`);
          }
        }
        if (s.closed) parts.push('Z');
        const fill = s.fillColor && /^#[0-9A-F]{6}$/i.test(s.fillColor) ? s.fillColor : 'none';
        const stroke =
          s.strokeColor && /^#[0-9A-F]{6}$/i.test(s.strokeColor) ? s.strokeColor : 'none';
        const sw = clampVectorStrokeWidth(s.strokeWidth);
        const op = Number(Math.min(1, Math.max(0.05, s.opacity)).toFixed(2));
        return `    <path d="${parts.join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}" />`;
      })
      .join('\n');

  const colorArt = serializeShapes(shapes.filter((s) => s.subLayer === 'color-art'));
  const lineArt = serializeShapes(shapes.filter((s) => s.subLayer === 'line-art'));

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${safeW} ${safeH}" width="${safeW}" height="${safeH}">`,
    `  <g id="color-art">`,
    colorArt,
    `  </g>`,
    `  <g id="line-art">`,
    lineArt,
    `  </g>`,
    `</svg>`,
  ].join('\n');
}

export function isVectorLayer(layer: LayerDocument | null | undefined): boolean {
  return layer?.kind === 'vector';
}
