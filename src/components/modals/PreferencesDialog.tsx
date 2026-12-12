import type { AppPreferences, ThemePreference } from '../../types/preferences';
import { THEME_OPTIONS } from '../../utils/theme';
import { Dialog } from '../ui/Dialog';

interface PreferencesDialogProps {
  open: boolean;
  preferences: AppPreferences;
  onClose: () => void;
  onChangePreferences: (next: AppPreferences) => void;
  onResetLayout: () => void;
}

export function PreferencesDialog({
  open,
  preferences,
  onClose,
  onChangePreferences,
  onResetLayout,
}: PreferencesDialogProps) {
  const inputClass =
    'w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] font-studio-mono focus:border-[var(--accent)]';

  const setTheme = (theme: ThemePreference) => {
    onChangePreferences({ ...preferences, theme });
  };

  return (
    <Dialog
      open={open}
      title="Studio Preferences"
      subtitle="Appearance, autosave recovery intervals, and default document presets."
      onClose={onClose}
      widthClass="max-w-xl"
      footer={
        <>
          <button
            type="button"
            onClick={onResetLayout}
            className="rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-panel)]"
          >
            Reset Panel Layout
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            Done
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <section aria-labelledby="pref-theme-heading" className="space-y-2.5">
          <h3 id="pref-theme-heading" className="text-xs font-semibold text-[var(--text-primary)]">
            Workspace Theme
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {THEME_OPTIONS.map((option) => {
              const selected = preferences.theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setTheme(option.id)}
                  className={`rounded border p-3 text-left transition-colors ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-chrome)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <p className="text-xs font-semibold text-[var(--text-primary)]">{option.label}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {option.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        <div className="border-t border-[var(--border-subtle)]" />

        <section aria-labelledby="pref-autosave-heading" className="space-y-3">
          <h3 id="pref-autosave-heading" className="text-xs font-semibold text-[var(--text-primary)]">
            Autosave &amp; Recovery
          </h3>

          <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={preferences.autosaveEnabled}
              onChange={(event) =>
                onChangePreferences({
                  ...preferences,
                  autosaveEnabled: event.target.checked,
                })
              }
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <span>Automatically write recovery snapshots while editing</span>
          </label>

          <label className="block max-w-xs space-y-1">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Autosave Interval (seconds)
            </span>
            <select
              aria-label="Autosave interval"
              disabled={!preferences.autosaveEnabled}
              value={preferences.autosaveIntervalSeconds}
              onChange={(event) =>
                onChangePreferences({
                  ...preferences,
                  autosaveIntervalSeconds: Number(event.target.value),
                })
              }
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] disabled:opacity-50"
            >
              <option value={30}>Every 30 seconds</option>
              <option value={60}>Every 60 seconds (Recommended)</option>
              <option value={120}>Every 2 minutes</option>
              <option value={300}>Every 5 minutes</option>
            </select>
          </label>
        </section>

        <div className="border-t border-[var(--border-subtle)]" />

        <section aria-labelledby="pref-defaults-heading" className="space-y-3">
          <h3 id="pref-defaults-heading" className="text-xs font-semibold text-[var(--text-primary)]">
            New Project Defaults
          </h3>
          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Default Width</span>
              <input
                type="number"
                min={16}
                max={8192}
                value={preferences.defaultCanvasWidth}
                onChange={(event) => {
                  const val = parseInt(event.target.value, 10);
                  if (Number.isFinite(val)) {
                    onChangePreferences({ ...preferences, defaultCanvasWidth: val });
                  }
                }}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Default Height</span>
              <input
                type="number"
                min={16}
                max={8192}
                value={preferences.defaultCanvasHeight}
                onChange={(event) => {
                  const val = parseInt(event.target.value, 10);
                  if (Number.isFinite(val)) {
                    onChangePreferences({ ...preferences, defaultCanvasHeight: val });
                  }
                }}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Default FPS</span>
              <input
                type="number"
                min={1}
                max={240}
                value={preferences.defaultFps}
                onChange={(event) => {
                  const val = parseFloat(event.target.value);
                  if (Number.isFinite(val)) {
                    onChangePreferences({ ...preferences, defaultFps: val });
                  }
                }}
                className={inputClass}
              />
            </label>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
