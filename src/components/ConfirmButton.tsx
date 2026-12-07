import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { useT } from '../lib/i18n';

/**
 * A button for something that cannot be taken back — confirmed **in place**.
 *
 * The first click does nothing but swap the button for one sentence saying
 * exactly what will be lost, with the real action beside it and Cancel as the
 * default. No `window.confirm` (a native dialog cannot name the consequence in
 * the app's own words and blocks the whole window), no modal to aim at: the
 * confirmation appears where the pointer already is.
 *
 * Escape cancels and is swallowed, so it does not also close the overlay the
 * button sits in.
 */
export function ConfirmButton({
  children,
  detail,
  confirmLabel,
  onConfirm,
  className,
  disabled,
  title,
  stack,
}: {
  /** the trigger's content, as it looks before the first click */
  children: ReactNode;
  /** what happens and what is lost — one sentence, concrete */
  detail: ReactNode;
  /** the verb on the real action, e.g. "Yes, delete" */
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  /** classes for the trigger */
  className?: string;
  disabled?: boolean;
  title?: string;
  /** put the question above the buttons — for narrow places */
  stack?: boolean;
}) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  if (!asking) {
    return (
      <button
        type="button"
        disabled={disabled}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          setAsking(true);
        }}
        className={className}
      >
        {children}
      </button>
    );
  }

  const run = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <span
      role="alertdialog"
      aria-label={confirmLabel}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setAsking(false);
        }
      }}
      className={cn(
        'inline-flex gap-2 rounded-lg bg-bad/10 px-2.5 py-1.5 text-[12px] text-ink-100',
        stack ? 'flex-col items-start' : 'items-center flex-wrap'
      )}
    >
      <span className="min-w-0">{detail}</span>
      <span className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy}
          className="px-2.5 py-1 rounded-md bg-bad text-white text-[11.5px] font-semibold hover:opacity-90 disabled:opacity-50"
        >
          {confirmLabel}
        </button>
        <button
          ref={cancelRef}
          type="button"
          onClick={() => setAsking(false)}
          disabled={busy}
          className="px-2.5 py-1 rounded-md text-[11.5px] text-dim hover:text-ink-100 hover:bg-ink-50/[0.06]"
        >
          {t('Cancel', 'Cancelar')}
        </button>
      </span>
    </span>
  );
}
