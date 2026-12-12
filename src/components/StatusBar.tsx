import { CheckCircle2, CircleAlert } from 'lucide-react';
import type { ResolvedTheme, ThemePreference } from '../types/preferences';
import type { ProjectDocument } from '../types/project';
import { getThemeDisplayName } from '../utils/theme';

interface StatusBarProps {
  project: ProjectDocument | null;
  projectPath: string | null;
  isDirty: boolean;
  autosaveEnabled: boolean;
  lastAutosaveAt: string | null;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  runtime: 'tauri' | 'browser';
}

function formatClock(iso: string | null): string {
  if (!iso) {
    return 'Not yet';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return 'Not yet';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function StatusBar({
  project,
  projectPath,
  isDirty,
  autosaveEnabled,
  lastAutosaveAt,
  themePreference,
  resolvedTheme,
  runtime,
}: StatusBarProps) {
  return (
    <footer
      aria-label="Workspace Status Bar"
      className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11px] text-[var(--text-secondary)] select-none"
    >
      <div className="flex items-center gap-3 min-w-0">
        {project ? (
          <>
            <span className="truncate max-w-[320px] text-[var(--text-primary)]" title={projectPath ?? 'Unsaved project'}>
              {projectPath ?? `${project.metadata.name} (Unsaved)`}
            </span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            {isDirty ? (
              <span className="inline-flex items-center gap-1 text-[var(--status-warn)] whitespace-nowrap shrink-0">
                <CircleAlert className="h-3 w-3" aria-hidden="true" />
                <span>Unsaved changes</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[var(--status-ok)] whitespace-nowrap shrink-0">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>Saved</span>
              </span>
            )}
          </>
        ) : (
          <span>No project open</span>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0 font-studio-mono">
        {project && (
          <>
            <span>
              {project.settings.width} × {project.settings.height} px
            </span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <span>{project.settings.fps} fps</span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <span>
              {autosaveEnabled
                ? lastAutosaveAt
                  ? `Autosaved ${formatClock(lastAutosaveAt)}`
                  : 'Autosave ready'
                : 'Autosave off'}
            </span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
          </>
        )}
        <span className="font-sans">
          {themePreference === 'system'
            ? `System (${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`
            : getThemeDisplayName(themePreference)}
        </span>
        <span aria-hidden="true" className="text-[var(--border-strong)]">
          ·
        </span>
        <span className="font-sans">
          {runtime === 'tauri' ? 'Windows Desktop' : 'Local Browser Preview'}
        </span>
      </div>
    </footer>
  );
}
