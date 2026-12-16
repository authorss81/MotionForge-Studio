import { useRef, useState } from 'react';

interface StudioSliderProps {
  label?: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  compact?: boolean;
  disabled?: boolean;
  testId?: string;
  formatValue?: (value: number) => string;
  onChange: (nextValue: number) => void;
}

function snapAndClamp(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, raw));
  const steps = Math.round((clamped - min) / step);
  const snapped = min + steps * step;
  const decimals = step < 1 ? Math.min(4, String(step).split('.')[1]?.length ?? 2) : 0;
  return Number(Math.max(min, Math.min(max, snapped)).toFixed(decimals));
}

export function StudioSlider({
  label,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  unit = '',
  defaultValue,
  compact = false,
  disabled = false,
  testId,
  formatValue,
  onChange,
}: StudioSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const dragOriginRef = useRef<{
    pointerId: number;
    startX: number;
    startVal: number;
    moved: boolean;
  } | null>(null);

  const range = Math.max(1e-6, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / range) * 100));
  const displayText = formatValue
    ? formatValue(value)
    : `${value}${unit ? (unit === '%' || unit === '°' ? unit : ` ${unit}`) : ''}`;

  const valueFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return value;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return value;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return snapAndClamp(min + ratio * range, min, max, step);
  };

  const commitDraft = () => {
    const parsed = parseFloat(draft.replace(/[^0-9.-]/g, ''));
    if (Number.isFinite(parsed)) {
      onChange(snapAndClamp(parsed, min, max, step));
    }
    setEditing(false);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || editing || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);

    // Jump immediately to pointer position unless Shift is held (fine scrub)
    const nextVal = event.shiftKey ? value : valueFromClientX(event.clientX);
    if (!event.shiftKey && nextVal !== value) {
      onChange(nextVal);
    }

    dragOriginRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startVal: nextVal,
      moved: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== event.pointerId) return;
    if (Math.abs(event.clientX - origin.startX) > 2) {
      origin.moved = true;
    }
    if (event.shiftKey) {
      const el = trackRef.current;
      const width = Math.max(60, el?.getBoundingClientRect().width ?? 160);
      const deltaRatio = ((event.clientX - origin.startX) / width) * 0.25;
      onChange(snapAndClamp(origin.startVal + deltaRatio * range, min, max, step));
    } else {
      onChange(valueFromClientX(event.clientX));
    }
  };

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragOriginRef.current = null;
    setDragging(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || editing) return;
    const mult = event.shiftKey ? 5 : 1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onChange(snapAndClamp(value + step * mult, min, max, step));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onChange(snapAndClamp(value - step * mult, min, max, step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onChange(min);
    } else if (event.key === 'End') {
      event.preventDefault();
      onChange(max);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      setDraft(String(value));
      setEditing(true);
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={displayText}
      aria-disabled={disabled}
      data-testid={testId}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onKeyDown={handleKeyDown}
      onDoubleClick={() => {
        if (disabled) return;
        if (defaultValue !== undefined) {
          onChange(snapAndClamp(defaultValue, min, max, step));
        } else {
          setDraft(String(value));
          setEditing(true);
        }
      }}
      title={
        defaultValue !== undefined
          ? `${ariaLabel} — Drag to scrub, Shift+drag for precision, double-click to reset`
          : `${ariaLabel} — Drag to scrub, Shift+drag for precision`
      }
      className={`group relative flex w-full select-none items-center justify-between overflow-hidden rounded border transition-colors ${
        compact ? 'h-6 px-2 text-[11px]' : 'h-[26px] px-2.5 text-[11px]'
      } ${
        disabled
          ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-slider-track)] opacity-45'
          : dragging
            ? 'cursor-ew-resize border-[var(--accent)] bg-[var(--bg-slider-track)]'
            : 'cursor-ew-resize border-[var(--border-subtle)] bg-[var(--bg-slider-track)] hover:border-[var(--border-strong)]'
      }`}
    >
      {/* Calibrated horizontal value fill bar */}
      <div
        aria-hidden="true"
        style={{
          width: `${pct}%`,
          backgroundColor: dragging ? 'var(--slider-fill-active)' : 'var(--slider-fill)',
        }}
        className="pointer-events-none absolute inset-y-0 left-0 transition-[background-color]"
      />
      {/* Crisp leading edge indicator line */}
      {pct > 0 && pct < 100 && (
        <div
          aria-hidden="true"
          style={{ left: `${pct}%` }}
          className="pointer-events-none absolute inset-y-0 w-[1.5px] bg-[var(--accent)] opacity-75"
        />
      )}

      {label && (
        <span className="pointer-events-none relative z-10 truncate font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
          {label}
        </span>
      )}

      {editing ? (
        <input
          type="text"
          aria-label={`Enter ${ariaLabel}`}
          value={draft}
          autoFocus
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              commitDraft();
            } else if (e.key === 'Escape') {
              setEditing(false);
            }
          }}
          className="relative z-20 w-16 rounded-xs border border-[var(--accent)] bg-[var(--bg-input)] px-1 py-0 text-right font-studio-mono text-[11px] text-[var(--text-primary)]"
        />
      ) : (
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            if (disabled) return;
            setDraft(String(value));
            setEditing(true);
          }}
          title="Click to type exact value"
          className={`relative z-10 rounded-xs px-1 font-studio-mono font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] ${
            label ? 'ml-2 shrink-0 text-right' : 'w-full text-center'
          }`}
        >
          {displayText}
        </button>
      )}
    </div>
  );
}
