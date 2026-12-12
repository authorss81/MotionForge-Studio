import { useEffect, useRef } from 'react';
import { FilePlus2, FolderOpen, RotateCcw } from 'lucide-react';
import type { ProjectDocument, RecoveryEntry } from '../types/project';

interface CanvasStageProps {
  project: ProjectDocument | null;
  showGrid: boolean;
  showRulers: boolean;
  recoveries: RecoveryEntry[];
  onNewProject: () => void;
  onOpenProject: () => void;
  onRestoreRecovery: (projectId: string) => void;
}

export function CanvasStage({
  project,
  showGrid,
  showRulers,
  recoveries,
  onNewProject,
  onOpenProject,
  onRestoreRecovery,
}: CanvasStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || !project) {
      return;
    }

    const drawStage = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const cssWidth = Math.floor(rect.width);
      const cssHeight = Math.floor(rect.height);
      canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
      canvas.height = Math.max(1, Math.floor(cssHeight * dpr));
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const styles = getComputedStyle(document.documentElement);
      const rulerColor = styles.getPropertyValue('--bg-chrome').trim() || '#222222';
      const borderColor = styles.getPropertyValue('--border-strong').trim() || '#4a4a4a';
      const mutedText = styles.getPropertyValue('--text-muted').trim() || '#808080';

      const rulerSize = showRulers ? 22 : 0;
      const pad = 36;
      const availW = Math.max(64, cssWidth - rulerSize - pad * 2);
      const availH = Math.max(64, cssHeight - rulerSize - pad * 2);

      const docW = project.settings.width;
      const docH = project.settings.height;
      const scale = Math.min(availW / docW, availH / docH);
      const stageW = Math.max(1, Math.round(docW * scale));
      const stageH = Math.max(1, Math.round(docH * scale));
      const stageX = Math.round(rulerSize + (cssWidth - rulerSize - stageW) / 2);
      const stageY = Math.round(rulerSize + (cssHeight - rulerSize - stageH) / 2);

      // Subtle shadow behind document artboard
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = project.settings.backgroundTransparent
        ? '#ffffff'
        : project.settings.backgroundColor;
      ctx.fillRect(stageX, stageY, stageW, stageH);
      ctx.restore();

      // Transparency checkerboard if transparent background is enabled
      if (project.settings.backgroundTransparent) {
        const tile = 10;
        ctx.save();
        ctx.beginPath();
        ctx.rect(stageX, stageY, stageW, stageH);
        ctx.clip();
        for (let y = stageY; y < stageY + stageH; y += tile) {
          for (let x = stageX; x < stageX + stageW; x += tile) {
            const isLight = (((x - stageX) / tile) + ((y - stageY) / tile)) % 2 === 0;
            ctx.fillStyle = isLight ? '#e8e8e8' : '#cccccc';
            ctx.fillRect(x, y, tile, tile);
          }
        }
        ctx.restore();
      } else {
        ctx.fillStyle = project.settings.backgroundColor;
        ctx.fillRect(stageX, stageY, stageW, stageH);
      }

      // Optional proportional composition guide grid (rule of thirds + center crosshair)
      if (showGrid) {
        ctx.save();
        ctx.strokeStyle = 'rgba(128, 128, 128, 0.22)';
        ctx.lineWidth = 1;

        for (let i = 1; i <= 2; i += 1) {
          const gx = Math.round(stageX + (stageW * i) / 3) + 0.5;
          ctx.beginPath();
          ctx.moveTo(gx, stageY);
          ctx.lineTo(gx, stageY + stageH);
          ctx.stroke();

          const gy = Math.round(stageY + (stageH * i) / 3) + 0.5;
          ctx.beginPath();
          ctx.moveTo(stageX, gy);
          ctx.lineTo(stageX + stageW, gy);
          ctx.stroke();
        }

        // Subtle center registration cross
        const cx = Math.round(stageX + stageW / 2) + 0.5;
        const cy = Math.round(stageY + stageH / 2) + 0.5;
        ctx.strokeStyle = 'rgba(59, 120, 255, 0.35)';
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy);
        ctx.lineTo(cx + 10, cy);
        ctx.moveTo(cx, cy - 10);
        ctx.lineTo(cx, cy + 10);
        ctx.stroke();
        ctx.restore();
      }

      // Crisp 1px artboard boundary
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(stageX - 0.5, stageY - 0.5, stageW + 1, stageH + 1);

      // Optional document rulers
      if (showRulers) {
        ctx.fillStyle = rulerColor;
        ctx.fillRect(0, 0, cssWidth, rulerSize);
        ctx.fillRect(0, 0, rulerSize, cssHeight);

        ctx.strokeStyle = borderColor;
        ctx.beginPath();
        ctx.moveTo(0, rulerSize - 0.5);
        ctx.lineTo(cssWidth, rulerSize - 0.5);
        ctx.moveTo(rulerSize - 0.5, 0);
        ctx.lineTo(rulerSize - 0.5, cssHeight);
        ctx.stroke();

        ctx.fillStyle = mutedText;
        ctx.font = '10px "Cascadia Mono", Consolas, monospace';
        const stepDocPx = docW > 2400 ? 640 : docW > 1200 ? 320 : 160;
        for (let px = 0; px <= docW; px += stepDocPx) {
          const rx = Math.round(stageX + px * scale) + 0.5;
          if (rx >= rulerSize && rx <= cssWidth) {
            ctx.beginPath();
            ctx.moveTo(rx, rulerSize - 6);
            ctx.lineTo(rx, rulerSize);
            ctx.stroke();
            ctx.fillText(String(px), rx + 3, 12);
          }
        }
        for (let py = 0; py <= docH; py += stepDocPx) {
          const ry = Math.round(stageY + py * scale) + 0.5;
          if (ry >= rulerSize && ry <= cssHeight) {
            ctx.beginPath();
            ctx.moveTo(rulerSize - 6, ry);
            ctx.lineTo(rulerSize, ry);
            ctx.stroke();
            ctx.save();
            ctx.translate(11, ry + 3);
            ctx.rotate(-Math.PI / 2);
            ctx.fillText(String(py), 0, 0);
            ctx.restore();
          }
        }
      }

      ctx.restore();
    };

    drawStage();

    const observer = new ResizeObserver(() => {
      drawStage();
    });
    observer.observe(container);

    const mutationObserver = new MutationObserver(() => {
      drawStage();
    });
    mutationObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });

    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
    };
  }, [project, showGrid, showRulers]);

  if (!project) {
    const latestRecovery = recoveries[0] ?? null;

    return (
      <main
        aria-label="Canvas Workspace"
        className="flex flex-1 flex-col items-center justify-center bg-[var(--bg-app)] p-8 text-center"
      >
        <div className="max-w-md space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)]">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="3.5"
                y="4.5"
                width="17"
                height="11.5"
                rx="1.5"
                stroke="var(--accent)"
                strokeWidth="1.8"
              />
              <path d="M12 18L14.8 20.8L12 23.6L9.2 20.8L12 18Z" fill="var(--playhead)" />
            </svg>
          </div>

          <div>
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              MotionForge Studio
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Create a new 2D animation project or open an existing local{' '}
              <span className="font-studio-mono">.mfproj</span> document to configure your canvas,
              frame rate, and timeline.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-2 rounded bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>New Project</span>
            </button>
            <button
              type="button"
              onClick={onOpenProject}
              className="inline-flex items-center gap-2 rounded border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap"
            >
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
              <span>Open .mfproj File</span>
            </button>
          </div>

          {latestRecovery && (
            <div className="rounded border border-[var(--border-strong)] bg-[var(--bg-panel)] p-3 text-left">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Uncommitted autosave available
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {latestRecovery.projectName} · Last snapshot{' '}
                {new Date(latestRecovery.savedAt).toLocaleString()}
              </p>
              <button
                type="button"
                onClick={() => onRestoreRecovery(latestRecovery.projectId)}
                className="mt-2 inline-flex items-center gap-1.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restore Snapshot</span>
              </button>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main
      aria-label="Canvas Workspace"
      className="relative flex flex-1 flex-col overflow-hidden bg-[var(--bg-app)]"
    >
      <div
        ref={containerRef}
        className="relative flex-1 overflow-hidden"
        data-testid="canvas-stage-container"
        data-doc-width={project.settings.width}
        data-doc-height={project.settings.height}
      >
        <canvas
          ref={canvasRef}
          aria-label={`Animation canvas stage for ${project.metadata.name}, ${project.settings.width} by ${project.settings.height} pixels`}
          data-testid="studio-stage-canvas"
          className="block h-full w-full"
        />
      </div>

      <div className="flex h-6 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11px] text-[var(--text-secondary)] font-studio-mono">
        <span>
          Stage: {project.settings.width} × {project.settings.height} px ·{' '}
          {project.settings.backgroundTransparent
            ? 'Transparent'
            : project.settings.backgroundColor}{' '}
          · {project.settings.colorSpace}
        </span>
        <span>
          Frame {project.timeline.currentFrame} / {project.settings.totalFrames}
        </span>
      </div>
    </main>
  );
}
