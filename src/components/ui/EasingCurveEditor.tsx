import { useEffect, useRef, useState } from 'react';
import {
  EASING_PRESETS,
  evaluateEasing,
  formatCubicBezier,
  parseCubicBezier,
} from '../../utils/keyframeEngine';

interface EasingCurveEditorProps {
  easing: string;
  disabled?: boolean;
  onChange: (nextEasing: string) => void;
}

const SVG_W = 196;
const SVG_H = 124;
const PAD_X = 20;
const PAD_Y = 20;
const GRAPH_W = SVG_W - PAD_X * 2;
const GRAPH_H = SVG_H - PAD_Y * 2;

function toSvgX(nx: number): number {
  return PAD_X + nx * GRAPH_W;
}

function toSvgY(ny: number): number {
  return PAD_Y + (1 - ny) * GRAPH_H;
}

export function EasingCurveEditor({ easing, disabled = false, onChange }: EasingCurveEditorProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [playingPreview, setPlayingPreview] = useState(false);

  const isHold = easing.trim() === 'hold';
  const points = parseCubicBezier(easing) ?? [0.42, 0, 0.58, 1];
  const [x1, y1, x2, y2] = points;

  // On-demand animated motion preview dot (runs ONLY when user clicks Preview)
  useEffect(() => {
    if (!playingPreview) return;
    let rafId = 0;
    const start = performance.now();
    const durationMs = 1100;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      setPreviewProgress(t);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setPlayingPreview(false);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playingPreview]);

  const updateHandleFromPointer = (clientX: number, clientY: number, handle: 'p1' | 'p2') => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * SVG_W;
    const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * SVG_H;
    const nx = Math.min(1, Math.max(0, (sx - PAD_X) / GRAPH_W));
    const ny = Math.min(1.6, Math.max(-0.6, 1 - (sy - PAD_Y) / GRAPH_H));

    if (handle === 'p1') {
      onChange(formatCubicBezier(nx, ny, x2, y2));
    } else {
      onChange(formatCubicBezier(x1, y1, nx, ny));
    }
  };

  // Sample curve path cleanly across 32 steps
  let curvePath: string;
  if (isHold) {
    curvePath = `M ${toSvgX(0)} ${toSvgY(0)} L ${toSvgX(1)} ${toSvgY(0)} L ${toSvgX(1)} ${toSvgY(1)}`;
  } else {
    const segs: string[] = [];
    for (let i = 0; i <= 32; i += 1) {
      const t = i / 32;
      const y = evaluateEasing(t, easing);
      segs.push(`${i === 0 ? 'M' : 'L'} ${toSvgX(t).toFixed(1)} ${toSvgY(y).toFixed(1)}`);
    }
    curvePath = segs.join(' ');
  }

  const ballPercent = Math.min(100, Math.max(0, evaluateEasing(previewProgress, easing) * 100));

  return (
    <div
      data-testid="easing-curve-editor"
      className="space-y-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Easing Curve
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setPreviewProgress(0);
            setPlayingPreview(true);
          }}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-40"
        >
          Preview
        </button>
      </div>

      {/* Interactive Cubic-Bezier SVG Graph */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        role="img"
        aria-label={`Easing curve graph: ${easing}`}
        onPointerMove={(event) => {
          if (!draggingHandle || disabled) return;
          updateHandleFromPointer(event.clientX, event.clientY, draggingHandle);
        }}
        onPointerUp={(event) => {
          if (draggingHandle) {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            setDraggingHandle(null);
          }
        }}
        onPointerCancel={() => setDraggingHandle(null)}
        className="block w-full select-none rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] touch-none"
      >
        {/* Subtle 4x4 reference grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((g) => (
          <g key={g} stroke="var(--border-subtle)" strokeWidth="0.75" opacity="0.7">
            <line x1={toSvgX(g)} y1={toSvgY(0)} x2={toSvgX(g)} y2={toSvgY(1)} />
            <line x1={toSvgX(0)} y1={toSvgY(g)} x2={toSvgX(1)} y2={toSvgY(g)} />
          </g>
        ))}

        {/* Linear reference diagonal */}
        <line
          x1={toSvgX(0)}
          y1={toSvgY(0)}
          x2={toSvgX(1)}
          y2={toSvgY(1)}
          stroke="var(--text-muted)"
          strokeWidth="0.9"
          strokeDasharray="3 3"
          opacity="0.5"
        />

        {/* Handle tangent arms */}
        {!isHold && (
          <g stroke="var(--text-muted)" strokeWidth="1" opacity="0.8">
            <line x1={toSvgX(0)} y1={toSvgY(0)} x2={toSvgX(x1)} y2={toSvgY(y1)} />
            <line x1={toSvgX(1)} y1={toSvgY(1)} x2={toSvgX(x2)} y2={toSvgY(y2)} />
          </g>
        )}

        {/* Active easing curve */}
        <path
          d={curvePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Start & End anchors */}
        <circle cx={toSvgX(0)} cy={toSvgY(0)} r="2.8" fill="var(--text-secondary)" />
        <circle cx={toSvgX(1)} cy={toSvgY(1)} r="2.8" fill="var(--text-secondary)" />

        {/* Draggable P1 and P2 handles */}
        {!isHold && !disabled && (
          <>
            <circle
              cx={toSvgX(x1)}
              cy={toSvgY(y1)}
              r="5"
              fill="var(--bg-panel)"
              stroke="var(--playhead)"
              strokeWidth="2"
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(event) => {
                event.stopPropagation();
                svgRef.current?.setPointerCapture(event.pointerId);
                setDraggingHandle('p1');
              }}
            />
            <circle
              cx={toSvgX(x2)}
              cy={toSvgY(y2)}
              r="5"
              fill="var(--bg-panel)"
              stroke="var(--accent)"
              strokeWidth="2"
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(event) => {
                event.stopPropagation();
                svgRef.current?.setPointerCapture(event.pointerId);
                setDraggingHandle('p2');
              }}
            />
          </>
        )}
      </svg>

      {/* Live motion preview strip */}
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-input)] border border-[var(--border-subtle)]">
        <span
          style={{ left: `calc(${ballPercent}% - 4px)` }}
          className="absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-[var(--playhead)]"
        />
      </div>

      {/* Easing Preset Buttons */}
      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Easing presets">
        {EASING_PRESETS.map((preset) => {
          const active = easing.trim() === preset.value;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              data-testid={`easing-preset-${preset.id}`}
              onClick={() => onChange(preset.value)}
              className={`rounded border px-1 py-0.5 text-[9.5px] font-medium transition-colors disabled:opacity-40 ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <p className="truncate font-studio-mono text-[9.5px] text-[var(--text-muted)]" title={easing}>
        {easing}
      </p>
    </div>
  );
}
