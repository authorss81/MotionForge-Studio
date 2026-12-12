import { AlertOctagon } from 'lucide-react';
import { Dialog } from '../ui/Dialog';

interface ErrorDialogProps {
  open: boolean;
  title: string;
  message: string;
  onClose: () => void;
}

export function ErrorDialog({ open, title, message, onClose }: ErrorDialogProps) {
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      widthClass="max-w-md"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="rounded bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
        >
          Dismiss
        </button>
      }
    >
      <div className="flex items-start gap-3">
        <AlertOctagon
          className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-err)]"
          aria-hidden="true"
        />
        <p className="text-xs leading-relaxed text-[var(--text-primary)] break-words">{message}</p>
      </div>
    </Dialog>
  );
}
