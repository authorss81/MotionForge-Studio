import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import {
  MAX_PALETTE_NAME_LEN,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  normalizeHexColor,
  rgbToHex,
  type ColorStudioState,
  type HsvColor,
} from '../utils/colorSystem';

interface ColorStudioTabProps {
  color: string;
  secondaryColor: string;
  colorStudio: ColorStudioState;
  onChangeColor: (hex: string) => void;
  onSwapColors: () => void;
  onResetColors: () => void;
  onSelectPalette: (paletteId: string) => void;
  onCreatePalette: (name: string) => void;
  onRenamePalette: (paletteId: string, name: string) => void;
  onDeletePalette: (paletteId: string) => void;
  onAddColorToPalette: (paletteId: string, hex: string) => void;
  onRemoveColorFromPalette: (paletteId: string, index: number) => void;
}

export function ColorStudioTab({
  color,
  secondaryColor,
  colorStudio,
  onChangeColor,
  onSwapColors,
  onResetColors,
  onSelectPalette,
  onCreatePalette,
  onRenamePalette,
  onDeletePalette,
  onAddColorToPalette,
  onRemoveColorFromPalette,
}: ColorStudioTabProps) {
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(color));
  const [hexDraft, setHexDraft] = useState(color.toUpperCase());
  const [creatingPalette, setCreatingPalette] = useState(false);
  const [newPaletteName, setNewPaletteName] = useState('');
  const [renamingPalette, setRenamingPalette] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');

  const svCanvasRef = useRef<HTMLCanvasElement>(null);
  const hueCanvasRef = useRef<HTMLCanvasElement>(null);
  const draggingSvRef = useRef(false);
  const draggingHueRef = useRef(false);

  // Sync external color changes (e.g., eyedropper, swap, swatch click) into HSV picker
  useEffect(() => {
    const normalized = normalizeHexColor(color) ?? '#1A1A1A';
    setHexDraft(normalized);
    setHsv((prev) => {
      if (hsvToHex(prev).toUpperCase() === normalized) {
        return prev;
      }
      const next = hexToHsv(normalized);
      // Preserve hue when picking pure black/white/gray so slider doesn't jump to 0
      return next.s === 0 ? { ...next, h: prev.h } : next;
    });
  }, [color]);

  // Paint 2D Saturation / Value square canvas whenever hue changes
  useEffect(() => {
    const canvas = svCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const pureHue = hsvToHex({ h: hsv.h, s: 100, v: 100 });

    ctx.fillStyle = pureHue;
    ctx.fillRect(0, 0, w, h);

    const whiteGrad = ctx.createLinearGradient(0, 0, w, 0);
    whiteGrad.addColorStop(0, '#FFFFFF');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h);

    const blackGrad = ctx.createLinearGradient(0, 0, 0, h);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, '#000000');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, w, h);
  }, [hsv.h]);

  // Paint horizontal Hue spectrum bar once on mount
  useEffect(() => {
    const canvas = hueCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
    grad.addColorStop(0, '#FF0000');
    grad.addColorStop(1 / 6, '#FFFF00');
    grad.addColorStop(2 / 6, '#00FF00');
    grad.addColorStop(3 / 6, '#00FFFF');
    grad.addColorStop(4 / 6, '#0000FF');
    grad.addColorStop(5 / 6, '#FF00FF');
    grad.addColorStop(1, '#FF0000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  const commitHsv = (next: HsvColor) => {
    setHsv(next);
    const hex = hsvToHex(next);
    setHexDraft(hex);
    onChangeColor(hex);
  };

  const updateSvFromPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = Math.max(0, Math.min(100, Math.round(((event.clientX - rect.left) / rect.width) * 100)));
    const v = Math.max(
      0,
      Math.min(100, Math.round((1 - (event.clientY - rect.top) / rect.height) * 100)),
    );
    commitHsv({ h: hsv.h, s, v });
  };

  const updateHueFromPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const h = Math.max(
      0,
      Math.min(359, Math.round(((event.clientX - rect.left) / rect.width) * 359)),
    );
    commitHsv({ h, s: hsv.s, v: hsv.v });
  };

  const rgb = hexToRgb(color);
  const activePalette =
    colorStudio.palettes.find((p) => p.id === colorStudio.activePaletteId) ??
    colorStudio.palettes[0];

  const numInputClass =
    'w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 py-1 text-right font-studio-mono text-[11px] text-[var(--text-primary)] focus:border-[var(--accent)]';

  return (
    <div className="space-y-3.5" data-testid="color-studio-tab">
      {/* Interactive HSV Saturation / Value Canvas */}
      <section aria-label="HSV Colour Picker" className="space-y-2">
        <div className="relative overflow-hidden rounded border border-[var(--border-strong)]">
          <canvas
            ref={svCanvasRef}
            width={220}
            height={132}
            aria-label="Saturation and Value colour picker"
            data-testid="hsv-sv-canvas"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              draggingSvRef.current = true;
              updateSvFromPointer(event);
            }}
            onPointerMove={(event) => {
              if (draggingSvRef.current) {
                updateSvFromPointer(event);
              }
            }}
            onPointerUp={(event) => {
              draggingSvRef.current = false;
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            }}
            className="block h-[132px] w-full cursor-crosshair touch-none"
          />
          <div
            aria-hidden="true"
            style={{
              left: `${hsv.s}%`,
              top: `${100 - hsv.v}%`,
            }}
            className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.85)]"
          />
        </div>

        {/* Hue Spectrum Slider */}
        <div className="relative overflow-hidden rounded border border-[var(--border-strong)]">
          <canvas
            ref={hueCanvasRef}
            width={220}
            height={14}
            aria-label="Hue spectrum slider"
            data-testid="hsv-hue-canvas"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              draggingHueRef.current = true;
              updateHueFromPointer(event);
            }}
            onPointerMove={(event) => {
              if (draggingHueRef.current) {
                updateHueFromPointer(event);
              }
            }}
            onPointerUp={(event) => {
              draggingHueRef.current = false;
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            }}
            className="block h-3.5 w-full cursor-ew-resize touch-none"
          />
          <div
            aria-hidden="true"
            style={{ left: `${(hsv.h / 359) * 100}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-1.5 -translate-x-1/2 border border-white bg-black/50"
          />
        </div>

        {/* FG / BG Swatches + HEX Input */}
        <div className="flex items-center gap-2 pt-0.5">
          <div className="relative h-8 w-10 shrink-0">
            <button
              type="button"
              onClick={onSwapColors}
              title={`Background: ${secondaryColor} (Click or X to swap)`}
              aria-label={`Background colour ${secondaryColor}, click to swap`}
              style={{ backgroundColor: secondaryColor }}
              className="absolute right-0 bottom-0 h-5 w-5 rounded-xs border border-[var(--border-strong)]"
            />
            <div
              title={`Foreground: ${color}`}
              aria-label={`Foreground colour ${color}`}
              style={{ backgroundColor: color }}
              className="absolute top-0 left-0 h-6 w-6 rounded-xs border border-[var(--border-strong)] shadow-xs"
            />
          </div>

          <input
            type="text"
            aria-label="Foreground hex colour"
            data-testid="color-studio-hex-input"
            value={hexDraft}
            maxLength={7}
            onChange={(event) => {
              const next = event.target.value.toUpperCase();
              setHexDraft(next);
              const normalized = normalizeHexColor(next);
              if (normalized) {
                onChangeColor(normalized);
              }
            }}
            onBlur={() => setHexDraft(color.toUpperCase())}
            className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 font-studio-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent)]"
          />

          <button
            type="button"
            onClick={onSwapColors}
            title="Swap Foreground / Background (X)"
            aria-label="Swap foreground and background colours"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onResetColors}
            title="Reset Default Ink / Paper (D)"
            aria-label="Reset foreground and background colours to default"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* RGB Numeric Channels */}
        <div className="grid grid-cols-3 gap-1.5">
          {(['r', 'g', 'b'] as const).map((channel) => (
            <label key={channel} className="space-y-0.5">
              <span className="block text-[10px] uppercase text-[var(--text-muted)]">{channel}</span>
              <input
                type="number"
                aria-label={`RGB ${channel.toUpperCase()} channel`}
                min={0}
                max={255}
                value={rgb[channel]}
                onChange={(event) => {
                  const val = parseInt(event.target.value, 10);
                  if (Number.isFinite(val)) {
                    onChangeColor(rgbToHex({ ...rgb, [channel]: val }));
                  }
                }}
                className={numInputClass}
              />
            </label>
          ))}
        </div>

        {/* HSV Numeric Channels */}
        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="block text-[10px] text-[var(--text-muted)]">H°</span>
            <input
              type="number"
              aria-label="Hue degrees"
              min={0}
              max={359}
              value={hsv.h}
              onChange={(event) => {
                const val = parseInt(event.target.value, 10);
                if (Number.isFinite(val)) {
                  commitHsv({ ...hsv, h: Math.max(0, Math.min(359, val)) });
                }
              }}
              className={numInputClass}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] text-[var(--text-muted)]">S%</span>
            <input
              type="number"
              aria-label="Saturation percent"
              min={0}
              max={100}
              value={hsv.s}
              onChange={(event) => {
                const val = parseInt(event.target.value, 10);
                if (Number.isFinite(val)) {
                  commitHsv({ ...hsv, s: Math.max(0, Math.min(100, val)) });
                }
              }}
              className={numInputClass}
            />
          </label>
          <label className="space-y-0.5">
            <span className="block text-[10px] text-[var(--text-muted)]">V%</span>
            <input
              type="number"
              aria-label="Value brightness percent"
              min={0}
              max={100}
              value={hsv.v}
              onChange={(event) => {
                const val = parseInt(event.target.value, 10);
                if (Number.isFinite(val)) {
                  commitHsv({ ...hsv, v: Math.max(0, Math.min(100, val)) });
                }
              }}
              className={numInputClass}
            />
          </label>
        </div>
      </section>

      <div className="border-t border-[var(--border-subtle)]" />

      {/* Recent Colours */}
      <section aria-labelledby="recent-colors-heading" className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h3 id="recent-colors-heading" className="text-xs font-semibold text-[var(--text-primary)]">
            Recent Colours
          </h3>
          <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
            {colorStudio.recentColors.length}
          </span>
        </div>
        <div className="grid grid-cols-8 gap-1" role="group" aria-label="Recent colours">
          {colorStudio.recentColors.map((hex) => {
            const active = hex.toUpperCase() === color.toUpperCase();
            return (
              <button
                key={hex}
                type="button"
                title={hex}
                aria-label={`Recent colour ${hex}`}
                onClick={() => onChangeColor(hex)}
                style={{ backgroundColor: hex }}
                className={`h-5 w-full rounded-xs border transition-transform ${
                  active
                    ? 'scale-105 border-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : 'border-[var(--border-strong)] hover:scale-105'
                }`}
              />
            );
          })}
        </div>
      </section>

      <div className="border-t border-[var(--border-subtle)]" />

      {/* Persisted Colour Palettes */}
      <section aria-labelledby="palettes-heading" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id="palettes-heading" className="text-xs font-semibold text-[var(--text-primary)]">
            Palettes
          </h3>
          <button
            type="button"
            onClick={() => {
              setCreatingPalette((prev) => !prev);
              setRenamingPalette(false);
              setNewPaletteName('');
            }}
            data-testid="new-palette-btn"
            className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        {creatingPalette && (
          <form
            className="flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (newPaletteName.trim()) {
                onCreatePalette(newPaletteName.trim());
                setNewPaletteName('');
                setCreatingPalette(false);
              }
            }}
          >
            <input
              type="text"
              aria-label="New palette name"
              data-testid="new-palette-name-input"
              maxLength={MAX_PALETTE_NAME_LEN}
              placeholder="Palette name…"
              value={newPaletteName}
              onChange={(event) => setNewPaletteName(event.target.value)}
              autoFocus
              className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)]"
            />
            <button
              type="submit"
              aria-label="Create palette"
              data-testid="confirm-new-palette-btn"
              className="flex h-7 w-7 items-center justify-center rounded bg-[var(--accent)] text-[var(--accent-text)]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Cancel new palette"
              onClick={() => setCreatingPalette(false)}
              className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-subtle)] text-[var(--text-secondary)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        )}

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Active colour palette"
            data-testid="palette-select"
            value={activePalette?.id ?? ''}
            onChange={(event) => {
              setRenamingPalette(false);
              onSelectPalette(event.target.value);
            }}
            className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            {colorStudio.palettes.map((palette) => (
              <option key={palette.id} value={palette.id}>
                {palette.name}
                {palette.builtIn ? '' : ' (Custom)'}
              </option>
            ))}
          </select>

          {activePalette && !activePalette.builtIn && (
            <>
              <button
                type="button"
                title="Rename custom palette"
                aria-label="Rename custom palette"
                onClick={() => {
                  setRenameDraft(activePalette.name);
                  setRenamingPalette((prev) => !prev);
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Delete custom palette"
                aria-label="Delete custom palette"
                onClick={() => onDeletePalette(activePalette.id)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:text-[var(--status-err)]"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {renamingPalette && activePalette && !activePalette.builtIn && (
          <form
            className="flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (renameDraft.trim()) {
                onRenamePalette(activePalette.id, renameDraft.trim());
                setRenamingPalette(false);
              }
            }}
          >
            <input
              type="text"
              aria-label="Rename palette"
              maxLength={MAX_PALETTE_NAME_LEN}
              value={renameDraft}
              onChange={(event) => setRenameDraft(event.target.value)}
              autoFocus
              className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)]"
            />
            <button
              type="submit"
              aria-label="Save palette name"
              className="flex h-7 w-7 items-center justify-center rounded bg-[var(--accent)] text-[var(--accent-text)]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        )}

        {activePalette && (
          <div className="space-y-2">
            <div className="grid grid-cols-6 gap-1.5" role="group" aria-label={`${activePalette.name} swatches`}>
              {activePalette.colors.map((hex, index) => {
                const selected = hex.toUpperCase() === color.toUpperCase();
                return (
                  <div key={`${hex}-${index}`} className="group relative">
                    <button
                      type="button"
                      title={`${hex}${activePalette.builtIn ? '' : ' (Right-click to remove)'}`}
                      aria-label={`Palette swatch ${hex}`}
                      onClick={() => onChangeColor(hex)}
                      onContextMenu={(event) => {
                        if (!activePalette.builtIn) {
                          event.preventDefault();
                          onRemoveColorFromPalette(activePalette.id, index);
                        }
                      }}
                      style={{ backgroundColor: hex }}
                      className={`h-6 w-full rounded-xs border transition-transform ${
                        selected
                          ? 'scale-105 border-[var(--accent)] ring-1 ring-[var(--accent)]'
                          : 'border-[var(--border-strong)] hover:scale-105'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {!activePalette.builtIn && (
              <button
                type="button"
                data-testid="add-swatch-to-palette-btn"
                onClick={() => onAddColorToPalette(activePalette.id, color)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>Add {color.toUpperCase()} to Palette</span>
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
