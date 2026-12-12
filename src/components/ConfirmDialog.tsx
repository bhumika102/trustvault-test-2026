import { AlertTriangle, X } from 'lucide-react';
import { useEffect } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#20201E]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`rounded-sm border p-2 ${
                destructive
                  ? 'border-[#A43B2E]/30 bg-[#A43B2E]/10 text-[#A43B2E]'
                  : 'border-[#C56842]/30 bg-[#C56842]/10 text-[#C56842]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <h2
              id="confirm-dialog-title"
              className="font-serif text-xl font-semibold text-[#20201E]"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-sm p-1 text-[#5B5850] hover:bg-[#EDE7DA] hover:text-[#20201E] disabled:opacity-50 transition-colors"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#5B5850]">{description}</p>

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#D9D2C6] pt-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#20201E] hover:bg-[#EDE7DA] disabled:opacity-50 transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-sm px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#FAF7F0] disabled:opacity-50 transition-colors ${
              destructive
                ? 'bg-[#A43B2E] hover:bg-[#8C3125]'
                : 'bg-[#C56842] hover:bg-[#AF5834]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
