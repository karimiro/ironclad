import { useEffect } from 'react';
import { CircleCheck, CircleAlert, Info, X } from 'lucide-react';
import { useTracker } from '../store';

export function ToastHost() {
  const toast = useTracker((s) => s.toast);
  const dismiss = useTracker((s) => s.dismissToast);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => useTracker.getState().dismissToast(), toast.actionLabel ? 7000 : 3400);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  if (!toast) return null;
  const tone = toast.tone ?? 'default';
  const Icon = tone === 'success' ? CircleCheck : tone === 'danger' ? CircleAlert : Info;

  return (
    <div className={`toast toast-${tone}`} role="status" aria-live="polite">
      <Icon size={18} className="toast-icon" />
      <span className="toast-text">{toast.text}</span>
      {toast.actionLabel && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.onAction?.();
            dismiss();
          }}
        >
          {toast.actionLabel}
        </button>
      )}
      <button type="button" className="toast-close" onClick={dismiss} aria-label="Dismiss notification">
        <X size={14} />
      </button>
    </div>
  );
}
