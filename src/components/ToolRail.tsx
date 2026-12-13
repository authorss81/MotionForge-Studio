import {
  ArrowLeftRight,
  BoxSelect,
  Eraser,
  Hand,
  Lasso,
  Layers2,
  Paintbrush,
  Pencil,
  Pipette,
  Trash2,
} from 'lucide-react';
import type { StudioToolId, ToolSettings } from '../utils/drawingEngine';

interface ToolRailProps {
  toolSettings: ToolSettings;
  onionSkinEnabled: boolean;
  disabled: boolean;
  onSelectTool: (tool: StudioToolId) => void;
  onSwapColors: () => void;
  onResetColors: () => void;
  onToggleOnionSkin: () => void;
  onClearActiveCel: () => void;
}

const TOOL_ITEMS: readonly {
  id: StudioToolId;
  label: string;
  shortcut: string;
  icon: typeof Paintbrush;
}[] = [
  { id: 'brush', label: 'Brush Tool', shortcut: 'B', icon: Paintbrush },
  { id: 'pencil', label: 'Pencil Tool', shortcut: 'P', icon: Pencil },
  { id: 'eraser', label: 'Eraser Tool', shortcut: 'E', icon: Eraser },
  { id: 'select-rect', label: 'Rectangular Select', shortcut: 'M', icon: BoxSelect },
  { id: 'select-lasso', label: 'Freehand Lasso Select', shortcut: 'L', icon: Lasso },
  { id: 'eyedropper', label: 'Eyedropper', shortcut: 'I', icon: Pipette },
  { id: 'hand', label: 'Hand (Pan) Tool', shortcut: 'H', icon: Hand },
];

export function ToolRail({
  toolSettings,
  onionSkinEnabled,
  disabled,
  onSelectTool,
  onSwapColors,
  onResetColors,
  onToggleOnionSkin,
  onClearActiveCel,
}: ToolRailProps) {
  return (
    <div
      role="toolbar"
      aria-label="Drawing Tools"
      aria-orientation="vertical"
      className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-[var(--border-subtle)] bg-[var(--bg-chrome)] py-2 select-none"
    >
      {TOOL_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = toolSettings.tool === item.id;
        return (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            aria-label={`${item.label} (${item.shortcut})`}
            aria-pressed={active}
            title={`${item.label} (${item.shortcut})`}
            onClick={() => onSelectTool(item.id)}
            className={`flex h-8 w-8 items-center justify-center rounded transition-colors disabled:opacity-35 ${
              active
                ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </button>
        );
      })}

      <div className="my-1 h-px w-6 bg-[var(--border-subtle)]" aria-hidden="true" />

      {/* Dual Foreground / Background colour slots */}
      <div className="relative h-8 w-8" title="Foreground / Background Colour (X to swap, D to reset)">
        <button
          type="button"
          disabled={disabled}
          onClick={onSwapColors}
          aria-label={`Background colour ${toolSettings.secondaryColor}, click to swap`}
          style={{ backgroundColor: toolSettings.secondaryColor }}
          className="absolute right-0 bottom-0 h-5 w-5 rounded-xs border border-[var(--border-strong)] disabled:opacity-35"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={onResetColors}
          aria-label={`Foreground colour ${toolSettings.color}, click to reset defaults`}
          style={{ backgroundColor: toolSettings.color }}
          className="absolute top-0 left-0 h-5 w-5 rounded-xs border border-[var(--border-strong)] shadow-xs disabled:opacity-35"
        />
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={onSwapColors}
        aria-label="Swap foreground and background colours (X)"
        title="Swap Foreground / Background (X)"
        className="flex h-5 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35"
      >
        <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
      </button>

      <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
        {toolSettings.size}px
      </span>

      <div className="mt-auto flex w-full flex-col items-center gap-1 border-t border-[var(--border-subtle)] pt-2">
        <button
          type="button"
          disabled={disabled}
          aria-label="Toggle Onion Skinning (O)"
          aria-pressed={onionSkinEnabled}
          title="Toggle Onion Skinning (O)"
          onClick={onToggleOnionSkin}
          className={`flex h-8 w-8 items-center justify-center rounded transition-colors disabled:opacity-35 ${
            onionSkinEnabled
              ? 'bg-[var(--accent-subtle)] text-[var(--accent)] ring-1 ring-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Layers2 className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={disabled}
          aria-label="Clear artwork on current cel"
          title="Clear current cel artwork"
          onClick={onClearActiveCel}
          className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--status-err)] disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
