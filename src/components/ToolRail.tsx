import { Eraser, Hand, Paintbrush, Pencil, Trash2 } from 'lucide-react';
import type { StudioToolId, ToolSettings } from '../utils/drawingEngine';

interface ToolRailProps {
  toolSettings: ToolSettings;
  disabled: boolean;
  onSelectTool: (tool: StudioToolId) => void;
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
  { id: 'hand', label: 'Hand (Pan) Tool', shortcut: 'H', icon: Hand },
];

export function ToolRail({
  toolSettings,
  disabled,
  onSelectTool,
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

      <div className="my-1.5 h-px w-6 bg-[var(--border-subtle)]" aria-hidden="true" />

      {/* Active ink color preview */}
      <div
        title={`Active Ink Color: ${toolSettings.color}`}
        aria-label={`Active ink color ${toolSettings.color}`}
        style={{ backgroundColor: toolSettings.color }}
        className="h-6 w-6 rounded border border-[var(--border-strong)] shadow-xs"
      />

      <span className="font-studio-mono text-[10px] text-[var(--text-muted)]">
        {toolSettings.size}px
      </span>

      <div className="mt-auto flex flex-col items-center gap-1 pt-2 border-t border-[var(--border-subtle)] w-full">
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
