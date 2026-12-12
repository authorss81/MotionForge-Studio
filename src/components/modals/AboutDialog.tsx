import type { AppInfo } from '../../types/project';
import { Dialog } from '../ui/Dialog';

interface AboutDialogProps {
  open: boolean;
  appInfo: AppInfo;
  onClose: () => void;
}

export function AboutDialog({ open, appInfo, onClose }: AboutDialogProps) {
  return (
    <Dialog
      open={open}
      title="About MotionForge Studio"
      onClose={onClose}
      widthClass="max-w-md"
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
      <div className="space-y-4 text-xs text-[var(--text-secondary)]">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">MotionForge Studio</p>
          <p className="mt-1 leading-relaxed">
            Offline-first 2D animation and illustration desktop software built with Tauri v2, React,
            TypeScript, Rust, HTML Canvas 2D, and SVG.
          </p>
        </div>

        <dl className="space-y-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-3">
          <div className="flex items-center justify-between">
            <dt>Version</dt>
            <dd className="font-studio-mono text-[var(--text-primary)]">{appInfo.version}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt>Native Project Format</dt>
            <dd className="font-studio-mono text-[var(--text-primary)]">
              .mfproj (Schema v{appInfo.schemaVersion})
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt>Runtime</dt>
            <dd className="font-studio-mono text-[var(--text-primary)]">
              {appInfo.runtime === 'tauri' ? 'Tauri v2 Native Desktop' : 'Browser Preview Mode'}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt>Privacy</dt>
            <dd className="text-[var(--text-primary)]">Offline-first · Zero telemetry</dd>
          </div>
        </dl>
      </div>
    </Dialog>
  );
}
