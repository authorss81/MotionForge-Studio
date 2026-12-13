import { STUDIO_SHORTCUTS } from '../../utils/shortcuts';
import { Dialog } from '../ui/Dialog';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  const categories = ['File', 'Edit', 'Tools', 'Viewport', 'Timeline', 'Workspace', 'Help'] as const;

  return (
    <Dialog
      open={open}
      title="Keyboard Shortcuts"
      subtitle="Active shortcuts in MotionForge Studio."
      onClose={onClose}
      widthClass="max-w-lg"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="rounded bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
        >
          Close
        </button>
      }
    >
      <div className="space-y-4">
        {categories.map((category) => {
          const items = STUDIO_SHORTCUTS.filter((s) => s.category === category);
          return (
            <section key={category}>
              <h3 className="mb-1.5 text-xs font-semibold text-[var(--text-primary)]">{category}</h3>
              <dl className="divide-y divide-[var(--border-subtle)] rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)]">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between px-3 py-1.5 text-xs"
                  >
                    <dt className="text-[var(--text-secondary)]">{item.label}</dt>
                    <dd className="font-studio-mono text-[11px] text-[var(--text-primary)]">
                      {item.keys}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
    </Dialog>
  );
}
