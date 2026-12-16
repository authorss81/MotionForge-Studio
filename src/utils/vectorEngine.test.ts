import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSmoothVectorNodes,
  buildVectorRectNodes,
  eraseVectorSegmentToIntersection,
  exportCelToSvg,
  importSanitizedSvg,
  moveVectorNodePart,
} from './vectorEngine';
import type { VectorShape } from '../types/project';

test('smooth vector node builder simplifies dense points into editable Bezier nodes', () => {
  const pts = Array.from({ length: 40 }, (_, i) => ({ x: i * 3, y: Math.sin(i * 0.3) * 20 + 50 }));
  const nodes = buildSmoothVectorNodes(pts, 10);
  assert.ok(nodes.length >= 4 && nodes.length < 20);
  assert.ok(nodes[1]!.inHandle && nodes[1]!.outHandle);
});

test('Clip Studio–style Vector Intersect Eraser trims overhanging segment cleanly at intersection', () => {
  const horizontal: VectorShape = {
    id: 'h1',
    kind: 'line',
    subLayer: 'line-art',
    nodes: [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ],
    closed: false,
    strokeColor: '#1A1A1A',
    strokeWidth: 4,
    fillColor: null,
    opacity: 1,
  };
  const verticalCross: VectorShape = {
    id: 'v1',
    kind: 'line',
    subLayer: 'line-art',
    nodes: [
      { x: 60, y: 0 },
      { x: 60, y: 100 },
    ],
    closed: false,
    strokeColor: '#1A1A1A',
    strokeWidth: 4,
    fillColor: null,
    opacity: 1,
  };

  // Click the overhanging right tail at (85, 50) past x=60 intersection!
  const result = eraseVectorSegmentToIntersection([horizontal, verticalCross], { x: 85, y: 50 }, 8);
  assert.equal(result.changed, true);
  assert.equal(result.shapes.length, 2);
  const trimmed = result.shapes.find((s) => s.id !== 'v1')!;
  const maxX = Math.max(...trimmed.nodes.map((n) => n.x));
  assert.ok(Math.abs(maxX - 60) < 0.2, `Expected overhang trimmed right at x=60, got ${maxX}`);
  // Vertical bar remains untouched
  assert.ok(result.shapes.some((s) => s.id === 'v1'));
});

test('SVG importer strictly blocks XSS, scripts, foreignObject, and DTD/entity bombs', () => {
  const payloads = [
    '<svg><script>alert(1)</script><rect x="0" y="0" width="10" height="10"/></svg>',
    '<svg><rect x="0" y="0" width="10" height="10" onclick="alert(1)"/></svg>',
    '<svg><foreignObject><body xmlns="http://www.w3.org/1999/xhtml"/></foreignObject></svg>',
    '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>',
    '<svg><a href="javascript:alert(1)"><rect x="0" y="0" width="10" height="10"/></a></svg>',
  ];

  for (const payload of payloads) {
    const res = importSanitizedSvg(payload);
    assert.equal(res.ok, false, `Expected malicious SVG payload to be rejected: ${payload}`);
  }
});

test('SVG round-trip import -> export preserves clean geometry and Color/Line sub-layers', () => {
  const safeSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <rect x="20" y="20" width="80" height="60" fill="#4A82F5" stroke="#1A1A1A" stroke-width="3" />
      <path d="M 10 10 C 30 5, 50 35, 90 40" stroke="#D94141" stroke-width="4" fill="none" />
      <circle cx="150" cy="120" r="25" stroke="#2E9E5B" stroke-width="2" />
    </svg>
  `;

  const imported = importSanitizedSvg(safeSvg, 'line-art');
  assert.equal(imported.ok, true);
  assert.equal(imported.shapes.length, 3);
  assert.equal(imported.shapes[0]!.fillColor, '#4A82F5');
  assert.equal(imported.shapes[1]!.strokeColor, '#D94141');

  const exported = exportCelToSvg(imported.shapes, 200, 200);
  assert.ok(exported.includes('<g id="color-art">'));
  assert.ok(exported.includes('<g id="line-art">'));
  assert.ok(exported.includes('fill="#4A82F5"'));
  assert.ok(!exported.includes('<script'));

  // Node movement preserves handles cleanly
  const moved = moveVectorNodePart(
    {
      id: 'r1',
      kind: 'rect',
      subLayer: 'color-art',
      nodes: buildVectorRectNodes({ x: 0, y: 0 }, { x: 40, y: 40 }),
      closed: true,
      strokeColor: '#000000',
      strokeWidth: 2,
      fillColor: '#FFFFFF',
      opacity: 1,
    },
    1,
    'anchor',
    { x: 60, y: 10 },
  );
  assert.equal(moved.nodes[1]!.x, 60);
  assert.equal(moved.nodes[1]!.y, 10);
});
